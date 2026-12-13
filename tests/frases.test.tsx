import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const d = vi.hoisted(() => ({
  listarFrases: vi.fn(),
  listarFrasesDeEjemplar: vi.fn(),
  listarEjemplares: vi.fn(),
  agregarFrase: vi.fn(),
  actualizarFrase: vi.fn(),
  borrarFrase: vi.fn(),
}))
vi.mock('../src/lib/datos', () => d)

const c = vi.hoisted(() => ({ estadoFrases: vi.fn() }))
vi.mock('../src/lib/charlas', () => c)

import Frases from '../src/vistas/Frases'
import type { Ejemplar, Frase } from '../src/lib/tipos'

function ej(id: string, titulo: string, autor = 'Autora', extra: Partial<Ejemplar> = {}): Ejemplar {
  return {
    id, usuario_id: 'u', libro_id: 'l' + id,
    libro: { id: 'l' + id, fuente: 'manual', fuente_id: null, isbn: null, titulo, autor, paginas: null, tapa_url: null, sinopsis: null, creado_por: 'u' },
    estado: 'leyendo', formato: '', genero: '', paginas: 0, pagina_actual: 0, inicio: null, fin: null, motivo: '', puntaje: 0,
    notas: '', notas_vis: 'privado', vis: 'privado', vis_manual: false, enlaces: [],
    creado: '2026-01-01T00:00:00Z', actualizado: '2026-01-01T00:00:00Z', ...extra,
  }
}
function fr(id: string, texto: string, ejemplar: Ejemplar, extra: Partial<Frase> = {}): Frase & { ejemplar: Ejemplar } {
  return { id, usuario_id: 'u', ejemplar_id: ejemplar.id, texto, pagina: null, nota: '', enlace: null, vis: 'privado', creada: '2026-02-01T00:00:00Z', ejemplar, ...extra }
}

const dune = ej('1', 'Dune', 'Frank Herbert')
const ficciones = ej('2', 'Ficciones', 'Jorge Luis Borges', { notas: 'cuentos' })
// Orden de la lista: más nueva primero (f1, f2, f3).
const f1 = fr('f1', 'El miedo es el asesino de la mente', dune, { pagina: 12, nota: 'Litania', creada: '2026-03-01T00:00:00Z' })
const f2 = fr('f2', 'El tiempo es la sustancia de que estoy hecho', ficciones, { creada: '2026-02-01T00:00:00Z' })
const f3 = fr('f3', 'Un arrebato de poesía', ficciones, { nota: 'Álgebra', creada: '2026-01-01T00:00:00Z' })

// El botón flotante (en App) pide agregar por la URL; la vista lo atiende.
async function pedirAgregar() {
  act(() => { window.location.hash = '#frases?agregar=1' })
  await screen.findByRole('dialog', { name: 'Agregar frase' })
}

let azar: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  Object.values(d).forEach((f) => f.mockReset())
  d.listarEjemplares.mockResolvedValue([dune, ficciones])
  c.estadoFrases.mockReset().mockResolvedValue([])
  azar = vi.spyOn(Math, 'random')
})
afterEach(() => azar.mockRestore())

async function abrir(frases: (Frase & { ejemplar: Ejemplar })[], libros: Ejemplar[] = [dune, ficciones]) {
  d.listarFrases.mockResolvedValue(frases)
  d.listarEjemplares.mockResolvedValue(libros)
  const u = userEvent.setup()
  render(<Frases />)
  return u
}
const tarjetaAzar = () => document.querySelector('.quote.azar') as HTMLElement
const lista = () => document.querySelector('.qlist') as HTMLElement

describe('Frases: estado vacío', () => {
  it('con libros invita a agregar una frase', async () => {
    await abrir([])
    expect(await screen.findByText('Todavía no guardaste frases')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Agregar (una )?frase/ }).length).toBeGreaterThan(0)
  })

  it('sin libros pide sumar un libro primero', async () => {
    await abrir([], [])
    expect(await screen.findByText('Primero sumá un libro')).toBeInTheDocument()
    expect(screen.getByText('Las frases se guardan dentro de cada libro, así quedan con su autor.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Agregar un libro' })).toHaveAttribute('href', '#biblioteca')
  })

  it('si falla la carga avisa', async () => {
    d.listarFrases.mockRejectedValue(new Error('x'))
    render(<Frases />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar tus frases')
  })
})

describe('Frases: controles solo con frases', () => {
  const sinControles = () => {
    expect(screen.queryByLabelText('Buscar frases')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ Agregar frase' })).not.toBeInTheDocument()
  }

  it('sin libros no hay buscador ni botón flotante', async () => {
    await abrir([], [])
    await screen.findByText('Primero sumá un libro')
    sinControles()
  })

  it('con libros y sin frases no hay buscador ni botón flotante; sí «Agregar una frase»', async () => {
    await abrir([])
    expect(await screen.findByRole('button', { name: 'Agregar una frase' })).toBeInTheDocument()
    sinControles()
  })

  it('con frases hay buscador y el botón abre el formulario', async () => {
    const u = await abrir([f1])
    expect(await screen.findByLabelText('Buscar frases')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: '+ Agregar frase' }))
    expect(await screen.findByRole('dialog', { name: 'Agregar frase' })).toBeInTheDocument()
  })

  it('mientras carga no hay buscador ni botón flotante', async () => {
    d.listarFrases.mockReturnValue(new Promise(() => {}))
    render(<Frases />)
    expect(await screen.findByRole('status')).toHaveTextContent('Cargando tus frases')
    sinControles()
  })

  it('si falla la carga no hay buscador ni botón flotante', async () => {
    d.listarFrases.mockRejectedValue(new Error('red'))
    render(<Frases />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar tus frases')
    sinControles()
  })
})

describe('Frases: una al azar', () => {
  it('muestra "Una de tus frases" con una de la lista', async () => {
    azar.mockReturnValue(0.5) // 3 frases -> índice 1
    await abrir([f1, f2, f3])
    await screen.findByText('Una de tus frases')
    expect(within(tarjetaAzar()).getByText(f2.texto)).toBeInTheDocument()
    expect(within(tarjetaAzar()).getByText(/Jorge Luis Borges/)).toBeInTheDocument()
  })

  it('"Mostrar otra" nunca repite la actual', async () => {
    azar.mockReturnValue(0) // siempre el primero de las candidatas
    const u = await abrir([f1, f2, f3])
    await screen.findByText('Una de tus frases')
    expect(within(tarjetaAzar()).getByText(f1.texto)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Mostrar otra' }))
    expect(within(tarjetaAzar()).getByText(f2.texto)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Mostrar otra' }))
    expect(within(tarjetaAzar()).getByText(f1.texto)).toBeInTheDocument()
    // Con el azar en el último de las candidatas tampoco repite.
    azar.mockReturnValue(0.999)
    await u.click(screen.getByRole('button', { name: 'Mostrar otra' }))
    expect(within(tarjetaAzar()).getByText(f3.texto)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Mostrar otra' }))
    expect(within(tarjetaAzar()).queryByText(f3.texto)).toBeNull()
  })

  it('con una sola frase no hay "Mostrar otra"', async () => {
    await abrir([f1])
    await screen.findByText('Una de tus frases')
    expect(screen.queryByRole('button', { name: 'Mostrar otra' })).toBeNull()
  })
})

describe('Frases: búsqueda', () => {
  async function buscar(texto: string) {
    const u = await abrir([f1, f2, f3])
    await screen.findByText('Una de tus frases')
    await u.type(screen.getByLabelText('Buscar frases'), texto)
    return u
  }
  const visibles = () => Array.from(lista()?.querySelectorAll('blockquote') ?? []).map((b) => b.textContent)

  it('encuentra por texto', async () => {
    await buscar('miedo')
    expect(visibles()).toEqual([f1.texto])
  })
  it('encuentra por título', async () => {
    await buscar('ficciones')
    expect(visibles()).toEqual([f2.texto, f3.texto])
  })
  it('encuentra por autor', async () => {
    await buscar('herbert')
    expect(visibles()).toEqual([f1.texto])
  })
  it('encuentra por nota', async () => {
    await buscar('litania')
    expect(visibles()).toEqual([f1.texto])
  })
  it('ignora mayúsculas y tildes', async () => {
    await buscar('ALGEBRA')
    expect(visibles()).toEqual([f3.texto])
  })
  it('sin coincidencias lo dice', async () => {
    await buscar('zzzz')
    expect(screen.getByText('Ninguna frase coincide')).toBeInTheDocument()
    expect(screen.getByText('Probá con otra palabra, el título o el autor.')).toBeInTheDocument()
  })
})

describe('Frases: tarjetas', () => {
  it('muestra autor, título y página', async () => {
    await abrir([f1])
    await screen.findByText('Una de tus frases')
    const t = within(lista()).getByText(f1.texto).closest('article')!
    expect(t).toHaveTextContent('Frank Herbert, Dune · pág. 12')
    expect(t).toHaveTextContent('Litania')
  })

  it('una frase sin autor dice "Autor sin indicar"', async () => {
    await abrir([fr('x', 'Hola', ej('9', 'Anónimo', ''))])
    await screen.findByText('Una de tus frases')
    expect(within(lista()).getByText('Autor sin indicar')).toBeInTheDocument()
  })

  it('una frase con link muestra la tarjeta del enlace', async () => {
    await abrir([fr('f9', 'Con link', dune, { enlace: { url: 'https://ejemplo.test/nota', titulo: 'Una nota' } })])
    await screen.findByText('Una de tus frases')
    const t = within(lista()).getByText('Con link').closest('article')!
    const a = within(t).getByRole('link', { name: /Una nota/ })
    expect(a).toHaveAttribute('href', 'https://ejemplo.test/nota')
  })

  it('"Copiar" copia «texto» — Autor, Título y avisa', async () => {
    const u = await abrir([f1])
    const escribir = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    await screen.findByText('Una de tus frases')
    await u.click(within(lista()).getByRole('button', { name: 'Copiar' }))
    expect(escribir).toHaveBeenCalledWith('«El miedo es el asesino de la mente» — Frank Herbert, Dune')
    expect(await screen.findByText('Frase copiada')).toBeInTheDocument()
  })

  it('sin autor copia solo el título', async () => {
    const u = await abrir([fr('x', 'Hola', ej('9', 'Anónimo', ''))])
    const escribir = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    await screen.findByText('Una de tus frases')
    await u.click(within(lista()).getByRole('button', { name: 'Copiar' }))
    expect(escribir).toHaveBeenCalledWith('«Hola» — Anónimo')
  })

  it('si no se puede copiar avisa', async () => {
    const u = await abrir([f1])
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('no'))
    await screen.findByText('Una de tus frases')
    await u.click(within(lista()).getByRole('button', { name: 'Copiar' }))
    expect(await screen.findByText('No se pudo copiar')).toBeInTheDocument()
  })

  it('cambiar la visibilidad actualiza la frase', async () => {
    d.actualizarFrase.mockImplementation(async (_id: string, c: Partial<Frase>) => ({ ...f1, ...c }))
    const u = await abrir([f1])
    await screen.findByText('Una de tus frases')
    const t = within(lista()).getByText(f1.texto).closest('article')!
    await u.selectOptions(within(t).getByLabelText('Quién ve esta frase'), 'todos')
    expect(d.actualizarFrase).toHaveBeenCalledWith('f1', { vis: 'todos' })
    await waitFor(() => expect(within(t).getByLabelText('Quién ve esta frase')).toHaveValue('todos'))
  })

  it('si falla el cambio de visibilidad avisa y deja el valor anterior', async () => {
    d.actualizarFrase.mockRejectedValue(new Error('x'))
    const u = await abrir([f1])
    await screen.findByText('Una de tus frases')
    const t = within(lista()).getByText(f1.texto).closest('article')!
    await u.selectOptions(within(t).getByLabelText('Quién ve esta frase'), 'todos')
    expect(await screen.findByText(/No se pudo guardar/)).toBeInTheDocument()
    expect(within(t).getByLabelText('Quién ve esta frase')).toHaveValue('privado')
  })
})

describe('Frases: borrar', () => {
  it('muestra un aviso con "Deshacer" que restaura y recarga', async () => {
    const restaurar = vi.fn().mockResolvedValue(undefined)
    d.borrarFrase.mockResolvedValue(restaurar)
    const u = await abrir([f1, f2])
    await screen.findByText('Una de tus frases')
    const t = within(lista()).getByText(f1.texto).closest('article')!
    await u.click(within(t).getByRole('button', { name: 'Eliminar frase' }))
    expect(d.borrarFrase).toHaveBeenCalledWith('f1')
    expect(await screen.findByText('Se eliminó la frase.')).toBeInTheDocument()
    expect(within(lista()).queryByText(f1.texto)).toBeNull()
    d.listarFrases.mockClear()
    await u.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(restaurar).toHaveBeenCalled()
    await waitFor(() => expect(d.listarFrases).toHaveBeenCalled())
  })

  it('si falla el borrado avisa y la frase sigue', async () => {
    d.borrarFrase.mockRejectedValue(new Error('x'))
    const u = await abrir([f1])
    await screen.findByText('Una de tus frases')
    await u.click(within(lista()).getByRole('button', { name: 'Eliminar frase' }))
    expect(await screen.findByText('No se pudo eliminar la frase. Probá de nuevo.')).toBeInTheDocument()
    expect(within(lista()).getByText(f1.texto)).toBeInTheDocument()
  })
})

describe('Frases: agregar y editar', () => {
  it('sin texto muestra "Escribí la frase." y no guarda', async () => {
    const u = await abrir([f1])
    await screen.findByText('Una de tus frases')
    await pedirAgregar()
    await u.click(screen.getByRole('button', { name: 'Guardar frase' }))
    expect(screen.getByText('Escribí la frase.')).toBeInTheDocument()
    expect(d.agregarFrase).not.toHaveBeenCalled()
  })

  it('página inválida no guarda', async () => {
    const u = await abrir([f1])
    await screen.findByText('Una de tus frases')
    await pedirAgregar()
    await u.type(screen.getByLabelText('Frase'), 'Hola')
    await u.type(screen.getByLabelText('Página'), '0')
    await u.click(screen.getByRole('button', { name: 'Guardar frase' }))
    expect(screen.getByText('La página tiene que ser un número entero desde 1.')).toBeInTheDocument()
    expect(d.agregarFrase).not.toHaveBeenCalled()
  })

  it('guarda sin mandar vis y muestra la vis que devolvió la base', async () => {
    d.agregarFrase.mockImplementation(async (x: Record<string, unknown>) => ({ ...x, id: 'nueva', usuario_id: 'u', vis: 'todos', creada: '2026-04-01T00:00:00Z' }))
    const u = await abrir([f1])
    await screen.findByText('Una de tus frases')
    await pedirAgregar()
    await u.selectOptions(screen.getByLabelText('Libro'), '2')
    await u.type(screen.getByLabelText('Frase'), '  Nueva frase  ')
    await u.type(screen.getByLabelText('Página'), '7')
    await u.type(screen.getByLabelText('Tu comentario'), 'linda')
    await u.click(screen.getByRole('button', { name: 'Guardar frase' }))
    expect(d.agregarFrase).toHaveBeenCalledWith({ ejemplar_id: '2', texto: 'Nueva frase', pagina: 7, nota: 'linda', enlace: null })
    expect(await screen.findByText('Se guardó la frase.')).toBeInTheDocument()
    const t = within(lista()).getByText('Nueva frase').closest('article')!
    expect(t).toHaveTextContent('Jorge Luis Borges, Ficciones · pág. 7')
    expect(within(t).getByLabelText('Quién ve esta frase')).toHaveValue('todos')
  })

  it('si falla el guardado conserva lo escrito y avisa', async () => {
    d.agregarFrase.mockRejectedValue(new Error('x'))
    const u = await abrir([f1])
    await screen.findByText('Una de tus frases')
    await pedirAgregar()
    await u.type(screen.getByLabelText('Frase'), 'No se pierde')
    await u.click(screen.getByRole('button', { name: 'Guardar frase' }))
    expect(await screen.findByText('No se pudo guardar la frase. Probá de nuevo.')).toBeInTheDocument()
    expect(screen.getByLabelText('Frase')).toHaveValue('No se pierde')
  })

  it('editar precarga y guarda los cambios', async () => {
    d.actualizarFrase.mockImplementation(async (_id: string, c: Partial<Frase>) => ({ ...f1, ...c }))
    const u = await abrir([f1])
    await screen.findByText('Una de tus frases')
    const t = within(lista()).getByText(f1.texto).closest('article')!
    await u.click(within(t).getByRole('button', { name: 'Editar frase' }))
    const campo = screen.getByLabelText('Frase')
    expect(campo).toHaveValue(f1.texto)
    expect(screen.getByLabelText('Página')).toHaveValue(12)
    await u.clear(campo)
    await u.type(campo, 'Cambiada')
    await u.click(screen.getByRole('button', { name: 'Guardar frase' }))
    expect(d.actualizarFrase).toHaveBeenCalledWith('f1', { texto: 'Cambiada', pagina: 12, nota: 'Litania', enlace: null })
    expect(await screen.findByText('Se guardó la frase.')).toBeInTheDocument()
  })
})

describe('Frases: Ver libro', () => {
  it('cada tarjeta (también la de arriba) lleva a la biblioteca con ese libro abierto', async () => {
    azar.mockReturnValue(0) // la de arriba es f1
    await abrir([f1, f2])
    await screen.findByText('Una de tus frases')
    const enlaces = screen.getAllByRole('link', { name: 'Ver libro' })
    expect(enlaces).toHaveLength(3) // azar + 2 tarjetas
    expect(within(tarjetaAzar()).getByRole('link', { name: 'Ver libro' })).toHaveAttribute('href', '#biblioteca?libro=1')
    expect(within(lista().querySelectorAll('article')[1] as HTMLElement).getByRole('link', { name: 'Ver libro' })).toHaveAttribute('href', '#biblioteca?libro=2')
  })

  it('el pedido de agregar se atiende una sola vez y limpia la URL', async () => {
    await abrir([f1])
    await screen.findByText('Una de tus frases')
    act(() => { window.location.hash = '#frases?agregar=1' })
    expect(await screen.findByRole('dialog', { name: 'Agregar frase' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#frases')
  })
})

it('solo las frases compartidas tienen charla, con cuántos comentarios y a cuántos les llegó', async () => {
  c.estadoFrases.mockResolvedValue([{ id: 'f2', comentarios: 3, me_llego: false, llegaron: 1 }])
  await abrir([f1, { ...f2, vis: 'amigos' }])
  await screen.findAllByText(f1.texto)
  expect(await screen.findByRole('link', { name: 'Comentarios (3)' })).toHaveAttribute('href', '#frase?id=f2')
  expect(within(lista()).getByRole('link', { name: 'Le llegó a 1 persona' })).toBeInTheDocument()
  expect(c.estadoFrases).toHaveBeenLastCalledWith(['f2'])
  expect(within(lista()).getAllByRole('link', { name: /Comentarios|Le llegó/ })).toHaveLength(2)
})
