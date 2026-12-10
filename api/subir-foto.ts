import { ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { NoAutorizado, verificarJWT } from './_jwt.js'

const TIPOS = ['tapa', 'perfil']
// El cliente ya comprime a webp de ≤ 300 KB (src/lib/fotos.ts).
const MAX_BYTES = 300 * 1024
// Tope de fotos por usuario (tapas + perfil), para que nadie llene el storage compartido.
const MAX_OBJETOS = 200

const json = (cuerpo: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json', ...extra } })

// Lee el cuerpo cortando apenas pasa de `max` (null = demasiado grande).
async function leerHasta(req: Request, max: number): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array()
  const lector = req.body.getReader()
  const partes: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await lector.cancel().catch(() => {})
      return null
    }
    partes.push(value)
  }
  const cuerpo = new Uint8Array(total)
  let i = 0
  for (const p of partes) { cuerpo.set(p, i); i += p.byteLength }
  return cuerpo
}

const ascii = (b: Uint8Array, desde: number, hasta: number) => String.fromCharCode(...b.subarray(desde, hasta))
// Un webp empieza con "RIFF" <tamaño> "WEBP".
const esWebp = (b: Uint8Array) => b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP'

// POST /api/subir-foto?tipo=tapa|perfil, con el JWT de Neon Auth y el webp como cuerpo (image/webp, ≤ 300 KB).
// La función lo valida y lo guarda ella misma en <sub>/<tipo>/<uuid>.webp; devuelve { urlPublica }.
// La key lleva el `sub` del token: nunca un usuario que venga en el pedido.
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405, { Allow: 'POST' })
    const endpoint = process.env.NEON_STORAGE_ENDPOINT?.replace(/\/+$/, '')
    const accessKeyId = process.env.NEON_STORAGE_KEY_ID
    const secretAccessKey = process.env.NEON_STORAGE_SECRET
    const bucket = process.env.NEON_STORAGE_BUCKET || 'fotos'
    if (!endpoint || !accessKeyId || !secretAccessKey || !process.env.NEON_AUTH_JWKS_URL) {
      console.error('subir-foto: falta configuración del servidor')
      return json({ error: 'Error del servidor' }, 500)
    }
    try {
      let sub: string
      try {
        sub = await verificarJWT(req)
      } catch (e) {
        if (e instanceof NoAutorizado) return json({ error: 'No autorizado' }, 401)
        throw e
      }
      const tipo = new URL(req.url).searchParams.get('tipo')
      if (!tipo || !TIPOS.includes(tipo)) return json({ error: 'Tipo inválido' }, 400)
      if (!/^image\/webp\b/i.test(req.headers.get('Content-Type') ?? '')) return json({ error: 'Solo se aceptan fotos webp' }, 415)
      const largo = Number(req.headers.get('Content-Length') ?? 0)
      if (largo > MAX_BYTES) return json({ error: 'La foto es muy pesada' }, 413)
      const cuerpo = await leerHasta(req, MAX_BYTES)
      if (!cuerpo) return json({ error: 'La foto es muy pesada' }, 413)
      if (!esWebp(cuerpo)) return json({ error: 'Solo se aceptan fotos webp' }, 415)

      // Neon no es AWS: sin los checksums "flexibles" que el SDK agrega por defecto.
      const s3 = new S3Client({
        endpoint, region: 'us-east-2', forcePathStyle: true, credentials: { accessKeyId, secretAccessKey },
        requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
      })
      const lista = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: `${sub}/`, MaxKeys: MAX_OBJETOS + 1 }))
      if ((lista.KeyCount ?? lista.Contents?.length ?? 0) >= MAX_OBJETOS) return json({ error: 'Llegaste al máximo de fotos' }, 429)

      const key = `${sub}/${tipo}/${crypto.randomUUID()}.webp`
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: cuerpo, ContentType: 'image/webp', ContentLength: cuerpo.byteLength }))
      return json({ urlPublica: `${endpoint}/${bucket}/${key}` })
    } catch (e) {
      console.error('subir-foto:', e instanceof Error ? e.name : 'error')
      return json({ error: 'Error del servidor' }, 500)
    }
  },
}
