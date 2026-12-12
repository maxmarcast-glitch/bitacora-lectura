import { vi } from 'vitest'
import type { Ejemplar } from '../src/lib/tipos'

const inserts: [string, Record<string, unknown>][] = []
const borrados: string[] = []
let mios: unknown[] = []
let fallaEjemplar = false

vi.mock('../src/lib/cliente', () => ({
  cliente: {
    auth: { getSession: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (tabla: string) => {
      let op = 'select'
      const b: any = new Proxy({}, {
        get(_, prop: string) {
          if (prop === 'then') {
            const r = op === 'insert' && tabla === 'ejemplares' && fallaEjemplar ? { data: null, error: { code: 'x' } }
              : op === 'insert' ? { data: { id: 'nuevo' } } : { data: tabla === 'ejemplares' ? mios : null }
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(r).then(ok, ko)
          }
          return (...args: unknown[]) => {
            if (prop === 'insert') { op = 'insert'; inserts.push([tabla, args[0] as Record<string, unknown>]) }
            if (prop === 'delete') { op = 'delete'; borrados.push(tabla) }
            if (prop === 'single') mios = [...mios]
            return b
          }
        },
      })
      return b
    },
  },
}))

import { sumarLibroDeOtro, YaEnBiblioteca } from '../src/lib/datos'

const ajeno = (fuente: string) => ({ id: 'e9', libro_id: 'l9', paginas: 300, libro: { id: 'l9', fuente, titulo: 'Emma', autor: 'Jane Austen', paginas: 310, tapa_url: 'https://a.test/t.jpg' } }) as unknown as Ejemplar

beforeEach(() => { inserts.length = 0; borrados.length = 0; mios = []; fallaEjemplar = false })

describe('sumar el libro de otra persona', () => {
  it('uno de catálogo se comparte', async () => {
    await sumarLibroDeOtro(ajeno('google'))
    expect(inserts.map(([t]) => t)).toEqual(['ejemplares'])
    expect(inserts[0][1]).toMatchObject({ libro_id: 'l9', estado: 'porleer', paginas: 310 })
  })

  it('uno cargado a mano se copia: mi biblioteca no depende de quien lo creó', async () => {
    await sumarLibroDeOtro(ajeno('manual'))
    expect(inserts[0]).toEqual(['libros', { fuente: 'manual', titulo: 'Emma', autor: 'Jane Austen', paginas: 310, tapa_url: 'https://a.test/t.jpg' }])
    expect(inserts[1][1]).toMatchObject({ libro_id: 'nuevo', estado: 'porleer' })
  })

  it('si ya tengo uno con el mismo título y autor, no lo duplica', async () => {
    mios = [{ id: 'e1', libro: { titulo: ' emma ', autor: 'JANE AUSTEN' } }]
    await expect(sumarLibroDeOtro(ajeno('manual'))).rejects.toBeInstanceOf(YaEnBiblioteca)
    expect(inserts).toEqual([])
  })

  it('si falla a mitad de camino, no deja la copia suelta', async () => {
    fallaEjemplar = true
    await expect(sumarLibroDeOtro(ajeno('manual'))).rejects.toBeTruthy()
    expect(borrados).toEqual(['libros'])
  })
})
