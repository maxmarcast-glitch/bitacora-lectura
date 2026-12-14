import { useEffect, useRef, useState, type FormEvent } from 'react'
import { fechaHora } from '../../lib/bitacora'
import { reportarContenido } from '../../lib/charlas'
import { listarFrasesDeEjemplar } from '../../lib/datos'
import { borrarAporte, borrarRespuestaAporte, citar, compartirAporte, mensajeError, responderAporte } from '../../lib/grupos'
import { hashLector } from '../../lib/ruta'
import { motivoError } from '../../lib/rpc'
import type { Aporte, Frase, Grupo, TipoAporte } from '../../lib/tipos'
import Avatar from '../Avatar'
import Confirmar from '../Confirmar'
import Hilo from '../Hilo'
import Reportar from '../Reportar'

interface Props {
  grupo: Grupo
  // Lo que se está escribiendo lo guarda la vista: si el grupo deja de estar disponible, no se pierde.
  borradores: Record<string, string>
  setBorrador: (clave: string, texto: string) => void
  viejo: boolean
  recargar: () => Promise<void>
  avisar: (mensaje: string, error?: boolean) => void
}

const TIPOS: [TipoAporte, string][] = [['frase', 'Frase'], ['opinion', 'Opinión'], ['idea', 'Idea'], ['analisis', 'Análisis']]
const NOMBRE = Object.fromEntries(TIPOS) as Record<TipoAporte, string>
const corta = (t: string) => (t.length > 60 ? `${t.slice(0, 60).trimEnd()}…` : t)

// Lo que el grupo comparte sobre un libro. Lo que está más adelante de donde voy aparece tapado.
export default function Aportes(p: Props) {
  const { ronda: r } = p.grupo
  const [destapados, setDestapados] = useState<string[]>([])
  return (
    <section className="aportes" aria-labelledby="aportes">
      <h3 id="aportes">Lo que compartimos</h3>
      {r.estado === 'leyendo' && (r.mi_lectura ? <Compartir {...p} /> : <p className="panel small">Sumate a la lectura para compartir frases, opiniones, ideas y análisis.</p>)}
      {p.viejo && <p className="err" role="alert">No pudimos actualizar el grupo. <button type="button" className="mini" onClick={() => void p.recargar()}>Actualizar</button></p>}
      {!r.aportes.length ? <div className="empty"><p>{r.estado === 'terminado' ? 'Nadie compartió nada sobre este libro.' : 'Todavía nadie compartió nada.'}</p></div> : (
        <ul>
          {r.aportes.map((a) => (
            <li key={a.id}>
              {a.tapado && !destapados.includes(a.id)
                ? <Tapado aporte={a} onVer={() => setDestapados((l) => [...l, a.id])} />
                : <UnAporte {...p} aporte={a} enfocar={destapados.includes(a.id)} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Tapado({ aporte: a, onVer }: { aporte: Aporte; onVer: () => void }) {
  return (
    <article className="panel tapado">
      <p><b>{a.autor.nombre}</b> compartió algo de la página {a.pagina} de su edición, más adelante de donde vas.</p>
      <button type="button" className="mini" aria-label={`Ver igual lo que compartió ${a.autor.nombre} de la página ${a.pagina}`} onClick={onVer}>Ver igual</button>
    </article>
  )
}

function UnAporte({ grupo: g, aporte: a, enfocar, borradores, setBorrador, viejo, recargar, avisar }: Props & { aporte: Aporte; enfocar: boolean }) {
  const [abierto, setAbierto] = useState(false)
  const [dialogo, setDialogo] = useState<'borrar' | 'reportar' | null>(null)
  const raiz = useRef<HTMLElement>(null)
  // Al destapar desaparece el botón: con teclado, el foco pasa a lo destapado.
  useEffect(() => { if (enfocar) raiz.current?.focus() }, [enfocar])
  const libro = g.ronda.libro!
  const nombre = a.mio ? 'Vos' : a.autor.nombre
  const n = a.respuestas.length

  async function copiar() {
    try { await navigator.clipboard.writeText(citar(a.texto, libro, a.pagina)); avisar('Cita copiada.') } catch { avisar('No se pudo copiar.', true) }
  }

  return (
    <article className="panel aporte" ref={raiz} tabIndex={-1} aria-label={`${NOMBRE[a.tipo]} de ${nombre}`}>
      <header>
        <Avatar nombre={a.autor.nombre} foto={a.autor.foto_url} />
        <span className="persona-txt">
          <span>{a.mio ? <b>Vos</b> : <a href={hashLector(a.autor.id)}>{a.autor.nombre}</a>} <span className="etiqueta">{NOMBRE[a.tipo]}</span></span>
          <span className="small">{[a.pagina ? `pág. ${a.pagina}` : '', fechaHora(a.creado)].filter(Boolean).join(' · ')}</span>
        </span>
      </header>
      {a.tipo === 'frase' ? <blockquote>{a.texto}</blockquote> : <p>{a.texto}</p>}
      {a.comentario && <p className="nota">{a.comentario}</p>}
      <span className="inline">
        <button type="button" className="mini" aria-expanded={abierto} aria-label={`${n ? `Respuestas (${n})` : 'Responder'} a ${NOMBRE[a.tipo].toLowerCase()} de ${nombre}`} onClick={() => setAbierto((v) => !v)}>{n ? `Respuestas (${n})` : 'Responder'}</button>
        {a.tipo === 'frase' && <button type="button" className="mini" onClick={() => void copiar()}>Copiar cita</button>}
        {a.borrable && <button type="button" className="mini" aria-label={`Borrar ${NOMBRE[a.tipo].toLowerCase()} de ${nombre}`} onClick={() => setDialogo('borrar')}>Borrar</button>}
        {!a.mio && <button type="button" className="mini" aria-label={`Reportar ${NOMBRE[a.tipo].toLowerCase()} de ${nombre}`} onClick={() => setDialogo('reportar')}>Reportar</button>}
      </span>
      {abierto && (
        <Hilo titulo="Respuestas" vacio="Todavía no hay respuestas." mensajes={a.respuestas} tipo="respuesta_grupo" etiqueta="Escribí una respuesta" nota="La lee el grupo."
          onEnviar={(t) => responderAporte(a.id, t)} onBorrar={borrarRespuestaAporte} texto={borradores[a.id] ?? ''} setTexto={(t) => setBorrador(a.id, t)} viejo={viejo} recargar={recargar} avisar={avisar} />
      )}
      {dialogo === 'borrar' && (
        <Confirmar titulo="Borrar" accion="Borrar" texto={`¿Borrar esto${n ? ' con sus respuestas' : ''}? No se puede deshacer.`} onCerrar={() => setDialogo(null)}
          onConfirmar={async () => {
            try { await borrarAporte(a.id); await recargar(); return true } catch (e) { avisar(mensajeError(e), true); return false }
          }} />
      )}
      {dialogo === 'reportar' && (
        <Reportar titulo="Reportar" nombre={a.autor.nombre} avisar={avisar} onCerrar={() => setDialogo(null)} enviar={(motivo, t) => reportarContenido('aporte', a.id, motivo, t)} />
      )}
    </article>
  )
}

function Compartir({ grupo: g, borradores, setBorrador, recargar, avisar }: Props) {
  const { ronda: r } = g
  const mia = r.mi_lectura!
  // Por ronda: lo escrito sobre un libro no aparece en el formulario del siguiente.
  const campo = (nombre: string) => `${r.id}:${nombre}`
  const texto = borradores[campo('texto')] ?? ''
  const setTexto = (t: string) => setBorrador(campo('texto'), t)
  const comentario = borradores[campo('comentario')] ?? ''
  const setComentario = (t: string) => setBorrador(campo('comentario'), t)
  // Plegado para que lo compartido quede a la vista; abierto si había algo a medio escribir.
  const [abierto, setAbierto] = useState(!!texto)
  const [tipo, setTipo] = useState<TipoAporte>('frase')
  const [pagina, setPagina] = useState('')
  const [frases, setFrases] = useState<Frase[]>([])
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enCurso = useRef(false)
  const campoPagina = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let vigente = true
    listarFrasesDeEjemplar(mia.ejemplar_id).then((l) => vigente && setFrases(l)).catch(() => {}) // sin ellas se escribe igual
    return () => { vigente = false }
  }, [mia.ejemplar_id])

  const esFrase = tipo === 'frase'
  const tope = esFrase ? 2000 : 5000
  // Para no pisar lo que ya escribió, se ofrecen solo con el campo vacío o con otra frase recién traída.
  const puedeTraer = esFrase && frases.length > 0 && (!texto.trim() || frases.some((f) => f.texto === texto))

  function traer(id: string) {
    const f = frases.find((x) => x.id === id)
    if (f) { setTexto(f.texto); setPagina(f.pagina ? String(f.pagina) : '') }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (enCurso.current) return
    if (!texto.trim()) { setError('Escribí qué querés compartir.'); return }
    if (texto.trim().length > tope) { setError(`Puede tener hasta ${tope} letras y tiene ${texto.trim().length}.`); return }
    // Una página mal escrita no se toma como «sin página»: quedaría a la vista de todos.
    if (campoPagina.current?.validity.badInput || (pagina && !/^0*[1-9]\d*$/.test(pagina))) { setError('Revisá el número de página.'); return }
    enCurso.current = true
    setError('')
    setEnviando(true)
    try {
      await compartirAporte(r.id, { tipo, texto: texto.trim(), comentario: tipo === 'frase' ? comentario.trim() : '', pagina: parseInt(pagina, 10) || null })
      setTexto(''); setComentario(''); setPagina('')
      avisar('Compartido con el grupo.')
      await recargar()
    } catch (err) {
      setError(motivoError(err) === 'pagina' ? (mia.paginas ? `Tu edición tiene ${mia.paginas} páginas. Revisá la página o corregí tu libro en la Biblioteca.` : 'Revisá el número de página.') : mensajeError(err))
    } finally {
      enCurso.current = false
      setEnviando(false)
    }
  }

  return (
    <details className="panel compartir-caja" open={abierto} onToggle={(e) => setAbierto(e.currentTarget.open)}>
    <summary>Compartir algo</summary>
    <form className="compartir" noValidate onSubmit={enviar} aria-label="Compartir con el grupo">
      <div role="group" aria-label="Qué querés compartir" className="chips">
        {TIPOS.map(([k, t]) => <button key={k} type="button" className="chip" aria-pressed={tipo === k} onClick={() => setTipo(k)}>{t}</button>)}
      </div>
      {puedeTraer && (
        <label>Traer una de mis frases
          <select className="field" value="" onChange={(e) => traer(e.target.value)}>
            <option value="">Elegí una, o escribila abajo</option>
            {frases.map((f) => <option key={f.id} value={f.id}>{corta(f.texto)}</option>)}
          </select>
        </label>
      )}
      <label>{esFrase ? 'La frase, tal como está en el libro' : 'Lo que querés decir'}
        <textarea className="field" rows={4} maxLength={tope} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      {esFrase && <label>Tu comentario (opcional)<textarea className="field" rows={2} maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} /></label>}
      <label>Página de tu edición (opcional)<input ref={campoPagina} className="field" type="number" min={1} max={mia.paginas || undefined} inputMode="numeric" aria-describedby="ayuda-pagina" value={pagina} onChange={(e) => setPagina(e.target.value)} /></label>
      <p className="small" id="ayuda-pagina">{pagina ? 'Queda tapado para quien todavía no llegó hasta ahí.' : 'Sin página se ve siempre: ojo con contar partes del libro.'}</p>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="actions"><button type="submit" className="btn" disabled={enviando}>Compartir</button></div>
    </form>
    </details>
  )
}
