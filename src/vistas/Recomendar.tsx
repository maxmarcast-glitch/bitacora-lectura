import { useEffect, useRef, useState, type FormEvent } from 'react'
import Avatar from '../componentes/Avatar'
import Modal from '../componentes/Modal'
import { recomendar } from '../lib/charlas'
import { misLectores } from '../lib/lectores'
import { motivoError } from '../lib/rpc'
import type { Ejemplar, Frase, Lector } from '../lib/tipos'

interface Props { ejemplar: Ejemplar; frases: Frase[]; avisar: (mensaje: string, error?: boolean) => void; onCerrar: () => void }

const corta = (t: string) => (t.length > 60 ? `${t.slice(0, 60).trimEnd()}…` : t)

export default function Recomendar({ ejemplar, frases, avisar, onCerrar }: Props) {
  const [amigos, setAmigos] = useState<Lector[] | null>(null)
  const [fallo, setFallo] = useState(false)
  const [elegidos, setElegidos] = useState<string[]>([])
  const [mensaje, setMensaje] = useState('')
  const [origen, setOrigen] = useState('') // '', 'otro' o el id de una frase
  const [fragmento, setFragmento] = useState('')
  const [pagina, setPagina] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)

  useEffect(() => {
    let vigente = true
    misLectores().then((l) => vigente && setAmigos(l.filter((x) => x.relacion === 'amigo'))).catch(() => vigente && setFallo(true))
    return () => { vigente = false }
  }, [])

  const frase = frases.find((f) => f.id === origen)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current) return
    if (!elegidos.length) { setError('Elegí al menos a una persona.'); return }
    if (!mensaje.trim()) { setError('Escribí un mensaje: por qué le va a gustar.'); return }
    enCurso.current = true
    setError('')
    setEnviando(true)
    try {
      await recomendar({
        libro: ejemplar.libro_id, personas: elegidos, mensaje: mensaje.trim(),
        fragmento: frase ? frase.texto : origen === 'otro' ? fragmento.trim() : '',
        pagina: frase ? frase.pagina || null : origen === 'otro' ? parseInt(pagina, 10) || null : null,
      })
      const nombres = (amigos ?? []).filter((x) => elegidos.includes(x.id)).map((x) => x.nombre)
      avisar(nombres.length === 1 ? `Se lo recomendaste a ${nombres[0]}.` : `Se lo recomendaste a ${nombres.length} personas.`)
      onCerrar()
    } catch (err) {
      const m = motivoError(err)
      setError(m === 'limite' ? 'Mandaste muchas recomendaciones hoy. Probá mañana.'
        : m === 'no_disponible' ? 'No se envió: alguna de esas personas ya no es tu amigo. Cerrá esta ventana y volvé a elegir.' : 'No se pudo enviar. Probá de nuevo.')
    } finally {
      enCurso.current = false
      setEnviando(false)
    }
  }

  const cerrar = <button type="button" className="btn text" onClick={onCerrar}>Cancelar</button>
  let cuerpo
  if (fallo) cuerpo = <><p className="err" role="alert">No pudimos cargar tus amigos. Cerrá y probá de nuevo.</p><div className="actions">{cerrar}</div></>
  else if (!amigos) cuerpo = <p role="status">Cargando…</p>
  else if (!amigos.length) cuerpo = <><p>Todavía no tenés amigos en la app. Buscalos por su nombre en <a href="#amigos">Amigos</a>.</p><div className="actions">{cerrar}</div></>
  else cuerpo = (
    <>
      <fieldset className="opciones">
        <legend>¿A quién?</legend>
        {amigos.map((x) => (
          <label key={x.id}>
            <input type="checkbox" aria-label={x.nombre} checked={elegidos.includes(x.id)} onChange={(e) => setElegidos((l) => (e.target.checked ? [...l, x.id] : l.filter((y) => y !== x.id)))} />
            <Avatar nombre={x.nombre} foto={x.foto_url} />{x.nombre}
          </label>
        ))}
      </fieldset>
      {elegidos.length > 1 && <p className="small" style={{ margin: 0 }}>Cada persona la recibe por separado y no ve lo que contestan las demás.</p>}
      <label>Tu mensaje
        <textarea className="field" rows={3} maxLength={1000} placeholder="Por qué le va a gustar" value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
      </label>
      <label>Sumar un fragmento
        <select className="field" value={origen} onChange={(e) => setOrigen(e.target.value)}>
          <option value="">Sin fragmento</option>
          {frases.map((f) => <option key={f.id} value={f.id}>{corta(f.texto)}</option>)}
          <option value="otro">Escribir otro</option>
        </select>
      </label>
      {frase && <p className="small" style={{ margin: 0 }}>Se manda una copia. Tu frase sigue con la misma privacidad.</p>}
      {origen === 'otro' && (
        <>
          <label>Fragmento<textarea className="field" rows={4} maxLength={5000} value={fragmento} onChange={(e) => setFragmento(e.target.value)} /></label>
          <label>Página (opcional)<input className="field" type="number" min={1} max={100000} inputMode="numeric" value={pagina} onChange={(e) => setPagina(e.target.value)} /></label>
        </>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      <div className="actions">{cerrar}<button type="submit" className="btn" disabled={enviando}>Recomendar</button></div>
    </>
  )
  const titulo = `Recomendar «${ejemplar.libro.titulo}»`
  return <Modal titulo={titulo} onCerrar={onCerrar}><form className="dlg" noValidate onSubmit={enviar}><h2>{titulo}</h2>{cuerpo}</form></Modal>
}
