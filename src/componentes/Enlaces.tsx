import { useRef, useState, type FormEvent } from 'react'
import { normalizarUrl, obtenerVistaPrevia } from '../lib/enlaces'
import type { Enlace } from '../lib/tipos'

interface Props {
  valor: Enlace[]
  // Recibe la lista nueva. Si devuelve (o resuelve) false, no se guardó: el texto escrito se conserva.
  onCambio: (enlaces: Enlace[]) => boolean | void | Promise<boolean | void>
  max?: number
  etiqueta?: string
}

function dominio(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

function Tarjeta({ enlace, onQuitar }: { enlace: Enlace; onQuitar: () => void }) {
  const [imagenRota, setImagenRota] = useState(false)
  return (
    <li className="enlace">
      <a href={enlace.url} target="_blank" rel="noopener noreferrer">
        {enlace.imagen && !imagenRota && <img src={enlace.imagen} alt="" loading="lazy" onError={() => setImagenRota(true)} />}
        <span className="txt">
          <b>{enlace.titulo || dominio(enlace.url)}</b>
          {enlace.titulo && <small>{dominio(enlace.url)}</small>}
        </span>
      </a>
      <button className="btn text" type="button" aria-label="Quitar link" onClick={onQuitar}>Quitar</button>
    </li>
  )
}

export default function Enlaces({ valor, onCambio, max, etiqueta = 'Pegá un link' }: Props) {
  const lista = valor ?? []
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const actual = useRef(lista)
  actual.current = lista

  async function agregar(ev: FormEvent) {
    ev.preventDefault()
    if (ocupado) return
    const url = normalizarUrl(texto)
    if (!url) { if (texto.trim()) setError('Ese link no parece válido'); return }
    setError('')
    if (actual.current.some((e) => e.url === url)) { setTexto(''); return }
    setOcupado(true)
    try {
      const enlace = await obtenerVistaPrevia(url)
      // Pudo haber cambios mientras se esperaba la vista previa: se parte de la lista más reciente.
      const base = actual.current
      if (base.some((e) => e.url === url)) { setTexto(''); return }
      if (max !== undefined && base.length >= max) return
      if ((await onCambio([...base, enlace])) !== false) setTexto('')
    } finally {
      setOcupado(false)
    }
  }

  async function quitar(url: string) {
    await onCambio(actual.current.filter((e) => e.url !== url))
  }

  const lleno = max !== undefined && lista.length >= max
  return (
    <div className="enlaces">
      {lista.length > 0 && (
        <ul>{lista.map((e) => <Tarjeta key={e.url} enlace={e} onQuitar={() => void quitar(e.url)} />)}</ul>
      )}
      {!lleno && (
        <form className="inline" onSubmit={(ev) => void agregar(ev)} noValidate>
          <label style={{ flex: 1, minWidth: 180 }}>
            {etiqueta}
            <input className="field" type="text" inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false}
              placeholder="https://…" value={texto} aria-invalid={error ? true : undefined}
              onChange={(ev) => { setTexto(ev.target.value); setError('') }} />
          </label>
          <button className="btn tonal" type="submit" disabled={ocupado}>{ocupado ? 'Buscando…' : 'Agregar'}</button>
        </form>
      )}
      {error && <span className="err" role="alert">{error}</span>}
    </div>
  )
}
