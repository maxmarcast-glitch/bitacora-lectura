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
// S3 mockeado: los comandos son los reales; `send` se espía.
const s3 = vi.hoisted(() => ({ send: vi.fn(), config: [] as unknown[] }))
vi.mock('@aws-sdk/client-s3', async (original) => ({
  ...(await original<typeof import('@aws-sdk/client-s3')>()),
  S3Client: class { constructor(c: unknown) { s3.config.push(c) } send = s3.send },
}))

import { ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import handler from '../../api/subir-foto'

process.env.NEON_AUTH_JWKS_URL = 'https://auth.test/.well-known/jwks.json'
process.env.NEON_STORAGE_ENDPOINT = 'https://storage.test/'
process.env.NEON_STORAGE_KEY_ID = 'id'
process.env.NEON_STORAGE_SECRET = 'secreto'
process.env.NEON_STORAGE_BUCKET = 'fotos'

const ISS = 'https://auth.test'
const token = (sub = 'user-1', exp: string | number = '5m', clave = par.privateKey, iss = ISS) =>
  new SignJWT({}).setProtectedHeader({ alg: 'EdDSA' }).setSubject(sub).setIssuer(iss).setIssuedAt().setExpirationTime(exp).sign(clave)

// Un webp mínimo: "RIFF" <tamaño> "WEBP" + relleno.
const webp = (n = 64) => {
  const b = new Uint8Array(n)
  b.set(new TextEncoder().encode('RIFF'), 0)
  b.set(new TextEncoder().encode('WEBP'), 8)
  return b
}
const pedir = (headers: Record<string, string> = {}, { tipo = 'tapa' as string | null, cuerpo = webp() as RequestInit["body"], method = 'POST', tipoContenido = 'image/webp' } = {}) =>
  handler.fetch(new Request(`http://localhost/api/subir-foto${tipo === null ? '' : `?tipo=${tipo}`}`, {
    method, headers: { 'Content-Type': tipoContenido, ...headers }, body: method === 'POST' ? cuerpo : undefined,
  }))
const auth = async (sub = 'user-1') => ({ Authorization: `Bearer ${await token(sub)}` })
const comandos = (C: Function) => s3.send.mock.calls.map((c) => c[0]).filter((c) => c instanceof C)
let enStorage = 0

beforeEach(() => {
  jwks.falla = null
  enStorage = 0
  s3.config.length = 0
  s3.send.mockReset()
  s3.send.mockImplementation(async (cmd: unknown) => {
    if (cmd instanceof ListObjectsV2Command) return { KeyCount: Math.min(enStorage, 201) }
    return {}
  })
})

describe('POST /api/subir-foto', () => {
  it('sin Authorization responde 401 y no toca el storage', async () => {
    const r = await pedir()
    expect(r.status).toBe(401)
    expect(s3.send).not.toHaveBeenCalled()
  })

  it('con un token mal firmado o vencido responde 401', async () => {
    const otra = await generateKeyPair('EdDSA')
    expect((await pedir({ Authorization: `Bearer ${await token('u', '5m', otra.privateKey)}` })).status).toBe(401)
    expect((await pedir({ Authorization: `Bearer ${await token('u', Math.floor(Date.now() / 1000) - 60)}` })).status).toBe(401)
    expect((await pedir({ Authorization: 'Bearer basura' })).status).toBe(401)
  })

  it('un token con otro issuer o con otro algoritmo responde 401', async () => {
    expect((await pedir({ Authorization: `Bearer ${await token('u', '5m', par.privateKey, 'https://otro.test')}` })).status).toBe(401)
    const rs = await generateKeyPair('RS256')
    const t = await new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setSubject('u').setIssuer(ISS).setExpirationTime('5m').sign(rs.privateKey)
    expect((await pedir({ Authorization: `Bearer ${t}` })).status).toBe(401)
    expect(s3.send).not.toHaveBeenCalled()
  })

  it('si el JWKS no se puede leer responde 500 genérico, no 401', async () => {
    jwks.falla = new TypeError('fetch failed')
    const r = await pedir(await auth())
    expect(r.status).toBe(500)
    expect(await r.json()).toEqual({ error: 'Error del servidor' })
    jwks.falla = new errors.JWKSTimeout()
    expect((await pedir(await auth())).status).toBe(500)
  })

  it('si falta configuración del servidor responde 500 genérico', async () => {
    const h = await auth()
    for (const k of ['NEON_STORAGE_ENDPOINT', 'NEON_STORAGE_KEY_ID', 'NEON_STORAGE_SECRET', 'NEON_AUTH_JWKS_URL']) {
      const previo = process.env[k]
      delete process.env[k]
      const r = await pedir(h)
      process.env[k] = previo
      expect(r.status).toBe(500)
      expect(await r.json()).toEqual({ error: 'Error del servidor' })
    }
    process.env.NEON_AUTH_JWKS_URL = 'no es una url'
    expect((await pedir(h)).status).toBe(500)
    process.env.NEON_AUTH_JWKS_URL = 'https://auth.test/.well-known/jwks.json'
  })

  it('si el storage falla responde 500 genérico', async () => {
    s3.send.mockRejectedValue(new Error('secreto interno'))
    const r = await pedir(await auth())
    expect(r.status).toBe(500)
    expect(await r.text()).not.toContain('secreto')
  })

  it('con JWT válido guarda el webp en <sub>/<tipo>/<uuid>.webp y devuelve la URL pública', async () => {
    const cuerpo = webp(1000)
    const r = await pedir(await auth('user-1'), { tipo: 'perfil', cuerpo })
    expect(r.status).toBe(200)
    const { urlPublica } = (await r.json()) as { urlPublica: string }
    const [put] = comandos(PutObjectCommand) as PutObjectCommand[]
    const key = put.input.Key!
    expect(key).toMatch(/^user-1\/perfil\/[0-9a-f-]{36}\.webp$/)
    expect(put.input).toMatchObject({ Bucket: 'fotos', ContentType: 'image/webp', ContentLength: 1000 })
    expect(put.input.Body).toEqual(cuerpo)
    expect(urlPublica).toBe(`https://storage.test/fotos/${key}`)
  })

  it('cuenta las fotos del usuario antes de guardar y con 200 responde 429', async () => {
    await pedir(await auth('user-1'))
    const [lista] = comandos(ListObjectsV2Command) as ListObjectsV2Command[]
    expect(lista.input).toMatchObject({ Bucket: 'fotos', Prefix: 'user-1/', MaxKeys: 201 })
    s3.send.mockClear()
    enStorage = 199
    expect((await pedir(await auth())).status).toBe(200)
    s3.send.mockClear()
    enStorage = 200
    const r = await pedir(await auth())
    expect(r.status).toBe(429)
    expect(comandos(PutObjectCommand)).toHaveLength(0)
  })

  it('más de 300 KB responde 413 sin tocar el storage', async () => {
    const r = await pedir(await auth(), { cuerpo: webp(300 * 1024 + 1) })
    expect(r.status).toBe(413)
    expect(s3.send).not.toHaveBeenCalled()
    // Content-Length mentiroso hacia arriba: se corta antes de leer.
    const h = { ...(await auth()), 'Content-Length': String(5 * 1024 * 1024) }
    expect((await pedir(h, { cuerpo: webp(16) })).status).toBe(413)
    // Sin Content-Length (stream): se cuentan los bytes reales.
    const stream = new ReadableStream({ start(c) { c.enqueue(webp(200 * 1024)); c.enqueue(new Uint8Array(200 * 1024)); c.close() } })
    const r2 = await handler.fetch(new Request('http://localhost/api/subir-foto?tipo=tapa', {
      method: 'POST', headers: { 'Content-Type': 'image/webp', ...(await auth()) }, body: stream, duplex: 'half',
    } as RequestInit))
    expect(r2.status).toBe(413)
    expect(s3.send).not.toHaveBeenCalled()
  })

  it('exactamente 300 KB se acepta', async () => {
    expect((await pedir(await auth(), { cuerpo: webp(300 * 1024) })).status).toBe(200)
  })

  it('algo que no es webp responde 415, aunque diga image/webp', async () => {
    const h = await auth()
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0])
    expect((await pedir(h, { cuerpo: png })).status).toBe(415)
    expect((await pedir(h, { cuerpo: '<html><script>alert(1)</script></html>' })).status).toBe(415)
    expect((await pedir(h, { cuerpo: new Uint8Array(0) })).status).toBe(415)
    expect((await pedir(h, { tipoContenido: 'text/html' })).status).toBe(415)
    expect(s3.send).not.toHaveBeenCalled()
  })

  it('no confía en un usuario que venga en el pedido: usa el sub del token', async () => {
    await handler.fetch(new Request('http://localhost/api/subir-foto?tipo=tapa&sub=otro&userId=otro', {
      method: 'POST', headers: { 'Content-Type': 'image/webp', ...(await auth('real')) }, body: webp(),
    }))
    expect((comandos(PutObjectCommand)[0] as PutObjectCommand).input.Key).toMatch(/^real\/tapa\//)
    expect((comandos(ListObjectsV2Command)[0] as ListObjectsV2Command).input.Prefix).toBe('real/')
  })

  it('tipo inválido o ausente responde 400', async () => {
    const h = await auth()
    expect((await pedir(h, { tipo: 'otro' })).status).toBe(400)
    expect((await pedir(h, { tipo: null })).status).toBe(400)
    expect((await pedir(h, { tipo: '../x' })).status).toBe(400)
    expect(s3.send).not.toHaveBeenCalled()
  })

  it('otro método responde 405', async () => {
    const r = await pedir({}, { method: 'GET' })
    expect(r.status).toBe(405)
    expect(r.headers.get('Allow')).toBe('POST')
  })

  it('el cliente S3 apunta al endpoint de Neon sin checksums de AWS', async () => {
    await pedir(await auth())
    expect(s3.config[0]).toMatchObject({ endpoint: 'https://storage.test', forcePathStyle: true, requestChecksumCalculation: 'WHEN_REQUIRED' })
  })
})
