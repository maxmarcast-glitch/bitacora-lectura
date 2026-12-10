import { colorLomo, inicialesLomo } from '../lib/bitacora'

interface Props { titulo: string; autor: string; grande?: boolean }

export default function Lomo({ titulo, autor, grande }: Props) {
  return (
    <span className={`spine${grande ? ' big' : ''}`} style={{ background: `hsl(${colorLomo(titulo, autor)} 42% 36%)` }} aria-hidden="true">
      {inicialesLomo(titulo)}
    </span>
  )
}
