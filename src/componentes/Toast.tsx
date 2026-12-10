import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'

export interface AvisoToast { mensaje: string; error?: boolean; accion?: string; alAccionar?: () => void }

interface Props { aviso: AvisoToast | null; onCerrar: () => void }

// Región viva que existe antes de que llegue el texto. Con un <dialog> modal abierto el resto de
// la página es inerte (los lectores de pantalla no la leen), así que el aviso se dibuja dentro
// de la región que cada Modal trae (data-toast-region); si no hay modal, en la región de la página.
export default function Toast({ aviso, onCerrar }: Props) {
  const [destino, setDestino] = useState<Element | null>(null)
  // Después del commit, para no apuntar a un diálogo que se acaba de cerrar.
  useLayoutEffect(() => { setDestino(aviso ? document.querySelector('dialog[open] [data-toast-region]') : null) }, [aviso])
  const enDialogo = destino?.isConnected ? destino : null
  const contenido = aviso && (
    <div className="toast" role={aviso.error ? 'alert' : undefined}>
      <span>{aviso.mensaje}</span>
      {aviso.accion && (
        <button type="button" onClick={() => { onCerrar(); aviso.alAccionar?.() }}>{aviso.accion}</button>
      )}
    </div>
  )
  return (
    <>
      <div aria-live="polite" data-toast-region>{enDialogo ? null : contenido}</div>
      {enDialogo && createPortal(contenido, enDialogo)}
    </>
  )
}
