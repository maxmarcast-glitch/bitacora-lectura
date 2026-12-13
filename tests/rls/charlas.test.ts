// @vitest-environment node
// Comentarios, "Me llegó", recomendaciones y moderación contra la rama `dev` de Neon.
import { randomUUID } from 'node:crypto';
import { Client } from '@neondatabase/serverless';
import { defaultDeriveNeonUrls } from '@neondatabase/neon-js';
import { baseUrl, env, nuevoEjemplar, nuevoUsuario, type Usuario } from './ayudas';

/* eslint-disable @typescript-eslint/no-explicit-any */
async function persona(nombre: string): Promise<Usuario> {
  const u = await nuevoUsuario();
  const { error } = await u.db.from('perfiles').insert({ nombre });
  if (error) throw new Error(error.message);
  return u;
}
async function rpc<T = any>(u: Usuario, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await u.db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
let conexion: Client;
const sql = async <T = any>(texto: string, valores: unknown[] = []) => (await conexion.query(texto, valores)).rows as T[];
async function amigar(a: Usuario, b: Usuario) {
  await rpc(a, 'pedir_amistad', { otro: b.id });
  await rpc(b, 'responder_amistad', { otro: a.id, aceptar: true });
}
async function nuevaFrase(u: Usuario, vis = 'todos', visLibro = 'todos') {
  const e = await nuevoEjemplar(u, { vis: visLibro, vis_manual: true });
  const { data, error } = await u.db.from('frases').insert({ ejemplar_id: e.id, texto: 'Una frase', vis }).select('*').single();
  if (error) throw new Error(error.message);
  return { ...(data as any), libro_id: e.libro_id } as { id: string; ejemplar_id: string; libro_id: string };
}
const charla = (u: Usuario, f: { id: string }) => rpc(u, 'ver_charla', { frase: f.id });
const comentar = (u: Usuario, f: { id: string }, texto = 'Hola') => rpc<string>(u, 'comentar', { frase: f.id, texto });
const textos = (c: any) => c.comentarios.map((x: any) => x.texto);
const items = async (u: Usuario) => (await rpc(u, 'para_vos')).items as any[];
const recomendar = (u: Usuario, libro: string, personas: Usuario[], extra = {}) =>
  rpc<number>(u, 'recomendar', { libro, personas: personas.map((p) => p.id), mensaje: 'Te va a gustar', fragmento: '', pagina: null, ...extra });

describe.skipIf(!baseUrl || !env.DATABASE_URL_DEV)('charlas y recomendaciones (rama dev)', { timeout: 120_000 }, () => {
  const marca = randomUUID().slice(0, 8);
  let A: Usuario, B: Usuario, C: Usuario, D: Usuario;
  beforeAll(async () => {
    conexion = new Client(env.DATABASE_URL_DEV);
    await conexion.connect();
    [A, B, C, D] = await Promise.all(['Ana', 'Bea', 'Caro', 'Dani'].map((n) => persona(`${n} ${marca}`)));
  }, 120_000);
  afterEach(async () => {
    const ids = [A, B, C, D].map((u) => u.id);
    for (const q of [
      'delete from public.suspendidos where usuario_id = any($1)', 'delete from public.administradores where usuario_id = any($1)',
      'delete from public.recomendaciones where de = any($1)', 'delete from public.ejemplares where usuario_id = any($1)',
      'delete from public.comentarios where usuario_id = any($1) or dueno = any($1)', 'delete from public.llegadas where usuario_id = any($1) or dueno = any($1)',
      'delete from public.amistades where a = any($1) or b = any($1)', 'delete from public.bloqueos where quien = any($1)', 'delete from public.reportes where de = any($1)',
    ]) await sql(q, [ids]);
  }, 120_000);
  afterAll(() => conexion.end());

  it('una frase de «Todos» la comenta cualquiera; una de «Amigos», solo amigos; una privada, nadie', async () => {
    const todos = await nuevaFrase(A);
    const amigos = await nuevaFrase(A, 'amigos');
    const privada = await nuevaFrase(A, 'privado');
    const libroPrivado = await nuevaFrase(A, 'todos', 'privado');
    await comentar(C, todos, '  Qué buena  ');
    expect(textos(await charla(A, todos))).toEqual(['Qué buena']);
    await expect(comentar(C, amigos)).rejects.toThrow('no_disponible');
    expect(await charla(C, amigos)).toBeNull();
    await amigar(A, B);
    await comentar(B, amigos, 'Soy amiga');
    expect(textos(await charla(B, amigos))).toEqual(['Soy amiga']);
    for (const f of [privada, libroPrivado]) {
      await expect(comentar(B, f)).rejects.toThrow('no_disponible');
      expect(await charla(B, f)).toBeNull();
      await expect(comentar(A, privada)).rejects.toThrow('no_disponible');
    }
    await expect(comentar(C, todos, '   ')).rejects.toThrow('texto');
    await expect(comentar(C, todos, 'x'.repeat(1001))).rejects.toThrow('texto');
  });

  it('borran un comentario su autor y el dueño de la frase, nadie más', async () => {
    const f = await nuevaFrase(A);
    const deB = await comentar(B, f, 'de B');
    const deC = await comentar(C, f, 'de C');
    expect(await rpc(C, 'borrar_comentario', { comentario: deB })).toBe(false);
    expect(textos(await charla(A, f))).toEqual(['de B', 'de C']);
    expect((await charla(B, f)).comentarios.map((x: any) => x.borrable)).toEqual([true, false]);
    expect(await rpc(B, 'borrar_comentario', { comentario: deB })).toBe(true);
    expect(await rpc(A, 'borrar_comentario', { comentario: deC })).toBe(true);
    expect(textos(await charla(A, f))).toEqual([]);
  });

  it('«Me llegó»: solo la dueña ve quiénes, y nadie se lo pone a su propia frase', async () => {
    const f = await nuevaFrase(A);
    expect(await rpc(B, 'me_llego', { frase: f.id, si: true })).toBe(true);
    expect(await rpc(B, 'me_llego', { frase: f.id, si: true })).toBe(true);
    await expect(rpc(A, 'me_llego', { frase: f.id, si: true })).rejects.toThrow('no_disponible');
    expect((await charla(A, f)).llegaron.map((p: any) => p.id)).toEqual([B.id]);
    expect((await charla(B, f)).me_llego).toBe(true);
    expect((await charla(C, f)).llegaron).toBeNull();
    const estado = (u: Usuario) => rpc(u, 'estado_frases', { ids: [f.id] });
    expect(await estado(A)).toEqual([{ id: f.id, comentarios: 0, me_llego: false, llegaron: 1 }]);
    expect(await estado(C)).toEqual([{ id: f.id, comentarios: 0, me_llego: false, llegaron: null }]);
    expect(await rpc(B, 'me_llego', { frase: f.id, si: false })).toBe(false);
    expect((await charla(A, f)).llegaron).toEqual([]);
  });

  it('borrar y deshacer conserva la charla; otra persona con el mismo id no la hereda', async () => {
    const f = await nuevaFrase(A);
    await comentar(B, f, 'sigo acá');
    const fila = { id: f.id, ejemplar_id: f.ejemplar_id, texto: 'Una frase', vis: 'todos' };
    await A.db.from('frases').delete().eq('id', f.id);
    expect(await charla(A, f)).toBeNull();
    expect(await items(A)).toEqual([]);
    const ajeno = await nuevoEjemplar(D, { vis: 'todos', vis_manual: true });
    expect((await D.db.from('frases').insert({ ...fila, ejemplar_id: ajeno.id })).error).toBeNull();
    expect(textos(await charla(D, f))).toEqual([]);
    await D.db.from('frases').delete().eq('id', f.id);
    expect((await A.db.from('frases').insert(fila)).error).toBeNull();
    expect(textos(await charla(A, f))).toEqual(['sigo acá']);
  });

  it('un bloqueo oculta comentarios entre esas dos personas, también en la frase de una tercera', async () => {
    const f = await nuevaFrase(A);
    const propia = await nuevaFrase(B);
    await comentar(B, f, 'de B');
    await comentar(C, f, 'de C');
    await rpc(B, 'bloquear', { otro: C.id });
    expect(textos(await charla(C, f))).toEqual(['de C']);
    expect(textos(await charla(B, f))).toEqual(['de B']);
    expect(textos(await charla(A, f))).toEqual(['de B', 'de C']);
    expect((await rpc(C, 'estado_frases', { ids: [f.id] }))[0].comentarios).toBe(1);
    await expect(comentar(C, propia)).rejects.toThrow('no_disponible');
    expect(await charla(C, propia)).toBeNull();
  });

  it('si la dueña bloquea a alguien, sus comentarios dejan de verse para todos', async () => {
    const f = await nuevaFrase(A);
    await comentar(B, f, 'insulto');
    await rpc(A, 'bloquear', { otro: B.id });
    expect(textos(await charla(C, f))).toEqual([]);
    expect((await rpc(C, 'estado_frases', { ids: [f.id] }))[0].comentarios).toBe(0);
    await rpc(A, 'desbloquear', { otro: B.id });
    expect(textos(await charla(C, f))).toEqual(['insulto']);
  });

  it('para vos: comentarios en lo mío y la respuesta de la dueña; leerlo lo marca', async () => {
    const f = await nuevaFrase(A);
    await comentar(B, f, 'uno');
    expect(await items(A)).toMatchObject([{ tipo: 'comentario', id: f.id, nuevo: true, mia: true, texto: 'uno', persona: { id: B.id } }]);
    expect(await items(B)).toEqual([]);
    await charla(A, f);
    expect(await items(A)).toMatchObject([{ id: f.id, nuevo: false }]);
    await comentar(A, f, 'gracias');
    expect(await items(B)).toMatchObject([{ tipo: 'comentario', id: f.id, nuevo: true, mia: false, texto: 'gracias', persona: { id: A.id } }]);
    await comentar(C, f, 'me sumo');
    expect((await items(B))[0].texto).toBe('gracias');
    await A.db.from('frases').update({ vis: 'privado' }).eq('id', f.id);
    expect(await items(B)).toEqual([]);
  });

  it('recomendar: solo a amigos, todo o nada, y solo libros propios', async () => {
    await amigar(A, B);
    const e = await nuevoEjemplar(A);
    await expect(recomendar(A, e.libro_id, [B, C])).rejects.toThrow('no_disponible');
    expect(await items(B)).toEqual([]);
    await expect(recomendar(B, e.libro_id, [A])).rejects.toThrow('no_disponible');
    await expect(recomendar(A, e.libro_id, [])).rejects.toThrow('no_disponible');
    await expect(recomendar(A, e.libro_id, [B], { mensaje: '  ' })).rejects.toThrow('texto');
    expect(await recomendar(A, e.libro_id, [B, B])).toBe(1);
  });

  it('cada persona tiene su charla, con la copia del libro y del fragmento', async () => {
    await amigar(A, B); await amigar(A, C);
    const e = await nuevoEjemplar(A, { vis: 'privado', vis_manual: true });
    expect(await recomendar(A, e.libro_id, [B, C], { fragmento: 'Un pasaje', pagina: 12 })).toBe(2);
    const [item] = await items(B);
    expect(item).toMatchObject({ tipo: 'recomendacion', nuevo: true, mia: false, titulo: 'Libro de prueba', persona: { id: A.id } });
    const deC = (await items(C))[0].id;
    expect(await rpc(B, 'ver_recomendacion', { recomendacion: deC })).toBeNull();
    await expect(rpc(B, 'responder_recomendacion', { recomendacion: deC, texto: 'x' })).rejects.toThrow('no_disponible');
    await A.db.from('libros').update({ titulo: 'Cambiado' }).eq('id', e.libro_id);
    const r = await rpc(B, 'ver_recomendacion', { recomendacion: item.id });
    expect(r).toMatchObject({ mia: false, mensaje: 'Te va a gustar', fragmento: 'Un pasaje', pagina: 12, puede_responder: true, libro: { id: null, fuente: 'manual', titulo: 'Libro de prueba' } });
    expect((await items(B))[0].nuevo).toBe(false);
    expect(await items(A)).toEqual([]);
    await rpc(B, 'responder_recomendacion', { recomendacion: item.id, texto: 'Lo empiezo hoy' });
    expect(await items(A)).toMatchObject([{ tipo: 'recomendacion', id: item.id, mia: true, nuevo: true, texto: 'Lo empiezo hoy', persona: { id: B.id } }]);
    expect((await rpc(A, 'ver_recomendacion', { recomendacion: item.id })).respuestas).toMatchObject([{ texto: 'Lo empiezo hoy', borrable: false }]);
  });

  it('sin amistad se lee pero no se contesta; con bloqueo no se ve; solo quien la mandó la elimina', async () => {
    await amigar(A, B);
    const e = await nuevoEjemplar(A);
    await recomendar(A, e.libro_id, [B]);
    const { id } = (await items(B))[0];
    const ver = (u: Usuario) => rpc(u, 'ver_recomendacion', { recomendacion: id });
    const resp = await rpc(A, 'responder_recomendacion', { recomendacion: id, texto: 'ah, y otra cosa' });
    expect(await rpc(B, 'borrar_respuesta', { respuesta: resp })).toBe(false);
    expect(await rpc(A, 'borrar_respuesta', { respuesta: resp })).toBe(true);
    await rpc(A, 'quitar_amistad', { otro: B.id });
    expect((await ver(B)).puede_responder).toBe(false);
    await expect(rpc(B, 'responder_recomendacion', { recomendacion: id, texto: 'x' })).rejects.toThrow('no_disponible');
    await rpc(A, 'bloquear', { otro: B.id });
    expect(await ver(B)).toBeNull();
    expect(await items(B)).toEqual([]);
    expect(await rpc(B, 'borrar_recomendacion', { recomendacion: id })).toBe(false);
    expect(await rpc(A, 'borrar_recomendacion', { recomendacion: id })).toBe(true);
  });

  it('reportar contenido: solo lo que veo, y solo quien administra lo ve y lo modera', async () => {
    const f = await nuevaFrase(A);
    const c = await comentar(B, f, 'algo feo');
    const oculta = await nuevaFrase(A, 'amigos');
    const propio = await comentar(A, oculta, 'secreto');
    const rep = (u: Usuario, ref: string) => rpc(u, 'reportar_contenido', { tipo: 'comentario', ref, motivo: 'ofensivo', texto: '' });
    await rep(A, c);
    await rep(C, propio);
    await sql('insert into public.administradores values ($1)', [D.id]);
    const lista = (await rpc<any[]>(D, 'mis_reportes_admin')).filter((r) => [B.id, A.id].includes(r.sobre_id));
    expect(lista).toMatchObject([{ sobre_id: B.id, tipo: 'comentario', contenido: 'algo feo', sigue: true, suspendida: false }]);
    await expect(rpc(A, 'moderar', { reporte: lista[0].id, accion: 'borrar' })).rejects.toThrow('no_disponible');
    await rpc(D, 'moderar', { reporte: lista[0].id, accion: 'borrar' });
    expect(textos(await charla(A, f))).toEqual([]);
    expect((await rpc<any[]>(D, 'mis_reportes_admin')).find((r) => r.id === lista[0].id)).toMatchObject({ sigue: false, contenido: 'algo feo' });
    await rpc(D, 'moderar', { reporte: lista[0].id, accion: 'archivar' });
    expect((await rpc<any[]>(D, 'mis_reportes_admin')).some((r) => r.id === lista[0].id)).toBe(false);
  });

  it('una cuenta suspendida no ve ni es vista, conserva lo suyo y se puede levantar', async () => {
    await amigar(A, B);
    const deA = await nuevaFrase(A);
    const deB = await nuevaFrase(B);
    await comentar(B, deA, 'de B');
    await rpc(A, 'reportar', { otro: B.id, motivo: 'spam', texto: '' });
    await sql('insert into public.administradores values ($1)', [D.id]);
    const { id } = (await rpc<any[]>(D, 'mis_reportes_admin')).find((r) => r.sobre_id === B.id);
    await rpc(D, 'moderar', { reporte: id, accion: 'suspender' });
    expect(textos(await charla(A, deA))).toEqual([]);
    expect(await charla(A, deB)).toBeNull();
    expect(await charla(B, deA)).toBeNull();
    expect((await A.db.from('frases').select('id').eq('id', deB.id)).data).toEqual([]);
    expect((await B.db.from('frases').select('id').eq('id', deB.id)).data).toHaveLength(1);
    await expect(comentar(B, deB)).rejects.toThrow('no_disponible');
    expect(await rpc(A, 'mis_lectores')).toEqual([]);
    expect(await rpc(B, 'buscar_lectores', { texto: marca })).toEqual([]);
    expect((await rpc(B, 'para_vos')).suspendida).toBe(true);
    await expect(recomendar(A, deA.libro_id, [B])).rejects.toThrow('no_disponible');
    // Archivado, el reporte sigue a la vista mientras dure la suspensión: es la forma de levantarla.
    await rpc(D, 'moderar', { reporte: id, accion: 'archivar' });
    expect((await rpc<any[]>(D, 'mis_reportes_admin')).some((r) => r.id === id)).toBe(true);
    await rpc(D, 'moderar', { reporte: id, accion: 'levantar' });
    expect(textos(await charla(A, deA))).toEqual(['de B']);
    expect((await rpc(B, 'para_vos')).suspendida).toBe(false);
  });

  it('la primera operación de una conexión nueva ya reconoce a la persona', async () => {
    await amigar(A, B);
    const nueva = new Client(env.DATABASE_URL_DEV.replace('-pooler', ''));
    await nueva.connect();
    try {
      await nueva.query('begin');
      await nueva.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A.id, role: 'authenticated' })]);
      await nueva.query('set local role authenticated');
      expect((await nueva.query('select id from public.mis_lectores()')).rows).toEqual([{ id: B.id }]);
      expect((await nueva.query('select public.usuario_actual() v')).rows).toEqual([{ v: A.id }]);
      await nueva.query('rollback');
      expect((await nueva.query('select public.usuario_actual() v')).rows).toEqual([{ v: null }]);
    } finally {
      await nueva.end();
    }
  });

  it('nadie lee ni escribe las tablas directo, y sin sesión no anda ninguna función', async () => {
    for (const t of ['comentarios', 'llegadas', 'lecturas', 'recomendaciones', 'respuestas', 'suspendidos']) {
      expect((await A.db.from(t).select('*')).error, t).not.toBeNull();
    }
    const { dataApi } = defaultDeriveNeonUrls(baseUrl!);
    const x = randomUUID();
    const FUNCIONES: Record<string, unknown> = {
      estado_frases: { ids: [x] }, ver_charla: { frase: x }, comentar: { frase: x, texto: 'x' }, borrar_comentario: { comentario: x }, me_llego: { frase: x, si: true },
      recomendar: { libro: x, personas: ['x'], mensaje: 'x', fragmento: '', pagina: null }, ver_recomendacion: { recomendacion: x },
      responder_recomendacion: { recomendacion: x, texto: 'x' }, borrar_respuesta: { respuesta: x }, borrar_recomendacion: { recomendacion: x }, para_vos: {},
      reportar_contenido: { tipo: 'comentario', ref: x, motivo: 'otro', texto: '' }, moderar: { reporte: x, accion: 'borrar' },
    };
    for (const [fn, args] of Object.entries(FUNCIONES)) {
      const r = await fetch(`${dataApi}/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
      expect(r.ok, fn).toBe(false);
    }
  });
});
