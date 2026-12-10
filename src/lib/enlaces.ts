import { jwtSesion } from './sesion'
import type { Enlace } from './tipos'

const MAX_URL = 2000

// Lo que pegó la persona → URL http(s) normalizada, o null si no parece un link.
// "www.x.com" sin esquema se completa con https://. Otros esquemas (ftp://, javascript:) no se aceptan,
// y un nombre sin punto ("notaurl") tampoco: no es un sitio de internet.
export function normalizarUrl(texto: string): string | null {
  const t = texto.trim()
  if (!t || t.length > MAX_URL || /\s/.test(t)) return null
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) && !/^https?:\/\//i.test(t)) return null
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (u.username || u.password) return null // también descarta "mailto:a@b.com" leído como usuario:clave@host
    if (!u.hostname.includes('.') && !u.hostname.startsWith('[')) return null
    return u.href
  } catch {
    return null
  }
}

// Pide título e imagen a /api/vista-previa. Nunca falla: sin sesión, sin red o sin metadatos devuelve solo la URL.
export async function obtenerVistaPrevia(url: string): Promise<Enlace> {
  try {
    const r = await fetch(`/api/vista-previa?url=${encodeURIComponent(url)}`, { headers: { Authorization: `Bearer ${await jwtSesion()}` } })
    if (!r.ok) return { url }
    const { titulo, imagen } = (await r.json()) as { titulo?: unknown; imagen?: unknown }
    return { url, ...(typeof titulo === 'string' && titulo && { titulo }), ...(typeof imagen === 'string' && imagen && { imagen }) }
  } catch {
    return { url }
  }
}
