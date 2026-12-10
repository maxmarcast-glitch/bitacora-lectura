import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

export class NoAutorizado extends Error {
  status = 401
  constructor(mensaje = 'No autorizado') {
    super(mensaje)
    this.name = 'NoAutorizado'
  }
}

let jwks: JWTVerifyGetKey | undefined

// Valida el JWT de Neon Auth ("Authorization: Bearer ...") contra el JWKS publicado y devuelve el `sub`
// (id del usuario). Cualquier problema (sin header, firma, vencido, sin sub) lanza NoAutorizado (401).
export async function verificarJWT(req: Request): Promise<string> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '')
  if (!m) throw new NoAutorizado()
  try {
    jwks ??= createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL!))
    const { payload } = await jwtVerify(m[1], jwks)
    if (!payload.sub) throw new NoAutorizado()
    return payload.sub
  } catch (e) {
    throw e instanceof NoAutorizado ? e : new NoAutorizado()
  }
}
