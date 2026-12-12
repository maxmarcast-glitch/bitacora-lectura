// Puente entre la app y Neon Auth. El navegador habla con /api/auth (mismo sitio que la app), así la cookie
// de sesión es propia y Safari, Brave o el modo incógnito no la bloquean por ser de terceros.
// No alcanza con un rewrite externo de Vercel: agrega X-Forwarded-Host y Neon responde INVALID_HOSTNAME.

const SUFIJO_JWKS = '/.well-known/jwks.json'
const PEDIDO = ['user-agent', 'authorization', 'referer', 'origin', 'content-type', 'x-neon-client-info']
const RESPUESTA = ['content-type', 'location', 'set-auth-jwt', 'set-auth-token', 'retry-after', 'x-retry-after', 'x-neon-ret-request-id']

const error = (status: number, code: string) => Response.json({ code }, { status, headers: { 'Cache-Control': 'no-store' } })

// Vercel reescribe /api/auth/<ruta> a /api/auth?ruta=<ruta>; en desarrollo la ruta llega en el camino.
function rutaPedida(url: URL): string | null {
  const ruta = url.searchParams.get('ruta') ?? url.pathname.replace(/^\/api\/auth\/?/, '')
  return /^[\w-]+(\/[\w-]+)*$/.test(ruta) ? ruta : null
}

const cookiesDeNeon = (cookies: string | null) =>
  (cookies ?? '').split(';').map((c) => c.trim()).filter((c) => c.startsWith('__Secure-neon-auth')).join('; ')

function cookiePropia(cookie: string): string {
  const partes = cookie.split(';').map((p) => p.trim()).filter((p) => !/^(domain|path|samesite|partitioned)\b/i.test(p))
  return [...partes, 'Path=/', 'SameSite=Lax'].join('; ')
}

async function reenviar(req: Request): Promise<Response> {
  const jwks = process.env.NEON_AUTH_JWKS_URL
  if (!jwks?.endsWith(SUFIJO_JWKS)) return error(500, 'CONFIGURACION')
  const url = new URL(req.url)
  const ruta = rutaPedida(url)
  if (!ruta) return error(404, 'NO_EXISTE')
  url.searchParams.delete('ruta')
  const destino = new URL(`${jwks.slice(0, -SUFIJO_JWKS.length)}/${ruta}`)
  destino.search = url.searchParams.toString()

  const headers = new Headers()
  for (const h of PEDIDO) { const v = req.headers.get(h); if (v) headers.set(h, v) }
  const cookies = cookiesDeNeon(req.headers.get('cookie'))
  if (cookies) headers.set('cookie', cookies)

  let r: Response
  try {
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text()
    r = await fetch(destino, { method: req.method, headers, body, redirect: 'manual' })
  } catch {
    return error(502, 'SIN_CONEXION')
  }
  const salida = new Headers({ 'Cache-Control': 'no-store' })
  for (const h of RESPUESTA) { const v = r.headers.get(h); if (v) salida.set(h, v) }
  for (const c of r.headers.getSetCookie()) salida.append('Set-Cookie', cookiePropia(c))
  return new Response(r.body, { status: r.status, headers: salida })
}

export default { fetch: reenviar }
