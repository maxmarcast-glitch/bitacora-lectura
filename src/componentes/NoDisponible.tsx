// Lo que se estaba escribiendo cuando dejó de poder enviarse: a la vista, para copiarlo.
export function Borrador({ texto }: { texto: string }) {
  if (!texto.trim()) return null
  return (
    <label>Lo que estabas escribiendo
      <textarea className="field" rows={3} readOnly value={texto} />
    </label>
  )
}

export default function NoDisponible({ mensaje, borrador }: { mensaje: string; borrador: string }) {
  return <div className="empty"><p role="status">{mensaje}</p><Borrador texto={borrador} /><a className="btn tonal" href="#amigos">Ir a Amigos</a></div>
}
