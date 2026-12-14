import { useRef, useState, type FormEvent } from 'react'
import { fecha } from '../../lib/bitacora'
import { dejarCierre, mensajeError } from '../../lib/grupos'
import type { Grupo } from '../../lib/tipos'
import Estrellas from '../Estrellas'
import Tapa from '../Tapa'

interface Props { grupo: Grupo; recargar: () => Promise<void>; avisar: (mensaje: string, error?: boolean) => void }

// Un libro ya leído en el grupo: qué le pareció a cada uno.
export default function Cierre({ grupo: g, recargar, avisar }: Props) {
  const { ronda: r } = g
  const libro = r.libro!
  const mio = r.cierres.find((c) => c.mio)
  const [puntaje, setPuntaje] = useState(mio?.puntaje ?? 0)
  const [texto, setTexto] = useState(mio?.texto ?? '')
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)
  const otros = r.cierres.filter((c) => !c.mio)

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current) return
    enCurso.current = true
    setEnviando(true)
    try {
      await dejarCierre(r.id, puntaje, texto.trim())
      avisar('Guardado.')
      await recargar()
    } catch (err) {
      avisar(mensajeError(err), true)
    } finally {
      enCurso.current = false
      setEnviando(false)
    }
  }

  return (
    <section className="panel recomendado" aria-label="Libro leído en el grupo">
      <div className="head">
        <Tapa libro={libro} grande />
        <div>
          <span className="eyebrow">Leído en el grupo</span>
          <h3>{libro.titulo}</h3>
          <span className="book-author">{libro.autor || 'Autor sin indicar'}</span>
          {r.terminada && <span className="small">Terminó el {fecha(new Date(r.terminada).toLocaleDateString('en-CA'))}</span>}
        </div>
      </div>
      {otros.length > 0 && (
        <ul className="personas" aria-label="Qué les pareció">
          {otros.map((c) => <li key={c.persona.id}><b>{c.persona.nombre}</b> <Estrellas valor={c.puntaje} />{c.texto && <p>{c.texto}</p>}</li>)}
        </ul>
      )}
      <form className="lectura" onSubmit={guardar}>
        <b>¿Qué te pareció?</b>
        <Estrellas valor={puntaje} onCambio={setPuntaje} />
        <label>En una línea (opcional)<textarea className="field" rows={2} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <p className="small">Lo ve el grupo. El puntaje de tu Biblioteca no cambia.</p>
        <div className="actions"><button type="submit" className="btn tonal" disabled={enviando || (!mio && !puntaje && !texto.trim())}>Guardar</button></div>
      </form>
    </section>
  )
}
