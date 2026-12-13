import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import type { Lector, Relacion } from '../src/lib/tipos'

const l = vi.hoisted(() => ({
  CAMBIO_AMIGOS: 'bitacora:amigos',
  misLectores: vi.fn(), buscarLectores: vi.fn(), pedirAmistad: vi.fn(), responderAmistad: vi.fn(), cancelarPedido: vi.fn(),
}))
vi.mock('../src/lib/lectores', () => l)

const c = vi.hoisted(() => ({ paraVos: vi.fn() }))
vi.mock('../src/lib/charlas', () => c)

import Amigos from '../src/vistas/Amigos'
import BotonAmistad from '../src/componentes/BotonAmistad'

const lector = (id: string, nombre: string, relacion: Relacion, leyendo: string[] = []): Lector => ({ id, nombre, foto_url: null, bio: '', relacion, leyendo })

beforeEach(() => {
  Object.values(l).forEach((f) => { if (typeof f === 'function') f.mockReset() })
  c.paraVos.mockReset().mockResolvedValue({ suspendida: false, items: [] })
  l.misLectores.mockResolvedValue([])
  l.buscarLectores.mockResolvedValue([])
})

describe('BotonAmistad', () => {
  const montar = (relacion: Relacion) => {
    const onCambio = vi.fn(), avisar = vi.fn()
    render(<BotonAmistad lector={lector('u2', 'Bea', relacion)} onCambio={onCambio} avisar={avisar} />)
    return { onCambio, avisar }
  }

  it.each([
    ['ninguna', 'Agregar a Bea', 'pedirAmistad', ['u2'], 'enviada'],
    ['enviada', 'Cancelar pedido a Bea', 'cancelarPedido', ['u2'], 'ninguna'],
    ['recibida', 'Aceptar a Bea', 'responderAmistad', ['u2', true], 'amigo'],
    ['recibida', 'Rechazar a Bea', 'responderAmistad', ['u2', false], 'ninguna'],
  ] as const)('%s: «%s»', async (relacion, boton, fn, args, resultado) => {
    l[fn].mockResolvedValue(resultado)
    const { onCambio } = montar(relacion)
    await userEvent.click(screen.getByRole('button', { name: boton }))
    expect(l[fn]).toHaveBeenCalledWith(...args)
    expect(onCambio).toHaveBeenCalledWith(resultado)
  })

  it('aceptar un pedido que ya no está no dice que lo rechacé', async () => {
    l.responderAmistad.mockResolvedValue('ninguna')
    const { avisar } = montar('recibida')
    await userEvent.click(screen.getByRole('button', { name: 'Aceptar a Bea' }))
    expect(avisar).toHaveBeenCalledWith('Ese pedido ya no está.')
  })

  it('enviada dice «Pedido enviado» y amigo dice «Amigos», sin botón', () => {
    montar('enviada')
    expect(screen.getByText('Pedido enviado')).toBeInTheDocument()
    montar('amigo')
    expect(screen.getByText('Amigos')).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('dos toques seguidos mandan un solo pedido', async () => {
    let resolver!: (r: Relacion) => void
    l.pedirAmistad.mockReturnValue(new Promise((r) => { resolver = r }))
    montar('ninguna')
    const boton = screen.getByRole('button')
    act(() => { boton.click(); boton.click() })
    expect(l.pedirAmistad).toHaveBeenCalledTimes(1)
    expect(boton).toBeDisabled()
    await act(async () => resolver('enviada'))
  })

  it.each([
    ['limite', 'Tenés muchos pedidos sin responder. Cancelá alguno para mandar otro.'],
    ['otra cosa', 'No se pudo. Probá de nuevo.'],
  ])('error %s', async (message, texto) => {
    l.pedirAmistad.mockRejectedValue({ message })
    const { onCambio, avisar } = montar('ninguna')
    await userEvent.click(screen.getByRole('button'))
    expect(avisar).toHaveBeenCalledWith(texto, true)
    expect(onCambio).not.toHaveBeenCalled()
    expect(screen.getByRole('button')).toBeEnabled()
  })
})

describe('Amigos', () => {
  it('separa pedidos recibidos, amigos y enviados, y enlaza a cada perfil', async () => {
    l.misLectores.mockResolvedValue([lector('u2', 'Bea', 'recibida'), lector('u 3', 'Caro', 'amigo', ['Dune', 'Emma']), lector('u4', 'Dani', 'enviada')])
    render(<Amigos />)
    const recibidos = await screen.findByRole('region', { name: 'Te quieren agregar' })
    expect(within(recibidos).getByText('Bea')).toBeInTheDocument()
    const amigos = screen.getByRole('region', { name: 'Tus amigos' })
    expect(within(amigos).getByText('Leyendo Dune, Emma')).toBeInTheDocument()
    expect(within(amigos).getByRole('link')).toHaveAttribute('href', '#lector?id=u%203')
    expect(within(screen.getByRole('region', { name: 'Pedidos enviados' })).getByText('Dani')).toBeInTheDocument()
  })

  it('aceptar pasa la persona a «Tus amigos»', async () => {
    l.misLectores.mockResolvedValueOnce([lector('u2', 'Bea', 'recibida')]).mockResolvedValue([lector('u2', 'Bea', 'amigo', ['Dune'])])
    l.responderAmistad.mockResolvedValue('amigo')
    render(<Amigos />)
    await userEvent.click(await screen.findByRole('button', { name: 'Aceptar a Bea' }))
    const amigos = await screen.findByRole('region', { name: 'Tus amigos' })
    expect(await within(amigos).findByText('Leyendo Dune')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Te quieren agregar' })).toBeNull()
  })

  it('al volver a la app se relee la lista', async () => {
    l.misLectores.mockResolvedValueOnce([]).mockResolvedValue([lector('u2', 'Bea', 'recibida')])
    render(<Amigos />)
    await screen.findByText(/Todavía no tenés amigos/)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(await screen.findByRole('button', { name: 'Aceptar a Bea' })).toBeInTheDocument()
  })

  it('sin amigos invita a buscar', async () => {
    render(<Amigos />)
    expect(await screen.findByText('Todavía no tenés amigos acá. Buscá a alguien por su nombre.')).toBeInTheDocument()
  })

  it('si falla la carga, deja probar de nuevo', async () => {
    l.misLectores.mockRejectedValueOnce(new Error('x')).mockResolvedValue([lector('u3', 'Caro', 'amigo')])
    render(<Amigos />)
    await userEvent.click(await screen.findByRole('button', { name: 'Probá de nuevo' }))
    expect(await screen.findByText('Caro')).toBeInTheDocument()
  })

  it('busca al dejar de escribir y pedir cambia el botón del resultado', async () => {
    l.buscarLectores.mockResolvedValue([lector('u2', 'Bea', 'ninguna')])
    l.pedirAmistad.mockResolvedValue('enviada')
    render(<Amigos />)
    await userEvent.type(screen.getByLabelText('Buscar lectores'), 'bea')
    const resultados = await screen.findByRole('region', { name: 'Resultados' })
    await userEvent.click(await within(resultados).findByRole('button', { name: 'Agregar a Bea' }))
    expect(l.buscarLectores.mock.calls).toEqual([['bea']])
    expect(await within(resultados).findByText('Pedido enviado')).toBeInTheDocument()
  })

  it('descarta la respuesta de una búsqueda vieja', async () => {
    let vieja!: (r: Lector[]) => void
    l.buscarLectores.mockImplementation((t: string) => t === 'be' ? new Promise((r) => { vieja = r }) : Promise.resolve([lector('u2', 'Beatriz', 'ninguna')]))
    render(<Amigos />)
    const campo = screen.getByLabelText('Buscar lectores')
    await userEvent.type(campo, 'be')
    await waitFor(() => expect(l.buscarLectores).toHaveBeenCalledWith('be'))
    await userEvent.type(campo, 'atriz')
    expect(await screen.findByText('Beatriz')).toBeInTheDocument()
    await act(async () => vieja([lector('u9', 'Berta', 'ninguna')]))
    expect(screen.queryByText('Berta')).toBeNull()
  })

  it('sin resultados lo dice, y si la búsqueda falla también', async () => {
    render(<Amigos />)
    const campo = screen.getByLabelText('Buscar lectores')
    await userEvent.type(campo, 'zzz')
    expect(await screen.findByText('No encontramos a nadie con ese nombre.')).toBeInTheDocument()
    l.buscarLectores.mockRejectedValue(new Error('x'))
    await userEvent.type(campo, 'z')
    expect(await screen.findByText('No se pudo buscar. Probá de nuevo.')).toBeInTheDocument()
  })
})

describe('Para vos', () => {
  const item = (extra: object) => ({ tipo: 'recomendacion', id: 'r1', mia: false, respuesta: false, nuevo: true, fecha: '2026-12-12T15:00:00Z', titulo: 'Emma', texto: 'Leelo', persona: { id: 'u2', nombre: 'Bea', foto_url: null }, ...extra })

  it('dice quién hizo qué, marca lo nuevo y lleva a cada charla', async () => {
    c.paraVos.mockResolvedValue({ suspendida: false, items: [
      item({}), item({ id: 'r2', mia: true, respuesta: true, nuevo: false }), item({ tipo: 'comentario', id: 'f1', mia: true }), item({ tipo: 'comentario', id: 'f2' }),
    ] })
    render(<Amigos />)
    const enlaces = within(await screen.findByRole('region', { name: 'Para vos' })).getAllByRole('link')
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['#recomendacion?id=r1', '#recomendacion?id=r2', '#frase?id=f1', '#frase?id=f2'])
    const dice = [/Bea te recomendó «Emma»/, /Bea te escribió sobre «Emma»/, /Bea comentó tu frase de «Emma»/, /Bea contestó en su frase de «Emma»/]
    enlaces.forEach((a, i) => expect(a).toHaveTextContent(dice[i]))
    expect(enlaces.map((a) => /Nuevo/.test(a.textContent ?? ''))).toEqual([true, false, true, true])
  })

  it('sin novedades no aparece, y si falla el resto sigue andando', async () => {
    c.paraVos.mockRejectedValue(new Error('x'))
    l.misLectores.mockResolvedValue([lector('u2', 'Bea', 'amigo')])
    render(<Amigos />)
    expect(await screen.findByText('Bea')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Para vos' })).toBeNull()
  })

  it('una cuenta suspendida lo ve explicado', async () => {
    c.paraVos.mockResolvedValue({ suspendida: true, items: [] })
    render(<Amigos />)
    expect(await screen.findByText(/Tu cuenta está suspendida/)).toBeInTheDocument()
  })
})

describe('Teclado', () => {
  it('al responder, el resultado se anuncia y el foco no se pierde', async () => {
    l.buscarLectores.mockResolvedValue([lector('u2', 'Bea', 'ninguna')])
    l.pedirAmistad.mockResolvedValue('enviada')
    render(<Amigos />)
    await userEvent.type(await screen.findByRole('searchbox'), 'be')
    const boton = await screen.findByRole('button', { name: 'Agregar a Bea' })
    boton.focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Le mandaste un pedido a Bea.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancelar pedido a Bea' })).toHaveFocus())
  })

  it('si la persona se va de la lista, el foco va al título', async () => {
    l.misLectores.mockResolvedValueOnce([lector('u2', 'Bea', 'recibida')]).mockResolvedValue([])
    l.responderAmistad.mockResolvedValue('ninguna')
    render(<Amigos />)
    const boton = await screen.findByRole('button', { name: 'Rechazar a Bea' })
    boton.focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Rechazaste el pedido de Bea.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Rechazar a Bea' })).toBeNull())
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Amigos', level: 2 })).toHaveFocus())
  })
})
