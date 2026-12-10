import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'

export class NoAutorizado extends Error {
  status = 401
  constructor(mensaje = 'No autorizado') {
    super(mensaje)
    this.name = 'NoAutorizado'
  }
}

// Errores de jose que significan "este token no sirve" (401). Todo lo demás (JWKS caído, timeout,
// configuración rota) NO es culpa del cliente y se deja subir para que el handler responda 5xx.
const ERRORES_DE_TOKEN = [
  errors.JWTInvalid, errors.JWTExpired, errors.JWSInvalid, errors.JWSSignatureVerificationFailed,
  errors.JWTClaimValidationFailed, errors.JOSEAlgNotAllowed, errors.JWKSNoMatchingKey,
]

let jwks: JWTVerifyGetKey | undefined
let jwksUrl: string | undefined

// Los tokens de Neon Auth se firman con EdDSA y su `iss` es el origen del JWKS
// (https://<endpoint>.neonauth.../). NEON_AUTH_ISSUER permite fijarlo a mano si cambiara.
const ALGORITMOS = ['EdDSA']

// Valida el JWT de Neon Auth ("Authorization: Bearer ...") contra el JWKS publicado y devuelve el `sub`
// (id del usuario). Un token malo lanza NoAutorizado (401); una configuración ausente o un JWKS inaccesible
// lanzan otro error (el handler responde 500).
export async function verificarJWT(req: Request): Promise<string> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '')
  if (!m) throw new NoAutorizado()
  const url = process.env.NEON_AUTH_JWKS_URL
  if (!url) throw new Error('Falta NEON_AUTH_JWKS_URL')
  if (!jwks || jwksUrl !== url) {
    jwks = createRemoteJWKSet(new URL(url))
    jwksUrl = url
  }
  const issuer = process.env.NEON_AUTH_ISSUER || new URL(url).origin
  try {
    const { payload } = await jwtVerify(m[1], jwks, { issuer, algorithms: ALGORITMOS })
    if (!payload.sub) throw new NoAutorizado()
    return payload.sub
  } catch (e) {
    if (e instanceof NoAutorizado) throw e
    if (ERRORES_DE_TOKEN.some((C) => e instanceof C)) throw new NoAutorizado()
    throw e
  }
}
