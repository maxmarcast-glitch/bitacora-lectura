import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const signInEmail = vi.fn()
const signUpEmail = vi.fn()
const social = vi.fn()

vi.mock('../src/lib/cliente', () => ({
  cliente: { auth: { signIn: { email: (...a: unknown[]) => signInEmail(...a), social: (...a: unknown[]) => social(...a) }, signUp: { email: (...a: unknown[]) => signUpEmail(...a) } } },
}))

import Ingreso from '../src/vistas/Ingreso'

beforeEach(() => {
  signInEmail.mockReset()
  signUpEmail.mockReset()
})

describe('Ingreso', () => {
  it('entra con mail y contraseña llamando a signIn.email', async () => {
    signInEmail.mockResolvedValue({ data: {}, error: null })
    const u = userEvent.setup()
    render(<Ingreso />)
    await u.type(screen.getByLabelText('Mail'), 'ana@mail.com')
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(signInEmail).toHaveBeenCalledWith({ email: 'ana@mail.com', password: 'secreta123' })
  })

  it('muestra el error cuando las credenciales no coinciden', async () => {
    signInEmail.mockResolvedValue({ data: null, error: { message: 'Invalid' } })
    const u = userEvent.setup()
    render(<Ingreso />)
    await u.type(screen.getByLabelText('Mail'), 'ana@mail.com')
    await u.type(screen.getByLabelText('Contraseña'), 'mala-clave')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El mail o la contraseña no coinciden')
  })

  it('crear cuenta pide nombre, mail y contraseña', async () => {
    signUpEmail.mockResolvedValue({ data: {}, error: null })
    const u = userEvent.setup()
    render(<Ingreso />)
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await u.type(screen.getByLabelText('Nombre'), 'Ana')
    await u.type(screen.getByLabelText('Mail'), 'ana@mail.com')
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123')
    await u.click(screen.getByRole('button', { name: 'Crear mi cuenta' }))
    expect(signUpEmail).toHaveBeenCalledWith({ name: 'Ana', email: 'ana@mail.com', password: 'secreta123' })
  })

  it('mientras crea la cuenta el botón avisa que está trabajando', async () => {
    let terminar: (v: unknown) => void = () => {}
    signUpEmail.mockReturnValue(new Promise((r) => { terminar = r }))
    const u = userEvent.setup()
    render(<Ingreso />)
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await u.type(screen.getByLabelText('Nombre'), 'Ana')
    await u.type(screen.getByLabelText('Mail'), 'ana@mail.com')
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123')
    await u.click(screen.getByRole('button', { name: 'Crear mi cuenta' }))
    expect(screen.getByRole('button', { name: 'Creando tu cuenta…' })).toBeDisabled()
    terminar({ data: {}, error: null })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Crear mi cuenta' })).toBeEnabled())
  })

  it('rechaza contraseñas de menos de 8 caracteres sin llamar al servicio', async () => {
    const u = userEvent.setup()
    render(<Ingreso />)
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await u.type(screen.getByLabelText('Nombre'), 'Ana')
    await u.type(screen.getByLabelText('Mail'), 'ana@mail.com')
    await u.type(screen.getByLabelText('Contraseña'), 'corta')
    await u.click(screen.getByRole('button', { name: 'Crear mi cuenta' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('al menos 8 caracteres')
    expect(signUpEmail).not.toHaveBeenCalled()
  })

  it('no muestra el botón de Google si no está habilitado', () => {
    render(<Ingreso />)
    expect(screen.queryByRole('button', { name: 'Entrar con Google' })).not.toBeInTheDocument()
  })

  it('muestra el botón de Google si está habilitado', async () => {
    vi.stubEnv('VITE_GOOGLE_HABILITADO', 'true')
    render(<Ingreso />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Entrar con Google' })).toBeInTheDocument())
    vi.unstubAllEnvs()
  })

  it('si Google falla avisa en vez de quedarse callado', async () => {
    vi.stubEnv('VITE_GOOGLE_HABILITADO', 'true')
    const u = userEvent.setup()
    render(<Ingreso />)
    social.mockRejectedValueOnce(new Error('red'))
    await u.click(await screen.findByRole('button', { name: 'Entrar con Google' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectarnos con Google')
    social.mockResolvedValueOnce({ error: { message: 'x' } })
    await u.click(screen.getByRole('button', { name: 'Entrar con Google' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectarnos con Google')
    expect(social).toHaveBeenCalledWith({ provider: 'google', callbackURL: window.location.origin })
    vi.unstubAllEnvs()
  })
})
