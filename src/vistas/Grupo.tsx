import { useCallback, useState } from 'react'
import Aportes from '../componentes/grupo/Aportes'
import Cierre from '../componentes/grupo/Cierre'
import Integrantes from '../componentes/grupo/Integrantes'
import Lectura from '../componentes/grupo/Lectura'
import Votacion from '../componentes/grupo/Votacion'
import NoDisponible, { Borrador } from '../componentes/NoDisponible'
import Tapa from '../componentes/Tapa'
import { useAviso } from '../componentes/useAviso'
import { verGrupo } from '../lib/grupos'
import { hashGrupo } from '../lib/ruta'
import { useCarga } from '../lib/useCarga'

// Un grupo de lectura con su libro actual o, con `ronda`, uno ya leído.
export default function Grupo({ id, ronda }: { id: string; ronda: string | null }) {
  const { datos: g, fallo, recargar } = useCarga(useCallback(() => verGrupo(id, ronda), [id, ronda]))
  const [avisar, toast] = useAviso()
  const [borradores, setBorradores] = useState<Record<string, string>>({})
  const setBorrador = useCallback((clave: string, texto: string) => setBorradores((b) => ({ ...b, [clave]: texto })), [])

  // Lo que se estaba escribiendo en un lugar que ya no está (terminó la lectura, borraron el aporte): a la vista, para copiarlo.
  const r = g?.ronda
  const sueltos = Object.entries(borradores).filter(([clave, t]) => t.trim() && !(
    (r?.estado === 'leyendo' && r.mi_lectura && clave.startsWith(`${r.id}:`)) || r?.aportes.some((a) => a.id === clave)
  )).map(([, t]) => t.trim()).join('\n\n')

  if (g === null) return <NoDisponible mensaje="Este grupo ya no está disponible." borrador={sueltos} />
  if (!g) return fallo
    ? <div className="empty"><p role="alert">No pudimos cargar este grupo.</p><button type="button" className="btn tonal" onClick={() => void recargar()}>Probá de nuevo</button></div>
    : <p role="status">Cargando…</p>

  const { estado } = g.ronda
  const props = { grupo: g, recargar, avisar }
  const leidos = g.historial.filter((h) => h.id !== g.ronda.id)
  return (
    <div className="amigos charla grupo">
      <a className="volver" href={ronda && estado === 'terminado' ? hashGrupo(g.id) : '#amigos'}>← {ronda && estado === 'terminado' ? `Volver a ${g.nombre}` : 'Amigos'}</a>
      <h2 tabIndex={-1} data-foco>{g.nombre}</h2>
      {g.descripcion && <p className="descripcion">{g.descripcion}</p>}
      {sueltos && <div className="panel"><p className="small">El grupo cambió mientras escribías. Copialo si lo querés guardar.</p><Borrador texto={sueltos} /></div>}
      {estado === 'votacion' ? <Votacion {...props} /> : estado === 'leyendo' ? <Lectura {...props} /> : <Cierre key={g.ronda.id} {...props} />}
      {estado === 'votacion' && fallo && <p className="err" role="alert">No pudimos actualizar el grupo. <button type="button" className="mini" onClick={() => void recargar()}>Actualizar</button></p>}
      {estado !== 'terminado' && <Integrantes {...props} />}
      {estado !== 'votacion' && <Aportes {...props} borradores={borradores} setBorrador={setBorrador} viejo={fallo} />}
      {leidos.length > 0 && (
        <section className="panel" aria-labelledby="leidos">
          <h3 id="leidos">Leídos en el grupo</h3>
          <ul className="personas">
            {leidos.map((h) => (
              <li key={h.id} className="persona"><a href={hashGrupo(g.id, h.id)}><Tapa libro={h} /><span className="persona-txt"><b>{h.titulo}</b><span className="small">{h.autor}</span></span></a></li>
            ))}
          </ul>
        </section>
      )}
      {toast}
    </div>
  )
}
