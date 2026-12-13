import { fechaHora } from '../lib/bitacora'
import { hashFrase, hashRecomendacion } from '../lib/ruta'
import type { Novedad } from '../lib/tipos'
import Avatar from './Avatar'

function que(n: Novedad) {
  const libro = `«${n.titulo}»`
  if (n.tipo === 'recomendacion') return n.respuesta ? `te escribió sobre ${libro}` : `te recomendó ${libro}`
  return n.mia ? `comentó tu frase de ${libro}` : `contestó en su frase de ${libro}`
}

// Lo que llegó de otras personas: recomendaciones, respuestas y comentarios.
export default function ParaVos({ items }: { items: Novedad[] }) {
  if (!items.length) return null
  return (
    <section className="panel" aria-label="Para vos">
      <h3>Para vos</h3>
      <ul className="personas">
        {items.map((n) => (
          <li key={n.tipo + n.id} className="persona novedad">
            <a href={n.tipo === 'comentario' ? hashFrase(n.id) : hashRecomendacion(n.id)}>
              <Avatar nombre={n.persona.nombre} foto={n.persona.foto_url} />
              <span className="persona-txt">
                <span><b>{n.persona.nombre}</b> {que(n)}</span>
                <span className="small recorte">{n.texto}</span>
                <span className="small">{n.nuevo && <span className="nuevo">Nuevo</span>} {fechaHora(n.fecha)}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
