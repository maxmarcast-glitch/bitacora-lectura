import { useRef, useState } from 'react'
import { cancelarPedido, pedirAmistad, responderAmistad } from '../lib/lectores'
import type { Lector, Relacion } from '../lib/tipos'

interface Props {
  lector: Lector
  onCambio: (r: Relacion) => void
  avisar: (mensaje: string, error?: boolean) => void
}

export default function BotonAmistad({ lector, onCambio, avisar }: Props) {
  const [esperando, setEsperando] = useState(false)
  const enCurso = useRef(false) // el estado llega tarde para un segundo toque inmediato
  const { id, nombre, relacion } = lector

  async function hacer(accion: () => Promise<Relacion>) {
    if (enCurso.current) return
    enCurso.current = true
    setEsperando(true)
    try {
      const nueva = await accion()
      if (nueva === 'amigo') avisar(`Ahora vos y ${nombre} son amigos.`)
      onCambio(nueva)
    } catch (e) {
      const limite = (e as { message?: string } | null)?.message === 'limite'
      avisar(limite ? 'Tenés muchos pedidos sin responder. Cancelá alguno para mandar otro.' : 'No se pudo. Probá de nuevo.', true)
    } finally {
      enCurso.current = false
      setEsperando(false)
    }
  }

  const boton = (texto: string, etiqueta: string, accion: () => Promise<Relacion>, clase = 'btn tonal') => (
    <button type="button" className={clase} aria-label={etiqueta} disabled={esperando} onClick={() => void hacer(accion)}>{texto}</button>
  )

  return (
    <span className="amistad">
      {relacion === 'amigo' && <span className="small">Amigos</span>}
      {relacion === 'ninguna' && boton('Agregar', `Agregar a ${nombre}`, () => pedirAmistad(id))}
      {relacion === 'enviada' && (
        <>
          <span className="small">Pedido enviado</span>
          {boton('Cancelar pedido', `Cancelar pedido a ${nombre}`, () => cancelarPedido(id), 'btn text')}
        </>
      )}
      {relacion === 'recibida' && (
        <>
          {boton('Aceptar', `Aceptar a ${nombre}`, () => responderAmistad(id, true), 'btn')}
          {boton('Rechazar', `Rechazar a ${nombre}`, () => responderAmistad(id, false), 'btn text')}
        </>
      )}
    </span>
  )
}
