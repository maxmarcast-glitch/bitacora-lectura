import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

type Manejador = (e: unknown) => void

function cargarSw(origen = 'https://app.test') {
  const almacenes = new Map<string, Map<string, Response>>()
  const guardados = () => almacenes.get('bitacora-shell-v2')
  const abrir = (n: string) => {
    if (!almacenes.has(n)) almacenes.set(n, new Map())
    const m = almacenes.get(n)!
    return Promise.resolve({
      addAll: async (urls: string[]) => { for (const u of urls) m.set(new URL(u, origen).href, new Response('shell')) },
      put: async (r: Request | string, res: Response) => { m.set(typeof r === 'string' ? new URL(r, origen).href : r.url, res) },
    })
  }
  const caches = {
    open: abrir,
    keys: async () => [...almacenes.keys()],
    delete: async (n: string) => almacenes.delete(n),
    match: async (r: Request | string) => {
      const k = typeof r === 'string' ? new URL(r, origen).href : r.url
      for (const m of almacenes.values()) if (m.has(k)) return m.get(k)
      return undefined
    },
  }
  const manejadores: Record<string, Manejador> = {}
  let red: (req: Request) => Promise<Response> = async () => new Response('ok')
  const self = { location: { origin: origen }, addEventListener: (t: string, f: Manejador) => { manejadores[t] = f }, skipWaiting: () => {}, clients: { claim: () => {} } }
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, fetch: (r: Request) => red(r), URL, Response, Promise })
  return {
    almacenes, guardados, manejadores,
    ponerRed: (f: typeof red) => { red = f },
    async peticion(url: string, init: { mode?: string; method?: string } = {}) {
      const req = Object.assign(new Request(url, { method: init.method ?? 'GET' }), {}) as Request
      Object.defineProperty(req, 'mode', { value: init.mode ?? 'cors' })
      let respuesta: Promise<Response> | undefined
      const esperas: Promise<unknown>[] = []
      manejadores.fetch({ request: req, respondWith: (p: Promise<Response>) => { respuesta = p }, waitUntil: (p: Promise<unknown>) => esperas.push(p) })
      const res = respuesta ? await respuesta.catch((e) => { throw e }) : undefined
      await new Promise((r) => setTimeout(r, 0))
      return res
    },
  }
}

function respuesta(cuerpo: string, extra: { status?: number; type?: string } = {}) {
  const r = new Response(cuerpo, { status: extra.status ?? 200 })
  if (extra.type) Object.defineProperty(r, 'type', { value: extra.type })
  else Object.defineProperty(r, 'type', { value: 'basic' })
  return r
}

describe('service worker: redirecciones', () => {
  it('no guarda una navegación a / que vino de una redirección', async () => {
    const sw = cargarSw()
    const r = respuesta('<html>')
    Object.defineProperty(r, 'redirected', { value: true })
    sw.ponerRed(async () => r)
    await sw.peticion('https://app.test/', { mode: 'navigate' })
    expect(sw.guardados()?.has('https://app.test/') ?? false).toBe(false)
  })
})

describe('service worker', () => {
  it('usa la caché v2 y borra las viejas al activarse', async () => {
    const sw = cargarSw()
    await new Promise<void>((ok) => sw.manejadores.install({ waitUntil: (p: Promise<unknown>) => void p.then(() => ok()) }))
    sw.almacenes.set('bitacora-shell-v1', new Map())
    await new Promise<void>((ok) => sw.manejadores.activate({ waitUntil: (p: Promise<unknown>) => void p.then(() => ok()) }))
    expect([...sw.almacenes.keys()]).toEqual(['bitacora-shell-v2'])
  })

  it('nunca intercepta /api/', async () => {
    const sw = cargarSw()
    let atendio = false
    sw.manejadores.fetch({ request: new Request('https://app.test/api/subir-foto'), respondWith: () => { atendio = true }, waitUntil: () => {} })
    expect(atendio).toBe(false)
  })

  it('no intercepta pedidos a otros orígenes ni que no sean GET', async () => {
    const sw = cargarSw()
    let atendio = false
    const e = (r: Request) => ({ request: r, respondWith: () => { atendio = true }, waitUntil: () => {} })
    sw.manejadores.fetch(e(new Request('https://otro.test/x.js')))
    sw.manejadores.fetch(e(new Request('https://app.test/x', { method: 'POST', body: 'a' })))
    expect(atendio).toBe(false)
  })

  it('cachea un asset ok de tipo basic', async () => {
    const sw = cargarSw()
    sw.ponerRed(async () => respuesta('js'))
    await sw.peticion('https://app.test/assets/a.js')
    expect(sw.guardados()?.has('https://app.test/assets/a.js')).toBe(true)
  })

  it('no cachea respuestas con error ni opacas', async () => {
    const sw = cargarSw()
    sw.ponerRed(async () => respuesta('no', { status: 500 }))
    await sw.peticion('https://app.test/assets/b.js')
    sw.ponerRed(async () => respuesta('op', { type: 'opaque' }))
    await sw.peticion('https://app.test/assets/c.js')
    expect(sw.guardados()?.has('https://app.test/assets/b.js') ?? false).toBe(false)
    expect(sw.guardados()?.has('https://app.test/assets/c.js') ?? false).toBe(false)
  })

  it('una navegación a / se guarda bajo "/" y otras navegaciones no se guardan', async () => {
    const sw = cargarSw()
    sw.ponerRed(async () => respuesta('<html>'))
    await sw.peticion('https://app.test/?x=1', { mode: 'navigate' })
    await sw.peticion('https://app.test/cualquier/cosa', { mode: 'navigate' })
    expect(sw.guardados()?.has('https://app.test/')).toBe(true)
    expect(sw.guardados()?.has('https://app.test/?x=1') ?? false).toBe(false)
    expect(sw.guardados()?.has('https://app.test/cualquier/cosa') ?? false).toBe(false)
  })

  it('sin red, una navegación recibe el shell y un asset sin caché da error de red', async () => {
    const sw = cargarSw()
    await new Promise<void>((ok) => sw.manejadores.install({ waitUntil: (p: Promise<unknown>) => void p.then(() => ok()) }))
    sw.ponerRed(async () => { throw new Error('offline') })
    const nav = await sw.peticion('https://app.test/loquesea', { mode: 'navigate' })
    expect(await nav!.text()).toBe('shell')
    expect((await sw.peticion('https://app.test/assets/z.js'))!.type).toBe('error')
  })
})
