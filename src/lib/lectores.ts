// Otras personas: buscarlas, hacerse amigos, bloquear y reportar. Todo pasa por funciones de la base.
import { cliente } from './cliente'
import type { Bloqueado, Lector, MotivoReporte, Relacion, Reporte } from './tipos'

export { ejemplaresDe, frasesDe } from './datos'

// Evento de window que sale después de cada cambio de amistad (lo escucha el número de la barra).
export const CAMBIO_AMIGOS = 'bitacora:amigos'

async function llamar<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await cliente.rpc(fn, args)
  if (error) throw error
  return data as T
}

async function cambiar<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await llamar<T>(fn, args)
  window.dispatchEvent(new Event(CAMBIO_AMIGOS))
  return r
}

export async function buscarLectores(texto: string): Promise<Lector[]> {
  const limpio = texto.trim()
  return limpio.length < 2 ? [] : llamar<Lector[]>('buscar_lectores', { texto: limpio })
}

export async function verLector(id: string): Promise<Lector | null> {
  return (await llamar<Lector[]>('ver_lector', { otro: id }))[0] ?? null
}

// Amigos, pedidos recibidos y pedidos enviados.
export const misLectores = () => llamar<Lector[]>('mis_lectores')

export const pedirAmistad = (id: string) => cambiar<Relacion>('pedir_amistad', { otro: id })
export const responderAmistad = (id: string, aceptar: boolean) => cambiar<Relacion>('responder_amistad', { otro: id, aceptar })
// Si la otra persona ya había aceptado, no toca la amistad: devuelve 'amigo'.
export const cancelarPedido = (id: string) => cambiar<Relacion>('cancelar_pedido', { otro: id })
export const quitarAmistad = (id: string) => cambiar<Relacion>('quitar_amistad', { otro: id })

export const bloquear = (id: string) => cambiar<void>('bloquear', { otro: id })
export const desbloquear = (id: string) => cambiar<void>('desbloquear', { otro: id })
export const misBloqueados = () => llamar<Bloqueado[]>('mis_bloqueados')

export const reportar = (id: string, motivo: MotivoReporte, texto: string) => llamar<void>('reportar', { otro: id, motivo, texto })
// Vacío si no soy administrador.
export const reportesAdmin = () => llamar<Reporte[]>('mis_reportes_admin')
