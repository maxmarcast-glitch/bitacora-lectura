import { useEffect, useRef, useState, type FormEvent } from 'react'
import { borrarGrupo, editarGrupo, invitarAGrupo, mensajeError, pasarCoordinacion, quitarIntegrante, salirDeGrupo } from '../../lib/grupos'
import { misLectores } from '../../lib/lectores'
import { hashLector } from '../../lib/ruta'
import type { Grupo, Integrante, Lector } from '../../lib/tipos'
import Avatar from '../Avatar'
import Confirmar from '../Confirmar'
import Modal from '../Modal'
import FormGrupo from './FormGrupo'

interface Props { grupo: Grupo; recargar: () => Promise<void>; avisar: (mensaje: string, error?: boolean) => void }
type Pregunta = { titulo: string; texto: string; accion: string; hacer: () => Promise<unknown>; despues?: () => void }

const avanceTexto = (i: Integrante) => (i.avance === null ? 'Todavía no se sumó a la lectura' : i.avance === 100 ? 'Ya lo terminó' : `Va por el ${i.avance}%`)

// Quiénes están, por dónde va cada uno y, si coordino, cómo se maneja el grupo.
export default function Integrantes({ grupo: g, recargar, avisar }: Props) {
  const [administrar, setAdministrar] = useState(false)
  const [dialogo, setDialogo] = useState<'invitar' | 'editar' | null>(null)
  const [pregunta, setPregunta] = useState<Pregunta | null>(null)
  const leyendo = g.ronda.estado === 'leyendo'
  const activos = g.integrantes.filter((i) => i.estado === 'activo')
  const invitados = g.integrantes.filter((i) => i.estado === 'invitado')
  const aAmigos = () => { window.location.hash = '#amigos' }

  const fila = (i: Integrante) => {
    const nombre = i.persona.nombre
    return (
      <li key={i.persona.id} className="persona">
        <span className="persona-dato">
          <Avatar nombre={nombre} foto={i.persona.foto_url} />
          <span className="persona-txt">
            <span>{i.soy_yo ? <b>Vos</b> : <a href={hashLector(i.persona.id)}><b>{nombre}</b></a>}{i.coordina && <span className="small"> · coordina</span>}</span>
            {i.estado === 'invitado' ? <span className="small">Todavía no respondió la invitación</span> : leyendo && (
              <>
                <span className="small">{i.soy_yo && i.avance !== null ? (i.avance === 100 ? 'Ya lo terminaste' : `Vas por el ${i.avance}%`) : i.soy_yo ? 'Todavía no te sumaste a la lectura' : avanceTexto(i)}</span>
                {i.avance !== null && <span className="bar" aria-hidden="true"><i style={{ width: `${i.avance}%` }} /></span>}
              </>
            )}
          </span>
        </span>
        {administrar && !i.soy_yo && (
          <span className="inline">
            {i.estado === 'activo' && (
              <button type="button" className="mini" aria-label={`Pasarle la coordinación a ${nombre}`} onClick={() => setPregunta({
                titulo: 'Pasar la coordinación', accion: 'Pasar', texto: `¿Pasarle la coordinación a ${nombre}? Vas a seguir en el grupo, pero ya no vas a poder administrarlo.`,
                hacer: () => pasarCoordinacion(g.id, i.persona.id), despues: () => setAdministrar(false),
              })}>Pasar coordinación</button>
            )}
            <button type="button" className="mini" aria-label={i.estado === 'activo' ? `Sacar a ${nombre}` : `Cancelar la invitación a ${nombre}`} onClick={() => setPregunta({
              titulo: i.estado === 'activo' ? 'Sacar del grupo' : 'Cancelar invitación', accion: i.estado === 'activo' ? 'Sacar' : 'Cancelar invitación',
              texto: i.estado === 'activo' ? `¿Sacar a ${nombre} del grupo? Lo que compartió queda, pero ya no va a poder entrar.` : `¿Cancelar la invitación a ${nombre}?`,
              hacer: () => quitarIntegrante(g.id, i.persona.id),
            })}>{i.estado === 'activo' ? 'Sacar' : 'Cancelar invitación'}</button>
          </span>
        )}
      </li>
    )
  }

  return (
    <section className="panel" aria-labelledby="integrantes">
      <h3 id="integrantes">Integrantes</h3>
      <ul className="personas">{activos.map(fila)}</ul>
      {invitados.length > 0 && <ul className="personas" aria-label="Invitaciones sin responder">{invitados.map(fila)}</ul>}
      <div className="actions">
        {g.coordino && <button type="button" className="btn text" aria-expanded={administrar} onClick={() => setAdministrar((v) => !v)}>{administrar ? 'Listo' : 'Administrar'}</button>}
        {!g.coordino && (
          <button type="button" className="btn danger" onClick={() => setPregunta({
            titulo: 'Salir del grupo', accion: 'Salir', texto: 'Vas a dejar de ver el grupo. Lo que compartiste queda: si no querés dejarlo, borralo antes. Para volver te tienen que invitar.',
            hacer: () => salirDeGrupo(g.id), despues: aAmigos,
          })}>Salir del grupo</button>
        )}
        {g.coordino && <button type="button" className="btn tonal" onClick={() => setDialogo('invitar')}>Invitar amigos</button>}
      </div>
      {administrar && (
        <div className="actions">
          <button type="button" className="btn text" onClick={() => setDialogo('editar')}>Cambiar nombre o descripción</button>
          {activos.length > 1 && (
            <button type="button" className="btn danger" onClick={() => setPregunta({
              titulo: 'Salir del grupo', accion: 'Salir', texto: 'La coordinación pasa a quien lleva más tiempo en el grupo. Lo que compartiste queda: si no querés dejarlo, borralo antes.',
              hacer: () => salirDeGrupo(g.id), despues: aAmigos,
            })}>Salir del grupo</button>
          )}
          <button type="button" className="btn danger" onClick={() => setPregunta({
            titulo: 'Borrar grupo', accion: 'Borrar grupo', texto: `¿Borrar «${g.nombre}» para todos? Se pierde todo lo compartido y los libros ya leídos en el grupo. No se puede deshacer. La Biblioteca de cada uno no cambia.`,
            hacer: () => borrarGrupo(g.id), despues: aAmigos,
          })}>Borrar grupo</button>
        </div>
      )}

      {dialogo === 'invitar' && <Invitar grupo={g} recargar={recargar} avisar={avisar} onCerrar={() => setDialogo(null)} />}
      {dialogo === 'editar' && (
        <FormGrupo titulo="Cambiar el grupo" accion="Guardar" nombre={g.nombre} descripcion={g.descripcion} onCerrar={() => setDialogo(null)}
          enviar={async (nombre, descripcion) => { await editarGrupo(g.id, nombre, descripcion); await recargar() }} />
      )}
      {pregunta && (
        <Confirmar titulo={pregunta.titulo} texto={pregunta.texto} accion={pregunta.accion} onCerrar={() => setPregunta(null)}
          onConfirmar={async () => {
            try { await pregunta.hacer() } catch (e) { avisar(mensajeError(e), true); return false }
            if (pregunta.despues) pregunta.despues()
            if (pregunta.despues !== aAmigos) await recargar()
            return true
          }} />
      )}
    </section>
  )
}

function Invitar({ grupo: g, recargar, avisar, onCerrar }: Props & { onCerrar: () => void }) {
  const [amigos, setAmigos] = useState<Lector[] | null>(null)
  const [fallo, setFallo] = useState(false)
  const [elegidos, setElegidos] = useState<string[]>([])
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)

  useEffect(() => {
    let vigente = true
    misLectores().then((l) => vigente && setAmigos(l.filter((x) => x.relacion === 'amigo'))).catch(() => vigente && setFallo(true))
    return () => { vigente = false }
  }, [])
  const libres = (amigos ?? []).filter((x) => !g.integrantes.some((i) => i.persona.id === x.id))

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current) return
    if (!elegidos.length) { setError('Elegí al menos a una persona.'); return }
    enCurso.current = true
    setError('')
    setEnviando(true)
    try {
      await invitarAGrupo(g.id, elegidos)
      avisar(elegidos.length === 1 ? 'Invitación enviada.' : 'Invitaciones enviadas.')
      await recargar()
      onCerrar()
    } catch (err) {
      setError(mensajeError(err))
      enCurso.current = false
      setEnviando(false)
    }
  }

  const cerrar = <button type="button" className="btn text" onClick={onCerrar}>Cancelar</button>
  let cuerpo
  if (fallo) cuerpo = <><p className="err" role="alert">No pudimos cargar tus amigos. Cerrá y probá de nuevo.</p><div className="actions">{cerrar}</div></>
  else if (!amigos) cuerpo = <p role="status">Cargando…</p>
  else if (!libres.length) {
    cuerpo = (
      <>
        <p>{amigos.length ? 'Todos tus amigos ya están o ya los invitaste.' : 'Todavía no tenés amigos en la app.'} Podés buscar más gente por su nombre en <a href="#amigos">Amigos</a>.</p>
        <div className="actions">{cerrar}</div>
      </>
    )
  } else {
    cuerpo = (
      <>
        <fieldset className="opciones">
          <legend>¿A quién?</legend>
          {libres.map((x) => (
            <label key={x.id}>
              <input type="checkbox" aria-label={x.nombre} checked={elegidos.includes(x.id)} onChange={(e) => setElegidos((l) => (e.target.checked ? [...l, x.id] : l.filter((y) => y !== x.id)))} />
              <Avatar nombre={x.nombre} foto={x.foto_url} />{x.nombre}
            </label>
          ))}
        </fieldset>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="actions">{cerrar}<button type="submit" className="btn" disabled={enviando}>Invitar</button></div>
      </>
    )
  }
  return <Modal titulo="Invitar amigos" onCerrar={onCerrar}><form className="dlg" noValidate onSubmit={enviar}><h2>Invitar amigos</h2>{cuerpo}</form></Modal>
}
