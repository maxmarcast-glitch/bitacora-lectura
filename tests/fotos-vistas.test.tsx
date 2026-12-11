import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const d = vi.hoisted(() => ({
  agregarEjemplar: vi.fn(), crearLibroManual: vi.fn(), actualizarEjemplar: vi.fn(), actualizarLibroManual: vi.fn(), guardarPerfil: vi.fn(),
  YaEnBiblioteca: class extends Error { ejemplarId = '' },
}))
const f = vi.hoisted(() => {
  class FotoIlegible extends Error {}
  class FotoPesada extends Error {}
  class SinLugarParaFotos extends Error {}
  return { FotoIlegible, FotoPesada, SinLugarParaFotos, subirFoto: vi.fn() }
})
vi.mock('../src/lib/datos', () => d)
vi.mock('../src/lib/fotos', () => f)
vi.mock('../src/lib/busqueda', () => ({ buscarLibros: vi.fn().mockResolvedValue({ candidatos: [], fallaron: [] }) }))

import FormLibro from '../src/vistas/FormLibro'
import Perfil from '../src/vistas/Perfil'
import Configuracion from '../src/vistas/Configuracion'
import CampoFoto from '../src/componentes/CampoFoto'
import type { Ejemplar, Perfil as PerfilT } from '../src/lib/tipos'

const foto = () => new File(['x'], 'tapa.heic', { type: 'image/heic' })
const props = () => ({ estadoInicial: 'porleer' as const, generos: [], onCancelar: vi.fn(), onGuardado: vi.fn() })

beforeEach(() => {
  Object.values(d).forEach((x) => { if (typeof x === 'function' && 'mockReset' in x) (x as ReturnType<typeof vi.fn>).mockReset() })
  f.subirFoto.mockReset()
})

async function abrirManual(u: ReturnType<typeof userEvent.setup>, p = props()) {
  render(<FormLibro {...p} />)
  await u.click(screen.getByRole('button', { name: 'Cargalo a mano' }))
  return p
}

describe('FormLibro: foto de la tapa', () => {
  it('la búsqueda no tiene el campo; el formulario manual sí', async () => {
    const u = userEvent.setup()
    render(<FormLibro {...props()} />)
    expect(screen.queryByLabelText('Foto de la tapa')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Cargalo a mano' }))
    expect(screen.getByLabelText('Foto de la tapa')).toBeInTheDocument()
  })

  it('sube la foto elegida y guarda el libro con su tapa_url', async () => {
    f.subirFoto.mockResolvedValue('https://s.test/t.webp')
    d.crearLibroManual.mockResolvedValue({ id: 'l1' })
    d.agregarEjemplar.mockResolvedValue({ id: 'e1' })
    const u = userEvent.setup()
    const p = await abrirManual(u)
    await u.type(screen.getByLabelText(/^Título/), 'Mío')
    await u.upload(screen.getByLabelText('Foto de la tapa'), new File(['x'], 't.jpg', { type: 'image/jpeg' }))
    await u.click(screen.getByRole('button', { name: 'Guardar libro' }))
    await waitFor(() => expect(p.onGuardado).toHaveBeenCalled())
    expect(f.subirFoto).toHaveBeenCalledWith(expect.any(File), 'tapa')
    expect(d.crearLibroManual).toHaveBeenCalledWith(expect.objectContaining({ tapa_url: 'https://s.test/t.webp' }))
  })

  it('Review Focus 4: foto ilegible (HEIC) avisa, y Guardar libro sigue habilitado', async () => {
    f.subirFoto.mockRejectedValue(new f.FotoIlegible())
    d.crearLibroManual.mockResolvedValue({ id: 'l1' })
    d.agregarEjemplar.mockResolvedValue({ id: 'e1' })
    const u = userEvent.setup()
    const p = await abrirManual(u)
    await u.type(screen.getByLabelText(/^Título/), 'Mío')
    await u.upload(screen.getByLabelText('Foto de la tapa'), foto())
    expect(await screen.findByText('No pudimos leer esa foto. Probá con otra o guardalo sin tapa')).toBeInTheDocument()
    const guardar = screen.getByRole('button', { name: 'Guardar libro' })
    expect(guardar).toBeEnabled()
    await u.click(guardar)
    await waitFor(() => expect(p.onGuardado).toHaveBeenCalled())
    expect(d.crearLibroManual).toHaveBeenCalledWith(expect.objectContaining({ tapa_url: null }))
  })

  it('una foto muy pesada o sin lugar para más fotos avisa con su mensaje', async () => {
    const u = userEvent.setup()
    await abrirManual(u)
    f.subirFoto.mockRejectedValueOnce(new f.FotoPesada())
    await u.upload(screen.getByLabelText('Foto de la tapa'), foto())
    expect(await screen.findByText('Esa foto es muy pesada. Probá con otra o guardalo sin tapa')).toBeInTheDocument()
    f.subirFoto.mockRejectedValueOnce(new f.SinLugarParaFotos())
    await u.upload(screen.getByLabelText('Foto de la tapa'), foto())
    expect(await screen.findByText('Llegaste al máximo de fotos que se pueden guardar.')).toBeInTheDocument()
  })

  it('falla de subida: avisa, conserva lo escrito y deja guardar sin foto', async () => {
    f.subirFoto.mockRejectedValue(new Error('red'))
    d.crearLibroManual.mockResolvedValue({ id: 'l1' })
    d.agregarEjemplar.mockResolvedValue({ id: 'e1' })
    const u = userEvent.setup()
    const p = await abrirManual(u)
    await u.type(screen.getByLabelText(/^Título/), 'Mío')
    await u.type(screen.getByLabelText(/^Autor/), 'Yo')
    await u.upload(screen.getByLabelText('Foto de la tapa'), new File(['x'], 't.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('No se pudo subir la foto. Probá de nuevo.')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Título/)).toHaveValue('Mío')
    expect(screen.getByLabelText(/^Autor/)).toHaveValue('Yo')
    await u.click(screen.getByRole('button', { name: 'Guardar libro' }))
    await waitFor(() => expect(p.onGuardado).toHaveBeenCalled())
    expect(d.crearLibroManual).toHaveBeenCalledWith(expect.objectContaining({ tapa_url: null }))
  })

  it('al editar un libro manual propio se puede cambiar la tapa', async () => {
    f.subirFoto.mockResolvedValue('https://s.test/nueva.webp')
    d.actualizarLibroManual.mockResolvedValue({})
    d.actualizarEjemplar.mockResolvedValue({ id: 'e1' })
    const e = { id: 'e1', usuario_id: 'u', libro_id: 'l1', estado: 'porleer', libro: { id: 'l1', fuente: 'manual', creado_por: 'u', titulo: 'T', autor: 'A', tapa_url: null, paginas: null } } as unknown as Ejemplar
    const u = userEvent.setup()
    render(<FormLibro {...props()} ejemplar={e} />)
    await u.upload(screen.getByLabelText('Foto de la tapa'), new File(['x'], 't.jpg', { type: 'image/jpeg' }))
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(d.actualizarLibroManual).toHaveBeenCalledWith('l1', expect.objectContaining({ tapa_url: 'https://s.test/nueva.webp' })))
  })

  it('un libro que no es mío no ofrece cambiar la tapa', () => {
    const e = { id: 'e1', usuario_id: 'u', libro_id: 'l1', estado: 'porleer', libro: { id: 'l1', fuente: 'google', creado_por: 'x', titulo: 'T', autor: 'A', tapa_url: null } } as unknown as Ejemplar
    render(<FormLibro {...props()} ejemplar={e} />)
    expect(screen.queryByLabelText('Foto de la tapa')).not.toBeInTheDocument()
  })
})

describe('Perfil: foto', () => {
  const perfil = { id: 'u', nombre: 'Ana', foto_url: null, bio: '', meta_anual: 0, vis_defaults: {} } as unknown as PerfilT

  it('sube la foto y la guarda en foto_url junto con el perfil', async () => {
    f.subirFoto.mockResolvedValue('https://s.test/p.webp')
    d.guardarPerfil.mockResolvedValue(perfil)
    const u = userEvent.setup()
    render(<Perfil perfil={perfil} onGuardado={() => {}} />)
    await u.upload(screen.getByLabelText('Foto de perfil'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByAltText('Tu foto de perfil')).toHaveAttribute('src', 'https://s.test/p.webp')
    await u.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(d.guardarPerfil).toHaveBeenCalledWith(expect.objectContaining({ foto_url: 'https://s.test/p.webp' })))
    expect(f.subirFoto).toHaveBeenCalledWith(expect.any(File), 'perfil')
  })

  it('foto ilegible o falla de subida: avisa y el perfil se puede guardar igual', async () => {
    const u = userEvent.setup()
    render(<Perfil perfil={perfil} onGuardado={() => {}} />)
    f.subirFoto.mockRejectedValueOnce(new f.FotoIlegible())
    await u.upload(screen.getByLabelText('Foto de perfil'), foto())
    expect(await screen.findByText('No pudimos leer esa foto. Probá con otra')).toBeInTheDocument()
    f.subirFoto.mockRejectedValueOnce(new Error('red'))
    await u.upload(screen.getByLabelText('Foto de perfil'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('No se pudo subir la foto. Probá de nuevo.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
    d.guardarPerfil.mockResolvedValue(perfil)
    await u.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(d.guardarPerfil).toHaveBeenCalled())
    expect(d.guardarPerfil.mock.calls[0][0]).not.toHaveProperty('foto_url')
  })
})

describe('CampoFoto: botón propio y vista previa', () => {
  const montar = (url: string | null, tipo: 'perfil' | 'tapa' = 'perfil') =>
    render(<CampoFoto etiqueta="Foto de perfil" tipo={tipo} url={url} alt="Tu foto" onSubida={() => {}} />)

  it('sin foto: botón "Elegir foto" y círculo vacío aria-hidden para perfil', () => {
    const { container } = montar(null)
    expect(screen.getByRole('button', { name: 'Elegir foto' })).toHaveClass('btn', 'tonal')
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    const vacio = container.querySelector('.foto-vacia')
    expect(vacio).toHaveAttribute('aria-hidden', 'true')
    expect(vacio).toHaveClass('avatar')
  })

  it('sin foto, tipo tapa: rectángulo de tapa vacío aria-hidden', () => {
    const { container } = montar(null, 'tapa')
    const vacio = container.querySelector('.foto-vacia')
    expect(vacio).toHaveAttribute('aria-hidden', 'true')
    expect(vacio).toHaveClass('tapa', 'big')
  })

  it('con foto: muestra la imagen y el botón "Cambiar foto"', () => {
    const { container } = montar('https://s.test/a.webp')
    expect(screen.getByAltText('Tu foto')).toHaveAttribute('src', 'https://s.test/a.webp')
    expect(screen.getByRole('button', { name: 'Cambiar foto' })).toBeInTheDocument()
    expect(container.querySelector('.foto-vacia')).toBeNull()
  })

  it('el input sigue etiquetado pero visualmente oculto, y el botón abre el selector', async () => {
    const u = userEvent.setup()
    montar(null)
    const input = screen.getByLabelText('Foto de perfil')
    expect(input.closest('label')).toHaveClass('visually-hidden')
    expect(input).toHaveAttribute('tabindex', '-1')
    const boton = screen.getByRole('button', { name: 'Elegir foto' })
    boton.focus()
    expect(boton).toHaveFocus()
    const espia = vi.spyOn(input, 'click')
    await u.click(screen.getByRole('button', { name: 'Elegir foto' }))
    expect(espia).toHaveBeenCalled()
  })

  it('durante la subida el botón dice "Subiendo…" y está desactivado; después vuelve', async () => {
    let resolver!: (url: string) => void
    f.subirFoto.mockReturnValue(new Promise<string>((r) => { resolver = r }))
    const u = userEvent.setup()
    montar('https://s.test/a.webp')
    await u.upload(screen.getByLabelText('Foto de perfil'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByRole('button', { name: 'Subiendo…' })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Subiendo la foto…')
    resolver('https://s.test/b.webp')
    expect(await screen.findByRole('button', { name: 'Cambiar foto' })).toBeEnabled()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})

describe('Configuración: foto', () => {
  it('Review Focus 5: mientras sube la foto, Guardar de Tu perfil está desactivado', async () => {
    let resolver!: (url: string) => void
    f.subirFoto.mockReturnValue(new Promise<string>((r) => { resolver = r }))
    const perfil = { id: 'u', nombre: 'Ana', foto_url: null, bio: '', meta_anual: 0, vis_defaults: {} } as unknown as PerfilT
    const u = userEvent.setup()
    render(<Configuracion perfil={perfil} onGuardado={() => {}} />)
    const guardar = () => within(screen.getByRole('form', { name: 'Tu perfil' })).getByRole('button', { name: 'Guardar' })
    expect(guardar()).toBeEnabled()
    await u.upload(screen.getByLabelText('Foto de perfil'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByRole('button', { name: 'Subiendo…' })).toBeDisabled()
    expect(guardar()).toBeDisabled()
    resolver('https://s.test/p.webp')
    await waitFor(() => expect(guardar()).toBeEnabled())
  })
})
