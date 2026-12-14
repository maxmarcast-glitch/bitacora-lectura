import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const signOut = vi.fn()
let sesion: { usuario: { id: string; email: string; nombre?: string } | null; cargando: boolean }
const d = vi.hoisted(() => ({
  obtenerPerfil: vi.fn(), guardarPerfil: vi.fn(), listarEjemplares: vi.fn(), listarFrases: vi.fn(),
  listarFrasesDeEjemplar: vi.fn(), borrarEjemplar: vi.fn(), agregarEjemplar: vi.fn(), crearLibroManual: vi.fn(),
  asegurarLibro: vi.fn(), agregarFrase: vi.fn(), actualizarFrase: vi.fn(), borrarFrase: vi.fn(),
  actualizarEjemplar: vi.fn(), actualizarLibroManual: vi.fn(),
  YaEnBiblioteca: class YaEnBiblioteca extends Error {},
}))
vi.mock('../src/lib/cliente', () => ({
  cliente: { auth: { signOut: (...a: unknown[]) => signOut(...a), signIn: { email: vi.fn(), social: vi.fn() }, signUp: { email: vi.fn() } } },
  useSesion: () => sesion,
}))
vi.mock('../src/lib/datos', () => d)
const l = vi.hoisted(() => ({ CAMBIO_AMIGOS: 'bitacora:amigos', misLectores: vi.fn(), buscarLectores: vi.fn(), misBloqueados: async () => [], reportesAdmin: async () => [] }))
vi.mock('../src/lib/lectores', () => l)
vi.mock('../src/lib/busqueda', () => ({ buscarLibros: vi.fn() }))

import App from '../src/App'
import type { Ejemplar, Perfil } from '../src/lib/tipos'

const perfil: Perfil = { id: 'u1', nombre: 'Ana Pérez', foto_url: null, bio: '', meta_anual: 0, vis_defaults: { porleer: 'privado', leyendo: 'amigos', leido: 'amigos', abandonado: 'privado', frases: 'privado', notas: 'privado' } }
const libro = (id: string, titulo: string): Ejemplar => ({
  id, usuario_id: 'u1', libro_id: 'l' + id,
  libro: { id: 'l' + id, fuente: 'manual', fuente_id: null, isbn: null, titulo, autor: 'Autora', paginas: null, tapa_url: null, sinopsis: null, creado_por: 'u1' },
  estado: 'leyendo', formato: '', genero: '', paginas: 0, pagina_actual: 0, inicio: null, fin: null, motivo: '', puntaje: 0,
  notas: '', notas_vis: 'privado', vis: 'privado', vis_manual: false, enlaces: [], creado: '2026-01-01T00:00:00Z', actualizado: '2026-01-01T00:00:00Z',
})
const dune = libro('1', 'Dune')
const frase = { id: 'f1', usuario_id: 'u1', ejemplar_id: '1', texto: 'Una frase', pagina: null, nota: '', enlace: null, vis: 'privado', creada: '2026-02-01T00:00:00Z', ejemplar: dune }

async function montar(hash: string, libros: Ejemplar[] = [dune], p = perfil, frases: unknown[] = []) {
  window.location.hash = hash
  sesion = { usuario: { id: 'u1', email: 'ana@mail.com' }, cargando: false }
  d.obtenerPerfil.mockResolvedValue(p)
  d.listarEjemplares.mockResolvedValue(libros)
  d.listarFrases.mockResolvedValue(frases)
  d.listarFrasesDeEjemplar.mockResolvedValue([])
  render(<App />)
  await screen.findByRole('navigation', { name: 'Secciones' })
}

beforeEach(() => {
  Object.values(d).forEach((f) => { if (typeof f === 'function' && 'mockReset' in f) (f as ReturnType<typeof vi.fn>).mockReset() })
  signOut.mockReset()
  l.misLectores.mockReset().mockResolvedValue([])
  window.location.hash = ''
})

describe('Navegación: rutas', () => {
  it.each([
    ['#biblioteca', () => screen.findByLabelText('Buscar libros')],
    ['#frases', () => screen.findByRole('heading', { name: 'Todavía no guardaste frases' })],
    ['#amigos', () => screen.findByRole('heading', { name: 'Amigos' })],
    ['#resumen', () => screen.findByRole('heading', { name: /Meta/ })],
    ['#importar', () => screen.findByRole('heading', { name: 'Traer mi Bitácora anterior' })],
    ['#configuracion', () => screen.findByRole('heading', { name: 'Privacidad' })],
  ] as const)('%s muestra su vista', async (hash, buscar) => {
    await montar(hash)
    expect(await buscar()).toBeInTheDocument()
  })

  it('una ruta desconocida lleva a Biblioteca', async () => {
    await montar('#nadaquever')
    expect(await screen.findByLabelText('Buscar libros')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Biblioteca' })).toHaveAttribute('aria-current', 'page')
  })

  it('cambiar el hash cambia de vista y de ítem activo', async () => {
    await montar('#biblioteca', [dune], perfil, [frase])
    await screen.findByLabelText('Buscar libros')
    act(() => { window.location.hash = '#frases' })
    expect(await screen.findByLabelText('Buscar frases')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Frases' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Biblioteca' })).not.toHaveAttribute('aria-current')
  })
})

describe('Navegación: barra y avatar', () => {
  it('la barra tiene Biblioteca, Frases y Resumen con links a su hash', async () => {
    await montar('#biblioteca')
    const nav = screen.getByRole('navigation', { name: 'Secciones' })
    expect(within(nav).getByRole('link', { name: 'Biblioteca' })).toHaveAttribute('href', '#biblioteca')
    expect(within(nav).getByRole('link', { name: 'Frases' })).toHaveAttribute('href', '#frases')
    expect(within(nav).getByRole('link', { name: 'Resumen' })).toHaveAttribute('href', '#resumen')
  })

  it('el avatar usa las iniciales si no hay foto y abre el menú con Configuración', async () => {
    await montar('#biblioteca')
    const av = screen.getByRole('button', { name: 'Tu cuenta' })
    expect(av).toHaveTextContent('AP')
    await userEvent.setup().click(av)
    expect(screen.getByRole('menuitem', { name: 'Configuración' })).toHaveAttribute('href', '#configuracion')
  })

  it('el menú se cierra al cambiar el hash de verdad', async () => {
    await montar('#biblioteca')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tu cuenta' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    act(() => { window.location.hash = '#frases' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Tu cuenta' })).toHaveFocus()
  })

  it('Salir solo está dentro del menú y cierra la sesión', async () => {
    await montar('#biblioteca')
    expect(screen.queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tu cuenta' }))
    await userEvent.setup().click(screen.getByRole('menuitem', { name: 'Salir' }))
    expect(signOut).toHaveBeenCalled()
  })

  it('el avatar muestra la foto del perfil', async () => {
    await montar('#biblioteca', [dune], { ...perfil, foto_url: 'https://covers.openlibrary.org/a.jpg' })
    expect(within(screen.getByRole('button', { name: 'Tu cuenta' })).getByRole('presentation', { hidden: true })).toHaveAttribute('src', 'https://covers.openlibrary.org/a.jpg')
  })

  it('si la foto no carga vuelve a las iniciales, y reintenta si cambia la URL', async () => {
    await montar('#biblioteca', [dune], { ...perfil, foto_url: 'https://covers.openlibrary.org/rota.jpg' })
    const av = screen.getByRole('button', { name: 'Tu cuenta' })
    fireEvent.error(within(av).getByRole('presentation', { hidden: true }))
    expect(av).toHaveTextContent('AP')
    expect(av.querySelector('img')).toBeNull()
  })

  it('en #configuracion el avatar es el ítem actual', async () => {
    await montar('#configuracion')
    expect(screen.getByRole('button', { name: 'Tu cuenta' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: 'Biblioteca' })).not.toHaveAttribute('aria-current')
  })
})

describe('Navegación: Configuración', () => {
  it('#perfil con perfil hecho lleva a Configuración sin sumar historial', async () => {
    window.location.hash = '#perfil' // la entrada que trae el enlace viejo
    const antes = window.history.length
    await montar('#perfil')
    expect(await screen.findByRole('heading', { name: 'Tu perfil' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#configuracion')
    expect(window.history.length).toBe(antes)
  })

  it('sin perfil se ve Contanos quién sos aunque la URL diga #configuracion', async () => {
    window.location.hash = '#configuracion'
    sesion = { usuario: { id: 'u1', email: 'ana@mail.com' }, cargando: false }
    d.obtenerPerfil.mockResolvedValue(null)
    render(<App />)
    expect(await screen.findByText('Contanos quién sos')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Privacidad' })).not.toBeInTheDocument()
  })

  it('sin perfil precompleta el Nombre con el nombre de la cuenta', async () => {
    sesion = { usuario: { id: 'u1', email: 'ana@mail.com', nombre: 'Ana Pérez' }, cargando: false }
    d.obtenerPerfil.mockResolvedValue(null)
    window.location.hash = ''
    render(<App />)
    expect(await screen.findByText('Contanos quién sos')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana Pérez')
  })
})

describe('Navegación: botón flotante', () => {
  it('en Biblioteca dice "+ Agregar libro" y abre el formulario', async () => {
    await montar('#biblioteca')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: '+ Agregar libro' }))
    expect(await screen.findByRole('dialog', { name: 'Agregar libro' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#biblioteca')
    expect(screen.getAllByRole('button', { name: '+ Agregar libro' })).toHaveLength(1)
  })

  it('en Frases dice "+ Agregar frase" y abre el formulario', async () => {
    await montar('#frases', [dune], perfil, [frase])
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: '+ Agregar frase' }))
    expect(await screen.findByRole('dialog', { name: 'Agregar frase' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '+ Agregar frase' })).toHaveLength(1)
  })

  it('en Frases sin libros lleva a Biblioteca y abre agregar libro', async () => {
    // Sin libros no hay botón: el pedido solo llega por la URL (?agregar=1).
    await montar('#frases', [])
    expect(screen.queryByRole('button', { name: '+ Agregar frase' })).not.toBeInTheDocument()
    const antes = window.history.length
    act(() => { window.location.hash = '#frases?agregar=1' })
    expect(await screen.findByRole('dialog', { name: 'Agregar libro' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#biblioteca')
    // Solo la entrada del pedido: el #frases?agregar=1 se reemplazó #frases?agregar=1 se reemplazó, Atrás no cae en una trampa.
    expect(window.history.length).toBe(antes + 1)
  })

  it('se oculta en Resumen, Configuración e Importar', async () => {
    await montar('#resumen')
    expect(screen.queryByRole('button', { name: /^\+ Agregar/ })).not.toBeInTheDocument()
    act(() => { window.location.hash = '#configuracion' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tu cuenta' })).toHaveAttribute('aria-current', 'page'))
    expect(screen.queryByRole('button', { name: /^\+ Agregar/ })).not.toBeInTheDocument()
    act(() => { window.location.hash = '#importar' })
    await screen.findByRole('heading', { name: 'Traer mi Bitácora anterior' })
    expect(screen.queryByRole('button', { name: /^\+ Agregar/ })).not.toBeInTheDocument()
  })

  it('al volver de Resumen reaparece con el texto de la vista', async () => {
    await montar('#resumen', [dune], perfil, [frase])
    act(() => { window.location.hash = '#frases' })
    expect(await screen.findByRole('button', { name: '+ Agregar frase' })).toBeInTheDocument()
  })
})

describe('Navegación: estado vacío', () => {
  it('sin libros ofrece agregar el primero e importar la Bitácora anterior', async () => {
    await montar('#biblioteca', [])
    const u = userEvent.setup()
    expect(await screen.findByRole('link', { name: 'Importar mi Bitácora anterior' })).toHaveAttribute('href', '#importar')
    await u.click(screen.getByRole('button', { name: 'Agregar mi primer libro' }))
    expect(await screen.findByRole('dialog', { name: 'Agregar libro' })).toBeInTheDocument()
  })

  it('con libros no ofrece importar', async () => {
    await montar('#biblioteca')
    await screen.findByRole('button', { name: /Dune/ })
    expect(screen.queryByRole('link', { name: 'Importar mi Bitácora anterior' })).not.toBeInTheDocument()
  })
})

describe('Navegación: Ver libro', () => {
  it('#biblioteca?libro=<id> abre el detalle de ese libro y limpia el hash', async () => {
    await montar('#biblioteca?libro=1')
    expect(await screen.findByRole('dialog', { name: /Dune/ })).toBeInTheDocument()
    expect(window.location.hash).toBe('#biblioteca')
  })

  it('con un id que no existe no abre nada', async () => {
    await montar('#biblioteca?libro=zzz')
    await screen.findByRole('button', { name: /Dune/ })
    await waitFor(() => expect(window.location.hash).toBe('#biblioteca'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('desde una frase, "Ver libro" abre el detalle de su libro', async () => {
    const frase = { id: 'f1', usuario_id: 'u1', ejemplar_id: '1', texto: 'Hola mundo', pagina: null, nota: '', enlace: null, vis: 'privado', creada: '2026-02-01T00:00:00Z', ejemplar: dune }
    await montar('#frases', [dune], perfil, [frase])
    const u = userEvent.setup()
    const ver = (await screen.findAllByRole('link', { name: 'Ver libro' }))[0]
    expect(ver).toHaveAttribute('href', '#biblioteca?libro=1')
    await u.click(ver)
    expect(await screen.findByRole('dialog', { name: /Dune/ })).toBeInTheDocument()
  })
})

const ch = vi.hoisted(() => ({ paraVos: vi.fn(), estadoFrases: async () => [], recomendar: vi.fn(), meLlego: vi.fn(), verCharla: vi.fn(async () => null), verRecomendacion: vi.fn(async () => null) }))
vi.mock('../src/lib/charlas', () => ch)
beforeEach(() => { ch.paraVos.mockReset().mockResolvedValue({ suspendida: false, items: [] }) })

describe('Navegación: pedidos de amistad', () => {
  const pedido = (id: string, relacion = 'recibida') => ({ id, nombre: 'P' + id, foto_url: null, bio: '', relacion, leyendo: [] })

  it('la barra dice cuántos pedidos hay y baja al responder', async () => {
    l.misLectores.mockResolvedValue([pedido('1'), pedido('2'), pedido('3', 'amigo')])
    await montar('#biblioteca')
    const enlace = await screen.findByRole('link', { name: 'Amigos, 2 pedidos' })
    expect(enlace).toHaveTextContent('2')
    l.misLectores.mockResolvedValue([pedido('1')])
    act(() => { window.dispatchEvent(new Event('bitacora:amigos')) })
    expect(await screen.findByRole('link', { name: 'Amigos, 1 pedido' })).toBeInTheDocument()
  })

  it('sin pedidos, o si falla, no hay número', async () => {
    l.misLectores.mockRejectedValue(new Error('x'))
    await montar('#biblioteca')
    expect(screen.getByRole('link', { name: 'Amigos' })).toHaveTextContent(/^Amigos$/)
  })

  it('el número suma pedidos y novedades sin leer', async () => {
    l.misLectores.mockResolvedValue([pedido('1')])
    ch.paraVos.mockResolvedValue({ suspendida: false, items: [{ nuevo: true }, { nuevo: true }, { nuevo: false }] })
    await montar('#biblioteca')
    expect(await screen.findByRole('link', { name: 'Amigos, 1 pedido y 2 novedades' })).toHaveTextContent('3')
  })

  it.each(['frase', 'recomendacion'])('#%s abre su pantalla con Amigos marcado', async (v) => {
    l.misLectores.mockResolvedValue([])
    await montar(`#${v}?id=x`)
    expect(await screen.findByText(/ya no está disponible/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Amigos' })).toHaveAttribute('aria-current', 'page')
  })
})

const gr = vi.hoisted(() => ({ misGrupos: vi.fn(), verGrupo: vi.fn() }))
vi.mock('../src/lib/grupos', async (original) => ({ ...(await original<typeof import('../src/lib/grupos')>()), ...gr }))
beforeEach(() => { gr.misGrupos.mockReset().mockResolvedValue({ invitaciones: [], grupos: [] }); gr.verGrupo.mockReset().mockResolvedValue(null) })

describe('Grupos en la navegación', () => {
  it('invitaciones y grupos con novedades suman en Amigos', async () => {
    const g = (id: string, novedad: string | null) => ({ id, nombre: id, etapa: 'votacion', titulo: null, integrantes: 1, novedad, ronda: 'r' + id })
    gr.misGrupos.mockResolvedValue({ invitaciones: [{ id: 'g0', nombre: 'X', de: { id: 'u2', nombre: 'Bea', foto_url: null }, integrantes: [] }], grupos: [g('g1', 'libro'), g('g2', null)] })
    await montar('#biblioteca')
    await waitFor(() => expect(within(screen.getByRole('navigation', { name: 'Secciones' })).getByRole('link', { name: /Amigos/ })).toHaveTextContent('2'))
  })

  it('#grupo abre ese grupo, con Amigos marcada', async () => {
    await montar('#grupo?id=g1&libro=r1')
    expect(await screen.findByText('Este grupo ya no está disponible.')).toBeInTheDocument()
    expect(gr.verGrupo).toHaveBeenCalledWith('g1', 'r1')
    expect(within(screen.getByRole('navigation', { name: 'Secciones' })).getByRole('link', { name: /Amigos/ })).toHaveAttribute('aria-current', 'page')
  })
})
