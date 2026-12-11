import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { FotoIlegible, FotoPesada, SinLugarParaFotos, subirFoto, type TipoFoto } from '../lib/fotos'
import Toast, { type AvisoToast } from './Toast'

interface Props {
  etiqueta: string
  tipo: TipoFoto
  /** Foto actual (ya subida o guardada). */
  url: string | null
  alt: string
  onSubida: (url: string) => void
  /** Avisa si hay una subida en curso (para no guardar a medias). */
  onOcupado?: (ocupado: boolean) => void
}

// Elegir una foto: se comprime y se sube al elegirla. Si no se puede leer o subir, avisa con un toast
// y no cambia nada: el formulario que lo contiene sigue con sus datos y se puede guardar sin foto.
export default function CampoFoto({ etiqueta, tipo, url, alt, onSubida, onOcupado }: Props) {
  const [subiendo, setSubiendo] = useState(false)
  const [aviso, setAviso] = useState<AvisoToast | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(null), 5000)
    return () => clearTimeout(t)
  }, [aviso])

  async function elegir(ev: ChangeEvent<HTMLInputElement>) {
    const input = ev.target
    const f = input.files?.[0]
    if (!f) return
    setAviso(null)
    setSubiendo(true)
    onOcupado?.(true)
    try {
      onSubida(await subirFoto(f, tipo))
    } catch (e) {
      const sinTapa = tipo === 'tapa' ? ' o guardalo sin tapa' : ''
      setAviso({
        error: true,
        mensaje: e instanceof FotoIlegible ? `No pudimos leer esa foto. Probá con otra${sinTapa}`
          : e instanceof FotoPesada ? `Esa foto es muy pesada. Probá con otra${sinTapa}`
            : e instanceof SinLugarParaFotos ? 'Llegaste al máximo de fotos que se pueden guardar.'
              : 'No se pudo subir la foto. Probá de nuevo.',
      })
    } finally {
      setSubiendo(false)
      onOcupado?.(false)
      input.value = ''
    }
  }

  const clase = tipo === 'tapa' ? 'tapa big' : 'avatar'

  return (
    <div className="foto-campo">
      {url
        ? <img className={clase} src={url} alt={alt} />
        : <div className={`${clase} foto-vacia`} aria-hidden="true" />}
      <label className="visually-hidden">{etiqueta}
        <input ref={inputRef} tabIndex={-1} type="file" accept="image/*" disabled={subiendo} onChange={elegir} />
      </label>
      <button type="button" className="btn tonal" disabled={subiendo} onClick={() => inputRef.current?.click()}>
        {subiendo ? 'Subiendo…' : url ? 'Cambiar foto' : 'Elegir foto'}
      </button>
      <span role="status" className="visually-hidden">{subiendo ? 'Subiendo la foto…' : ''}</span>
      <Toast aviso={aviso} onCerrar={() => setAviso(null)} />
    </div>
  )
}
