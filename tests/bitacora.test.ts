import { pct, colorLomo, inicialesLomo, filtrar, ordenar } from '../src/lib/bitacora'
import type { Ejemplar } from '../src/lib/tipos'

function ej(id: string, titulo: string, extra: Partial<Ejemplar> = {}, autor = 'X'): Ejemplar {
  return {
    id, usuario_id: 'u', libro_id: 'l' + id,
    libro: { id: 'l' + id, fuente: 'manual', fuente_id: null, isbn: null, titulo, autor, paginas: null, tapa_url: null, sinopsis: null, creado_por: 'u' },
    estado: 'porleer', formato: '', genero: '', paginas: 0, pagina_actual: 0, inicio: null, fin: null, motivo: '', puntaje: 0,
    notas: '', notas_vis: 'privado', vis: 'privado', vis_manual: false, enlaces: [],
    creado: '2026-01-01T00:00:00Z', actualizado: '2026-01-01T00:00:00Z', ...extra,
  }
}

describe('pct', () => {
  it('es 0 sin páginas', () => expect(pct({ paginas: 0 })).toBe(0))
  it('calcula el porcentaje', () => expect(pct({ paginas: 200, pagina_actual: 50 })).toBe(25))
  it('nunca pasa de 100', () => expect(pct({ paginas: 100, pagina_actual: 300 })).toBe(100))
})

describe('lomo', () => {
  it('iniciales de las dos primeras palabras largas', () => expect(inicialesLomo('El nombre del viento')).toBe('NV'))
  it('una palabra corta usa su primera letra', () => expect(inicialesLomo('Yo')).toBe('Y'))
  it('el color es un tono 0-359 estable', () => {
    const h = colorLomo('Dune', 'Herbert')
    expect(h).toBeGreaterThanOrEqual(0)
    expect(h).toBeLessThan(360)
    expect(colorLomo('Dune', 'Herbert')).toBe(h)
  })
})

describe('filtrar y ordenar', () => {
  const lista = [
    ej('1', 'Dune', { estado: 'leyendo', genero: 'Ciencia ficción' }, 'Frank Herbert'),
    ej('2', 'Ficciones', { estado: 'leido', puntaje: 5 }, 'Borges'),
    ej('3', 'Álgebra', { estado: 'leido', puntaje: 2 }, 'Zeta'),
  ]
  it('filtra por estado', () => expect(filtrar(lista, 'leido', '').map((e) => e.id)).toEqual(['2', '3']))
  it('todos no filtra', () => expect(filtrar(lista, 'todos', '')).toHaveLength(3))
  it('busca por título, autor o género sin importar mayúsculas', () => {
    expect(filtrar(lista, 'todos', 'dune').map((e) => e.id)).toEqual(['1'])
    expect(filtrar(lista, 'todos', 'BORGES').map((e) => e.id)).toEqual(['2'])
    expect(filtrar(lista, 'todos', 'ciencia').map((e) => e.id)).toEqual(['1'])
  })
  it('ordena por título con localeCompare es', () => {
    expect(ordenar(lista, 'titulo').map((e) => e.libro.titulo)).toEqual(['Álgebra', 'Dune', 'Ficciones'])
  })
  it('ordena por autor y por puntaje', () => {
    expect(ordenar(lista, 'autor').map((e) => e.id)).toEqual(['2', '1', '3'])
    expect(ordenar(lista, 'puntaje').map((e) => e.id)).toEqual(['2', '3', '1'])
  })
  it('recientes primero y sin mutar la lista', () => {
    const l = [ej('a', 'A', { actualizado: '2026-01-01T00:00:00Z' }), ej('b', 'B', { actualizado: '2026-03-01T00:00:00Z' })]
    expect(ordenar(l, 'recientes').map((e) => e.id)).toEqual(['b', 'a'])
    expect(l.map((e) => e.id)).toEqual(['a', 'b'])
  })
})
