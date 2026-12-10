import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { vi } from 'vitest'

const getSession = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/cliente', () => ({ cliente: { auth: { getSession } } }))
const d = vi.hoisted(() => ({ actualizarEjemplar: vi.fn() }))
vi.mock('../src/lib/datos', () => d)

import Enlaces from '../src/componentes/Enlaces'
import DetalleLibro from '../src/vistas/DetalleLibro'
import { normalizarUrl, obtenerVistaPrevia } from '../src/lib/enlaces'
import type { Ejemplar, Enlace } from '../src/lib/tipos'

const fetchMock = vi.fn()
const respuesta = (cuerpo: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => cuerpo })
beforeEach(() => {
  fetchMock.mockReset()
  d.actualizarEjemplar.mockReset()
  getSession.mockReset().mockResolvedValue({ data: { session: { token: 'jwt-123' } } })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

// Pequeño contenedor con estado, como lo usa DetalleLibro.
function Caja({ inicial = [], onCambio = vi.fn(), max }: { inicial?: Enlace[]; onCambio?: (e: Enlace[]) => boolean | void | Promise<boolean | void>; max?: number }) {
  const [v, setV] = useState(inicial)
  return <Enlaces max={max} valor={v} onCambio={async (n) => { const r = await onCambio(n); if (r !== false) setV(n); return r }} />
}

describe('normalizarUrl', () => {
  it.each([
    ['https://es.wikipedia.org/wiki/Rayuela', 'https://es.wikipedia.org/wiki/Rayuela'],
    ['  http://x.com/a  ', 'http://x.com/a'],
    ['www.x.com', 'https://www.x.com/'],
    ['x.com/nota?id=1', 'https://x.com/nota?id=1'],
  ])('acepta %s', (e, s) => expect(normalizarUrl(e)).toBe(s))
  it.each(['notaurl', '', '   ', 'javascript:alert(1)', 'ftp://x.com/a', 'mailto:a@b.com', 'file:///etc/passwd', 'hola mundo.com', 'data:text/html,hi'])(
    'rechaza %j', (e) => expect(normalizarUrl(e)).toBeNull())
})

describe('obtenerVistaPrevia', () => {
  it('manda el JWT y arma el enlace con título e imagen', async () => {
    fetchMock.mockResolvedValue(respuesta({ titulo: 'T', imagen: 'https://i.test/a.png' }))
    expect(await obtenerVistaPrevia('https://x.com/a?b=1&c=2')).toEqual({ url: 'https://x.com/a?b=1&c=2', titulo: 'T', imagen: 'https://i.test/a.png' })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/vista-previa?url=https%3A%2F%2Fx.com%2Fa%3Fb%3D1%26c%3D2')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer jwt-123')
  })
  it('si falla (red, 500, sin sesión) devuelve solo la URL', async () => {
    fetchMock.mockRejectedValue(new TypeError('x'))
    expect(await obtenerVistaPrevia('https://x.com/')).toEqual({ url: 'https://x.com/' })
    fetchMock.mockResolvedValue(respuesta({}, false))
    expect(await obtenerVistaPrevia('https://x.com/')).toEqual({ url: 'https://x.com/' })
    getSession.mockResolvedValue({ data: null })
    expect(await obtenerVistaPrevia('https://x.com/')).toEqual({ url: 'https://x.com/' })
  })
})

describe('<Enlaces>', () => {
  it('pegar "notaurl" muestra "Ese link no parece válido" y no guarda ni consulta', async () => {
    const u = userEvent.setup()
    const onCambio = vi.fn()
    render(<Caja onCambio={onCambio} />)
    await u.type(screen.getByLabelText('Pegá un link'), 'notaurl')
    await u.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(screen.getByText('Ese link no parece válido')).toBeInTheDocument()
    expect(onCambio).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('agrega un link con vista previa: tarjeta con título, imagen lazy y enlace seguro', async () => {
    const u = userEvent.setup()
    const onCambio = vi.fn()
    fetchMock.mockResolvedValue(respuesta({ titulo: 'Reseña', imagen: 'https://i.test/a.png' }))
    render(<Caja onCambio={onCambio} />)
    await u.type(screen.getByLabelText('Pegá un link'), 'www.x.com/nota{Enter}')
    const a = await screen.findByRole('link', { name: /Reseña/ })
    expect(a).toHaveAttribute('href', 'https://www.x.com/nota')
    expect(a).toHaveAttribute('target', '_blank')
    expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    const img = a.querySelector('img')!
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('src', 'https://i.test/a.png')
    expect(onCambio).toHaveBeenCalledWith([{ url: 'https://www.x.com/nota', titulo: 'Reseña', imagen: 'https://i.test/a.png' }])
    expect(screen.getByLabelText('Pegá un link')).toHaveValue('')
  })

  it('un link sin vista previa se muestra con su dominio', async () => {
    const u = userEvent.setup()
    fetchMock.mockResolvedValue(respuesta({}))
    render(<Caja />)
    await u.type(screen.getByLabelText('Pegá un link'), 'https://www.sitio.com.ar/x{Enter}')
    expect(await screen.findByRole('link', { name: 'sitio.com.ar' })).toBeInTheDocument()
  })

  it('si la imagen no carga, se oculta', async () => {
    render(<Caja inicial={[{ url: 'https://x.com/', titulo: 'T', imagen: 'https://i.test/rota.png' }]} />)
    const img = document.querySelector('img')!
    fireEvent.error(img)
    expect(document.querySelector('img')).toBeNull()
    expect(screen.getByRole('link', { name: /T/ })).toBeInTheDocument()
  })

  it('agregar dos veces el mismo link no hace nada', async () => {
    const u = userEvent.setup()
    const onCambio = vi.fn()
    fetchMock.mockResolvedValue(respuesta({ titulo: 'T' }))
    render(<Caja onCambio={onCambio} />)
    const campo = screen.getByLabelText('Pegá un link')
    await u.type(campo, 'https://x.com/a{Enter}')
    await screen.findByRole('link', { name: /T/ })
    await u.type(campo, 'x.com/a{Enter}')
    await u.type(campo, 'https://x.com/a{Enter}')
    expect(onCambio).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('"Quitar link" saca la tarjeta y guarda la lista sin ella', async () => {
    const u = userEvent.setup()
    const onCambio = vi.fn()
    render(<Caja onCambio={onCambio} inicial={[{ url: 'https://a.com/', titulo: 'A' }, { url: 'https://b.com/', titulo: 'B' }]} />)
    await u.click(screen.getAllByRole('button', { name: 'Quitar link' })[0])
    expect(onCambio).toHaveBeenCalledWith([{ url: 'https://b.com/', titulo: 'B' }])
    await waitFor(() => expect(screen.queryByRole('link', { name: /A/ })).not.toBeInTheDocument())
  })

  it('con max alcanzado oculta el campo; al quitar vuelve', async () => {
    const u = userEvent.setup()
    render(<Caja max={1} inicial={[{ url: 'https://a.com/', titulo: 'A' }]} />)
    expect(screen.queryByLabelText('Pegá un link')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Quitar link' }))
    expect(await screen.findByLabelText('Pegá un link')).toBeInTheDocument()
  })

  it('si guardar falla (onCambio → false) conserva lo escrito y no agrega la tarjeta', async () => {
    const u = userEvent.setup()
    fetchMock.mockResolvedValue(respuesta({ titulo: 'T' }))
    render(<Caja onCambio={() => false} />)
    await u.type(screen.getByLabelText('Pegá un link'), 'https://x.com/a{Enter}')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar' })).toBeEnabled())
    expect(screen.getByLabelText('Pegá un link')).toHaveValue('https://x.com/a')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('<Enlaces>: seguridad y ediciones rápidas', () => {
  it('un url javascript: o una imagen data: guardados no se dibujan como link ni img', () => {
    render(<Caja inicial={[
      { url: 'javascript:alert(1)', titulo: 'Malo' },
      { url: 'data:text/html,hola', titulo: 'Malo2' },
      { url: 'https://ok.com/', titulo: 'Bueno', imagen: 'data:image/svg+xml,<svg/>' },
    ]} />)
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: /Bueno/ })).toHaveAttribute('href', 'https://ok.com/')
    expect(document.querySelector('img')).toBeNull()
  })

  it('un link guardado no válido se muestra como "Link no válido" y se puede quitar (libera el max)', async () => {
    const u = userEvent.setup()
    const onCambio = vi.fn()
    render(<Caja max={1} onCambio={onCambio} inicial={[{ url: 'javascript:alert(1)', titulo: 'Malo', imagen: 'https://i.test/a.png' }]} />)
    expect(screen.getByText('Link no válido')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(document.querySelector('img')).toBeNull()
    expect(screen.queryByLabelText('Pegá un link')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Quitar link' }))
    expect(onCambio).toHaveBeenCalledWith([])
    expect(await screen.findByLabelText('Pegá un link')).toBeInTheDocument()
  })

  it('la imagen http(s) lleva referrerpolicy no-referrer', () => {
    render(<Caja inicial={[{ url: 'https://ok.com/', titulo: 'B', imagen: 'https://i.test/a.png' }]} />)
    expect(document.querySelector('img')).toHaveAttribute('referrerpolicy', 'no-referrer')
  })

  it('obtenerVistaPrevia descarta una imagen que no es http(s)', async () => {
    fetchMock.mockResolvedValue(respuesta({ titulo: 'T', imagen: 'javascript:1' }))
    expect(await obtenerVistaPrevia('https://x.com/')).toEqual({ url: 'https://x.com/', titulo: 'T' })
  })

  it('dos Quitar seguidos terminan con ambos fuera y el último guardado sin ninguno', async () => {
    const onCambio = vi.fn(async () => { await new Promise((r) => setTimeout(r, 10)) })
    render(<Caja onCambio={onCambio} inicial={[{ url: 'https://a.com/', titulo: 'A' }, { url: 'https://b.com/', titulo: 'B' }]} />)
    const [q1, q2] = screen.getAllByRole('button', { name: 'Quitar link' })
    fireEvent.click(q1)
    fireEvent.click(q2)
    await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(2))
    expect(onCambio).toHaveBeenNthCalledWith(1, [{ url: 'https://b.com/', titulo: 'B' }])
    expect(onCambio).toHaveBeenLastCalledWith([])
    await waitFor(() => expect(screen.queryAllByRole('link')).toHaveLength(0))
  })

  it('un Quitar durante un alta pendiente termina consistente', async () => {
    let soltar!: (v: unknown) => void
    fetchMock.mockReturnValue(new Promise((r) => { soltar = r }))
    const onCambio = vi.fn()
    const u = userEvent.setup()
    render(<Caja onCambio={onCambio} inicial={[{ url: 'https://a.com/', titulo: 'A' }]} />)
    await u.type(screen.getByLabelText('Pegá un link'), 'https://x.com/n{Enter}')
    await u.click(screen.getByRole('button', { name: 'Quitar link' }))
    soltar(respuesta({ titulo: 'X' }))
    await waitFor(() => expect(onCambio).toHaveBeenCalledTimes(2))
    expect(onCambio).toHaveBeenNthCalledWith(1, [])
    expect(onCambio).toHaveBeenLastCalledWith([{ url: 'https://x.com/n', titulo: 'X' }])
  })
})

describe('DetalleLibro: sección Enlaces', () => {
  const ejemplar = (enlaces: Enlace[] = []): Ejemplar => ({
    id: 'e1', usuario_id: 'u', libro_id: 'l', libro: { id: 'l', titulo: 'Rayuela', autor: 'Cortázar' } as Ejemplar['libro'],
    estado: 'porleer', formato: '', genero: '', paginas: 0, pagina_actual: 0, inicio: null, fin: null, motivo: '', puntaje: 0,
    notas: '', notas_vis: 'privado', vis: 'privado', vis_manual: false, enlaces, creado: '', actualizado: '',
  } as Ejemplar)
  const montar = (e: Ejemplar, avisar = vi.fn(), onCambio = vi.fn()) =>
    render(<DetalleLibro ejemplar={e} onCambio={onCambio} onCerrar={vi.fn()} onEliminar={vi.fn()} onEditar={vi.fn()} avisar={avisar} />)

  it('guarda el enlace nuevo con actualizarEjemplar', async () => {
    const u = userEvent.setup()
    const guardado = ejemplar([{ url: 'https://x.com/a', titulo: 'T' }])
    d.actualizarEjemplar.mockResolvedValue(guardado)
    fetchMock.mockResolvedValue(respuesta({ titulo: 'T' }))
    const onCambio = vi.fn()
    montar(ejemplar(), vi.fn(), onCambio)
    expect(screen.getByRole('heading', { name: 'Enlaces' })).toBeInTheDocument()
    await u.type(screen.getByLabelText('Pegá un link'), 'https://x.com/a{Enter}')
    await waitFor(() => expect(d.actualizarEjemplar).toHaveBeenCalledWith('e1', { enlaces: [{ url: 'https://x.com/a', titulo: 'T' }] }))
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith(guardado))
  })

  it('si el guardado falla avisa con un toast de error y deja el texto', async () => {
    const u = userEvent.setup()
    d.actualizarEjemplar.mockRejectedValue(new Error('rls'))
    fetchMock.mockResolvedValue(respuesta({}))
    const avisar = vi.fn()
    montar(ejemplar(), avisar)
    await u.type(screen.getByLabelText('Pegá un link'), 'https://x.com/a{Enter}')
    await waitFor(() => expect(avisar).toHaveBeenCalledWith(expect.stringContaining('No se pudo guardar'), true))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar' })).toBeEnabled())
    expect(screen.getByLabelText('Pegá un link')).toHaveValue('https://x.com/a')
  })
})
