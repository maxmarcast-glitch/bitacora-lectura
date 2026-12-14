import { useEffect, useRef, useState } from 'react'
import { crearGrupo, mensajeError, misGrupos, responderInvitacion } from '../lib/grupos'
import { hashGrupo } from '../lib/ruta'
import type { GrupoEnLista, InvitacionGrupo } from '../lib/tipos'
import { useCarga } from '../lib/useCarga'
import Avatar from './Avatar'
import FormGrupo from './grupo/FormGrupo'

const NOVEDAD: Record<NonNullable<GrupoEnLista['novedad']>, string> = { respuesta: 'Te respondieron', libro: 'Ya hay libro elegido', votacion: 'Se abrió la votación' }

const personas = (n: number) => `${n} ${n === 1 ? 'persona' : 'personas'}`

// El bloque de grupos dentro de Amigos: invitaciones, mis grupos y crear uno.
export default function MisGrupos({ avisar }: { avisar: (mensaje: string, error?: boolean) => void }) {
  const { datos, fallo, recargar } = useCarga(misGrupos)
  const [creando, setCreando] = useState(false)
  const [esperando, setEsperando] = useState(false)
  const enCurso = useRef(false)
  const titulo = useRef<HTMLHeadingElement>(null)
  const devolverFoco = useRef(false)

  // La invitación respondida desaparece: con teclado, el foco pasa al título del bloque.
  useEffect(() => {
    if (devolverFoco.current) { devolverFoco.current = false; titulo.current?.focus() }
  }, [datos])

  async function responder(i: InvitacionGrupo, aceptar: boolean) {
    if (enCurso.current) return
    enCurso.current = true
    setEsperando(true)
    try {
      await responderInvitacion(i.id, aceptar)
      if (aceptar) { window.location.hash = hashGrupo(i.id); return }
      avisar(`Rechazaste la invitación a ${i.nombre}.`)
      devolverFoco.current = true
      await recargar()
    } catch (e) {
      avisar(mensajeError(e), true)
      await recargar()
    } finally {
      enCurso.current = false
      setEsperando(false)
    }
  }

  return (
    <section className="panel" aria-labelledby="mis-grupos">
      <h3 id="mis-grupos" ref={titulo} tabIndex={-1}>Grupos de lectura</h3>
      {fallo && <p className="err" role="alert">No pudimos cargar tus grupos. <button type="button" className="mini" onClick={() => void recargar()}>Actualizar</button></p>}
      {!!datos?.invitaciones.length && (
        <ul className="personas">
          {datos.invitaciones.map((i) => (
            <li key={i.id} className="persona invitacion">
              <span className="persona-dato">
                <Avatar nombre={i.de.nombre} foto={i.de.foto_url} />
                <span className="persona-txt">
                  <span><b>{i.de.nombre}</b> te invita a <b>{i.nombre}</b></span>
                  <span className="small">Están: {i.integrantes.map((p) => p.nombre).join(', ')}. Si aceptás, van a ver tu nombre, tu foto y por dónde vas en el libro del grupo.</span>
                </span>
              </span>
              <span className="amistad">
                <button type="button" className="btn" disabled={esperando} aria-label={`Aceptar la invitación a ${i.nombre}`} onClick={() => void responder(i, true)}>Aceptar</button>
                <button type="button" className="btn text" disabled={esperando} aria-label={`Rechazar la invitación a ${i.nombre}`} onClick={() => void responder(i, false)}>Rechazar</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {datos && (datos.grupos.length ? (
        <ul className="personas">
          {datos.grupos.map((g) => (
            <li key={g.id} className="persona">
              <a href={hashGrupo(g.id, g.novedad === 'respuesta' ? g.ronda : undefined)}>
                <span className="persona-txt">
                  <b>{g.nombre}</b>
                  <span className="small">{g.etapa === 'leyendo' ? `Leyendo ${g.titulo}` : 'Eligiendo libro'} · {personas(g.integrantes)}</span>
                  {g.novedad && <span className="small"><span className="nuevo">Nuevo</span> {NOVEDAD[g.novedad]}</span>}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="small">Leé un mismo libro con tus amigos: lo eligen votando y comparten frases e ideas solo entre ustedes.</p>)}
      <button type="button" className="btn tonal" onClick={() => setCreando(true)}>Crear grupo</button>
      {creando && (
        <FormGrupo titulo="Crear grupo de lectura" accion="Crear" onCerrar={() => setCreando(false)} limite="Ya coordinás 10 grupos, que es el máximo. Borrá alguno o pasale la coordinación a otra persona."
          enviar={async (nombre, descripcion) => { window.location.hash = hashGrupo(await crearGrupo(nombre, descripcion)) }} />
      )}
    </section>
  )
}
