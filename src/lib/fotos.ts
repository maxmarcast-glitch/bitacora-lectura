import { jwtSesion } from './sesion'

export class FotoIlegible extends Error {
  constructor() {
    super('No se pudo leer la foto')
    this.name = 'FotoIlegible'
  }
}

// Ni achicándola baja de 300 KB, o el servidor la rechazó por tamaño (413).
export class FotoPesada extends Error {
  constructor() {
    super('Esa foto es muy pesada')
    this.name = 'FotoPesada'
  }
}

// El usuario llegó al tope de fotos guardadas (429).
export class SinLugarParaFotos extends Error {
  constructor() {
    super('Llegaste al máximo de fotos')
    this.name = 'SinLugarParaFotos'
  }
}

export type TipoFoto = 'tapa' | 'perfil'

const MAX_BYTES = 300 * 1024
// Intentos en orden: 800 px bajando la calidad y, si todavía pesa más de 300 KB, 600 y 400 px.
const INTENTOS: [lado: number, calidad: number][] = [[800, 0.8], [800, 0.6], [800, 0.4], [600, 0.4], [400, 0.4]]

function aBlob(canvas: HTMLCanvasElement, calidad: number): Promise<Blob> {
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('toBlob sin resultado'))), 'image/webp', calidad))
}

// Reduce a 800 px de lado mayor y la pasa a webp; si queda sobre 300 KB baja la calidad (0.8 → 0.6 → 0.4)
// y después el tamaño (600 y 400 px). Si ni así entra, lanza FotoPesada.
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
    const canvas = document.createElement('canvas')
    let lado = 0
    for (const [ladoMax, calidad] of INTENTOS) {
      if (ladoMax !== lado) {
        lado = ladoMax
        const escala = Math.min(1, lado / Math.max(imagen.width, imagen.height))
        canvas.width = Math.max(1, Math.round(imagen.width * escala))
        canvas.height = Math.max(1, Math.round(imagen.height * escala))
        canvas.getContext('2d')!.drawImage(imagen, 0, 0, canvas.width, canvas.height)
      }
      const blob = await aBlob(canvas, calidad)
      // Un navegador sin webp devuelve otro formato y el servidor solo acepta webp: reintentar no sirve.
      if (blob.type !== 'image/webp') throw new FotoIlegible()
      if (blob.size <= MAX_BYTES) return blob
    }
    throw new FotoPesada()
  } finally {
    imagen.close?.()
  }
}

// Comprime y manda el webp a /api/subir-foto, que lo valida y lo guarda; devuelve la URL pública.
export async function subirFoto(f: File, tipo: TipoFoto): Promise<string> {
  const blob = await comprimirFoto(f)
  const r = await fetch(`/api/subir-foto?tipo=${tipo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/webp', Authorization: `Bearer ${await jwtSesion()}` },
    body: blob,
  })
  if (r.status === 413) throw new FotoPesada()
  if (r.status === 429) throw new SinLugarParaFotos()
  if (!r.ok) throw new Error(`subir-foto ${r.status}`)
  return ((await r.json()) as { urlPublica: string }).urlPublica
}
