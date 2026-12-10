import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const d = vi.hoisted(() => ({
  listarEjemplares: vi.fn(), listarFrases: vi.fn(), obtenerPerfil: vi.fn(), guardarPerfil: vi.fn(),
}))
vi.mock('../src/lib/datos', () => d)

import Resumen from '../src/vistas/Resumen'
import type { Ejemplar } from '../src/lib/tipos'

const leido = (id: string, fin: string): Ejemplar => ({
  id, usuario_id: 'u', libro_id: id,
  libro: { id, fuente: 'manual', fuente_id: null, isbn: null, titulo: 'T' + id, autor: 'A', paginas: null, tapa_url: null, sinopsis: null, creado_por: 'u' },
  estado: 'leido', formato: '', genero: '', paginas: 10, pagina_actual: 0, inicio: null, fin, motivo: '', puntaje: 0,
  notas: '', notas_vis: 'privado', vis: 'privado', vis_manual: false, enlaces: [], creado: '', actualizado: '',
})

function montar(meta: number, n: number) {
  d.listarEjemplares.mockResolvedValue(Array.from({ length: n }, (_, i) => leido(String(i), '2026-02-01')))
  d.listarFrases.mockResolvedValue([])
  d.obtenerPerfil.mockResolvedValue({ id: 'u', meta_anual: meta })
  render(<Resumen anio={2026} />)
}

beforeEach(() => Object.values(d).forEach((f) => f.mockReset()))

describe('Resumen: meta', () => {
  it('sin meta invita a ponerse una', async () => {
    montar(0, 1)
    expect(await screen.findByText(/Ponete una cantidad de libros/)).toBeInTheDocument()
  })
  it('con meta sin cumplir muestra cuántos faltan', async () => {
    montar(5, 2)
    expect(await screen.findByText('Llevás 2 de 5 libros. Te faltan 3.')).toBeInTheDocument()
  })
  it('con meta cumplida lo festeja', async () => {
    montar(2, 3)
    expect(await screen.findByText('Cumpliste tu meta: 3 de 2 libros.')).toBeInTheDocument()
  })
  it('guarda la meta en el perfil', async () => {
    montar(0, 0)
    d.guardarPerfil.mockResolvedValue({ id: 'u', meta_anual: 12 })
    await userEvent.type(await screen.findByLabelText(/Libros por año/), '12')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar meta' }))
    await waitFor(() => expect(d.guardarPerfil).toHaveBeenCalledWith({ meta_anual: 12 }))
    expect(await screen.findByText('Llevás 0 de 12 libros. Te faltan 12.')).toBeInTheDocument()
  })
  it('si falla el guardado avisa y conserva lo escrito', async () => {
    montar(0, 0)
    d.guardarPerfil.mockRejectedValue(new Error('x'))
    const campo = await screen.findByLabelText(/Libros por año/)
    await userEvent.type(campo, '7')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar meta' }))
    expect(await screen.findByText(/No pudimos guardar la meta/)).toBeInTheDocument()
    expect(campo).toHaveValue(7)
  })
})
