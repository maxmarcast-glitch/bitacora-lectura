import { useEffect, useState } from 'react'
import { estadoFrases } from './charlas'
import type { EstadoFrase } from './tipos'

// Comentarios y "Me llegó" de una lista de frases. Si falla queda vacío: los botones andan igual, sin números.
export function useEstadoFrases(ids: string[]): Map<string, EstadoFrase> {
  const [estados, setEstados] = useState<Map<string, EstadoFrase>>(new Map())
  const clave = ids.join(',')
  useEffect(() => {
    let vigente = true
    estadoFrases(clave ? clave.split(',') : [])
      .then((l) => { if (vigente) setEstados(new Map(l.map((e) => [e.id, e]))) })
      .catch(() => {})
    return () => { vigente = false }
  }, [clave])
  return estados
}
