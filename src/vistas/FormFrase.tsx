import { useState, type FormEvent } from 'react'
import Enlaces from '../componentes/Enlaces'
import Modal from '../componentes/Modal'
import type { Ejemplar, Enlace, Frase } from '../lib/tipos'

export interface CamposFrase { ejemplar_id: string; texto: string; pagina: number | null; nota: string; enlace: Enlace | null }

interface Props {
  ejemplares: Ejemplar[]
  // Libro preseleccionado al agregar.
  ejemplarId?: string
  // Si viene, es una edición (el libro no cambia).
  frase?: Frase
  onCancelar: () => void
  // Devuelve true si se guardó. Si falla, avisa por su cuenta y devuelve false: lo escrito se conserva.
  onGuardar: (c: CamposFrase) => Promise<boolean>
}

export default function FormFrase({ ejemplares, ejemplarId, frase, onCancelar, onGuardar }: Props) {
  const [libro, setLibro] = useState(frase?.ejemplar_id ?? ejemplarId ?? ejemplares[0]?.id ?? '')
  const [texto, setTexto] = useState(frase?.texto ?? '')
  const [pagina, setPagina] = useState(frase?.pagina ? String(frase.pagina) : '')
  const [nota, setNota] = useState(frase?.nota ?? '')
  const [enlace, setEnlace] = useState<Enlace | null>(frase?.enlace ?? null)
  const [errTexto, setErrTexto] = useState(false)
  const [errPagina, setErrPagina] = useState(false)
  const [guardando, setGuardando] = useState(false)

  const elegido = ejemplares.find((x) => x.id === libro)
  const elegible = !frase && ejemplares.length > 1

  async function enviar(ev: FormEvent) {
    ev.preventDefault()
    if (guardando) return
    const t = texto.trim()
    const p = pagina.trim()
    const pOk = !p || /^[1-9]\d*$/.test(p)
    setErrTexto(!t)
    setErrPagina(!pOk)
    if (!t || !pOk || !libro) return
    setGuardando(true)
    try {
      await onGuardar({ ejemplar_id: libro, texto: t, pagina: p ? parseInt(p, 10) : null, nota: nota.trim(), enlace })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={frase ? 'Editar frase' : 'Agregar frase'} onCerrar={onCancelar}>
      <div className="dlg">
        <h2>{frase ? 'Editar frase' : 'Agregar frase'}</h2>
        <form id="form-frase" style={{ display: 'grid', gap: 12 }} noValidate onSubmit={(ev) => void enviar(ev)}>
          {elegible ? (
            <label>Libro
              <select className="field" value={libro} onChange={(ev) => setLibro(ev.target.value)}>
                {ejemplares.map((x) => <option key={x.id} value={x.id}>{x.libro.titulo}{x.libro.autor ? ` — ${x.libro.autor}` : ''}</option>)}
              </select>
            </label>
          ) : elegido && <span className="small">{elegido.libro.titulo}{elegido.libro.autor ? ` — ${elegido.libro.autor}` : ''}</span>}
          <label>Frase
            <textarea className="field" rows={4} maxLength={2000} value={texto} aria-invalid={errTexto || undefined}
              onChange={(ev) => { setTexto(ev.target.value); setErrTexto(false) }} />
          </label>
          {errTexto && <span className="err" role="alert">Escribí la frase.</span>}
          <div className="row">
            <label>Página
              <input className="field" type="number" min={1} step={1} inputMode="numeric" value={pagina} aria-invalid={errPagina || undefined}
                onChange={(ev) => { setPagina(ev.target.value); setErrPagina(false) }} />
            </label>
            <label>Tu comentario
              <input className="field" maxLength={300} autoComplete="off" value={nota} onChange={(ev) => setNota(ev.target.value)} />
            </label>
          </div>
          {errPagina && <span className="err" role="alert">La página tiene que ser un número entero desde 1.</span>}
        </form>
        <section style={{ display: 'grid', gap: 8 }} aria-label="Link de la frase">
          <Enlaces valor={enlace ? [enlace] : []} max={1} etiqueta="Pegá un link (opcional)" onCambio={(l) => { setEnlace(l[0] ?? null) }} />
        </section>
        <div className="actions">
          <button className="btn text" type="button" onClick={onCancelar}>Cancelar</button>
          <button className="btn" type="submit" form="form-frase" disabled={guardando}>Guardar frase</button>
        </div>
      </div>
    </Modal>
  )
}
