import { useCallback, useEffect, useState } from 'react'
import Estrellas from '../componentes/Estrellas'
import Tapa from '../componentes/Tapa'
import Toast, { type AvisoToast } from '../componentes/Toast'
import { ESTADOS, filtrar, ordenar, pct, type Filtro, type Orden } from '../lib/bitacora'
import { consumirParams, useRuta } from '../lib/ruta'
import { borrarEjemplar, listarEjemplares, YaEnBiblioteca } from '../lib/datos'
import type { Ejemplar, Visibilidad } from '../lib/tipos'
import DetalleLibro from './DetalleLibro'
import FormLibro from './FormLibro'

const CHIPS: [Filtro, string][] = [['todos', 'Todos'], ['leyendo', 'Leyendo'], ['porleer', 'Por leer'], ['leido', 'Leídos'], ['abandonado', 'Abandonados']]

export default function Biblioteca({ visNotas }: { visNotas?: Visibilidad } = {}) {
  const [lista, setLista] = useState<Ejemplar[] | null>(null)
  const [fallo, setFallo] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [q, setQ] = useState('')
  const [orden, setOrden] = useState<Orden>('recientes')
  const [abierto, setAbierto] = useState<string | null>(null)
  const [agregando, setAgregando] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<AvisoToast | null>(null)

  const recargar = useCallback(async () => {
    try { setLista(await listarEjemplares()); setFallo(false) } catch { setFallo(true) }
  }, [])
  useEffect(() => { void recargar() }, [recargar])

  // Pedidos que llegan por la URL: el botón flotante (?agregar) y «Ver libro» desde Frases (?libro=<id>).
  const { vista, params } = useRuta()
  const pideAgregar = vista === 'biblioteca' && params.has('agregar')
  const pideLibro = vista === 'biblioteca' ? params.get('libro') : null
  useEffect(() => {
    if (!pideAgregar) return
    setAgregando(true)
    consumirParams('biblioteca')
  }, [pideAgregar])
  useEffect(() => {
    if (!pideLibro || !lista) return
    if (lista.some((x) => x.id === pideLibro)) setAbierto(pideLibro)
    consumirParams('biblioteca')
  }, [pideLibro, lista])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), aviso.accion ? 7000 : 3500)
    return () => clearTimeout(t)
  }, [aviso])

  const avisar = (mensaje: string, error = false, accion?: string, alAccionar?: () => void) => setAviso({ mensaje, error, accion, alAccionar })
  const reemplazar = (nuevo: Ejemplar) => setLista((l) => (l ? l.map((x) => (x.id === nuevo.id ? nuevo : x)) : l))

  // Deshacer: si falla, el ejemplar no queda a medias (lo garantiza datos.ts) y se vuelve a ofrecer.
  function ofrecerDeshacer(mensaje: string, restaurar: () => Promise<void>) {
    avisar(mensaje, false, 'Deshacer', async () => {
      try {
        await restaurar()
      } catch (err) {
        if (err instanceof YaEnBiblioteca) avisar('Ese libro ya está otra vez en tu biblioteca; no se pudo deshacer.', true)
        else ofrecerDeshacer('No se pudo deshacer. Probá de nuevo.', restaurar)
      } finally {
        await recargar()
      }
    })
  }

  async function eliminar(e: Ejemplar) {
    try {
      const restaurar = await borrarEjemplar(e.id)
      setAbierto(null)
      setLista((l) => (l ? l.filter((x) => x.id !== e.id) : l))
      ofrecerDeshacer(`Se eliminó «${e.libro.titulo}» con sus frases.`, restaurar)
    } catch {
      avisar('No se pudo eliminar el libro. Probá de nuevo.', true)
    }
  }

  const seleccionado = lista?.find((x) => x.id === abierto) ?? null
  const enEdicion = lista?.find((x) => x.id === editando) ?? null
  const cuenta = (f: Filtro) => (f === 'todos' ? lista?.length ?? 0 : lista?.filter((x) => x.estado === f).length ?? 0)
  const visibles = lista ? ordenar(filtrar(lista, filtro, q), orden) : []

  let cuerpo
  if (fallo && !lista) cuerpo = <div className="empty"><p role="alert">No pudimos cargar tu biblioteca. Recargá la página.</p></div>
  else if (!lista) cuerpo = <div className="empty"><p role="status">Cargando tu biblioteca…</p></div>
  else if (!lista.length) cuerpo = (
    <div className="empty">
      <h2>Tu biblioteca está vacía</h2>
      <p>Sumá el libro que estás leyendo o alguno que tengas pendiente. Después vas a poder registrar tu avance, puntuarlo y guardar sus frases.</p>
      <div className="actions">
        <button className="btn" type="button" onClick={() => setAgregando(true)}>Agregar mi primer libro</button>
        <a className="btn tonal" href="#importar">Importar mi Bitácora anterior</a>
      </div>
    </div>
  )
  else if (!visibles.length) cuerpo = (
    <div className="empty">
      <h2>Ningún libro coincide</h2>
      <p>Probá con otra búsqueda o cambiá el filtro de estado.</p>
      <button className="btn tonal" type="button" onClick={() => { setFiltro('todos'); setQ('') }}>Ver todos los libros</button>
    </div>
  )
  else cuerpo = (
    <div className="list">
      {visibles.map((e) => {
        const enCurso = e.estado === 'leyendo' && e.paginas > 0
        return (
          <button key={e.id} className="book" type="button" onClick={() => setAbierto(e.id)}>
            <Tapa ejemplar={e} />
            <span className="book-body">
              <span className="book-title">{e.libro.titulo}</span>
              <span className="book-author">{e.libro.autor || 'Autor sin indicar'}</span>
              {enCurso && <span className="bar" aria-hidden="true"><i style={{ width: `${pct(e)}%` }} /></span>}
              <span className="meta">
                <span className={`pill ${e.estado}`}>{ESTADOS[e.estado]}</span>
                {enCurso && <span>pág. {e.pagina_actual} de {e.paginas} · {pct(e)}%</span>}
                {e.estado === 'leido' && <Estrellas valor={e.puntaje} />}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )

  return (
    <section>
      {lista && lista.length > 0 && (
        <>
          <div className="toolbar">
            <input className="field search" type="search" placeholder="Buscar por título, autor o género" aria-label="Buscar libros" value={q} onChange={(ev) => setQ(ev.target.value)} />
            <select className="field" aria-label="Ordenar" value={orden} onChange={(ev) => setOrden(ev.target.value as Orden)}>
              <option value="recientes">Últimos cambios</option>
              <option value="titulo">Título (A a Z)</option>
              <option value="autor">Autor (A a Z)</option>
              <option value="puntaje">Mejor puntuados</option>
            </select>
          </div>
          <div className="chips" role="group" aria-label="Filtrar por estado">
            {CHIPS.map(([k, t]) => (
              <button key={k} className="chip" type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{t} <b>{cuenta(k)}</b></button>
            ))}
          </div>
        </>
      )}
      {cuerpo}
      {lista && lista.length > 0 && (
        <button type="button" className="btn fab" onClick={() => setAgregando(true)}>+ Agregar libro</button>
      )}

      {seleccionado && (
        <DetalleLibro key={seleccionado.id} ejemplar={seleccionado} onCambio={reemplazar} onCerrar={() => setAbierto(null)}
          onEliminar={() => void eliminar(seleccionado)} onEditar={() => { setEditando(seleccionado.id); setAbierto(null) }} avisar={avisar} visNotasPorDefecto={visNotas} />
      )}
      {agregando && (
        <FormLibro
          estadoInicial={filtro === 'todos' ? 'porleer' : filtro}
          generos={[...new Set((lista ?? []).map((x) => x.genero).filter(Boolean))]}
          onCancelar={() => setAgregando(false)}
          onGuardado={(nuevo) => {
            setAgregando(false)
            setLista((l) => [nuevo, ...(l ?? [])])
            avisar(`Se agregó «${nuevo.libro.titulo}».`)
          }}
          onYaEstaba={(id) => {
            setAgregando(false)
            avisar('Ya está en tu biblioteca')
            void recargar().then(() => setAbierto(id))
          }}
        />
      )}
      {enEdicion && (
        <FormLibro
          estadoInicial={enEdicion.estado}
          generos={[...new Set((lista ?? []).map((x) => x.genero).filter(Boolean))]}
          ejemplar={enEdicion}
          onCancelar={() => { setEditando(null); setAbierto(enEdicion.id) }}
          onGuardado={(e) => { reemplazar(e); setEditando(null); setAbierto(e.id); avisar('Se guardaron los cambios.') }}
        />
      )}
      <Toast aviso={aviso} onCerrar={() => setAviso(null)} />
    </section>
  )
}
