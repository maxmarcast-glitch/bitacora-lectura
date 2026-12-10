import { vi } from 'vitest'

interface Consulta { tabla: string; op: string; args: unknown[]; filtros: [string, unknown[]][] }
const log: Consulta[] = []
let responder: (c: Consulta) => { data?: unknown; error?: unknown } = () => ({ data: null })

vi.mock('../src/lib/cliente', () => ({
  cliente: {
    auth: { getSession: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (tabla: string) => {
      const c: Consulta = { tabla, op: '', args: [], filtros: [] }
      const b: any = new Proxy({}, {
        get(_, prop: string) {
          if (prop === 'then') {
            log.push(c)
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(responder(c)).then(ok, ko)
          }
          return (...args: unknown[]) => {
            if (['insert', 'update', 'upsert', 'delete'].includes(prop)) { c.op = prop; c.args = args }
            else if (prop === 'select' && !c.op) { c.op = 'select'; c.args = args }
            else c.filtros.push([prop, args])
            return b
          }
        },
      })
      return b
    },
  },
}))


import { listarFrases, listarFrasesDeEjemplar, agregarFrase, actualizarFrase, borrarFrase } from '../src/lib/datos'

const libro = { id: 'l1', titulo: 'Dune', autor: 'Herbert' }
const ejemplar = { id: 'e1', libro_id: 'l1', libro, estado: 'porleer', notas: { texto: 'buena', vis: 'amigos' } }
const frase = { id: 'f1', usuario_id: 'u1', ejemplar_id: 'e1', texto: 'Hola', pagina: 3, nota: 'n', enlace: { url: 'https://a.test' }, vis: 'amigos', creada: 'x' }

beforeEach(() => {
  log.length = 0
  responder = () => ({ data: frase })
})

const hechas = (tabla: string, op: string) => log.filter((c) => c.tabla === tabla && c.op === op)

describe('datos de frases', () => {
  it('listarFrases embebe ejemplar con libro y nota, filtra por usuario y mapea el ejemplar', async () => {
    responder = () => ({ data: [{ ...frase, ejemplar }] })
    const r = await listarFrases()
    expect(String(log[0].args[0])).toContain('ejemplar:ejemplares(*, libro:libros(*), notas(texto,vis))')
    expect(log[0].filtros).toContainEqual(['eq', ['usuario_id', 'u1']])
    expect(r[0].ejemplar).toMatchObject({ id: 'e1', notas: 'buena', notas_vis: 'amigos' })
    expect(r[0].ejemplar.libro.titulo).toBe('Dune')
    expect(r[0]).toMatchObject({ id: 'f1', texto: 'Hola' })
  })

  it('listarFrasesDeEjemplar filtra por ejemplar', async () => {
    responder = () => ({ data: [frase] })
    const r = await listarFrasesDeEjemplar('e1')
    expect(log[0].filtros).toContainEqual(['eq', ['ejemplar_id', 'e1']])
    expect(r).toHaveLength(1)
  })

  it('agregarFrase no manda vis ni usuario_id: queda la vis del perfil, que vuelve en la fila', async () => {
    responder = () => ({ data: { ...frase, vis: 'todos' } })
    const r = await agregarFrase({ ejemplar_id: 'e1', texto: 'Hola', pagina: null, nota: '', enlace: null })
    const ins = hechas('frases', 'insert')[0].args[0] as Record<string, unknown>
    expect(ins).toEqual({ ejemplar_id: 'e1', texto: 'Hola', pagina: null, nota: '', enlace: null })
    expect(ins).not.toHaveProperty('vis')
    expect(r.vis).toBe('todos')
  })

  it('agregarFrase manda vis solo si se eligió', async () => {
    await agregarFrase({ ejemplar_id: 'e1', texto: 'Hola', vis: 'privado' })
    expect(hechas('frases', 'insert')[0].args[0]).toMatchObject({ vis: 'privado' })
  })

  it('agregarFrase propaga el error', async () => {
    responder = () => ({ error: new Error('mal') })
    await expect(agregarFrase({ ejemplar_id: 'e1', texto: 'x' })).rejects.toThrow('mal')
  })

  it('actualizarFrase actualiza por id y devuelve la fila', async () => {
    const r = await actualizarFrase('f1', { vis: 'todos', enlace: null })
    expect(hechas('frases', 'update')[0].args[0]).toEqual({ vis: 'todos', enlace: null })
    expect(hechas('frases', 'update')[0].filtros).toContainEqual(['eq', ['id', 'f1']])
    expect(r.id).toBe('f1')
  })

  it('borrarFrase borra y devuelve una función que re-inserta la misma fila con su vis', async () => {
    responder = (c) => (c.op === 'select' ? { data: frase } : { data: null })
    const restaurar = await borrarFrase('f1')
    expect(hechas('frases', 'delete')[0].filtros).toContainEqual(['eq', ['id', 'f1']])
    expect(hechas('frases', 'insert')).toHaveLength(0)
    await restaurar()
    expect(hechas('frases', 'insert')[0].args[0]).toEqual({
      id: 'f1', ejemplar_id: 'e1', texto: 'Hola', pagina: 3, nota: 'n', enlace: { url: 'https://a.test' }, vis: 'amigos', creada: 'x',
    })
  })

  it('si falla el borrado no hay restauración', async () => {
    responder = (c) => (c.op === 'delete' ? { error: new Error('no') } : { data: frase })
    await expect(borrarFrase('f1')).rejects.toThrow('no')
  })

  it('si falla la restauración, rechaza', async () => {
    responder = (c) => (c.op === 'select' ? { data: frase } : c.op === 'insert' ? { error: new Error('ins') } : { data: null })
    const restaurar = await borrarFrase('f1')
    await expect(restaurar()).rejects.toThrow('ins')
  })
})
