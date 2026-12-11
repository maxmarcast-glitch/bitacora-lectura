import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const guardarPerfil = vi.fn()
let fallar = false
vi.mock('../src/lib/datos', () => ({
  guardarPerfil: (...a: unknown[]) => (fallar ? Promise.reject(new Error('x')) : guardarPerfil(...a)),
}))

import Perfil from '../src/vistas/Perfil'
import SelectorVisibilidad from '../src/componentes/SelectorVisibilidad'

beforeEach(() => {
  guardarPerfil.mockReset()
  fallar = false
})

describe('SelectorVisibilidad', () => {
  it('ofrece Solo yo / Amigos / Todos y avisa el cambio', async () => {
    const onCambio = vi.fn()
    render(<SelectorVisibilidad etiqueta="Leyendo" valor="privado" onCambio={onCambio} />)
    const sel = screen.getByLabelText('Leyendo')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Solo yo', 'Amigos', 'Todos'])
    await userEvent.selectOptions(sel, 'todos')
    expect(onCambio).toHaveBeenCalledWith('todos')
  })
})

describe('Perfil', () => {
  it('sin perfil previo invita a completarlo', () => {
    render(<Perfil perfil={null} onGuardado={() => {}} />)
    expect(screen.getByText('Contanos quién sos')).toBeInTheDocument()
  })

  it('el nombre es obligatorio', async () => {
    const u = userEvent.setup()
    render(<Perfil perfil={null} onGuardado={() => {}} />)
    await u.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Escribí tu nombre')
    expect(guardarPerfil).not.toHaveBeenCalled()
  })

  it('limita la bio a 160 caracteres', async () => {
    const u = userEvent.setup()
    render(<Perfil perfil={null} onGuardado={() => {}} />)
    const bio = screen.getByLabelText('Sobre vos')
    await u.click(bio)
    await u.paste('a'.repeat(200))
    expect(bio).toHaveValue('a'.repeat(160))
    expect(screen.getByText('160/160')).toBeInTheDocument()
  })

  it('guarda nombre, bio y los 6 valores de visibilidad', async () => {
    const guardado = { id: 'u1', nombre: 'Ana', foto_url: null, bio: 'Leo de noche', meta_anual: 0, vis_defaults: {} }
    guardarPerfil.mockResolvedValue(guardado)
    const onGuardado = vi.fn()
    const u = userEvent.setup()
    render(<Perfil perfil={null} onGuardado={onGuardado} />)
    await u.type(screen.getByLabelText('Nombre'), 'Ana')
    await u.type(screen.getByLabelText('Sobre vos'), 'Leo de noche')
    await u.selectOptions(screen.getByLabelText('Por leer'), 'todos')
    await u.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(guardarPerfil).toHaveBeenCalledWith({
      nombre: 'Ana',
      bio: 'Leo de noche',
      vis_defaults: { porleer: 'todos', leyendo: 'amigos', leido: 'amigos', abandonado: 'privado', frases: 'privado', notas: 'privado' },
    })
    expect(onGuardado).toHaveBeenCalledWith(guardado)
  })

  it('con perfil existente precarga los datos y cambia el título', () => {
    const p = { id: 'u1', nombre: 'Ana', foto_url: null, bio: 'hola', meta_anual: 0, vis_defaults: { porleer: 'privado', leyendo: 'todos', leido: 'todos', abandonado: 'privado', frases: 'amigos', notas: 'privado' } } as const
    render(<Perfil perfil={p} onGuardado={() => {}} />)
    expect(screen.queryByText('Contanos quién sos')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana')
    expect(screen.getByLabelText('Leyendo')).toHaveValue('todos')
  })

  it('sin perfil usa el nombre sugerido y se puede cambiar', async () => {
    const u = userEvent.setup()
    render(<Perfil perfil={null} nombreSugerido="Ana Pérez" onGuardado={() => {}} />)
    const nombre = screen.getByLabelText('Nombre')
    expect(nombre).toHaveValue('Ana Pérez')
    await u.clear(nombre)
    await u.type(nombre, 'Ana P.')
    expect(nombre).toHaveValue('Ana P.')
  })

  it('con perfil manda el nombre del perfil, no el sugerido', () => {
    const p = { id: 'u1', nombre: 'Ana', foto_url: null, bio: '', meta_anual: 0, vis_defaults: { porleer: 'privado', leyendo: 'amigos', leido: 'amigos', abandonado: 'privado', frases: 'privado', notas: 'privado' } } as const
    render(<Perfil perfil={p} nombreSugerido="Ana Pérez" onGuardado={() => {}} />)
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana')
  })

  it('muestra un error si falla el guardado', async () => {
    fallar = true
    const u = userEvent.setup()
    render(<Perfil perfil={null} onGuardado={() => {}} />)
    await u.type(screen.getByLabelText('Nombre'), 'Ana')
    await u.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos guardar')
  })
})
