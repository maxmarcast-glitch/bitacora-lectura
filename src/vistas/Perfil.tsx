import { useState, type FormEvent } from 'react'
import CampoFoto from '../componentes/CampoFoto'
import SelectorVisibilidad from '../componentes/SelectorVisibilidad'
import { guardarPerfil } from '../lib/datos'
import type { Perfil as PerfilT, Visibilidad } from '../lib/tipos'

type VisDefaults = PerfilT['vis_defaults']

const VIS_INICIAL: VisDefaults = { porleer: 'privado', leyendo: 'amigos', leido: 'amigos', abandonado: 'privado', frases: 'privado', notas: 'privado' }

const ETIQUETAS: [keyof VisDefaults, string][] = [
  ['porleer', 'Por leer'], ['leyendo', 'Leyendo'], ['leido', 'Leído'],
  ['abandonado', 'Abandonado'], ['frases', 'Frases'], ['notas', 'Notas'],
]

interface Props { perfil: PerfilT | null; onGuardado: (p: PerfilT) => void }

export default function Perfil({ perfil, onGuardado }: Props) {
  const [nombre, setNombre] = useState(perfil?.nombre ?? '')
  const [bio, setBio] = useState(perfil?.bio ?? '')
  const [vis, setVis] = useState<VisDefaults>({ ...VIS_INICIAL, ...perfil?.vis_defaults })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [foto, setFoto] = useState<string | null>(perfil?.foto_url ?? null)
  const [fotoNueva, setFotoNueva] = useState(false)
  const [subiendoFoto, setSubiendoFoto] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!nombre.trim()) {
      setError('Escribí tu nombre')
      return
    }
    setGuardando(true)
    try {
      onGuardado(await guardarPerfil({ nombre: nombre.trim(), bio, vis_defaults: vis, ...(fotoNueva && { foto_url: foto }) }))
    } catch {
      setError('No pudimos guardar tu perfil. Probá de nuevo')
    } finally {
      setGuardando(false)
    }
  }

  const cambiarVis = (k: keyof VisDefaults) => (v: Visibilidad) => setVis((prev) => ({ ...prev, [k]: v }))

  return (
    <form className="dlg panel" onSubmit={enviar} noValidate>
      <h2>{perfil ? 'Tu perfil' : 'Contanos quién sos'}</h2>
      <CampoFoto etiqueta="Foto de perfil" tipo="perfil" url={foto} alt="Tu foto de perfil" onSubida={(u) => { setFoto(u); setFotoNueva(true) }} onOcupado={setSubiendoFoto} />
      <label>Nombre
        <input className="field" maxLength={100} value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" required />
      </label>
      <label>Sobre vos
        <textarea className="field" value={bio} maxLength={160} rows={3} aria-describedby="bio-cuenta" onChange={(e) => setBio(e.target.value)} />
      </label>
      <span id="bio-cuenta" className="err" style={{ color: 'var(--muted)' }}>{bio.length}/160</span>
      <h3>¿Quién puede ver cada cosa por defecto?</h3>
      <div className="row">
        {ETIQUETAS.map(([k, texto]) => (
          <SelectorVisibilidad key={k} etiqueta={texto} valor={vis[k]} onCambio={cambiarVis(k)} />
        ))}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="btn" disabled={guardando || subiendoFoto}>Guardar</button>
      </div>
    </form>
  )
}
