import { useRef, useState, type FormEvent } from 'react'
import { motivoError } from '../lib/rpc'
import type { MotivoReporte } from '../lib/tipos'
import Modal from './Modal'

const MOTIVOS: [MotivoReporte, string][] = [
  ['spam', 'Spam o propaganda'], ['ofensivo', 'Contenido ofensivo'], ['suplantacion', 'Se hace pasar por otra persona'], ['otro', 'Otro motivo'],
]

interface Props {
  titulo: string
  nombre: string
  enviar: (motivo: MotivoReporte, texto: string) => Promise<void>
  avisar: (mensaje: string, error?: boolean) => void
  onCerrar: () => void
}

export default function Reportar({ titulo, nombre, enviar, avisar, onCerrar }: Props) {
  const [motivo, setMotivo] = useState<MotivoReporte>('spam')
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)

  async function mandar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current) return
    enCurso.current = true
    setEnviando(true)
    try {
      await enviar(motivo, texto.trim())
      avisar('Gracias. Lo vamos a revisar.')
      onCerrar()
    } catch (err) {
      avisar(motivoError(err) === 'limite' ? 'Ya mandaste muchos reportes hoy. Probá mañana.' : 'No se pudo. Probá de nuevo.', true)
      enCurso.current = false
      setEnviando(false)
    }
  }

  return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <form className="dlg" onSubmit={mandar}>
        <h2>{titulo}</h2>
        <fieldset className="opciones">
          <legend>¿Qué pasó?</legend>
          {MOTIVOS.map(([k, t]) => (
            <label key={k}><input type="radio" name="motivo" checked={motivo === k} onChange={() => setMotivo(k)} />{t}</label>
          ))}
        </fieldset>
        <label>Contanos más (opcional)
          <textarea className="field" rows={3} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <p className="small" style={{ margin: 0 }}>{nombre} no se entera de este reporte.</p>
        <div className="actions">
          <button type="button" className="btn text" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn" disabled={enviando}>Enviar reporte</button>
        </div>
      </form>
    </Modal>
  )
}
