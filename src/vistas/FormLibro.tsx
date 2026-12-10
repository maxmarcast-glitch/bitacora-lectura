import { useState, type FormEvent } from 'react'
import CampoFoto from '../componentes/CampoFoto'
import Modal from '../componentes/Modal'
import BuscarLibro from './BuscarLibro'
import { hoy } from '../lib/bitacora'
import { actualizarEjemplar, actualizarLibroManual, agregarEjemplar, borrarLibroManual, crearLibroManual, YaEnBiblioteca } from '../lib/datos'
import type { Ejemplar, Estado } from '../lib/tipos'

const GENEROS = ['Novela', 'Cuento', 'Ensayo', 'Filosofía', 'Fantasía', 'Ciencia ficción', 'Poesía', 'Historia', 'Manga', 'Técnico']
const entero = (s: string) => { const v = parseInt(s, 10); return Number.isFinite(v) && v > 0 ? v : 0 }

interface Props {
  estadoInicial: Estado
  generos: string[]
  /** Si viene, el formulario edita ese ejemplar en vez de agregar uno. */
  ejemplar?: Ejemplar
  onCancelar: () => void
  onGuardado: (e: Ejemplar) => void
  onYaEstaba?: (ejemplarId: string) => void
}

// Alta (primero buscar; "Cargalo a mano" pasa al formulario manual) o edición (título, autor, estado, formato, género, páginas, fechas, motivo).
// Título y autor solo se editan si el libro es manual y lo creó este usuario.
export default function FormLibro({ estadoInicial, generos, ejemplar, onCancelar, onGuardado, onYaEstaba }: Props) {
  const libroActual = ejemplar?.libro
  const libroEditable = !ejemplar || (libroActual!.fuente === 'manual' && libroActual!.creado_por === ejemplar.usuario_id)
  const [paso, setPaso] = useState<'buscar' | 'manual'>(ejemplar ? 'manual' : 'buscar')
  const [titulo, setTitulo] = useState(libroActual?.titulo ?? '')
  const [autor, setAutor] = useState(libroActual?.autor ?? '')
  const [estado, setEstado] = useState<Estado>(ejemplar?.estado ?? estadoInicial)
  const [formato, setFormato] = useState(ejemplar?.formato ?? '')
  const [genero, setGenero] = useState(ejemplar?.genero ?? '')
  const [paginas, setPaginas] = useState(ejemplar?.paginas ? String(ejemplar.paginas) : '')
  const [actual, setActual] = useState(ejemplar?.pagina_actual ? String(ejemplar.pagina_actual) : '')
  const [inicio, setInicio] = useState(ejemplar?.inicio ?? '')
  const [fin, setFin] = useState(ejemplar?.fin ?? '')
  const [motivo, setMotivo] = useState(ejemplar?.motivo ?? '')
  const [errTitulo, setErrTitulo] = useState(false)
  const [errActual, setErrActual] = useState(false)
  const [errGeneral, setErrGeneral] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [tapa, setTapa] = useState<string | null>(libroActual?.tapa_url ?? null)
  const [subiendoFoto, setSubiendoFoto] = useState(false)

  const verActual = estado === 'leyendo' || estado === 'abandonado'

  async function enviar(ev: FormEvent) {
    ev.preventDefault()
    setErrGeneral('')
    const t = titulo.trim()
    setErrTitulo(!t)
    if (!t) return
    const total = entero(paginas)
    let pagActual = verActual ? entero(actual) : 0
    const pasa = total > 0 && pagActual > total
    setErrActual(pasa)
    if (pasa) return
    let ini = estado === 'porleer' ? '' : inicio
    let fi = estado === 'leido' ? fin : ''
    if (estado === 'leyendo' && !ini) ini = hoy()
    if (estado === 'leido') { if (!fi) fi = hoy(); pagActual = total }
    setGuardando(true)
    const campos = {
      estado, formato, genero: genero.trim(), paginas: total, pagina_actual: pagActual,
      inicio: ini || null, fin: fi || null, motivo: motivo.trim(),
    }
    try {
      if (ejemplar) {
        if (libroEditable) await actualizarLibroManual(ejemplar.libro_id, { titulo: t, autor: autor.trim(), paginas: total || null, ...(tapa !== (libroActual?.tapa_url ?? null) && { tapa_url: tapa }) })
        onGuardado(await actualizarEjemplar(ejemplar.id, campos))
      } else {
        const libro = await crearLibroManual({ titulo: t, autor: autor.trim(), paginas: total || null, tapa_url: tapa })
        let nuevo
        try {
          nuevo = await agregarEjemplar(libro.id, campos)
        } catch (err) {
          // Sin ejemplar, el libro manual recién creado quedaría huérfano: se borra (si falla, queda invisible para otros).
          try { await borrarLibroManual(libro.id) } catch { /* nada más que hacer */ }
          throw err
        }
        onGuardado(nuevo)
      }
    } catch (e) {
      if (e instanceof YaEnBiblioteca && onYaEstaba) onYaEstaba(e.ejemplarId)
      else setErrGeneral(ejemplar ? 'No se pudo guardar el cambio. Probá de nuevo.' : 'No se pudo guardar el libro. Probá de nuevo.')
      setGuardando(false)
    }
  }

  if (paso === 'buscar') {
    return (
      <Modal titulo="Agregar libro" onCerrar={onCancelar}>
        <BuscarLibro onCancelar={onCancelar} onGuardado={onGuardado} onYaEstaba={onYaEstaba} onManual={(t) => { setTitulo(t); setPaso('manual') }} />
      </Modal>
    )
  }

  return (
    <Modal titulo={ejemplar ? 'Editar libro' : 'Agregar libro'} onCerrar={onCancelar}>
      <form className="dlg" onSubmit={enviar} noValidate>
        <h2>{ejemplar ? 'Editar libro' : 'Agregar libro'}</h2>
        <label>Título
          <input className="field" maxLength={200} autoComplete="off" readOnly={!libroEditable} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          {errTitulo && <span className="err">Escribí el título del libro.</span>}
        </label>
        <label>Autor o autora <input className="field" maxLength={200} autoComplete="off" readOnly={!libroEditable} value={autor} onChange={(e) => setAutor(e.target.value)} /></label>
        {libroEditable && <CampoFoto etiqueta="Foto de la tapa" tipo="tapa" url={tapa} alt="Tapa elegida" onSubida={setTapa} onOcupado={setSubiendoFoto} />}
        <div className="row">
          <label>Estado
            <select className="field" value={estado} onChange={(e) => setEstado(e.target.value as Estado)}>
              <option value="porleer">Por leer</option><option value="leyendo">Leyendo</option>
              <option value="leido">Leído</option><option value="abandonado">Abandonado</option>
            </select>
          </label>
          <label>Formato
            <select className="field" value={formato} onChange={(e) => setFormato(e.target.value)}>
              <option value="">Sin indicar</option><option>Papel</option><option>Digital</option><option>Audiolibro</option>
            </select>
          </label>
        </div>
        <div className="row">
          <label>Género <input className="field" list="generos" maxLength={60} autoComplete="off" value={genero} onChange={(e) => setGenero(e.target.value)} /></label>
          <label>Páginas totales <input className="field" type="number" min={0} inputMode="numeric" value={paginas} onChange={(e) => setPaginas(e.target.value)} /></label>
        </div>
        <datalist id="generos">{[...new Set([...GENEROS, ...generos])].map((g) => <option key={g} value={g} />)}</datalist>
        <div className="row">
          {verActual && (
            <label>Página actual
              <input className="field" type="number" min={0} inputMode="numeric" value={actual} onChange={(e) => setActual(e.target.value)} />
              {errActual && <span className="err">No puede superar el total de páginas.</span>}
            </label>
          )}
          {estado !== 'porleer' && <label>Empecé a leerlo <input className="field" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>}
          {estado === 'leido' && <label>Lo terminé <input className="field" type="date" value={fin} onChange={(e) => setFin(e.target.value)} /></label>}
        </div>
        <label>¿Por qué querés leerlo? ¿Quién te lo recomendó?
          <input className="field" maxLength={300} autoComplete="off" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>
        {errGeneral && <p className="err" role="alert">{errGeneral}</p>}
        <div className="actions">
          <button className="btn text" type="button" onClick={onCancelar}>Cancelar</button>
          <button className="btn" type="submit" disabled={guardando || subiendoFoto}>{ejemplar ? 'Guardar cambios' : 'Guardar libro'}</button>
        </div>
      </form>
    </Modal>
  )
}
