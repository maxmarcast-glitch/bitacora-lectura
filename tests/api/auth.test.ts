// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import handler from '../../api/auth'

const APP = 'https://app.test'
const pedir = (ruta: string, init?: RequestInit) => handler.fetch(new Request(`${APP}${ruta}`, init))
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubEnv('NEON_AUTH_JWKS_URL', 'https://neon.test/neondb/auth/.well-known/jwks.json')
  fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

const enviado = () => {
  const [url, init] = fetchMock.mock.calls[0] as [string | URL, RequestInit]
  return { url: String(url), init, headers: new Headers(init.headers) }
}

describe('/api/auth', () => {
  it('reenvía ruta, método, cuerpo y parámetros a Neon Auth', async () => {
    await pedir('/api/auth/sign-in/email?a=1', { method: 'POST', headers: { Origin: APP, 'Content-Type': 'application/json' }, body: '{"x":1}' })
    const { url, init, headers } = enviado()
    expect(url).toBe('https://neon.test/neondb/auth/sign-in/email?a=1')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"x":1}')
    expect(headers.get('origin')).toBe(APP)
  })

  it('entiende la ruta que arma el rewrite de Vercel y no la manda como parámetro', async () => {
    await pedir('/api/auth?ruta=get-session&b=2')
    expect(enviado().url).toBe('https://neon.test/neondb/auth/get-session?b=2')
  })

  it('no manda x-forwarded-host (Neon lo rechaza) ni cookies ajenas', async () => {
    await pedir('/api/auth/get-session', { headers: { 'X-Forwarded-Host': 'app.test', Cookie: 'otra=1; __Secure-neon-auth.session_token=abc' } })
    expect(enviado().headers.has('x-forwarded-host')).toBe(false)
    expect(enviado().headers.get('cookie')).toBe('__Secure-neon-auth.session_token=abc')
  })

  it('deja todas las cookies como propias de la app', async () => {
    const h = new Headers({ 'set-auth-jwt': 'jwt' })
    h.append('Set-Cookie', '__Secure-neon-auth.session_token=abc; Max-Age=60; Domain=neon.test; Path=/; HttpOnly; Secure; SameSite=None; Partitioned')
    h.append('Set-Cookie', '__Secure-neon-auth.otra=2; Path=/neondb/auth; Secure; SameSite=None')
    fetchMock.mockResolvedValue(new Response('{}', { headers: h }))
    const r = await pedir('/api/auth/get-session')
    expect(r.headers.getSetCookie()).toEqual([
      '__Secure-neon-auth.session_token=abc; Max-Age=60; HttpOnly; Secure; Path=/; SameSite=Lax',
      '__Secure-neon-auth.otra=2; Secure; Path=/; SameSite=Lax',
    ])
    expect(r.headers.get('set-auth-jwt')).toBe('jwt')
    expect(r.headers.get('cache-control')).toBe('no-store')
  })

  it('no deja salir de la ruta de cuentas', async () => {
    for (const ruta of ['/api/auth?ruta=../../otra', '/api/auth?ruta=%2F%2Fmalo.test', '/api/auth?ruta=a%5C..%5Cb', '/api/auth']) {
      expect((await pedir(ruta)).status).toBe(404)
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('conserva el error de Neon y responde 502 si no contesta', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"code":"X"}', { status: 401 }))
    const r = await pedir('/api/auth/sign-in/email', { method: 'POST', body: '{}' })
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ code: 'X' })
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await pedir('/api/auth/get-session')).status).toBe(502)
  })
})
