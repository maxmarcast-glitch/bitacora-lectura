import { useRef, useState, type FormEvent } from 'react'
import { mensajeError } from '../../lib/grupos'
import Modal from '../Modal'

interface Props {
  titulo: string
  accion: string
  nombre?: string
  descripcion?: string
  limite?: string
  enviar: (nombre: string, descripcion: string) => Promise<void>
  onCerrar: () => void
}

// Nombre y descripción de un grupo, para crearlo o editarlo.
export default function FormGrupo({ titulo, accion, nombre: n0 = '', descripcion: d0 = '', limite, enviar, onCerrar }: Props) {
  const [nombre, setNombre] = useState(n0)
  const [descripcion, setDescripcion] = useState(d0)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)

  async function mandar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current) return
    if (!nombre.trim()) { setError('Ponele un nombre al grupo.'); return }
    enCurso.current = true
    setError('')
    setEnviando(true)
    try {
      await enviar(nombre.trim(), descripcion.trim())
      onCerrar()
    } catch (err) {
      setError(mensajeError(err, limite))
      enCurso.current = false
      setEnviando(false)
    }
  }

  return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <form className="dlg" noValidate onSubmit={mandar}>
        <h2>{titulo}</h2>
        <label>Nombre<input className="field" maxLength={80} autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label>Descripción (opcional)<textarea className="field" rows={3} maxLength={500} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} /></label>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="btn text" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn" disabled={enviando}>{accion}</button>
        </div>
      </form>
    </Modal>
  )
}
