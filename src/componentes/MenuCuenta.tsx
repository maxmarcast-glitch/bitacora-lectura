import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

export function iniciales(nombre: string | undefined): string {
  const letras = (nombre ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => [...p][0].toUpperCase())
  return letras.join('') || '?'
}

interface Props {
  foto: string | null
  nombre: string | undefined
  activo: boolean
  onSalir: () => void
}

export default function MenuCuenta({ foto, nombre, activo, onSalir }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [fotoRota, setFotoRota] = useState<string | null>(null) // la URL que falló; si cambia la foto se vuelve a intentar
  const raiz = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)

  const items = () => Array.from(raiz.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])

  // Cierra el menú; si el foco estaba adentro (el ítem se desmonta) vuelve al botón.
  const cerrar = (devolverFoco = false) => {
    const dentro = !!raiz.current?.contains(document.activeElement) && document.activeElement !== boton.current
    setAbierto(false)
    if (devolverFoco || dentro) boton.current?.focus()
  }

  useEffect(() => {
    if (abierto) items()[0]?.focus()
  }, [abierto])

  useEffect(() => {
    if (!abierto) return
    const afuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false)
    }
    const alCambiarHash = () => cerrar()
    document.addEventListener('pointerdown', afuera)
    window.addEventListener('hashchange', alCambiarHash)
    return () => {
      document.removeEventListener('pointerdown', afuera)
      window.removeEventListener('hashchange', alCambiarHash)
    }
  }, [abierto])

  const teclas = (e: KeyboardEvent) => {
    if (!abierto) return
    if (e.key === 'Escape') {
      e.preventDefault()
      cerrar(true)
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const lista = items()
    const i = lista.indexOf(document.activeElement as HTMLElement)
    const paso = e.key === 'ArrowDown' ? 1 : -1
    lista[(i + paso + lista.length) % lista.length]?.focus()
  }

  return (
    <div className="cuenta" ref={raiz} onKeyDown={teclas}>
      <button
        ref={boton}
        type="button"
        className="me"
        aria-label="Tu cuenta"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-current={activo ? 'page' : undefined}
        onClick={() => setAbierto((a) => !a)}
      >
        {foto && foto !== fotoRota ? <img src={foto} alt="" onError={() => setFotoRota(foto)} /> : <span aria-hidden="true">{iniciales(nombre)}</span>}
      </button>
      {abierto && (
        <div className="menu" role="menu" aria-label="Tu cuenta">
          <a role="menuitem" href="#configuracion" onClick={() => cerrar(true)}>Configuración</a>
          <button type="button" role="menuitem" onClick={() => { setAbierto(false); onSalir() }}>Salir</button>
        </div>
      )}
    </div>
  )
}
