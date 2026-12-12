import { createClient, defaultDeriveNeonUrls } from '@neondatabase/neon-js'
import { BetterAuthReactAdapter } from '@neondatabase/neon-js/auth/react/adapters'

const urls = defaultDeriveNeonUrls(import.meta.env.VITE_NEON_DATABASE_URL)

export const cliente = createClient({
  // Las cuentas pasan por /api/auth (api/auth.ts): con la cookie en el mismo sitio, Safari no pierde la sesión.
  auth: { url: `${window.location.origin}/api/auth`, adapter: BetterAuthReactAdapter() },
  dataApi: { url: urls.dataApi },
})

export interface Usuario { id: string; email: string; nombre: string }

export function useSesion(): { usuario: Usuario | null; cargando: boolean } {
  const { data, isPending } = cliente.auth.useSession()
  const user = data?.user
  return { usuario: user ? { id: user.id, email: user.email, nombre: user.name ?? '' } : null, cargando: isPending }
}
