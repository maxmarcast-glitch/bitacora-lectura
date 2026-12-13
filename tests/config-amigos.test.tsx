import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const l = vi.hoisted(() => ({ misLectores: vi.fn(), misBloqueados: vi.fn(), reportesAdmin: vi.fn(), quitarAmistad: vi.fn(), desbloquear: vi.fn() }))
vi.mock('../src/lib/lectores', () => l)

const c = vi.hoisted(() => ({ moderar: vi.fn() }))
vi.mock('../src/lib/charlas', () => c)

import ConfigAmigos from '../src/vistas/ConfigAmigos'

const persona = (id: string, nombre: string, relacion = 'amigo') => ({ id, nombre, foto_url: null, bio: '', relacion, leyendo: [] })
const avisar = vi.fn()

beforeEach(() => {
  Object.values(l).forEach((f) => f.mockReset().mockResolvedValue([]))
  avisar.mockReset()
  c.moderar.mockReset().mockResolvedValue(undefined)
})

describe('Configuración: amigos', () => {
  it('lista solo amigos y elimina con confirmación', async () => {
    l.misLectores.mockResolvedValue([persona('u2', 'Bea'), persona('u3', 'Caro', 'recibida')])
    l.quitarAmistad.mockResolvedValue('ninguna')
    render(<ConfigAmigos avisar={avisar} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar a Bea' }))
    expect(screen.queryByText('Caro')).toBeNull()
    expect(l.quitarAmistad).not.toHaveBeenCalled()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    expect(l.quitarAmistad).toHaveBeenCalledWith('u2')
    expect(await screen.findByText('Todavía no tenés amigos.')).toBeInTheDocument()
  })

  it('si no se pudo eliminar, sigue en la lista y avisa', async () => {
    l.misLectores.mockResolvedValue([persona('u2', 'Bea')])
    l.quitarAmistad.mockRejectedValue(new Error('x'))
    render(<ConfigAmigos avisar={avisar} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar a Bea' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(avisar).toHaveBeenCalledWith('No se pudo. Probá de nuevo.', true))
    expect(screen.getByText('Bea')).toBeInTheDocument()
  })

  it('«Bloqueados» aparece solo si hay alguno y desbloquear lo saca', async () => {
    l.misBloqueados.mockResolvedValue([persona('u4', 'Dani')])
    render(<ConfigAmigos avisar={avisar} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Desbloquear a Dani' }))
    expect(l.desbloquear).toHaveBeenCalledWith('u4')
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Bloqueados' })).toBeNull())
  })

  it('«Reportes» aparece solo si hay reportes para revisar', async () => {
    const { unmount } = render(<ConfigAmigos avisar={avisar} />)
    await screen.findByText('Todavía no tenés amigos.')
    expect(screen.queryByRole('heading', { name: 'Reportes' })).toBeNull()
    unmount()
    l.reportesAdmin.mockResolvedValue([{ id: 'r1', creado: '2026-12-12T10:00:00Z', motivo: 'spam', texto: 'propaganda', de_nombre: 'Bea', sobre_id: 'u5', sobre_nombre: 'Eva' }])
    render(<ConfigAmigos avisar={avisar} />)
    expect(await screen.findByRole('heading', { name: 'Reportes' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Eva' })).toHaveAttribute('href', '#lector?id=u5')
    expect(screen.getByText('propaganda')).toBeInTheDocument()
  })

  it('una lista que falla no arrastra a las otras', async () => {
    l.misLectores.mockRejectedValue(new Error('x'))
    l.misBloqueados.mockResolvedValue([persona('u4', 'Dani')])
    render(<ConfigAmigos avisar={avisar} />)
    expect(await screen.findByText('No pudimos cargar tus amigos. Recargá la página.')).toBeInTheDocument()
    expect(await screen.findByText('Dani')).toBeInTheDocument()
  })

  it('si la acción salió pero no se pudo actualizar la lista, no dice que falló', async () => {
    const r = { id: 'r1', creado: '2026-12-12T10:00:00Z', motivo: 'spam', texto: '', de_nombre: 'Bea', sobre_id: 'u5', sobre_nombre: 'Eva', tipo: 'persona', contenido: '', sigue: false, suspendida: true }
    l.reportesAdmin.mockResolvedValueOnce([r]).mockRejectedValue(new Error('x'))
    render(<ConfigAmigos avisar={avisar} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Levantar suspensión' }))
    await waitFor(() => expect(avisar).toHaveBeenCalledWith('Listo, pero no pudimos actualizar la lista. Volvé a entrar para verla al día.'))
    expect(screen.queryByRole('button', { name: 'Archivar reporte' })).toBeNull()
  })

  it('modera un reporte: borrar y suspender piden confirmación, archivar y levantar no', async () => {
    const r = { id: 'r1', creado: '2026-12-12T10:00:00Z', motivo: 'ofensivo', texto: '', de_nombre: 'Bea', sobre_id: 'u5', sobre_nombre: 'Eva', tipo: 'comentario', contenido: 'algo feo', sigue: true, suspendida: false }
    l.reportesAdmin.mockResolvedValueOnce([r]).mockResolvedValueOnce([{ ...r, sigue: false }]).mockResolvedValueOnce([{ ...r, sigue: false, suspendida: true }]).mockResolvedValueOnce([{ ...r, sigue: false }]).mockResolvedValue([])
    render(<ConfigAmigos avisar={avisar} />)
    expect(await screen.findByText('algo feo')).toBeInTheDocument()
    const confirmar = (n: string) => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: n }))
    await userEvent.click(screen.getByRole('button', { name: 'Borrar lo reportado' }))
    expect(c.moderar).not.toHaveBeenCalled()
    await confirmar('Borrar')
    expect(await screen.findByText(/Ya se borró/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Suspender cuenta' }))
    expect(c.moderar).toHaveBeenCalledTimes(1)
    await confirmar('Suspender')
    await userEvent.click(await screen.findByRole('button', { name: 'Levantar suspensión' }))
    await screen.findByRole('button', { name: 'Suspender cuenta' })
    await userEvent.click(screen.getByRole('button', { name: 'Archivar reporte' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Reportes' })).toBeNull())
    expect(c.moderar.mock.calls.map((x) => x[1])).toEqual(['borrar', 'suspender', 'levantar', 'archivar'])
  })
})
