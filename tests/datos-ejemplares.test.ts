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

import { borrarLibroManual, listarEjemplares, agregarEjemplar, actualizarEjemplar, borrarEjemplar, crearLibroManual, actualizarLibroManual, asegurarLibro, YaEnBiblioteca } from '../src/lib/datos'

const libro = { id: 'l1', titulo: 'Dune' }
const fila = { id: 'e1', libro_id: 'l1', libro, estado: 'porleer', notas: null }

beforeEach(() => {
  log.length = 0
  responder = () => ({ data: fila })
})

const hechas = (tabla: string, op: string) => log.filter((c) => c.tabla === tabla && c.op === op)

describe('datos de ejemplares', () => {
  it('listarEjemplares embebe libro y nota y mapea notas', async () => {
    responder = () => ({ data: [{ ...fila, notas: { texto: 'buenísimo', vis: 'amigos' } }, { ...fila, id: 'e2', notas: null }] })
    const r = await listarEjemplares()
    expect(String(log[0].args[0])).toContain('libro:libros(*)')
    expect(String(log[0].args[0])).toContain('notas(texto,vis)')
    expect(r[0]).toMatchObject({ notas: 'buenísimo', notas_vis: 'amigos' })
    expect(r[1]).toMatchObject({ notas: '', notas_vis: 'privado', sin_nota: true })
    expect(r[0]).not.toHaveProperty('sin_nota')
  })

  it('borrarLibroManual borra solo si es manual', async () => {
    responder = () => ({ error: null })
    await borrarLibroManual('l9')
    const [c] = hechas('libros', 'delete')
    expect(c.filtros).toEqual([['eq', ['id', 'l9']], ['eq', ['fuente', 'manual']]])
  })

  it('crearLibroManual inserta con fuente manual y sin creado_por', async () => {
    responder = () => ({ data: libro })
    await crearLibroManual({ titulo: 'Dune', autor: 'Herbert' })
    const ins = hechas('libros', 'insert')[0].args[0] as Record<string, unknown>
    expect(ins).toMatchObject({ fuente: 'manual', titulo: 'Dune', autor: 'Herbert' })
    expect(ins).not.toHaveProperty('creado_por')
  })

  it('agregarEjemplar con vis explícita manda vis_manual true', async () => {
    await agregarEjemplar('l1', { estado: 'leyendo', vis: 'todos' })
    expect(hechas('ejemplares', 'insert')[0].args[0]).toMatchObject({ libro_id: 'l1', estado: 'leyendo', vis: 'todos', vis_manual: true })
  })

  it('agregarEjemplar sin vis no manda vis ni vis_manual', async () => {
    await agregarEjemplar('l1', { estado: 'porleer' })
    const ins = hechas('ejemplares', 'insert')[0].args[0] as Record<string, unknown>
    expect(ins).not.toHaveProperty('vis')
    expect(ins).not.toHaveProperty('vis_manual')
  })

  it('agregarEjemplar lanza YaEnBiblioteca con el id del existente en 23505', async () => {
    responder = (c) => (c.op === 'insert' ? { error: { code: '23505' } } : { data: { id: 'viejo' } })
    await expect(agregarEjemplar('l1', {})).rejects.toMatchObject({ ejemplarId: 'viejo' })
    await expect(agregarEjemplar('l1', {})).rejects.toBeInstanceOf(YaEnBiblioteca)
  })

  it('actualizarEjemplar manda notas a su tabla y el resto a ejemplares', async () => {
    await actualizarEjemplar('e1', { puntaje: 4, notas: 'hola', notas_vis: 'todos' })
    expect(hechas('ejemplares', 'update')[0].args[0]).toEqual({ puntaje: 4 })
    const up = hechas('notas', 'upsert')[0]
    expect(up.args[0]).toEqual({ ejemplar_id: 'e1', texto: 'hola', vis: 'todos' })
    expect(up.args[1]).toEqual({ onConflict: 'ejemplar_id' })
  })

  it('actualizarEjemplar solo con notas no toca ejemplares', async () => {
    await actualizarEjemplar('e1', { notas: 'x' })
    expect(hechas('ejemplares', 'update')).toHaveLength(0)
    expect(hechas('notas', 'upsert')).toHaveLength(1)
  })

  it('actualizarEjemplar propaga el error', async () => {
    responder = (c) => (c.op === 'update' ? { error: new Error('mal') } : { data: fila })
    await expect(actualizarEjemplar('e1', { puntaje: 1 })).rejects.toThrow('mal')
  })

  it('borrarEjemplar borra y devuelve una función que re-inserta ejemplar, frases y nota', async () => {
    const e = { id: 'e1', usuario_id: 'u1', libro_id: 'l1', estado: 'leido', vis: 'todos', vis_manual: true, puntaje: 3, creado: 'c', actualizado: 'a' }
    const frases = [{ id: 'f1', ejemplar_id: 'e1', texto: 'una', pagina: 3, nota: '', enlace: null, vis: 'amigos', creada: 'x' }]
    const nota = { ejemplar_id: 'e1', texto: 'mi nota', vis: 'privado' }
    responder = (c) => {
      if (c.op !== 'select') return { data: null }
      return { data: c.tabla === 'ejemplares' ? e : c.tabla === 'frases' ? frases : nota }
    }
    const restaurar = await borrarEjemplar('e1')
    expect(hechas('ejemplares', 'delete')).toHaveLength(1)
    expect(hechas('ejemplares', 'insert')).toHaveLength(0)
    await restaurar()
    expect(hechas('ejemplares', 'insert')[0].args[0]).toMatchObject({ id: 'e1', libro_id: 'l1', estado: 'leido', vis: 'todos', vis_manual: true, puntaje: 3 })
    expect(hechas('ejemplares', 'insert')[0].args[0]).not.toHaveProperty('usuario_id')
    expect(hechas('frases', 'insert')[0].args[0]).toEqual([expect.objectContaining({ id: 'f1', ejemplar_id: 'e1', texto: 'una', vis: 'amigos' })])
    expect(hechas('notas', 'upsert')[0].args[0]).toEqual({ ejemplar_id: 'e1', texto: 'mi nota', vis: 'privado' })
  })

  it('si el ejemplar no tiene frases ni nota, restaurar solo inserta el ejemplar', async () => {
    responder = (c) => (c.op === 'select' ? { data: c.tabla === 'ejemplares' ? { id: 'e1', libro_id: 'l1', vis: 'privado' } : c.tabla === 'frases' ? [] : null } : { data: null })
    const restaurar = await borrarEjemplar('e1')
    await restaurar()
    expect(hechas('frases', 'insert')).toHaveLength(0)
    expect(hechas('notas', 'upsert')).toHaveLength(0)
  })
  it('restaurar conserva vis_manual false para que siga el estado', async () => {
    responder = (c) => (c.op === 'select' ? { data: c.tabla === 'ejemplares' ? { id: 'e1', libro_id: 'l1', vis: 'amigos', vis_manual: false } : c.tabla === 'frases' ? [] : null } : { data: null })
    const restaurar = await borrarEjemplar('e1')
    await restaurar()
    expect(hechas('ejemplares', 'insert')[0].args[0]).toMatchObject({ vis_manual: false })
  })

  it('si fallan las frases al restaurar, quita el ejemplar re-creado y rechaza', async () => {
    responder = (c) => {
      if (c.op === 'select') return { data: c.tabla === 'ejemplares' ? { id: 'e1', libro_id: 'l1', vis: 'privado', vis_manual: false } : c.tabla === 'frases' ? [{ id: 'f1', texto: 'x' }] : null }
      if (c.tabla === 'frases' && c.op === 'insert') return { error: new Error('frases') }
      return { data: null }
    }
    const restaurar = await borrarEjemplar('e1')
    await expect(restaurar()).rejects.toThrow('frases')
    expect(hechas('ejemplares', 'delete')).toHaveLength(2) // el original y el restaurado a medias
  })

  it('si el libro ya fue agregado de nuevo, restaurar lanza YaEnBiblioteca sin tocar frases', async () => {
    responder = (c) => {
      if (c.op === 'select') return { data: c.tabla === 'ejemplares' ? { id: 'e1', libro_id: 'l1', vis: 'privado' } : c.tabla === 'frases' ? [{ id: 'f1', texto: 'x' }] : null }
      if (c.tabla === 'ejemplares' && c.op === 'insert') return { error: { code: '23505' } }
      return { data: null }
    }
    const restaurar = await borrarEjemplar('e1')
    await expect(restaurar()).rejects.toBeInstanceOf(YaEnBiblioteca)
    expect(hechas('frases', 'insert')).toHaveLength(0)
  })

  it('actualizarLibroManual actualiza el libro', async () => {
    responder = () => ({ data: libro })
    await actualizarLibroManual('l1', { titulo: 'Nuevo', autor: 'A' })
    expect(hechas('libros', 'update')[0].args[0]).toEqual({ titulo: 'Nuevo', autor: 'A', paginas: null })
    expect(hechas('libros', 'update')[0].filtros).toContainEqual(['eq', ['id', 'l1']])
  })
})

describe('asegurarLibro', () => {
  const candidato = {
    fuente: 'google' as const, fuente_id: 'abc', isbn: '9788432221552', titulo: 'Rayuela', autor: 'Julio Cortázar',
    paginas: 635, tapa_url: 'https://x/t.jpg', sinopsis: 'Una novela.',
  }

  it('inserta el libro externo con sus datos y sin creado_por', async () => {
    responder = () => ({ data: { id: 'l9', ...candidato } })
    const r = await asegurarLibro(candidato)
    expect(r.id).toBe('l9')
    const ins = hechas('libros', 'insert')
    expect(ins).toHaveLength(1)
    expect(ins[0].args[0]).toEqual(candidato)
    expect(ins[0].args[0]).not.toHaveProperty('creado_por')
    expect(hechas('libros', 'select')).toHaveLength(0)
  })

  it('si ya existe (23505) lo busca por fuente y fuente_id', async () => {
    responder = (c) => c.op === 'insert'
      ? { error: { code: '23505', message: 'duplicate key' } }
      : { data: { id: 'l-previo', ...candidato } }
    const r = await asegurarLibro(candidato)
    expect(r.id).toBe('l-previo')
    const sel = hechas('libros', 'select')[0]
    expect(sel.filtros).toEqual(expect.arrayContaining([['eq', ['fuente', 'google']], ['eq', ['fuente_id', 'abc']]]))
  })

  it('otros errores se propagan', async () => {
    responder = () => ({ error: { code: '42501', message: 'rls' } })
    await expect(asegurarLibro(candidato)).rejects.toMatchObject({ code: '42501' })
  })
})
