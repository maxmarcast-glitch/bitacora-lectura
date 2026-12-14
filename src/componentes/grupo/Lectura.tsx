import { useEffect, useRef, useState, type FormEvent } from 'react'
import { hoy } from '../../lib/bitacora'
import { actualizarEjemplar } from '../../lib/datos'
import { cerrarLectura, mensajeError, sumarmeALectura } from '../../lib/grupos'
import { motivoError } from '../../lib/rpc'
import { hashGrupo } from '../../lib/ruta'
import type { Ejemplar, Grupo } from '../../lib/tipos'
import Confirmar from '../Confirmar'
import Tapa from '../Tapa'

interface Props { grupo: Grupo; recargar: () => Promise<void>; avisar: (mensaje: string, error?: boolean) => void }

const entero = (s: string) => Math.max(0, parseInt(s, 10) || 0)

// El libro que se está leyendo: sumarse, decir por dónde voy y, si coordino, terminar.
export default function Lectura({ grupo: g, recargar, avisar }: Props) {
  const { ronda: r } = g
  const libro = r.libro!
  const mia = r.mi_lectura
  const avance = g.integrantes.find((i) => i.soy_yo)?.avance ?? 0
  const [pagina, setPagina] = useState(String(mia?.pagina_actual || ''))
  const [paginas, setPaginas] = useState(String(libro.paginas || ''))
  const [terminar, setTerminar] = useState(false)
  const [esperando, setEsperando] = useState(false)
  const enCurso = useRef(false)
  // Si cambió en la Biblioteca o en otro teléfono, el campo se pone al día.
  useEffect(() => { setPagina(String(mia?.pagina_actual || '')) }, [mia?.pagina_actual])

  async function hacer(accion: () => Promise<unknown>, listo: string) {
    if (enCurso.current) return
    enCurso.current = true
    setEsperando(true)
    try {
      await accion()
      avisar(listo)
    } catch (e) {
      avisar(mensajeError(e), true)
    }
    await recargar()
    enCurso.current = false
    setEsperando(false)
  }

  const pidePaginas = !r.tengo || !r.tengo.paginas
  function sumarme(e: FormEvent) {
    e.preventDefault()
    void hacer(() => sumarmeALectura(r.id, pidePaginas ? entero(paginas) : 0), r.tengo ? 'Listo: el grupo ya ve por dónde vas.' : 'Listo: el libro está en tu Biblioteca, en «Leyendo».')
  }

  // Marcar una página en un libro que estaba en «Por leer» o «Abandonado» es empezarlo de nuevo.
  function guardar(e: FormEvent) {
    e.preventDefault()
    const p = entero(pagina)
    if (mia!.paginas && p > mia!.paginas) { avisar(`Tu edición tiene ${mia!.paginas} páginas. Si no es así, corregilo en tu Biblioteca.`, true); return }
    const cambios: Partial<Ejemplar> = { pagina_actual: p }
    if (mia!.estado !== 'leyendo') { cambios.estado = 'leyendo'; cambios.inicio = mia!.inicio || hoy() }
    void hacer(() => actualizarEjemplar(mia!.ejemplar_id, cambios), 'Avance guardado.')
  }

  return (
    <section className="panel recomendado" aria-label="Lo que estamos leyendo">
      <div className="head">
        <Tapa libro={libro} grande />
        <div>
          <span className="eyebrow">Leyendo</span>
          <h3>{libro.titulo}</h3>
          <span className="book-author">{libro.autor || 'Autor sin indicar'}</span>
        </div>
      </div>
      {libro.sinopsis && <details><summary>De qué trata</summary><p className="sinopsis">{libro.sinopsis}</p></details>}

      {!mia ? (
        <form className="lectura" onSubmit={sumarme}>
          <p className="small">{r.tengo ? 'Ya tenés este libro en tu Biblioteca: se usa ese, con el avance que tenga.' : 'Se agrega a tu Biblioteca, en «Leyendo».'} El grupo ve solo por dónde vas, no tus notas ni tu puntaje.</p>
          {pidePaginas && (
            <>
              <label>Páginas de tu edición<input className="field" type="number" min={0} inputMode="numeric" aria-describedby="paginas-grupo" value={paginas} onChange={(e) => setPaginas(e.target.value)} /></label>
              <p className="small" id="paginas-grupo">Fijate en tu libro: con ese número calculamos por dónde vas, aunque los demás tengan otra edición.</p>
            </>
          )}
          <div className="actions"><button type="submit" className="btn" disabled={esperando}>Sumarme a la lectura</button></div>
        </form>
      ) : mia.estado === 'leido' ? <p>Ya lo terminaste. <a href={`#biblioteca?libro=${mia.ejemplar_id}`}>Ver en tu Biblioteca</a></p> : (
        <form className="lectura" onSubmit={guardar}>
          <label>¿Por qué página vas?<input className="field" type="number" min={0} max={mia.paginas || undefined} inputMode="numeric" value={pagina} onChange={(e) => setPagina(e.target.value)} /></label>
          <p className="small">
            {mia.paginas ? `De ${mia.paginas} (${avance}%). ` : 'Sin las páginas de tu edición no podemos calcular tu porcentaje. '}
            <a href={`#biblioteca?libro=${mia.ejemplar_id}`}>Ver en tu Biblioteca</a>
          </p>
          <div className="actions">
            <button type="button" className="btn text" disabled={esperando}
              onClick={() => void hacer(() => actualizarEjemplar(mia.ejemplar_id, { estado: 'leido', fin: hoy(), pagina_actual: mia.paginas || mia.pagina_actual }), '¡Terminado! También quedó en tu Biblioteca.')}>Lo terminé</button>
            <button type="submit" className="btn" disabled={esperando}>Guardar</button>
          </div>
        </form>
      )}
      {g.coordino && <div className="actions"><button type="button" className="btn text" onClick={() => setTerminar(true)}>Terminar la lectura del grupo</button></div>}
      {terminar && (
        <Confirmar titulo="Terminar la lectura" accion="Terminar" texto={`«${libro.titulo}» pasa a los libros leídos en el grupo, se destapa todo lo compartido y se abre la votación del próximo. No se puede volver atrás.`}
          onCerrar={() => setTerminar(false)}
          onConfirmar={async () => {
            try { await cerrarLectura(r.id) } catch (e) {
              const ya = motivoError(e) === 'cambio'
              avisar(ya ? 'La lectura ya estaba terminada.' : mensajeError(e), true)
              if (ya) await recargar()
              return ya
            }
            // Si ya estaba en el enlace de este libro, cambiar la dirección no actualiza nada.
            const destino = hashGrupo(g.id, r.id)
            if (window.location.hash === destino) await recargar()
            else window.location.hash = destino
            return true
          }} />
      )}
    </section>
  )
}
