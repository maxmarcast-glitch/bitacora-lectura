// @vitest-environment node
// Corre contra la rama `dev` de Neon. Se saltea si falta VITE_NEON_DATABASE_URL_DEV.
import { randomUUID } from 'node:crypto';
import { Client } from '@neondatabase/serverless';
import { createClient, defaultDeriveNeonUrls } from '@neondatabase/neon-js';
import { loadEnv } from 'vite';

const env = loadEnv('test', process.cwd(), '');
const baseUrl = env.VITE_NEON_DATABASE_URL_DEV;
const ORIGIN = 'http://localhost:5173';

type Usuario = { id: string; db: ReturnType<typeof crearDb> };

function crearDb(dataApi: string, token: string | null) {
  return createClient({ dataApi: { url: dataApi, getToken: async () => token } });
}

// Better Auth pide Origin a los clientes que no son navegador, y el cliente de
// neon-js no deja agregarlo ni guarda cookies en Node: por eso el registro va
// por HTTP directo (mismo endpoint que client.auth.signUp.email) y cada usuario
// tiene su propio cliente de la Data API con su JWT.
async function nuevoUsuario(): Promise<Usuario> {
  const { auth, dataApi } = defaultDeriveNeonUrls(baseUrl!);
  const alta = await fetch(`${auth}/sign-up/email`, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `rls-${randomUUID()}@example.com`,
      password: `Prueba-${randomUUID()}`,
      name: 'Prueba RLS',
    }),
  });
  if (!alta.ok) throw new Error(`sign-up falló: ${alta.status}`);
  const cookie = alta.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const sesion = await fetch(`${auth}/get-session`, { headers: { Origin: ORIGIN, Cookie: cookie } });
  const jwt = sesion.headers.get('set-auth-jwt');
  const datos = (await sesion.json()) as { user?: { id: string } };
  if (!jwt || !datos.user) throw new Error('no se obtuvo la sesión');
  return { id: datos.user.id, db: crearDb(dataApi, jwt) };
}

async function nuevoLibro(u: Usuario, fuente: 'google' | 'manual' = 'manual') {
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

async function nuevoEjemplar(u: Usuario, campos: Record<string, unknown> = {}) {
  const libro = await nuevoLibro(u);
  const { data, error } = await u.db
    .from('ejemplares')
    .insert({ libro_id: libro.id, ...campos })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as { id: string; vis: string; notas_vis: string; usuario_id: string; libro_id: string };
}

describe.skipIf(!baseUrl)('esquema y RLS (rama dev)', () => {
  let A: Usuario;
  let B: Usuario;

  beforeAll(async () => {
    [A, B] = await Promise.all([nuevoUsuario(), nuevoUsuario()]);
  }, 30_000);

  describe('visibilidad por defecto del ejemplar', () => {
    it("'porleer' → privado; pasar a 'leyendo' → amigos", async () => {
      const e = await nuevoEjemplar(A, { estado: 'porleer' });
      expect(e.vis).toBe('privado');
      expect(e.usuario_id).toBe(A.id);
      const { data } = await A.db.from('ejemplares').update({ estado: 'leyendo' }).eq('id', e.id).select().single();
      expect(data?.vis).toBe('amigos');
    });

    it("'leido' → amigos y 'abandonado' → privado; notas → privado", async () => {
      const leido = await nuevoEjemplar(A, { estado: 'leido' });
      const abandonado = await nuevoEjemplar(A, { estado: 'abandonado' });
      expect(leido.vis).toBe('amigos');
      expect(abandonado.vis).toBe('privado');
      expect(leido.notas_vis).toBe('privado');
    });

    it('con vis_manual = true la visibilidad queda fija al cambiar el estado', async () => {
      const e = await nuevoEjemplar(A, { estado: 'porleer' });
      await A.db.from('ejemplares').update({ vis: 'todos', vis_manual: true }).eq('id', e.id);
      const { data } = await A.db.from('ejemplares').update({ estado: 'leido' }).eq('id', e.id).select().single();
      expect(data?.vis).toBe('todos');
    });

    it('usa los valores por defecto del perfil si existen', async () => {
      const C = await nuevoUsuario();
      const { error } = await C.db.from('perfiles').insert({
        nombre: 'C',
        vis_defaults: { porleer: 'todos', leyendo: 'amigos', leido: 'amigos', abandonado: 'privado', frases: 'todos', notas: 'amigos' },
      });
      expect(error).toBeNull();
      const e = await nuevoEjemplar(C, { estado: 'porleer' });
      expect(e.vis).toBe('todos');
      expect(e.notas_vis).toBe('amigos');
      const { data: f } = await C.db.from('frases').insert({ ejemplar_id: e.id, texto: 'hola' }).select().single();
      expect(f?.vis).toBe('todos');
    }, 30_000);

    it('actualizado se renueva en cada update', async () => {
      const e = await nuevoEjemplar(A);
      const { data: antes } = await A.db.from('ejemplares').select('actualizado').eq('id', e.id).single();
      await new Promise((r) => setTimeout(r, 50));
      const { data: despues } = await A.db.from('ejemplares').update({ pagina_actual: 3 }).eq('id', e.id).select('actualizado').single();
      expect(new Date(despues!.actualizado).getTime()).toBeGreaterThan(new Date(antes!.actualizado).getTime());
    });
  });

  describe('lo que ve otro usuario', () => {
    it('B no ve los ejemplares privado/amigos de A', async () => {
      const privado = await nuevoEjemplar(A, { estado: 'porleer' });
      const amigos = await nuevoEjemplar(A, { estado: 'leido' });
      const { data, error } = await B.db.from('ejemplares').select('id').in('id', [privado.id, amigos.id]);
      expect(error).toBeNull();
      expect(data).toHaveLength(0);
    });

    it("B ve el ejemplar de A con vis = 'todos'", async () => {
      const e = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      const { data } = await B.db.from('ejemplares').select('id').eq('id', e.id);
      expect(data).toHaveLength(1);
    });

    it("B no ve frases 'privado' de A aunque el ejemplar sea 'todos'", async () => {
      const e = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      const { data: f } = await A.db.from('frases').insert({ ejemplar_id: e.id, texto: 'secreta' }).select().single();
      expect(f?.vis).toBe('privado');
      const { data } = await B.db.from('frases').select('id').eq('id', f!.id);
      expect(data).toHaveLength(0);
    });

    it("B ve una frase 'todos' solo si el ejemplar también es visible", async () => {
      const visible = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      const oculto = await nuevoEjemplar(A, { estado: 'porleer' });
      const { data: frases } = await A.db
        .from('frases')
        .insert([
          { ejemplar_id: visible.id, texto: 'a la vista', vis: 'todos' },
          { ejemplar_id: oculto.id, texto: 'escondida', vis: 'todos' },
        ])
        .select();
      const [fVisible, fOculta] = frases!;
      const { data } = await B.db.from('frases').select('id').in('id', [fVisible.id, fOculta.id]);
      expect(data?.map((f) => f.id)).toEqual([fVisible.id]);
    });

    it('B no puede modificar ni borrar nada de A', async () => {
      const e = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      const { data: f } = await A.db.from('frases').insert({ ejemplar_id: e.id, texto: 'mía', vis: 'todos' }).select().single();
      const libro = await nuevoLibro(A, 'manual');
      await A.db.from('perfiles').insert({ nombre: 'A' });

      const intentos = await Promise.all([
        B.db.from('ejemplares').update({ notas: 'hackeado' }).eq('id', e.id).select(),
        B.db.from('ejemplares').delete().eq('id', e.id).select(),
        B.db.from('frases').update({ texto: 'hackeado' }).eq('id', f!.id).select(),
        B.db.from('frases').delete().eq('id', f!.id).select(),
        B.db.from('libros').update({ titulo: 'hackeado' }).eq('id', libro.id).select(),
        B.db.from('libros').delete().eq('id', libro.id).select(),
        B.db.from('perfiles').update({ nombre: 'hackeado' }).eq('id', A.id).select(),
        B.db.from('perfiles').delete().eq('id', A.id).select(),
      ]);
      for (const r of intentos) expect(r.data ?? []).toHaveLength(0);

      const { data: sigue } = await A.db.from('ejemplares').select('notas').eq('id', e.id).single();
      expect(sigue?.notas).toBe('');
      const { data: frase } = await A.db.from('frases').select('texto').eq('id', f!.id).single();
      expect(frase?.texto).toBe('mía');
      const { data: perfil } = await A.db.from('perfiles').select('nombre').eq('id', A.id).single();
      expect(perfil?.nombre).toBe('A');
    });

    it('B no puede crear ni mover filas a nombre de A', async () => {
      const e = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      const libroB = await nuevoLibro(B, 'manual');
      const ejemplarB = await nuevoEjemplar(B);

      const intentos = await Promise.all([
        B.db.from('ejemplares').insert({ libro_id: libroB.id, usuario_id: A.id }),
        B.db.from('frases').insert({ ejemplar_id: ejemplarB.id, texto: 'x', usuario_id: A.id }),
        B.db.from('frases').insert({ ejemplar_id: e.id, texto: 'en el ejemplar de A' }),
        B.db.from('libros').insert({ fuente: 'manual', titulo: 'x', creado_por: A.id }),
        B.db.from('perfiles').insert({ id: A.id, nombre: 'impostor' }),
        B.db.from('ejemplares').update({ usuario_id: A.id }).eq('id', ejemplarB.id),
        B.db.from('libros').update({ creado_por: A.id }).eq('id', libroB.id),
      ]);
      for (const r of intentos) expect(r.error?.code).toMatch(/^(42501|23505)$/);
    });
  });

  describe('libros', () => {
    it('un libro manual de A no es visible para B; uno de google sí', async () => {
      const manual = await nuevoLibro(A, 'manual');
      const google = await nuevoLibro(A, 'google');
      const { data } = await B.db.from('libros').select('id').in('id', [manual.id, google.id]);
      expect(data?.map((l) => l.id)).toEqual([google.id]);
    });

    it('B no puede editar un libro de google', async () => {
      const google = await nuevoLibro(A, 'google');
      const { data } = await B.db.from('libros').update({ titulo: 'otro' }).eq('id', google.id).select();
      expect(data ?? []).toHaveLength(0);
    });

    it('borrar el ejemplar no borra el libro', async () => {
      const e = await nuevoEjemplar(A);
      await A.db.from('ejemplares').delete().eq('id', e.id);
      const { data } = await A.db.from('libros').select('id').eq('id', e.libro_id);
      expect(data).toHaveLength(1);
    });
  });

  it('insertar dos veces el mismo (usuario, libro) da error 23505', async () => {
    const libro = await nuevoLibro(A, 'google');
    const primero = await A.db.from('ejemplares').insert({ libro_id: libro.id });
    expect(primero.error).toBeNull();
    const segundo = await A.db.from('ejemplares').insert({ libro_id: libro.id });
    expect(segundo.error?.code).toBe('23505');
  });

  it('el rol anonymous no puede leer ninguna tabla', async () => {
    const { dataApi } = defaultDeriveNeonUrls(baseUrl!);
    for (const tabla of ['perfiles', 'libros', 'ejemplares', 'frases']) {
      const r = await fetch(`${dataApi}/${tabla}?select=*`);
      const cuerpo = await r.text();
      expect(r.ok && cuerpo !== '[]', `${tabla}: ${r.status}`).toBe(false);
    }
  });

  it.skipIf(!env.DATABASE_URL_DEV)('todas las tablas de public tienen RLS y anonymous no tiene permisos', async () => {
    const c = new Client(env.DATABASE_URL_DEV);
    await c.connect();
    try {
      const { rows } = await c.query(`
        select c.relname, c.relrowsecurity,
               has_table_privilege('anonymous', c.oid, 'select,insert,update,delete') as anon
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'`);
      expect(rows.map((r) => r.relname).sort()).toEqual(['ejemplares', 'frases', 'libros', 'perfiles', 'schema_migrations']);
      for (const r of rows) {
        expect(r.relrowsecurity, r.relname).toBe(true);
        expect(r.anon, r.relname).toBe(false);
      }
    } finally {
      await c.end();
    }
  });
});
