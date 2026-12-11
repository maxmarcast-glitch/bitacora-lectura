import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const pedirCodigo = vi.fn()
const cambiarClave = vi.fn()
const signInEmail = vi.fn()

vi.mock('../src/lib/cliente', () => ({
  cliente: {
    auth: {
      forgetPassword: { emailOtp: (...a: unknown[]) => pedirCodigo(...a) },
      emailOtp: { resetPassword: (...a: unknown[]) => cambiarClave(...a) },
      signIn: { email: (...a: unknown[]) => signInEmail(...a), social: vi.fn() },
      signUp: { email: vi.fn() },
    },
  },
}))

import Ingreso from '../src/vistas/Ingreso'

beforeEach(() => {
  pedirCodigo.mockReset()
  cambiarClave.mockReset()
  signInEmail.mockReset()
})

async function irARecuperar() {
  const u = userEvent.setup()
  render(<Ingreso />)
  await u.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }))
  return u
}

async function pedirConMail(u: ReturnType<typeof userEvent.setup>, mail = 'ana@mail.com') {
  pedirCodigo.mockResolvedValue({ data: {}, error: null })
  await u.type(screen.getByLabelText('Mail'), mail)
  await u.click(screen.getByRole('button', { name: 'Mandame un código' }))
}

describe('Recuperar contraseña', () => {
  it('desde el ingreso se llega a pedir el código, que trae el mail ya escrito', async () => {
    const u = userEvent.setup()
    render(<Ingreso />)
    await u.type(screen.getByLabelText('Mail'), 'ana@mail.com')
    await u.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }))
    expect(screen.getByRole('heading', { name: 'Recuperar tu contraseña' })).toBeInTheDocument()
    expect(screen.getByLabelText('Mail')).toHaveValue('ana@mail.com')
  })

  it('pide el código al servicio con el mail sin espacios', async () => {
    const u = await irARecuperar()
    await pedirConMail(u, '  ana@mail.com ')
    expect(pedirCodigo).toHaveBeenCalledWith({ email: 'ana@mail.com' })
    expect(await screen.findByText(/te mandamos un código/)).toBeInTheDocument()
    expect(screen.getByLabelText('Código')).toBeInTheDocument()
  })

  it('no pide el código sin un mail', async () => {
    const u = await irARecuperar()
    await u.click(screen.getByRole('button', { name: 'Mandame un código' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Escribí tu mail')
    expect(pedirCodigo).not.toHaveBeenCalled()
  })

  it('cambia la contraseña con el código y entra con la nueva', async () => {
    cambiarClave.mockResolvedValue({ data: { status: true }, error: null })
    signInEmail.mockResolvedValue({ data: {}, error: null })
    const u = await irARecuperar()
    await pedirConMail(u)
    await u.type(await screen.findByLabelText('Código'), ' 123456 ')
    await u.type(screen.getByLabelText('Contraseña nueva'), 'nuevaclave1')
    await u.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    expect(cambiarClave).toHaveBeenCalledWith({ email: 'ana@mail.com', otp: '123456', password: 'nuevaclave1' })
    expect(signInEmail).toHaveBeenCalledWith({ email: 'ana@mail.com', password: 'nuevaclave1' })
  })

  it('rechaza una contraseña nueva corta sin llamar al servicio', async () => {
    const u = await irARecuperar()
    await pedirConMail(u)
    await u.type(await screen.findByLabelText('Código'), '123456')
    await u.type(screen.getByLabelText('Contraseña nueva'), 'corta')
    await u.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('al menos 8 caracteres')
    expect(cambiarClave).not.toHaveBeenCalled()
  })

  it('avisa si el código no sirve y deja pedir otro', async () => {
    cambiarClave.mockResolvedValue({ data: null, error: { code: 'INVALID_OTP' } })
    const u = await irARecuperar()
    await pedirConMail(u)
    await u.type(await screen.findByLabelText('Código'), '000000')
    await u.type(screen.getByLabelText('Contraseña nueva'), 'nuevaclave1')
    await u.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El código no sirve o venció')
    expect(signInEmail).not.toHaveBeenCalled()
    await u.click(screen.getByRole('button', { name: 'Mandame otro código' }))
    expect(pedirCodigo).toHaveBeenCalledTimes(2)
  })

  it('si falla la red al pedir el código avisa', async () => {
    const u = await irARecuperar()
    pedirCodigo.mockRejectedValue(new Error('red'))
    await u.type(screen.getByLabelText('Mail'), 'ana@mail.com')
    await u.click(screen.getByRole('button', { name: 'Mandame un código' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectarnos')
    expect(screen.queryByLabelText('Código')).not.toBeInTheDocument()
  })

  it('volver lleva al ingreso', async () => {
    const u = await irARecuperar()
    await u.click(screen.getByRole('button', { name: 'Volver a entrar' }))
    expect(screen.getByRole('heading', { name: 'Entrá a tu bitácora' })).toBeInTheDocument()
  })
})
