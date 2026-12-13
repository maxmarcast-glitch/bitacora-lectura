// @vitest-environment node
// Amistades, bloqueos y reportes contra la rama `dev` de Neon.
import { randomUUID } from 'node:crypto';
import { Client } from '@neondatabase/serverless';
import { defaultDeriveNeonUrls } from '@neondatabase/neon-js';
import { baseUrl, env, nuevoEjemplar, nuevoUsuario, type Usuario } from './ayudas';

type Fila = { id: string; nombre: string; relacion: string; leyendo: string[] };
const FUNCIONES: Record<string, Record<string, unknown>> = {
  buscar_lectores: { texto: 'ana' }, ver_lector: { otro: 'x' }, mis_lectores: {}, pedir_amistad: { otro: 'x' },
  responder_amistad: { otro: 'x', aceptar: true }, quitar_amistad: { otro: 'x' }, cancelar_pedido: { otro: 'x' }, bloquear: { otro: 'x' },
  desbloquear: { otro: 'x' }, mis_bloqueados: {}, reportar: { otro: 'x', motivo: 'otro', texto: '' }, mis_reportes_admin: {},
};

async function persona(nombre: string): Promise<Usuario> {
  const u = await nuevoUsuario();
  const { error } = await u.db.from('perfiles').insert({ nombre, bio: `Bio de ${nombre}`, meta_anual: 12 });
  if (error) throw new Error(error.message);
  return u;
}

async function rpc<T = unknown>(u: Usuario, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await u.db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

const relacion = async (u: Usuario, otro: Usuario) => (await rpc<Fila[]>(u, 'ver_lector', { otro: otro.id }))[0]?.relacion ?? null;
const pedir = (u: Usuario, otro: Usuario) => rpc<string>(u, 'pedir_amistad', { otro: otro.id });
const responder = (u: Usuario, otro: Usuario, aceptar: boolean) => rpc<string>(u, 'responder_amistad', { otro: otro.id, aceptar });
const quitar = (u: Usuario, otro: Usuario) => rpc<string>(u, 'quitar_amistad', { otro: otro.id });
const cancelar = (u: Usuario, otro: Usuario) => rpc<string>(u, 'cancelar_pedido', { otro: otro.id });
async function amigar(a: Usuario, b: Usuario) {
  await pedir(a, b);
  expect(await responder(b, a, true)).toBe('amigo');
}

// Una sola conexión para todo el archivo: abrir una por consulta hacía lenta la limpieza.
let conexion: Client;
async function sql<T = Record<string, unknown>>(texto: string, valores: unknown[] = []): Promise<T[]> {
  return (await conexion.query(texto, valores)).rows as T[];
}

// Un ejemplar con su frase y su nota, los tres con la misma visibilidad.
async function compartir(u: Usuario, vis: string, campos: Record<string, unknown> = {}) {
  const e = await nuevoEjemplar(u, { vis, vis_manual: true, ...campos });
  const f = await u.db.from('frases').insert({ ejemplar_id: e.id, texto: 'frase', vis }).select('id').single();
  const n = await u.db.from('notas').insert({ ejemplar_id: e.id, texto: 'nota', vis });
  if (f.error || n.error) throw new Error((f.error ?? n.error)!.message);
  return e;
}
async function ve(u: Usuario, e: { id: string }) {
  const [ej, fr, no] = await Promise.all([
    u.db.from('ejemplares').select('id').eq('id', e.id),
    u.db.from('frases').select('id').eq('ejemplar_id', e.id),
    u.db.from('notas').select('texto').eq('ejemplar_id', e.id),
  ]);
  for (const r of [ej, fr, no]) expect(r.error).toBeNull();
  return [ej.data!.length, fr.data!.length, no.data!.length];
}

describe.skipIf(!baseUrl || !env.DATABASE_URL_DEV)('amigos (rama dev)', { timeout: 120_000 }, () => {
  const marca = randomUUID().slice(0, 8);
  let A: Usuario, B: Usuario, C: Usuario, D: Usuario;

  // Neon limita las altas seguidas (429): cuatro cuentas para todo el archivo, limpias antes de cada prueba.
  beforeAll(async () => {
    conexion = new Client(env.DATABASE_URL_DEV);
    await conexion.connect();
    [A, B, C, D] = await Promise.all([persona(`José ${marca}`), persona(`Bea ${marca}`), persona(`Caro ${marca}`), persona(`Dani ${marca}`)]);
  }, 120_000);
  afterEach(async () => {
    const ids = [A, B, C, D].map((u) => u.id);
    await sql('delete from public.ejemplares where usuario_id = any($1)', [ids]);
    await sql('delete from public.amistades where a = any($1) or b = any($1)', [ids]);
    await sql('delete from public.bloqueos where quien = any($1)', [ids]);
    await sql('delete from public.reportes where de = any($1)', [ids]);
  }, 120_000);
  afterAll(() => conexion.end());

  it('pedir y aceptar: cada uno ve la relación correcta', async () => {
    expect(await relacion(A, B)).toBe('ninguna');
    expect(await pedir(A, B)).toBe('enviada');
    expect(await pedir(A, B)).toBe('enviada');
    expect([await relacion(A, B), await relacion(B, A)]).toEqual(['enviada', 'recibida']);
    expect((await rpc<Fila[]>(B, 'mis_lectores')).map((l) => [l.id, l.relacion])).toEqual([[A.id, 'recibida']]);
    expect(await responder(B, A, true)).toBe('amigo');
    expect([await relacion(A, B), await relacion(B, A)]).toEqual(['amigo', 'amigo']);
    expect(await rpc(C, 'mis_lectores')).toEqual([]);
  });

  it('nadie puede aceptar su propio pedido', async () => {
    await pedir(A, B);
    expect(await responder(A, B, true)).toBe('enviada');
    expect(await relacion(B, A)).toBe('recibida');
  });

  it('pedidos cruzados dejan amigos', async () => {
    await Promise.all([pedir(A, B), pedir(B, A)]);
    expect([await relacion(A, B), await relacion(B, A)]).toEqual(['amigo', 'amigo']);
    expect(await sql('select 1 from public.amistades where $1 in (a, b)', [A.id])).toHaveLength(1);
  });

  it('no se puede pedir a uno mismo ni a alguien inexistente', async () => {
    await expect(pedir(A, A)).rejects.toThrow('no_disponible');
    await expect(rpc(A, 'pedir_amistad', { otro: 'nadie' })).rejects.toThrow('no_disponible');
  });

  it('con 50 pedidos pendientes no deja mandar otro', async () => {
    await sql(`insert into public.amistades (a, b, pedida_por, estado)
      select least($1, 'x' || n), greatest($1, 'x' || n), $1, 'pendiente' from generate_series(1, 50) n`, [A.id]);
    await expect(pedir(A, B)).rejects.toThrow('limite');
    await sql(`delete from public.amistades where $1 in (a, b)`, [A.id]);
  });

  it('el amigo ve lo de amigos, el desconocido y quien solo pidió no', async () => {
    const deAmigos = await compartir(A, 'amigos');
    const privado = await compartir(A, 'privado');
    const deTodos = await compartir(A, 'todos');
    await pedir(C, A);
    expect(await ve(B, deAmigos)).toEqual([0, 0, 0]);
    await amigar(A, B);
    expect(await ve(B, deAmigos)).toEqual([1, 1, 1]);
    expect(await ve(C, deAmigos)).toEqual([0, 0, 0]);
    for (const u of [B, C]) {
      expect(await ve(u, privado)).toEqual([0, 0, 0]);
      expect(await ve(u, deTodos)).toEqual([1, 1, 1]);
    }
  });

  it('una frase de amigos en un libro privado no se ve', async () => {
    await amigar(A, B);
    const e = await nuevoEjemplar(A, { vis: 'privado', vis_manual: true });
    await A.db.from('frases').insert({ ejemplar_id: e.id, texto: 'x', vis: 'amigos' });
    expect(await ve(B, e)).toEqual([0, 0, 0]);
  });

  it('un amigo no puede modificar lo ajeno', async () => {
    const e = await compartir(A, 'amigos');
    await amigar(A, B);
    await B.db.from('ejemplares').update({ puntaje: 1 }).eq('id', e.id);
    await B.db.from('frases').delete().eq('ejemplar_id', e.id);
    expect((await B.db.from('frases').insert({ ejemplar_id: e.id, texto: 'intrusa' })).error).not.toBeNull();
    const { data } = await A.db.from('ejemplares').select('puntaje, frases(id)').eq('id', e.id).single();
    expect(data).toMatchObject({ puntaje: 0, frases: [{}] });
  });

  it('leyendo muestra solo los títulos que puedo ver', async () => {
    await compartir(A, 'amigos', { estado: 'leyendo' });
    await compartir(A, 'privado', { estado: 'leyendo' });
    const leyendo = async (u: Usuario) => (await rpc<Fila[]>(u, 'ver_lector', { otro: A.id }))[0].leyendo;
    expect(await leyendo(B)).toEqual([]);
    await amigar(A, B);
    expect(await leyendo(B)).toEqual(['Libro de prueba']);
  });

  it('eliminar corta el acceso para los dos', async () => {
    await amigar(A, B);
    const [eA, eB] = [await compartir(A, 'amigos'), await compartir(B, 'amigos')];
    expect(await quitar(B, A)).toBe('ninguna');
    expect(await ve(B, eA)).toEqual([0, 0, 0]);
    expect(await ve(A, eB)).toEqual([0, 0, 0]);
    expect(await relacion(A, B)).toBe('ninguna');
  });

  it('rechazar no se delata y cancelar no salta los 30 días', async () => {
    await pedir(A, B);
    expect(await responder(B, A, false)).toBe('ninguna');
    expect([await relacion(A, B), await relacion(B, A)]).toEqual(['enviada', 'ninguna']);
    expect(await cancelar(A, B)).toBe('ninguna');
    expect(await pedir(A, B)).toBe('enviada');
    expect(await relacion(B, A)).toBe('ninguna');
    // Bloquear y desbloquear tampoco lo salta.
    await rpc(A, 'bloquear', { otro: B.id });
    await rpc(A, 'desbloquear', { otro: B.id });
    expect(await relacion(A, B)).toBe('ninguna');
    await pedir(A, B);
    expect(await relacion(B, A)).toBe('ninguna');
    await sql(`update public.amistades set respondida = now() - interval '31 days' where $1 in (a, b)`, [A.id]);
    expect(await relacion(A, B)).toBe('ninguna');
    await pedir(A, B);
    expect(await relacion(B, A)).toBe('recibida');
  });

  it('cancelar borra un pedido propio, pero no una amistad ya aceptada', async () => {
    await pedir(A, B);
    expect(await cancelar(B, A)).toBe('recibida');
    expect(await cancelar(A, B)).toBe('ninguna');
    expect(await relacion(B, A)).toBe('ninguna');
    await amigar(A, B);
    expect(await cancelar(A, B)).toBe('amigo');
    expect(await relacion(B, A)).toBe('amigo');
  });

  it('mis_bloqueados no delata que la otra persona me bloqueó antes', async () => {
    const bloqueados = async (u: Usuario) => (await rpc<Fila[]>(u, 'mis_bloqueados')).map((l) => l.id);
    await rpc(B, 'bloquear', { otro: A.id });
    await rpc(A, 'bloquear', { otro: B.id });
    expect(await bloqueados(A)).toEqual([]);
    expect(await bloqueados(B)).toEqual([A.id]);
  });

  it('si quien rechazó pide después: amigos si el pedido seguía, pedido nuevo si no', async () => {
    await pedir(A, B);
    await responder(B, A, false);
    expect(await pedir(B, A)).toBe('amigo');
    await pedir(C, D);
    await responder(D, C, false);
    await cancelar(C, D);
    expect(await pedir(D, C)).toBe('enviada');
    expect(await relacion(C, D)).toBe('recibida');
  });

  it('bloquear oculta en los dos sentidos', async () => {
    const [eA, eD] = [await compartir(A, 'todos'), await compartir(D, 'todos')];
    await amigar(A, D);
    await rpc(A, 'bloquear', { otro: D.id });
    expect(await ve(A, eD)).toEqual([0, 0, 0]);
    expect(await ve(D, eA)).toEqual([0, 0, 0]);
    for (const [u, o] of [[A, D], [D, A]]) {
      expect(await relacion(u, o)).toBeNull();
      const hallados = await rpc<Fila[]>(u, 'buscar_lectores', { texto: marca });
      expect(hallados.map((l) => l.id)).not.toContain(o.id);
      expect(await rpc(u, 'mis_lectores')).toEqual([]);
      await expect(pedir(u, o)).rejects.toThrow('no_disponible');
    }
    expect((await rpc<Fila[]>(A, 'mis_bloqueados')).map((l) => l.id)).toEqual([D.id]);
    expect(await rpc(D, 'mis_bloqueados')).toEqual([]);
    // Quien está bloqueado no puede sacarse el bloqueo.
    await rpc(D, 'desbloquear', { otro: A.id });
    expect(await relacion(D, A)).toBeNull();
    await rpc(A, 'desbloquear', { otro: D.id });
    expect(await relacion(A, D)).toBe('ninguna');
    expect(await ve(D, eA)).toEqual([1, 1, 1]);
  });

  it('buscar ignora tildes y mayúsculas, no toma comodines y nunca me devuelve a mí', async () => {
    const ids = async (u: Usuario, texto: string) => (await rpc<Fila[]>(u, 'buscar_lectores', { texto })).map((l) => l.id);
    expect(await ids(B, `JOSE ${marca}`)).toEqual([A.id]);
    expect(await ids(B, `  josé ${marca} `)).toEqual([A.id]);
    expect(await ids(A, `jose ${marca}`)).toEqual([]);
    for (const texto of ['%%', '__', 'j', ' ', '\\\\']) expect(await ids(B, texto), texto).toEqual([]);
    expect((await ids(B, 'jose')).length).toBeLessThanOrEqual(20);
  });

  it('el perfil ajeno no se lee por la tabla y ver_lector no trae de más', async () => {
    await amigar(A, B);
    expect((await B.db.from('perfiles').select('*').eq('id', A.id)).data).toEqual([]);
    expect((await A.db.from('perfiles').select('id')).data).toEqual([{ id: A.id }]);
    const [fila] = await rpc<Fila[]>(B, 'ver_lector', { otro: A.id });
    expect(Object.keys(fila).sort()).toEqual(['bio', 'foto_url', 'id', 'leyendo', 'nombre', 'relacion']);
    expect(fila).toMatchObject({ nombre: `José ${marca}`, bio: `Bio de José ${marca}` });
  });

  it('un libro manual se ve solo si puedo ver el ejemplar, y nadie engancha su biblioteca a un libro ajeno', async () => {
    const e = await compartir(A, 'amigos');
    const libros = async (u: Usuario) => (await u.db.from('libros').select('id').eq('id', e.libro_id)).data;
    await amigar(A, B);
    expect(await libros(B)).toHaveLength(1);
    expect(await libros(C)).toEqual([]);
    expect((await C.db.from('ejemplares').insert({ libro_id: e.libro_id })).error).not.toBeNull();
    // Quien lo creó lo podría seguir editando: se suma una copia propia.
    expect((await B.db.from('ejemplares').insert({ libro_id: e.libro_id })).error).not.toBeNull();
    const mio = await nuevoEjemplar(B);
    const { data } = await B.db.from('ejemplares').update({ libro_id: e.libro_id }).eq('id', mio.id).select();
    expect(data ?? []).toEqual([]);
    await quitar(A, B);
    expect(await libros(B)).toEqual([]);
  });

  it('las tablas internas no se leen ni se escriben', async () => {
    await amigar(A, B);
    for (const t of ['amistades', 'bloqueos', 'reportes', 'administradores']) {
      const { data, error } = await A.db.from(t).select('*');
      expect(error ?? (data!.length === 0 ? 'vacía' : null), t).not.toBeNull();
    }
    expect((await A.db.from('administradores').insert({ usuario_id: A.id })).error).not.toBeNull();
    const [a, b] = [A.id, C.id].sort();
    expect((await A.db.from('amistades').insert({ a, b, pedida_por: A.id, estado: 'aceptada' })).error).not.toBeNull();
  });

  it('anonymous no puede llamar ninguna función', async () => {
    const { dataApi } = defaultDeriveNeonUrls(baseUrl!);
    for (const [fn, args] of Object.entries(FUNCIONES)) {
      const r = await fetch(`${dataApi}/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
      expect(r.ok, `${fn}: ${r.status}`).toBe(false);
    }
    const abiertas = await sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'interno') and has_function_privilege('anonymous', p.oid, 'execute')`);
    expect(abiertas).toEqual([]);
  });

  it('reportes: solo el administrador los ve', async () => {
    await rpc(A, 'reportar', { otro: B.id, motivo: 'spam', texto: 'manda propaganda' });
    expect((await A.db.rpc('reportar', { otro: B.id, motivo: 'inventado', texto: '' })).error).not.toBeNull();
    expect(await rpc(B, 'mis_reportes_admin')).toEqual([]);
    expect(await rpc(A, 'mis_reportes_admin')).toEqual([]);
    await sql('insert into public.administradores values ($1)', [C.id]);
    try {
      const filas = await rpc<Record<string, string>[]>(C, 'mis_reportes_admin');
      expect(filas.find((f) => f.sobre_id === B.id)).toMatchObject({
        motivo: 'spam', texto: 'manda propaganda', de_nombre: `José ${marca}`, sobre_nombre: `Bea ${marca}`,
      });
    } finally {
      await sql('delete from public.administradores where usuario_id = $1', [C.id]);
    }
  });
});
