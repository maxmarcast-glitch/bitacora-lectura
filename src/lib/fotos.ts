import { cliente } from './cliente'

export class FotoIlegible extends Error {
  constructor() {
    super('No se pudo leer la foto')
    this.name = 'FotoIlegible'
  }
}

export type TipoFoto = 'tapa' | 'perfil'

const LADO_MAX = 800
const MAX_BYTES = 300 * 1024
const CALIDADES = [0.8, 0.6, 0.4]

function aBlob(canvas: HTMLCanvasElement, calidad: number): Promise<Blob> {
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('toBlob sin resultado'))), 'image/webp', calidad))
}

// Reduce a 800 px de lado mayor y la pasa a webp; si queda sobre 300 KB baja la calidad (0.8 → 0.6 → 0.4).
// Un formato que el navegador no decodifica (por ejemplo HEIC) lanza FotoIlegible.
export async function comprimirFoto(f: File): Promise<Blob> {
  let imagen: ImageBitmap
  try {
    // 'from-image' respeta la orientación EXIF (fotos de celular).
    try {
      imagen = await createImageBitmap(f, { imageOrientation: 'from-image' })
    } catch (e) {
      // Motores viejos rechazan la opción con TypeError: se reintenta una vez sin opciones.
      if (!(e instanceof TypeError)) throw e
      imagen = await createImageBitmap(f)
    }
  } catch {
    throw new FotoIlegible()
  }
  try {
    const escala = Math.min(1, LADO_MAX / Math.max(imagen.width, imagen.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(imagen.width * escala))
    canvas.height = Math.max(1, Math.round(imagen.height * escala))
    canvas.getContext('2d')!.drawImage(imagen, 0, 0, canvas.width, canvas.height)
    let blob!: Blob
    for (const calidad of CALIDADES) {
      blob = await aBlob(canvas, calidad)
      if (blob.size <= MAX_BYTES) break
    }
    // Un navegador sin webp devuelve otro formato y la URL firmada exige image/webp: reintentar no sirve.
    if (blob.type !== 'image/webp') throw new FotoIlegible()
    return blob
  } finally {
    imagen.close?.()
  }
}

// El JWT de la sesión de Neon Auth (el mismo que usa la Data API) va como Bearer a la función.
async function jwt(): Promise<string> {
  const { data } = await cliente.auth.getSession()
  const token = data?.session?.token
  if (!token) throw new Error('Sin sesión')
  return token
}

// Comprime, pide la URL firmada a /api/subir-foto, hace el PUT y devuelve la URL pública.
export async function subirFoto(f: File, tipo: TipoFoto): Promise<string> {
  const blob = await comprimirFoto(f)
  const r = await fetch('/api/subir-foto', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await jwt()}` },
    body: JSON.stringify({ tipo }),
  })
  if (!r.ok) throw new Error(`subir-foto ${r.status}`)
  const { urlSubida, urlPublica } = (await r.json()) as { urlSubida: string; urlPublica: string }
  const put = await fetch(urlSubida, { method: 'PUT', headers: { 'Content-Type': 'image/webp' }, body: blob })
  if (!put.ok) throw new Error(`PUT ${put.status}`)
  return urlPublica
}
