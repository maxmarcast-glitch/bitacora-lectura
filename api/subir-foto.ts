import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { NoAutorizado, verificarJWT } from './_jwt'

const TIPOS = ['tapa', 'perfil']

const json = (cuerpo: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json', ...extra } })

// POST { tipo: 'tapa' | 'perfil' } con el JWT de Neon Auth → URL firmada para subir un webp (PUT, 5 min)
// y la URL pública donde quedará. La key lleva el `sub` del token: nunca un usuario que venga en el body.
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405, { Allow: 'POST' })
    let sub: string
    try {
      sub = await verificarJWT(req)
    } catch (e) {
      if (e instanceof NoAutorizado) return json({ error: 'No autorizado' }, 401)
      throw e
    }
    let tipo: unknown
    try {
      tipo = ((await req.json()) as { tipo?: unknown } | null)?.tipo
    } catch {
      return json({ error: 'Pedido inválido' }, 400)
    }
    if (typeof tipo !== 'string' || !TIPOS.includes(tipo)) return json({ error: 'Tipo inválido' }, 400)

    const endpoint = process.env.NEON_STORAGE_ENDPOINT!.replace(/\/+$/, '')
    const bucket = process.env.NEON_STORAGE_BUCKET ?? 'fotos'
    const s3 = new S3Client({
      endpoint, region: 'us-east-2', forcePathStyle: true,
      credentials: { accessKeyId: process.env.NEON_STORAGE_KEY_ID!, secretAccessKey: process.env.NEON_STORAGE_SECRET! },
    })
    const key = `${sub}/${tipo}/${crypto.randomUUID()}.webp`
    const urlSubida = await getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: 'image/webp' }), { expiresIn: 300 })
    return json({ urlSubida, urlPublica: `${endpoint}/${bucket}/${key}` })
  },
}
