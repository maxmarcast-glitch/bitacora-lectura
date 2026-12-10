import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import google from './fixtures/google-rayuela.json'
import google429 from './fixtures/google-429.json'
import openlibrary from './fixtures/openlibrary-rayuela.json'
import { buscarLibros } from '../src/lib/busqueda'

const json = (cuerpo: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(cuerpo), { status, headers: { 'content-type': 'application/json' } }))

function simular(g: () => Promise<Response>, o: () => Promise<Response>) {
  const f = vi.fn((url: string | URL | Request) => {
    const u = String(url)
    if (u.startsWith('https://www.googleapis.com/books/v1/volumes')) return g()
    if (u.startsWith('https://openlibrary.org/search.json')) return o()
    throw new Error('URL inesperada ' + u)
  })
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => { vi.unstubAllEnvs() })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('buscarLibros', () => {
  it('pide a Google y a Open Library con los parámetros acordados', async () => {
    const f = simular(() => json(google), () => json(openlibrary))
    await buscarLibros('Rayuela Cortázar')
    const urls = f.mock.calls.map((c) => new URL(String(c[0])))
    const g = urls.find((u) => u.hostname === 'www.googleapis.com')!
    expect(g.searchParams.get('q')).toBe('Rayuela Cortázar')
    expect(g.searchParams.get('maxResults')).toBe('10')
    expect(g.searchParams.get('printType')).toBe('books')
    expect(g.searchParams.has('key')).toBe(false)
    const o = urls.find((u) => u.hostname === 'openlibrary.org')!
    expect(o.searchParams.get('q')).toBe('Rayuela Cortázar')
    expect(o.searchParams.get('limit')).toBe('10')
    expect(o.searchParams.get('fields')).toBe('key,title,author_name,number_of_pages_median,isbn,cover_i')
  })

  it('agrega la key de Google si existe VITE_GOOGLE_BOOKS_KEY', async () => {
    vi.stubEnv('VITE_GOOGLE_BOOKS_KEY', 'abc123')
    const f = simular(() => json(google), () => json(openlibrary))
    await buscarLibros('Rayuela')
    const g = f.mock.calls.map((c) => new URL(String(c[0]))).find((u) => u.hostname === 'www.googleapis.com')!
    expect(g.searchParams.get('key')).toBe('abc123')
  })

  it('normaliza Google: tapa https sin edge=curl, ISBN_13 o si no ISBN_10, sinopsis y páginas', async () => {
    simular(() => json(google), () => json({ docs: [] }))
    const { candidatos, fallaron } = await buscarLibros('Rayuela')
    expect(fallaron).toEqual([])
    expect(candidatos).toHaveLength(3)
    expect(candidatos[0]).toEqual({
      fuente: 'google', fuente_id: 'bnmFAAAAMAAJ', isbn: '9788432221552', titulo: 'Rayuela', autor: 'Julio Cortázar', paginas: 635,
      tapa_url: 'https://books.google.com/books/content?id=bnmFAAAAMAAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api',
      sinopsis: 'Rayuela es una novela que se puede leer de varias maneras:\nen orden, o saltando entre capítulos.\nCortázar & compañía "tablero"',
    })
    expect(candidatos[1].isbn).toBe('8420519120')
    expect(candidatos[1].autor).toBe('Julio Cortázar, Julio Ortega')
    expect(candidatos[1].tapa_url).not.toMatch(/edge=curl|^http:/)
    expect(candidatos[2]).toMatchObject({ isbn: null, autor: '', paginas: null, tapa_url: null, sinopsis: null })
  })

  it('normaliza Open Library: tapa por cover_i, ISBN, páginas y sin sinopsis', async () => {
    simular(() => json({ items: [] }), () => json(openlibrary))
    const { candidatos } = await buscarLibros('Rayuela')
    expect(candidatos[0]).toEqual({
      fuente: 'openlibrary', fuente_id: 'OL14860424W', isbn: '9788432221552', titulo: 'Rayuela', autor: 'Julio Cortázar', paginas: 633,
      tapa_url: 'https://covers.openlibrary.org/b/id/1047466-M.jpg', sinopsis: null,
    })
    expect(candidatos[1].tapa_url).toBeNull()
  })

  it('recorta título, autor y sinopsis a los topes de la base', async () => {
    const largo = 'x'.repeat(600)
    simular(
      () => json({ items: [{ id: 'g1', volumeInfo: { title: largo, authors: [largo], description: 'y'.repeat(12000) } }] }),
      () => json({ docs: [{ key: '/works/OL1W', title: largo, author_name: [largo, largo] }] }),
    )
    const { candidatos } = await buscarLibros('largo')
    for (const c of candidatos) {
      expect(c.titulo).toHaveLength(500)
      expect(c.autor).toHaveLength(500)
    }
    expect(candidatos[0].sinopsis).toHaveLength(10000)
  })

  it('junta Google primero y descarta de Open Library los de ISBN que ya vino de Google', async () => {
    simular(() => json(google), () => json(openlibrary))
    const { candidatos, fallaron } = await buscarLibros('Rayuela')
    expect(fallaron).toEqual([])
    expect(candidatos.slice(0, 3).map((c) => c.fuente)).toEqual(['google', 'google', 'google'])
    // El primero de OL comparte ISBN_13 con el primero de Google y se descarta; los demás quedan.
    const ol = candidatos.filter((c) => c.fuente === 'openlibrary')
    expect(ol.map((c) => c.fuente_id)).not.toContain('OL14860424W')
    expect(ol.length).toBeGreaterThan(0)
  })

  it('se queda con 12 como máximo', async () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: 'g' + i, volumeInfo: { title: 'T' + i } }))
    const docs = Array.from({ length: 10 }, (_, i) => ({ key: '/works/OL' + i + 'W', title: 'O' + i, isbn: ['97800000000' + String(i).padStart(2, '0')] }))
    simular(() => json({ items }), () => json({ docs }))
    const { candidatos } = await buscarLibros('x')
    expect(candidatos).toHaveLength(12)
    expect(candidatos[9].fuente).toBe('google')
    expect(candidatos[10].fuente).toBe('openlibrary')
  })

  it('si Google responde 429 y Open Library anda, devuelve los de OL con fallaron:["google"]', async () => {
    simular(() => json(google429, 429), () => json(openlibrary))
    const { candidatos, fallaron } = await buscarLibros('Rayuela')
    expect(fallaron).toEqual(['google'])
    expect(candidatos.length).toBe(5)
    expect(candidatos.every((c) => c.fuente === 'openlibrary')).toBe(true)
  })

  it('si falla Open Library (red caída) devuelve los de Google con fallaron:["openlibrary"]', async () => {
    simular(() => json(google), () => Promise.reject(new TypeError('Failed to fetch')))
    const { candidatos, fallaron } = await buscarLibros('Rayuela')
    expect(fallaron).toEqual(['openlibrary'])
    expect(candidatos.every((c) => c.fuente === 'google')).toBe(true)
  })

  it('si fallan los dos devuelve candidatos vacíos y los dos en fallaron', async () => {
    simular(() => json(google429, 429), () => json({}, 503))
    const r = await buscarLibros('Rayuela')
    expect(r.candidatos).toEqual([])
    expect(r.fallaron.sort()).toEqual(['google', 'openlibrary'])
  })

  it('una respuesta sin resultados no es una falla', async () => {
    simular(() => json({ kind: 'books#volumes', totalItems: 0 }), () => json({ numFound: 0, docs: [] }))
    expect(await buscarLibros('zzzzqqq')).toEqual({ candidatos: [], fallaron: [] })
  })

  it('una consulta vacía no pide nada', async () => {
    const f = simular(() => json(google), () => json(openlibrary))
    expect(await buscarLibros('   ')).toEqual({ candidatos: [], fallaron: [] })
    expect(f).not.toHaveBeenCalled()
  })

  it('pasa la señal a fetch y propaga la cancelación', async () => {
    const ctl = new AbortController()
    const f = vi.fn((_u: unknown, init?: RequestInit) => new Promise<Response>((_res, rej) => {
      init?.signal?.addEventListener('abort', () => rej(new DOMException('abortada', 'AbortError')))
    }))
    vi.stubGlobal('fetch', f)
    const p = buscarLibros('Rayuela', ctl.signal)
    ctl.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    expect(f.mock.calls[0][1]?.signal).toBe(ctl.signal)
  })
})
