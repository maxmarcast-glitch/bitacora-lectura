import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const d = vi.hoisted(() => ({
  actualizarEjemplar: vi.fn(),
  listarFrasesDeEjemplar: vi.fn(),
  agregarFrase: vi.fn(),
  actualizarFrase: vi.fn(),
  borrarFrase: vi.fn(),
}))
vi.mock('../src/lib/datos', () => d)

import DetalleLibro from '../src/vistas/DetalleLibro'
import type { Ejemplar, Frase } from '../src/lib/tipos'

const e: Ejemplar = {
  id: 'e1', usuario_id: 'u', libro_id: 'l1',
  libro: { id: 'l1', fuente: 'manual', fuente_id: null, isbn: null, titulo: 'Dune', autor: 'Herbert', paginas: null, tapa_url: null, sinopsis: null, creado_por: 'u' },
  estado: 'leyendo', formato: '', genero: '', paginas: 0, pagina_actual: 0, inicio: null, fin: null, motivo: '', puntaje: 0,
  notas: '', notas_vis: 'privado', vis: 'privado', vis_manual: false, enlaces: [],
  creado: '2026-01-01T00:00:00Z', actualizado: '2026-01-01T00:00:00Z',
}
const fr = (id: string, texto: string, extra: Partial<Frase> = {}): Frase => ({ id, usuario_id: 'u', ejemplar_id: 'e1', texto, pagina: null, nota: '', enlace: null, vis: 'privado', creada: '2026-02-01T00:00:00Z', ...extra })

const avisar = vi.fn()
beforeEach(() => {
  Object.values(d).forEach((f) => f.mockReset())
  avisar.mockReset()
  d.listarFrasesDeEjemplar.mockResolvedValue([fr('f1', 'Primera', { pagina: 4, nota: 'ojo' }), fr('f2', 'Segunda', { enlace: { url: 'https://x.test/a', titulo: 'Un link' } })])
})

function abrir() {
  render(<DetalleLibro ejemplar={e} onCambio={vi.fn()} onCerrar={vi.fn()} onEliminar={vi.fn()} onEditar={vi.fn()} avisar={avisar} />)
  return userEvent.setup()
}

describe('DetalleLibro: frases del libro', () => {
  it('lista las frases con página, nota y link', async () => {
    abrir()
    expect(await screen.findByRole('heading', { name: 'Frases de este libro (2)' })).toBeInTheDocument()
    expect(screen.getByText('Primera')).toBeInTheDocument()
    expect(screen.getByText(/pág\. 4/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Un link/ })).toHaveAttribute('href', 'https://x.test/a')
    expect(d.listarFrasesDeEjemplar).toHaveBeenCalledWith('e1')
  })

  it('agrega una frase al libro con un link', async () => {
    d.agregarFrase.mockImplementation(async (x: Record<string, unknown>) => ({ ...x, id: 'f3', usuario_id: 'u', vis: 'amigos', creada: 'x' }))
    const u = abrir()
    await screen.findByText('Primera')
    await u.click(screen.getByRole('button', { name: 'Agregar una frase' }))
    const dlg = screen.getByRole('dialog', { name: 'Agregar frase' })
    await u.type(within(dlg).getByLabelText('Frase'), 'Tercera')
    await u.click(within(dlg).getByRole('button', { name: 'Guardar frase' }))
    expect(d.agregarFrase).toHaveBeenCalledWith({ ejemplar_id: 'e1', texto: 'Tercera', pagina: null, nota: '', enlace: null })
    expect(await screen.findByRole('heading', { name: 'Frases de este libro (3)' })).toBeInTheDocument()
    expect(avisar).toHaveBeenCalledWith('Se guardó la frase.')
  })

  it('si falla el alta avisa y mantiene el texto', async () => {
    d.agregarFrase.mockRejectedValue(new Error('x'))
    const u = abrir()
    await screen.findByText('Primera')
    await u.click(screen.getByRole('button', { name: 'Agregar una frase' }))
    const dlg = screen.getByRole('dialog', { name: 'Agregar frase' })
    await u.type(within(dlg).getByLabelText('Frase'), 'Se queda')
    await u.click(within(dlg).getByRole('button', { name: 'Guardar frase' }))
    await waitFor(() => expect(avisar).toHaveBeenCalledWith('No se pudo guardar la frase. Probá de nuevo.', true))
    expect(within(dlg).getByLabelText('Frase')).toHaveValue('Se queda')
  })

  it('edita una frase', async () => {
    d.actualizarFrase.mockImplementation(async (id: string, c: Partial<Frase>) => ({ ...fr(id, 'x'), ...c }))
    const u = abrir()
    await screen.findByText('Primera')
    await u.click(screen.getAllByRole('button', { name: 'Editar frase' })[0])
    const dlg = screen.getByRole('dialog', { name: 'Editar frase' })
    await u.clear(within(dlg).getByLabelText('Frase'))
    await u.type(within(dlg).getByLabelText('Frase'), 'Editada')
    await u.click(within(dlg).getByRole('button', { name: 'Guardar frase' }))
    expect(d.actualizarFrase).toHaveBeenCalledWith('f1', { texto: 'Editada', pagina: 4, nota: 'ojo', enlace: null })
    expect(await screen.findByText('Editada')).toBeInTheDocument()
  })

  it('borra con aviso "Deshacer" que restaura', async () => {
    const restaurar = vi.fn().mockResolvedValue(undefined)
    d.borrarFrase.mockResolvedValue(restaurar)
    const u = abrir()
    await screen.findByText('Primera')
    await u.click(screen.getAllByRole('button', { name: 'Eliminar frase' })[0])
    expect(d.borrarFrase).toHaveBeenCalledWith('f1')
    await waitFor(() => expect(screen.queryByText('Primera')).toBeNull())
    expect(avisar).toHaveBeenCalledWith('Se eliminó la frase.', false, 'Deshacer', expect.any(Function))
    d.listarFrasesDeEjemplar.mockClear()
    await avisar.mock.calls[0][3]()
    expect(restaurar).toHaveBeenCalled()
    expect(d.listarFrasesDeEjemplar).toHaveBeenCalled()
  })
})
