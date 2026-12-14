import { useEffect, useState } from 'react'
import Avatar from '../componentes/Avatar'
import Confirmar from '../componentes/Confirmar'
import { moderar } from '../lib/charlas'
import { desbloquear, misBloqueados, misLectores, quitarAmistad, reportesAdmin } from '../lib/lectores'
import { hashLector } from '../lib/ruta'
import type { AccionModerar, Bloqueado, Lector, MotivoReporte, Reporte } from '../lib/tipos'

const MOTIVO: Record<MotivoReporte, string> = { spam: 'Spam o propaganda', ofensivo: 'Contenido ofensivo', suplantacion: 'Se hace pasar por otra persona', otro: 'Otro motivo' }

const QUE: Record<Reporte['tipo'], string> = { persona: '', comentario: 'un comentario', recomendacion: 'una recomendación', respuesta: 'un mensaje', aporte: 'algo que compartió en un grupo', respuesta_grupo: 'una respuesta en un grupo' }

// Cada lista se carga por su cuenta: si una falla, las demás y el resto de Configuración siguen andando.
export default function ConfigAmigos({ avisar }: { avisar: (mensaje: string, error?: boolean) => void }) {
  const [amigos, setAmigos] = useState<Lector[] | null>(null)
  const [fallo, setFallo] = useState(false)
  const [bloqueados, setBloqueados] = useState<Bloqueado[]>([])
  const [reportes, setReportes] = useState<Reporte[]>([])
  const [eliminar, setEliminar] = useState<Lector | null>(null)

  const [confirmar, setConfirmar] = useState<{ reporte: Reporte; accion: 'borrar' | 'suspender' } | null>(null)

  useEffect(() => {
    let vigente = true
    misLectores().then((l) => vigente && setAmigos(l.filter((x) => x.relacion === 'amigo'))).catch(() => vigente && setFallo(true))
    misBloqueados().then((l) => vigente && setBloqueados(l)).catch(() => {})
    reportesAdmin().then((l) => vigente && setReportes(l)).catch(() => {})
    return () => { vigente = false }
  }, [])

  async function intentar(accion: () => Promise<unknown>, listo: () => void): Promise<boolean> {
    try { await accion(); listo(); return true } catch { avisar('No se pudo. Probá de nuevo.', true); return false }
  }

  const hacer = (r: Reporte, accion: AccionModerar) => intentar(async () => {
    await moderar(r.id, accion)
    try { setReportes(await reportesAdmin()) } catch { avisar('Listo, pero no pudimos actualizar la lista. Volvé a entrar para verla al día.') }
  }, () => {})

  const persona = (x: Bloqueado) => <span className="persona-dato"><Avatar nombre={x.nombre} foto={x.foto_url} /><b>{x.nombre}</b></span>

  return (
    <>
      <section className="panel" aria-labelledby="cfg-amigos">
        <h2 id="cfg-amigos">Amigos</h2>
        {fallo ? <p className="err" role="alert">No pudimos cargar tus amigos. Recargá la página.</p>
          : !amigos ? <p role="status">Cargando…</p>
            : !amigos.length ? <p className="small">Todavía no tenés amigos.</p>
              : (
                <ul className="personas">
                  {amigos.map((x) => (
                    <li key={x.id} className="persona">
                      {persona(x)}
                      <button type="button" className="btn danger" aria-label={`Eliminar a ${x.nombre}`} onClick={() => setEliminar(x)}>Eliminar</button>
                    </li>
                  ))}
                </ul>
              )}
      </section>

      {bloqueados.length > 0 && (
        <section className="panel" aria-labelledby="cfg-bloqueados">
          <h2 id="cfg-bloqueados">Bloqueados</h2>
          <ul className="personas">
            {bloqueados.map((x) => (
              <li key={x.id} className="persona">
                {persona(x)}
                <button type="button" className="btn text" aria-label={`Desbloquear a ${x.nombre}`}
                  onClick={() => void intentar(() => desbloquear(x.id), () => setBloqueados((l) => l.filter((y) => y.id !== x.id)))}>Desbloquear</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {reportes.length > 0 && (
        <section className="panel" aria-labelledby="cfg-reportes">
          <h2 id="cfg-reportes">Reportes</h2>
          <p className="small">Solo los ves vos.</p>
          <ul className="personas">
            {reportes.map((r) => (
              <li key={r.id} className="reporte">
                <span><a href={hashLector(r.sobre_id)}>{r.sobre_nombre || 'Cuenta sin nombre'}</a>: {MOTIVO[r.motivo]}{QUE[r.tipo] && ` en ${QUE[r.tipo]}`}</span>
                {r.contenido && <blockquote>{r.contenido}</blockquote>}
                {r.texto && <p>{r.texto}</p>}
                <span className="small">Lo reportó {r.de_nombre || 'alguien'} el {new Date(r.creado).toLocaleDateString('es-AR')}{QUE[r.tipo] && !r.sigue && '. Ya se borró.'}{r.suspendida && ' Cuenta suspendida.'}</span>
                <span className="inline">
                  {r.sigue && <button type="button" className="mini" onClick={() => setConfirmar({ reporte: r, accion: 'borrar' })}>Borrar lo reportado</button>}
                  {r.suspendida
                    ? <button type="button" className="mini" onClick={() => void hacer(r, 'levantar')}>Levantar suspensión</button>
                    : <button type="button" className="mini" onClick={() => setConfirmar({ reporte: r, accion: 'suspender' })}>Suspender cuenta</button>}
                  {!r.suspendida && <button type="button" className="mini" onClick={() => void hacer(r, 'archivar')}>Archivar reporte</button>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {confirmar && (
        <Confirmar titulo={confirmar.accion === 'borrar' ? 'Borrar contenido' : 'Suspender cuenta'} accion={confirmar.accion === 'borrar' ? 'Borrar' : 'Suspender'}
          texto={confirmar.accion === 'borrar' ? `¿Borrar ${QUE[confirmar.reporte.tipo]} de ${confirmar.reporte.sobre_nombre}? No se puede deshacer.`
            : `¿Suspender la cuenta de ${confirmar.reporte.sobre_nombre}? Nadie ve lo suyo ni puede ver lo de otros. Lo podés levantar cuando quieras.`}
          onCerrar={() => setConfirmar(null)} onConfirmar={() => hacer(confirmar.reporte, confirmar.accion)} />
      )}

      {eliminar && (
        <Confirmar titulo="Eliminar amigo" accion="Eliminar" onCerrar={() => setEliminar(null)}
          texto={`¿Eliminar a ${eliminar.nombre} de tus amigos? Para volver a serlo, hay que pedirlo de nuevo.`}
          onConfirmar={() => intentar(() => quitarAmistad(eliminar.id), () => setAmigos((l) => (l ?? []).filter((x) => x.id !== eliminar.id)))} />
      )}
    </>
  )
}
