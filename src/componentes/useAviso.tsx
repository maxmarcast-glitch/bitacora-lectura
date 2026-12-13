import { useCallback, useEffect, useState, type ReactNode } from 'react'
import Toast, { type AvisoToast } from './Toast'

// Un aviso que se va solo: [avisar, <Toast/>].
export function useAviso(): [(mensaje: string, error?: boolean) => void, ReactNode] {
  const [aviso, setAviso] = useState<AvisoToast | null>(null)
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 5000)
    return () => clearTimeout(t)
  }, [aviso])
  const avisar = useCallback((mensaje: string, error = false) => setAviso({ mensaje, error }), [])
  return [avisar, <Toast aviso={aviso} onCerrar={() => setAviso(null)} />]
}
