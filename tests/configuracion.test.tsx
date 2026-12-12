import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const guardarPerfil = vi.fn()
let fallar = false
vi.mock('../src/lib/datos', () => ({
  guardarPerfil: (...a: unknown[]) => (fallar ? Promise.reject(new Error('x')) : guardarPerfil(...a)),
}))

const nada = vi.fn()
vi.mock('../src/lib/lectores', () => ({ misLectores: () => nada(), misBloqueados: () => nada(), reportesAdmin: () => nada(), quitarAmistad: vi.fn(), desbloquear: vi.fn() }))

import Configuracion from '../src/vistas/Configuracion'
import type { Perfil } from '../src/lib/tipos'

const perfil: Perfil = { id: 'u1', nombre: 'Ana Pérez', foto_url: null, bio: '', meta_anual: 0, vis_defaults: { porleer: 'privado', leyendo: 'amigos', leido: 'amigos', abandonado: 'privado', frases: 'privado', notas: 'privado' } }

beforeEach(() => {
  guardarPerfil.mockReset()
  guardarPerfil.mockImplementation(async (p: Partial<Perfil>) => ({ ...perfil, ...p }))
  fallar = false
  nada.mockReset().mockResolvedValue([])
})

const seccion = (nombre: string) => screen.getByRole('form', { name: nombre })

describe('Configuracion', () => {
  it('tiene título, y perfil y privacidad andan aunque fallen las listas de personas', async () => {
    nada.mockRejectedValue(new Error('x'))
    render(<Configuracion perfil={perfil} onGuardado={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Configuración' })).toBeInTheDocument()
    expect(await screen.findByText('No pudimos cargar tus amigos. Recargá la página.')).toBeInTheDocument()
    await userEvent.click(within(seccion('Privacidad')).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
  })

  it('muestra las secciones Tu perfil y Privacidad', () => {
    render(<Configuracion perfil={perfil} onGuardado={() => {}} />)
    expect(screen.getByRole('heading', { name: 'Tu perfil' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Privacidad' })).toBeInTheDocument()
    expect(screen.getByText('Solo yo: nadie más lo ve. Amigos: solo la gente que aceptes como amiga. Todos: cualquier persona con cuenta.')).toBeInTheDocument()
  })

  it('guardar Tu perfil manda solo nombre, bio y foto si cambió', async () => {
    const u = userEvent.setup()
    const onGuardado = vi.fn()
    render(<Configuracion perfil={perfil} onGuardado={onGuardado} />)
    const nombre = screen.getByLabelText('Nombre')
    await u.clear(nombre)
    await u.type(nombre, 'Ana')
    await u.click(within(seccion('Tu perfil')).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
    expect(guardarPerfil).toHaveBeenCalledWith({ nombre: 'Ana', bio: '' })
    expect(onGuardado).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'Ana' }))
  })

  it('guardar Privacidad manda solo vis_defaults y no pisa el nombre sin guardar', async () => {
    const u = userEvent.setup()
    render(<Configuracion perfil={perfil} onGuardado={() => {}} />)
    const nombre = screen.getByLabelText('Nombre')
    await u.clear(nombre)
    await u.type(nombre, 'Otro')
    await u.selectOptions(screen.getByLabelText('Leído'), 'todos')
    await u.click(within(seccion('Privacidad')).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
    expect(guardarPerfil).toHaveBeenCalledTimes(1)
    expect(guardarPerfil).toHaveBeenCalledWith({ vis_defaults: { ...perfil.vis_defaults, leido: 'todos' } })
    expect(screen.getByLabelText('Nombre')).toHaveValue('Otro')
  })

  it('nombre vacío no se guarda', async () => {
    const u = userEvent.setup()
    render(<Configuracion perfil={perfil} onGuardado={() => {}} />)
    await u.clear(screen.getByLabelText('Nombre'))
    await u.click(within(seccion('Tu perfil')).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Escribí tu nombre')
    expect(guardarPerfil).not.toHaveBeenCalled()
  })

  it('si falla avisa', async () => {
    fallar = true
    const u = userEvent.setup()
    render(<Configuracion perfil={perfil} onGuardado={() => {}} />)
    await u.click(within(seccion('Privacidad')).getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar. Probá de nuevo')
    expect(screen.queryByText('Guardado')).not.toBeInTheDocument()
  })
})
