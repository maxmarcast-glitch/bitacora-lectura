import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Enlaces from '../componentes/Enlaces'
import Estrellas from '../componentes/Estrellas'
import Modal from '../componentes/Modal'
import SelectorVisibilidad from '../componentes/SelectorVisibilidad'
import Tapa from '../componentes/Tapa'
import { ESTADOS, fecha, hoy, pct } from '../lib/bitacora'
import { actualizarEjemplar, actualizarFrase, agregarFrase, borrarFrase, listarFrasesDeEjemplar } from '../lib/datos'
import type { Ejemplar, Frase, Visibilidad } from '../lib/tipos'
import Recomendar from './Recomendar'
import FormFrase, { type CamposFrase } from './FormFrase'

interface Props {
  ejemplar: Ejemplar
  onCambio: (e: Ejemplar) => void
  onCerrar: () => void
  onEliminar: () => void
  onEditar: () => void
  avisar: (mensaje: string, error?: boolean, accion?: string, alAccionar?: () => void) => void
  // vis_defaults.notas del perfil: se muestra (y se manda) mientras el libro no tenga nota guardada.
  visNotasPorDefecto?: Visibilidad
}

export default function DetalleLibro({ ejemplar: e, onCambio, onCerrar, onEliminar, onEditar, avisar, visNotasPorDefecto = 'privado' }: Props) {
  const [notas, setNotas] = useState(e.notas)
  const [pagina, setPagina] = useState(e.pagina_actual ? String(e.pagina_actual) : '')
  const { libro } = e
  const [frases, setFrases] = useState<Frase[] | null>(null)
  const [recomendando, setRecomendando] = useState(false)
  const [formFrase, setFormFrase] = useState<'nueva' | Frase | null>(null)

  const cargarFrases = useCallback(async () => {
    try { setFrases(await listarFrasesDeEjemplar(e.id)) } catch { setFrases((f) => f ?? []); avisar('No se pudieron cargar las frases.', true) }
  }, [e.id, avisar])
  useEffect(() => { void cargarFrases() }, [e.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function guardarFrase(c: CamposFrase): Promise<boolean> {
    const editando = formFrase && formFrase !== 'nueva' ? formFrase : null
    try {
      if (editando) {
        const { ejemplar_id: _omitido, ...cambios } = c
        const nueva = await actualizarFrase(editando.id, cambios)
        setFrases((l) => (l ?? []).map((x) => (x.id === nueva.id ? nueva : x)))
      } else {
        const nueva = await agregarFrase(c)
        setFrases((l) => [...(l ?? []), nueva])
      }
      setFormFrase(null)
      avisar('Se guardó la frase.')
      return true
    } catch {
      avisar('No se pudo guardar la frase. Probá de nuevo.', true)
      return false
    }
  }

  function ofrecerDeshacerFrase(restaurar: () => Promise<void>, mensaje = 'Se eliminó la frase.') {
    avisar(mensaje, false, 'Deshacer', async () => {
      try { await restaurar() } catch { ofrecerDeshacerFrase(restaurar, 'No se pudo deshacer. Probá de nuevo.') } finally { await cargarFrases() }
    })
  }

  async function eliminarFrase(f: Frase) {
    try {
      const restaurar = await borrarFrase(f.id)
      setFrases((l) => (l ?? []).filter((x) => x.id !== f.id))
      ofrecerDeshacerFrase(restaurar)
    } catch {
      avisar('No se pudo eliminar la frase. Probá de nuevo.', true)
    }
  }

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

  // Sin nota guardada se muestra la visibilidad del perfil y se manda explícita: lo que se ve es lo que se guarda.
  const visNotas = e.sin_nota ? visNotasPorDefecto : e.notas_vis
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

        <div className="actions" style={{ justifyContent: 'flex-start' }}>
          <button className="btn tonal" type="button" onClick={() => setRecomendando(true)}>Recomendar a un amigo</button>
        </div>
        {recomendando && <Recomendar ejemplar={e} frases={frases ?? []} avisar={avisar} onCerrar={() => setRecomendando(false)} />}

        <SelectorVisibilidad etiqueta="Quién ve este libro" valor={e.vis} onCambio={(vis) => void cambiar({ vis, vis_manual: true })} />

        <form style={{ display: 'grid', gap: 8 }} noValidate onSubmit={(ev) => { ev.preventDefault(); void cambiar({ notas: notas.trim(), ...(e.sin_nota && { notas_vis: visNotas }) }, 'Se guardaron tus notas.') }}>
          <label>Notas y opinión
            <textarea className="field" rows={3} maxLength={4000} placeholder="Qué te dejó, qué te gustó, qué no" value={notas} onChange={(ev) => setNotas(ev.target.value)} />
          </label>
          <SelectorVisibilidad etiqueta="Quién ve tus notas" valor={visNotas} onCambio={(notas_vis) => void cambiar({ notas_vis })} />
          <div className="actions"><button className="btn tonal" type="submit">Guardar notas</button></div>
        </form>

        <section style={{ display: 'grid', gap: 8 }} aria-labelledby="enlaces-titulo">
          <h3 id="enlaces-titulo">Enlaces</h3>
          <span className="small">Reseñas, entrevistas, dónde leerlo.</span>
          <Enlaces valor={e.enlaces} max={20} onCambio={(enlaces) => cambiar({ enlaces })} />
        </section>

        <section style={{ display: 'grid', gap: 8 }} aria-labelledby="frases-titulo">
          <h3 id="frases-titulo">Frases de este libro ({frases?.length ?? 0})</h3>
          {(frases ?? []).map((f) => (
            <div className="dq" key={f.id}>
              <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 0 }}>
                <p>{f.texto}{(f.pagina || f.nota) && <><br /><small>{f.pagina ? `pág. ${f.pagina}` : ''}{f.pagina && f.nota ? ' · ' : ''}{f.nota}</small></>}</p>
                {f.enlace && (
                  <Enlaces valor={[f.enlace]} max={1} onCambio={async (l) => {
                    try {
                      const nueva = await actualizarFrase(f.id, { enlace: l[0] ?? null })
                      setFrases((lista) => (lista ?? []).map((x) => (x.id === nueva.id ? nueva : x)))
                    } catch {
                      avisar('No se pudo guardar el cambio. Probá de nuevo.', true)
                      return false
                    }
                  }} />
                )}
              </div>
              <button className="mini" type="button" aria-label="Editar frase" onClick={() => setFormFrase(f)}>Editar</button>
              <button className="x" type="button" aria-label="Eliminar frase" onClick={() => void eliminarFrase(f)}>✕</button>
            </div>
          ))}
          <div className="actions" style={{ justifyContent: 'flex-start' }}>
            <button className="btn tonal" type="button" onClick={() => setFormFrase('nueva')}>Agregar una frase</button>
          </div>
        </section>
        {formFrase && (
          <FormFrase ejemplares={[e]} ejemplarId={e.id} frase={formFrase === 'nueva' ? undefined : formFrase}
            onCancelar={() => setFormFrase(null)} onGuardar={guardarFrase} />
        )}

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
