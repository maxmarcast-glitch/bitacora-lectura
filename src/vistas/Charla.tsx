import { useCallback, useState } from 'react'
import Avatar from '../componentes/Avatar'
import BotonLlego from '../componentes/BotonLlego'
import Hilo from '../componentes/Hilo'
import NoDisponible from '../componentes/NoDisponible'
import { useAviso } from '../componentes/useAviso'
import { borrarComentario, comentar, verCharla } from '../lib/charlas'
import { hashLector } from '../lib/ruta'
import type { CharlaFrase } from '../lib/tipos'
import { useCarga } from '../lib/useCarga'

const quienLee = (c: CharlaFrase) => c.vis === 'todos' ? 'Lo puede leer cualquier persona con cuenta.'
  : c.mia ? 'Lo leen tus amigos.' : `Lo leen los amigos de ${c.dueno.nombre}, aunque no sean amigos tuyos.`

// Una frase compartida con su charla.
export default function Charla({ id }: { id: string }) {
  const { datos: c, fallo, recargar } = useCarga(useCallback(() => verCharla(id), [id]))
  const [avisar, toast] = useAviso()
  const [texto, setTexto] = useState('')

  if (c === null) return <NoDisponible mensaje="Esta frase ya no está disponible." borrador={texto} />
  if (!c) return fallo
    ? <div className="empty"><p role="alert">No pudimos cargar esta charla.</p><button type="button" className="btn tonal" onClick={() => void recargar()}>Probá de nuevo</button></div>
    : <p role="status">Cargando…</p>

  return (
    <div className="amigos charla">
      <h2>{c.mia ? 'Tu frase' : `Frase de ${c.dueno.nombre}`}</h2>
      <article className="quote">
        {!c.mia && <a className="persona-mini" href={hashLector(c.dueno.id)}><Avatar nombre={c.dueno.nombre} foto={c.dueno.foto_url} /><b>{c.dueno.nombre}</b></a>}
        <blockquote>{c.texto}</blockquote>
        {c.nota && <div className="nota">{c.nota}</div>}
        <footer>
          <span><b>{c.titulo}</b>{c.autor ? `, ${c.autor}` : ''}{c.pagina ? ` · pág. ${c.pagina}` : ''}</span>
          {!c.mia && <BotonLlego fraseId={c.id} valor={c.me_llego} avisar={avisar} />}
        </footer>
        {!!c.llegaron?.length && <p className="small">Le llegó a {c.llegaron.map((p) => p.nombre).join(', ')}</p>}
      </article>
      <Hilo titulo="Comentarios" vacio="Todavía no hay comentarios." mensajes={c.comentarios} tipo="comentario" etiqueta="Escribí un comentario"
        nota={quienLee(c)} cerrado={c.compartida ? undefined : 'Esta frase o su libro están en «Solo yo». Compartila para poder charlar sobre ella.'}
        onEnviar={(t) => comentar(c.id, t)} onBorrar={borrarComentario} texto={texto} setTexto={setTexto} viejo={fallo} recargar={recargar} avisar={avisar} />
      {toast}
    </div>
  )
}
