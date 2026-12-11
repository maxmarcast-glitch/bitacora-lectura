import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import MenuCuenta from '../src/componentes/MenuCuenta'

function montar(props: Partial<React.ComponentProps<typeof MenuCuenta>> = {}) {
  const onSalir = vi.fn()
  render(<MenuCuenta foto={null} nombre="Ana Pérez" activo={false} onSalir={onSalir} {...props} />)
  return { onSalir, u: userEvent.setup() }
}
const boton = () => screen.getByRole('button', { name: 'Tu cuenta' })

beforeEach(() => { window.location.hash = '' })

describe('MenuCuenta', () => {
  it('el botón Tu cuenta abre un menú con Configuración y Salir', async () => {
    const { u } = montar()
    expect(boton()).toHaveAttribute('aria-haspopup', 'menu')
    expect(boton()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await u.click(boton())
    expect(boton()).toHaveAttribute('aria-expanded', 'true')
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Configuración', 'Salir'])
    expect(items[0]).toHaveFocus()
  })

  it('Configuración lleva a #configuracion y cierra el menú', async () => {
    const { u } = montar()
    await u.click(boton())
    const link = screen.getByRole('menuitem', { name: 'Configuración' })
    expect(link).toHaveAttribute('href', '#configuracion')
    await u.click(link)
    expect(window.location.hash).toBe('#configuracion')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(boton()).toHaveFocus()
  })

  it('Salir llama a onSalir y cierra el menú', async () => {
    const { u, onSalir } = montar()
    await u.click(boton())
    await u.click(screen.getByRole('menuitem', { name: 'Salir' }))
    expect(onSalir).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('Escape cierra y devuelve el foco al botón', async () => {
    const { u } = montar()
    await u.click(boton())
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(boton()).toHaveFocus()
  })

  it('clic afuera cierra', async () => {
    const { u } = montar()
    await u.click(boton())
    await u.click(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('flechas recorren las opciones', async () => {
    const { u } = montar()
    await u.click(boton())
    await u.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Salir' })).toHaveFocus()
    await u.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Configuración' })).toHaveFocus()
    await u.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Salir' })).toHaveFocus()
    await u.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Configuración' })).toHaveFocus()
  })

  it('se cierra al cambiar el hash', async () => {
    const { u } = montar()
    await u.click(boton())
    expect(screen.getByRole('menuitem', { name: 'Configuración' })).toHaveFocus()
    act(() => { window.dispatchEvent(new HashChangeEvent('hashchange')) })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(boton()).toHaveFocus()
  })

  it('marca aria-current cuando Configuración es la vista activa', () => {
    montar({ activo: true })
    expect(boton()).toHaveAttribute('aria-current', 'page')
  })

  it('sin foto muestra las iniciales', () => {
    montar()
    expect(boton()).toHaveTextContent('AP')
  })

  it('con foto muestra la imagen', () => {
    montar({ foto: 'https://x.test/a.jpg' })
    expect(boton().querySelector('img')).toHaveAttribute('src', 'https://x.test/a.jpg')
  })

  it('si la foto no carga vuelve a las iniciales, y reintenta si cambia la URL', () => {
    const props = { foto: 'https://x.test/rota.jpg', nombre: 'Ana Pérez', activo: false, onSalir: vi.fn() }
    const { rerender } = render(<MenuCuenta {...props} />)
    const img = boton().querySelector('img')!
    expect(img).toHaveAttribute('src', 'https://x.test/rota.jpg')
    fireEvent.error(img)
    expect(boton().querySelector('img')).toBeNull()
    expect(boton()).toHaveTextContent('AP')
    rerender(<MenuCuenta {...props} foto="https://x.test/nueva.jpg" />)
    expect(boton().querySelector('img')).toHaveAttribute('src', 'https://x.test/nueva.jpg')
  })
})
