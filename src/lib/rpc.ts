// Llamadas a las funciones de la base.
import { cliente } from './cliente'

// Evento de window que sale cuando cambia una amistad o se lee una charla (lo escucha el número de la barra).
export const CAMBIO_AMIGOS = 'bitacora:amigos'

export async function llamar<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await cliente.rpc(fn, args)
  if (error) throw error
  return data as T
}

export async function cambiar<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await llamar<T>(fn, args)
  window.dispatchEvent(new Event(CAMBIO_AMIGOS))
  return r
}

// El mensaje que lanza una función de la base ('limite', 'no_disponible', 'texto').
export const motivoError = (e: unknown): string => (e as { message?: string } | null)?.message ?? ''
