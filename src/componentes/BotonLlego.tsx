import { useEffect, useRef, useState } from 'react'
import { meLlego } from '../lib/charlas'

interface Props { fraseId: string; valor: boolean; avisar: (mensaje: string, error?: boolean) => void }

export default function BotonLlego({ fraseId, valor, avisar }: Props) {
  const [si, setSi] = useState(valor)
  const enCurso = useRef(false)
  useEffect(() => { if (!enCurso.current) setSi(valor) }, [valor])

  async function tocar() {
    if (enCurso.current) return
    enCurso.current = true
    const nuevo = !si
    setSi(nuevo)
    try {
      await meLlego(fraseId, nuevo)
    } catch {
      setSi(!nuevo)
      avisar('No se pudo. Probá de nuevo.', true)
    } finally {
      enCurso.current = false
    }
  }
  return <button type="button" className="mini" aria-pressed={si} title="Solo lo ve quien compartió la frase" onClick={() => void tocar()}>Me llegó</button>
}
