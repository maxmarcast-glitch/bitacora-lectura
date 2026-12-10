import type { Ejemplar, Estado } from './tipos'

export const ESTADOS: Record<Estado, string> = { porleer: 'Por leer', leyendo: 'Leyendo', leido: 'Leído', abandonado: 'Abandonado' }
export type Filtro = Estado | 'todos'
export type Orden = 'recientes' | 'titulo' | 'autor' | 'puntaje'

export function hoy(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function fecha(s: string | null): string {
  if (!s) return ''
  const [y, m, d] = s.split('-')
  return `${d}/${m}/${y}`
}

export function pct(e: { paginas: number; pagina_actual?: number }): number {
  return e.paginas ? Math.min(100, Math.round(((e.pagina_actual ?? 0) / e.paginas) * 100)) : 0
}

export function colorLomo(titulo: string, autor: string): number {
  let h = 0
  for (const c of titulo + autor) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}

const SIN_PESO = new Set(['el', 'la', 'lo', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'y', 'e', 'o', 'u', 'en', 'con', 'por', 'para', 'the', 'of', 'a', 'an', 'and'])

export function inicialesLomo(titulo: string): string {
  const palabras = titulo.trim().split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, '')).filter(Boolean)
  const ini = palabras.filter((w) => !SIN_PESO.has(w.toLowerCase())).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
  return ini || (palabras[0]?.[0] ?? '?').toUpperCase()
}

export function filtrar(lista: Ejemplar[], filtro: Filtro, q: string): Ejemplar[] {
  const buscado = q.trim().toLowerCase()
  return lista.filter((e) =>
    (filtro === 'todos' || e.estado === filtro) &&
    (!buscado || `${e.libro.titulo} ${e.libro.autor} ${e.genero}`.toLowerCase().includes(buscado)))
}

const reciente = (e: Ejemplar) => Date.parse(e.actualizado) || 0

export function ordenar(lista: Ejemplar[], orden: Orden): Ejemplar[] {
  const porTitulo = (a: Ejemplar, b: Ejemplar) => a.libro.titulo.localeCompare(b.libro.titulo, 'es')
  const cmp: Record<Orden, (a: Ejemplar, b: Ejemplar) => number> = {
    recientes: (a, b) => reciente(b) - reciente(a),
    titulo: porTitulo,
    autor: (a, b) => a.libro.autor.localeCompare(b.libro.autor, 'es') || porTitulo(a, b),
    puntaje: (a, b) => b.puntaje - a.puntaje || reciente(b) - reciente(a),
  }
  return [...lista].sort(cmp[orden])
}

// Minúsculas y sin tildes, para buscar "algebra" y encontrar "Álgebra".
export function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}
