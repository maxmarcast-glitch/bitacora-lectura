import type { Visibilidad } from '../lib/tipos'

const OPCIONES: { valor: Visibilidad; texto: string }[] = [
  { valor: 'privado', texto: 'Solo yo' },
  { valor: 'amigos', texto: 'Amigos' },
  { valor: 'todos', texto: 'Todos' },
]

interface Props { valor: Visibilidad; onCambio: (v: Visibilidad) => void; etiqueta: string }

export default function SelectorVisibilidad({ valor, onCambio, etiqueta }: Props) {
  return (
    <label>
      {etiqueta}
      <select className="field" value={valor} onChange={(e) => onCambio(e.target.value as Visibilidad)}>
        {OPCIONES.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
      </select>
    </label>
  )
}
