import { useEffect, useState, type FormEvent } from 'react'
import Toast, { type AvisoToast } from '../componentes/Toast'
import { calcularResumen } from '../lib/bitacora'
import { guardarPerfil, listarEjemplares, listarFrases, obtenerPerfil } from '../lib/datos'
import type { Ejemplar } from '../lib/tipos'

const INICIALES_MES = 'EFMAMJJASOND'

export function TextoMeta({ meta, leidos }: { meta: number; leidos: number }) {
  if (!meta) return <p className="small" style={{ margin: 0 }}>Ponete una cantidad de libros para este año y seguí acá cómo venís.</p>
  return (
    <p className="small" style={{ margin: '8px 0 0' }}>
      {leidos >= meta ? `Cumpliste tu meta: ${leidos} de ${meta} libros.` : `Llevás ${leidos} de ${meta} libros. Te faltan ${meta - leidos}.`}
    </p>
  )
}

export default function Resumen({ anio = new Date().getFullYear() }: { anio?: number }) {
  const [datos, setDatos] = useState<{ ejemplares: Ejemplar[]; frases: number } | null>(null)
  const [meta, setMeta] = useState(0)
  const [campo, setCampo] = useState('')
  const [fallo, setFallo] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<AvisoToast | null>(null)

  useEffect(() => {
    let vigente = true
    Promise.all([listarEjemplares(), listarFrases(), obtenerPerfil()])
      .then(([es, fs, p]) => {
        if (!vigente) return
        setDatos({ ejemplares: es, frases: fs.length })
        setMeta(p?.meta_anual ?? 0)
        setCampo(p?.meta_anual ? String(p.meta_anual) : '')
      })
      .catch(() => vigente && setFallo(true))
    return () => { vigente = false }
  }, [])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 3500)
    return () => clearTimeout(t)
  }, [aviso])

  if (fallo) return <div className="empty"><p role="alert">No pudimos cargar tu resumen. Recargá la página.</p></div>
  if (!datos) return <div className="empty"><p role="status">Cargando tu resumen…</p></div>

  const r = calcularResumen(datos.ejemplares, Array<null>(datos.frases).fill(null), anio)
  const maxM = Math.max(1, ...r.porMes)
  const maxG = r.generos.length ? r.generos[0][1] : 1
  const gp = meta ? Math.min(100, Math.round((r.leidosAnio / meta) * 100)) : 0

  const guardar = async (ev: FormEvent) => {
    ev.preventDefault()
    const n = Math.max(0, Math.min(999, Math.floor(Number(campo) || 0)))
    setGuardando(true)
    try {
      const p = await guardarPerfil({ meta_anual: n })
      setMeta(p.meta_anual ?? n)
      setCampo(n ? String(n) : '')
      setAviso({ mensaje: n ? 'Meta guardada.' : 'Se quitó la meta.' })
    } catch {
      setAviso({ mensaje: 'No pudimos guardar la meta. Probá de nuevo.', error: true })
    } finally { setGuardando(false) }
  }

  return (
    <>
      <div className="tiles">
        <div className="tile"><strong>{r.leidosAnio}</strong><span>{r.leidosAnio === 1 ? 'libro leído' : 'libros leídos'} en {anio}</span></div>
        <div className="tile"><strong>{r.paginas.toLocaleString('es-AR')}</strong><span>páginas leídas en total</span></div>
        <div className="tile"><strong>{r.leyendo}</strong><span>leyendo ahora</span></div>
        <div className="tile"><strong>{r.frases}</strong><span>{r.frases === 1 ? 'frase guardada' : 'frases guardadas'}</span></div>
      </div>
      <div className="panel">
        <h2>Meta de {anio}</h2>
        {meta > 0 && (
          <div className="bar" style={{ height: 10 }} role="img" aria-label={`${r.leidosAnio} de ${meta} libros`}>
            <i style={{ width: `${gp}%` }} />
          </div>
        )}
        <TextoMeta meta={meta} leidos={r.leidosAnio} />
        <form className="goal-row" onSubmit={guardar}>
          <label>Libros por año <input className="field" type="number" min={0} max={999} inputMode="numeric" value={campo} onChange={(e) => setCampo(e.target.value)} /></label>
          <button className="btn tonal" type="submit" disabled={guardando}>Guardar meta</button>
        </form>
      </div>
      <div className="panel">
        <h2>Libros terminados por mes en {anio}</h2>
        <div className="months">
          {r.porMes.map((n, i) => (
            <div key={i}>
              <span>{n || ''}</span>
              <i className={n ? '' : 'zero'} style={{ height: n ? Math.round((n / maxM) * 80) : 3 }} />
              <span>{INICIALES_MES[i]}</span>
            </div>
          ))}
        </div>
        <p className="small" style={{ margin: '10px 0 0' }}>
          Cuenta los libros marcados como leídos según su fecha de fin.{r.promedio ? ` Tu puntaje promedio es ${r.promedio} sobre 5.` : ''}
        </p>
      </div>
      {r.generos.length > 0 && (
        <div className="panel">
          <h2>Géneros que más leíste</h2>
          {r.generos.map(([n, c]) => (
            <div className="genre" key={n}>
              <span>{n}</span>
              <span className="bar"><i style={{ width: `${Math.round((c / maxG) * 100)}%`, background: 'var(--primary)' }} /></span>
              <span>{c}</span>
            </div>
          ))}
        </div>
      )}
      <div className="panel">
        <h2>Tu Bitácora anterior</h2>
        <p className="small" style={{ margin: '0 0 10px' }}>¿Tenías libros y frases en la versión anterior? Los podés traer acá.</p>
        <a className="btn tonal" href="#importar">Traer mi Bitácora anterior</a>
      </div>
      <Toast aviso={aviso} onCerrar={() => setAviso(null)} />
    </>
  )
}
