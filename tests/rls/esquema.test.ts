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
  return data as { id: string; vis: string; estado: string; vis_manual: boolean; usuario_id: string; libro_id: string };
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

    it("'leido' → amigos y 'abandonado' → privado", async () => {
      const leido = await nuevoEjemplar(A, { estado: 'leido' });
      const abandonado = await nuevoEjemplar(A, { estado: 'abandonado' });
      expect(leido.vis).toBe('amigos');
      expect(abandonado.vis).toBe('privado');
    });

    it('con vis_manual = true la visibilidad queda fija al cambiar el estado', async () => {
      const e = await nuevoEjemplar(A, { estado: 'porleer' });
      await A.db.from('ejemplares').update({ vis: 'todos', vis_manual: true }).eq('id', e.id);
      const { data } = await A.db.from('ejemplares').update({ estado: 'leido' }).eq('id', e.id).select().single();
      expect(data?.vis).toBe('todos');
    });

    it('cambiar vis a mano la deja fija aunque cambie el estado', async () => {
      const e = await nuevoEjemplar(A, { estado: 'leyendo' });
      const { data: manual } = await A.db.from('ejemplares').update({ vis: 'privado' }).eq('id', e.id).select().single();
      expect(manual?.vis_manual).toBe(true);
      const { data } = await A.db.from('ejemplares').update({ estado: 'leido' }).eq('id', e.id).select().single();
      expect(data?.vis).toBe('privado');
    });

    it('volver vis_manual a false recalcula vis según el estado', async () => {
      const e = await nuevoEjemplar(A, { estado: 'leido' });
      await A.db.from('ejemplares').update({ vis: 'todos', vis_manual: true }).eq('id', e.id);
      const { data } = await A.db.from('ejemplares').update({ vis_manual: false }).eq('id', e.id).select().single();
      expect(data?.vis_manual).toBe(false);
      expect(data?.vis).toBe('amigos');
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
      const { data: n } = await C.db.from('notas').insert({ ejemplar_id: e.id, texto: 'n' }).select().single();
      expect(n?.vis).toBe('amigos');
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
        B.db.from('ejemplares').update({ estado: 'leido' }).eq('id', e.id).select(),
        B.db.from('ejemplares').delete().eq('id', e.id).select(),
        B.db.from('frases').update({ texto: 'hackeado' }).eq('id', f!.id).select(),
        B.db.from('frases').delete().eq('id', f!.id).select(),
        B.db.from('libros').update({ titulo: 'hackeado' }).eq('id', libro.id).select(),
        B.db.from('libros').delete().eq('id', libro.id).select(),
        B.db.from('perfiles').update({ nombre: 'hackeado' }).eq('id', A.id).select(),
        B.db.from('perfiles').delete().eq('id', A.id).select(),
      ]);
      for (const r of intentos) expect(r.data ?? []).toHaveLength(0);

      const { data: sigue } = await A.db.from('ejemplares').select('estado').eq('id', e.id).single();
      expect(sigue?.estado).toBe('porleer');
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
        B.db.from('perfiles').insert({ id: A.id, nombre: 'impostor' }),
        B.db.from('ejemplares').update({ usuario_id: A.id }).eq('id', ejemplarB.id),
      ]);
      for (const r of intentos) expect(r.error?.code).toMatch(/^(42501|23505)$/);

      // creado_por lo pone el trigger: lo que mande el cliente se ignora.
      const { data: creado } = await B.db.from('libros').insert({ fuente: 'manual', titulo: 'x', creado_por: A.id }).select().single();
      expect(creado?.creado_por).toBe(B.id);
      await B.db.from('libros').update({ creado_por: A.id }).eq('id', libroB.id);
      const { data: sigue } = await B.db.from('libros').select('creado_por').eq('id', libroB.id).single();
      expect(sigue?.creado_por).toBe(B.id);
    });
  });

  describe('notas', () => {
    it("una nota nueva es 'privado' y B no la ve aunque el ejemplar sea 'todos'", async () => {
      const e = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      const { data: n, error } = await A.db.from('notas').insert({ ejemplar_id: e.id, texto: 'privada' }).select().single();
      expect(error).toBeNull();
      expect(n?.vis).toBe('privado');
      expect(n?.usuario_id).toBe(A.id);
      const { data } = await B.db.from('notas').select('ejemplar_id').eq('ejemplar_id', e.id);
      expect(data).toHaveLength(0);
    });

    it("B ve la nota solo si la nota y el ejemplar son 'todos'", async () => {
      const visible = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      const oculto = await nuevoEjemplar(A, { estado: 'porleer' });
      await A.db.from('notas').insert([
        { ejemplar_id: visible.id, texto: 'a la vista', vis: 'todos' },
        { ejemplar_id: oculto.id, texto: 'escondida', vis: 'todos' },
      ]);
      const { data } = await B.db.from('notas').select('ejemplar_id, texto').in('ejemplar_id', [visible.id, oculto.id]);
      expect(data).toEqual([{ ejemplar_id: visible.id, texto: 'a la vista' }]);
    });

    it('B no puede crear ni modificar notas en el ejemplar de A', async () => {
      const conNota = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      const sinNota = await nuevoEjemplar(A, { vis: 'todos', vis_manual: true });
      await A.db.from('notas').insert({ ejemplar_id: conNota.id, texto: 'mía', vis: 'todos' });

      const insertar = await B.db.from('notas').insert({ ejemplar_id: sinNota.id, texto: 'intrusa' });
      expect(insertar.error?.code).toBe('42501');
      const suplantar = await B.db.from('notas').insert({ ejemplar_id: sinNota.id, texto: 'intrusa', usuario_id: A.id });
      expect(suplantar.error?.code).toBe('42501');
      const modificar = await B.db.from('notas').update({ texto: 'hackeada' }).eq('ejemplar_id', conNota.id).select();
      expect(modificar.data ?? []).toHaveLength(0);
      const borrar = await B.db.from('notas').delete().eq('ejemplar_id', conNota.id).select();
      expect(borrar.data ?? []).toHaveLength(0);

      const { data } = await A.db.from('notas').select('texto').eq('ejemplar_id', conNota.id).single();
      expect(data?.texto).toBe('mía');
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

    it('nadie puede saber quién agregó un libro de catálogo: creado_por queda null', async () => {
      const google = await nuevoLibro(A, 'google');
      const { data: ol } = await A.db.from('libros')
        .insert({ fuente: 'openlibrary', fuente_id: `OL${randomUUID()}`, titulo: 'T', creado_por: A.id }).select().single();
      const { data } = await B.db.from('libros').select('id, creado_por').in('id', [google.id, ol!.id]);
      expect(data).toHaveLength(2);
      for (const l of data!) expect(l.creado_por).toBeNull();
      const { data: propio } = await A.db.from('libros').select('creado_por').eq('id', google.id).single();
      expect(propio?.creado_por).toBeNull();
    });

    it('un libro manual sí guarda a su dueño', async () => {
      const manual = await nuevoLibro(A, 'manual');
      const { data } = await A.db.from('libros').select('creado_por').eq('id', manual.id).single();
      expect(data?.creado_por).toBe(A.id);
    });

    it('una tapa de catálogo solo puede venir de Google Books u Open Library', async () => {
      const fila = (tapa_url: string) => ({ fuente: 'google', fuente_id: `test-${randomUUID()}`, titulo: 'T', tapa_url });
      const mala = await A.db.from('libros').insert(fila('https://evil.example.com/pixel.gif'));
      expect(mala.error?.code).toBe('23514');
      const http = await A.db.from('libros').insert(fila('http://books.google.com/books/content?id=x'));
      expect(http.error?.code).toBe('23514');
      const buena = await A.db.from('libros').insert(fila('https://books.google.com/books/content?id=x&img=1'));
      expect(buena.error).toBeNull();
      const manualHttp = await A.db.from('libros').insert({ fuente: 'manual', titulo: 'T', tapa_url: 'http://x.example.com/a.webp' });
      expect(manualHttp.error?.code).toBe('23514');
    });

    it('rechaza textos demasiado largos', async () => {
      const largo = await A.db.from('libros').insert({ fuente: 'manual', titulo: 'x'.repeat(501) });
      expect(largo.error?.code).toBe('23514');
      const e = await nuevoEjemplar(A);
      const frase = await A.db.from('frases').insert({ ejemplar_id: e.id, texto: 'x'.repeat(5001) });
      expect(frase.error?.code).toBe('23514');
      const nota = await A.db.from('notas').insert({ ejemplar_id: e.id, texto: 'x'.repeat(20001) });
      expect(nota.error?.code).toBe('23514');
      const enlaces = Array.from({ length: 21 }, (_, i) => ({ url: `https://example.com/${i}` }));
      const muchos = await A.db.from('ejemplares').update({ enlaces }).eq('id', e.id).select();
      expect(muchos.error?.code).toBe('23514');
      const bio = await A.db.from('perfiles').upsert({ id: A.id, nombre: 'A', bio: 'x'.repeat(161) });
      expect(bio.error?.code).toBe('23514');
      const motivoLargo = await A.db.from('ejemplares').update({ motivo: 'x'.repeat(2000) }).eq('id', e.id).select();
      expect(motivoLargo.error).toBeNull();
      const motivoExcedido = await A.db.from('ejemplares').update({ motivo: 'x'.repeat(2001) }).eq('id', e.id).select();
      expect(motivoExcedido.error?.code).toBe('23514');
      const visGigante = await A.db.from('perfiles').upsert({ id: A.id, nombre: 'A', vis_defaults: { relleno: 'x'.repeat(2000) } });
      expect(visGigante.error?.code).toBe('23514');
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
    for (const tabla of ['perfiles', 'libros', 'ejemplares', 'frases', 'notas']) {
      const r = await fetch(`${dataApi}/${tabla}?select=*`);
      const cuerpo = await r.text();
      expect(r.ok && cuerpo !== '[]', `${tabla}: ${r.status}`).toBe(false);
    }
  });

  it('el rol anonymous no puede escribir ni llamar funciones', async () => {
    const { dataApi } = defaultDeriveNeonUrls(baseUrl!);
    const alta = await fetch(`${dataApi}/libros`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ fuente: 'google', fuente_id: `anon-${randomUUID()}`, titulo: 'anon' }),
    });
    expect(alta.ok).toBe(false);
    for (const fn of ['vis_por_defecto', 'usuario_actual']) {
      const r = await fetch(`${dataApi}/rpc/${fn}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fn === 'vis_por_defecto' ? { estado: 'leido' } : {}),
      });
      expect(r.ok, `${fn}: ${r.status}`).toBe(false);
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
      expect(rows.map((r) => r.relname).sort()).toEqual(['ejemplares', 'frases', 'libros', 'notas', 'perfiles', 'schema_migrations']);
      for (const r of rows) {
        expect(r.relrowsecurity, r.relname).toBe(true);
        expect(r.anon, r.relname).toBe(false);
      }
      const { rows: funciones } = await c.query(`
        select p.proname, has_function_privilege('anonymous', p.oid, 'execute') as anon
        from pg_proc p where p.pronamespace = 'public'::regnamespace`);
      for (const f of funciones) expect(f.anon, f.proname).toBe(false);
    } finally {
      await c.end();
    }
  });
});
