import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'

const i = vi.hoisted(() => ({ importar: vi.fn() }))
vi.mock('../src/lib/importar', async (orig) => ({ ...(await orig<typeof import('../src/lib/importar')>()), importar: i.importar }))

import Importar from '../src/vistas/Importar'

const valido = JSON.stringify({ version: 1, exportado: 'x', meta: 0, libros: [{ titulo: 'A' }, { titulo: 'B' }] })
const pegar = async (t: string) => { await userEvent.click(screen.getByLabelText('Texto exportado')); await userEvent.paste(t) }

beforeEach(() => { i.importar.mockReset() })

describe('Importar', () => {
  it('con un texto que no es una exportación avisa y no importa', async () => {
    render(<Importar />)
    await pegar('hola')
    await userEvent.click(screen.getByRole('button', { name: 'Importar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ese texto no es una exportación de la Bitácora')
    expect(i.importar).not.toHaveBeenCalled()
  })
  it('muestra el avance y después el resumen', async () => {
    let cortar!: (r: unknown) => void
    i.importar.mockImplementation((_e: unknown, prog: (n: number, t: number) => void) => new Promise((ok) => { prog(1, 2); cortar = ok }))
    render(<Importar />)
    await pegar(valido)
    await userEvent.click(screen.getByRole('button', { name: 'Importar' }))
    expect(await screen.findByText('Importando 1 de 2…')).toBeInTheDocument()
    cortar({ libros: 2, frases: 3, aMano: 1, yaEstaban: 0, saltados: [], sinBuscar: 0, conError: [], metaGuardada: true })
    expect(await screen.findByText('Se importaron 2 libros y 3 frases (1 cargado a mano)')).toBeInTheDocument()
    expect(screen.queryByText(/Importando/)).not.toBeInTheDocument()
  })
  it('lista los títulos con error', async () => {
    i.importar.mockResolvedValue({ libros: 1, frases: 0, aMano: 0, yaEstaban: 2, saltados: ['Z'], sinBuscar: 0, conError: ['B'], metaGuardada: true })
    render(<Importar />)
    await pegar(valido)
    await userEvent.click(screen.getByRole('button', { name: 'Importar' }))
    expect(await screen.findByText('Se importó 1 libro y 0 frases (0 cargados a mano) (2 ya estaban) · 1 con error')).toBeInTheDocument()
    expect(screen.getByText('B')).toBeInTheDocument()
    expect(screen.getByText('Z')).toBeInTheDocument()
  })
  it('con más de 2000 libros avisa el máximo', async () => {
    render(<Importar />)
    const libros = Array.from({ length: 2001 }, () => ({ titulo: 'A' }))
    await userEvent.click(screen.getByLabelText('Texto exportado'))
    await userEvent.paste(JSON.stringify({ version: 1, libros }))
    await userEvent.click(screen.getByRole('button', { name: 'Importar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Son demasiados libros para importar de una vez (máximo 2000).')
    expect(i.importar).not.toHaveBeenCalled()
  })
  it('si la importación revienta entera avisa y deja reintentar', async () => {
    i.importar.mockRejectedValue(new Error('x'))
    render(<Importar />)
    await pegar(valido)
    await userEvent.click(screen.getByRole('button', { name: 'Importar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos importar')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Importar' })).toBeEnabled())
  })
})
