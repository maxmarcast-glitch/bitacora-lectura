import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { NoAutorizado, verificarJWT } from './_jwt.js'

const MAX_BYTES = 512 * 1024
const MAX_REDIRECTS = 3
const TIMEOUT_MS = 4000
const MAX_TITULO = 200
const MAX_URL = 2000

const json = (cuerpo: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json', ...extra } })

// ---- Direcciones que nunca se visitan (SSRF) ----

function ipv4Privada(a: number, b: number): boolean {
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
}

// IPv6 → 16 bytes (null si no se puede leer). Entiende "::" y el sufijo IPv4 (::ffff:1.2.3.4).
function bytesIPv6(ip: string): number[] | null {
  let s = ip.split('%')[0].toLowerCase()
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s)
  if (v4) {
    const o = v4.slice(1).map(Number)
    if (o.some((n) => n > 255)) return null
    s = s.slice(0, v4.index) + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16)
  }
  const partes = s.split('::')
  if (partes.length > 2) return null
  const grupos = (t: string) => (t ? t.split(':') : [])
  const izq = grupos(partes[0])
  const der = partes.length === 2 ? grupos(partes[1]) : []
  const faltan = 8 - izq.length - der.length
  if (partes.length === 1 ? faltan !== 0 : faltan < 1) return null
  const todos = [...izq, ...Array(partes.length === 2 ? faltan : 0).fill('0'), ...der]
  const out: number[] = []
  for (const g of todos) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null
    const n = parseInt(g, 16)
    out.push(n >> 8, n & 255)
  }
  return out
}

function ipPrivada(ip: string): boolean {
  const tipo = isIP(ip)
  if (tipo === 4) {
    const [a, b] = ip.split('.').map(Number)
    return ipv4Privada(a, b)
  }
  if (tipo !== 6) return true // lo que no se entiende, no se visita
  const b = bytesIPv6(ip)
  if (!b) return true
  const ceros = (desde: number, hasta: number) => b.slice(desde, hasta).every((x) => x === 0)
  if (ceros(0, 15) && (b[15] === 0 || b[15] === 1)) return true // :: y ::1
  if (ceros(0, 10) && b[10] === 255 && b[11] === 255) return ipv4Privada(b[12], b[13]) // IPv4-mapped
  if (ceros(0, 12)) return ipv4Privada(b[12], b[13]) // IPv4-compatible (obsoleto)
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && ceros(4, 12)) return ipv4Privada(b[12], b[13]) // NAT64
  if ((b[0] & 0xfe) === 0xfc) return true // fc00::/7
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true // fe80::/10
  if (b[0] === 0xff) return true // multicast
  return false
}

async function hostPermitido(host: string): Promise<boolean> {
  const h = host.replace(/^\[|\]$/g, '')
  if (isIP(h)) return !ipPrivada(h)
  if (!h || h === 'localhost' || h.endsWith('.localhost')) return false
  const direcciones = await lookup(h, { all: true })
  return direcciones.length > 0 && direcciones.every((d) => !ipPrivada(d.address))
}

// ---- Lectura con tope de tiempo y de tamaño ----

// Rechaza apenas se aborta la señal, aunque la promesa original no responda a ella.
function conAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('timeout'))
  return new Promise<T>((ok, mal) => {
    const alAbortar = () => mal(new Error('timeout'))
    signal.addEventListener('abort', alAbortar, { once: true })
    p.then(ok, mal).finally(() => signal.removeEventListener('abort', alAbortar))
  })
}

async function leerCuerpo(r: Response, signal: AbortSignal): Promise<string> {
  const charset = /charset=["']?([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1]
  let dec: TextDecoder
  try { dec = new TextDecoder(charset || 'utf-8') } catch { dec = new TextDecoder('utf-8') }
  if (!r.body) return ''
  const lector = r.body.getReader()
  const trozos: Uint8Array[] = []
  let total = 0
  try {
    while (total < MAX_BYTES) {
      const { done, value } = await conAbort(lector.read(), signal)
      if (done) break
      trozos.push(value)
      total += value.length
    }
  } finally {
    lector.cancel().catch(() => {})
  }
  const todo = new Uint8Array(Math.min(total, MAX_BYTES))
  let pos = 0
  for (const t of trozos) {
    const parte = t.subarray(0, todo.length - pos)
    todo.set(parte, pos)
    pos += parte.length
  }
  return dec.decode(todo)
}

// Descarga el HTML siguiendo hasta 3 redirects a mano y revalidando cada salto. null si algo no cierra.
async function descargar(inicial: string, signal: AbortSignal): Promise<{ html: string; url: URL } | null> {
  let url: URL
  try { url = new URL(inicial) } catch { return null }
  for (let salto = 0; salto <= MAX_REDIRECTS; salto++) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (!['', '80', '443'].includes(url.port)) return null // solo puertos web por defecto
    if (!(await conAbort(hostPermitido(url.hostname), signal))) return null
    const r = await fetch(url.href, {
      redirect: 'manual', signal,
      headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'BitacoraLectores-VistaPrevia/1.0' },
    })
    if (r.status >= 300 && r.status < 400) {
      const destino = r.headers.get('location')
      r.body?.cancel().catch(() => {})
      if (!destino) return null
      try { url = new URL(destino, url) } catch { return null }
      continue
    }
    if (!r.ok || !/^\s*text\/html\b/i.test(r.headers.get('content-type') ?? '')) {
      r.body?.cancel().catch(() => {})
      return null
    }
    return { html: await leerCuerpo(r, signal), url }
  }
  return null
}

// ---- Extracción de título e imagen ----

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decodificar(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m
    }
    return ENTIDADES[e.toLowerCase()] ?? m
  })
}

const MAX_ANALISIS = 64 * 1024
const MAX_METAS = 200
const MAX_TAG = 4096

// Minúsculas solo ASCII: conserva el largo (toLowerCase() cambia el largo con letras como İ y desalinea los índices).
const minusculasAscii = (s: string) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))

const esEspacio = (c: string) => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f'

// Atributos de una etiqueta (sin "<meta" ni ">") en una sola pasada: cada paso avanza el cursor.
function atributos(t: string): Record<string, string> {
  const out: Record<string, string> = Object.create(null)
  const n = t.length
  let i = 0
  while (i < n) {
    while (i < n && (esEspacio(t[i]) || t[i] === '/')) i++
    const ini = i
    while (i < n && !esEspacio(t[i]) && t[i] !== '=' && t[i] !== '/' && t[i] !== '"' && t[i] !== "'") i++
    const nombre = t.slice(ini, i).toLowerCase()
    if (i === ini) { i++; continue } // '=' o comilla suelta
    let j = i
    while (j < n && esEspacio(t[j])) j++
    if (t[j] !== '=') continue
    j++
    while (j < n && esEspacio(t[j])) j++
    let valor: string
    if (t[j] === '"' || t[j] === "'") {
      const fin = t.indexOf(t[j], j + 1)
      valor = t.slice(j + 1, fin < 0 ? n : fin)
      i = fin < 0 ? n : fin + 1
    } else {
      const v = j
      while (j < n && !esEspacio(t[j])) j++
      valor = t.slice(v, j)
      i = j
    }
    if (!(nombre in out)) out[nombre] = valor
  }
  return out
}

// Recorre las etiquetas <meta> en tiempo lineal: indexOf + una pasada que lleva el estado de comillas.
// Una etiqueta que no cierra corta el recorrido (nunca se vuelve a escanear desde el principio).
function metas(cabeza: string, minusculas: string): Map<string, string> {
  const out = new Map<string, string>()
  let pos = 0
  for (let n = 0; n < MAX_METAS; n++) {
    const ini = minusculas.indexOf('<meta', pos)
    if (ini < 0) break
    let i = ini + 5
    let comilla = ''
    for (; i < cabeza.length; i++) {
      const c = cabeza[i]
      if (comilla) { if (c === comilla) comilla = '' } else if (c === '"' || c === "'") comilla = c
      else if (c === '>') break
    }
    if (i >= cabeza.length) break // sin cierre: no hay más que leer
    pos = i + 1
    if (!/[\s/]/.test(cabeza[ini + 5] ?? '')) continue // <metadata>, <meta-algo>
    if (i - ini > MAX_TAG) continue // una etiqueta enorme no es un meta real
    const attrs = atributos(cabeza.slice(ini + 5, i))
    const clave = (attrs.property || attrs.name || '').toLowerCase()
    if (clave && attrs.content !== undefined && !out.has(clave)) out.set(clave, attrs.content)
  }
  return out
}

function tituloHtml(cabeza: string, minusculas: string): string {
  const ini = minusculas.indexOf('<title')
  if (ini < 0) return ''
  const abre = cabeza.indexOf('>', ini)
  if (abre < 0) return ''
  const cierra = minusculas.indexOf('</title', abre)
  return cierra < 0 ? '' : cabeza.slice(abre + 1, cierra)
}

function extraer(html: string, base: URL): { titulo?: string; imagen?: string } {
  // Solo se analiza el principio (hasta </head> o 64 KB): ahí viven los metadatos.
  let cabeza = html.slice(0, MAX_ANALISIS)
  let minusculas = minusculasAscii(cabeza)
  const fin = minusculas.indexOf('</head')
  if (fin >= 0) { cabeza = cabeza.slice(0, fin); minusculas = minusculas.slice(0, fin) }
  const m = metas(cabeza, minusculas)
  const crudo = m.get('og:title') || tituloHtml(cabeza, minusculas)
  const titulo = decodificar(crudo).replace(/\s+/g, ' ').trim().slice(0, MAX_TITULO)
  let imagen: string | undefined
  const og = decodificar(m.get('og:image') || m.get('og:image:url') || '').trim()
  if (og) {
    try {
      const u = new URL(og, base)
      if ((u.protocol === 'http:' || u.protocol === 'https:') && u.href.length <= MAX_URL) imagen = u.href
    } catch { /* imagen inválida: se ignora */ }
  }
  return { ...(titulo && { titulo }), ...(imagen && { imagen }) }
}

// GET ?url=<u> con el JWT de Neon Auth → { titulo?, imagen? }. Sin token válido responde 401; cualquier otro
// problema con el sitio remoto (inaccesible, lento, privado, no-HTML) devuelve {} para que el cliente guarde el link igual.
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'GET') return json({ error: 'Método no permitido' }, 405, { Allow: 'GET' })
    if (!process.env.NEON_AUTH_JWKS_URL) {
      console.error('vista-previa: falta configuración del servidor')
      return json({ error: 'Error del servidor' }, 500)
    }
    try {
      await verificarJWT(req)
    } catch (e) {
      if (e instanceof NoAutorizado) return json({ error: 'No autorizado' }, 401)
      console.error('vista-previa:', e instanceof Error ? e.name : 'error')
      return json({ error: 'Error del servidor' }, 500)
    }
    const objetivo = new URL(req.url).searchParams.get('url') ?? ''
    if (!objetivo || objetivo.length > MAX_URL) return json({})
    const ctl = new AbortController()
    const reloj = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    try {
      const pagina = await descargar(objetivo, ctl.signal)
      return json(pagina ? extraer(pagina.html, pagina.url) : {})
    } catch {
      return json({})
    } finally {
      clearTimeout(reloj)
    }
  },
}
