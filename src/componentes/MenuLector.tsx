import { useEffect, useRef, useState, type FormEvent } from 'react'
import { bloquear, quitarAmistad, reportar } from '../lib/lectores'
import type { Lector, MotivoReporte, Relacion } from '../lib/tipos'
import Confirmar from './Confirmar'
import Modal from './Modal'

const MOTIVOS: [MotivoReporte, string][] = [
  ['spam', 'Spam o propaganda'], ['ofensivo', 'Contenido ofensivo'], ['suplantacion', 'Se hace pasar por otra persona'], ['otro', 'Otro motivo'],
]

interface Props {
  lector: Lector
  onCambio: (r: Relacion) => void
  avisar: (mensaje: string, error?: boolean) => void
}

export default function MenuLector({ lector, onCambio, avisar }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [dialogo, setDialogo] = useState<'eliminar' | 'bloquear' | 'reportar' | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const { id, nombre } = lector

  useEffect(() => {
    if (!abierto) return
    const afuera = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) setAbierto(false) }
    document.addEventListener('pointerdown', afuera)
    return () => document.removeEventListener('pointerdown', afuera)
  }, [abierto])

  const elegir = (d: NonNullable<typeof dialogo>) => () => { boton.current?.focus(); setAbierto(false); setDialogo(d) }
  const cerrar = () => setDialogo(null)

  async function intentar(accion: () => Promise<void>): Promise<boolean> {
    try { await accion(); return true } catch { avisar('No se pudo. Probá de nuevo.', true); return false }
  }

  return (
    <div className="cuenta" ref={raiz} onKeyDown={(e) => { if (e.key === 'Escape' && abierto) { setAbierto(false); boton.current?.focus() } }}>
      <button ref={boton} type="button" className="btn text" aria-label="Más opciones" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>⋯</button>
      {abierto && (
        <div className="menu">
          {lector.relacion === 'amigo' && <button type="button" onClick={elegir('eliminar')}>Eliminar amigo</button>}
          <button type="button" onClick={elegir('bloquear')}>Bloquear</button>
          <button type="button" onClick={elegir('reportar')}>Reportar</button>
        </div>
      )}
      {dialogo === 'eliminar' && (
        <Confirmar titulo="Eliminar amigo" accion="Eliminar" onCerrar={cerrar}
          texto={`¿Eliminar a ${nombre} de tus amigos? Para volver a serlo, hay que pedirlo de nuevo.`}
          onConfirmar={() => intentar(async () => onCambio(await quitarAmistad(id)))} />
      )}
      {dialogo === 'bloquear' && (
        <Confirmar titulo="Bloquear" accion="Bloquear" onCerrar={cerrar}
          texto={`¿Bloquear a ${nombre}? Dejan de verse los dos y se termina la amistad.`}
          onConfirmar={() => intentar(async () => { await bloquear(id); window.location.hash = '#amigos' })} />
      )}
      {dialogo === 'reportar' && <Reportar lector={lector} avisar={avisar} onCerrar={cerrar} />}
    </div>
  )
}

function Reportar({ lector, avisar, onCerrar }: { lector: Lector; avisar: Props['avisar']; onCerrar: () => void }) {
  const [motivo, setMotivo] = useState<MotivoReporte>('spam')
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enviando) return
    setEnviando(true)
    try {
      await reportar(lector.id, motivo, texto.trim())
      avisar('Gracias. Lo vamos a revisar.')
      onCerrar()
    } catch (err) {
      const limite = (err as { message?: string } | null)?.message === 'limite'
      avisar(limite ? 'Ya mandaste muchos reportes hoy. Probá mañana.' : 'No se pudo. Probá de nuevo.', true)
      setEnviando(false)
    }
  }

  return (
    <Modal titulo={`Reportar a ${lector.nombre}`} onCerrar={onCerrar}>
      <form className="dlg" onSubmit={enviar}>
        <h2>Reportar a {lector.nombre}</h2>
        <fieldset className="opciones">
          <legend>¿Qué pasó?</legend>
          {MOTIVOS.map(([k, t]) => (
            <label key={k}><input type="radio" name="motivo" checked={motivo === k} onChange={() => setMotivo(k)} />{t}</label>
          ))}
        </fieldset>
        <label>Contanos más (opcional)
          <textarea className="field" rows={3} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <p className="small" style={{ margin: 0 }}>{lector.nombre} no se entera de este reporte.</p>
        <div className="actions">
          <button type="button" className="btn text" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn" disabled={enviando}>Enviar reporte</button>
        </div>
      </form>
    </Modal>
  )
}
