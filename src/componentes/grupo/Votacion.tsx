import { useEffect, useRef, useState, type FormEvent } from 'react'
import { listarEjemplares } from '../../lib/datos'
import { borrarPropuesta, elegirLibro, mensajeError, proponerLibro, votar } from '../../lib/grupos'
import type { Ejemplar, Grupo, Propuesta } from '../../lib/tipos'
import Confirmar from '../Confirmar'
import Modal from '../Modal'
import Tapa from '../Tapa'

interface Props { grupo: Grupo; recargar: () => Promise<void>; avisar: (mensaje: string, error?: boolean) => void }

const votos = (n: number) => `${n} ${n === 1 ? 'voto' : 'votos'}`

// Proponer libros de la biblioteca, votar uno y, si coordino, cerrar la votación.
export default function Votacion({ grupo: g, recargar, avisar }: Props) {
  const { propuestas } = g.ronda
  const [dialogo, setDialogo] = useState<'proponer' | 'cerrar' | null>(null)
  const [quitar, setQuitar] = useState<Propuesta | null>(null)
  const [esperando, setEsperando] = useState(false)
  const enCurso = useRef(false)

  const mejor = Math.max(0, ...propuestas.map((p) => p.votos))
  const primeras = mejor ? propuestas.filter((p) => p.votos === mejor) : []

  async function votarPor(p: Propuesta) {
    if (enCurso.current || p.mi_voto) return
    enCurso.current = true
    setEsperando(true)
    try {
      await votar(p.id)
      avisar(`Votaste por «${p.libro.titulo}».`)
    } catch (e) {
      avisar(mensajeError(e), true)
    }
    await recargar()
    enCurso.current = false
    setEsperando(false)
  }

  return (
    <section className="panel" aria-labelledby="votacion">
      <h3 id="votacion">¿Qué leemos?</h3>
      <p className="small">Cada persona puede proponer hasta 3 libros y tiene un voto, que puede cambiar hasta que se cierre la votación.</p>
      {!propuestas.length ? <p>Todavía no hay propuestas.</p> : (
        <ul className="propuestas" aria-label="Libros propuestos">
          {propuestas.map((p) => (
            <li key={p.id}>
              <Tapa libro={p.libro} />
              <div>
                <b>{p.libro.titulo}</b>
                <span className="small">{[p.libro.autor, p.libro.paginas ? `${p.libro.paginas} páginas` : ''].filter(Boolean).join(' · ')}</span>
                <span className="small">{p.mia ? 'Lo propusiste vos' : `Lo propuso ${p.persona?.nombre ?? 'alguien del grupo'}`}</span>
                {p.motivo && <p>{p.motivo}</p>}
                <span className="inline">
                  <button type="button" className="mini" aria-pressed={p.mi_voto} disabled={esperando} aria-label={p.mi_voto ? `Tu voto: ${p.libro.titulo}` : `Votar por ${p.libro.titulo}`} onClick={() => void votarPor(p)}>
                    {p.mi_voto ? 'Tu voto' : 'Votar'}
                  </button>
                  <span className="small">{votos(p.votos)}</span>
                  {(p.mia || g.coordino) && <button type="button" className="mini" aria-label={`Quitar la propuesta ${p.libro.titulo}`} onClick={() => setQuitar(p)}>Quitar</button>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        {g.coordino && primeras.length > 0 && <button type="button" className="btn text" onClick={() => setDialogo('cerrar')}>Cerrar la votación</button>}
        <button type="button" className="btn tonal" onClick={() => setDialogo('proponer')}>Proponer un libro</button>
      </div>
      {g.coordino && !!propuestas.length && !primeras.length && <p className="small">Vas a poder cerrar la votación cuando haya al menos un voto.</p>}

      {dialogo === 'proponer' && <Proponer grupo={g} recargar={recargar} avisar={avisar} onCerrar={() => setDialogo(null)} />}
      {dialogo === 'cerrar' && primeras.length > 0 && <Cerrar primeras={primeras} recargar={recargar} avisar={avisar} onCerrar={() => setDialogo(null)} />}
      {quitar && (
        <Confirmar titulo="Quitar propuesta" accion="Quitar" texto={`¿Quitar «${quitar.libro.titulo}» de la votación?${quitar.votos ? ' También se pierden sus votos.' : ''}`} onCerrar={() => setQuitar(null)}
          onConfirmar={async () => {
            try { await borrarPropuesta(quitar.id); await recargar(); return true } catch (e) { avisar(mensajeError(e), true); return false }
          }} />
      )}
    </section>
  )
}

function Cerrar({ primeras, recargar, avisar, onCerrar }: { primeras: Propuesta[]; recargar: () => Promise<void>; avisar: Props['avisar']; onCerrar: () => void }) {
  const empate = primeras.length > 1
  const [marcada, setElegida] = useState('')
  // Los votos pueden cambiar con esto abierto: vale solo si sigue entre las más votadas.
  const elegida = empate ? primeras.find((p) => p.id === marcada)?.id : primeras[0].id
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)

  async function cerrar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current) return
    if (!elegida) { setError('Elegí cuál van a leer.'); return }
    enCurso.current = true
    setEnviando(true)
    try {
      await elegirLibro(elegida)
      avisar('Listo: ya tienen libro.')
    } catch (err) {
      avisar(mensajeError(err), true)
    }
    await recargar()
    onCerrar()
  }

  return (
    <Modal titulo="Cerrar la votación" onCerrar={onCerrar}>
      <form className="dlg" noValidate onSubmit={cerrar}>
        <h2>Cerrar la votación</h2>
        {empate ? (
          <fieldset className="opciones">
            <legend>Hay empate. ¿Cuál leen?</legend>
            {primeras.map((p) => <label key={p.id}><input type="radio" name="elegida" checked={elegida === p.id} onChange={() => setElegida(p.id)} />{p.libro.titulo}</label>)}
          </fieldset>
        ) : <p style={{ margin: 0 }}>Gana «{primeras[0].libro.titulo}» con {votos(primeras[0].votos)}. Después de cerrar ya no se puede votar.</p>}
        {error && <p className="err" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn text" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn" disabled={enviando}>Empezar a leerlo</button>
        </div>
      </form>
    </Modal>
  )
}

function Proponer({ grupo: g, recargar, avisar, onCerrar }: Props & { onCerrar: () => void }) {
  const [libros, setLibros] = useState<Ejemplar[] | null>(null)
  const [fallo, setFallo] = useState(false)
  const [libro, setLibro] = useState('')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)

  useEffect(() => {
    let vigente = true
    listarEjemplares()
      .then((l) => vigente && setLibros([...l].sort((a, b) => a.libro.titulo.localeCompare(b.libro.titulo, 'es'))))
      .catch(() => vigente && setFallo(true))
    return () => { vigente = false }
  }, [])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current) return
    if (!libro) { setError('Elegí un libro.'); return }
    enCurso.current = true
    setError('')
    setEnviando(true)
    try {
      await proponerLibro(g.id, libro, motivo.trim())
      avisar('Propuesta agregada.')
      await recargar()
      onCerrar()
    } catch (err) {
      setError(mensajeError(err, 'Ya propusiste 3 libros. Quitá uno para proponer otro.'))
      enCurso.current = false
      setEnviando(false)
    }
  }

  const cerrar = <button type="button" className="btn text" onClick={onCerrar}>Cancelar</button>
  return (
    <Modal titulo="Proponer un libro" onCerrar={onCerrar}>
      <form className="dlg" noValidate onSubmit={enviar}>
        <h2>Proponer un libro</h2>
        {fallo ? <><p className="err" role="alert">No pudimos cargar tu biblioteca. Cerrá y probá de nuevo.</p><div className="actions">{cerrar}</div></>
          : !libros ? <p role="status">Cargando…</p>
            : !libros.length ? <><p>Se proponen libros de tu Biblioteca y todavía no tenés ninguno. <a href="#biblioteca?agregar=1">Agregar un libro</a></p><div className="actions">{cerrar}</div></>
              : (
                <>
                  <label>Libro
                    <select className="field" value={libro} onChange={(e) => setLibro(e.target.value)}>
                      <option value="">Elegí uno de tu Biblioteca</option>
                      {libros.map((e) => <option key={e.id} value={e.libro_id}>{e.libro.titulo}{e.libro.autor && ` · ${e.libro.autor}`}</option>)}
                    </select>
                  </label>
                  <p className="small" style={{ margin: 0 }}>Si no está, <a href="#biblioteca?agregar=1">agregalo a tu Biblioteca</a> y volvé.</p>
                  <label>Por qué (opcional)<textarea className="field" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
                  {error && <p className="err" role="alert">{error}</p>}
                  <div className="actions">{cerrar}<button type="submit" className="btn" disabled={enviando}>Proponer</button></div>
                </>
              )}
      </form>
    </Modal>
  )
}
