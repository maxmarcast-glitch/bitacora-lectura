import { useEffect, useRef, type ReactNode } from 'react'

interface Props { titulo: string; onCerrar: () => void; children: ReactNode }

// <dialog> modal. jsdom no implementa showModal, ahí se abre con el atributo.
export default function Modal({ titulo, onCerrar, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d || d.open) return
    if (typeof d.showModal === 'function') d.showModal()
    else d.setAttribute('open', '')
  }, [])
  return (
    <dialog ref={ref} aria-label={titulo} onClose={onCerrar} onCancel={(e) => { e.preventDefault(); onCerrar() }}>
      {children}
      <div aria-live="polite" data-toast-region />
    </dialog>
  )
}
