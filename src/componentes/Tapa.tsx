import { useState } from 'react'
import type { Ejemplar } from '../lib/tipos'
import { imagenConfiable } from '../lib/imagenes'
import Lomo from './Lomo'

interface DatosTapa { titulo: string; autor: string; tapa_url: string | null }
interface Props { ejemplar?: Ejemplar; libro?: DatosTapa; grande?: boolean }

// Tapa del libro (de un ejemplar o de un candidato de la búsqueda); si no hay o no carga, el lomo de color.
export default function Tapa({ ejemplar, libro, grande }: Props) {
  const { titulo, autor, tapa_url: original } = (ejemplar?.libro ?? libro)!
  const tapa_url = imagenConfiable(original)
  const [fallo, setFallo] = useState<string | null>(null)
  if (!tapa_url || fallo === tapa_url) return <Lomo titulo={titulo} autor={autor} grande={grande} />
  return <img className={`tapa${grande ? ' big' : ''}`} src={tapa_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFallo(tapa_url)} />
}
