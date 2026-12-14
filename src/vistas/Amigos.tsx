import { useCallback, useEffect, useRef, useState } from 'react'
import BotonAmistad from '../componentes/BotonAmistad'
import FilaLector from '../componentes/FilaLector'
import MisGrupos from '../componentes/MisGrupos'
import ParaVos from '../componentes/ParaVos'
import Toast, { type AvisoToast } from '../componentes/Toast'
import { paraVos } from '../lib/charlas'
import { buscarLectores, misLectores } from '../lib/lectores'
import type { Lector, ParaVos as ParaVosT, Relacion } from '../lib/tipos'

const ESPERA_MS = 300

export default function Amigos() {
  const [lista, setLista] = useState<Lector[] | null>(null)
  const [novedades, setNovedades] = useState<ParaVosT | null>(null)
  const [fallo, setFallo] = useState(false)
  const [q, setQ] = useState('')
  const [resultados, setResultados] = useState<Lector[] | null>(null)
  const [falloBusqueda, setFalloBusqueda] = useState(false)
  const [aviso, setAviso] = useState<AvisoToast | null>(null)
  const pedido = useRef(0)

  const recargar = useCallback(async () => {
    const turno = ++pedido.current
    paraVos().then((p) => { if (turno === pedido.current) setNovedades(p) }).catch(() => {}) // sin novedades el resto anda igual
    try {
      const nueva = await misLectores()
      if (turno === pedido.current) { setLista(nueva); setFallo(false) }
    } catch {
      if (turno === pedido.current) setFallo(true)
    }
  }, [])
  useEffect(() => {
    void recargar()
    // Al volver a la app la barra relee los pedidos: la lista también, para que coincidan.
    const alVolver = () => { if (document.visibilityState === 'visible') void recargar() }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [recargar])

  const texto = q.trim()
  useEffect(() => {
    setResultados(null)
    setFalloBusqueda(false)
    if (texto.length < 2) return
    let vigente = true
    const t = setTimeout(() => {
      buscarLectores(texto)
        .then((r) => { if (vigente) setResultados(r) })
        .catch(() => { if (vigente) setFalloBusqueda(true) })
    }, ESPERA_MS)
    return () => { vigente = false; clearTimeout(t) }
  }, [texto])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 5000)
    return () => clearTimeout(t)
  }, [aviso])

  const avisar = (mensaje: string, error = false) => setAviso({ mensaje, error })

  // Se ve al instante y después se relee: al hacerse amigos aparece lo que esa persona está leyendo.
  function cambiar(lector: Lector, relacion: Relacion) {
    const nuevo = { ...lector, relacion }
    setResultados((r) => r && r.map((x) => (x.id === lector.id ? { ...x, relacion } : x)))
    setLista((l) => l && [...l.filter((x) => x.id !== lector.id), ...(relacion === 'ninguna' ? [] : [nuevo])])
    void recargar()
  }

  const boton = (x: Lector) => <BotonAmistad lector={x} avisar={avisar} onCambio={(r) => cambiar(x, r)} />
  const grupo = (titulo: string, personas: Lector[], conBoton = true) => personas.length > 0 && (
    <section className="panel" aria-label={titulo}>
      <h3>{titulo}</h3>
      <ul className="personas">{personas.map((x) => <FilaLector key={x.id} lector={x}>{conBoton && boton(x)}</FilaLector>)}</ul>
    </section>
  )
  const de = (r: Relacion) => (lista ?? []).filter((x) => x.relacion === r)

  return (
    <div className="amigos">
      <h2 tabIndex={-1} data-foco>Amigos</h2>
      {novedades?.suspendida && <p className="err" role="alert">Tu cuenta está suspendida. Tu Bitácora sigue acá, pero no podés ver a otras personas ni ellas a vos.</p>}
      {grupo('Te quieren agregar', de('recibida'))}
      <ParaVos items={novedades?.items ?? []} />
      <MisGrupos avisar={avisar} />

      <section className="panel" aria-label="Buscar">
        <label htmlFor="buscar-lectores">Buscar lectores</label>
        <input id="buscar-lectores" className="field" type="search" maxLength={100} autoComplete="off" placeholder="Nombre de la persona" value={q} onChange={(e) => setQ(e.target.value)} />
        {texto.length >= 2 && (
          <section aria-label="Resultados" aria-live="polite">
            {falloBusqueda ? <p className="err">No se pudo buscar. Probá de nuevo.</p>
              : !resultados ? <p className="small">Buscando…</p>
                : !resultados.length ? <p className="small">No encontramos a nadie con ese nombre.</p>
                  : <ul className="personas">{resultados.map((x) => <FilaLector key={x.id} lector={x}>{boton(x)}</FilaLector>)}</ul>}
          </section>
        )}
      </section>

      {fallo && !lista ? (
        <div className="empty">
          <p role="alert">No pudimos cargar tus amigos.</p>
          <button type="button" className="btn tonal" onClick={() => void recargar()}>Probá de nuevo</button>
        </div>
      ) : !lista ? <p role="status">Cargando…</p>
        : de('amigo').length ? grupo('Tus amigos', de('amigo'), false)
          : <div className="empty"><p>Todavía no tenés amigos acá. Buscá a alguien por su nombre.</p></div>}
      {grupo('Pedidos enviados', de('enviada'))}
      <Toast aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  )
}
