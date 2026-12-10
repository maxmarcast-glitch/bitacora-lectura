import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { regionSuperior, suscribirRegiones } from './regionesToast'

export interface AvisoToast { mensaje: string; error?: boolean; accion?: string; alAccionar?: () => void }

interface Props { aviso: AvisoToast | null; onCerrar: () => void }

// Las regiones vivas existen antes de que llegue el texto (así se anuncia). Con un <dialog> modal
// abierto el resto de la página es inerte, así que el aviso se dibuja en las regiones del modal de
// más arriba, también si el modal se abre después. Los errores van a una región asertiva aparte.
export default function Toast({ aviso, onCerrar }: Props) {
  const modal = useSyncExternalStore(suscribirRegiones, regionSuperior)
  const contenido = aviso && (
    <div className="toast">
      <span>{aviso.mensaje}</span>
      {aviso.accion && (
        <button type="button" onClick={() => { onCerrar(); aviso.alAccionar?.() }}>{aviso.accion}</button>
      )}
    </div>
  )
  const error = !!aviso?.error
  return (
    <>
      <div aria-live="polite">{!modal && !error && contenido}</div>
      <div aria-live="assertive" aria-atomic="true">{!modal && error && contenido}</div>
      {modal && contenido && createPortal(contenido, error ? modal.alertas : modal.cortes)}
    </>
  )
}
