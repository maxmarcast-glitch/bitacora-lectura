import { vi } from 'vitest'

interface Consulta { tabla: string; filtros: [string, unknown[]][] }
const log: Consulta[] = []
const rpcs: [string, unknown][] = []
let filas: unknown = []
let respuesta: { data?: unknown; error?: unknown } = { data: null }

vi.mock('../src/lib/cliente', () => ({
  cliente: {
    auth: { getSession: async () => ({ data: { user: { id: 'u1' } } }) },
    rpc: async (fn: string, args?: unknown) => { rpcs.push([fn, args]); return respuesta },
    from: (tabla: string) => {
      const c: Consulta = { tabla, filtros: [] }
      const b: any = new Proxy({}, {
        get(_, prop: string) {
          if (prop === 'then') {
            log.push(c)
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: filas }).then(ok, ko)
          }
          return (...args: unknown[]) => { c.filtros.push([prop, args]); return b }
        },
      })
      return b
    },
  },
}))

import * as L from '../src/lib/lectores'
import { listarEjemplares, listarFrases } from '../src/lib/datos'

const lector = { id: 'u2', nombre: 'Bea', foto_url: null, bio: '', relacion: 'amigo', leyendo: ['Dune'] }

beforeEach(() => {
  log.length = 0
  rpcs.length = 0
  filas = []
  respuesta = { data: null }
})

describe('lectores', () => {
  it('con menos de 2 letras no consulta', async () => {
    expect(await L.buscarLectores(' b ')).toEqual([])
    expect(rpcs).toEqual([])
  })

  it('buscar, ver y listar devuelven lectores', async () => {
    respuesta = { data: [lector] }
    expect(await L.buscarLectores(' bea ')).toEqual([lector])
    expect(await L.verLector('u2')).toEqual(lector)
    expect(await L.misLectores()).toEqual([lector])
    expect(rpcs).toEqual([['buscar_lectores', { texto: 'bea' }], ['ver_lector', { otro: 'u2' }], ['mis_lectores', undefined]])
  })

  it('verLector devuelve null si la persona no existe o no se puede ver', async () => {
    respuesta = { data: [] }
    expect(await L.verLector('x')).toBeNull()
  })

  it('cada cambio de amistad llama a su función, devuelve la relación y avisa', async () => {
    const avisos = vi.fn()
    window.addEventListener(L.CAMBIO_AMIGOS, avisos)
    respuesta = { data: 'amigo' }
    expect(await L.pedirAmistad('u2')).toBe('amigo')
    await L.responderAmistad('u2', false)
    await L.quitarAmistad('u2')
    await L.cancelarPedido('u2')
    respuesta = { data: null }
    await L.bloquear('u2')
    await L.desbloquear('u2')
    window.removeEventListener(L.CAMBIO_AMIGOS, avisos)
    expect(rpcs).toEqual([
      ['pedir_amistad', { otro: 'u2' }], ['responder_amistad', { otro: 'u2', aceptar: false }], ['quitar_amistad', { otro: 'u2' }], ['cancelar_pedido', { otro: 'u2' }],
      ['bloquear', { otro: 'u2' }], ['desbloquear', { otro: 'u2' }],
    ])
    expect(avisos).toHaveBeenCalledTimes(6)
  })

  it('si la base falla, el error sale y no avisa', async () => {
    const avisos = vi.fn()
    window.addEventListener(L.CAMBIO_AMIGOS, avisos)
    respuesta = { error: { message: 'limite' } }
    await expect(L.pedirAmistad('u2')).rejects.toMatchObject({ message: 'limite' })
    await expect(L.misLectores()).rejects.toMatchObject({ message: 'limite' })
    window.removeEventListener(L.CAMBIO_AMIGOS, avisos)
    expect(avisos).not.toHaveBeenCalled()
  })

  it('bloqueados y reportes', async () => {
    respuesta = { data: [{ id: 'u2', nombre: 'Bea', foto_url: null }] }
    expect(await L.misBloqueados()).toHaveLength(1)
    respuesta = { data: [] }
    expect(await L.reportesAdmin()).toEqual([])
    await L.reportar('u2', 'spam', 'texto')
    expect(rpcs).toEqual([['mis_bloqueados', undefined], ['mis_reportes_admin', undefined], ['reportar', { otro: 'u2', motivo: 'spam', texto: 'texto' }]])
  })

  it('los libros y frases de otra persona se piden por su id y llegan aplanados', async () => {
    filas = [{ id: 'e1', libro: { titulo: 'Dune' }, notas: { texto: 'buena', vis: 'amigos' } }]
    expect((await L.ejemplaresDe('u2'))[0]).toMatchObject({ id: 'e1', notas: 'buena' })
    filas = [{ id: 'f1', ejemplar: { id: 'e1', libro: { titulo: 'Dune' }, notas: null } }]
    expect((await L.frasesDe('u2'))[0].ejemplar.notas).toBe('')
    expect(log.map((c) => c.tabla)).toEqual(['ejemplares', 'frases'])
    for (const c of log) expect(c.filtros).toContainEqual(['eq', ['usuario_id', 'u2']])
  })

  it('mi biblioteca y mis frases filtran por mi id: no se mezclan con las de mis amigos', async () => {
    await listarEjemplares()
    await listarFrases()
    for (const c of log) expect(c.filtros).toContainEqual(['eq', ['usuario_id', 'u1']])
  })
})
