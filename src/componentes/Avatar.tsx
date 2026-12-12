import { useState } from 'react'
import { iniciales } from './MenuCuenta'

// Foto de una persona; si no tiene o no carga, sus iniciales. Decorativo: el nombre va siempre al lado.
export default function Avatar({ nombre, foto, grande }: { nombre: string; foto: string | null; grande?: boolean }) {
  const [rota, setRota] = useState<string | null>(null)
  return (
    <span className={`persona-foto${grande ? ' big' : ''}`} aria-hidden="true">
      {foto && rota !== foto ? <img src={foto} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setRota(foto)} /> : iniciales(nombre)}
    </span>
  )
}
