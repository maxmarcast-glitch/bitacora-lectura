interface Props { valor: number; onCambio?: (n: number) => void }

// Sin onCambio muestra el puntaje; con onCambio son botones (tocar la misma des-marca).
export default function Estrellas({ valor, onCambio }: Props) {
  if (!onCambio) {
    if (!valor) return null
    return <span className="stars" aria-label={`${valor} de 5 estrellas`}>{'★'.repeat(valor)}{'☆'.repeat(5 - valor)}</span>
  }
  return (
    <div role="group" aria-label="Puntaje">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={`starbtn${n <= valor ? ' on' : ''}`} aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}
          aria-pressed={n === valor} onClick={() => onCambio(valor === n ? 0 : n)}>★</button>
      ))}
    </div>
  )
}
