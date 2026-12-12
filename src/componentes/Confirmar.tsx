import { useState } from 'react'
import Modal from './Modal'

interface Props {
  titulo: string
  texto: string
  accion: string
  // Se cierra solo si resuelve true; si no, queda abierto para reintentar.
  onConfirmar: () => Promise<boolean>
  onCerrar: () => void
}

export default function Confirmar({ titulo, texto, accion, onConfirmar, onCerrar }: Props) {
  const [esperando, setEsperando] = useState(false)
  async function confirmar() {
    if (esperando) return
    setEsperando(true)
    const ok = await onConfirmar()
    setEsperando(false)
    if (ok) onCerrar()
  }
  return (
    <Modal titulo={titulo} onCerrar={onCerrar}>
      <div className="dlg">
        <h2>{titulo}</h2>
        <p style={{ margin: 0 }}>{texto}</p>
        <div className="actions">
          <button type="button" className="btn text" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="btn danger" disabled={esperando} onClick={() => void confirmar()}>{accion}</button>
        </div>
      </div>
    </Modal>
  )
}
