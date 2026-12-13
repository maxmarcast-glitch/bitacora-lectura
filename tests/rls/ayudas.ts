// Ayudas de las pruebas de permisos: corren contra la rama `dev` de Neon.
import { randomUUID } from 'node:crypto';
import { createClient, defaultDeriveNeonUrls } from '@neondatabase/neon-js';
import { loadEnv } from 'vite';

export const env = loadEnv('test', process.cwd(), '');
export const baseUrl = env.VITE_NEON_DATABASE_URL_DEV;
const ORIGIN = 'http://localhost:5173';

export type Usuario = { id: string; db: ReturnType<typeof crearDb> };

function crearDb(dataApi: string, token: string | null) {
  return createClient({ dataApi: { url: dataApi, getToken: async () => token } });
}

// Better Auth pide Origin a los clientes que no son navegador, y el cliente de
// neon-js no deja agregarlo ni guarda cookies en Node: por eso el registro va
// por HTTP directo (mismo endpoint que client.auth.signUp.email) y cada usuario
// tiene su propio cliente de la Data API con su JWT.
export async function nuevoUsuario(): Promise<Usuario> {
  const { auth, dataApi } = defaultDeriveNeonUrls(baseUrl!);
  const registrar = () => fetch(`${auth}/sign-up/email`, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `rls-${randomUUID()}@example.com`,
      password: `Prueba-${randomUUID()}`,
      name: 'Prueba RLS',
    }),
  });
  let alta = await registrar();
  // Neon limita los registros seguidos: con varias pruebas a la vez hay que esperar un poco.
  for (let i = 0; alta.status === 429 && i < 10; i++) {
    await new Promise((r) => setTimeout(r, 6000 + Math.random() * 4000));
    alta = await registrar();
  }
  if (!alta.ok) throw new Error(`sign-up falló: ${alta.status}`);
  const cookie = alta.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const sesion = await fetch(`${auth}/get-session`, { headers: { Origin: ORIGIN, Cookie: cookie } });
  const jwt = sesion.headers.get('set-auth-jwt');
  const datos = (await sesion.json()) as { user?: { id: string } };
  if (!jwt || !datos.user) throw new Error('no se obtuvo la sesión');
  return { id: datos.user.id, db: crearDb(dataApi, jwt) };
}

export async function nuevoLibro(u: Usuario, fuente: 'google' | 'manual' = 'manual') {
  const { data, error } = await u.db
    .from('libros')
    .insert({
      fuente,
      fuente_id: fuente === 'manual' ? null : `test-${randomUUID()}`,
      titulo: 'Libro de prueba',
      autor: 'Autora',
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as { id: string; fuente: string };
}

export async function nuevoEjemplar(u: Usuario, campos: Record<string, unknown> = {}) {
  const libro = await nuevoLibro(u);
  const { data, error } = await u.db
    .from('ejemplares')
    .insert({ libro_id: libro.id, ...campos })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as { id: string; vis: string; estado: string; vis_manual: boolean; usuario_id: string; libro_id: string };
}
