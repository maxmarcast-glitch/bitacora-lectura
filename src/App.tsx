import { useEffect, useState } from 'react'
import { redirigir, useRuta } from './lib/ruta'
import { cliente, useSesion } from './lib/cliente'
import { obtenerPerfil } from './lib/datos'
import { CAMBIO_AMIGOS, misLectores } from './lib/lectores'
import type { Perfil as PerfilT } from './lib/tipos'
import Ingreso from './vistas/Ingreso'
import Biblioteca from './vistas/Biblioteca'
import Frases from './vistas/Frases'
import Amigos from './vistas/Amigos'
import PerfilLector from './vistas/PerfilLector'
import Resumen from './vistas/Resumen'
import Perfil from './vistas/Perfil'
import Configuracion from './vistas/Configuracion'
import Importar from './vistas/Importar'
import MenuCuenta from './componentes/MenuCuenta'

const ICONOS: Record<'biblioteca' | 'frases' | 'amigos' | 'resumen', string> = {
  biblioteca: 'M5 4v16M10 4v16M14.5 5l4.5 14.5',
  frases: 'M9 8H5v5h3c0 2-1 3-3 3M19 8h-4v5h3c0 2-1 3-3 3',
  amigos: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6M18.5 15c2 .8 3 2.5 3 5',
  resumen: 'M5 20V11M12 20V4M19 20v-6',
}
const SECCIONES: [keyof typeof ICONOS, string][] = [['biblioteca', 'Biblioteca'], ['frases', 'Frases'], ['amigos', 'Amigos'], ['resumen', 'Resumen']]

// Cuántas personas esperan que las acepte. Se relee al cambiar una amistad y al volver a la pestaña; si falla, queda como estaba.
function usePedidos(activo: boolean): number {
  const [cuantos, setCuantos] = useState(0)
  useEffect(() => {
    if (!activo) return
    let turno = 0
    const leer = () => {
      const mio = ++turno
      misLectores().then((l) => { if (mio === turno) setCuantos(l.filter((x) => x.relacion === 'recibida').length) }).catch(() => {})
    }
    const alVolver = () => { if (document.visibilityState === 'visible') leer() }
    leer()
    window.addEventListener(CAMBIO_AMIGOS, leer)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      turno = -1
      setCuantos(0)
      window.removeEventListener(CAMBIO_AMIGOS, leer)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [activo])
  return cuantos
}

export default function App() {
  const { usuario, cargando } = useSesion()
  const { vista: vistaRuta, params } = useRuta()
  const [perfil, setPerfil] = useState<PerfilT | null | undefined>(undefined)
  const [falloPerfil, setFalloPerfil] = useState(false)
  const idUsuario = usuario?.id

  useEffect(() => {
    setPerfil(undefined)
    setFalloPerfil(false)
    if (!idUsuario) return
    let vigente = true
    obtenerPerfil()
      .then((p) => {
        if (!vigente) return
        setPerfil(p)
        if (!p) window.location.hash = '#perfil'
      })
      .catch(() => vigente && setFalloPerfil(true))
    return () => { vigente = false }
  }, [idUsuario])

  const pedidos = usePedidos(!!perfil)

  // Los enlaces viejos a #perfil llevan a Configuración (sin sumar una entrada al historial).
  const redirigirPerfil = !!perfil && vistaRuta === 'perfil'
  useEffect(() => {
    if (redirigirPerfil) redirigir('#configuracion')
  }, [redirigirPerfil])

  if (cargando) return <main><p role="status">Cargando…</p></main>
  if (!usuario) return <Ingreso />
  if (falloPerfil) return <main><p className="err" role="alert">No pudimos cargar tu perfil. Recargá la página</p></main>
  if (perfil === undefined) return <main><p role="status">Cargando…</p></main>

  const guardado = (p: PerfilT) => {
    setPerfil(p)
    window.location.hash = ''
  }

  // Sin perfil todavía lo único que se puede hacer es completarlo.
  const vista = perfil === null ? 'perfil' : vistaRuta

  return (
    <>
      <header className="top">
        <div className="top-in">
          <h1 className="brand">Bitácora <span>de lectura</span></h1>
          <nav className="tabs" aria-label="Secciones">
            {SECCIONES.map(([v, texto]) => (
              <a key={v} href={`#${v}`} aria-current={vista === v || (v === 'amigos' && vista === 'lector') ? 'page' : undefined}
                aria-label={v === 'amigos' && pedidos ? `Amigos, ${pedidos} ${pedidos === 1 ? 'pedido' : 'pedidos'}` : undefined}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={ICONOS[v]} /></svg>
                {texto}
                {v === 'amigos' && pedidos > 0 && <span className="cuantos">{pedidos}</span>}
              </a>
            ))}
          </nav>
          <MenuCuenta foto={perfil?.foto_url ?? null} nombre={perfil?.nombre} activo={vista === 'configuracion'} onSalir={() => { cliente.auth.signOut() }} />
        </div>
      </header>
      <main>
        {vista === 'perfil' && perfil === null ? <Perfil perfil={perfil} nombreSugerido={usuario.nombre} onGuardado={guardado} />
          : (vista === 'configuracion' || vista === 'perfil') && perfil ? <Configuracion perfil={perfil} onGuardado={setPerfil} />
            : vista === 'amigos' ? <Amigos />
            : vista === 'lector' ? <PerfilLector id={params.get('id') ?? ''} miId={usuario.id} />
            : vista === 'frases' ? <Frases />
              : vista === 'resumen' ? <Resumen />
                : vista === 'importar' ? <Importar /> : <Biblioteca visNotas={perfil?.vis_defaults?.notas} />}
      </main>
    </>
  )
}
