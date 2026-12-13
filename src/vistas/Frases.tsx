import { useCallback, useEffect, useState, type ReactNode } from 'react'
import AccionesFrase from '../componentes/AccionesFrase'
import Enlaces from '../componentes/Enlaces'
import SelectorVisibilidad from '../componentes/SelectorVisibilidad'
import Toast, { type AvisoToast } from '../componentes/Toast'
import { useEstadoFrases } from '../lib/useEstadoFrases'
import { consumirParams, hashAgregar, redirigir, useRuta } from '../lib/ruta'
import { normalizar } from '../lib/bitacora'
import { actualizarFrase, agregarFrase, borrarFrase, listarEjemplares, listarFrases, type FraseConEjemplar } from '../lib/datos'
import type { Ejemplar } from '../lib/tipos'
import FormFrase, { type CamposFrase } from './FormFrase'

export function textoParaCopiar(f: FraseConEjemplar): string {
  const { autor, titulo } = f.ejemplar.libro
  return `«${f.texto}» — ${autor ? `${autor}, ` : ''}${titulo}`
}

function VerLibro({ frase: f }: { frase: FraseConEjemplar }) {
  return <a className="mini" href={`#biblioteca?libro=${f.ejemplar.id}`}>Ver libro</a>
}

function Cita({ frase: f, extra, children }: { frase: FraseConEjemplar; extra: ReactNode; children?: ReactNode }) {
  const { autor, titulo } = f.ejemplar.libro
  return (
    <>
      <blockquote>{f.texto}</blockquote>
      {f.nota && <div className="nota">{f.nota}</div>}
      {children}
      <footer>
        <span><b>{autor || 'Autor sin indicar'}</b>, {titulo}{f.pagina ? ` · pág. ${f.pagina}` : ''}</span>
        <span className="inline">{extra}</span>
      </footer>
    </>
  )
}

export default function Frases() {
  const [frases, setFrases] = useState<FraseConEjemplar[] | null>(null)
  const [libros, setLibros] = useState<Ejemplar[]>([])
  const [fallo, setFallo] = useState(false)
  const [q, setQ] = useState('')
  const [azarId, setAzarId] = useState<string | null>(null)
  const [aviso, setAviso] = useState<AvisoToast | null>(null)
  const [formulario, setFormulario] = useState<'nueva' | FraseConEjemplar | null>(null)

  const estados = useEstadoFrases((frases ?? []).filter((f) => f.vis !== 'privado').map((f) => f.id))

  const recargar = useCallback(async () => {
    try {
      const [fs, es] = await Promise.all([listarFrases(), listarEjemplares()])
      setFrases(fs)
      setLibros(es)
      setFallo(false)
    } catch { setFallo(true) }
  }, [])
  useEffect(() => { void recargar() }, [recargar])

  // El botón flotante pide agregar por la URL. Sin libros no hay dónde guardar la frase: se empieza por el libro.
  const { vista, params } = useRuta()
  const pideAgregar = vista === 'frases' && params.has('agregar')
  useEffect(() => {
    if (!pideAgregar || (!frases && !fallo)) return
    if (libros.length) {
      setFormulario('nueva')
      consumirParams('frases')
    } else {
      redirigir(hashAgregar('biblioteca'))
    }
  }, [pideAgregar, frases, fallo, libros])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), aviso.accion ? 7000 : 3500)
    return () => clearTimeout(t)
  }, [aviso])

  // La frase de arriba se elige una vez; si desaparece (se borró) se elige otra.
  useEffect(() => {
    if (!frases?.length) { setAzarId(null); return }
    if (!frases.some((f) => f.id === azarId)) setAzarId(frases[Math.floor(Math.random() * frases.length)].id)
  }, [frases, azarId])

  const avisar = (mensaje: string, error = false, accion?: string, alAccionar?: () => void) => setAviso({ mensaje, error, accion, alAccionar })
  const reemplazar = (nueva: FraseConEjemplar) => setFrases((l) => (l ? l.map((x) => (x.id === nueva.id ? nueva : x)) : l))

  function otra() {
    const resto = (frases ?? []).filter((f) => f.id !== azarId)
    if (resto.length) setAzarId(resto[Math.floor(Math.random() * resto.length)].id)
  }

  async function copiar(f: FraseConEjemplar) {
    try {
      await navigator.clipboard.writeText(textoParaCopiar(f))
      avisar('Frase copiada')
    } catch {
      avisar('No se pudo copiar', true)
    }
  }

  async function cambiar(f: FraseConEjemplar, cambios: Parameters<typeof actualizarFrase>[1]): Promise<boolean> {
    try {
      reemplazar({ ...(await actualizarFrase(f.id, cambios)), ejemplar: f.ejemplar })
      return true
    } catch {
      avisar('No se pudo guardar el cambio. Probá de nuevo.', true)
      return false
    }
  }

  function ofrecerDeshacer(mensaje: string, restaurar: () => Promise<void>) {
    avisar(mensaje, false, 'Deshacer', async () => {
      try {
        await restaurar()
      } catch {
        ofrecerDeshacer('No se pudo deshacer. Probá de nuevo.', restaurar)
      } finally {
        await recargar()
      }
    })
  }

  async function eliminar(f: FraseConEjemplar) {
    try {
      const restaurar = await borrarFrase(f.id)
      setFrases((l) => (l ? l.filter((x) => x.id !== f.id) : l))
      ofrecerDeshacer('Se eliminó la frase.', restaurar)
    } catch {
      avisar('No se pudo eliminar la frase. Probá de nuevo.', true)
    }
  }

  async function guardar(c: CamposFrase): Promise<boolean> {
    const editando = formulario && formulario !== 'nueva' ? formulario : null
    try {
      if (editando) {
        const { ejemplar_id: _omitido, ...cambios } = c
        reemplazar({ ...(await actualizarFrase(editando.id, cambios)), ejemplar: editando.ejemplar })
      } else {
        const nueva = await agregarFrase(c)
        const ejemplar = libros.find((x) => x.id === c.ejemplar_id)!
        setFrases((l) => [{ ...nueva, ejemplar }, ...(l ?? [])])
      }
      setFormulario(null)
      avisar('Se guardó la frase.')
      return true
    } catch {
      avisar('No se pudo guardar la frase. Probá de nuevo.', true)
      return false
    }
  }

  const orden = [...libros].sort((a, b) => Number(b.estado === 'leyendo') - Number(a.estado === 'leyendo') || b.actualizado.localeCompare(a.actualizado))
  const hayFrases = !!frases?.length
  const elegida = frases?.find((f) => f.id === azarId)
  const buscado = normalizar(q.trim())
  const visibles = (frases ?? []).filter((f) => !buscado || normalizar(`${f.texto} ${f.ejemplar.libro.titulo} ${f.ejemplar.libro.autor} ${f.nota}`).includes(buscado))

  let cuerpo
  if (fallo && !frases) cuerpo = <div className="empty"><p role="alert">No pudimos cargar tus frases. Recargá la página.</p></div>
  else if (!frases) cuerpo = <div className="empty"><p role="status">Cargando tus frases…</p></div>
  else if (!frases.length) cuerpo = libros.length ? (
    <div className="empty">
      <h2>Todavía no guardaste frases</h2>
      <p>Cuando algo que leas te quede dando vueltas, anotalo acá con su página y lo vas a tener siempre a mano.</p>
      <button className="btn" type="button" onClick={() => setFormulario('nueva')}>Agregar una frase</button>
    </div>
  ) : (
    <div className="empty">
      <h2>Primero sumá un libro</h2>
      <p>Las frases se guardan dentro de cada libro, así quedan con su autor.</p>
      <a className="btn" href="#biblioteca">Agregar un libro</a>
    </div>
  )
  else if (!visibles.length) cuerpo = (
    <div className="empty"><h2>Ninguna frase coincide</h2><p>Probá con otra palabra, el título o el autor.</p></div>
  )
  else cuerpo = (
    <div className="qlist">
      {visibles.map((f) => (
        <article key={f.id} className="quote">
          <Cita frase={f} extra={<><button className="mini" type="button" onClick={() => void copiar(f)}>Copiar</button><VerLibro frase={f} /></>}>
            {f.enlace && <Enlaces valor={[f.enlace]} max={1} onCambio={(l) => cambiar(f, { enlace: l[0] ?? null })} />}
          </Cita>
          {f.vis !== 'privado' && <AccionesFrase fraseId={f.id} estado={estados.get(f.id)} mia avisar={avisar} />}
          <div className="inline">
            <SelectorVisibilidad etiqueta="Quién ve esta frase" valor={f.vis} onCambio={(vis) => void cambiar(f, { vis })} />
            <button className="mini" type="button" aria-label="Editar frase" onClick={() => setFormulario(f)}>Editar</button>
            <button className="mini" type="button" aria-label="Eliminar frase" onClick={() => void eliminar(f)}>Eliminar</button>
          </div>
        </article>
      ))}
    </div>
  )

  return (
    <section>
      {elegida && (
        <article className="quote azar">
          <span className="eyebrow">Una de tus frases</span>
          <Cita frase={elegida} extra={<>
            {frases!.length > 1 && <button className="mini" type="button" onClick={otra}>Mostrar otra</button>}
            <button className="mini" type="button" onClick={() => void copiar(elegida)}>Copiar</button>
            <VerLibro frase={elegida} />
          </>} />
        </article>
      )}
      {hayFrases && (
        <div className="toolbar">
          <input className="field search" type="search" placeholder="Buscar en frases, libros o autores" aria-label="Buscar frases" value={q} onChange={(ev) => setQ(ev.target.value)} />
        </div>
      )}
      {cuerpo}
      {hayFrases && libros.length > 0 && (
        <button type="button" className="btn fab" onClick={() => setFormulario('nueva')}>+ Agregar frase</button>
      )}
      {formulario && (
        <FormFrase
          ejemplares={orden}
          ejemplarId={orden[0]?.id}
          frase={formulario === 'nueva' ? undefined : formulario}
          onCancelar={() => setFormulario(null)}
          onGuardar={guardar}
        />
      )}
      <Toast aviso={aviso} onCerrar={() => setAviso(null)} />
    </section>
  )
}
