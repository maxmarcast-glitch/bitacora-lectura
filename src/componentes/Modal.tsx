import { useEffect, useRef, type ReactNode } from 'react'
import { registrarRegion } from './regionesToast'

interface Props { titulo: string; onCerrar: () => void; children: ReactNode }

// <dialog> modal. jsdom no implementa showModal, ahí se abre con el atributo.
export default function Modal({ titulo, onCerrar, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const cortes = useRef<HTMLDivElement>(null)
  const alertas = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d || d.open) return
    if (typeof d.showModal === 'function') d.showModal()
    else d.setAttribute('open', '')
  }, [])
  // Ya abierto: publica sus regiones vivas para que los avisos se vean y se lean sobre el modal.
  useEffect(() => registrarRegion({ cortes: cortes.current!, alertas: alertas.current! }), [])
  return (
    <dialog ref={ref} aria-label={titulo} onClose={onCerrar} onCancel={(e) => { e.preventDefault(); onCerrar() }}>
      {children}
      <div aria-live="polite" ref={cortes} />
      <div aria-live="assertive" aria-atomic="true" ref={alertas} />
    </dialog>
  )
}
