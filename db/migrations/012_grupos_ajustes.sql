-- Ajustes de la revisión de 010.

-- El tope de grupos cuenta los que coordino: son los que puedo borrar para hacer lugar.
create or replace function public.crear_grupo(nombre text, descripcion text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  llamado text := interno.recortado(crear_grupo.nombre, 80);
  nuevo uuid;
begin
  if llamado = '' then raise exception 'texto'; end if;
  if interno.suspendida(yo) or not exists (select 1 from public.perfiles p where p.id = yo) then raise exception 'no_disponible'; end if;
  perform pg_advisory_xact_lock(hashtextextended('grupo|' || yo, 0));
  if (select count(*) from public.grupos g where g.coordinador = yo) >= 10 then raise exception 'limite'; end if;
  insert into public.grupos (nombre, descripcion, coordinador, creado_por)
    values (llamado, interno.recortado(crear_grupo.descripcion, 500), yo, yo) returning id into nuevo;
  insert into public.rondas (grupo_id) values (nuevo);
  insert into public.integrantes (grupo_id, usuario_id, estado, invitado_por) values (nuevo, yo, 'activo', yo);
  return nuevo;
end
$$;

-- Una frase llega hasta 2000 letras; lo demás, hasta 5000.
create or replace function public.compartir_aporte(ronda uuid, tipo text, texto text, comentario text, pagina int) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  e public.ejemplares;
  t text := interno.recortado(compartir_aporte.texto, case when compartir_aporte.tipo = 'frase' then 2000 else 5000 end);
  nuevo uuid;
begin
  if t = '' then raise exception 'texto'; end if;
  perform interno.entrar_grupo((select x.grupo_id from public.rondas x where x.id = compartir_aporte.ronda));
  select * into e from interno.ejemplar_de(compartir_aporte.ronda, yo);
  if e.id is null or not exists (select 1 from public.rondas x where x.id = compartir_aporte.ronda and x.estado = 'leyendo') then raise exception 'no_disponible'; end if;
  if compartir_aporte.pagina <= 0 or (e.paginas > 0 and compartir_aporte.pagina > e.paginas) then raise exception 'pagina'; end if;
  perform interno.frenar(yo);
  insert into public.aportes (ronda_id, usuario_id, tipo, texto, comentario, pagina, de_paginas)
    values (compartir_aporte.ronda, yo, compartir_aporte.tipo, t,
      case when compartir_aporte.tipo = 'frase' then interno.recortado(compartir_aporte.comentario, 1000) else '' end,
      compartir_aporte.pagina, nullif(e.paginas, 0))
    returning id into nuevo;
  return nuevo;
end
$$;

-- El avance se ve solo mientras se lee juntos. Llegar a la última página no es haberlo terminado.
create or replace function public.ver_grupo(grupo uuid, ronda uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  g public.grupos;
  r public.rondas;
  mio public.ejemplares;
  tengo public.ejemplares;
  coordino boolean;
begin
  if not interno.en_grupo(ver_grupo.grupo, yo) then return null; end if;
  select * into g from public.grupos x where x.id = ver_grupo.grupo;
  select * into r from public.rondas x where x.grupo_id = g.id and (case when ver_grupo.ronda is null then x.estado <> 'terminado' else x.id = ver_grupo.ronda end);
  if r.id is null then return null; end if;
  coordino := g.coordinador = yo;
  select * into mio from interno.ejemplar_de(r.id, yo);
  if mio.id is null and r.estado = 'leyendo' then select * into tengo from interno.mi_mismo_libro(r, yo); end if;
  if r.estado <> 'terminado' then
    update public.integrantes i set visto = clock_timestamp() where i.grupo_id = g.id and i.usuario_id = yo;
  end if;
  update public.aportes a set leido = clock_timestamp() where a.ronda_id = r.id and a.usuario_id = yo;
  return jsonb_build_object(
    'id', g.id, 'nombre', g.nombre, 'descripcion', g.descripcion, 'coordino', coordino,
    'integrantes', (
      select coalesce(jsonb_agg(jsonb_build_object('persona', interno.persona(i.usuario_id), 'soy_yo', i.usuario_id = yo, 'coordina', i.usuario_id = g.coordinador,
        'estado', i.estado, 'avance', case when r.estado = 'leyendo' then (select interno.avance(e) from interno.ejemplar_de(r.id, i.usuario_id) e) end,
        'termino', coalesce((select e.estado = 'leido' and r.estado = 'leyendo' from interno.ejemplar_de(r.id, i.usuario_id) e), false)) order by i.estado, i.desde, i.usuario_id), '[]')
      from interno.gente(g.id) i where i.estado = 'activo' or coordino
    ),
    'ronda', jsonb_build_object(
      'id', r.id, 'estado', r.estado, 'elegida', r.elegida, 'terminada', r.terminada,
      'libro', case when r.estado <> 'votacion' then interno.libro_json(r.origen, r.fuente, r.titulo, r.autor, r.paginas, r.tapa_url, r.sinopsis) end,
      'propuestas', case when r.estado = 'votacion' then (
        select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'libro', interno.libro_json(p.origen, p.fuente, p.titulo, p.autor, p.paginas, p.tapa_url, null),
          'mia', p.usuario_id = yo,
          'persona', case when p.usuario_id = yo or not interno.hay_bloqueo(yo, p.usuario_id) then interno.persona(p.usuario_id) end,
          'motivo', case when p.usuario_id = yo or not interno.hay_bloqueo(yo, p.usuario_id) then p.motivo else '' end,
          'votos', (select count(*) from public.votos v where v.propuesta_id = p.id),
          'mi_voto', exists (select 1 from public.votos v where v.propuesta_id = p.id and v.usuario_id = yo)) order by p.creada, p.id), '[]')
        from public.propuestas p where p.ronda_id = r.id
      ) else '[]' end,
      'mi_lectura', case when mio.id is not null then jsonb_build_object('ejemplar_id', mio.id, 'pagina_actual', mio.pagina_actual, 'paginas', mio.paginas, 'estado', mio.estado, 'inicio', mio.inicio) end,
      'tengo', case when tengo.id is not null then jsonb_build_object('paginas', tengo.paginas) end,
      'aportes', (
        select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'tipo', a.tipo, 'texto', a.texto, 'comentario', a.comentario, 'pagina', a.pagina, 'creado', a.creado,
          'autor', interno.persona(a.usuario_id), 'mio', a.usuario_id = yo, 'borrable', coordino or a.usuario_id = yo,
          'tapado', a.usuario_id <> yo and r.estado <> 'terminado' and interno.adelanta(a.pagina, a.de_paginas, mio),
          'respuestas', (
            select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'autor', interno.persona(t.usuario_id), 'texto', t.texto, 'creado', t.creada,
              'mio', t.usuario_id = yo, 'borrable', coordino or t.usuario_id = yo) order by t.creada, t.id), '[]')
            from (select * from public.respuestas_aporte z where z.aporte_id = a.id and (z.usuario_id = yo or not interno.hay_bloqueo(yo, z.usuario_id))
              order by z.creada desc limit 100) t
          )) order by a.creado desc, a.id), '[]')
        from (select * from public.aportes z where z.ronda_id = r.id and (z.usuario_id = yo or not interno.hay_bloqueo(yo, z.usuario_id)) order by z.creado desc limit 300) a
      ),
      'cierres', (
        select coalesce(jsonb_agg(jsonb_build_object('persona', interno.persona(l.usuario_id), 'mio', l.usuario_id = yo, 'puntaje', coalesce(l.puntaje, 0), 'texto', l.cierre)
          order by l.usuario_id = yo desc, l.usuario_id), '[]')
        from public.lecturas_grupo l
        where l.ronda_id = r.id and (l.puntaje is not null or l.cierre <> '') and (l.usuario_id = yo or not interno.hay_bloqueo(yo, l.usuario_id))
      )),
    'historial', (
      select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'titulo', h.titulo, 'autor', h.autor, 'tapa_url', h.tapa_url, 'terminada', h.terminada) order by h.terminada desc), '[]')
      from public.rondas h where h.grupo_id = g.id and h.estado = 'terminado'
    ));
end
$$;

-- Las invitaciones sin responder pasan a nombre de quien coordina ahora.
create function interno.cambio_coordinacion() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.integrantes i set invitado_por = new.coordinador where i.grupo_id = new.id and i.estado = 'invitado';
  return null;
end
$$;
create trigger grupos_coordinacion after update of coordinador on public.grupos
  for each row when (old.coordinador is distinct from new.coordinador) execute function interno.cambio_coordinacion();

-- Primero traba los grupos, para no elegir a alguien que justo se está yendo.
create or replace function interno.suspendida_coordinaba() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.grupos g where g.coordinador = new.usuario_id order by g.id for update;
  update public.grupos g set coordinador = x.usuario_id
  from (
    select distinct on (i.grupo_id) i.grupo_id, i.usuario_id from public.integrantes i
    where i.estado = 'activo' and i.usuario_id <> new.usuario_id and not interno.suspendida(i.usuario_id)
    order by i.grupo_id, i.desde, i.usuario_id
  ) x
  where g.coordinador = new.usuario_id and x.grupo_id = g.id;
  return null;
end
$$;

-- Si quien coordina está suspendido porque no había nadie más, toma el lugar quien vuelve.
create function interno.vuelve_al_grupo() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.grupos g join public.integrantes i on i.grupo_id = g.id and i.usuario_id = old.usuario_id and i.estado = 'activo' order by g.id for update of g;
  update public.grupos g set coordinador = old.usuario_id
  where interno.suspendida(g.coordinador)
    and exists (select 1 from public.integrantes i where i.grupo_id = g.id and i.usuario_id = old.usuario_id and i.estado = 'activo');
  return null;
end
$$;
create trigger suspendidos_vuelve after delete on public.suspendidos for each row execute function interno.vuelve_al_grupo();

revoke all on all functions in schema interno from public, anonymous;
