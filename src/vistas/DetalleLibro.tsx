import { useState, type FormEvent } from 'react'
import Enlaces from '../componentes/Enlaces'
import Estrellas from '../componentes/Estrellas'
import Modal from '../componentes/Modal'
import SelectorVisibilidad from '../componentes/SelectorVisibilidad'
import Tapa from '../componentes/Tapa'
import { ESTADOS, fecha, hoy, pct } from '../lib/bitacora'
import { actualizarEjemplar } from '../lib/datos'
import type { Ejemplar } from '../lib/tipos'

interface Props {
  ejemplar: Ejemplar
  onCambio: (e: Ejemplar) => void
  onCerrar: () => void
  onEliminar: () => void
  onEditar: () => void
  avisar: (mensaje: string, error?: boolean) => void
}

export default function DetalleLibro({ ejemplar: e, onCambio, onCerrar, onEliminar, onEditar, avisar }: Props) {
  const [notas, setNotas] = useState(e.notas)
  const [pagina, setPagina] = useState(e.pagina_actual ? String(e.pagina_actual) : '')
  const { libro } = e

  // Devuelve true si se guardó. Si falla, avisa y deja todo como está.
  async function cambiar(cambios: Partial<Ejemplar>, mensajeOk?: string): Promise<boolean> {
    try {
      onCambio(await actualizarEjemplar(e.id, cambios))
      if (mensajeOk) avisar(mensajeOk)
      return true
    } catch {
      avisar('No se pudo guardar el cambio. Probá de nuevo.', true)
      return false
    }
  }

  function guardarAvance(ev: FormEvent) {
    ev.preventDefault()
    let p = Math.max(0, parseInt(pagina, 10) || 0)
    if (e.paginas && p > e.paginas) p = e.paginas
    setPagina(p ? String(p) : '')
    void cambiar({ pagina_actual: p }, e.paginas && p === e.paginas ? 'Llegaste a la última página. Tocá «Lo terminé» para cerrarlo.' : 'Avance guardado.')
  }

  const datos = [e.genero, e.formato, e.paginas ? `${e.paginas} páginas` : ''].filter(Boolean).join(' · ')
  const fechas = [e.inicio ? `Empezado el ${fecha(e.inicio)}` : '', e.estado === 'leido' && e.fin ? `terminado el ${fecha(e.fin)}` : ''].filter(Boolean).join(', ')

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
          </div>
        </div>
        {e.motivo && <p className="small" style={{ margin: 0 }}><b>Por qué lo elegí:</b> {e.motivo}</p>}

        {e.estado === 'porleer' && (
          <div className="actions" style={{ justifyContent: 'flex-start' }}>
            <button className="btn" type="button" onClick={() => void cambiar({ estado: 'leyendo', inicio: e.inicio || hoy() }, 'Buena lectura.')}>Empezar a leer</button>
          </div>
        )}
        {e.estado === 'leyendo' && (
          <>
            {e.paginas > 0 && <div className="bar" style={{ height: 10 }} aria-hidden="true"><i style={{ width: `${pct(e)}%` }} /></div>}
            <form className="inline" onSubmit={guardarAvance} noValidate>
              <label style={{ display: 'contents' }}>
                <span>Voy por la página</span>
                <input className="field" type="number" min={0} max={e.paginas || undefined} inputMode="numeric" value={pagina} onChange={(ev) => setPagina(ev.target.value)} />
              </label>
              {e.paginas > 0 && <span className="small">de {e.paginas} ({pct(e)}%)</span>}
              <button className="btn tonal" type="submit">Guardar avance</button>
            </form>
            <div className="actions" style={{ justifyContent: 'flex-start' }}>
              <button className="btn" type="button" onClick={() => void cambiar({ estado: 'leido', fin: hoy(), pagina_actual: e.paginas || e.pagina_actual }, 'Libro terminado. Ponele un puntaje.')}>Lo terminé</button>
            </div>
          </>
        )}
        {(e.estado === 'leido' || e.estado === 'abandonado') && (
          <div>
            <span className="small">Tu puntaje</span>
            <Estrellas valor={e.puntaje} onCambio={(n) => void cambiar({ puntaje: n })} />
          </div>
        )}

        <SelectorVisibilidad etiqueta="Quién ve este libro" valor={e.vis} onCambio={(vis) => void cambiar({ vis, vis_manual: true })} />

        <form style={{ display: 'grid', gap: 8 }} noValidate onSubmit={(ev) => { ev.preventDefault(); void cambiar({ notas: notas.trim() }, 'Se guardaron tus notas.') }}>
          <label>Notas y opinión
            <textarea className="field" rows={3} maxLength={4000} placeholder="Qué te dejó, qué te gustó, qué no" value={notas} onChange={(ev) => setNotas(ev.target.value)} />
          </label>
          <SelectorVisibilidad etiqueta="Quién ve tus notas" valor={e.notas_vis} onCambio={(notas_vis) => void cambiar({ notas_vis })} />
          <div className="actions"><button className="btn tonal" type="submit">Guardar notas</button></div>
        </form>

        <section style={{ display: 'grid', gap: 8 }} aria-labelledby="enlaces-titulo">
          <h3 id="enlaces-titulo">Enlaces</h3>
          <span className="small">Reseñas, entrevistas, dónde leerlo.</span>
          <Enlaces valor={e.enlaces} onCambio={(enlaces) => cambiar({ enlaces })} />
        </section>

        <div className="actions">
          <button className="btn danger" type="button" onClick={onEliminar}>Eliminar libro</button>
          <span className="spacer" />
          <button className="btn text" type="button" onClick={onEditar}>Editar datos</button>
          <button className="btn" type="button" onClick={onCerrar}>Listo</button>
        </div>
      </div>
    </Modal>
  )
}
