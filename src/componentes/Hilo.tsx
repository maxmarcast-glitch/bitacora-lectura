import { useId, useRef, useState, type FormEvent } from 'react'
import { fechaHora } from '../lib/bitacora'
import { reportarContenido } from '../lib/charlas'
import { hashLector } from '../lib/ruta'
import { motivoError } from '../lib/rpc'
import type { Mensaje, TipoContenido } from '../lib/tipos'
import Avatar from './Avatar'
import Confirmar from './Confirmar'
import { Borrador } from './NoDisponible'
import Reportar from './Reportar'

interface Props {
  titulo: string
  vacio: string
  mensajes: Mensaje[]
  // Lo guarda la vista: si la charla deja de estar disponible, no se pierde.
  texto: string
  setTexto: (texto: string) => void
  // La última lectura falló: lo que se ve puede estar viejo.
  viejo: boolean
  tipo: TipoContenido
  etiqueta: string
  // Quién va a leer lo que se escriba.
  nota?: string
  // Si no se puede escribir, por qué.
  cerrado?: string
  onEnviar: (texto: string) => Promise<unknown>
  onBorrar: (id: string) => Promise<unknown>
  // Vuelve a leer la charla; no falla (la vista se ocupa del error).
  recargar: () => Promise<void>
  avisar: (mensaje: string, error?: boolean) => void
}

export default function Hilo({ titulo, vacio, mensajes, texto, setTexto, viejo, tipo, etiqueta, nota, cerrado, onEnviar, onBorrar, recargar, avisar }: Props) {
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)
  const [borrar, setBorrar] = useState<Mensaje | null>(null)
  const [reportar, setReportar] = useState<Mensaje | null>(null)
  const idNota = useId()
  const limpio = texto.trim()

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current || !limpio) return
    enCurso.current = true
    setEnviando(true)
    try {
      await onEnviar(limpio)
      setTexto('')
      avisar('Enviado.')
      await recargar()
    } catch (err) {
      const m = motivoError(err)
      avisar(m === 'limite' ? 'Escribiste mucho en poco tiempo. Esperá un rato.' : m === 'no_disponible' ? 'Esta charla ya no está disponible.' : 'No se pudo enviar. Probá de nuevo.', true)
    } finally {
      enCurso.current = false
      setEnviando(false)
    }
  }

  return (
    <section className="panel hilo" aria-label={titulo}>
      <h3>{titulo}</h3>
      {!mensajes.length ? <p className="small">{vacio}</p> : (
        <ul aria-label={titulo}>
          {mensajes.map((m) => (
            <li key={m.id}>
              <Avatar nombre={m.autor.nombre} foto={m.autor.foto_url} />
              <div>
                <span>{m.mio ? <b>Vos</b> : <a href={hashLector(m.autor.id)}>{m.autor.nombre}</a>} <span className="small">{fechaHora(m.creado)}</span></span>
                <p>{m.texto}</p>
                <span className="inline">
                  {m.borrable && <button type="button" className="mini" aria-label={m.mio ? 'Borrar lo que escribiste' : `Borrar lo que escribió ${m.autor.nombre}`} onClick={() => setBorrar(m)}>Borrar</button>}
                  {!m.mio && <button type="button" className="mini" aria-label={`Reportar lo que escribió ${m.autor.nombre}`} onClick={() => setReportar(m)}>Reportar</button>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {viejo && <p className="err" role="alert">No pudimos actualizar la charla. <button type="button" className="mini" onClick={() => void recargar()}>Actualizar</button></p>}
      {cerrado ? <><p className="small">{cerrado}</p><Borrador texto={texto} /></> : (
        <form onSubmit={enviar}>
          <label>{etiqueta}
            <textarea className="field" rows={3} maxLength={1000} aria-describedby={nota ? idNota : undefined} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          {nota && <p className="small" id={idNota}>{nota}</p>}
          <div className="actions"><button type="submit" className="btn" disabled={enviando || !limpio}>Enviar</button></div>
        </form>
      )}
      {borrar && (
        <Confirmar titulo="Borrar" accion="Borrar" texto="¿Borrar este mensaje? No se puede deshacer." onCerrar={() => setBorrar(null)}
          onConfirmar={async () => {
            try { await onBorrar(borrar.id); await recargar(); return true } catch { avisar('No se pudo borrar. Probá de nuevo.', true); return false }
          }} />
      )}
      {reportar && (
        <Reportar titulo="Reportar mensaje" nombre={reportar.autor.nombre} avisar={avisar} onCerrar={() => setReportar(null)}
          enviar={(motivo, t) => reportarContenido(tipo, reportar.id, motivo, t)} />
      )}
    </section>
  )
}
