// @vitest-environment node
import { errors, generateKeyPair, SignJWT } from 'jose'
import { vi } from 'vitest'

const jwks = vi.hoisted(() => ({ falla: null as Error | null }))
const par = await generateKeyPair('EdDSA')
// JWKS mockeado: sin red, la clave pública sale del par generado acá.
vi.mock('jose', async (original) => ({
  ...(await original<typeof import('jose')>()),
  createRemoteJWKSet: () => async () => {
    if (jwks.falla) throw jwks.falla
    return par.publicKey
  },
}))
const firmar = vi.hoisted(() => vi.fn())
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: firmar }))

import handler from '../../api/subir-foto'

process.env.NEON_AUTH_JWKS_URL = 'https://auth.test/.well-known/jwks.json'
process.env.NEON_STORAGE_ENDPOINT = 'https://storage.test/'
process.env.NEON_STORAGE_KEY_ID = 'id'
process.env.NEON_STORAGE_SECRET = 'secreto'
process.env.NEON_STORAGE_BUCKET = 'fotos'

const ISS = 'https://auth.test'
const token = (sub = 'user-1', exp: string | number = '5m', clave = par.privateKey, iss = ISS) =>
  new SignJWT({}).setProtectedHeader({ alg: 'EdDSA' }).setSubject(sub).setIssuer(iss).setIssuedAt().setExpirationTime(exp).sign(clave)

const pedir = (cuerpo: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  handler.fetch(new Request('http://localhost/api/subir-foto', {
    method, headers: { 'Content-Type': 'application/json', ...headers }, body: method === 'POST' ? JSON.stringify(cuerpo) : undefined,
  }))

beforeEach(() => { jwks.falla = null; firmar.mockReset(); firmar.mockImplementation(async (_c, cmd) => `https://firmada.test/${cmd.input.Key}?X-Sig=1`) })

describe('POST /api/subir-foto', () => {
  it('sin Authorization responde 401 y no firma nada', async () => {
    const r = await pedir({ tipo: 'tapa' })
    expect(r.status).toBe(401)
    expect(firmar).not.toHaveBeenCalled()
  })

  it('con un token mal firmado o vencido responde 401', async () => {
    const otra = await generateKeyPair('EdDSA')
    expect((await pedir({ tipo: 'tapa' }, { Authorization: `Bearer ${await token('u', '5m', otra.privateKey)}` })).status).toBe(401)
    expect((await pedir({ tipo: 'tapa' }, { Authorization: `Bearer ${await token('u', Math.floor(Date.now() / 1000) - 60)}` })).status).toBe(401)
    expect((await pedir({ tipo: 'tapa' }, { Authorization: 'Bearer basura' })).status).toBe(401)
  })

  it('un token con otro issuer o con otro algoritmo responde 401', async () => {
    expect((await pedir({ tipo: 'tapa' }, { Authorization: `Bearer ${await token('u', '5m', par.privateKey, 'https://otro.test')}` })).status).toBe(401)
    const rs = await generateKeyPair('RS256')
    const t = await new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setSubject('u').setIssuer(ISS).setExpirationTime('5m').sign(rs.privateKey)
    expect((await pedir({ tipo: 'tapa' }, { Authorization: `Bearer ${t}` })).status).toBe(401)
    expect(firmar).not.toHaveBeenCalled()
  })

  it('si el JWKS no se puede leer responde 500 genérico, no 401', async () => {
    jwks.falla = new TypeError('fetch failed')
    const r = await pedir({ tipo: 'tapa' }, { Authorization: `Bearer ${await token()}` })
    expect(r.status).toBe(500)
    expect(await r.json()).toEqual({ error: 'Error del servidor' })
    jwks.falla = new errors.JWKSTimeout()
    expect((await pedir({ tipo: 'tapa' }, { Authorization: `Bearer ${await token()}` })).status).toBe(500)
  })

  it('si falta configuración del servidor responde 500 genérico', async () => {
    const h = { Authorization: `Bearer ${await token()}` }
    for (const k of ['NEON_STORAGE_ENDPOINT', 'NEON_STORAGE_KEY_ID', 'NEON_STORAGE_SECRET', 'NEON_AUTH_JWKS_URL']) {
      const previo = process.env[k]
      delete process.env[k]
      const r = await pedir({ tipo: 'tapa' }, h)
      process.env[k] = previo
      expect(r.status).toBe(500)
      expect(await r.json()).toEqual({ error: 'Error del servidor' })
    }
    process.env.NEON_AUTH_JWKS_URL = 'no es una url'
    expect((await pedir({ tipo: 'tapa' }, h)).status).toBe(500)
    process.env.NEON_AUTH_JWKS_URL = 'https://auth.test/.well-known/jwks.json'
  })

  it('si el presigner falla responde 500 genérico', async () => {
    firmar.mockRejectedValue(new Error('secreto interno'))
    const r = await pedir({ tipo: 'tapa' }, { Authorization: `Bearer ${await token()}` })
    expect(r.status).toBe(500)
    expect(await r.text()).not.toContain('secreto')
  })

  it('con JWT válido devuelve urlSubida y urlPublica con key <sub>/<tipo>/<uuid>.webp', async () => {
    const r = await pedir({ tipo: 'perfil' }, { Authorization: `Bearer ${await token('user-1')}` })
    expect(r.status).toBe(200)
    const { urlSubida, urlPublica } = (await r.json()) as { urlSubida: string; urlPublica: string }
    const key = firmar.mock.calls[0][1].input.Key as string
    expect(key).toMatch(/^user-1\/perfil\/[0-9a-f-]{36}\.webp$/)
    expect(urlSubida).toContain(key)
    expect(urlPublica).toBe(`https://storage.test/fotos/${key}`)
  })

  it('firma un PUT de image/webp que vence en 300 s', async () => {
    await pedir({ tipo: 'tapa' }, { Authorization: `Bearer ${await token()}` })
    const [, cmd, opts] = firmar.mock.calls[0]
    expect(cmd.input).toMatchObject({ Bucket: 'fotos', ContentType: 'image/webp' })
    expect(opts).toMatchObject({ expiresIn: 300 })
  })

  it('no confía en un usuario que venga en el body: usa el sub del token', async () => {
    await pedir({ tipo: 'tapa', userId: 'otro', sub: 'otro' }, { Authorization: `Bearer ${await token('real')}` })
    expect(firmar.mock.calls[0][1].input.Key).toMatch(/^real\/tapa\//)
  })

  it('tipo inválido o body ilegible responde 400', async () => {
    const h = { Authorization: `Bearer ${await token()}` }
    expect((await pedir({ tipo: 'otro' }, h)).status).toBe(400)
    expect((await pedir({}, h)).status).toBe(400)
    const roto = await handler.fetch(new Request('http://localhost/api/subir-foto', { method: 'POST', headers: h, body: '{no' }))
    expect(roto.status).toBe(400)
    expect(firmar).not.toHaveBeenCalled()
  })

  it('otro método responde 405', async () => {
    const r = await pedir(null, {}, 'GET')
    expect(r.status).toBe(405)
    expect(r.headers.get('Allow')).toBe('POST')
  })
})
