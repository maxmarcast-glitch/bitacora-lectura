import { hashFrase } from '../lib/ruta'
import type { EstadoFrase } from '../lib/tipos'
import BotonLlego from './BotonLlego'

interface Props { fraseId: string; estado?: EstadoFrase; mia?: boolean; avisar: (mensaje: string, error?: boolean) => void }

// Debajo de una frase compartida: "Me llegó" (si es ajena) y la entrada a su charla.
export default function AccionesFrase({ fraseId, estado, mia, avisar }: Props) {
  const n = estado?.comentarios ?? 0
  const llegaron = estado?.llegaron ?? 0
  return (
    <span className="inline acciones-frase">
      {!mia && <BotonLlego fraseId={fraseId} valor={!!estado?.me_llego} avisar={avisar} />}
      <a className="mini" href={hashFrase(fraseId)}>{n ? `Comentarios (${n})` : mia ? 'Comentarios' : 'Comentar'}</a>
      {mia && llegaron > 0 && <a className="mini" href={hashFrase(fraseId)}>Le llegó a {llegaron} {llegaron === 1 ? 'persona' : 'personas'}</a>}
    </span>
  )
}
