// Cada Modal abierto publica sus regiones vivas; el Toast se dibuja en las del Modal de más arriba.
export interface RegionToast { cortes: HTMLElement; alertas: HTMLElement }

let pila: RegionToast[] = []
const oyentes = new Set<() => void>()
const cambio = () => oyentes.forEach((f) => f())

export function registrarRegion(r: RegionToast): () => void {
  pila = [...pila, r]
  cambio()
  return () => { pila = pila.filter((x) => x !== r); cambio() }
}
export const regionSuperior = (): RegionToast | null => pila[pila.length - 1] ?? null
export function suscribirRegiones(f: () => void): () => void {
  oyentes.add(f)
  return () => { oyentes.delete(f) }
}
