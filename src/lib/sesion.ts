import { cliente } from './cliente'

// El JWT de la sesión de Neon Auth (el mismo que usa la Data API): va como Bearer a las funciones /api.
export async function jwtSesion(): Promise<string> {
  const { data } = await cliente.auth.getSession()
  const token = data?.session?.token
  if (!token) throw new Error('Sin sesión')
  return token
}
