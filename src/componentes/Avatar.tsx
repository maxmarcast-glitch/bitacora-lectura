import { useState } from 'react'
import { imagenConfiable } from '../lib/imagenes'
import { iniciales } from './MenuCuenta'

// Foto de una persona; si no tiene o no carga, sus iniciales. Decorativo: el nombre va siempre al lado.
export default function Avatar({ nombre, foto, grande }: { nombre: string; foto: string | null; grande?: boolean }) {
  const segura = imagenConfiable(foto)
  const [rota, setRota] = useState<string | null>(null)
  return (
    <span className={`persona-foto${grande ? ' big' : ''}`} aria-hidden="true">
      {segura && rota !== segura ? <img src={segura} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setRota(segura)} /> : iniciales(nombre)}
    </span>
  )
}
