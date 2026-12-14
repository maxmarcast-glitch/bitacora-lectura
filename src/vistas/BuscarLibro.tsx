import { useEffect, useRef, useState } from 'react'
import Tapa from '../componentes/Tapa'
import { hoy } from '../lib/bitacora'
import { buscarLibros, type Proveedor } from '../lib/busqueda'
import { agregarEjemplar, asegurarLibro, YaEnBiblioteca } from '../lib/datos'
import type { CandidatoLibro, Ejemplar, Estado } from '../lib/tipos'

const ESPERA_MS = 400
// Sin medir el texto en pantalla, de acá en adelante la sinopsis puede pasar de 4 líneas.
const SINOPSIS_LARGA = 220
const NOMBRE: Record<Proveedor, string> = { google: 'Google Books', openlibrary: 'Open Library' }

interface Props {
  onCancelar: () => void
  onGuardado: (e: Ejemplar) => void
  onYaEstaba?: (ejemplarId: string) => void
  /** Abre el formulario manual con lo que se había escrito. */
  onManual: (titulo: string) => void
}

type Resultado = { q: string; candidatos: CandidatoLibro[]; fallaron: Proveedor[] }

// Primer paso del alta: buscar en Google Books y Open Library, elegir y agregar.
export default function BuscarLibro({ onCancelar, onGuardado, onYaEstaba, onManual }: Props) {
  const [q, setQ] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [elegido, setElegido] = useState<CandidatoLibro | null>(null)
  const [estado, setEstado] = useState<Estado>('porleer')
  // El catálogo da las páginas de una edición cualquiera: se ofrecen para corregir, no se guardan a ciegas.
  const [paginas, setPaginas] = useState('')
  const [expandida, setExpandida] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const control = useRef<AbortController | null>(null)

  // 400 ms después de la última tecla; cada tecla cancela la búsqueda anterior.
  useEffect(() => {
    control.current?.abort()
    const texto = q.trim()
    if (!texto) { setResultado(null); setBuscando(false); return }
    setBuscando(true)
    const ctl = new AbortController()
    control.current = ctl
    const t = setTimeout(() => {
      buscarLibros(texto, ctl.signal).then(
        (r) => { if (!ctl.signal.aborted) { setResultado({ q: texto, ...r }); setBuscando(false) } },
        () => { if (!ctl.signal.aborted) { setResultado({ q: texto, candidatos: [], fallaron: ['google', 'openlibrary'] }); setBuscando(false) } },
      )
    }, ESPERA_MS)
    return () => { clearTimeout(t); ctl.abort() }
  }, [q])

  function elegir(c: CandidatoLibro) {
    setElegido(c); setExpandida(false); setError(''); setEstado('porleer'); setPaginas(c.paginas ? String(c.paginas) : '')
  }

  async function agregar() {
    if (!elegido) return
    setError(''); setGuardando(true)
    const total = Math.max(0, parseInt(paginas, 10) || 0)
    const fechas = estado === 'leyendo' ? { inicio: hoy() } : estado === 'leido' ? { fin: hoy(), pagina_actual: total } : {}
    try {
      const libro = await asegurarLibro(elegido)
      onGuardado(await agregarEjemplar(libro.id, { estado, paginas: total, ...fechas }))
    } catch (e) {
      if (e instanceof YaEnBiblioteca && onYaEstaba) onYaEstaba(e.ejemplarId)
      else setError('No se pudo agregar el libro. Probá de nuevo.')
      setGuardando(false)
    }
  }

  if (elegido) {
    const larga = (elegido.sinopsis?.length ?? 0) > SINOPSIS_LARGA
    return (
      <div className="dlg">
        <button className="btn text back" type="button" onClick={() => setElegido(null)}>← Volver a los resultados</button>
        <div className="head">
          <Tapa libro={elegido} grande />
          <div>
            <h2>{elegido.titulo}</h2>
            {elegido.autor && <span className="small">{elegido.autor}</span>}
          </div>
        </div>
        {elegido.sinopsis && (
          <div>
            <p className={`sinopsis${larga && !expandida ? ' clamp' : ''}`}>{elegido.sinopsis}</p>
            {larga && (
              <button className="btn text" type="button" aria-expanded={expandida} onClick={() => setExpandida((v) => !v)}>
                {expandida ? 'Ver menos' : 'Ver más'}
              </button>
            )}
          </div>
        )}
        <label>Estado
          <select className="field" value={estado} onChange={(e) => setEstado(e.target.value as Estado)}>
            <option value="porleer">Por leer</option><option value="leyendo">Leyendo</option>
            <option value="leido">Leído</option><option value="abandonado">Abandonado</option>
          </select>
        </label>
        <label htmlFor="paginas-edicion">Páginas de tu edición</label>
        <input id="paginas-edicion" className="field" type="number" min={0} inputMode="numeric" aria-describedby="paginas-ayuda" value={paginas} onChange={(e) => setPaginas(e.target.value)} />
        <p className="small" id="paginas-ayuda">
          {!(parseInt(paginas, 10) > 0) && estado === 'leido' ? 'Sin las páginas, este libro no suma en tu Resumen.'
            : elegido.paginas ? 'El número viene del catálogo y cambia según la edición. Fijate en la tuya y corregilo si hace falta.'
              : 'El catálogo no las tiene. Miralas en tu libro.'}
        </p>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="actions">
          <button className="btn text" type="button" onClick={onCancelar}>Cancelar</button>
          <button className="btn" type="button" disabled={guardando} onClick={() => void agregar()}>Agregar a mi biblioteca</button>
        </div>
      </div>
    )
  }

  // Solo vale lo que respondió a lo que está escrito ahora; mientras se espera o se busca, nada viejo.
  const vigente = resultado !== null && resultado.q === q.trim() ? resultado : null
  const sinResultados = !buscando && vigente !== null && vigente.candidatos.length === 0
  const caidos = vigente && vigente.candidatos.length > 0 ? vigente.fallaron : []
  return (
    <div className="dlg">
      <h2>Agregar libro</h2>
      <label>Buscar por título, autor o ISBN
        <input className="field" type="search" role="searchbox" maxLength={200} autoComplete="off" autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div aria-live="polite" className="small">{buscando ? 'Buscando…' : ''}</div>
      {caidos.length > 0 && (
        <p className="small">{caidos.map((p) => NOMBRE[p]).join(' y ')} no respondió; estos resultados pueden estar incompletos.</p>
      )}
      {vigente && vigente.candidatos.length > 0 && (
        <ul className="resultados">
          {vigente.candidatos.map((c) => (
            <li key={`${c.fuente}:${c.fuente_id}`}>
              <button type="button" className="resultado" onClick={() => elegir(c)}>
                <Tapa libro={c} />
                <span><b>{c.titulo}</b>{(c.autor || !!c.paginas) && <small>{[c.autor, c.paginas ? `${c.paginas} páginas` : ''].filter(Boolean).join(' · ')}</small>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sinResultados ? (
        <p>No lo encontramos. <button className="btn text" type="button" onClick={() => onManual(q.trim())}>Cargalo a mano</button></p>
      ) : (
        <button className="btn text manual" type="button" onClick={() => onManual(q.trim())}>Cargalo a mano</button>
      )}
      <div className="actions"><button className="btn text" type="button" onClick={onCancelar}>Cancelar</button></div>
    </div>
  )
}
