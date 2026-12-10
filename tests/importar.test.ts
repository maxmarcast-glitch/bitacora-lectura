import exportViejo from './fixtures/export-viejo.json?raw'
import { vi } from 'vitest'

const b = vi.hoisted(() => ({ buscarLibros: vi.fn() }))
const d = vi.hoisted(() => ({
  asegurarLibro: vi.fn(), crearLibroManual: vi.fn(), borrarLibroManual: vi.fn(), agregarEjemplar: vi.fn(), agregarFrase: vi.fn(),
  guardarPerfil: vi.fn(), listarEjemplares: vi.fn(), listarFrasesDeEjemplar: vi.fn(),
  // La clase real vive en datos.ts; el mock expone una equivalente para que importar.ts la reconozca.
  YaEnBiblioteca: class YaEnBiblioteca extends Error { ejemplarId = 'x' },
}))
vi.mock('../src/lib/busqueda', () => b)
vi.mock('../src/lib/datos', () => d)

import { ExportInvalido, importar as importarReal, parsearExport, resumenTexto, type ExportViejo, type LibroViejo } from '../src/lib/importar'

const importar = (e: ExportViejo, cb: (n: number, t: number) => void = () => {}) => importarReal(e, cb, { pausaMs: 0 })
const libroViejo = (o: Partial<LibroViejo> = {}): LibroViejo => ({
  titulo: 'Rayuela', autor: 'Julio Cortázar', estado: 'leido', genero: 'Novela', formato: 'papel', paginas: 600, paginaActual: 600,
  inicio: '2026-01-02', fin: '2026-02-10', motivo: '', puntaje: 5, notas: 'Genial', creado: 1767000000000, actualizado: 1770000000000, frases: [], ...o,
})
const exp = (libros: LibroViejo[], meta = 0): ExportViejo => ({ version: 1, exportado: '2026-12-10T00:00:00.000Z', meta, libros })
const cand = (titulo: string, autor: string, id = titulo) => ({ fuente: 'google' as const, fuente_id: id, isbn: null, titulo, autor, paginas: 100, tapa_url: null, sinopsis: null })

beforeEach(() => {
  Object.values(d).forEach((f) => { if (typeof f === 'function' && 'mockReset' in f) (f as ReturnType<typeof vi.fn>).mockReset() })
  b.buscarLibros.mockReset()
  b.buscarLibros.mockResolvedValue({ candidatos: [], fallaron: [] })
  d.asegurarLibro.mockImplementation(async (c: { titulo: string }) => ({ id: 'L-' + c.titulo, fuente: 'google' }))
  d.crearLibroManual.mockImplementation(async (x: { titulo: string }) => ({ id: 'M-' + x.titulo, fuente: 'manual' }))
  d.agregarEjemplar.mockImplementation(async (libroId: string) => ({ id: 'E-' + libroId }))
  d.agregarFrase.mockResolvedValue({})
  d.guardarPerfil.mockResolvedValue({})
  d.listarEjemplares.mockResolvedValue([])
  d.listarFrasesDeEjemplar.mockResolvedValue([])
})

describe('parsearExport', () => {
  it('recorta los campos a los topes de la base', () => {
    const libro = {
      titulo: 't'.repeat(600), autor: 'a'.repeat(600), genero: 'g'.repeat(300), formato: 'f'.repeat(300),
      motivo: 'm'.repeat(3000), notas: 'n'.repeat(25000),
      frases: [{ texto: 'x'.repeat(6000), nota: 'y'.repeat(6000), pagina: 1, creada: 1 }],
    }
    const [l] = parsearExport(JSON.stringify({ version: 1, libros: [libro] })).libros
    expect([l.titulo.length, l.autor.length, l.genero.length, l.formato.length, l.motivo.length, l.notas.length]).toEqual([500, 500, 200, 200, 2000, 20000])
    expect([l.frases[0].texto.length, l.frases[0].nota.length]).toEqual([5000, 5000])
  })

  const MSG = 'Ese texto no es una exportación de la Bitácora'
  it('rechaza lo que no es JSON', () => {
    expect(() => parsearExport('hola')).toThrow(ExportInvalido)
    expect(() => parsearExport('hola')).toThrow(MSG)
    expect(() => parsearExport('')).toThrow(MSG)
  })
  it('rechaza otra versión', () => {
    expect(() => parsearExport(JSON.stringify({ version: 2, libros: [] }))).toThrow(MSG)
    expect(() => parsearExport(JSON.stringify({ libros: [] }))).toThrow(MSG)
  })
  it('rechaza si falta la lista de libros o no es un objeto', () => {
    expect(() => parsearExport(JSON.stringify({ version: 1 }))).toThrow(MSG)
    expect(() => parsearExport(JSON.stringify({ version: 1, libros: {} }))).toThrow(MSG)
    expect(() => parsearExport('[1,2]')).toThrow(MSG)
    expect(() => parsearExport('null')).toThrow(MSG)
  })
  it('rechaza libros sin título', () => {
    expect(() => parsearExport(JSON.stringify({ version: 1, libros: [{ autor: 'x' }] }))).toThrow(MSG)
    expect(() => parsearExport(JSON.stringify({ version: 1, libros: [{ titulo: '  ' }] }))).toThrow(MSG)
    expect(() => parsearExport(JSON.stringify({ version: 1, libros: [null] }))).toThrow(MSG)
  })
  it('rechaza más de 2000 libros', () => {
    const libros = Array.from({ length: 2001 }, () => ({ titulo: 'A' }))
    expect(() => parsearExport(JSON.stringify({ version: 1, libros }))).toThrow('Son demasiados libros para importar de una vez (máximo 2000).')
    expect(parsearExport(JSON.stringify({ version: 1, libros: libros.slice(0, 2000) })).libros).toHaveLength(2000)
  })
  it('completa los campos que faltan', () => {
    const r = parsearExport(JSON.stringify({ version: 1, libros: [{ titulo: 'A' }] }))
    expect(r.libros[0]).toMatchObject({ titulo: 'A', autor: '', estado: 'porleer', paginas: 0, paginaActual: 0, puntaje: 0, frases: [] })
    expect(r.meta).toBe(0)
  })
  it('lee la exportación real de la Bitácora vieja (fixture generado por el botón Exportar)', () => {
    const r = parsearExport(exportViejo)
    expect(r.meta).toBe(12)
    expect(r.libros.map((l) => l.titulo)).toEqual(['Rayuela', 'Ficciones: Antología', 'El túnel', 'Sin autor'])
    expect(r.libros[0].frases).toHaveLength(2)
    expect(r.libros[1]).toMatchObject({ estado: 'abandonado', motivo: 'Muy denso', paginaActual: 50 })
  })
})

describe('importar: elección del libro', () => {
  it('busca con "título autor" y usa el primer candidato con el mismo título y un apellido en común', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela (edición)', 'Otro'), cand('RAYUELA', 'Cortázar, Julio', 'ok'), cand('Rayuela', 'Julio Cortázar', 'segundo')], fallaron: [] })
    const r = await importar(exp([libroViejo()]), () => {})
    expect(b.buscarLibros).toHaveBeenCalledWith('Rayuela Julio Cortázar')
    expect(d.asegurarLibro).toHaveBeenCalledTimes(1)
    expect(d.asegurarLibro.mock.calls[0][0].fuente_id).toBe('ok')
    expect(d.crearLibroManual).not.toHaveBeenCalled()
    expect(r).toMatchObject({ libros: 1, aMano: 0 })
  })
  it('ignora acentos, mayúsculas, espacios y el subtítulo después de ":"', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('  EL   TÚNEL: novela corta ', 'Ernesto Sabato')], fallaron: [] })
    await importar(exp([libroViejo({ titulo: 'El túnel', autor: 'Ernesto Sábato' })]), () => {})
    expect(d.asegurarLibro).toHaveBeenCalledTimes(1)
  })
  it('también ignora el subtítulo del libro viejo', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Ficciones', 'Jorge Luis Borges')], fallaron: [] })
    await importar(exp([libroViejo({ titulo: 'Ficciones: Antología', autor: 'J. L. Borges' })]), () => {})
    expect(d.asegurarLibro).toHaveBeenCalledTimes(1)
  })
  it('si falla el ejemplar de un libro cargado a mano, borra ese libro y sigue', async () => {
    d.agregarEjemplar.mockRejectedValueOnce(new Error('23514'))
    const r = await importar(exp([libroViejo(), libroViejo({ titulo: 'Otro' })]), () => {})
    expect(d.borrarLibroManual).toHaveBeenCalledWith('M-Rayuela')
    expect(d.borrarLibroManual).toHaveBeenCalledTimes(1)
    expect(r.conError).toEqual(['Rayuela'])
    expect(r.libros).toBe(1)
  })
  it('no borra un libro de catálogo si falla su ejemplar', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela', 'Julio Cortázar')], fallaron: [] })
    d.agregarEjemplar.mockRejectedValueOnce(new Error('red'))
    await importar(exp([libroViejo()]), () => {})
    expect(d.borrarLibroManual).not.toHaveBeenCalled()
  })
  it('exige título exacto: uno parecido no alcanza', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela y otros cuentos', 'Julio Cortázar')], fallaron: [] })
    const r = await importar(exp([libroViejo()]), () => {})
    expect(d.asegurarLibro).not.toHaveBeenCalled()
    expect(d.crearLibroManual).toHaveBeenCalledWith({ titulo: 'Rayuela', autor: 'Julio Cortázar', paginas: 600 })
    expect(r.aMano).toBe(1)
  })
  it('si el libro viejo tiene autor, el candidato tiene que compartir un apellido (palabras de 3 o más letras)', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela', 'Otra Persona')], fallaron: [] })
    const r = await importar(exp([libroViejo()]), () => {})
    expect(d.asegurarLibro).not.toHaveBeenCalled()
    expect(r.aMano).toBe(1)
    // "J." y "de" son demasiado cortas para contar como apellido
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela', 'J. de Alguien')], fallaron: [] })
    d.crearLibroManual.mockClear()
    await importar(exp([libroViejo({ autor: 'J. de Nadie' })]), () => {})
    expect(d.asegurarLibro).not.toHaveBeenCalled()
  })
  it('sin autor viejo alcanza con el título', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Sin autor', 'Cualquiera')], fallaron: [] })
    await importar(exp([libroViejo({ titulo: 'Sin autor', autor: '' })]), () => {})
    expect(b.buscarLibros).toHaveBeenCalledWith('Sin autor')
    expect(d.asegurarLibro).toHaveBeenCalledTimes(1)
  })
  it('sin ningún candidato lo carga a mano, sin páginas si no las había', async () => {
    const r = await importar(exp([libroViejo({ paginas: 0 })]), () => {})
    expect(d.crearLibroManual).toHaveBeenCalledWith({ titulo: 'Rayuela', autor: 'Julio Cortázar', paginas: null })
    expect(r).toMatchObject({ libros: 1, aMano: 1 })
  })
  it('si la búsqueda falla (red o los dos proveedores caídos) lo carga a mano y sigue', async () => {
    b.buscarLibros.mockRejectedValueOnce(new Error('red'))
    b.buscarLibros.mockResolvedValueOnce({ candidatos: [], fallaron: ['google', 'openlibrary'] })
    const r = await importar(exp([libroViejo({ titulo: 'Uno' }), libroViejo({ titulo: 'Dos' }), libroViejo({ titulo: 'Tres' })]), () => {})
    expect(d.crearLibroManual).toHaveBeenCalledTimes(3)
    expect(r).toMatchObject({ libros: 3, aMano: 3, conError: [] })
  })
})

describe('importar: qué se guarda', () => {
  it('ejemplar privado con vis_manual, estado, fechas, puntaje, páginas, avance y nota privada', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela', 'Julio Cortázar')], fallaron: [] })
    await importar(exp([libroViejo({ motivo: 'm' })]), () => {})
    expect(d.agregarEjemplar).toHaveBeenCalledWith('L-Rayuela', {
      estado: 'leido', formato: 'papel', genero: 'Novela', paginas: 600, pagina_actual: 600, inicio: '2026-01-02', fin: '2026-02-10',
      motivo: 'm', puntaje: 5, vis: 'privado', vis_manual: true, notas: 'Genial', notas_vis: 'privado',
      creado: new Date(1767000000000).toISOString(), actualizado: new Date(1770000000000).toISOString(),
    })
  })
  it('sin fechas manda null y sin nota no manda notas; sin fechas de creación no las manda', async () => {
    await importar(exp([libroViejo({ inicio: '', fin: '', notas: '', creado: 0, actualizado: 0, estado: 'porleer' })]), () => {})
    const datos = d.agregarEjemplar.mock.calls[0][1]
    expect(datos).toMatchObject({ inicio: null, fin: null, vis: 'privado', vis_manual: true })
    expect(datos).not.toHaveProperty('notas')
    expect(datos).not.toHaveProperty('creado')
    expect(datos).not.toHaveProperty('actualizado')
  })
  it('las frases entran privadas, con su página, comentario y fecha', async () => {
    const frases = [
      { texto: 'Una', pagina: 12, nota: 'n', creada: 1767100000000 },
      { texto: 'Dos', pagina: 0, nota: '', creada: 0 },
    ]
    const r = await importar(exp([libroViejo({ frases })]), () => {})
    expect(d.agregarFrase).toHaveBeenNthCalledWith(1, { ejemplar_id: 'E-M-Rayuela', texto: 'Una', pagina: 12, nota: 'n', vis: 'privado', creada: new Date(1767100000000).toISOString() })
    expect(d.agregarFrase).toHaveBeenNthCalledWith(2, { ejemplar_id: 'E-M-Rayuela', texto: 'Dos', pagina: null, nota: '', vis: 'privado' })
    expect(r.frases).toBe(2)
  })
  it('la meta va al perfil si era mayor que 0 y no se toca si era 0', async () => {
    await importar(exp([libroViejo()], 12), () => {})
    expect(d.guardarPerfil).toHaveBeenCalledWith({ meta_anual: 12 })
    d.guardarPerfil.mockClear()
    await importar(exp([libroViejo()], 0), () => {})
    expect(d.guardarPerfil).not.toHaveBeenCalled()
  })
  it('si falla guardar la meta, no se pierde lo importado', async () => {
    d.guardarPerfil.mockRejectedValue(new Error('x'))
    const r = await importar(exp([libroViejo()], 5), () => {})
    expect(r).toMatchObject({ libros: 1, metaGuardada: false })
  })
  it('informa el avance de a un libro, en orden', async () => {
    const orden: string[] = []
    d.agregarEjemplar.mockImplementation(async (id: string) => { orden.push(id); return { id } })
    const prog: [number, number][] = []
    await importar(exp([libroViejo({ titulo: 'A' }), libroViejo({ titulo: 'B' }), libroViejo({ titulo: 'C' })]), (n, t) => prog.push([n, t]))
    expect(prog).toEqual([[1, 3], [2, 3], [3, 3]])
    expect(orden).toEqual(['M-A', 'M-B', 'M-C'])
  })
})

describe('importar: repetidos y errores', () => {
  it('un libro que ya estaba con todas sus frases se saltea y se cuenta', async () => {
    d.listarFrasesDeEjemplar.mockResolvedValue([{ texto: 'x' }])
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela', 'Julio Cortázar')], fallaron: [] })
    d.agregarEjemplar.mockRejectedValue(new d.YaEnBiblioteca())
    const r = await importar(exp([libroViejo({ frases: [{ texto: 'x', pagina: 1, nota: '', creada: 1 }] })]), () => {})
    expect(d.agregarFrase).not.toHaveBeenCalled()
    expect(r).toMatchObject({ libros: 0, frases: 0, yaEstaban: 1, conError: [], saltados: ['Rayuela'] })
  })
  it('un libro cargado a mano que ya está en la biblioteca no se duplica', async () => {
    d.listarEjemplares.mockResolvedValue([{ libro: { fuente: 'manual', titulo: 'rayuela', autor: 'Cortázar' } }])
    const r = await importar(exp([libroViejo()]), () => {})
    expect(d.crearLibroManual).not.toHaveBeenCalled()
    expect(r).toMatchObject({ libros: 0, yaEstaban: 1, saltados: ['Rayuela'] })
  })
  it('sin autor viejo no se deduplica contra los manuales', async () => {
    d.listarEjemplares.mockResolvedValue([{ libro: { fuente: 'manual', titulo: 'Rayuela', autor: '' } }])
    const r = await importar(exp([libroViejo({ autor: '' })]), () => {})
    expect(d.crearLibroManual).toHaveBeenCalledTimes(1)
    expect(r.yaEstaban).toBe(0)
  })
  it('mismo título y distinto apellido ("Julio Verne" vs "Julio Cortázar") no se deduplica', async () => {
    d.listarEjemplares.mockResolvedValue([{ libro: { fuente: 'manual', titulo: 'Rayuela', autor: 'Julio Verne' } }])
    const r = await importar(exp([libroViejo()]), () => {})
    expect(d.crearLibroManual).toHaveBeenCalledTimes(1)
    expect(r.yaEstaban).toBe(0)
  })
  it('un reintento completa solo las frases que faltaban, sin duplicar', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela', 'Julio Cortázar')], fallaron: [] })
    const err = new d.YaEnBiblioteca(); err.ejemplarId = 'E9'
    d.agregarEjemplar.mockRejectedValue(err)
    d.listarFrasesDeEjemplar.mockResolvedValue([{ texto: ' Una  ' }])
    const fr = [{ texto: 'Una', pagina: 1, nota: '', creada: 1 }, { texto: 'Dos', pagina: 2, nota: '', creada: 2 }]
    const r = await importar(exp([libroViejo({ frases: fr })]), () => {})
    expect(d.listarFrasesDeEjemplar).toHaveBeenCalledWith('E9')
    expect(d.agregarFrase).toHaveBeenCalledTimes(1)
    expect(d.agregarFrase.mock.calls[0][0]).toMatchObject({ ejemplar_id: 'E9', texto: 'Dos' })
    expect(r).toMatchObject({ libros: 0, frases: 1, yaEstaban: 1 })
  })
  it('una frase que falla no corta las demás del libro y cuenta como error', async () => {
    d.agregarFrase.mockRejectedValueOnce(new Error('x'))
    const fr = [{ texto: 'a', pagina: 1, nota: '', creada: 1 }, { texto: 'b', pagina: 1, nota: '', creada: 1 }, { texto: 'c', pagina: 1, nota: '', creada: 1 }]
    const r = await importar(exp([libroViejo({ frases: fr })]), () => {})
    expect(d.agregarFrase).toHaveBeenCalledTimes(3)
    expect(r).toMatchObject({ libros: 1, frases: 2 })
    expect(r.conError).toEqual(['Rayuela (una frase)'])
  })
  it('cuenta los libros cuya búsqueda falló y quedaron a mano', async () => {
    b.buscarLibros.mockResolvedValueOnce({ candidatos: [], fallaron: ['google'] })
    b.buscarLibros.mockRejectedValueOnce(new Error('red'))
    b.buscarLibros.mockResolvedValueOnce({ candidatos: [], fallaron: [] })
    const r = await importar(exp([libroViejo({ titulo: 'A' }), libroViejo({ titulo: 'B' }), libroViejo({ titulo: 'C' })]), () => {})
    expect(r).toMatchObject({ aMano: 3, sinBuscar: 2 })
  })
  it('un fallo de Google con un candidato bueno de Open Library no cuenta como sin buscar', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [cand('Rayuela', 'Julio Cortázar')], fallaron: ['google'] })
    const r = await importar(exp([libroViejo()]), () => {})
    expect(r.sinBuscar).toBe(0)
  })
  it('espera entre libros (no antes del primero)', async () => {
    vi.useFakeTimers()
    try {
      const p = importarReal(exp([libroViejo({ titulo: 'A' }), libroViejo({ titulo: 'B' })]), () => {})
      await vi.advanceTimersByTimeAsync(0)
      expect(d.agregarEjemplar).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(300)
      await p
      expect(d.agregarEjemplar).toHaveBeenCalledTimes(2)
    } finally { vi.useRealTimers() }
  })
  it('un fallo en un libro del medio se anota y el resto sigue', async () => {
    d.agregarEjemplar.mockImplementation(async (id: string) => {
      if (id === 'M-B') throw new Error('boom')
      return { id }
    })
    const r = await importar(exp([libroViejo({ titulo: 'A' }), libroViejo({ titulo: 'B' }), libroViejo({ titulo: 'C' })]), () => {})
    expect(r).toMatchObject({ libros: 2, conError: ['B'] })
    expect(d.agregarEjemplar).toHaveBeenCalledTimes(3)
  })
  it('importar el fixture real de punta a punta', async () => {
    b.buscarLibros.mockImplementation(async (q: string) => ({
      candidatos: q.startsWith('Rayuela') ? [cand('Rayuela', 'Julio Cortázar')] : q.startsWith('El túnel') ? [cand('El Tunel', 'Ernesto Sabato')] : [],
      fallaron: [],
    }))
    const r = await importar(parsearExport(exportViejo), () => {})
    expect(r).toMatchObject({ libros: 4, frases: 2, aMano: 2, yaEstaban: 0, conError: [] })
    expect(d.guardarPerfil).toHaveBeenCalledWith({ meta_anual: 12 })
  })
})

describe('resumenTexto', () => {
  const base = { libros: 3, frases: 0, aMano: 1, yaEstaban: 0, saltados: [] as string[], sinBuscar: 0, conError: [] as string[], metaGuardada: true }
  it('plural', () => expect(resumenTexto(base)).toBe('Se importaron 3 libros y 0 frases (1 cargado a mano)'))
  it('plural de a mano', () => expect(resumenTexto({ ...base, aMano: 2 })).toBe('Se importaron 3 libros y 0 frases (2 cargados a mano)'))
  it('singular', () => expect(resumenTexto({ ...base, libros: 1, frases: 1 })).toBe('Se importó 1 libro y 1 frase (1 cargado a mano)'))
  it('ya estaban', () => {
    expect(resumenTexto({ ...base, yaEstaban: 1 })).toBe('Se importaron 3 libros y 0 frases (1 cargado a mano) (1 ya estaba)')
    expect(resumenTexto({ ...base, yaEstaban: 2 })).toBe('Se importaron 3 libros y 0 frases (1 cargado a mano) (2 ya estaban)')
  })
  it('sin buscar', () => expect(resumenTexto({ ...base, sinBuscar: 2 })).toBe('Se importaron 3 libros y 0 frases (1 cargado a mano) · 2 sin buscar (quedaron a mano)'))
  it('errores', () => expect(resumenTexto({ ...base, conError: ['A', 'B'] })).toBe('Se importaron 3 libros y 0 frases (1 cargado a mano) · 2 con error'))
})
