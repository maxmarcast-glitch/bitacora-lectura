import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import type { Ejemplar, Lector, Relacion } from '../src/lib/tipos'

const l = vi.hoisted(() => ({
  CAMBIO_AMIGOS: 'bitacora:amigos', verLector: vi.fn(), ejemplaresDe: vi.fn(), frasesDe: vi.fn(), pedirAmistad: vi.fn(),
  responderAmistad: vi.fn(), cancelarPedido: vi.fn(), quitarAmistad: vi.fn(), bloquear: vi.fn(), reportar: vi.fn(),
}))
const d = vi.hoisted(() => ({ sumarLibroDeOtro: vi.fn(), YaEnBiblioteca: class YaEnBiblioteca extends Error {} }))
vi.mock('../src/lib/lectores', () => l)
vi.mock('../src/lib/datos', () => d)

import PerfilLector from '../src/vistas/PerfilLector'

const bea = (relacion: Relacion): Lector => ({ id: 'u2', nombre: 'Bea', foto_url: null, bio: 'Leo policiales', relacion, leyendo: [] })
const ejemplar = (id: string, titulo: string, extra: Partial<Ejemplar> = {}) => ({
  id, usuario_id: 'u2', libro_id: 'l' + id, libro: { id: 'l' + id, titulo, autor: 'Autora', paginas: 300, tapa_url: null, sinopsis: null },
  estado: 'leido', formato: '', genero: '', paginas: 300, pagina_actual: 0, inicio: null, fin: null, motivo: '', puntaje: 4,
  notas: '', notas_vis: 'privado', vis: 'amigos', vis_manual: false, enlaces: [], ...extra,
}) as unknown as Ejemplar
const emma = ejemplar('1', 'Emma', { motivo: 'Me lo prestaron', notas: 'Gran final', enlaces: [{ url: 'https://a.test/x', titulo: 'Reseña' }, { url: 'javascript:alert(1)', titulo: 'Trampa' }] })
const dune = ejemplar('2', 'Dune', { estado: 'leyendo', pagina_actual: 30 })
const frase = { id: 'f1', usuario_id: 'u2', ejemplar_id: '1', texto: 'Una frase de Emma', pagina: 12, nota: 'Me hizo reír', enlace: null, vis: 'amigos', creada: 'x', ejemplar: emma }

beforeEach(() => {
  Object.values(l).forEach((f) => { if (typeof f === 'function') f.mockReset() })
  d.sumarLibroDeOtro.mockReset()
  l.verLector.mockResolvedValue(bea('amigo'))
  l.ejemplaresDe.mockResolvedValue([dune, emma])
  l.frasesDe.mockResolvedValue([frase])
  window.location.hash = '#lector?id=u2'
})

const montar = (id = 'u2') => render(<PerfilLector id={id} miId="u1" />)
async function abrirMenu(opcion: string) {
  await userEvent.click(await screen.findByRole('button', { name: 'Más opciones' }))
  await userEvent.click(screen.getByRole('button', { name: opcion }))
}

describe('Perfil de otro lector', () => {
  it('muestra quién es, qué lee, sus libros y sus frases', async () => {
    montar()
    expect(await screen.findByRole('heading', { name: 'Bea' })).toBeInTheDocument()
    expect(screen.getByText('Leo policiales')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Leyendo ahora' })).getByText('Dune')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Libros' })).getByText('Emma')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Frases' })).getByText('Una frase de Emma')).toBeInTheDocument()
  })

  it('el detalle de un libro es solo para leer y descarta links que no son web', async () => {
    montar()
    await userEvent.click(await screen.findByRole('button', { name: /Emma/ }))
    const modal = screen.getByRole('dialog', { name: 'Emma' })
    for (const t of [/Me lo prestaron/, 'Gran final', 'Una frase de Emma']) expect(within(modal).getByText(t)).toBeInTheDocument()
    expect(modal.querySelectorAll('input, textarea, select')).toHaveLength(0)
    expect(within(modal).getAllByRole('button').map((b) => b.textContent)).toEqual(['Me llegó', 'Sumar a Por leer', 'Cerrar'])
    expect(within(modal).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['https://a.test/x', expect.stringMatching(/^#frase\?id=/)])
  })

  it('sumar un libro, y uno que ya está', async () => {
    montar()
    await userEvent.click(await screen.findByRole('button', { name: /Emma/ }))
    d.sumarLibroDeOtro.mockResolvedValueOnce({})
    await userEvent.click(screen.getByRole('button', { name: 'Sumar a Por leer' }))
    expect(d.sumarLibroDeOtro).toHaveBeenCalledWith(emma)
    expect(await screen.findByText('Se sumó a tu biblioteca.')).toBeInTheDocument()
    d.sumarLibroDeOtro.mockRejectedValueOnce(new d.YaEnBiblioteca())
    await userEvent.click(screen.getByRole('button', { name: 'Sumar a Por leer' }))
    expect(await screen.findByText('Ese libro ya está en tu biblioteca.')).toBeInTheDocument()
  })

  it('sin nada compartido lo dice', async () => {
    l.ejemplaresDe.mockResolvedValue([]); l.frasesDe.mockResolvedValue([])
    montar()
    expect(await screen.findByText('Todavía no compartió nada con vos.')).toBeInTheDocument()
  })

  it('sin id, o si no existe o no se puede ver, lo dice', async () => {
    const { unmount } = montar('')
    expect(await screen.findByText('No encontramos a esta persona.')).toBeInTheDocument()
    expect(l.verLector).not.toHaveBeenCalled()
    unmount()
    l.verLector.mockResolvedValue(null)
    montar()
    expect(await screen.findByText('No encontramos a esta persona.')).toBeInTheDocument()
  })

  it('mi propio id lleva a mi biblioteca', async () => {
    montar('u1')
    await waitFor(() => expect(window.location.hash).toBe('#biblioteca'))
  })

  it('si falla la carga, deja probar de nuevo', async () => {
    l.verLector.mockRejectedValueOnce(new Error('x'))
    montar()
    await userEvent.click(await screen.findByRole('button', { name: 'Probá de nuevo' }))
    expect(await screen.findByRole('heading', { name: 'Bea' })).toBeInTheDocument()
  })

  it('eliminar pide confirmación; cancelar no hace nada; al confirmar se recargan sus libros', async () => {
    montar()
    await abrirMenu('Eliminar amigo')
    expect(screen.getByText('¿Eliminar a Bea de tus amigos? Para volver a serlo, hay que pedirlo de nuevo.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(l.quitarAmistad).not.toHaveBeenCalled()
    await abrirMenu('Eliminar amigo')
    l.quitarAmistad.mockResolvedValue('ninguna')
    l.verLector.mockResolvedValue(bea('ninguna')); l.ejemplaresDe.mockResolvedValue([]); l.frasesDe.mockResolvedValue([])
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByRole('button', { name: 'Agregar a Bea' })).toBeInTheDocument()
    expect(await screen.findByText('Todavía no compartió nada con vos.')).toBeInTheDocument()
  })

  it('quien no es amigo no tiene «Eliminar amigo», y al aceptar aparece lo que comparte', async () => {
    l.verLector.mockResolvedValueOnce(bea('recibida')); l.ejemplaresDe.mockResolvedValueOnce([]); l.frasesDe.mockResolvedValueOnce([])
    l.responderAmistad.mockResolvedValue('amigo')
    montar()
    await userEvent.click(await screen.findByRole('button', { name: 'Más opciones' }))
    expect(screen.queryByRole('button', { name: 'Eliminar amigo' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Aceptar a Bea' }))
    expect(within(await screen.findByRole('region', { name: 'Libros' })).getByText('Emma')).toBeInTheDocument()
  })

  it('si al aceptar falla la recarga, no dice que no compartió nada: deja probar de nuevo', async () => {
    l.verLector.mockResolvedValueOnce(bea('recibida')); l.ejemplaresDe.mockResolvedValueOnce([]); l.frasesDe.mockResolvedValueOnce([])
    l.responderAmistad.mockResolvedValue('amigo')
    montar()
    const aceptar = await screen.findByRole('button', { name: 'Aceptar a Bea' })
    l.verLector.mockRejectedValueOnce(new Error('x'))
    await userEvent.click(aceptar)
    const reintentar = await screen.findByRole('button', { name: 'Probá de nuevo' })
    expect(screen.queryByText('Todavía no compartió nada con vos.')).toBeNull()
    await userEvent.click(reintentar)
    expect(await screen.findByRole('region', { name: 'Libros' })).toBeInTheDocument()
  })

  it('un link con un título que no es texto no rompe la pantalla', async () => {
    l.ejemplaresDe.mockResolvedValue([ejemplar('1', 'Emma', { enlaces: [{ url: 'https://a.test/x', titulo: {} as string }] })])
    montar()
    await userEvent.click(await screen.findByRole('button', { name: /Emma/ }))
    expect(within(screen.getByRole('dialog')).getByRole('link', { name: /a\.test/ })).toBeInTheDocument()
  })

  it('bloquear pide confirmación y vuelve a Amigos; si falla, se queda y avisa', async () => {
    montar()
    await abrirMenu('Bloquear')
    expect(screen.getByText('¿Bloquear a Bea? Dejan de verse los dos y se termina la amistad.')).toBeInTheDocument()
    const si = within(screen.getByRole('dialog')).getByRole('button', { name: 'Bloquear' })
    l.bloquear.mockRejectedValueOnce(new Error('x'))
    await userEvent.click(si)
    expect(await screen.findByText('No se pudo. Probá de nuevo.')).toBeInTheDocument()
    expect(window.location.hash).toBe('#lector?id=u2')
    l.bloquear.mockResolvedValue(undefined)
    await userEvent.click(si)
    await waitFor(() => expect(window.location.hash).toBe('#amigos'))
    expect(l.bloquear).toHaveBeenLastCalledWith('u2')
  })

  it('reportar manda el motivo y el texto', async () => {
    l.reportar.mockResolvedValue(undefined)
    montar()
    await abrirMenu('Reportar')
    await userEvent.click(screen.getByRole('radio', { name: 'Se hace pasar por otra persona' }))
    await userEvent.type(screen.getByLabelText('Contanos más (opcional)'), 'No es Bea')
    await userEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }))
    expect(l.reportar).toHaveBeenCalledWith('u2', 'suplantacion', 'No es Bea')
    expect(await screen.findByText('Gracias. Lo vamos a revisar.')).toBeInTheDocument()
  })

  it('cambiar de persona no mezcla datos', async () => {
    let vieja!: (x: Lector) => void
    l.verLector.mockImplementation((id: string) => id === 'u2' ? new Promise((r) => { vieja = r }) : Promise.resolve({ ...bea('amigo'), id, nombre: 'Caro' }))
    const { rerender } = montar()
    rerender(<PerfilLector id="u3" miId="u1" />)
    expect(await screen.findByRole('heading', { name: 'Caro' })).toBeInTheDocument()
    await act(async () => vieja(bea('amigo')))
    expect(screen.queryByRole('heading', { name: 'Bea' })).toBeNull()
  })
})

it('«Me llegó» marcado en el perfil también sale marcado al abrir el libro', async () => {
  l.ejemplaresDe.mockResolvedValue([ejemplar('1', 'Emma')])
  l.frasesDe.mockResolvedValue([{ id: 'f1', ejemplar_id: '1', texto: 'Una frase de Emma', pagina: null, nota: '', enlace: null, vis: 'todos', creada: '2026-01-01', ejemplar: ejemplar('1', 'Emma') }])
  montar()
  await userEvent.click(await screen.findByRole('button', { name: 'Me llegó' }))
  await userEvent.click(screen.getAllByRole('button', { name: /Emma/ })[0])
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Me llegó' })).toHaveAttribute('aria-pressed', 'true')
})
