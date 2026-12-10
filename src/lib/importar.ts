import { buscarLibros } from './busqueda'
import { agregarEjemplar, agregarFrase, asegurarLibro, crearLibroManual, guardarPerfil, listarEjemplares, YaEnBiblioteca } from './datos'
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
  return { texto: t, pagina: entero(x.pagina), nota: texto(x.nota), creada: entero(x.creada) }
}

function leerLibro(x: unknown): LibroViejo {
  if (!esObjeto(x) || !texto(x.titulo).trim()) throw new ExportInvalido()
  return {
    titulo: texto(x.titulo).trim(), autor: texto(x.autor).trim(),
    estado: ESTADOS.includes(x.estado as Estado) ? (x.estado as Estado) : 'porleer',
    genero: texto(x.genero), formato: texto(x.formato), paginas: entero(x.paginas), paginaActual: entero(x.paginaActual),
    inicio: fechaDia(x.inicio), fin: fechaDia(x.fin), motivo: texto(x.motivo), puntaje: Math.min(5, entero(x.puntaje)),
    notas: texto(x.notas), creado: entero(x.creado), actualizado: entero(x.actualizado),
    frases: (Array.isArray(x.frases) ? x.frases : []).map(leerFrase).filter((f) => f !== null),
  }
}

export function parsearExport(textoCrudo: string): ExportViejo {
  let crudo: unknown
  try { crudo = JSON.parse(textoCrudo) } catch { throw new ExportInvalido() }
  if (!esObjeto(crudo) || crudo.version !== 1 || !Array.isArray(crudo.libros)) throw new ExportInvalido()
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

async function buscarCandidato(l: LibroViejo): Promise<CandidatoLibro | undefined> {
  try {
    const { candidatos } = await buscarLibros(`${l.titulo} ${l.autor}`.trim())
    return candidatos.find((c) => esElMismo(l, c))
  } catch {
    // Sin red o con los dos proveedores caídos se carga a mano: la importación no se corta.
    return undefined
  }
}

// ---------- Importación ----------

const aIso = (ms: number) => new Date(ms).toISOString()

export async function importar(exp: ExportViejo, alProgresar: (n: number, total: number) => void): Promise<ResultadoImportacion> {
  const r: ResultadoImportacion = { libros: 0, frases: 0, aMano: 0, yaEstaban: 0, conError: [], metaGuardada: true }
  let existentes: Promise<{ libro: Pick<Libro, 'fuente' | 'titulo' | 'autor'> }[]> | undefined
  // Los libros cargados a mano no tienen id compartido, así que para no duplicarlos al importar dos veces
  // se comparan con lo que ya hay en la biblioteca (se lee una sola vez).
  const yaCargadoAMano = async (l: LibroViejo) => {
    existentes ??= listarEjemplares().catch(() => [])
    return (await existentes).some((e) => e.libro.fuente === 'manual' && esElMismo(l, e.libro))
  }

  const total = exp.libros.length
  for (const [i, l] of exp.libros.entries()) {
    alProgresar(i + 1, total)
    try {
      const candidato = await buscarCandidato(l)
      let libro: Libro
      let manual = false
      if (candidato) libro = await asegurarLibro(candidato)
      else {
        if (await yaCargadoAMano(l)) { r.yaEstaban++; continue }
        libro = await crearLibroManual({ titulo: l.titulo, autor: l.autor, paginas: l.paginas || null })
        manual = true
      }
      let ejemplar
      try {
        ejemplar = await agregarEjemplar(libro.id, {
          estado: l.estado, formato: l.formato, genero: l.genero, paginas: l.paginas, pagina_actual: l.paginaActual,
          inicio: l.inicio || null, fin: l.fin || null, motivo: l.motivo, puntaje: l.puntaje,
          vis: 'privado', vis_manual: true,
          ...(l.notas.trim() && { notas: l.notas, notas_vis: 'privado' as const }),
          ...(l.creado && { creado: aIso(l.creado) }), ...(l.actualizado && { actualizado: aIso(l.actualizado) }),
        })
      } catch (e) {
        if (e instanceof YaEnBiblioteca) { r.yaEstaban++; continue }
        throw e
      }
      r.libros++
      if (manual) r.aMano++
      try {
        for (const f of l.frases) {
          await agregarFrase({
            ejemplar_id: ejemplar.id, texto: f.texto, pagina: f.pagina || null, nota: f.nota, vis: 'privado',
            ...(f.creada && { creada: aIso(f.creada) }),
          })
          r.frases++
        }
      } catch { r.conError.push(l.titulo) }
    } catch { r.conError.push(l.titulo) }
  }

  if (exp.meta > 0) {
    try { await guardarPerfil({ meta_anual: exp.meta }) } catch { r.metaGuardada = false }
  }
  return r
}

export function resumenTexto(r: ResultadoImportacion): string {
  return `Se importaron ${r.libros} libros y ${r.frases} frases (${r.aMano} cargados a mano)`
    + (r.yaEstaban > 0 ? ` (${r.yaEstaban} ya estaban)` : '')
    + (r.conError.length > 0 ? ` · ${r.conError.length} con error` : '')
}
