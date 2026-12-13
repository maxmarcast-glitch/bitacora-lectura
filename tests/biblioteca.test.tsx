import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const d = vi.hoisted(() => {
  class YaEnBiblioteca extends Error {
    ejemplarId: string
    constructor(id: string) { super('Ya está en la biblioteca'); this.ejemplarId = id }
  }
  return {
    YaEnBiblioteca,
    listarEjemplares: vi.fn(),
    agregarEjemplar: vi.fn(),
    actualizarEjemplar: vi.fn(),
    borrarEjemplar: vi.fn(),
    crearLibroManual: vi.fn(),
    borrarLibroManual: vi.fn(),
    asegurarLibro: vi.fn(),
    actualizarLibroManual: vi.fn(),
    listarFrasesDeEjemplar: vi.fn(),
    agregarFrase: vi.fn(),
    actualizarFrase: vi.fn(),
    borrarFrase: vi.fn(),
  }
})
const busq = vi.hoisted(() => ({ buscarLibros: vi.fn() }))
vi.mock('../src/lib/datos', () => d)
vi.mock('../src/lib/busqueda', () => busq)

import Biblioteca from '../src/vistas/Biblioteca'
import { hoy } from '../src/lib/bitacora'
import type { Ejemplar } from '../src/lib/tipos'

function ej(id: string, titulo: string, extra: Partial<Ejemplar> = {}, autor = 'Autora'): Ejemplar {
  return {
    id, usuario_id: 'u', libro_id: 'l' + id,
    libro: { id: 'l' + id, fuente: 'manual', fuente_id: null, isbn: null, titulo, autor, paginas: null, tapa_url: null, sinopsis: null, creado_por: 'u' },
    estado: 'porleer', formato: '', genero: '', paginas: 0, pagina_actual: 0, inicio: null, fin: null, motivo: '', puntaje: 0,
    notas: '', notas_vis: 'privado', vis: 'privado', vis_manual: false, enlaces: [],
    creado: '2026-01-01T00:00:00Z', actualizado: '2026-01-01T00:00:00Z', ...extra,
  }
}

const dune = ej('1', 'Dune', { estado: 'leyendo', paginas: 200, pagina_actual: 50, genero: 'Ciencia ficción' }, 'Frank Herbert')
const ficciones = ej('2', 'Ficciones', { estado: 'leido', puntaje: 4, paginas: 180 }, 'Borges')
// El pedido por URL (?agregar=1) abre el formulario una vez cargada la lista, aunque esté vacía.
async function pedirAgregar() {
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
  act(() => { window.location.hash = '#biblioteca?agregar=1' })
  await screen.findByRole('dialog', { name: 'Agregar libro' })
}

const pendiente = ej('3', 'Rayuela', { estado: 'porleer', paginas: 600 }, 'Cortázar')

beforeEach(() => {
  Object.values(d).forEach((f) => { if (typeof f === 'function' && 'mockReset' in f) (f as ReturnType<typeof vi.fn>).mockReset() })
  d.listarFrasesDeEjemplar.mockResolvedValue([])
  d.actualizarEjemplar.mockImplementation(async (id: string, c: Partial<Ejemplar>) => ({ ...[dune, ficciones, pendiente].find((e) => e.id === id)!, ...c }))
})

async function abrir(lista: Ejemplar[], titulo?: string) {
  d.listarEjemplares.mockResolvedValue(lista)
  const u = userEvent.setup()
  render(<Biblioteca />)
  if (titulo) await u.click(await screen.findByRole('button', { name: new RegExp(titulo) }))
  return u
}

describe('Biblioteca: lista', () => {
  it('vacía invita a agregar el primer libro', async () => {
    await abrir([])
    expect(await screen.findByText('Tu biblioteca está vacía')).toBeInTheDocument()
  })

  it('muestra chips con la cuenta por estado', async () => {
    await abrir([dune, ficciones, pendiente])
    expect(await screen.findByRole('button', { name: /^Todos 3$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Leyendo 1$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Por leer 1$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Leídos 1$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Abandonados 0$/ })).toBeInTheDocument()
  })

  it('filtra por chip y busca por título, autor o género', async () => {
    const u = await abrir([dune, ficciones, pendiente])
    await u.click(await screen.findByRole('button', { name: /^Leídos/ }))
    expect(screen.queryByText('Dune')).not.toBeInTheDocument()
    expect(screen.getByText('Ficciones')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /^Todos/ }))
    await u.type(screen.getByLabelText('Buscar libros'), 'ciencia')
    expect(screen.getByText('Dune')).toBeInTheDocument()
    expect(screen.queryByText('Ficciones')).not.toBeInTheDocument()
    await u.clear(screen.getByLabelText('Buscar libros'))
    await u.type(screen.getByLabelText('Buscar libros'), 'borges')
    expect(screen.getByText('Ficciones')).toBeInTheDocument()
    await u.clear(screen.getByLabelText('Buscar libros'))
    await u.type(screen.getByLabelText('Buscar libros'), 'zzz')
    expect(screen.getByText('Ningún libro coincide')).toBeInTheDocument()
  })

  it('un ejemplar sin tapa, páginas ni autor muestra el lomo, "Autor sin indicar" y no la barra', async () => {
    const pelado = ej('9', 'El nombre del viento', { estado: 'leyendo' }, '')
    await abrir([pelado])
    const container = document.body
    expect(await screen.findByText('Autor sin indicar')).toBeInTheDocument()
    expect(container.querySelector('.spine')).toHaveTextContent('NV')
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('.bar')).toBeNull()
  })

  it('con tapa muestra la imagen perezosa y cae al lomo si falla', async () => {
    const conTapa = ej('8', 'Con tapa', {})
    conTapa.libro.tapa_url = 'https://books.google.com/t.jpg'
    await abrir([conTapa])
    await screen.findByText('Con tapa')
    const img = document.querySelector('img')!
    expect(img).toHaveAttribute('src', 'https://books.google.com/t.jpg')
    expect(img).toHaveAttribute('loading', 'lazy')
    img.dispatchEvent(new Event('error'))
    await waitFor(() => expect(document.querySelector('img')).toBeNull())
    expect(document.querySelector('.spine')).toBeInTheDocument()
  })

  it('en lectura muestra barra y avance', async () => {
    await abrir([dune])
    expect(await screen.findByText('pág. 50 de 200 · 25%')).toBeInTheDocument()
    expect(document.querySelector('.bar')).toBeInTheDocument()
  })
})

describe('Biblioteca: controles solo con libros', () => {
  const controles = () => ({
    buscador: screen.queryByLabelText('Buscar libros'),
    orden: screen.queryByLabelText('Ordenar'),
    chips: screen.queryByRole('group', { name: 'Filtrar por estado' }),
    fab: screen.queryByRole('button', { name: '+ Agregar libro' }),
  })

  it('vacía no muestra buscador, orden, chips ni botón flotante; sí «Agregar mi primer libro»', async () => {
    await abrir([])
    expect(await screen.findByRole('button', { name: 'Agregar mi primer libro' })).toBeInTheDocument()
    expect(controles()).toEqual({ buscador: null, orden: null, chips: null, fab: null })
  })

  it('con un libro muestra los controles y el botón abre el formulario de agregar', async () => {
    const u = await abrir([dune])
    expect(await screen.findByLabelText('Buscar libros')).toBeInTheDocument()
    expect(screen.getByLabelText('Ordenar')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Filtrar por estado' })).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: '+ Agregar libro' }))
    expect(await screen.findByRole('dialog', { name: 'Agregar libro' })).toBeInTheDocument()
  })

  it('mientras carga no hay controles ni botón flotante', async () => {
    d.listarEjemplares.mockReturnValue(new Promise(() => {}))
    render(<Biblioteca />)
    expect(await screen.findByRole('status')).toHaveTextContent('Cargando tu biblioteca')
    expect(controles()).toEqual({ buscador: null, orden: null, chips: null, fab: null })
  })

  it('si falla la carga no hay controles ni botón flotante', async () => {
    d.listarEjemplares.mockRejectedValue(new Error('red'))
    render(<Biblioteca />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar tu biblioteca')
    expect(controles()).toEqual({ buscador: null, orden: null, chips: null, fab: null })
  })

  it('al eliminar el último libro desaparecen los controles y Deshacer los devuelve', async () => {
    const restaurar = vi.fn().mockResolvedValue(undefined)
    d.borrarEjemplar.mockResolvedValue(restaurar)
    const u = await abrir([dune], 'Dune')
    d.listarEjemplares.mockResolvedValue([dune])
    await u.click(screen.getByRole('button', { name: 'Eliminar libro' }))
    expect(await screen.findByText('Tu biblioteca está vacía')).toBeInTheDocument()
    expect(controles()).toEqual({ buscador: null, orden: null, chips: null, fab: null })
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await screen.findByLabelText('Buscar libros')).toBeInTheDocument()
    expect(screen.getByLabelText('Ordenar')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Filtrar por estado' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Agregar libro' })).toBeInTheDocument()
  })
})

describe('Biblioteca: detalle', () => {
  it('"Empezar a leer" pasa a leyendo con inicio hoy', async () => {
    const u = await abrir([pendiente], 'Rayuela')
    await u.click(screen.getByRole('button', { name: 'Empezar a leer' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('3', { estado: 'leyendo', inicio: hoy() })
  })

  it('"Lo terminé" pasa a leído con fin hoy y página final', async () => {
    const u = await abrir([dune], 'Dune')
    await u.click(screen.getByRole('button', { name: 'Lo terminé' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('1', { estado: 'leido', fin: hoy(), pagina_actual: 200 })
  })

  it('las estrellas se des-marcan tocando la misma', async () => {
    const u = await abrir([ficciones], 'Ficciones')
    await u.click(screen.getByRole('button', { name: '4 estrellas' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('2', { puntaje: 0 })
    await u.click(screen.getByRole('button', { name: '2 estrellas' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('2', { puntaje: 2 })
  })

  it('"Guardar avance" no supera el total de páginas', async () => {
    const u = await abrir([dune], 'Dune')
    const campo = screen.getByLabelText('Voy por la página')
    await u.clear(campo)
    await u.type(campo, '500')
    await u.click(screen.getByRole('button', { name: 'Guardar avance' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('1', { pagina_actual: 200 })
  })

  it('cambiar la visibilidad del libro y de las notas', async () => {
    const u = await abrir([dune], 'Dune')
    await u.selectOptions(screen.getByLabelText('Quién ve este libro'), 'todos')
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('1', { vis: 'todos', vis_manual: true })
    await u.selectOptions(screen.getByLabelText('Quién ve tus notas'), 'amigos')
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('1', { notas_vis: 'amigos' })
  })

  it('sin nota guardada muestra y manda la visibilidad de notas del perfil', async () => {
    d.listarEjemplares.mockResolvedValue([{ ...dune, sin_nota: true }])
    const u = userEvent.setup()
    render(<Biblioteca visNotas="todos" />)
    await u.click(await screen.findByRole('button', { name: /Dune/ }))
    expect(screen.getByLabelText('Quién ve tus notas')).toHaveValue('todos')
    await u.type(screen.getByLabelText('Notas y opinión'), 'Gran libro')
    await u.click(screen.getByRole('button', { name: 'Guardar notas' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('1', { notas: 'Gran libro', notas_vis: 'todos' })
  })

  it('con nota guardada muestra su visibilidad, no la del perfil', async () => {
    d.listarEjemplares.mockResolvedValue([{ ...dune, notas: 'vieja', notas_vis: 'amigos' }])
    const u = userEvent.setup()
    render(<Biblioteca visNotas="todos" />)
    await u.click(await screen.findByRole('button', { name: /Dune/ }))
    expect(screen.getByLabelText('Quién ve tus notas')).toHaveValue('amigos')
    await u.click(screen.getByRole('button', { name: 'Guardar notas' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('1', { notas: 'vieja' })
  })

  it('guarda las notas', async () => {
    const u = await abrir([dune], 'Dune')
    await u.type(screen.getByLabelText('Notas y opinión'), 'Gran libro')
    await u.click(screen.getByRole('button', { name: 'Guardar notas' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('1', { notas: 'Gran libro' })
    expect(await screen.findByText('Se guardaron tus notas.')).toBeInTheDocument()
  })

  it('si guardar falla avisa y el textarea conserva el texto', async () => {
    const u = await abrir([dune], 'Dune')
    d.actualizarEjemplar.mockRejectedValueOnce(new Error('red'))
    await u.type(screen.getByLabelText('Notas y opinión'), 'No quiero perder esto')
    await u.click(screen.getByRole('button', { name: 'Guardar notas' }))
    expect(await screen.findByText('No se pudo guardar el cambio. Probá de nuevo.')).toBeInTheDocument()
    expect(screen.getByLabelText('Notas y opinión')).toHaveValue('No quiero perder esto')
    expect(screen.queryByText('Se guardaron tus notas.')).not.toBeInTheDocument()
  })

  it('eliminar muestra un toast con Deshacer que restaura el ejemplar', async () => {
    const restaurar = vi.fn().mockResolvedValue(undefined)
    d.borrarEjemplar.mockResolvedValue(restaurar)
    const u = await abrir([dune, ficciones], 'Dune')
    await u.click(screen.getByRole('button', { name: 'Eliminar libro' }))
    expect(d.borrarEjemplar).toHaveBeenCalledWith('1')
    expect(await screen.findByText(/Se eliminó «Dune»/)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Dune')).not.toBeInTheDocument())
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(restaurar).toHaveBeenCalled()
    expect(await screen.findByText('Dune')).toBeInTheDocument()
  })

  it('si Deshacer falla vuelve a ofrecerlo y recarga la lista', async () => {
    const restaurar = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(undefined)
    d.borrarEjemplar.mockResolvedValue(restaurar)
    const u = await abrir([dune], 'Dune')
    await u.click(screen.getByRole('button', { name: 'Eliminar libro' }))
    await u.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(await screen.findByText('No se pudo deshacer. Probá de nuevo.')).toBeInTheDocument()
    await waitFor(() => expect(d.listarEjemplares).toHaveBeenCalledTimes(2))
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(restaurar).toHaveBeenCalledTimes(2)
  })

  it('si el libro ya fue agregado de nuevo, Deshacer avisa claramente', async () => {
    d.borrarEjemplar.mockResolvedValue(vi.fn().mockRejectedValue(new d.YaEnBiblioteca('1')))
    const u = await abrir([dune], 'Dune')
    await u.click(screen.getByRole('button', { name: 'Eliminar libro' }))
    await u.click(await screen.findByRole('button', { name: 'Deshacer' }))
    expect(await screen.findByText('Ese libro ya está otra vez en tu biblioteca; no se pudo deshacer.')).toBeInTheDocument()
    await waitFor(() => expect(d.listarEjemplares).toHaveBeenCalledTimes(2))
  })

  it('los avisos se muestran dentro del detalle abierto (región asertiva si es error)', async () => {
    const u = await abrir([dune], 'Dune')
    d.actualizarEjemplar.mockRejectedValueOnce(new Error('x'))
    await u.click(screen.getByRole('button', { name: 'Guardar notas' }))
    const msg = await screen.findByText('No se pudo guardar el cambio. Probá de nuevo.')
    const dlg = screen.getByRole('dialog', { name: 'Dune' })
    expect(dlg).toContainElement(msg)
    expect(msg.closest('[aria-live]')).toHaveAttribute('aria-live', 'assertive')
  })
})

describe('Biblioteca: editar datos', () => {
  const propio = ej('5', 'Mío', { estado: 'leyendo', paginas: 100, pagina_actual: 10 })
  const ajeno = ej('6', 'De Google', { estado: 'porleer' })
  ajeno.libro.fuente = 'google'
  ajeno.libro.fuente_id = 'g1'
  ajeno.libro.creado_por = 'otro'

  it('guarda los campos del ejemplar y el título de un libro manual propio', async () => {
    d.actualizarLibroManual.mockResolvedValue(propio.libro)
    d.actualizarEjemplar.mockImplementation(async (_id: string, c: Partial<Ejemplar>) => ({ ...propio, ...c }))
    const u = await abrir([propio], 'Mío')
    await u.click(screen.getByRole('button', { name: 'Editar datos' }))
    const dlg = await screen.findByRole('dialog', { name: 'Editar libro' })
    const t = within(dlg).getByLabelText('Título')
    expect(t).not.toHaveAttribute('readonly')
    await u.clear(t)
    await u.type(t, 'Mío 2')
    await u.type(within(dlg).getByLabelText('Género'), 'Novela')
    await u.click(within(dlg).getByRole('button', { name: 'Guardar cambios' }))
    expect(d.actualizarLibroManual).toHaveBeenCalledWith('l5', { titulo: 'Mío 2', autor: 'Autora', paginas: 100 })
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('5', expect.objectContaining({ estado: 'leyendo', genero: 'Novela', paginas: 100, pagina_actual: 10 }))
    const dlgGuardado = await screen.findByRole('dialog', { name: 'Mío' })
    await waitFor(() => expect(dlgGuardado).toContainElement(screen.getByText('Se guardaron los cambios.')))
  })

  it('título y autor son de solo lectura en un libro de Google y no se actualiza el libro', async () => {
    d.actualizarEjemplar.mockImplementation(async (_id: string, c: Partial<Ejemplar>) => ({ ...ajeno, ...c }))
    const u = await abrir([ajeno], 'De Google')
    await u.click(screen.getByRole('button', { name: 'Editar datos' }))
    const dlg = await screen.findByRole('dialog', { name: 'Editar libro' })
    expect(within(dlg).getByLabelText('Título')).toHaveAttribute('readonly')
    expect(within(dlg).getByLabelText('Autor o autora')).toHaveAttribute('readonly')
    await u.click(within(dlg).getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(d.actualizarEjemplar).toHaveBeenCalled())
    expect(d.actualizarLibroManual).not.toHaveBeenCalled()
  })

  it('leído completa fin con hoy y la página con el total', async () => {
    d.actualizarLibroManual.mockResolvedValue(propio.libro)
    d.actualizarEjemplar.mockImplementation(async (_id: string, c: Partial<Ejemplar>) => ({ ...propio, ...c }))
    const u = await abrir([propio], 'Mío')
    await u.click(screen.getByRole('button', { name: 'Editar datos' }))
    await u.selectOptions(await screen.findByLabelText('Estado'), 'leido')
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(d.actualizarEjemplar).toHaveBeenCalledWith('5', expect.objectContaining({ estado: 'leido', fin: hoy(), pagina_actual: 100 }))
  })

  it('al agregar desde la búsqueda un libro que ya tenía avisa y abre su detalle', async () => {
    const cand = { fuente: 'google', fuente_id: 'g1', isbn: null, titulo: 'Rayuela', autor: 'Cortázar', paginas: 600, tapa_url: null, sinopsis: null }
    busq.buscarLibros.mockResolvedValue({ candidatos: [cand], fallaron: [] })
    d.listarEjemplares.mockResolvedValue([pendiente])
    d.asegurarLibro.mockResolvedValue({ id: 'l3' })
    d.agregarEjemplar.mockRejectedValue(new d.YaEnBiblioteca('3'))
    const u = userEvent.setup()
    render(<Biblioteca />)
    await pedirAgregar()
    await u.type(within(await screen.findByRole('dialog', { name: 'Agregar libro' })).getByRole('searchbox'), 'Rayuela')
    const dlg = screen.getByRole('dialog', { name: 'Agregar libro' })
    await u.click(await within(dlg).findByRole('button', { name: /Rayuela.*Cortázar/ }))
    await u.click(within(dlg).getByRole('button', { name: 'Agregar a mi biblioteca' }))
    expect(await screen.findByText('Ya está en tu biblioteca')).toBeInTheDocument()
    expect(await screen.findByRole('dialog', { name: /Rayuela/ })).toBeInTheDocument()
  })

  it('la página actual no puede superar el total', async () => {
    const u = await abrir([propio], 'Mío')
    await u.click(screen.getByRole('button', { name: 'Editar datos' }))
    const actual = await screen.findByLabelText('Página actual')
    await u.clear(actual)
    await u.type(actual, '150')
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('No puede superar el total de páginas.')).toBeInTheDocument()
    expect(d.actualizarEjemplar).not.toHaveBeenCalled()
  })
})

describe('Biblioteca: agregar libro', () => {
  async function llenarYGuardar(u: ReturnType<typeof userEvent.setup>, titulo: string) {
    await pedirAgregar()
    const dlg = await screen.findByRole('dialog', { name: 'Agregar libro' })
    await u.click(within(dlg).getByRole('button', { name: 'Cargalo a mano' }))
    await u.type(within(dlg).getByLabelText('Título'), titulo)
    await u.click(within(dlg).getByRole('button', { name: 'Guardar libro' }))
  }

  it('si falla el alta del ejemplar borra el libro manual recién creado y avisa', async () => {
    const nuevo = ej('8', 'Huérfano', { estado: 'porleer' })
    d.crearLibroManual.mockResolvedValue(nuevo.libro)
    d.agregarEjemplar.mockRejectedValue(new Error('23514'))
    d.borrarLibroManual.mockResolvedValue(undefined)
    d.listarEjemplares.mockResolvedValue([])
    const u = userEvent.setup()
    render(<Biblioteca />)
    await llenarYGuardar(u, 'Huérfano')
    expect(await screen.findByText('No se pudo guardar el libro. Probá de nuevo.')).toBeInTheDocument()
    expect(d.borrarLibroManual).toHaveBeenCalledWith('l8')
  })

  it('crea el libro manual y el ejemplar', async () => {
    const nuevo = ej('7', 'Nuevo', { estado: 'porleer' })
    d.crearLibroManual.mockResolvedValue(nuevo.libro)
    d.agregarEjemplar.mockResolvedValue(nuevo)
    d.listarEjemplares.mockResolvedValue([])
    const u = userEvent.setup()
    render(<Biblioteca />)
    await llenarYGuardar(u, 'Nuevo')
    expect(d.crearLibroManual).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Nuevo', autor: '' }))
    expect(d.agregarEjemplar).toHaveBeenCalledWith('l7', expect.objectContaining({ estado: 'porleer' }))
    expect(await screen.findByText('Se agregó «Nuevo».')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /Nuevo/ })).toBeInTheDocument()
  })

  it('el título es obligatorio', async () => {
    d.listarEjemplares.mockResolvedValue([])
    const u = userEvent.setup()
    render(<Biblioteca />)
    await pedirAgregar()
    await u.click(screen.getByRole('button', { name: 'Cargalo a mano' }))
    await u.click(screen.getByRole('button', { name: 'Guardar libro' }))
    expect(await screen.findByText('Escribí el título del libro.')).toBeInTheDocument()
    expect(d.crearLibroManual).not.toHaveBeenCalled()
  })

  it('la página actual no puede superar el total', async () => {
    d.listarEjemplares.mockResolvedValue([])
    const u = userEvent.setup()
    render(<Biblioteca />)
    await pedirAgregar()
    await u.click(screen.getByRole('button', { name: 'Cargalo a mano' }))
    await u.type(screen.getByLabelText('Título'), 'X')
    await u.selectOptions(screen.getByLabelText('Estado'), 'leyendo')
    await u.type(screen.getByLabelText('Páginas totales'), '100')
    await u.type(screen.getByLabelText('Página actual'), '150')
    await u.click(screen.getByRole('button', { name: 'Guardar libro' }))
    expect(await screen.findByText('No puede superar el total de páginas.')).toBeInTheDocument()
    expect(d.crearLibroManual).not.toHaveBeenCalled()
  })

  it('si ya está en la biblioteca avisa y abre ese detalle', async () => {
    d.crearLibroManual.mockResolvedValue(dune.libro)
    d.agregarEjemplar.mockRejectedValue(new d.YaEnBiblioteca('1'))
    d.listarEjemplares.mockResolvedValue([dune])
    const u = userEvent.setup()
    render(<Biblioteca />)
    await llenarYGuardar(u, 'Dune')
    const dlg = await screen.findByRole('dialog', { name: 'Dune' })
    await waitFor(() => expect(dlg).toContainElement(screen.getByText('Ya está en tu biblioteca')))
  })
})
