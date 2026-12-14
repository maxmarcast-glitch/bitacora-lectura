import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const d = vi.hoisted(() => {
  class YaEnBiblioteca extends Error {
    ejemplarId: string
    constructor(id: string) { super('Ya está en la biblioteca'); this.ejemplarId = id }
  }
  return {
    YaEnBiblioteca,
    asegurarLibro: vi.fn(), agregarEjemplar: vi.fn(), crearLibroManual: vi.fn(),
    actualizarEjemplar: vi.fn(), actualizarLibroManual: vi.fn(),
  }
})
const b = vi.hoisted(() => ({ buscarLibros: vi.fn() }))
vi.mock('../src/lib/datos', () => d)
vi.mock('../src/lib/busqueda', () => b)

import FormLibro from '../src/vistas/FormLibro'
import type { CandidatoLibro, Ejemplar } from '../src/lib/tipos'

const rayuela: CandidatoLibro = {
  fuente: 'google', fuente_id: 'g1', isbn: '9788432221552', titulo: 'Rayuela', autor: 'Julio Cortázar',
  paginas: 635, tapa_url: 'https://books.google.com/t.jpg', sinopsis: 'Una novela que se puede leer de varias maneras.',
}
const larga: CandidatoLibro = { ...rayuela, fuente_id: 'g2', titulo: 'Rayuela larga', sinopsis: 'Texto largo. '.repeat(40) }
const ol: CandidatoLibro = { fuente: 'openlibrary', fuente_id: 'OL1W', isbn: null, titulo: 'Rayuela OL', autor: 'Cortázar', paginas: null, tapa_url: null, sinopsis: null }

const props = () => ({
  estadoInicial: 'porleer' as const, generos: [], onCancelar: vi.fn(), onGuardado: vi.fn(), onYaEstaba: vi.fn(),
})

beforeEach(() => {
  Object.values(d).forEach((f) => { if (typeof f === 'function' && 'mockReset' in f) (f as ReturnType<typeof vi.fn>).mockReset() })
  b.buscarLibros.mockReset()
  b.buscarLibros.mockResolvedValue({ candidatos: [], fallaron: [] })
})
afterEach(() => { vi.useRealTimers() })

async function buscar(u: ReturnType<typeof userEvent.setup>, texto: string) {
  await u.type(screen.getByRole('searchbox', { name: /buscar/i }), texto)
}

describe('Agregar libro: búsqueda', () => {
  it('el alta empieza por la búsqueda, no por el formulario manual', () => {
    render(<FormLibro {...props()} />)
    expect(screen.getByRole('searchbox', { name: /buscar/i })).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Título/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cargalo a mano' })).toBeInTheDocument()
  })

  it('espera 400 ms desde la última tecla y busca una sola vez', () => {
    vi.useFakeTimers()
    render(<FormLibro {...props()} />)
    const caja = screen.getByRole('searchbox', { name: /buscar/i })
    fireEvent.change(caja, { target: { value: 'Ra' } })
    act(() => { vi.advanceTimersByTime(300) })
    fireEvent.change(caja, { target: { value: 'Rayuela' } })
    act(() => { vi.advanceTimersByTime(399) })
    expect(b.buscarLibros).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(b.buscarLibros).toHaveBeenCalledTimes(1)
    expect(b.buscarLibros.mock.calls[0][0]).toBe('Rayuela')
  })

  it('cancela la búsqueda anterior con su AbortController', () => {
    vi.useFakeTimers()
    b.buscarLibros.mockReturnValue(new Promise(() => {}))
    render(<FormLibro {...props()} />)
    const caja = screen.getByRole('searchbox', { name: /buscar/i })
    fireEvent.change(caja, { target: { value: 'Ray' } })
    act(() => { vi.advanceTimersByTime(400) })
    const primera = b.buscarLibros.mock.calls[0][1] as AbortSignal
    expect(primera.aborted).toBe(false)
    fireEvent.change(caja, { target: { value: 'Rayu' } })
    expect(primera.aborted).toBe(true)
    act(() => { vi.advanceTimersByTime(400) })
    expect((b.buscarLibros.mock.calls[1][1] as AbortSignal).aborted).toBe(false)
  })

  it('lista los resultados con título y autor', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [rayuela, ol], fallaron: [] })
    const u = userEvent.setup()
    render(<FormLibro {...props()} />)
    await buscar(u, 'Rayuela')
    expect(await screen.findByRole('button', { name: /Rayuela.*Julio Cortázar/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Rayuela OL.*Cortázar/ })).toBeInTheDocument()
  })

  it('si hay resultados de uno solo avisa cuál buscador no respondió', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [ol], fallaron: ['google'] })
    const u = userEvent.setup()
    render(<FormLibro {...props()} />)
    await buscar(u, 'Rayuela')
    expect(await screen.findByText(/Google Books no respondió/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Rayuela OL/ })).toBeInTheDocument()
  })

  it('sin resultados (o si fallan los dos) muestra "No lo encontramos" y Cargalo a mano abre el manual con el título escrito', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [], fallaron: ['google', 'openlibrary'] })
    const u = userEvent.setup()
    render(<FormLibro {...props()} />)
    await buscar(u, 'Un libro inventado')
    expect(await screen.findByText(/No lo encontramos\./)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Cargalo a mano' }))
    expect(screen.getByLabelText(/^Título/)).toHaveValue('Un libro inventado')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('el alta manual sigue funcionando después de "Cargalo a mano"', async () => {
    d.crearLibroManual.mockResolvedValue({ id: 'lm' })
    d.agregarEjemplar.mockResolvedValue({ id: 'e1' } as Ejemplar)
    const p = props()
    const u = userEvent.setup()
    render(<FormLibro {...p} />)
    await u.click(screen.getByRole('button', { name: 'Cargalo a mano' }))
    await u.type(screen.getByLabelText(/^Título/), 'Mío')
    await u.click(screen.getByRole('button', { name: 'Guardar libro' }))
    await waitFor(() => expect(p.onGuardado).toHaveBeenCalled())
    expect(d.crearLibroManual).toHaveBeenCalledWith(expect.objectContaining({ titulo: 'Mío' }))
  })

  it('una falla de red de la búsqueda se anuncia y no rompe la vista', async () => {
    b.buscarLibros.mockRejectedValue(new Error('boom'))
    const u = userEvent.setup()
    render(<FormLibro {...props()} />)
    await buscar(u, 'Rayuela')
    expect(await screen.findByText(/No lo encontramos\./)).toBeInTheDocument()
  })
})

describe('Agregar libro: resultados viejos', () => {
  it('al seguir escribiendo no queda "No lo encontramos" ni se precarga el título viejo', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [], fallaron: [] })
    const u = userEvent.setup()
    render(<FormLibro {...props()} />)
    await buscar(u, 'Qwx')
    expect(await screen.findByText(/No lo encontramos\./)).toBeInTheDocument()
    b.buscarLibros.mockReturnValue(new Promise(() => {}))
    await u.type(screen.getByRole('searchbox', { name: /buscar/i }), 'yz')
    expect(screen.queryByText(/No lo encontramos\./)).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Cargalo a mano' }))
    expect(screen.getByLabelText(/^Título/)).toHaveValue('Qwxyz')
  })

  it('al seguir escribiendo se esconden los resultados de la consulta anterior', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [rayuela], fallaron: [] })
    const u = userEvent.setup()
    render(<FormLibro {...props()} />)
    await buscar(u, 'Ray')
    expect(await screen.findByRole('button', { name: /Rayuela.*Julio/ })).toBeInTheDocument()
    b.buscarLibros.mockReturnValue(new Promise(() => {}))
    await u.type(screen.getByRole('searchbox', { name: /buscar/i }), 'u')
    expect(screen.queryByRole('button', { name: /Rayuela.*Julio/ })).not.toBeInTheDocument()
  })
})

describe('Agregar libro: elegir un candidato', () => {
  async function elegir(c: CandidatoLibro, p = props()) {
    b.buscarLibros.mockResolvedValue({ candidatos: [c], fallaron: [] })
    const u = userEvent.setup()
    render(<FormLibro {...p} />)
    await buscar(u, 'Rayuela')
    await u.click(await screen.findByRole('button', { name: new RegExp(c.titulo) }))
    return { u, p }
  }

  it('muestra la tapa, la sinopsis y el selector de estado', async () => {
    await elegir(rayuela)
    expect(document.querySelector('img.tapa')).toHaveAttribute('src', rayuela.tapa_url)
    expect(screen.getByText(rayuela.sinopsis!)).toBeInTheDocument()
    expect(screen.getByLabelText('Estado')).toHaveValue('porleer')
    expect(screen.getByRole('button', { name: 'Agregar a mi biblioteca' })).toBeInTheDocument()
  })

  it('sin tapa muestra el lomo y sin sinopsis no inventa texto', async () => {
    await elegir(ol)
    expect(document.querySelector('img.tapa')).toBeNull()
    expect(document.querySelector('.spine')).not.toBeNull()
    expect(screen.queryByRole('button', { name: /Ver más/ })).not.toBeInTheDocument()
  })

  it('la sinopsis larga se recorta y "Ver más" la expande', async () => {
    const { u } = await elegir(larga)
    const texto = screen.getByText(/Texto largo\./)
    expect(texto).toHaveClass('clamp')
    const ver = screen.getByRole('button', { name: 'Ver más' })
    expect(ver).toHaveAttribute('aria-expanded', 'false')
    await u.click(ver)
    expect(texto).not.toHaveClass('clamp')
    expect(screen.getByRole('button', { name: 'Ver menos' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('una sinopsis corta no tiene "Ver más"', async () => {
    await elegir(rayuela)
    expect(screen.queryByRole('button', { name: /Ver más/ })).not.toBeInTheDocument()
  })

  it('agrega: asegura el libro y crea el ejemplar con el estado elegido y las páginas del candidato', async () => {
    const ejemplar = { id: 'e1' } as Ejemplar
    d.asegurarLibro.mockResolvedValue({ id: 'L1' })
    d.agregarEjemplar.mockResolvedValue(ejemplar)
    const { u, p } = await elegir(rayuela)
    await u.selectOptions(screen.getByLabelText('Estado'), 'leyendo')
    await u.click(screen.getByRole('button', { name: 'Agregar a mi biblioteca' }))
    await waitFor(() => expect(p.onGuardado).toHaveBeenCalledWith(ejemplar))
    expect(d.asegurarLibro).toHaveBeenCalledWith(rayuela)
    expect(d.agregarEjemplar).toHaveBeenCalledWith('L1', expect.objectContaining({ estado: 'leyendo', paginas: 635 }))
  })

  it('deja corregir las páginas según la edición propia antes de agregar un libro leído', async () => {
    d.asegurarLibro.mockResolvedValue({ id: 'L1' })
    d.agregarEjemplar.mockResolvedValue({ id: 'e1' })
    const { u } = await elegir(rayuela)
    const campo = screen.getByLabelText('Páginas de tu edición')
    expect(campo).toHaveValue(635)
    await u.clear(campo)
    await u.type(campo, '736')
    await u.selectOptions(screen.getByLabelText('Estado'), 'leido')
    await u.click(screen.getByRole('button', { name: 'Agregar a mi biblioteca' }))
    await waitFor(() => expect(d.agregarEjemplar).toHaveBeenCalled())
    expect(d.agregarEjemplar.mock.calls[0][1]).toMatchObject({ estado: 'leido', paginas: 736, pagina_actual: 736 })
    expect(d.asegurarLibro).toHaveBeenCalledWith(rayuela)
  })

  it('un libro leído sin páginas avisa que no va a sumar al Resumen', async () => {
    const { u } = await elegir(ol)
    expect(screen.queryByText(/no suma en tu Resumen/)).not.toBeInTheDocument()
    await u.selectOptions(screen.getByLabelText('Estado'), 'leido')
    expect(screen.getByText(/no suma en tu Resumen/)).toBeInTheDocument()
    await u.type(screen.getByLabelText('Páginas de tu edición'), '200')
    expect(screen.queryByText(/no suma en tu Resumen/)).not.toBeInTheDocument()
  })

  it('cada resultado muestra sus páginas para reconocer la edición', async () => {
    b.buscarLibros.mockResolvedValue({ candidatos: [rayuela], fallaron: [] })
    const u = userEvent.setup()
    render(<FormLibro {...props()} />)
    await buscar(u, 'Rayuela')
    expect(await screen.findByRole('button', { name: /Rayuela.*635 páginas/ })).toBeInTheDocument()
  })

  it('sin páginas en el candidato manda paginas 0', async () => {
    d.asegurarLibro.mockResolvedValue({ id: 'L2' })
    d.agregarEjemplar.mockResolvedValue({ id: 'e2' })
    const { u } = await elegir(ol)
    await u.click(screen.getByRole('button', { name: 'Agregar a mi biblioteca' }))
    await waitFor(() => expect(d.agregarEjemplar).toHaveBeenCalled())
    expect(d.agregarEjemplar.mock.calls[0][1]).toMatchObject({ estado: 'porleer', paginas: 0 })
  })

  it('si ya estaba en la biblioteca avisa por onYaEstaba', async () => {
    d.asegurarLibro.mockResolvedValue({ id: 'L1' })
    d.agregarEjemplar.mockRejectedValue(new d.YaEnBiblioteca('e-previo'))
    const { u, p } = await elegir(rayuela)
    await u.click(screen.getByRole('button', { name: 'Agregar a mi biblioteca' }))
    await waitFor(() => expect(p.onYaEstaba).toHaveBeenCalledWith('e-previo'))
    expect(p.onGuardado).not.toHaveBeenCalled()
  })

  it('un error al guardar se muestra y deja reintentar', async () => {
    d.asegurarLibro.mockRejectedValue(new Error('rls'))
    const { u } = await elegir(rayuela)
    await u.click(screen.getByRole('button', { name: 'Agregar a mi biblioteca' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo agregar/)
    expect(screen.getByRole('button', { name: 'Agregar a mi biblioteca' })).toBeEnabled()
  })

  it('se puede volver a los resultados', async () => {
    const { u } = await elegir(rayuela)
    await u.click(screen.getByRole('button', { name: /Volver a los resultados/ }))
    expect(screen.getByRole('button', { name: /Rayuela.*Julio Cortázar/ })).toBeInTheDocument()
  })
})

describe('FormLibro en modo edición', () => {
  it('no ofrece búsqueda', () => {
    const e = {
      id: 'e', usuario_id: 'u', libro_id: 'l', estado: 'porleer', formato: '', genero: '', paginas: 0, pagina_actual: 0, inicio: null, fin: null, motivo: '',
      libro: { id: 'l', fuente: 'manual', fuente_id: null, isbn: null, titulo: 'Dune', autor: 'F', paginas: null, tapa_url: null, sinopsis: null, creado_por: 'u' },
    } as unknown as Ejemplar
    render(<FormLibro {...props()} ejemplar={e} />)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/^Título/)).toHaveValue('Dune')
  })
})
