import { useCallback, useRef, useState } from 'react'
import Avatar from '../componentes/Avatar'
import Confirmar from '../componentes/Confirmar'
import Hilo from '../componentes/Hilo'
import NoDisponible from '../componentes/NoDisponible'
import Reportar from '../componentes/Reportar'
import Tapa from '../componentes/Tapa'
import { useAviso } from '../componentes/useAviso'
import { borrarRecomendacion, borrarRespuesta, reportarContenido, responderRecomendacion, verRecomendacion } from '../lib/charlas'
import { sumarLibroDeOtro, YaEnBiblioteca } from '../lib/datos'
import { hashLector } from '../lib/ruta'
import { useCarga } from '../lib/useCarga'

// Un libro recomendado, entre quien lo mandó y quien lo recibió.
export default function Recomendacion({ id }: { id: string }) {
  const { datos: r, fallo, recargar } = useCarga(useCallback(() => verRecomendacion(id), [id]))
  const [avisar, toast] = useAviso()
  const [texto, setTexto] = useState('')
  const [dialogo, setDialogo] = useState<'eliminar' | 'reportar' | null>(null)
  const [sumando, setSumando] = useState(false)
  const enCurso = useRef(false)

  if (r === null) return <NoDisponible mensaje="Esta recomendación ya no está disponible." borrador={texto} />
  if (!r) return fallo
    ? <div className="empty"><p role="alert">No pudimos cargar esta recomendación.</p><button type="button" className="btn tonal" onClick={() => void recargar()}>Probá de nuevo</button></div>
    : <p role="status">Cargando…</p>

  const { libro, persona } = r
  async function sumar() {
    if (enCurso.current) return
    enCurso.current = true
    setSumando(true)
    try {
      await sumarLibroDeOtro({ libro_id: libro.id ?? '', paginas: libro.paginas ?? 0, libro })
      avisar('Se sumó a tu biblioteca.')
    } catch (e) {
      if (e instanceof YaEnBiblioteca) avisar('Ese libro ya está en tu biblioteca.')
      else avisar('No se pudo. Probá de nuevo.', true)
    } finally {
      enCurso.current = false
      setSumando(false)
    }
  }

  return (
    <div className="amigos charla">
      <h2>{r.mia ? `Le recomendaste a ${persona.nombre}` : `${persona.nombre} te recomienda`}</h2>
      <article className="panel recomendado">
        <div className="head">
          <Tapa libro={libro} grande />
          <div>
            <h3>{libro.titulo}</h3>
            <span className="book-author">{libro.autor || 'Autor sin indicar'}</span>
            {!!libro.paginas && <span className="small">{libro.paginas} páginas</span>}
          </div>
        </div>
        <a className="persona-mini" href={hashLector(persona.id)}><Avatar nombre={persona.nombre} foto={persona.foto_url} /><b>{persona.nombre}</b></a>
        <p className="sinopsis">{r.mensaje}</p>
        {r.fragmento && <div className="quote"><blockquote>{r.fragmento}</blockquote>{r.pagina && <span className="small">pág. {r.pagina}</span>}</div>}
        {libro.sinopsis && <details><summary>De qué trata</summary><p className="sinopsis">{libro.sinopsis}</p></details>}
        <div className="actions">
          {r.mia ? <button type="button" className="btn danger" onClick={() => setDialogo('eliminar')}>Eliminar recomendación</button> : (
            <>
              <button type="button" className="btn text" onClick={() => setDialogo('reportar')}>Reportar</button>
              <button type="button" className="btn" disabled={sumando} onClick={() => void sumar()}>Sumar a Por leer</button>
            </>
          )}
        </div>
      </article>
      <Hilo titulo="Charla" vacio={`Lo que escriban acá lo leen solo vos y ${persona.nombre}.`} mensajes={r.respuestas} tipo="respuesta" etiqueta={`Escribile a ${persona.nombre}`}
        cerrado={r.puede_responder ? undefined : `Vos y ${persona.nombre} ya no son amigos: podés leer la charla, pero no contestar.`}
        onEnviar={(t) => responderRecomendacion(r.id, t)} onBorrar={borrarRespuesta} texto={texto} setTexto={setTexto} viejo={fallo} recargar={recargar} avisar={avisar} />
      {dialogo === 'eliminar' && (
        <Confirmar titulo="Eliminar recomendación" accion="Eliminar" texto={`¿Eliminar esta recomendación? También la deja de ver ${persona.nombre}, con toda la charla.`}
          onCerrar={() => setDialogo(null)}
          onConfirmar={async () => {
            try { await borrarRecomendacion(r.id); window.location.hash = '#amigos'; return true } catch { avisar('No se pudo. Probá de nuevo.', true); return false }
          }} />
      )}
      {dialogo === 'reportar' && (
        <Reportar titulo="Reportar recomendación" nombre={persona.nombre} avisar={avisar} onCerrar={() => setDialogo(null)}
          enviar={(motivo, t) => reportarContenido('recomendacion', r.id, motivo, t)} />
      )}
      {toast}
    </div>
  )
}
