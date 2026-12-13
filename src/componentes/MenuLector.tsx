import { useEffect, useRef, useState } from 'react'
import { bloquear, quitarAmistad, reportar } from '../lib/lectores'
import type { Lector, Relacion } from '../lib/tipos'
import Confirmar from './Confirmar'
import Reportar from './Reportar'

interface Props {
  lector: Lector
  onCambio: (r: Relacion) => void
  avisar: (mensaje: string, error?: boolean) => void
}

export default function MenuLector({ lector, onCambio, avisar }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [dialogo, setDialogo] = useState<'eliminar' | 'bloquear' | 'reportar' | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const { id, nombre } = lector

  useEffect(() => {
    if (!abierto) return
    const afuera = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) setAbierto(false) }
    document.addEventListener('pointerdown', afuera)
    return () => document.removeEventListener('pointerdown', afuera)
  }, [abierto])

  const elegir = (d: NonNullable<typeof dialogo>) => () => { boton.current?.focus(); setAbierto(false); setDialogo(d) }
  const cerrar = () => setDialogo(null)

  async function intentar(accion: () => Promise<void>): Promise<boolean> {
    try { await accion(); return true } catch { avisar('No se pudo. Probá de nuevo.', true); return false }
  }

  return (
    <div className="cuenta" ref={raiz} onKeyDown={(e) => { if (e.key === 'Escape' && abierto) { setAbierto(false); boton.current?.focus() } }}>
      <button ref={boton} type="button" className="btn text" aria-label="Más opciones" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>⋯</button>
      {abierto && (
        <div className="menu">
          {lector.relacion === 'amigo' && <button type="button" onClick={elegir('eliminar')}>Eliminar amigo</button>}
          <button type="button" onClick={elegir('bloquear')}>Bloquear</button>
          <button type="button" onClick={elegir('reportar')}>Reportar</button>
        </div>
      )}
      {dialogo === 'eliminar' && (
        <Confirmar titulo="Eliminar amigo" accion="Eliminar" onCerrar={cerrar}
          texto={`¿Eliminar a ${nombre} de tus amigos? Para volver a serlo, hay que pedirlo de nuevo.`}
          onConfirmar={() => intentar(async () => onCambio(await quitarAmistad(id)))} />
      )}
      {dialogo === 'bloquear' && (
        <Confirmar titulo="Bloquear" accion="Bloquear" onCerrar={cerrar}
          texto={`¿Bloquear a ${nombre}? Dejan de verse los dos y se termina la amistad.`}
          onConfirmar={() => intentar(async () => { await bloquear(id); window.location.hash = '#amigos' })} />
      )}
      {dialogo === 'reportar' && <Reportar titulo={`Reportar a ${nombre}`} nombre={nombre} enviar={(m, t) => reportar(id, m, t)} avisar={avisar} onCerrar={cerrar} />}
    </div>
  )
}
