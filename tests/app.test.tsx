import { render, screen } from '@testing-library/react'
import App from '../src/App'

describe('App sin sesión', () => {
  it('muestra el título y el botón Entrar', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Bitácora de lectura' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })
})
