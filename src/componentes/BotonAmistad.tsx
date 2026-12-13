import { useEffect, useRef, useState } from 'react'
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
  const raiz = useRef<HTMLSpanElement>(null)
  const devolverFoco = useRef(false)

  // El botón tocado desaparece al cambiar la relación: con teclado, el foco pasa al que lo reemplaza.
  useEffect(() => {
    if (!devolverFoco.current) return
    devolverFoco.current = false
    ;(raiz.current?.querySelector<HTMLElement>('button') ?? raiz.current)?.focus()
  }, [relacion])

  async function hacer(accion: () => Promise<Relacion>) {
    if (enCurso.current) return
    enCurso.current = true
    setEsperando(true)
    try {
      const nueva = await accion()
      avisar(nueva === 'amigo' ? `Ahora vos y ${nombre} son amigos.` : nueva === 'enviada' ? `Le mandaste un pedido a ${nombre}.`
        : relacion === 'recibida' ? `Rechazaste el pedido de ${nombre}.` : `Cancelaste el pedido a ${nombre}.`)
      devolverFoco.current = true
      onCambio(nueva)
      // Si la fila se fue a otra parte de la pantalla, el foco va al título.
      setTimeout(() => {
        if (!raiz.current && document.activeElement === document.body) document.querySelector<HTMLElement>('[data-foco]')?.focus()
      })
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
    <span className="amistad" ref={raiz} tabIndex={-1}>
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
