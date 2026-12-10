import { recortar, TOPES } from './recortar'
import type { CandidatoLibro } from './tipos'

export type Proveedor = 'google' | 'openlibrary'
export interface ResultadoBusqueda { candidatos: CandidatoLibro[]; fallaron: Proveedor[] }

const MAXIMO = 12

interface VolumenGoogle {
  id: string
  volumeInfo?: {
    title?: string; authors?: string[]; description?: string; pageCount?: number
    industryIdentifiers?: { type: string; identifier: string }[]
    imageLinks?: { thumbnail?: string; smallThumbnail?: string }
  }
}
interface DocOpenLibrary { key: string; title?: string; author_name?: string[]; number_of_pages_median?: number; isbn?: string[]; cover_i?: number }

// Las descripciones de Google vienen en HTML: saltos de línea para <br> y </p>, sin etiquetas, con
// las entidades decodificadas. Se parsea en un documento inerte (DOMParser) y solo se toma el texto.
export function textoPlano(html: string): string {
  const conSaltos = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n')
  const doc = new DOMParser().parseFromString(conSaltos, 'text/html')
  doc.querySelectorAll('script,style').forEach((n) => n.remove())
  const texto = doc.body.textContent ?? ''
  return texto.replace(/\n{3,}/g, '\n\n').trim()
}

// Las tapas son solo URLs: nunca se descargan. Google las da en http y con el efecto de página doblada.
function tapaGoogle(i?: { thumbnail?: string; smallThumbnail?: string }): string | null {
  const url = i?.thumbnail ?? i?.smallThumbnail
  if (!url) return null
  return url.replace(/^http:\/\//, 'https://').replace(/&edge=curl/g, '')
}

function normalizarGoogle(v: VolumenGoogle): { candidato: CandidatoLibro; isbns: string[] } | null {
  const info = v.volumeInfo
  if (!v.id || !info?.title) return null
  const ids = info.industryIdentifiers ?? []
  const isbn13 = ids.find((x) => x.type === 'ISBN_13')?.identifier
  const isbn10 = ids.find((x) => x.type === 'ISBN_10')?.identifier
  return {
    candidato: {
      fuente: 'google', fuente_id: v.id, isbn: isbn13 ?? isbn10 ?? null, titulo: recortar(info.title, TOPES.titulo),
      autor: recortar((info.authors ?? []).join(', '), TOPES.autor), paginas: info.pageCount || null, tapa_url: tapaGoogle(info.imageLinks),
      sinopsis: (info.description && recortar(textoPlano(info.description), TOPES.sinopsis)) || null,
    },
    isbns: ids.filter((x) => x.type.startsWith('ISBN')).map((x) => x.identifier),
  }
}

function normalizarOpenLibrary(d: DocOpenLibrary): { candidato: CandidatoLibro; isbns: string[] } | null {
  if (!d.key || !d.title) return null
  const isbns = d.isbn ?? []
  return {
    candidato: {
      fuente: 'openlibrary', fuente_id: d.key.replace(/^\/works\//, ''), isbn: isbns.find((x) => x.length === 13) ?? isbns[0] ?? null,
      titulo: recortar(d.title, TOPES.titulo), autor: recortar((d.author_name ?? []).join(', '), TOPES.autor), paginas: d.number_of_pages_median || null,
      tapa_url: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null, sinopsis: null,
    },
    isbns,
  }
}

async function pedirJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

const abortada = (e: unknown, signal?: AbortSignal) => !!signal?.aborted || (e as { name?: string })?.name === 'AbortError'

// Busca en Google Books y Open Library a la vez. Si uno falla (cuota, red) se sigue con el otro
// y se avisa en `fallaron`; solo la cancelación (AbortError) se propaga.
export async function buscarLibros(q: string, signal?: AbortSignal): Promise<ResultadoBusqueda> {
  const consulta = q.trim()
  if (!consulta) return { candidatos: [], fallaron: [] }
  const qs = encodeURIComponent(consulta)
  const clave = import.meta.env.VITE_GOOGLE_BOOKS_KEY as string | undefined
  const urlGoogle = `https://www.googleapis.com/books/v1/volumes?q=${qs}&maxResults=10&printType=books${clave ? `&key=${encodeURIComponent(clave)}` : ''}`
  const urlOL = `https://openlibrary.org/search.json?q=${qs}&limit=10&fields=key,title,author_name,number_of_pages_median,isbn,cover_i`

  const [g, o] = await Promise.allSettled([pedirJson(urlGoogle, signal), pedirJson(urlOL, signal)])
  for (const r of [g, o]) if (r.status === 'rejected' && abortada(r.reason, signal)) throw r.reason

  const fallaron: Proveedor[] = []
  let deGoogle: { candidato: CandidatoLibro; isbns: string[] }[] = []
  let deOL: { candidato: CandidatoLibro; isbns: string[] }[] = []
  if (g.status === 'fulfilled') {
    const items = (g.value as { items?: VolumenGoogle[] })?.items ?? []
    deGoogle = items.map(normalizarGoogle).filter((x) => x !== null)
  } else fallaron.push('google')
  if (o.status === 'fulfilled') {
    const docs = (o.value as { docs?: DocOpenLibrary[] })?.docs ?? []
    deOL = docs.map(normalizarOpenLibrary).filter((x) => x !== null)
  } else fallaron.push('openlibrary')

  const vistos = new Set(deGoogle.flatMap((x) => x.isbns))
  const sinRepetir = deOL.filter((x) => !x.isbns.some((i) => vistos.has(i)))
  const candidatos = [...deGoogle, ...sinRepetir].map((x) => x.candidato).slice(0, MAXIMO)
  return { candidatos, fallaron }
}
