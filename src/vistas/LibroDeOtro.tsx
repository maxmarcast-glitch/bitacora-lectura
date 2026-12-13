import { useState } from 'react'
import AccionesFrase from '../componentes/AccionesFrase'
import Estrellas from '../componentes/Estrellas'
import Modal from '../componentes/Modal'
import Tapa from '../componentes/Tapa'
import { ESTADOS, fecha, pct } from '../lib/bitacora'
import { sumarLibroDeOtro, YaEnBiblioteca } from '../lib/datos'
import { esHttp } from '../lib/enlaces'
import type { Ejemplar, Enlace, EstadoFrase, Frase } from '../lib/tipos'

// Links de otra persona: solo web, con el sitio siempre a la vista y sin cargar su imagen.
export function LinkAjeno({ enlace }: { enlace: Enlace | null | undefined }) {
  if (!enlace || !esHttp(enlace.url)) return null
  const sitio = new URL(enlace.url).hostname.replace(/^www\./, '')
  // La base no valida la forma del link: un título que no es texto haría fallar toda la pantalla.
  const titulo = typeof enlace.titulo === 'string' ? enlace.titulo : ''
  return (
    <span className="enlace">
      <a href={enlace.url} target="_blank" rel="noopener noreferrer"><span className="txt"><b>{titulo || sitio}</b><small>{sitio}</small></span></a>
    </span>
  )
}

interface Props {
  ejemplar: Ejemplar
  frases: Frase[]
  estados: Map<string, EstadoFrase>
  onCerrar: () => void
  avisar: (mensaje: string, error?: boolean) => void
}

export default function LibroDeOtro({ ejemplar: e, frases, estados, onCerrar, avisar }: Props) {
  const [sumando, setSumando] = useState(false)
  const { libro } = e
  const fechas = [e.inicio ? `Empezado el ${fecha(e.inicio)}` : '', e.estado === 'leido' && e.fin ? `terminado el ${fecha(e.fin)}` : ''].filter(Boolean).join(', ')
  const datos = [e.genero, e.formato, e.paginas ? `${e.paginas} páginas` : ''].filter(Boolean).join(' · ')
  const enlaces = (Array.isArray(e.enlaces) ? e.enlaces : []).filter((x) => esHttp(x?.url))

  async function sumar() {
    if (sumando) return
    setSumando(true)
    try {
      await sumarLibroDeOtro(e)
      avisar('Se sumó a tu biblioteca.')
    } catch (err) {
      if (err instanceof YaEnBiblioteca) avisar('Ese libro ya está en tu biblioteca.')
      else avisar('No se pudo. Probá de nuevo.', true)
    } finally {
      setSumando(false)
    }
  }

  return (
    <Modal titulo={libro.titulo} onCerrar={onCerrar}>
      <div className="dlg">
        <div className="head">
          <Tapa ejemplar={e} grande />
          <div>
            <h2>{libro.titulo}</h2>
            <span className="book-author">{libro.autor || 'Autor sin indicar'}</span>
            <span><span className={`pill ${e.estado}`}>{ESTADOS[e.estado]}</span></span>
            {datos && <span className="small">{datos}</span>}
            {fechas && <span className="small">{fechas}</span>}
            <Estrellas valor={e.puntaje} />
          </div>
        </div>
        {e.estado === 'leyendo' && e.paginas > 0 && (
          <div>
            <div className="bar" style={{ height: 10 }} aria-hidden="true"><i style={{ width: `${pct(e)}%` }} /></div>
            <span className="small">Va por la página {e.pagina_actual} de {e.paginas} ({pct(e)}%)</span>
          </div>
        )}
        {e.motivo && <p className="small" style={{ margin: 0 }}><b>Por qué lo eligió:</b> {e.motivo}</p>}
        {e.notas && <section><h3>Notas y opinión</h3><p className="sinopsis">{e.notas}</p></section>}
        {enlaces.length > 0 && <section className="enlaces"><h3>Enlaces</h3>{enlaces.map((x, i) => <LinkAjeno key={i} enlace={x} />)}</section>}
        {frases.length > 0 && (
          <section className="enlaces">
            <h3>Frases de este libro</h3>
            {frases.map((f) => (
              <div key={f.id}>
                <div className="dq"><p>{f.texto}{(f.pagina || f.nota) && <><br /><small>{[f.pagina ? `pág. ${f.pagina}` : '', f.nota].filter(Boolean).join(' · ')}</small></>}</p></div>
                <LinkAjeno enlace={f.enlace} />
                <AccionesFrase fraseId={f.id} estado={estados.get(f.id)} avisar={avisar} />
              </div>
            ))}
          </section>
        )}
        <div className="actions">
          <button type="button" className="btn" disabled={sumando} onClick={() => void sumar()}>Sumar a Por leer</button>
          <button type="button" className="btn text" onClick={onCerrar}>Cerrar</button>
        </div>
      </div>
    </Modal>
  )
}
