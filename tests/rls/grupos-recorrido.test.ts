// @vitest-environment node
// Recorrido entero de un grupo con el mismo código que usan las pantallas, contra la rama `dev`.
import { writeFileSync } from 'node:fs';
import { vi } from 'vitest';
import { baseUrl, nuevoUsuario, type Usuario } from './ayudas';

const actual = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('../../src/lib/cliente', () => ({ cliente: new Proxy({}, { get: (_, k) => { const v = (actual.db as Record<PropertyKey, unknown>)[k]; return typeof v === 'function' ? v.bind(actual.db) : v; } }) }));
vi.unmock('../../src/lib/grupos');

import { actualizarEjemplar } from '../../src/lib/datos';
import * as g from '../../src/lib/grupos';
import { pedirAmistad, responderAmistad } from '../../src/lib/lectores';

describe.skipIf(!baseUrl)('recorrido de un grupo (rama dev)', { timeout: 120_000 }, () => {
  it('dos personas eligen, leen, comparten y terminan un libro', async () => {
    vi.stubGlobal('window', new EventTarget());
    const ana = await nuevoUsuario(), bea = await nuevoUsuario();
    const soy = (u: Usuario) => { actual.db = u.db; };
    const pasos: Record<string, unknown> = {};
    for (const [u, nombre] of [[ana, 'Ana Recorrido'], [bea, 'Bea Recorrido']] as const) await u.db.from('perfiles').insert({ nombre });
    soy(ana); await pedirAmistad(bea.id);
    soy(bea); await responderAmistad(ana.id, true);

    soy(ana);
    const id = await g.crearGrupo('Los jueves de novela', 'Una novela por mes, sin apuro.');
    await g.editarGrupo(id, 'Los jueves de novela', 'Una novela por mes.');
    expect(await g.invitarAGrupo(id, [bea.id])).toBe(1);
    soy(bea);
    pasos.invitada = await g.misGrupos();
    expect(await g.responderInvitacion(id, true)).toBe(true);

    const cargar = async (u: Usuario, titulo: string, autor: string, paginas: number) => {
      const { data } = await u.db.from('libros').insert({ fuente: 'manual', titulo, autor, paginas }).select().single();
      await u.db.from('ejemplares').insert({ libro_id: (data as { id: string }).id, paginas });
      return (data as { id: string }).id;
    };
    const p1 = await g.proponerLibro(id, await cargar(bea, 'Rayuela', 'Julio Cortázar', 600), 'Para leerla salteada.');
    soy(ana);
    const p2 = await g.proponerLibro(id, await cargar(ana, 'Ficciones', 'Jorge Luis Borges', 200), '');
    await g.votar(p2); await g.votar(p1);
    soy(bea); await g.votar(p1);
    soy(ana);
    pasos.votacion = await g.verGrupo(id, null);
    expect(await g.borrarPropuesta(p2)).toBe(true);
    await g.elegirLibro(p1);

    const r = (await g.verGrupo(id, null))!.ronda.id;
    pasos.sinSumarme = await g.verGrupo(id, null);
    const mio = await g.sumarmeALectura(r, 300);
    await actualizarEjemplar(mio, { pagina_actual: 60 });
    const a = await g.compartirAporte(r, { tipo: 'frase', texto: 'Una frase de prueba, con su comentario.', comentario: 'Así empieza todo.', pagina: 5 });
    await g.compartirAporte(r, { tipo: 'opinion', texto: 'Me está costando el ritmo, pero me gusta.', comentario: '', pagina: null });
    soy(bea);
    await g.sumarmeALectura(r, 0);
    await g.responderAporte(a, 'Yo también la marqué.');
    const lejos = await g.compartirAporte(r, { tipo: 'analisis', texto: 'Esto pasa mucho más adelante.', comentario: '', pagina: 400 });
    soy(ana);
    expect((await g.misGrupos()).grupos[0].novedad).toBe('respuesta');
    const leyendo = (await g.verGrupo(id, null))!;
    expect(leyendo.ronda.aportes.find((x) => x.id === lejos)?.tapado).toBe(true);
    expect(leyendo.integrantes.map((x) => x.avance)).toEqual([20, 0]);
    pasos.leyendo = leyendo;

    await g.cerrarLectura(r);
    await g.dejarCierre(r, 5, 'La volvería a leer.');
    soy(bea); await g.dejarCierre(r, 4, '');
    const vieja = (await g.verGrupo(id, r))!;
    expect(vieja.ronda.cierres).toHaveLength(2);
    pasos.terminado = vieja;
    expect(await g.borrarRespuestaAporte(vieja.ronda.aportes.find((x) => x.id === a)!.respuestas[0].id)).toBe(true);
    expect(await g.borrarAporte(lejos)).toBe(true);
    soy(ana);
    await g.pasarCoordinacion(id, bea.id);
    await g.salirDeGrupo(id);
    soy(bea);
    expect((await g.verGrupo(id, null))?.historial).toHaveLength(1);
    await g.borrarGrupo(id);
    expect((await g.misGrupos()).grupos).toEqual([]);
    vi.unstubAllGlobals();
    if (process.env.GUARDAR_RECORRIDO) writeFileSync(process.env.GUARDAR_RECORRIDO, JSON.stringify(pasos));
  });
});
