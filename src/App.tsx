import { useEffect, useState } from 'react'
import { cliente, useSesion } from './lib/cliente'
import { obtenerPerfil } from './lib/datos'
import type { Perfil as PerfilT } from './lib/tipos'
import Ingreso from './vistas/Ingreso'
import Biblioteca from './vistas/Biblioteca'
import Frases from './vistas/Frases'
import Resumen from './vistas/Resumen'
import Perfil from './vistas/Perfil'
import Importar from './vistas/Importar'

function useHash() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const alCambiar = () => setHash(window.location.hash)
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  return hash
}

export default function App() {
  const { usuario, cargando } = useSesion()
  const hash = useHash()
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

  if (cargando) return <main><p role="status">Cargando…</p></main>
  if (!usuario) return <Ingreso />
  if (falloPerfil) return <main><p className="err" role="alert">No pudimos cargar tu perfil. Recargá la página</p></main>
  if (perfil === undefined) return <main><p role="status">Cargando…</p></main>

  const guardado = (p: PerfilT) => {
    setPerfil(p)
    window.location.hash = ''
  }

  return (
    <>
      <header className="top">
        <div className="top-in">
          <strong>Bitácora de lectura</strong>
          <a href="#biblioteca">Biblioteca</a>
          <a href="#frases">Frases</a>
          <a href="#resumen">Resumen</a>
          <a href="#perfil">Perfil</a>
          <button type="button" className="btn text" onClick={() => cliente.auth.signOut()}>Salir</button>
        </div>
      </header>
      <main>
        {perfil === null || hash === '#perfil'
          ? <Perfil perfil={perfil} onGuardado={guardado} />
          : hash === '#frases' ? <Frases />
            : hash === '#resumen' ? <Resumen />
              : hash === '#importar' ? <Importar /> : <Biblioteca />}
      </main>
    </>
  )
}
