// @vitest-environment node
import { generateKeyPair, SignJWT } from 'jose'
import { vi } from 'vitest'

const par = await generateKeyPair('EdDSA')
vi.mock('jose', async (original) => ({
  ...(await original<typeof import('jose')>()),
  createRemoteJWKSet: () => async () => par.publicKey,
}))
const dns = vi.hoisted(() => ({ lookup: vi.fn() }))
vi.mock('node:dns/promises', () => dns)

import handler from '../../api/vista-previa'

process.env.NEON_AUTH_JWKS_URL = 'https://auth.test/.well-known/jwks.json'

const jwt = () => new SignJWT({}).setProtectedHeader({ alg: 'EdDSA' }).setSubject('u1').setIssuer('https://auth.test').setIssuedAt().setExpirationTime('5m').sign(par.privateKey)
const pedir = async (url: string, auth = true) =>
  handler.fetch(new Request(`http://localhost/api/vista-previa?url=${encodeURIComponent(url)}`, { headers: auth ? { Authorization: `Bearer ${await jwt()}` } : {} }))

const html = (cuerpo: string, tipo = 'text/html; charset=utf-8', extra: ResponseInit = {}) =>
  new Response(cuerpo, { status: 200, ...extra, headers: { 'Content-Type': tipo, ...(extra.headers as Record<string, string>) } })
const redirigir = (a: string, status = 302) => new Response(null, { status, headers: { Location: a } })

const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  dns.lookup.mockReset()
  dns.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }])
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('GET /api/vista-previa: autenticación', () => {
  it('sin JWT responde 401 y no sale a la red', async () => {
    const r = await pedir('https://ejemplo.test/', false)
    expect(r.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(dns.lookup).not.toHaveBeenCalled()
  })
})

describe('GET /api/vista-previa: título e imagen', () => {
  it('toma og:title por sobre <title> y og:image', async () => {
    fetchMock.mockResolvedValue(html('<head><title>Otro</title><meta property="og:title" content="Reseña de Rayuela"><meta property="og:image" content="https://cdn.test/a.jpg"></head>'))
    const r = await pedir('https://ejemplo.test/nota')
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ titulo: 'Reseña de Rayuela', imagen: 'https://cdn.test/a.jpg' })
  })

  it('sin og:title usa <title>, decodifica entidades y recorta a 200', async () => {
    fetchMock.mockResolvedValue(html(`<title>\n  Cortázar &amp; &quot;Rayuela&quot; &#233; &#x41; ${'x'.repeat(300)}</title>`))
    const { titulo } = (await (await pedir('https://ejemplo.test/')).json()) as { titulo: string }
    expect(titulo.startsWith('Cortázar & "Rayuela" é A xxx')).toBe(true)
    expect(titulo).toHaveLength(200)
  })

  it('acepta og:title con el content antes del property y comillas simples', async () => {
    fetchMock.mockResolvedValue(html(`<meta content='Hola' property='og:title'>`))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({ titulo: 'Hola' })
  })

  it('convierte og:image relativa en absoluta contra la URL final', async () => {
    fetchMock.mockResolvedValueOnce(redirigir('https://final.test/dir/pagina'))
    fetchMock.mockResolvedValueOnce(html('<meta property="og:image" content="/img/tapa.png">'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({ imagen: 'https://final.test/img/tapa.png' })
  })

  it('descarta og:image que no es http(s)', async () => {
    fetchMock.mockResolvedValue(html('<title>T</title><meta property="og:image" content="javascript:alert(1)"><meta property="og:image" content="data:image/png;base64,AAA">'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({ titulo: 'T' })
  })

  it('una página sin metadatos devuelve {}', async () => {
    fetchMock.mockResolvedValue(html('<p>hola</p>'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
  })
})

describe('GET /api/vista-previa: SSRF', () => {
  it.each([
    'http://127.0.0.1/', 'http://10.1.2.3/', 'http://172.16.0.1/', 'http://172.31.255.255/', 'http://192.168.1.1/',
    'http://169.254.169.254/latest/meta-data', 'http://0.0.0.0/', 'http://100.64.0.1/', 'http://[::1]/', 'http://[fc00::1]/',
    'http://[fe80::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:1]/', 'http://2130706433/', 'http://0x7f.1/',
  ])('rechaza el host literal %s con {} y sin salir a la red', async (url) => {
    const r = await pedir(url)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({})
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([['10.0.0.5'], ['127.0.0.1'], ['192.168.0.9'], ['169.254.1.1'], ['::1'], ['fe80::abcd'], ['fd12::1'], ['::ffff:10.0.0.1'], ['172.20.0.1']])(
    'rechaza un nombre que resuelve a %s', async (ip) => {
      dns.lookup.mockResolvedValue([{ address: ip, family: ip.includes(':') ? 6 : 4 }])
      expect(await (await pedir('https://interno.test/')).json()).toEqual({})
      expect(fetchMock).not.toHaveBeenCalled()
    })

  it('rechaza si CUALQUIERA de las direcciones resueltas es privada', async () => {
    dns.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.1', family: 4 }])
    expect(await (await pedir('https://mixto.test/')).json()).toEqual({})
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('un redirect a una IP privada (literal) devuelve {}', async () => {
    fetchMock.mockResolvedValueOnce(redirigir('http://169.254.169.254/latest/meta-data'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('un redirect a un nombre que resuelve a IP privada devuelve {}', async () => {
    dns.lookup.mockImplementation(async (h: string) => [{ address: h === 'malo.test' ? '192.168.1.5' : '93.184.216.34', family: 4 }])
    fetchMock.mockResolvedValueOnce(redirigir('https://malo.test/x'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sigue hasta 3 redirects y corta en el cuarto', async () => {
    fetchMock.mockImplementation(async () => redirigir('https://ejemplo.test/otra'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
    expect(fetchMock).toHaveBeenCalledTimes(4)

    fetchMock.mockReset()
    fetchMock.mockResolvedValueOnce(redirigir('/a')).mockResolvedValueOnce(redirigir('/b')).mockResolvedValueOnce(redirigir('/c'))
      .mockResolvedValueOnce(html('<title>Llegó</title>'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({ titulo: 'Llegó' })
  })

  it('pide con redirect manual', async () => {
    fetchMock.mockResolvedValue(html('<title>T</title>'))
    await pedir('https://ejemplo.test/')
    expect(fetchMock.mock.calls[0][1].redirect).toBe('manual')
  })

  it.each(['ftp://ejemplo.test/', 'file:///etc/passwd', 'javascript:alert(1)', 'notaurl', ''])('rechaza %s', async (url) => {
    expect(await (await pedir(url)).json()).toEqual({})
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('un redirect a otro esquema devuelve {}', async () => {
    fetchMock.mockResolvedValueOnce(redirigir('file:///etc/passwd'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
  })

  it('si el DNS falla devuelve {}', async () => {
    dns.lookup.mockRejectedValue(new Error('ENOTFOUND'))
    const r = await pedir('https://noexiste.test/')
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({})
  })
})

describe('GET /api/vista-previa: puertos y meta con >', () => {
  it('solo acepta puertos por defecto, en la URL inicial y en cada redirect', async () => {
    expect(await (await pedir('https://ejemplo.test:8080/')).json()).toEqual({})
    expect(await (await pedir('http://ejemplo.test:6379/')).json()).toEqual({})
    expect(fetchMock).not.toHaveBeenCalled()
    fetchMock.mockResolvedValueOnce(redirigir('http://ejemplo.test:8080/x'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockResolvedValue(html('<title>Ok</title>'))
    expect(await (await pedir('https://ejemplo.test:443/')).json()).toEqual({ titulo: 'Ok' })
  })

  it('un content con ">" adentro no corta la etiqueta meta', async () => {
    fetchMock.mockResolvedValue(html('<meta property="og:title" content="a > b"><meta property="og:image" content="https://i.test/x.png">'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({ titulo: 'a > b', imagen: 'https://i.test/x.png' })
  })
})

describe('GET /api/vista-previa: HTML hostil no bloquea (tiempo lineal)', () => {
  it.each([['<meta '], ["<meta '"], ['<meta "'], ['<title '], ['<meta a="1" '] ])('100k repeticiones de %s terminan en menos de 200 ms', async (trozo) => {
    fetchMock.mockImplementation(async () => html(trozo.repeat(100_000)))
    await pedir('https://ejemplo.test/') // calienta JWT/jose
    const antes = performance.now()
    const r = await pedir('https://ejemplo.test/')
    const ms = performance.now() - antes
    expect(await r.json()).toEqual({})
    expect(ms).toBeLessThan(200)
  })
})

describe('GET /api/vista-previa: atributos hostiles y mayúsculas Unicode', () => {
  it.each([
    ['nombre largo sin =', '<meta ' + 'a'.repeat(64000) + '>'],
    ['nombre con guiones', '<meta ' + 'a-'.repeat(32000) + '>'],
    ['muchos a=', '<meta ' + 'a='.repeat(20000) + '>'],
    ['valor largo', '<meta a="' + 'x'.repeat(64000) + '">'],
    ['muchos espacios', '<meta a' + ' '.repeat(60000) + '=' + ' '.repeat(60000) + 'b>'],
    ['muchas comillas', '<meta ' + '="'.repeat(30000) + '>'],
    ['muchos tags cortos', '<meta a=b>'.repeat(50000)],
  ])('%s: menos de 200 ms', async (_n, cuerpo) => {
    fetchMock.mockImplementation(async () => html(cuerpo))
    await pedir('https://ejemplo.test/')
    const antes = performance.now()
    await (await pedir('https://ejemplo.test/')).json()
    expect(performance.now() - antes).toBeLessThan(200)
  })

  it('İ antes de las etiquetas no desalinea los índices', async () => {
    fetchMock.mockResolvedValue(html('İİİİİ<meta property="og:image" content="https://i.test/x.png"><meta property="og:title" content="Con İ"><TITLE>Otro</TITLE>'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({ titulo: 'Con İ', imagen: 'https://i.test/x.png' })
    fetchMock.mockResolvedValue(html('İİİİİ<head><title>Titulo</title></head>'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({ titulo: 'Titulo' })
  })
})

describe('GET /api/vista-previa: respuesta remota', () => {
  it('una respuesta que no es text/html devuelve {}', async () => {
    fetchMock.mockResolvedValue(html('<title>No</title>', 'application/json'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
    fetchMock.mockResolvedValue(html('<title>No</title>', 'application/pdf'))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
  })

  it('un status de error devuelve {}', async () => {
    fetchMock.mockResolvedValue(html('<title>Caído</title>', 'text/html', { status: 500 }))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({})
  })

  it('si fetch tira, devuelve {}', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    const r = await pedir('https://ejemplo.test/')
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({})
  })

  it('lee como máximo 512 KB y cancela el stream', async () => {
    let enviados = 0
    let cancelado = false
    const trozo = new TextEncoder().encode('a'.repeat(64 * 1024))
    const stream = new ReadableStream<Uint8Array>({
      pull(c) { enviados += trozo.length; c.enqueue(trozo) },
      cancel() { cancelado = true },
    })
    fetchMock.mockResolvedValue(new Response(stream, { headers: { 'Content-Type': 'text/html' } }))
    const r = await pedir('https://ejemplo.test/')
    expect(await r.json()).toEqual({})
    expect(cancelado).toBe(true)
    expect(enviados).toBeLessThanOrEqual(512 * 1024 + 2 * 64 * 1024)
  })

  it('un título que queda dentro de los primeros 512 KB se encuentra aunque el cuerpo sea enorme', async () => {
    const cabeza = new TextEncoder().encode('<title>Temprano</title>')
    const relleno = new TextEncoder().encode('a'.repeat(64 * 1024))
    let primero = true
    const stream = new ReadableStream<Uint8Array>({ pull(c) { c.enqueue(primero ? cabeza : relleno); primero = false } })
    fetchMock.mockResolvedValue(new Response(stream, { headers: { 'Content-Type': 'text/html' } }))
    expect(await (await pedir('https://ejemplo.test/')).json()).toEqual({ titulo: 'Temprano' })
  })

  it('corta a los 4 s si el servidor no responde', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    fetchMock.mockImplementation((_u: string, init: RequestInit) => new Promise((_ok, mal) => {
      init.signal!.addEventListener('abort', () => mal(new DOMException('aborted', 'AbortError')))
    }))
    const p = pedir('https://lento.test/')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled()) // el reloj de 4 s ya corre
    await vi.advanceTimersByTimeAsync(4001)
    const r = await p
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({})
  })

  it('corta a los 4 s si el cuerpo se queda colgado', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('<head>')) } })
    fetchMock.mockResolvedValue(new Response(stream, { headers: { 'Content-Type': 'text/html' } }))
    const p = pedir('https://lento.test/')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled()) // el reloj de 4 s ya corre
    await vi.advanceTimersByTimeAsync(4001)
    expect(await (await p).json()).toEqual({})
  })
})
