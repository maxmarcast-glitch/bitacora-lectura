import { calcularResumen } from '../src/lib/bitacora'
import type { Ejemplar } from '../src/lib/tipos'

function ej(id: string, extra: Partial<Ejemplar> = {}): Ejemplar {
  return {
    id, usuario_id: 'u', libro_id: 'l' + id,
    libro: { id: 'l' + id, fuente: 'manual', fuente_id: null, isbn: null, titulo: 'T' + id, autor: 'A', paginas: null, tapa_url: null, sinopsis: null, creado_por: 'u' },
    estado: 'leido', formato: '', genero: '', paginas: 0, pagina_actual: 0, inicio: null, fin: null, motivo: '', puntaje: 0,
    notas: '', notas_vis: 'privado', vis: 'privado', vis_manual: false, enlaces: [],
    creado: '2026-01-01T00:00:00Z', actualizado: '2026-01-01T00:00:00Z', ...extra,
  }
}

describe('calcularResumen', () => {
  it('sin libros: todo en cero', () => {
    expect(calcularResumen([], [], 2026)).toEqual({
      leidosAnio: 0, paginas: 0, leyendo: 0, frases: 0, promedio: '', porMes: Array(12).fill(0), generos: [],
    })
  })

  it('cuenta leídos del año según fin y los agrupa por mes', () => {
    const r = calcularResumen([
      ej('1', { fin: '2026-01-31' }), ej('2', { fin: '2026-03-01' }), ej('3', { fin: '2026-03-15' }),
      ej('4', { fin: '2026-12-31' }), ej('5', { fin: '2025-03-10' }), ej('6', { fin: null }),
      ej('7', { estado: 'leyendo', fin: '2026-05-01' }),
    ], [], 2026)
    expect(r.leidosAnio).toBe(4)
    expect(r.porMes).toEqual([1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1])
  })

  it('páginas: paginas si está leído, pagina_actual si no; null/0 suman 0', () => {
    const r = calcularResumen([
      ej('1', { paginas: 300, pagina_actual: 10 }),
      ej('2', { estado: 'leyendo', paginas: 500, pagina_actual: 120 }),
      ej('3', { estado: 'porleer', paginas: 200, pagina_actual: 0 }),
      ej('4', { paginas: null as unknown as number }),
      ej('5', { estado: 'abandonado', paginas: 100, pagina_actual: null as unknown as number }),
      ej('6', { paginas: 0 }),
    ], [], 2026)
    expect(r.paginas).toBe(420)
  })

  it('pagina_actual mayor que paginas se suma tal cual, como la app original', () => {
    expect(calcularResumen([ej('1', { estado: 'leyendo', paginas: 100, pagina_actual: 150 })], [], 2026).paginas).toBe(150)
  })

  it('leyendo y frases', () => {
    const r = calcularResumen([ej('1', { estado: 'leyendo' }), ej('2', { estado: 'leyendo' }), ej('3')], [1, 2, 3], 2026)
    expect(r.leyendo).toBe(2)
    expect(r.frases).toBe(3)
  })

  it('promedio con coma, sólo puntaje > 0 y sólo leídos', () => {
    const r = calcularResumen([
      ej('1', { puntaje: 5 }), ej('2', { puntaje: 4 }), ej('3', { puntaje: 0 }),
      ej('4', { estado: 'leyendo', puntaje: 1 }),
    ], [], 2026)
    expect(r.promedio).toBe('4,5')
  })

  it('promedio sin puntajes es cadena vacía; redondea a un decimal', () => {
    expect(calcularResumen([ej('1')], [], 2026).promedio).toBe('')
    expect(calcularResumen([ej('1', { puntaje: 5 }), ej('2', { puntaje: 4 }), ej('3', { puntaje: 4 })], [], 2026).promedio).toBe('4,3')
  })

  it('un libro leído en otro año igual cuenta para promedio, géneros y páginas', () => {
    const r = calcularResumen([ej('1', { fin: '2024-05-05', puntaje: 3, genero: 'Novela', paginas: 50 })], [], 2026)
    expect(r.leidosAnio).toBe(0)
    expect(r.promedio).toBe('3,0')
    expect(r.generos).toEqual([['Novela', 1]])
    expect(r.paginas).toBe(50)
  })

  it('géneros: top 5 por cantidad, empates por orden alfabético, sólo leídos y sin vacíos', () => {
    const gs = ['Zeta', 'Zeta', 'Zeta', 'Beta', 'Beta', 'Alfa', 'Gamma', 'Delta', 'Épsilon']
    const lista = gs.map((g, i) => ej(String(i), { genero: g }))
    lista.push(ej('x', { genero: '' }), ej('y', { estado: 'leyendo', genero: 'Beta' }))
    const r = calcularResumen(lista, [], 2026)
    expect(r.generos).toEqual([['Zeta', 3], ['Beta', 2], ['Alfa', 1], ['Delta', 1], ['Épsilon', 1]])
  })

  it('un fin con mes inválido no rompe el conteo por mes', () => {
    const r = calcularResumen([ej('1', { fin: '2026-13-01' }), ej('2', { fin: '2026-xx' })], [], 2026)
    expect(r.porMes).toEqual(Array(12).fill(0))
  })
})
