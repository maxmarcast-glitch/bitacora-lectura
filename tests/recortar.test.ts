import { recortar } from '../src/lib/recortar'

describe('recortar', () => {
  it('deja igual lo corto y corta lo largo', () => {
    expect(recortar('hola', 10)).toBe('hola')
    expect(recortar('abcdef', 3)).toBe('abc')
  })

  it('no parte un emoji (par sustituto) al cortar', () => {
    const r = recortar('ab😀cd', 3)
    expect(r).toBe('ab')
    expect(() => encodeURIComponent(r)).not.toThrow()
  })
})
