-- Etapa 2, entrega 2: comentarios, "Me llegó", recomendaciones y moderación.
-- Igual que en 005, las tablas nuevas no tienen permisos para nadie: se usan solo por funciones.

-- Tablas -----------------------------------------------------------------------

-- Sin clave foránea a frases: al borrar una frase y deshacer (mismo id), la charla vuelve.
-- `dueno` evita que otra persona que cree una frase con ese id herede la charla.
create table public.comentarios (
  id uuid primary key default gen_random_uuid(),
  frase_id uuid not null,
  dueno text not null,
  usuario_id text not null,
  texto text not null check (char_length(texto) between 1 and 1000),
  creado timestamptz not null default clock_timestamp(),
  huerfano timestamptz
);
create index comentarios_frase_idx on public.comentarios (frase_id, creado);
create index comentarios_dueno_idx on public.comentarios (dueno, creado);
create index comentarios_usuario_idx on public.comentarios (usuario_id, creado);

create table public.llegadas (
  frase_id uuid not null,
  dueno text not null,
  usuario_id text not null,
  creada timestamptz not null default clock_timestamp(),
  huerfano timestamptz,
  primary key (frase_id, usuario_id)
);

-- Hasta cuándo leyó cada persona la charla de una frase.
create table public.lecturas (
  frase_id uuid not null,
  usuario_id text not null,
  hasta timestamptz not null,
  primary key (frase_id, usuario_id)
);

-- Una recomendación es una copia: no depende del libro ni de la frase de quien la mandó.
-- libro_id solo para libros de catálogo; uno cargado a mano viaja como copia.
create table public.recomendaciones (
  id uuid primary key default gen_random_uuid(),
  de text not null,
  para text not null,
  libro_id uuid references public.libros (id) on delete set null,
  fuente text not null,
  titulo text not null,
  autor text not null,
  paginas int,
  tapa_url text,
  sinopsis text,
  mensaje text not null check (char_length(mensaje) between 1 and 1000),
  fragmento text not null default '' check (char_length(fragmento) <= 5000),
  pagina int check (pagina > 0),
  creada timestamptz not null default clock_timestamp(),
  leyo_de timestamptz not null default clock_timestamp(),
  leyo_para timestamptz,
  check (de <> para)
);
create index recomendaciones_de_idx on public.recomendaciones (de, creada);
create index recomendaciones_para_idx on public.recomendaciones (para, creada);

create table public.respuestas (
  id uuid primary key default gen_random_uuid(),
  recomendacion_id uuid not null references public.recomendaciones (id) on delete cascade,
  usuario_id text not null,
  texto text not null check (char_length(texto) between 1 and 1000),
  creada timestamptz not null default clock_timestamp()
);
create index respuestas_recomendacion_idx on public.respuestas (recomendacion_id, creada);
create index respuestas_usuario_idx on public.respuestas (usuario_id, creada);

create table public.suspendidos (usuario_id text primary key, creado timestamptz not null default now());

alter table public.reportes
  add column tipo text not null default 'persona' check (tipo in ('persona', 'comentario', 'recomendacion', 'respuesta')),
  add column ref uuid,
  add column contenido text not null default '',
  add column archivado boolean not null default false;

alter table public.comentarios enable row level security;
alter table public.llegadas enable row level security;
alter table public.lecturas enable row level security;
alter table public.recomendaciones enable row level security;
alter table public.respuestas enable row level security;
alter table public.suspendidos enable row level security;
revoke all on public.comentarios, public.llegadas, public.lecturas, public.recomendaciones, public.respuestas, public.suspendidos
  from public, authenticated, anonymous;

-- Al borrar una frase su charla queda suelta un día (para "Deshacer") y después se limpia.
create function interno.frase_borrada() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.comentarios c set huerfano = now() where c.frase_id = old.id and c.dueno = old.usuario_id;
  update public.llegadas l set huerfano = now() where l.frase_id = old.id and l.dueno = old.usuario_id;
  delete from public.comentarios c where c.huerfano < now() - interval '1 day'
    and not exists (select 1 from public.frases f where f.id = c.frase_id and f.usuario_id = c.dueno);
  delete from public.llegadas l where l.huerfano < now() - interval '1 day'
    and not exists (select 1 from public.frases f where f.id = l.frase_id and f.usuario_id = l.dueno);
  return null;
end
$$;
create index comentarios_huerfano_idx on public.comentarios (huerfano) where huerfano is not null;
create index llegadas_huerfano_idx on public.llegadas (huerfano) where huerfano is not null;
create trigger frases_borrada after delete on public.frases for each row execute function interno.frase_borrada();

-- Internas -----------------------------------------------------------------------

-- Una cuenta suspendida está, para todos, como bloqueada: no ve a nadie ni nadie la ve.
create or replace function interno.hay_bloqueo(x text, y text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.bloqueos k
    where (k.quien = x and k.a_quien = y) or (k.quien = y and k.a_quien = x)
  ) or exists (select 1 from public.suspendidos s where s.usuario_id in (x, y))
$$;

create function interno.es_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.administradores x where x.usuario_id = public.usuario_actual())
$$;

create function interno.persona(quien text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', quien, 'nombre', coalesce(p.nombre, 'Alguien'), 'foto_url', p.foto_url)
  from (select 1) u left join public.perfiles p on p.id = quien
$$;

-- La frase, si es mía o la puedo ver (la misma regla que la política de frases).
create function interno.frase_visible(frase uuid) returns setof public.frases
language sql stable security definer set search_path = ''
as $$
  select f.* from public.frases f join public.ejemplares e on e.id = f.ejemplar_id
  where f.id = frase and (
    f.usuario_id = public.usuario_actual()
    or (interno.puede_ver(f.usuario_id, f.vis) and interno.puede_ver(e.usuario_id, e.vis))
  )
$$;

-- Los comentarios de una frase que el usuario actual puede ver.
create function interno.comentarios_de(frase uuid, dueno_frase text) returns setof public.comentarios
language sql stable security definer set search_path = ''
as $$
  select c.* from public.comentarios c
  where c.frase_id = frase and c.dueno = dueno_frase
    and (c.usuario_id = public.usuario_actual() or not interno.hay_bloqueo(public.usuario_actual(), c.usuario_id))
$$;

create function interno.limpio(t text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  r text := btrim(coalesce(t, ''), E' \t\r\n');
begin
  if char_length(r) not between 1 and 1000 then
    raise exception 'texto';
  end if;
  return r;
end
$$;

-- Comentarios y respuestas comparten el tope por hora.
create function interno.frenar(yo text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('escribe|' || yo, 0));
  if (select count(*) from public.comentarios c where c.usuario_id = yo and c.creado > now() - interval '1 hour')
   + (select count(*) from public.respuestas r where r.usuario_id = yo and r.creada > now() - interval '1 hour') >= 60 then
    raise exception 'limite';
  end if;
end
$$;

-- Frases: charla y "Me llegó" ------------------------------------------------------

create function public.estado_frases(ids uuid[])
returns table (id uuid, comentarios int, me_llego boolean, llegaron int)
language sql stable security definer set search_path = ''
as $$
  select f.id,
    (select count(*)::int from interno.comentarios_de(f.id, f.usuario_id)),
    exists (select 1 from public.llegadas l where l.frase_id = f.id and l.dueno = f.usuario_id and l.usuario_id = public.usuario_actual()),
    case when f.usuario_id = public.usuario_actual() then (
      select count(*)::int from public.llegadas l
      where l.frase_id = f.id and l.dueno = f.usuario_id and not interno.hay_bloqueo(f.usuario_id, l.usuario_id)
    ) end
  from (select distinct x from unnest(ids[1:1000]) x) pedidas cross join lateral interno.frase_visible(pedidas.x) f
$$;

-- Abrirla la marca como leída. null: no existe o no la puedo ver.
create function public.ver_charla(frase uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  f public.frases;
  mia boolean;
begin
  select * into f from interno.frase_visible(ver_charla.frase);
  if f.id is null then return null; end if;
  mia := f.usuario_id = yo;
  insert into public.lecturas (frase_id, usuario_id, hasta) values (f.id, yo, clock_timestamp())
    on conflict (frase_id, usuario_id) do update set hasta = excluded.hasta;
  return (
    select jsonb_build_object(
      'id', f.id, 'texto', f.texto, 'pagina', f.pagina, 'nota', f.nota, 'mia', mia, 'compartida', f.vis <> 'privado' and e.vis <> 'privado', 'vis', f.vis,
      'dueno', interno.persona(f.usuario_id), 'titulo', l.titulo, 'autor', l.autor,
      'me_llego', exists (select 1 from public.llegadas x where x.frase_id = f.id and x.dueno = f.usuario_id and x.usuario_id = yo),
      'llegaron', case when mia then (
        select coalesce(jsonb_agg(interno.persona(x.usuario_id) order by x.creada), '[]')
        from public.llegadas x where x.frase_id = f.id and x.dueno = yo and not interno.hay_bloqueo(yo, x.usuario_id)
      ) end,
      'comentarios', (
        select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'autor', interno.persona(c.usuario_id), 'texto', c.texto, 'creado', c.creado,
          'mio', c.usuario_id = yo, 'borrable', mia or c.usuario_id = yo) order by c.creado, c.id), '[]')
        from (select * from interno.comentarios_de(f.id, f.usuario_id) t order by t.creado desc limit 300) c
      ))
    from public.ejemplares e join public.libros l on l.id = e.libro_id where e.id = f.ejemplar_id
  );
end
$$;

create function public.comentar(frase uuid, texto text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  f public.frases;
  nuevo uuid;
begin
  select * into f from interno.frase_visible(comentar.frase);
  -- En una frase privada (o de un libro privado) no hay con quién charlar.
  if f.id is null or f.vis = 'privado' or (select e.vis from public.ejemplares e where e.id = f.ejemplar_id) = 'privado'
     or exists (select 1 from public.suspendidos s where s.usuario_id = yo) then
    raise exception 'no_disponible';
  end if;
  perform interno.frenar(yo);
  insert into public.comentarios (frase_id, dueno, usuario_id, texto) values (f.id, f.usuario_id, yo, interno.limpio(comentar.texto))
    returning id into nuevo;
  return nuevo;
end
$$;

create function public.borrar_comentario(comentario uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.comentarios c where c.id = comentario and public.usuario_actual() in (c.usuario_id, c.dueno);
  return found;
end
$$;

create function public.me_llego(frase uuid, si boolean) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  f public.frases;
begin
  select * into f from interno.frase_visible(me_llego.frase);
  if f.id is null or f.usuario_id = yo then
    raise exception 'no_disponible';
  end if;
  if si then
    -- El "do update" cubre una marca vieja de otra persona que tuvo una frase con este id.
    insert into public.llegadas (frase_id, dueno, usuario_id) values (f.id, f.usuario_id, yo)
      on conflict (frase_id, usuario_id) do update set dueno = excluded.dueno, huerfano = null;
  else
    delete from public.llegadas l where l.frase_id = f.id and l.usuario_id = yo;
  end if;
  return si;
end
$$;

-- Recomendaciones --------------------------------------------------------------------

-- Todo o nada: si alguien de la lista ya no es amigo, no sale ninguna.
create function public.recomendar(libro uuid, personas text[], mensaje text, fragmento text, pagina int) returns int
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  lib public.libros;
  quienes text[];
  trozo text := btrim(coalesce(recomendar.fragmento, ''), E' \t\r\n');
  aviso text := interno.limpio(recomendar.mensaje);
  enviadas int;
begin
  select l.* into lib from public.libros l join public.ejemplares e on e.libro_id = l.id and e.usuario_id = yo where l.id = recomendar.libro;
  select coalesce(array_agg(distinct p order by p), '{}') into quienes from unnest(personas) p where p is not null;
  if lib.id is null or cardinality(quienes) not between 1 and 50 then
    raise exception 'no_disponible';
  end if;
  if char_length(trozo) > 5000 then
    raise exception 'texto';
  end if;
  if exists (select 1 from unnest(quienes) p where interno.relacion(yo, p) <> 'amigo' or interno.hay_bloqueo(yo, p)) then
    raise exception 'no_disponible';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('recomienda|' || yo, 0));
  if (select count(*) from public.recomendaciones r where r.de = yo and r.creada > now() - interval '1 day') + cardinality(quienes) > 50 then
    raise exception 'limite';
  end if;
  insert into public.recomendaciones (de, para, libro_id, fuente, titulo, autor, paginas, tapa_url, sinopsis, mensaje, fragmento, pagina)
  select yo, p, case when lib.fuente <> 'manual' then lib.id end, lib.fuente, lib.titulo, lib.autor, lib.paginas, lib.tapa_url, lib.sinopsis,
    aviso, trozo, case when trozo <> '' then recomendar.pagina end
  from unnest(quienes) p;
  get diagnostics enviadas = row_count;
  return enviadas;
end
$$;

-- La recomendación, si participo y la otra persona no está bloqueada.
create function interno.recomendacion_visible(recomendacion uuid) returns setof public.recomendaciones
language sql stable security definer set search_path = ''
as $$
  select r.* from public.recomendaciones r
  where r.id = recomendacion and public.usuario_actual() in (r.de, r.para) and not interno.hay_bloqueo(r.de, r.para)
$$;

create function public.ver_recomendacion(recomendacion uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  r public.recomendaciones;
begin
  select * into r from interno.recomendacion_visible(ver_recomendacion.recomendacion);
  if r.id is null then return null; end if;
  update public.recomendaciones x set
    leyo_de = case when x.de = yo then clock_timestamp() else x.leyo_de end,
    leyo_para = case when x.para = yo then clock_timestamp() else x.leyo_para end
  where x.id = r.id;
  return jsonb_build_object(
    'id', r.id, 'mia', r.de = yo, 'persona', interno.persona(case when r.de = yo then r.para else r.de end), 'creada', r.creada,
    'libro', jsonb_build_object('id', r.libro_id, 'fuente', r.fuente, 'titulo', r.titulo, 'autor', r.autor, 'paginas', r.paginas, 'tapa_url', r.tapa_url, 'sinopsis', r.sinopsis),
    'mensaje', r.mensaje, 'fragmento', r.fragmento, 'pagina', r.pagina,
    'puede_responder', interno.relacion(r.de, r.para) = 'amigo',
    'respuestas', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'autor', interno.persona(t.usuario_id), 'texto', t.texto, 'creado', t.creada,
        'mio', t.usuario_id = yo, 'borrable', t.usuario_id = yo) order by t.creada, t.id), '[]')
      from (select * from public.respuestas z where z.recomendacion_id = r.id order by z.creada desc limit 300) t
    ));
end
$$;

create function public.responder_recomendacion(recomendacion uuid, texto text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  r public.recomendaciones;
  nueva uuid;
begin
  select * into r from interno.recomendacion_visible(responder_recomendacion.recomendacion);
  if r.id is null or interno.relacion(r.de, r.para) <> 'amigo' then
    raise exception 'no_disponible';
  end if;
  perform interno.frenar(yo);
  insert into public.respuestas (recomendacion_id, usuario_id, texto) values (r.id, yo, interno.limpio(responder_recomendacion.texto))
    returning id into nueva;
  return nueva;
end
$$;

create function public.borrar_respuesta(respuesta uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.respuestas r where r.id = respuesta and r.usuario_id = public.usuario_actual();
  return found;
end
$$;

create function public.borrar_recomendacion(recomendacion uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.recomendaciones r where r.id = recomendacion and r.de = public.usuario_actual();
  return found;
end
$$;

-- Para vos ------------------------------------------------------------------------------

-- Una fila por recomendación y una por frase, con lo último que escribió otra persona.
create function public.para_vos() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with yo as (select public.usuario_actual() as id),
  recomendadas as (
    select 'recomendacion' as tipo, r.id, r.de = yo.id as mia, case when r.de = yo.id then r.para else r.de end as quien, r.titulo,
      coalesce(u.texto, r.mensaje) as texto, coalesce(u.creada, r.creada) as fecha, u.id is not null as respuesta,
      coalesce(u.creada, r.creada) > coalesce(case when r.de = yo.id then r.leyo_de else r.leyo_para end, '-infinity') as nuevo
    from yo join public.recomendaciones r on yo.id in (r.de, r.para)
    left join lateral (
      select t.* from public.respuestas t where t.recomendacion_id = r.id and t.usuario_id <> yo.id order by t.creada desc limit 1
    ) u on true
    where not interno.hay_bloqueo(r.de, r.para) and (r.para = yo.id or u.id is not null)
  ),
  -- Frases mías con comentarios de otros, y ajenas que comenté y donde después contestó su dueño.
  frases_con_charla as (
    select c.frase_id, c.dueno from public.comentarios c, yo where c.dueno = yo.id and c.usuario_id <> yo.id
    union
    select c.frase_id, c.dueno from public.comentarios c, yo where c.usuario_id = yo.id and c.dueno <> yo.id
  ),
  comentadas as (
    select 'comentario' as tipo, f.id, f.usuario_id = yo.id as mia, u.usuario_id as quien, l.titulo, u.texto, u.creado as fecha, false as respuesta,
      u.creado > coalesce((select x.hasta from public.lecturas x where x.frase_id = f.id and x.usuario_id = yo.id), '-infinity') as nuevo
    from yo cross join frases_con_charla h
    cross join lateral interno.frase_visible(h.frase_id) f
    join public.ejemplares e on e.id = f.ejemplar_id join public.libros l on l.id = e.libro_id
    cross join lateral (
      select c.* from interno.comentarios_de(f.id, f.usuario_id) c
      where c.usuario_id <> yo.id and (
        f.usuario_id = yo.id
        or (c.usuario_id = f.usuario_id and c.creado > (select min(m.creado) from public.comentarios m where m.frase_id = f.id and m.dueno = f.usuario_id and m.usuario_id = yo.id))
      )
      order by c.creado desc limit 1
    ) u
    where f.usuario_id = h.dueno
  ),
  ultimas as (
    select * from (select * from recomendadas union all select * from comentadas) t order by t.fecha desc, t.id limit 30
  )
  select jsonb_build_object(
    'suspendida', exists (select 1 from public.suspendidos s, yo where s.usuario_id = yo.id),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'id', t.id, 'mia', t.mia, 'respuesta', t.respuesta, 'nuevo', t.nuevo, 'fecha', t.fecha,
        'titulo', t.titulo, 'texto', left(t.texto, 200), 'persona', interno.persona(t.quien)) order by t.fecha desc, t.id)
      from ultimas t
    ), '[]'))
$$;

-- Moderación ------------------------------------------------------------------------------

-- Se guarda una copia del texto. Reportar algo que no veo o no existe no da error ni deja rastro.
create function public.reportar_contenido(tipo text, ref uuid, motivo text, texto text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  autor text;
  copia text;
begin
  if (select count(*) from public.reportes r where r.de = yo and r.creado > now() - interval '1 day') >= 20 then
    raise exception 'limite';
  end if;
  if reportar_contenido.tipo = 'comentario' then
    select c.usuario_id, c.texto into autor, copia
    from public.comentarios c cross join lateral interno.frase_visible(c.frase_id) f
    where c.id = reportar_contenido.ref and f.usuario_id = c.dueno and not interno.hay_bloqueo(yo, c.usuario_id);
  elsif reportar_contenido.tipo = 'recomendacion' then
    select r.de, concat_ws(E'\n\n', r.titulo, r.mensaje, nullif(r.fragmento, '')) into autor, copia
    from interno.recomendacion_visible(reportar_contenido.ref) r;
  elsif reportar_contenido.tipo = 'respuesta' then
    select t.usuario_id, t.texto into autor, copia
    from public.respuestas t cross join lateral interno.recomendacion_visible(t.recomendacion_id) r where t.id = reportar_contenido.ref;
  else
    raise exception 'no_disponible';
  end if;
  if autor is null or autor = yo then return; end if;
  insert into public.reportes (de, sobre, motivo, texto, tipo, ref, contenido)
  values (yo, autor, reportar_contenido.motivo, btrim(coalesce(reportar_contenido.texto, '')), reportar_contenido.tipo, reportar_contenido.ref, copia);
end
$$;

drop function public.mis_reportes_admin();
create function public.mis_reportes_admin()
returns table (id uuid, creado timestamptz, motivo text, texto text, de_nombre text, sobre_id text, sobre_nombre text,
  tipo text, contenido text, sigue boolean, suspendida boolean)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.creado, r.motivo, r.texto, coalesce(d.nombre, ''), r.sobre, coalesce(s.nombre, ''), r.tipo, r.contenido,
    case r.tipo
      when 'comentario' then exists (select 1 from public.comentarios c where c.id = r.ref)
      when 'recomendacion' then exists (select 1 from public.recomendaciones c where c.id = r.ref)
      when 'respuesta' then exists (select 1 from public.respuestas c where c.id = r.ref)
      else false
    end,
    exists (select 1 from public.suspendidos x where x.usuario_id = r.sobre)
  from public.reportes r
  left join public.perfiles d on d.id = r.de
  left join public.perfiles s on s.id = r.sobre
  where interno.es_admin() and not r.archivado
  order by r.creado desc
  limit 200
$$;

create function public.moderar(reporte uuid, accion text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.reportes;
begin
  if not interno.es_admin() then
    raise exception 'no_disponible';
  end if;
  select * into r from public.reportes x where x.id = moderar.reporte;
  if r.id is null or accion not in ('borrar', 'suspender', 'levantar', 'archivar')
     or (accion = 'suspender' and exists (select 1 from public.administradores x where x.usuario_id = r.sobre)) then
    raise exception 'no_disponible';
  end if;
  if accion = 'borrar' then
    delete from public.comentarios c where r.tipo = 'comentario' and c.id = r.ref;
    delete from public.recomendaciones c where r.tipo = 'recomendacion' and c.id = r.ref;
    delete from public.respuestas c where r.tipo = 'respuesta' and c.id = r.ref;
  elsif accion = 'suspender' then
    insert into public.suspendidos (usuario_id) values (r.sobre) on conflict do nothing;
  elsif accion = 'levantar' then
    delete from public.suspendidos s where s.usuario_id = r.sobre;
  else
    update public.reportes x set archivado = true where x.id = r.id;
  end if;
end
$$;

-- Permisos ----------------------------------------------------------------------------------

revoke all on all functions in schema interno from public, anonymous;
revoke all on function
  public.estado_frases(uuid[]), public.ver_charla(uuid), public.comentar(uuid, text), public.borrar_comentario(uuid), public.me_llego(uuid, boolean),
  public.recomendar(uuid, text[], text, text, int), public.ver_recomendacion(uuid), public.responder_recomendacion(uuid, text),
  public.borrar_respuesta(uuid), public.borrar_recomendacion(uuid), public.para_vos(),
  public.reportar_contenido(text, uuid, text, text), public.mis_reportes_admin(), public.moderar(uuid, text)
from public, anonymous;
grant execute on function
  public.estado_frases(uuid[]), public.ver_charla(uuid), public.comentar(uuid, text), public.borrar_comentario(uuid), public.me_llego(uuid, boolean),
  public.recomendar(uuid, text[], text, text, int), public.ver_recomendacion(uuid), public.responder_recomendacion(uuid, text),
  public.borrar_respuesta(uuid), public.borrar_recomendacion(uuid), public.para_vos(),
  public.reportar_contenido(text, uuid, text, text), public.mis_reportes_admin(), public.moderar(uuid, text)
to authenticated;
