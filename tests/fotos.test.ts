import { vi } from 'vitest'
import { comprimirFoto, FotoIlegible, subirFoto } from '../src/lib/fotos'

const getSession = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/cliente', () => ({ cliente: { auth: { getSession } } }))

// jsdom no trae canvas ni createImageBitmap: se simulan.
function simularCanvas(pesos: number[]) {
  const dibujos: unknown[][] = []
  const llamadas: { tipo: string; calidad: number }[] = []
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({ drawImage: (...a: unknown[]) => dibujos.push(a) }),
    toBlob: (cb: (b: Blob | null) => void, tipo: string, calidad: number) => {
      llamadas.push({ tipo, calidad })
      cb(new Blob([new Uint8Array(pesos[Math.min(llamadas.length, pesos.length) - 1])], { type: tipo }))
    },
  }
  const crear = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((t: string) => (t === 'canvas' ? canvas : crear(t))) as typeof document.createElement)
  return { canvas, dibujos, llamadas }
}
const imagen = (w: number, h: number) => vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: w, height: h, close: vi.fn() })))
const archivo = () => new File(['x'], 'f.jpg', { type: 'image/jpeg' })

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('comprimirFoto', () => {
  it('4000x3000 sale de 800x600 en image/webp calidad 0.8', async () => {
    imagen(4000, 3000)
    const { canvas, dibujos, llamadas } = simularCanvas([50_000])
    const blob = await comprimirFoto(archivo())
    expect(createImageBitmap).toHaveBeenCalledWith(expect.any(File), { imageOrientation: 'from-image' })
    expect([canvas.width, canvas.height]).toEqual([800, 600])
    expect(dibujos[0].slice(1)).toEqual([0, 0, 800, 600])
    expect(llamadas).toEqual([{ tipo: 'image/webp', calidad: 0.8 }])
    expect(blob.type).toBe('image/webp')
  })

  it('una foto vertical se achica por el lado mayor y una chica no se agranda', async () => {
    imagen(3000, 4000)
    const a = simularCanvas([1000])
    await comprimirFoto(archivo())
    expect([a.canvas.width, a.canvas.height]).toEqual([600, 800])
    vi.restoreAllMocks()
    imagen(400, 300)
    const b = simularCanvas([1000])
    await comprimirFoto(archivo())
    expect([b.canvas.width, b.canvas.height]).toEqual([400, 300])
  })

  it('si pasa de 300 KB reintenta con 0.6 y después 0.4', async () => {
    imagen(4000, 3000)
    const { llamadas } = simularCanvas([400_000, 350_000, 200_000])
    const blob = await comprimirFoto(archivo())
    expect(llamadas.map((l) => l.calidad)).toEqual([0.8, 0.6, 0.4])
    expect(blob.size).toBe(200_000)
  })

  it('si el motor rechaza la opción con TypeError reintenta una vez sin opciones', async () => {
    const cib = vi.fn().mockRejectedValueOnce(new TypeError('opción')).mockResolvedValueOnce({ width: 100, height: 100, close: vi.fn() })
    vi.stubGlobal('createImageBitmap', cib)
    simularCanvas([1000])
    await comprimirFoto(archivo())
    expect(cib).toHaveBeenCalledTimes(2)
    expect(cib.mock.calls[1]).toHaveLength(1)
  })

  it('una imagen finísima no genera un canvas de 0 px', async () => {
    imagen(4000, 1)
    const { canvas } = simularCanvas([1000])
    await comprimirFoto(archivo())
    expect([canvas.width, canvas.height]).toEqual([800, 1])
  })

  it('un navegador que no genera webp lanza FotoIlegible', async () => {
    imagen(100, 100)
    const { canvas } = simularCanvas([1000])
    canvas.toBlob = (cb: (b: Blob | null) => void) => cb(new Blob(['x'], { type: 'image/png' }))
    await expect(comprimirFoto(archivo())).rejects.toBeInstanceOf(FotoIlegible)
  })

  it('si createImageBitmap rechaza (HEIC) lanza FotoIlegible', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('no decodifica')))
    await expect(comprimirFoto(archivo())).rejects.toBeInstanceOf(FotoIlegible)
  })
})

describe('subirFoto', () => {
  const ok = (cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: 200 })
  beforeEach(() => {
    getSession.mockResolvedValue({ data: { session: { token: 'jwt-123' } } })
    imagen(100, 100); simularCanvas([1000])
  })

  it('pide la URL con el JWT, hace PUT del webp y devuelve la URL pública', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(ok({ urlSubida: 'https://s.test/put', urlPublica: 'https://s.test/pub.webp' }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', f)
    expect(await subirFoto(archivo(), 'tapa')).toBe('https://s.test/pub.webp')
    expect(f.mock.calls[0][0]).toBe('/api/subir-foto')
    expect(f.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer jwt-123' }) })
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ tipo: 'tapa' })
    expect(f.mock.calls[1][0]).toBe('https://s.test/put')
    expect(f.mock.calls[1][1]).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/webp' } })
  })

  it('falla si la API o el PUT responden 4xx, o si no hay sesión', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })))
    await expect(subirFoto(archivo(), 'tapa')).rejects.toThrow()
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(ok({ urlSubida: 'https://s.test/put', urlPublica: 'u' }))
      .mockResolvedValueOnce(new Response(null, { status: 403 })))
    await expect(subirFoto(archivo(), 'tapa')).rejects.toThrow()
    getSession.mockResolvedValue({ data: null })
    await expect(subirFoto(archivo(), 'tapa')).rejects.toThrow()
  })

  it('una foto ilegible se propaga como FotoIlegible sin tocar la red', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('heic')))
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    await expect(subirFoto(archivo(), 'perfil')).rejects.toBeInstanceOf(FotoIlegible)
    expect(f).not.toHaveBeenCalled()
  })
})
