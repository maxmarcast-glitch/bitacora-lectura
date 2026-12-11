import { useEffect, useState } from 'react'
import { hashAgregar, redirigir, useRuta } from './lib/ruta'
import { cliente, useSesion } from './lib/cliente'
import { obtenerPerfil } from './lib/datos'
import type { Perfil as PerfilT } from './lib/tipos'
import Ingreso from './vistas/Ingreso'
import Biblioteca from './vistas/Biblioteca'
import Frases from './vistas/Frases'
import Resumen from './vistas/Resumen'
import Perfil from './vistas/Perfil'
import Configuracion from './vistas/Configuracion'
import Importar from './vistas/Importar'

const ICONOS: Record<'biblioteca' | 'frases' | 'resumen', string> = {
  biblioteca: 'M5 4v16M10 4v16M14.5 5l4.5 14.5',
  frases: 'M9 8H5v5h3c0 2-1 3-3 3M19 8h-4v5h3c0 2-1 3-3 3',
  resumen: 'M5 20V11M12 20V4M19 20v-6',
}
const SECCIONES: [keyof typeof ICONOS, string][] = [['biblioteca', 'Biblioteca'], ['frases', 'Frases'], ['resumen', 'Resumen']]

function iniciales(nombre: string | undefined): string {
  const letras = (nombre ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => [...p][0].toUpperCase())
  return letras.join('') || '?'
}

export default function App() {
  const { usuario, cargando } = useSesion()
  const { vista: vistaRuta } = useRuta()
  const [perfil, setPerfil] = useState<PerfilT | null | undefined>(undefined)
  const [falloPerfil, setFalloPerfil] = useState(false)
  const idUsuario = usuario?.id
  const [fotoRota, setFotoRota] = useState<string | null>(null) // la URL que falló; si cambia la foto se vuelve a intentar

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
  const agregable = vista === 'biblioteca' || vista === 'frases'

  return (
    <>
      <header className="top">
        <div className="top-in">
          <h1 className="brand">Bitácora <span>de lectura</span></h1>
          <nav className="tabs" aria-label="Secciones">
            {SECCIONES.map(([v, texto]) => (
              <a key={v} href={`#${v}`} aria-current={vista === v ? 'page' : undefined}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={ICONOS[v]} /></svg>
                {texto}
              </a>
            ))}
          </nav>
          <a className="me" href="#configuracion" aria-label="Mi perfil" aria-current={vista === 'configuracion' ? 'page' : undefined}>
            {perfil?.foto_url && perfil.foto_url !== fotoRota ? <img src={perfil.foto_url} alt="" onError={() => setFotoRota(perfil.foto_url)} /> : <span aria-hidden="true">{iniciales(perfil?.nombre)}</span>}
          </a>
          <button type="button" className="btn text" onClick={() => cliente.auth.signOut()}>Salir</button>
        </div>
      </header>
      <main>
        {vista === 'perfil' && perfil === null ? <Perfil perfil={perfil} onGuardado={guardado} />
          : (vista === 'configuracion' || vista === 'perfil') && perfil ? <Configuracion perfil={perfil} onGuardado={setPerfil} />
            : vista === 'frases' ? <Frases />
              : vista === 'resumen' ? <Resumen />
                : vista === 'importar' ? <Importar /> : <Biblioteca visNotas={perfil?.vis_defaults?.notas} />}
      </main>
      {agregable && (
        <button type="button" className="btn fab" onClick={() => { window.location.hash = hashAgregar(vista) }}>
          {vista === 'frases' ? '+ Agregar frase' : '+ Agregar libro'}
        </button>
      )}
    </>
  )
}
