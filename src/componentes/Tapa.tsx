import { useState } from 'react'
import type { Ejemplar } from '../lib/tipos'
import Lomo from './Lomo'

interface Props { ejemplar: Ejemplar; grande?: boolean }

// Tapa del libro; si no hay o no carga, el lomo de color.
export default function Tapa({ ejemplar, grande }: Props) {
  const { titulo, autor, tapa_url } = ejemplar.libro
  const [fallo, setFallo] = useState<string | null>(null)
  if (!tapa_url || fallo === tapa_url) return <Lomo titulo={titulo} autor={autor} grande={grande} />
  return <img className={`tapa${grande ? ' big' : ''}`} src={tapa_url} alt="" loading="lazy" onError={() => setFallo(tapa_url)} />
}
