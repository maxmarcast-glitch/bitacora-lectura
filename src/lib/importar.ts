import { buscarLibros } from './busqueda'
import { recortar, TOPES } from './recortar'
import { agregarEjemplar, agregarFrase, asegurarLibro, borrarLibroManual, crearLibroManual, guardarPerfil, listarEjemplares, listarFrasesDeEjemplar, YaEnBiblioteca } from './datos'
import type { CandidatoLibro, Estado, Libro } from './tipos'

export interface FraseVieja { texto: string; pagina: number; nota: string; creada: number }
export interface LibroViejo {
  titulo: string; autor: string; estado: Estado; genero: string; formato: string; paginas: number; paginaActual: number
  inicio: string; fin: string; motivo: string; puntaje: number; notas: string; creado: number; actualizado: number; frases: FraseVieja[]
}
export interface ExportViejo { version: 1; exportado: string; meta: number; libros: LibroViejo[] }
export interface ResultadoImportacion {
  libros: number; frases: number; aMano: number
  yaEstaban: number
  // Títulos de los libros que se saltearon porque ya estaban.
  saltados: string[]
  // Libros cuya búsqueda falló (cuota, red) y quedaron cargados a mano.
  sinBuscar: number
  // Títulos de los libros que no se pudieron importar del todo.
  conError: string[]
  metaGuardada: boolean
}

export class ExportInvalido extends Error {
  constructor(mensaje = 'Ese texto no es una exportación de la Bitácora') {
    super(mensaje)
    this.name = 'ExportInvalido'
  }
}

// ---------- Lectura del texto exportado ----------

const ESTADOS: Estado[] = ['porleer', 'leyendo', 'leido', 'abandonado']
const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const texto = (x: unknown) => (typeof x === 'string' ? x : '')
const entero = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0)
const fechaDia = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '')

function leerFrase(x: unknown): FraseVieja | null {
  if (!esObjeto(x)) return null
  const t = texto(x.texto).trim()
  if (!t) return null
  return { texto: recortar(t, TOPES.fraseTexto), pagina: entero(x.pagina), nota: recortar(texto(x.nota), TOPES.fraseNota), creada: entero(x.creada) }
}

function leerLibro(x: unknown): LibroViejo {
  if (!esObjeto(x) || !texto(x.titulo).trim()) throw new ExportInvalido()
  return {
    titulo: recortar(texto(x.titulo).trim(), TOPES.titulo), autor: recortar(texto(x.autor).trim(), TOPES.autor),
    estado: ESTADOS.includes(x.estado as Estado) ? (x.estado as Estado) : 'porleer',
    genero: recortar(texto(x.genero), TOPES.genero), formato: recortar(texto(x.formato), TOPES.formato), paginas: entero(x.paginas), paginaActual: entero(x.paginaActual),
    inicio: fechaDia(x.inicio), fin: fechaDia(x.fin), motivo: recortar(texto(x.motivo), TOPES.motivo), puntaje: Math.min(5, entero(x.puntaje)),
    notas: recortar(texto(x.notas), TOPES.notas), creado: entero(x.creado), actualizado: entero(x.actualizado),
    frases: (Array.isArray(x.frases) ? x.frases : []).map(leerFrase).filter((f) => f !== null),
  }
}

export const MAXIMO_LIBROS = 2000

export function parsearExport(textoCrudo: string): ExportViejo {
  let crudo: unknown
  try { crudo = JSON.parse(textoCrudo) } catch { throw new ExportInvalido() }
  if (!esObjeto(crudo) || crudo.version !== 1 || !Array.isArray(crudo.libros)) throw new ExportInvalido()
  if (crudo.libros.length > MAXIMO_LIBROS) throw new ExportInvalido(`Son demasiados libros para importar de una vez (máximo ${MAXIMO_LIBROS}).`)
  return {
    version: 1, exportado: texto(crudo.exportado), meta: entero(crudo.meta),
    libros: crudo.libros.map(leerLibro),
  }
}

// ---------- Elección del libro ----------

const sinAcentos = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const tituloNormal = (s: string) => sinAcentos(s.split(':')[0]).replace(/\s+/g, ' ').trim()
const apellidos = (s: string) => new Set(sinAcentos(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3))

// Mismo título (sin acentos ni subtítulo) y, si el libro viejo tiene autor, al menos un apellido en común.
export function esElMismo(viejo: { titulo: string; autor: string }, otro: { titulo: string; autor: string }): boolean {
  if (tituloNormal(viejo.titulo) !== tituloNormal(otro.titulo)) return false
  if (!viejo.autor.trim()) return true
  const mios = apellidos(viejo.autor)
  return [...apellidos(otro.autor)].some((w) => mios.has(w))
}

// Para no duplicar libros cargados a mano: exige autor y que coincida el último nombre (el apellido).
const ultimo = (s: string) => {
  const w = sinAcentos(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const u = w[w.length - 1] ?? ''
  return u.length >= 3 ? u : ''
}
function mismoManual(viejo: { titulo: string; autor: string }, otro: { titulo: string; autor: string }): boolean {
  if (tituloNormal(viejo.titulo) !== tituloNormal(otro.titulo)) return false
  const u = ultimo(viejo.autor)
  return !!u && u === ultimo(otro.autor)
}

async function buscarCandidato(l: LibroViejo): Promise<{ candidato?: CandidatoLibro; fallo: boolean }> {
  try {
    const { candidatos, fallaron } = await buscarLibros(`${l.titulo} ${l.autor}`.trim())
    return { candidato: candidatos.find((c) => esElMismo(l, c)), fallo: fallaron.length > 0 }
  } catch {
    // Sin red o con los dos proveedores caídos se carga a mano: la importación no se corta.
    return { fallo: true }
  }
}

// ---------- Importación ----------

const aIso = (ms: number) => new Date(ms).toISOString()
const pausa = (ms: number) => (ms > 0 ? new Promise<void>((ok) => setTimeout(ok, ms)) : Promise.resolve())
const clave = (t: string) => t.replace(/\s+/g, ' ').trim()

export interface OpcionesImportar { pausaMs?: number }

export async function importar(
  exp: ExportViejo, alProgresar: (n: number, total: number) => void, { pausaMs = 300 }: OpcionesImportar = {},
): Promise<ResultadoImportacion> {
  const r: ResultadoImportacion = { libros: 0, frases: 0, aMano: 0, yaEstaban: 0, saltados: [], sinBuscar: 0, conError: [], metaGuardada: true }
  let existentes: Promise<{ libro: Pick<Libro, 'fuente' | 'titulo' | 'autor'> }[]> | undefined
  // Los libros cargados a mano no tienen id compartido, así que para no duplicarlos al importar dos veces
  // se comparan con lo que ya hay en la biblioteca (se lee una sola vez).
  const yaCargadoAMano = async (l: LibroViejo) => {
    existentes ??= listarEjemplares().catch(() => [])
    return (await existentes).some((e) => e.libro.fuente === 'manual' && mismoManual(l, e.libro))
  }

  // Agrega las frases que faltan (una que falla no corta las demás). `ya` son los textos que el ejemplar ya tiene.
  const cargarFrases = async (l: LibroViejo, ejemplarId: string, ya: Set<string>) => {
    for (const f of l.frases) {
      if (ya.has(clave(f.texto))) continue
      try {
        await agregarFrase({
          ejemplar_id: ejemplarId, texto: f.texto, pagina: f.pagina || null, nota: f.nota, vis: 'privado',
          ...(f.creada && { creada: aIso(f.creada) }),
        })
        ya.add(clave(f.texto))
        r.frases++
      } catch { r.conError.push(`${l.titulo} (una frase)`) }
    }
  }

  const total = exp.libros.length
  for (const [i, l] of exp.libros.entries()) {
    alProgresar(i + 1, total)
    if (i > 0) await pausa(pausaMs)
    try {
      const { candidato, fallo } = await buscarCandidato(l)
      let libro: Libro
      let manual = false
      if (candidato) libro = await asegurarLibro(candidato)
      else {
        if (await yaCargadoAMano(l)) { r.yaEstaban++; r.saltados.push(l.titulo); continue }
        libro = await crearLibroManual({ titulo: l.titulo, autor: l.autor, paginas: l.paginas || null })
        manual = true
        if (fallo) r.sinBuscar++
      }
      let ejemplarId: string
      try {
        ejemplarId = (await agregarEjemplar(libro.id, {
          estado: l.estado, formato: l.formato, genero: l.genero, paginas: l.paginas, pagina_actual: l.paginaActual,
          inicio: l.inicio || null, fin: l.fin || null, motivo: l.motivo, puntaje: l.puntaje,
          vis: 'privado', vis_manual: true,
          ...(l.notas.trim() && { notas: l.notas, notas_vis: 'privado' as const }),
          ...(l.creado && { creado: aIso(l.creado) }), ...(l.actualizado && { actualizado: aIso(l.actualizado) }),
        })).id
      } catch (e) {
        if (!(e instanceof YaEnBiblioteca)) {
          // No dejar huérfano el libro manual recién creado.
          if (manual) try { await borrarLibroManual(libro.id) } catch { /* queda invisible para otros */ }
          throw e
        }
        // Ya estaba: se completan solo las frases que faltaron en una importación anterior.
        r.yaEstaban++
        r.saltados.push(l.titulo)
        if (l.frases.length) {
          const previas = await listarFrasesDeEjemplar(e.ejemplarId)
          await cargarFrases(l, e.ejemplarId, new Set(previas.map((f) => clave(f.texto))))
        }
        continue
      }
      r.libros++
      if (manual) r.aMano++
      await cargarFrases(l, ejemplarId, new Set())
    } catch { r.conError.push(l.titulo) }
  }

  if (exp.meta > 0) {
    try { await guardarPerfil({ meta_anual: exp.meta }) } catch { r.metaGuardada = false }
  }
  return r
}

export function resumenTexto(r: ResultadoImportacion): string {
  const pl = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios)
  return `${pl(r.libros, 'Se importó', 'Se importaron')} ${r.libros} ${pl(r.libros, 'libro', 'libros')} y ${r.frases} ${pl(r.frases, 'frase', 'frases')}`
    + ` (${r.aMano} ${pl(r.aMano, 'cargado', 'cargados')} a mano)`
    + (r.yaEstaban > 0 ? ` (${r.yaEstaban} ya ${pl(r.yaEstaban, 'estaba', 'estaban')})` : '')
    + (r.sinBuscar > 0 ? ` · ${r.sinBuscar} sin buscar (quedaron a mano)` : '')
    + (r.conError.length > 0 ? ` · ${r.conError.length} con error` : '')
}
