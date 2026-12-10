export interface AvisoToast { mensaje: string; accion?: string; alAccionar?: () => void }

interface Props { aviso: AvisoToast | null; onCerrar: () => void }

export default function Toast({ aviso, onCerrar }: Props) {
  if (!aviso) return null
  return (
    <div className="toast" role="status">
      <span>{aviso.mensaje}</span>
      {aviso.accion && (
        <button type="button" onClick={() => { onCerrar(); aviso.alAccionar?.() }}>{aviso.accion}</button>
      )}
    </div>
  )
}
