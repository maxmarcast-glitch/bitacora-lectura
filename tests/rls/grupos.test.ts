// @vitest-environment node
// Grupos de lectura contra la rama `dev` de Neon.
import { randomUUID } from 'node:crypto';
import { Client } from '@neondatabase/serverless';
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
const ver = (u: Usuario, grupo: string, ronda: string | null = null) => rpc(u, 'ver_grupo', { grupo, ronda });
const sumarse = (u: Usuario, ronda: string, paginas = 0) => rpc<string>(u, 'sumarme_a_lectura', { ronda, paginas, dia: '2026-12-14' });
const compartir = (u: Usuario, ronda: string, extra = {}) => rpc<string>(u, 'compartir_aporte', { ronda, tipo: 'idea', texto: 'Una idea', comentario: '', pagina: null, ...extra });

// Un libro en la biblioteca de alguien, cargado a mano y con título propio.
async function libroManual(u: Usuario, titulo: string, paginas = 100) {
  const { data, error } = await u.db.from('libros').insert({ fuente: 'manual', titulo, autor: 'Autora', paginas }).select().single();
  if (error) throw new Error(error.message);
  const { error: e2 } = await u.db.from('ejemplares').insert({ libro_id: (data as any).id, paginas });
  if (e2) throw new Error(e2.message);
  return (data as any).id as string;
}

describe.skipIf(!baseUrl || !env.DATABASE_URL_DEV)('grupos de lectura (rama dev)', { timeout: 120_000 }, () => {
  const marca = randomUUID().slice(0, 8);
  let A: Usuario, B: Usuario, C: Usuario, D: Usuario;
  const ids = () => [A, B, C, D].map((u) => u.id);

  beforeAll(async () => {
    conexion = new Client(env.DATABASE_URL_DEV);
    await conexion.connect();
    [A, B, C, D] = await Promise.all(['Ana', 'Bea', 'Caro', 'Dani'].map((n) => persona(`${n} ${marca}`)));
    await amigar(A, B);
    await amigar(A, C);
  }, 120_000);
  afterEach(async () => {
    for (const q of [
      'delete from public.suspendidos where usuario_id = any($1)', 'delete from public.administradores where usuario_id = any($1)',
      'delete from public.grupos where creado_por = any($1)', 'delete from public.ejemplares where usuario_id = any($1)',
      'delete from public.bloqueos where quien = any($1)', 'delete from public.reportes where de = any($1)',
    ]) await sql(q, [ids()]);
    // Bloquear rompe la amistad: se rehacen las dos que usan todas las pruebas.
    for (const x of [B, C]) await sql("insert into public.amistades (a, b, pedida_por, estado) values (least($1, $2), greatest($1, $2), $1, 'aceptada') on conflict (a, b) do update set estado = 'aceptada'", [A.id, x.id]);
  }, 120_000);
  afterAll(() => conexion.end());

  // Grupo de A con B y C adentro.
  async function grupo(con = [B, C]) {
    const id = await rpc<string>(A, 'crear_grupo', { nombre: '  Los jueves  ', descripcion: '' });
    if (con.length) await rpc(A, 'invitar_a_grupo', { grupo: id, personas: con.map((x) => x.id) });
    for (const x of con) await rpc(x, 'responder_invitacion', { grupo: id, aceptar: true });
    return id;
  }
  // Y ya leyendo un libro manual de A de 100 páginas.
  async function leyendo(con = [B, C]) {
    const g = await grupo(con);
    const libro = await libroManual(A, 'Rayuela');
    const p = await rpc<string>(A, 'proponer_libro', { grupo: g, libro, motivo: '' });
    await rpc(A, 'votar', { propuesta: p });
    await rpc(A, 'elegir_libro', { propuesta: p });
    return { g, libro, r: (await ver(A, g)).ronda.id as string };
  }

  it('solo se invita a amigos; quien está invitado o afuera no ve ni hace nada', async () => {
    const g = await grupo([]);
    await expect(rpc(A, 'invitar_a_grupo', { grupo: g, personas: [B.id, D.id] })).rejects.toThrow('no_disponible');
    expect(await rpc(A, 'invitar_a_grupo', { grupo: g, personas: [B.id] })).toBe(1);
    const inv = (await rpc(B, 'mis_grupos')).invitaciones;
    expect(inv).toHaveLength(1);
    expect(inv[0]).toMatchObject({ id: g, nombre: 'Los jueves', de: { id: A.id } });
    expect(inv[0].integrantes.map((x: any) => x.id)).toEqual([A.id]);
    const libro = await libroManual(B, 'Mío');
    for (const x of [B, D]) {
      expect(await ver(x, g)).toBeNull();
      await expect(rpc(x, 'proponer_libro', { grupo: g, libro, motivo: '' })).rejects.toThrow('no_disponible');
      await expect(rpc(x, 'editar_grupo', { grupo: g, nombre: 'x', descripcion: '' })).rejects.toThrow('no_disponible');
      await expect(rpc(x, 'borrar_grupo', { grupo: g })).rejects.toThrow('no_disponible');
    }
    await expect(rpc(D, 'responder_invitacion', { grupo: g, aceptar: true })).rejects.toThrow('no_disponible');
    expect(await rpc(B, 'responder_invitacion', { grupo: g, aceptar: true })).toBe(true);
    expect((await ver(B, g)).integrantes.map((x: any) => [x.persona.id, x.coordina])).toEqual([[A.id, true], [B.id, false]]);
    await expect(rpc(B, 'invitar_a_grupo', { grupo: g, personas: [A.id] })).rejects.toThrow('no_disponible');
  });

  it('proponer, votar y cambiar el voto; gana la más votada y el empate lo decide quien coordina', async () => {
    const g = await grupo();
    const p1 = await rpc<string>(A, 'proponer_libro', { grupo: g, libro: await libroManual(A, 'Uno'), motivo: 'Es corto' });
    const p2 = await rpc<string>(B, 'proponer_libro', { grupo: g, libro: await libroManual(B, 'Dos'), motivo: '' });
    await expect(rpc(C, 'proponer_libro', { grupo: g, libro: await libroManual(C, ' UNO '), motivo: '' })).rejects.toThrow('repetido');
    await expect(rpc(A, 'elegir_libro', { propuesta: p1 })).rejects.toThrow('cambio'); // sin votos
    await rpc(A, 'votar', { propuesta: p1 });
    await rpc(B, 'votar', { propuesta: p2 });
    await rpc(C, 'votar', { propuesta: p1 });
    await rpc(C, 'votar', { propuesta: p2 });
    const r = (await ver(C, g)).ronda;
    expect(r.propuestas.map((x: any) => [x.votos, x.mi_voto, x.motivo])).toEqual([[1, false, 'Es corto'], [2, true, '']]);
    expect(JSON.stringify(r)).not.toContain('origen');
    expect(r.propuestas[0].libro.id).toBeNull(); // manual: el original no se muestra
    await expect(rpc(A, 'elegir_libro', { propuesta: p1 })).rejects.toThrow('cambio');
    await expect(rpc(B, 'elegir_libro', { propuesta: p2 })).rejects.toThrow('no_disponible');
    // C se va y su voto con ella: empate, y elige A.
    await rpc(C, 'salir_de_grupo', { grupo: g });
    await rpc(A, 'elegir_libro', { propuesta: p1 });
    expect((await ver(B, g)).ronda).toMatchObject({ estado: 'leyendo', libro: { titulo: 'Uno' }, propuestas: [] });
    await expect(rpc(B, 'votar', { propuesta: p2 })).rejects.toThrow('cambio');
  });

  it('sumarse copia el libro manual, usa el que ya tenía y comparte el avance aunque sea «Solo yo»', async () => {
    const { g, r, libro } = await leyendo();
    const suyo = await libroManual(C, 'rayuela', 300);
    const eb = await sumarse(B, r, 200);
    expect(await sumarse(B, r, 999)).toBe(eb); // dos toques, una sola copia
    const [copia] = await sql('select e.paginas, e.estado, l.id, l.creado_por, l.titulo from public.ejemplares e join public.libros l on l.id = e.libro_id where e.id = $1', [eb]);
    expect(copia).toMatchObject({ paginas: 200, estado: 'leyendo', creado_por: B.id, titulo: 'Rayuela' });
    expect(copia.id).not.toBe(libro);
    expect((await ver(C, g)).ronda.tengo).toEqual({ paginas: 300 });
    const ec = await sumarse(C, r);
    expect(await sql('select libro_id, paginas, estado from public.ejemplares where usuario_id = $1', [C.id])).toEqual([{ libro_id: suyo, paginas: 300, estado: 'leyendo' }]);
    await C.db.from('ejemplares').update({ vis: 'privado', vis_manual: true, pagina_actual: 150 }).eq('id', ec);
    const d = await ver(A, g);
    expect(Object.fromEntries(d.integrantes.map((x: any) => [x.persona.id, x.avance]))).toEqual({ [A.id]: null, [B.id]: 0, [C.id]: 50 });
  });

  it('al sumarse, el libro respeta la privacidad por defecto de la persona, también en una conexión nueva', async () => {
    const { r } = await leyendo();
    await B.db.from('perfiles').update({ vis_defaults: { porleer: 'privado', leyendo: 'privado', leido: 'privado', abandonado: 'privado', frases: 'privado', notas: 'privado' } }).eq('id', B.id);
    const nueva = new Client(env.DATABASE_URL_DEV.replace('-pooler', ''));
    await nueva.connect();
    try {
      await nueva.query('begin');
      await nueva.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: B.id, role: 'authenticated' })]);
      await nueva.query('set local role authenticated');
      const { rows } = await nueva.query("select public.sumarme_a_lectura($1, 100, '2026-12-14') id", [r]);
      await nueva.query('commit');
      expect(await sql('select vis from public.ejemplares where id = $1', [rows[0].id])).toEqual([{ vis: 'privado' }]);
    } finally {
      await nueva.end();
    }
  });

  it('un libro de catálogo se suma sin copiarlo', async () => {
    const g = await grupo([B]);
    const { data } = await A.db.from('libros').insert({ fuente: 'google', fuente_id: `t-${randomUUID()}`, titulo: `Catálogo ${marca}`, autor: 'X' }).select().single();
    const libro = (data as any).id;
    await A.db.from('ejemplares').insert({ libro_id: libro });
    const p = await rpc<string>(A, 'proponer_libro', { grupo: g, libro, motivo: '' });
    await rpc(B, 'votar', { propuesta: p });
    await rpc(A, 'elegir_libro', { propuesta: p });
    const d = await ver(B, g);
    expect(d.ronda.libro.id).toBe(libro);
    await sumarse(B, d.ronda.id, 80);
    expect(await sql('select libro_id from public.ejemplares where usuario_id = $1', [B.id])).toEqual([{ libro_id: libro }]);
  });

  it('lo que está más adelante aparece tapado, en proporción a cada edición', async () => {
    const { g, r } = await leyendo();
    await expect(compartir(B, r)).rejects.toThrow('no_disponible'); // primero hay que sumarse
    await sumarse(A, r); // 100 páginas
    const eb = await sumarse(B, r, 300);
    await compartir(A, r, { tipo: 'frase', texto: ' Andábamos sin buscarnos ', comentario: 'Qué comienzo', pagina: 50 });
    await compartir(A, r, { texto: 'Sin página' });
    await expect(compartir(A, r, { pagina: 101 })).rejects.toThrow('pagina');
    await expect(compartir(A, r, { texto: '  ' })).rejects.toThrow('texto');
    const tapados = async (u: Usuario) => (await ver(u, g)).ronda.aportes.map((x: any) => x.tapado);
    expect(await tapados(A)).toEqual([false, false]);
    expect(await tapados(C)).toEqual([false, true]); // no se sumó
    await B.db.from('ejemplares').update({ pagina_actual: 149 }).eq('id', eb);
    expect(await tapados(B)).toEqual([false, true]);
    await B.db.from('ejemplares').update({ pagina_actual: 150 }).eq('id', eb);
    expect(await tapados(B)).toEqual([false, false]);
    expect((await ver(B, g)).ronda.aportes[1]).toMatchObject({ texto: 'Andábamos sin buscarnos', comentario: 'Qué comienzo', borrable: false });
  });

  it('responder, novedades y borrar: el autor o quien coordina', async () => {
    const { g, r } = await leyendo();
    await sumarse(B, r, 100);
    const a = await compartir(B, r);
    const novedad = async (u: Usuario) => (await rpc(u, 'mis_grupos')).grupos[0]?.novedad;
    expect(await novedad(C)).toBe('libro');
    await ver(C, g);
    expect(await novedad(C)).toBeNull();
    const t = await rpc<string>(C, 'responder_aporte', { aporte: a, texto: 'Coincido' });
    await expect(rpc(D, 'responder_aporte', { aporte: a, texto: 'Hola' })).rejects.toThrow('no_disponible');
    expect(await novedad(B)).toBe('respuesta');
    expect((await ver(B, g)).ronda.aportes[0].respuestas.map((x: any) => [x.texto, x.borrable])).toEqual([['Coincido', false]]);
    expect(await novedad(B)).toBeNull();
    expect(await rpc(B, 'borrar_respuesta_aporte', { respuesta: t })).toBe(false);
    expect(await rpc(C, 'borrar_aporte', { aporte: a })).toBe(false);
    expect(await rpc(D, 'borrar_aporte', { aporte: a })).toBe(false);
    expect(await rpc(A, 'borrar_respuesta_aporte', { respuesta: t })).toBe(true);
    expect(await rpc(A, 'borrar_aporte', { aporte: a })).toBe(true);
  });

  it('al salir se pierde el acceso; lo compartido queda', async () => {
    const { g, r } = await leyendo();
    await sumarse(B, r, 100);
    const a = await compartir(B, r, { texto: 'De Bea' });
    await rpc(A, 'quitar_integrante', { grupo: g, persona: B.id });
    expect(await ver(B, g)).toBeNull();
    expect((await rpc(B, 'mis_grupos')).grupos).toEqual([]);
    await expect(compartir(B, r)).rejects.toThrow('no_disponible');
    await expect(rpc(B, 'responder_aporte', { aporte: a, texto: 'x' })).rejects.toThrow('no_disponible');
    expect((await ver(C, g)).ronda.aportes.map((x: any) => x.texto)).toEqual(['De Bea']);
    expect(await rpc(B, 'borrar_aporte', { aporte: a })).toBe(true); // lo propio se puede borrar igual
  });

  it('si se va quien coordina sigue quien lleva más tiempo; sin nadie, el grupo se borra', async () => {
    const g = await grupo();
    await rpc(A, 'salir_de_grupo', { grupo: g });
    expect((await ver(B, g)).coordino).toBe(true);
    await expect(rpc(C, 'pasar_coordinacion', { grupo: g, persona: C.id })).rejects.toThrow('no_disponible');
    await rpc(B, 'pasar_coordinacion', { grupo: g, persona: C.id });
    expect((await ver(C, g)).coordino).toBe(true);
    await rpc(B, 'salir_de_grupo', { grupo: g });
    await rpc(C, 'salir_de_grupo', { grupo: g });
    expect(await sql('select 1 from public.grupos where id = $1', [g])).toEqual([]);
  });

  it('terminar guarda el historial, abre otra votación y destapa todo', async () => {
    const { g, r } = await leyendo();
    await sumarse(A, r);
    await compartir(A, r, { pagina: 99 });
    await expect(rpc(B, 'dejar_cierre', { ronda: r, puntaje: 5, texto: '' })).rejects.toThrow('no_disponible');
    await expect(rpc(B, 'cerrar_lectura', { ronda: r })).rejects.toThrow('no_disponible');
    await rpc(A, 'cerrar_lectura', { ronda: r });
    await expect(rpc(A, 'cerrar_lectura', { ronda: r })).rejects.toThrow('cambio');
    expect((await rpc(B, 'mis_grupos')).grupos[0]).toMatchObject({ novedad: 'votacion', etapa: 'votacion' });
    const d = await ver(B, g);
    expect(d.ronda).toMatchObject({ estado: 'votacion', propuestas: [] });
    expect(d.historial.map((x: any) => [x.id, x.titulo])).toEqual([[r, 'Rayuela']]);
    await rpc(B, 'dejar_cierre', { ronda: r, puntaje: 5, texto: ' Me encantó ' });
    const vieja = (await ver(B, g, r)).ronda;
    expect(vieja.aportes[0].tapado).toBe(false);
    expect(vieja.cierres).toMatchObject([{ mio: true, puntaje: 5, texto: 'Me encantó' }]);
    await expect(compartir(A, r)).rejects.toThrow('no_disponible');
    await rpc(B, 'responder_aporte', { aporte: vieja.aportes[0].id, texto: 'Tarde, pero sí' });
    expect((await rpc(A, 'mis_grupos')).grupos[0]).toMatchObject({ novedad: 'respuesta', ronda: r });
  });

  it('dos integrantes que se bloquean dejan de verse, sin salir del grupo', async () => {
    const { g, r } = await leyendo();
    await sumarse(B, r, 100);
    const a = await compartir(B, r, { texto: 'De Bea' });
    await rpc(C, 'bloquear', { otro: B.id });
    const deC = await ver(C, g);
    expect(deC.ronda.aportes).toEqual([]);
    expect(deC.integrantes.map((x: any) => x.persona.id)).toEqual([A.id, C.id]);
    expect((await ver(B, g)).integrantes.map((x: any) => x.persona.id)).toEqual([A.id, B.id]);
    await expect(rpc(C, 'responder_aporte', { aporte: a, texto: 'x' })).rejects.toThrow('no_disponible');
    expect((await ver(A, g)).ronda.aportes).toHaveLength(1);
    // Quien coordina sigue viendo a quien bloqueó, para poder sacarlo.
    await rpc(A, 'bloquear', { otro: B.id });
    expect((await ver(A, g)).integrantes.map((x: any) => x.persona.id)).toContain(B.id);
    expect((await ver(A, g)).ronda.aportes).toEqual([]);
  });

  it('una cuenta suspendida queda afuera y, si coordinaba, el grupo sigue', async () => {
    const { g } = await leyendo();
    await sql('insert into public.suspendidos (usuario_id) values ($1)', [A.id]);
    expect(await ver(A, g)).toBeNull();
    await expect(rpc(A, 'crear_grupo', { nombre: 'Otro', descripcion: '' })).rejects.toThrow('no_disponible');
    expect((await ver(B, g)).coordino).toBe(true);
  });

  it('el grupo nunca queda sin quien lo maneje, aunque suspendan a todos y vuelva uno', async () => {
    const g = await grupo([B]);
    await rpc(A, 'invitar_a_grupo', { grupo: g, personas: [C.id] });
    await sql('insert into public.suspendidos (usuario_id) values ($1)', [B.id]);
    await sql('insert into public.suspendidos (usuario_id) values ($1)', [A.id]);
    await sql('delete from public.suspendidos where usuario_id = $1', [B.id]);
    expect((await ver(B, g)).coordino).toBe(true);
    // La invitación sigue en pie, ahora a nombre de quien coordina.
    expect((await rpc(C, 'mis_grupos')).invitaciones).toMatchObject([{ id: g, de: { id: B.id } }]);
  });

  it('terminada la lectura no se sigue viendo por dónde va cada uno', async () => {
    const { g, r } = await leyendo();
    const e = await sumarse(B, r, 100);
    await B.db.from('ejemplares').update({ pagina_actual: 100 }).eq('id', e);
    const deB = async () => (await ver(A, g, r)).integrantes.find((x: any) => x.persona.id === B.id);
    expect(await deB()).toMatchObject({ avance: 100, termino: false });
    await rpc(A, 'cerrar_lectura', { ronda: r });
    expect(await deB()).toMatchObject({ avance: null });
  });

  it('una frase llega hasta 2000 letras', async () => {
    const { r } = await leyendo();
    await sumarse(A, r);
    await expect(compartir(A, r, { tipo: 'frase', texto: 'a'.repeat(2001) })).rejects.toThrow('texto');
    await compartir(A, r, { tipo: 'analisis', texto: 'a'.repeat(2001) });
  });

  it('se puede reportar lo de un grupo y moderarlo; desde afuera no deja rastro', async () => {
    const { r } = await leyendo();
    await sumarse(B, r, 100);
    const a = await compartir(B, r, { texto: 'Feo' });
    const t = await rpc<string>(B, 'responder_aporte', { aporte: a, texto: 'Más feo' });
    const reportar = (u: Usuario, tipo: string, ref: string) => rpc(u, 'reportar_contenido', { tipo, ref, motivo: 'ofensivo', texto: '' });
    await reportar(D, 'aporte', a);
    await reportar(C, 'aporte', a);
    await reportar(C, 'respuesta_grupo', t);
    await sql('insert into public.administradores (usuario_id) values ($1)', [A.id]);
    const lista = (await rpc<any[]>(A, 'mis_reportes_admin')).filter((x) => x.sobre_id === B.id);
    expect(lista.map((x) => [x.tipo, x.contenido, x.sigue])).toEqual([['respuesta_grupo', 'Más feo', true], ['aporte', 'Feo', true]]);
    await rpc(A, 'moderar', { reporte: lista[1].id, accion: 'borrar' });
    expect((await ver(C, (await rpc(C, 'mis_grupos')).grupos[0].id)).ronda.aportes).toEqual([]);
  });

  it('topes: 10 grupos, 30 personas, 3 propuestas, 60 mensajes por hora', async () => {
    const { r } = await leyendo([B]);
    await sumarse(A, r);
    await sql("insert into public.aportes (ronda_id, usuario_id, tipo, texto) select $1, $2, 'idea', 'x' from generate_series(1, 60)", [r, A.id]);
    await expect(compartir(A, r)).rejects.toThrow('limite');
    const g = await grupo([B]);
    for (const t of ['a', 'b', 'c']) await rpc(B, 'proponer_libro', { grupo: g, libro: await libroManual(B, t), motivo: '' });
    await expect(rpc(B, 'proponer_libro', { grupo: g, libro: (await nuevoEjemplar(B)).libro_id, motivo: '' })).rejects.toThrow('limite');
    await sql("insert into public.integrantes (grupo_id, usuario_id, invitado_por) select $1, 'relleno-' || n, $2 from generate_series(1, 28) n", [g, A.id]);
    await expect(rpc(A, 'invitar_a_grupo', { grupo: g, personas: [C.id] })).rejects.toThrow('lleno');
    await sql("insert into public.grupos (nombre, coordinador, creado_por) select 'x', $1, $1 from generate_series(1, 8)", [A.id]);
    await expect(rpc(A, 'crear_grupo', { nombre: 'Otro', descripcion: '' })).rejects.toThrow('limite');
  });

  it('nadie lee ni escribe las tablas directo', async () => {
    for (const t of ['grupos', 'integrantes', 'rondas', 'propuestas', 'votos', 'lecturas_grupo', 'aportes', 'respuestas_aporte']) {
      expect((await A.db.from(t).select('*').limit(1)).error, t).not.toBeNull();
    }
  });
});
