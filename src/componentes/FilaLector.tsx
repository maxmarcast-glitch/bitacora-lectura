import type { ReactNode } from 'react'
import { hashLector } from '../lib/ruta'
import type { Lector } from '../lib/tipos'
import Avatar from './Avatar'

// Una persona en una lista: foto, nombre y qué está leyendo (o su bio). Lleva a su perfil.
export default function FilaLector({ lector, children }: { lector: Lector; children?: ReactNode }) {
  const detalle = lector.leyendo.length ? `Leyendo ${lector.leyendo.join(', ')}` : lector.bio
  return (
    <li className="persona">
      <a href={hashLector(lector.id)}>
        <Avatar nombre={lector.nombre} foto={lector.foto_url} />
        <span className="persona-txt">
          <b>{lector.nombre}</b>
          {detalle && <span className="small">{detalle}</span>}
        </span>
      </a>
      {children}
    </li>
  )
}
