import { useEffect, useRef } from 'react'

const CON_POPOVER = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function'

export interface AvisoToast { mensaje: string; accion?: string; alAccionar?: () => void }

interface Props { aviso: AvisoToast | null; onCerrar: () => void }

export default function Toast({ aviso, onCerrar }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // Un <dialog> modal tapa todo lo demás; el popover va a la capa superior para
  // que el aviso se vea también con el detalle abierto (jsdom no lo implementa: ahí es un div común).
  useEffect(() => {
    const el = ref.current
    if (aviso && el && CON_POPOVER && !el.matches(':popover-open')) el.showPopover()
  }, [aviso])
  if (!aviso) return null
  return (
    <div className="toast" role="status" popover={CON_POPOVER ? 'manual' : undefined} ref={ref}>
      <span>{aviso.mensaje}</span>
      {aviso.accion && (
        <button type="button" onClick={() => { onCerrar(); aviso.alAccionar?.() }}>{aviso.accion}</button>
      )}
    </div>
  )
}
