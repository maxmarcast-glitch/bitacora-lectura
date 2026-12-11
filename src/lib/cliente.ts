import { createClient, defaultDeriveNeonUrls } from '@neondatabase/neon-js'
import { BetterAuthReactAdapter } from '@neondatabase/neon-js/auth/react/adapters'

const urls = defaultDeriveNeonUrls(import.meta.env.VITE_NEON_DATABASE_URL)

// En producción las cuentas pasan por /auth de la propia app (vercel.json lo reenvía a Neon):
// así la cookie de sesión es del mismo sitio y Safari, Brave o el modo incógnito no la bloquean.
const urlAuth = import.meta.env.PROD && typeof window !== 'undefined' ? `${window.location.origin}/auth` : urls.auth

export const cliente = createClient({
  auth: { url: urlAuth, adapter: BetterAuthReactAdapter() },
  dataApi: { url: urls.dataApi },
})

export interface Usuario { id: string; email: string; nombre: string }

export function useSesion(): { usuario: Usuario | null; cargando: boolean } {
  const { data, isPending } = cliente.auth.useSession()
  const user = data?.user
  return { usuario: user ? { id: user.id, email: user.email, nombre: user.name ?? '' } : null, cargando: isPending }
}
