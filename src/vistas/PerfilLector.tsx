import { useCallback, useEffect, useRef, useState } from 'react'
import { useEstadoFrases } from '../lib/useEstadoFrases'
import AccionesFrase from '../componentes/AccionesFrase'
import Avatar from '../componentes/Avatar'
import BotonAmistad from '../componentes/BotonAmistad'
import Estrellas from '../componentes/Estrellas'
import MenuLector from '../componentes/MenuLector'
import Tapa from '../componentes/Tapa'
import Toast, { type AvisoToast } from '../componentes/Toast'
import { ESTADOS, pct } from '../lib/bitacora'
import type { FraseConEjemplar } from '../lib/datos'
import { ejemplaresDe, frasesDe, verLector } from '../lib/lectores'
import { redirigir } from '../lib/ruta'
import type { Ejemplar, Lector, Relacion } from '../lib/tipos'
import LibroDeOtro from './LibroDeOtro'

interface Props { id: string; miId: string }
interface Datos { lector: Lector; libros: Ejemplar[]; frases: FraseConEjemplar[] }

// Con key: al pasar de una persona a otra se empieza de cero y no se mezclan datos.
export default function PerfilLector(props: Props) {
  return <Contenido key={props.id} {...props} />
}

function Contenido({ id, miId }: Props) {
  const soyYo = id === miId
  const [datos, setDatos] = useState<Datos | null | undefined>(id ? undefined : null) // null: no existe o no se puede ver
  const [fallo, setFallo] = useState(false)
  const [releyendo, setReleyendo] = useState(false) // cambió la relación: lo compartido todavía no está al día
  const [abierto, setAbierto] = useState<string | null>(null)
  const [aviso, setAviso] = useState<AvisoToast | null>(null)
  const pedido = useRef(0)

  const cargar = useCallback(async () => {
    if (!id) return
    const turno = ++pedido.current
    setFallo(false)
    try {
      const [lector, libros, frases] = await Promise.all([verLector(id), ejemplaresDe(id), frasesDe(id)])
      if (turno === pedido.current) { setDatos(lector && { lector, libros, frases }); setReleyendo(false) }
    } catch {
      if (turno === pedido.current) setFallo(true)
    }
  }, [id])

  useEffect(() => {
    if (soyYo) redirigir('#biblioteca')
    else void cargar()
  }, [soyYo, cargar])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 5000)
    return () => clearTimeout(t)
  }, [aviso])

  const avisar = (mensaje: string, error = false) => setAviso({ mensaje, error })
  // Con la relación cambia lo que puedo ver: se oculta lo que había y se relee.
  function cambiar(relacion: Relacion) {
    setDatos((d) => d && { ...d, lector: { ...d.lector, relacion } })
    setReleyendo(true)
    void cargar()
  }

  const estados = useEstadoFrases((datos?.frases ?? []).map((f) => f.id))

  if (soyYo) return null
  if (datos === null) return <div className="empty"><p>No encontramos a esta persona.</p><a className="btn tonal" href="#amigos">Ir a Amigos</a></div>
  const espera = fallo
    ? <div className="empty"><p role="alert">No pudimos cargar este perfil.</p><button type="button" className="btn tonal" onClick={() => void cargar()}>Probá de nuevo</button></div>
    : <p role="status">Cargando…</p>
  if (!datos) return espera

  const { lector } = datos
  const { libros, frases } = releyendo ? { libros: [], frases: [] } : datos
  const leyendo = libros.filter((e) => e.estado === 'leyendo')
  const resto = libros.filter((e) => e.estado !== 'leyendo')
  const elegido = libros.find((e) => e.id === abierto)
  const estante = (titulo: string, lista: Ejemplar[]) => lista.length > 0 && (
    <section aria-label={titulo}>
      <h3>{titulo}</h3>
      <div className="list">
        {lista.map((e) => (
          <button key={e.id} type="button" className="book" onClick={() => setAbierto(e.id)}>
            <Tapa ejemplar={e} />
            <span className="book-body">
              <span className="book-title">{e.libro.titulo}</span>
              <span className="book-author">{e.libro.autor || 'Autor sin indicar'}</span>
              <span className="meta">
                <span className={`pill ${e.estado}`}>{ESTADOS[e.estado]}</span>
                {e.estado === 'leyendo' && e.paginas > 0 && <span>{pct(e)}%</span>}
                {e.estado === 'leido' && <Estrellas valor={e.puntaje} />}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )

  return (
    <div className="amigos perfil-lector">
      <div className="panel perfil-top">
        <Avatar nombre={lector.nombre} foto={lector.foto_url} grande />
        <div className="persona-txt">
          <h2>{lector.nombre}</h2>
          {lector.bio && <p>{lector.bio}</p>}
          <BotonAmistad lector={lector} onCambio={cambiar} avisar={avisar} />
        </div>
        <MenuLector lector={lector} onCambio={cambiar} avisar={avisar} />
      </div>
      {estante('Leyendo ahora', leyendo)}
      {estante('Libros', resto)}
      {frases.length > 0 && (
        <section aria-label="Frases">
          <h3>Frases</h3>
          <div className="qlist">
            {frases.map((f) => (
              <article key={f.id} className="quote">
                <blockquote>{f.texto}</blockquote>
                {f.nota && <div className="nota">{f.nota}</div>}
                <footer><span><b>{f.ejemplar.libro.titulo}</b>{f.pagina ? `, pág. ${f.pagina}` : ''}</span><AccionesFrase fraseId={f.id} estado={estados.get(f.id)} avisar={avisar} /></footer>
              </article>
            ))}
          </div>
        </section>
      )}
      {releyendo ? espera : !libros.length && !frases.length && <div className="empty"><p>Todavía no compartió nada con vos.</p></div>}
      {elegido && <LibroDeOtro key={elegido.id} ejemplar={elegido} frases={frases.filter((f) => f.ejemplar_id === elegido.id)} estados={estados} avisar={avisar} onCerrar={() => setAbierto(null)} />}
      <Toast aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  )
}
