import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const signOut = vi.fn()
let sesion: { usuario: { id: string; email: string } | null; cargando: boolean }
const obtenerPerfil = vi.fn()

vi.mock('../src/lib/cliente', () => ({
  cliente: { auth: { signOut: (...a: unknown[]) => signOut(...a), signIn: { email: vi.fn(), social: vi.fn() }, signUp: { email: vi.fn() } } },
  useSesion: () => sesion,
}))
vi.mock('../src/lib/datos', () => ({ obtenerPerfil: () => obtenerPerfil(), guardarPerfil: vi.fn(), listarEjemplares: () => Promise.resolve([]) }))

import App from '../src/App'

const perfil = { id: 'u1', nombre: 'Ana', foto_url: null, bio: '', meta_anual: 0, vis_defaults: { porleer: 'privado', leyendo: 'amigos', leido: 'amigos', abandonado: 'privado', frases: 'privado', notas: 'privado' } }

beforeEach(() => {
  signOut.mockReset()
  obtenerPerfil.mockReset()
  window.location.hash = ''
  sesion = { usuario: null, cargando: false }
})

describe('App', () => {
  it('sin sesión muestra el título y el botón Entrar', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Bitácora de lectura' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('con sesión y sin perfil lleva a #perfil', async () => {
    sesion = { usuario: { id: 'u1', email: 'ana@mail.com' }, cargando: false }
    obtenerPerfil.mockResolvedValue(null)
    render(<App />)
    expect(await screen.findByText('Contanos quién sos')).toBeInTheDocument()
    expect(window.location.hash).toBe('#perfil')
  })

  it('con sesión y perfil muestra la biblioteca y Salir cierra la sesión', async () => {
    sesion = { usuario: { id: 'u1', email: 'ana@mail.com' }, cargando: false }
    obtenerPerfil.mockResolvedValue(perfil)
    signOut.mockResolvedValue({})
    render(<App />)
    expect(await screen.findByText('Tu biblioteca está vacía')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tu cuenta' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Salir' }))
    await waitFor(() => expect(signOut).toHaveBeenCalled())
  })
})
