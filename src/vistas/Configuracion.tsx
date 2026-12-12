import { useEffect, useState, type FormEvent } from 'react'
import CampoFoto from '../componentes/CampoFoto'
import SelectorVisibilidad from '../componentes/SelectorVisibilidad'
import Toast, { type AvisoToast } from '../componentes/Toast'
import { guardarPerfil } from '../lib/datos'
import { ETIQUETAS_VIS, VIS_INICIAL } from '../lib/privacidad'
import type { Perfil, Visibilidad } from '../lib/tipos'
import ConfigAmigos from './ConfigAmigos'

type VisDefaults = Perfil['vis_defaults']

interface Props { perfil: Perfil; onGuardado: (p: Perfil) => void }

const EXPLICACION = 'Solo yo: nadie más lo ve. Amigos: solo la gente que aceptes como amiga. Todos: cualquier persona con cuenta.'

// Cada sección se guarda sola y manda únicamente sus campos, así una no pisa los cambios sin guardar de la otra.
export default function Configuracion({ perfil, onGuardado }: Props) {
  const [nombre, setNombre] = useState(perfil.nombre ?? '')
  const [bio, setBio] = useState(perfil.bio ?? '')
  const [foto, setFoto] = useState<string | null>(perfil.foto_url ?? null)
  const [fotoNueva, setFotoNueva] = useState(false)
  const [subiendoFoto, setSubiendoFoto] = useState(false)
  const [vis, setVis] = useState<VisDefaults>({ ...VIS_INICIAL, ...perfil.vis_defaults })
  const [errorPerfil, setErrorPerfil] = useState('')
  const [errorVis, setErrorVis] = useState('')
  const [guardandoPerfil, setGuardandoPerfil] = useState(false)
  const [guardandoVis, setGuardandoVis] = useState(false)
  const [aviso, setAviso] = useState<AvisoToast | null>(null)

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 5000)
    return () => clearTimeout(t)
  }, [aviso])

  async function guardarMiPerfil(e: FormEvent) {
    e.preventDefault()
    setErrorPerfil('')
    if (!nombre.trim()) {
      setErrorPerfil('Escribí tu nombre')
      return
    }
    setGuardandoPerfil(true)
    try {
      onGuardado(await guardarPerfil({ nombre: nombre.trim(), bio, ...(fotoNueva && { foto_url: foto }) }))
      setFotoNueva(false)
      setAviso({ mensaje: 'Guardado' })
    } catch {
      setErrorPerfil('No pudimos guardar. Probá de nuevo')
    } finally {
      setGuardandoPerfil(false)
    }
  }

  async function guardarPrivacidad(e: FormEvent) {
    e.preventDefault()
    setErrorVis('')
    setGuardandoVis(true)
    try {
      onGuardado(await guardarPerfil({ vis_defaults: vis }))
      setAviso({ mensaje: 'Guardado' })
    } catch {
      setErrorVis('No pudimos guardar. Probá de nuevo')
    } finally {
      setGuardandoVis(false)
    }
  }

  const cambiarVis = (k: keyof VisDefaults) => (v: Visibilidad) => setVis((prev) => ({ ...prev, [k]: v }))

  return (
    <>
      <h2 className="titulo-vista">Configuración</h2>
      <form className="dlg panel" aria-labelledby="cfg-perfil" onSubmit={guardarMiPerfil} noValidate>
        <h2 id="cfg-perfil">Tu perfil</h2>
        <CampoFoto etiqueta="Foto de perfil" tipo="perfil" url={foto} alt="Tu foto de perfil" onSubida={(u) => { setFoto(u); setFotoNueva(true) }} onOcupado={setSubiendoFoto} />
        <label>Nombre
          <input className="field" maxLength={100} value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" required />
        </label>
        <label>Sobre vos
          <textarea className="field" value={bio} maxLength={160} rows={3} aria-describedby="bio-cuenta" onChange={(e) => setBio(e.target.value)} />
        </label>
        <span id="bio-cuenta" className="err" style={{ color: 'var(--muted)' }}>{bio.length}/160</span>
        {errorPerfil && <p className="err" role="alert">{errorPerfil}</p>}
        <div className="actions">
          <button type="submit" className="btn" disabled={guardandoPerfil || subiendoFoto}>Guardar</button>
        </div>
      </form>
      <form className="dlg panel" aria-labelledby="cfg-privacidad" onSubmit={guardarPrivacidad} noValidate>
        <h2 id="cfg-privacidad">Privacidad</h2>
        <h3>¿Quién puede ver cada cosa por defecto?</h3>
        <p style={{ color: 'var(--muted)' }}>{EXPLICACION}</p>
        <div className="row">
          {ETIQUETAS_VIS.map(([k, texto]) => (
            <SelectorVisibilidad key={k} etiqueta={texto} valor={vis[k]} onCambio={cambiarVis(k)} />
          ))}
        </div>
        {errorVis && <p className="err" role="alert">{errorVis}</p>}
        <div className="actions">
          <button type="submit" className="btn" disabled={guardandoVis}>Guardar</button>
        </div>
      </form>
      <ConfigAmigos avisar={(mensaje, error) => setAviso({ mensaje, error })} />
      <Toast aviso={aviso} onCerrar={() => setAviso(null)} />
    </>
  )
}
