import { useCallback, useEffect, useRef, useState } from 'react'

// Lee algo al entrar y al volver a la app. Mientras haya un dato, una recarga que falla no lo borra.
// Al volver a leer bien, `fallo` se apaga.
// datos: undefined = cargando, null = no está disponible.
export function useCarga<T>(leer: () => Promise<T | null>): { datos: T | null | undefined; fallo: boolean; recargar: () => Promise<void> } {
  const [datos, setDatos] = useState<T | null | undefined>(undefined)
  const [fallo, setFallo] = useState(false)
  const pedido = useRef(0)
  const recargar = useCallback(async () => {
    const turno = ++pedido.current
    try {
      const nuevo = await leer()
      if (turno === pedido.current) { setDatos(nuevo); setFallo(false) }
    } catch {
      if (turno === pedido.current) setFallo(true)
    }
  }, [leer])
  useEffect(() => {
    void recargar()
    const alVolver = () => { if (document.visibilityState === 'visible') void recargar() }
    document.addEventListener('visibilitychange', alVolver)
    return () => { pedido.current++; document.removeEventListener('visibilitychange', alVolver) }
  }, [recargar])
  return { datos, fallo, recargar }
}
