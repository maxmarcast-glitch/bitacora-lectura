import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
const c = vi.hoisted(() => ({
  verCharla: vi.fn(), comentar: vi.fn(), borrarComentario: vi.fn(), meLlego: vi.fn(), reportarContenido: vi.fn(), verRecomendacion: vi.fn(), responderRecomendacion: vi.fn(),
  borrarRespuesta: vi.fn(), borrarRecomendacion: vi.fn(), recomendar: vi.fn(),
}))
const d = vi.hoisted(() => ({ sumarLibroDeOtro: vi.fn(), YaEnBiblioteca: class YaEnBiblioteca extends Error {} }))
const l = vi.hoisted(() => ({ misLectores: vi.fn() }))
vi.mock('../src/lib/charlas', () => c)
vi.mock('../src/lib/datos', () => d)
vi.mock('../src/lib/lectores', () => l)
import Charla from '../src/vistas/Charla'
import Recomendacion from '../src/vistas/Recomendacion'
import Recomendar from '../src/vistas/Recomendar'
import type { Ejemplar, Frase } from '../src/lib/tipos'

const ana = { id: 'u1', nombre: 'Ana', foto_url: null }
const bea = { id: 'u2', nombre: 'Bea', foto_url: null }
const msj = (id: string, texto: string, mio = false, borrable = mio) => ({ id, texto, creado: '2026-12-12T15:00:00Z', mio, borrable, autor: mio ? ana : bea })
const charla = (extra = {}) => ({
  id: 'f1', texto: 'Una frase linda', pagina: 12, nota: 'Mi nota', mia: false, compartida: true, vis: 'amigos', dueno: bea, titulo: 'Emma', autor: 'Austen',
  me_llego: false, llegaron: null, comentarios: [msj('c1', 'Qué buena'), msj('c2', 'Gracias', true)], ...extra,
})
const recom = (extra = {}) => ({
  id: 'r1', mia: false, persona: bea, creada: '2026-12-12T15:00:00Z', mensaje: 'Te va a gustar', fragmento: 'Un pasaje', pagina: 3, puede_responder: true, respuestas: [],
  libro: { id: null, fuente: 'manual', titulo: 'Emma', autor: 'Austen', paginas: 300, tapa_url: null, sinopsis: 'De qué va' }, ...extra,
})
beforeEach(() => {
  for (const m of [c, l]) Object.values(m).forEach((f) => f.mockReset())
  d.sumarLibroDeOtro.mockReset()
  c.verCharla.mockResolvedValue(charla()); c.verRecomendacion.mockResolvedValue(recom())
})

describe('Charla de una frase', () => {
  it('muestra la frase, los comentarios y quién los va a leer', async () => {
    render(<Charla id="f1" />)
    expect(await screen.findByText('Una frase linda')).toBeInTheDocument()
    expect(screen.getByText('Qué buena')).toBeInTheDocument()
    expect(screen.getByText(/amigos de Bea, aunque no sean amigos tuyos/)).toBeInTheDocument()
    expect(screen.queryByText(/Le llegó a/)).toBeNull()
  })

  it('comentar: dos toques mandan uno solo, se vacía y se relee', async () => {
    let soltar!: (v: string) => void
    c.comentar.mockReturnValue(new Promise((r) => { soltar = r }))
    render(<Charla id="f1" />)
    const campo = await screen.findByLabelText('Escribí un comentario')
    await userEvent.type(campo, ' Coincido ')
    const enviar = screen.getByRole('button', { name: 'Enviar' })
    await userEvent.dblClick(enviar)
    expect(c.comentar).toHaveBeenCalledTimes(1)
    expect(c.comentar).toHaveBeenCalledWith('f1', 'Coincido')
    c.verCharla.mockResolvedValue(charla({ comentarios: [msj('c3', 'Coincido', true)] }))
    await act(async () => soltar('c3'))
    expect(campo).toHaveValue('')
    expect(await screen.findByText('Coincido')).toBeInTheDocument()
  })

  it.each([['limite', /Esperá un rato/], ['no_disponible', /ya no está disponible/], ['otro', /Probá de nuevo/]])('si falla (%s) lo dice y conserva lo escrito', async (message, texto) => {
    c.comentar.mockRejectedValue({ message })
    render(<Charla id="f1" />)
    const campo = await screen.findByLabelText('Escribí un comentario')
    await userEvent.type(campo, 'Hola')
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText(texto)).toBeInTheDocument()
    expect(campo).toHaveValue('Hola')
  })

  it('si al volver ya no está disponible, lo escrito no se pierde', async () => {
    render(<Charla id="f1" />)
    await userEvent.type(await screen.findByLabelText('Escribí un comentario'), 'Iba por la mitad')
    c.verCharla.mockResolvedValue(null)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(await screen.findByText('Esta frase ya no está disponible.')).toBeInTheDocument()
    expect(screen.queryByText('Una frase linda')).toBeNull()
    expect(screen.getByLabelText('Lo que estabas escribiendo')).toHaveValue('Iba por la mitad')
  })

  it('avisa que se envió, y si no se pudo actualizar lo dice', async () => {
    c.comentar.mockResolvedValue('x')
    render(<Charla id="f1" />)
    await userEvent.type(await screen.findByLabelText('Escribí un comentario'), 'Hola')
    c.verCharla.mockRejectedValueOnce(new Error('x')).mockResolvedValue(charla({ comentarios: [msj('c9', 'Hola', true)] }))
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(await screen.findByText('Enviado.')).toBeInTheDocument()
    expect(screen.getByText(/No pudimos actualizar la charla/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByText('Hola')).toBeInTheDocument()
    expect(screen.queryByText(/No pudimos actualizar/)).toBeNull()
  })

  it('borro lo mío con confirmación y reporto lo ajeno', async () => {
    c.borrarComentario.mockResolvedValue(true); c.reportarContenido.mockResolvedValue(undefined)
    render(<Charla id="f1" />)
    const lista = await screen.findByRole('list', { name: 'Comentarios' })
    const [ajeno, mio] = within(lista).getAllByRole('listitem')
    expect(within(ajeno).queryByRole('button', { name: /Borrar/ })).toBeNull()
    expect(within(mio).queryByRole('button', { name: /Reportar/ })).toBeNull()
    await userEvent.click(within(mio).getByRole('button', { name: /Borrar/ }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar' }))
    expect(c.borrarComentario).toHaveBeenCalledWith('c2')
    await userEvent.click(within(ajeno).getByRole('button', { name: /Reportar/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Enviar reporte' }))
    expect(c.reportarContenido).toHaveBeenCalledWith('comentario', 'c1', 'spam', '')
  })

  it('«Me llegó» se prende y, si falla, vuelve', async () => {
    render(<Charla id="f1" />)
    const b = await screen.findByRole('button', { name: 'Me llegó' })
    c.meLlego.mockResolvedValueOnce(true)
    await userEvent.click(b)
    expect(c.meLlego).toHaveBeenCalledWith('f1', true)
    expect(b).toHaveAttribute('aria-pressed', 'true')
    c.meLlego.mockRejectedValueOnce(new Error('x'))
    await userEvent.click(b)
    await waitFor(() => expect(b).toHaveAttribute('aria-pressed', 'true'))
  })

  it('en la mía veo a quiénes les llegó; si es solo mía no se puede comentar', async () => {
    c.verCharla.mockResolvedValue(charla({ mia: true, dueno: ana, llegaron: [bea], compartida: false, vis: 'privado' }))
    render(<Charla id="f1" />)
    expect(await screen.findByText('Le llegó a Bea')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Me llegó' })).toBeNull()
    expect(screen.queryByLabelText('Escribí un comentario')).toBeNull()
    expect(screen.getByText(/compartila/i)).toBeInTheDocument()
  })

  it('si no existe o no la puedo ver, lo dice; si falla, deja reintentar', async () => {
    c.verCharla.mockResolvedValue(null)
    const { unmount } = render(<Charla id="f1" />)
    expect(await screen.findByText('Esta frase ya no está disponible.')).toBeInTheDocument()
    unmount()
    c.verCharla.mockRejectedValueOnce(new Error('x')).mockResolvedValue(charla())
    render(<Charla id="f1" />)
    await userEvent.click(await screen.findByRole('button', { name: 'Probá de nuevo' }))
    expect(await screen.findByText('Una frase linda')).toBeInTheDocument()
  })
})

describe('Recomendación', () => {
  it('muestra el libro, el mensaje y el fragmento, se suma y se contesta', async () => {
    d.sumarLibroDeOtro.mockResolvedValue(undefined); c.responderRecomendacion.mockResolvedValue('x')
    render(<Recomendacion id="r1" />)
    for (const t of ['Emma', 'Te va a gustar', 'Un pasaje', 'De qué va']) expect(await screen.findByText(t)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sumar a Por leer' }))
    expect(d.sumarLibroDeOtro).toHaveBeenCalledWith(expect.objectContaining({ paginas: 300, libro: expect.objectContaining({ titulo: 'Emma', fuente: 'manual' }) }))
    await userEvent.type(screen.getByLabelText('Escribile a Bea'), 'Gracias')
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }))
    expect(c.responderRecomendacion).toHaveBeenCalledWith('r1', 'Gracias')
  })

  it('la mía se elimina; si ya no somos amigos no se contesta', async () => {
    c.verRecomendacion.mockResolvedValue(recom({ mia: true, puede_responder: false })); c.borrarRecomendacion.mockResolvedValue(true)
    render(<Recomendacion id="r1" />)
    expect(await screen.findByText(/ya no son amigos/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sumar a Por leer' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar recomendación' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    expect(c.borrarRecomendacion).toHaveBeenCalledWith('r1')
    await waitFor(() => expect(window.location.hash).toBe('#amigos'))
  })
})

it('si dejan de ser amigos mientras escribo, el texto queda a la vista', async () => {
  render(<Recomendacion id="r1" />)
  await userEvent.type(await screen.findByLabelText('Escribile a Bea'), 'Te cuento')
  c.verRecomendacion.mockResolvedValue(recom({ puede_responder: false }))
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(await screen.findByText(/ya no son amigos/)).toBeInTheDocument()
  expect(screen.getByLabelText('Lo que estabas escribiendo')).toHaveValue('Te cuento')
})

describe('Recomendar', () => {
  const ejemplar = { id: 'e1', libro_id: 'l1', paginas: 300, libro: { id: 'l1', titulo: 'Emma', autor: 'Austen', tapa_url: null } } as unknown as Ejemplar
  const frases = [{ id: 'f1', texto: 'Frase privada', pagina: 7, vis: 'privado' }] as unknown as Frase[]
  const amigo = (p: typeof bea, relacion = 'amigo') => ({ ...p, bio: '', relacion, leyendo: [] })
  const montar = () => { const avisar = vi.fn(), onCerrar = vi.fn(); render(<Recomendar ejemplar={ejemplar} frases={frases} avisar={avisar} onCerrar={onCerrar} />); return { avisar, onCerrar } }

  it('pide persona y mensaje, y manda una frase mía como fragmento', async () => {
    l.misLectores.mockResolvedValue([amigo(bea), amigo({ id: 'u3', nombre: 'Caro', foto_url: null }, 'enviada')])
    c.recomendar.mockResolvedValue(1)
    const { avisar, onCerrar } = montar()
    await userEvent.click(await screen.findByRole('button', { name: 'Recomendar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Elegí al menos a una persona')
    expect(screen.queryByRole('checkbox', { name: 'Caro' })).toBeNull()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Bea' }))
    await userEvent.click(screen.getByRole('button', { name: 'Recomendar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escribí un mensaje')
    await userEvent.type(screen.getByLabelText('Tu mensaje'), 'Leelo')
    await userEvent.selectOptions(screen.getByLabelText('Sumar un fragmento'), 'f1')
    expect(screen.getByText(/una copia/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Recomendar' }))
    expect(c.recomendar).toHaveBeenCalledWith({ libro: 'l1', personas: ['u2'], mensaje: 'Leelo', fragmento: 'Frase privada', pagina: 7 })
    expect(avisar).toHaveBeenCalledWith('Se lo recomendaste a Bea.')
    expect(onCerrar).toHaveBeenCalled()
  })

  it('sin amigos lo dice; si falla, queda abierto con lo escrito', async () => {
    l.misLectores.mockResolvedValueOnce([])
    const { container } = render(<Recomendar ejemplar={ejemplar} frases={[]} avisar={vi.fn()} onCerrar={vi.fn()} />)
    expect(await within(container).findByText(/Todavía no tenés amigos/)).toBeInTheDocument()
    container.remove()
    l.misLectores.mockResolvedValue([amigo(bea)]); c.recomendar.mockRejectedValue({ message: 'no_disponible' })
    const { onCerrar } = montar()
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Bea' }))
    await userEvent.type(screen.getByLabelText('Tu mensaje'), 'Leelo')
    await userEvent.click(screen.getByRole('button', { name: 'Recomendar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/ya no es tu amigo/)
    expect(screen.getByLabelText('Tu mensaje')).toHaveValue('Leelo')
    expect(onCerrar).not.toHaveBeenCalled()
  })
})
