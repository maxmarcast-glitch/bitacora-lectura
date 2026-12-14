-- Grupos de lectura: elegir un libro entre todos, leerlo y compartir solo ahí adentro.
-- Igual que en 007, las tablas no tienen permisos para nadie: se usan solo por funciones,
-- y cada función comprueba en cada llamada que la persona sea integrante.

-- Tablas -----------------------------------------------------------------------

create table public.grupos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(nombre) between 1 and 80),
  descripcion text not null default '' check (char_length(descripcion) <= 500),
  coordinador text not null,
  creado_por text not null,
  creado timestamptz not null default clock_timestamp()
);
create index grupos_coordinador_idx on public.grupos (coordinador);
create index grupos_creado_por_idx on public.grupos (creado_por);

-- visto: hasta cuándo vio las novedades del grupo.
create table public.integrantes (
  grupo_id uuid not null references public.grupos (id) on delete cascade,
  usuario_id text not null,
  estado text not null default 'invitado' check (estado in ('invitado', 'activo')),
  invitado_por text not null,
  desde timestamptz not null default clock_timestamp(),
  visto timestamptz not null default clock_timestamp(),
  primary key (grupo_id, usuario_id)
);
create index integrantes_usuario_idx on public.integrantes (usuario_id);

-- Cada libro del grupo es una ronda: se vota, se lee y queda en el historial.
-- El libro es una copia; `origen` es el libro de quien lo propuso (si es manual, no se muestra a nadie).
create table public.rondas (
  id uuid primary key default gen_random_uuid(),
  grupo_id uuid not null references public.grupos (id) on delete cascade,
  estado text not null default 'votacion' check (estado in ('votacion', 'leyendo', 'terminado')),
  origen uuid,
  fuente text,
  titulo text,
  autor text,
  paginas int,
  tapa_url text,
  sinopsis text,
  abierta timestamptz not null default clock_timestamp(),
  elegida timestamptz,
  terminada timestamptz,
  check (estado = 'votacion' or titulo is not null)
);
create unique index rondas_abierta_idx on public.rondas (grupo_id) where estado <> 'terminado';
create index rondas_grupo_idx on public.rondas (grupo_id, abierta);

create table public.propuestas (
  id uuid primary key default gen_random_uuid(),
  ronda_id uuid not null references public.rondas (id) on delete cascade,
  usuario_id text not null,
  motivo text not null default '' check (char_length(motivo) <= 500),
  origen uuid not null,
  fuente text not null,
  titulo text not null,
  autor text not null,
  paginas int,
  tapa_url text,
  sinopsis text,
  creada timestamptz not null default clock_timestamp()
);
create index propuestas_ronda_idx on public.propuestas (ronda_id);

create table public.votos (
  ronda_id uuid not null references public.rondas (id) on delete cascade,
  usuario_id text not null,
  propuesta_id uuid not null references public.propuestas (id) on delete cascade,
  primary key (ronda_id, usuario_id)
);
create index votos_propuesta_idx on public.votos (propuesta_id);

-- Sin clave foránea al ejemplar: al borrar el libro y deshacer (mismo id), la lectura vuelve.
create table public.lecturas_grupo (
  ronda_id uuid not null references public.rondas (id) on delete cascade,
  usuario_id text not null,
  ejemplar_id uuid,
  puntaje int check (puntaje between 1 and 5),
  cierre text not null default '' check (char_length(cierre) <= 500),
  primary key (ronda_id, usuario_id)
);

-- de_paginas: las páginas de la edición de quien escribe, para comparar con otras ediciones.
create table public.aportes (
  id uuid primary key default gen_random_uuid(),
  ronda_id uuid not null references public.rondas (id) on delete cascade,
  usuario_id text not null,
  tipo text not null check (tipo in ('frase', 'opinion', 'idea', 'analisis')),
  texto text not null check (char_length(texto) between 1 and 5000),
  comentario text not null default '' check (char_length(comentario) <= 1000),
  pagina int check (pagina > 0),
  de_paginas int,
  creado timestamptz not null default clock_timestamp(),
  leido timestamptz not null default clock_timestamp()
);
create index aportes_ronda_idx on public.aportes (ronda_id, creado);
create index aportes_usuario_idx on public.aportes (usuario_id, creado);

create table public.respuestas_aporte (
  id uuid primary key default gen_random_uuid(),
  aporte_id uuid not null references public.aportes (id) on delete cascade,
  usuario_id text not null,
  texto text not null check (char_length(texto) between 1 and 1000),
  creada timestamptz not null default clock_timestamp()
);
create index respuestas_aporte_idx on public.respuestas_aporte (aporte_id, creada);
create index respuestas_aporte_usuario_idx on public.respuestas_aporte (usuario_id, creada);

alter table public.grupos enable row level security;
alter table public.integrantes enable row level security;
alter table public.rondas enable row level security;
alter table public.propuestas enable row level security;
alter table public.votos enable row level security;
alter table public.lecturas_grupo enable row level security;
alter table public.aportes enable row level security;
alter table public.respuestas_aporte enable row level security;
revoke all on public.grupos, public.integrantes, public.rondas, public.propuestas, public.votos, public.lecturas_grupo, public.aportes, public.respuestas_aporte
  from public, authenticated, anonymous;

-- Internas -----------------------------------------------------------------------

create function interno.suspendida(quien text) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.suspendidos s where s.usuario_id = quien) $$;

create function interno.en_grupo(grupo uuid, quien text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.integrantes i where i.grupo_id = grupo and i.usuario_id = quien and i.estado = 'activo')
    and not interno.suspendida(quien)
$$;

-- Para cambiar algo del grupo: una operación por vez y solo si soy parte (o si lo coordino).
create function interno.entrar_grupo(grupo uuid, coordinando boolean default false) returns public.grupos
language plpgsql volatile security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  g public.grupos;
begin
  select * into g from public.grupos x where x.id = grupo for update;
  if g.id is null or yo is null or not interno.en_grupo(g.id, yo) or (coordinando and g.coordinador <> yo) then
    raise exception 'no_disponible';
  end if;
  return g;
end
$$;

create function interno.recortado(t text, tope int) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  r text := btrim(coalesce(t, ''), E' \t\r\n');
begin
  if char_length(r) > tope then raise exception 'texto'; end if;
  return r;
end
$$;

create function interno.mismo_libro(titulo1 text, autor1 text, titulo2 text, autor2 text) returns boolean
language sql immutable set search_path = ''
as $$
  select interno.normalizar(btrim(titulo1)) = interno.normalizar(btrim(titulo2)) and interno.normalizar(btrim(autor1)) = interno.normalizar(btrim(autor2))
$$;

-- Saca a alguien del grupo. Lo que compartió queda. Si coordinaba, pasa a quien lleva más tiempo; si no queda nadie, el grupo se borra.
create function interno.sacar(grupo uuid, quien text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  sigue text;
begin
  delete from public.integrantes i where i.grupo_id = grupo and i.usuario_id = quien;
  delete from public.votos v using public.rondas r where r.id = v.ronda_id and r.grupo_id = grupo and r.estado = 'votacion' and v.usuario_id = quien;
  if exists (select 1 from public.grupos g where g.id = grupo and g.coordinador = quien) then
    select i.usuario_id into sigue from public.integrantes i where i.grupo_id = grupo and i.estado = 'activo'
      order by interno.suspendida(i.usuario_id), i.desde, i.usuario_id limit 1;
    if sigue is null then
      delete from public.grupos g where g.id = grupo;
    else
      update public.grupos g set coordinador = sigue where g.id = grupo;
    end if;
  end if;
end
$$;

-- Si suspenden a quien coordina, el grupo no queda trabado.
create function interno.suspendida_coordinaba() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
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
create trigger suspendidos_coordinaba after insert on public.suspendidos for each row execute function interno.suspendida_coordinaba();

-- El ejemplar con el que una persona lee el libro de la ronda, si lo sigue teniendo.
create function interno.ejemplar_de(ronda uuid, quien text) returns setof public.ejemplares
language sql stable security definer set search_path = ''
as $$
  select e.* from public.lecturas_grupo l join public.ejemplares e on e.id = l.ejemplar_id and e.usuario_id = l.usuario_id
  where l.ronda_id = ronda and l.usuario_id = quien
$$;

-- El mismo libro en mi biblioteca: ese mismo o, si no, uno con igual título y autor.
create function interno.mi_mismo_libro(r public.rondas, quien text) returns setof public.ejemplares
language sql stable security definer set search_path = ''
as $$
  select e.* from public.ejemplares e join public.libros l on l.id = e.libro_id
  where e.usuario_id = quien and (l.id = r.origen or interno.mismo_libro(l.titulo, l.autor, r.titulo, r.autor))
  order by (l.id = r.origen) desc, e.creado limit 1
$$;

create function interno.avance(e public.ejemplares) returns int
language sql immutable set search_path = ''
as $$
  select case when e.estado = 'leido' then 100 when e.paginas > 0 then least(100, floor(e.pagina_actual * 100.0 / e.paginas))::int else 0 end
$$;

-- ¿Este aporte habla de algo que todavía no leí? Se compara en proporción: las ediciones tienen distinta cantidad de páginas.
create function interno.adelanta(pagina int, de_paginas int, e public.ejemplares) returns boolean
language sql immutable set search_path = ''
as $$
  select case
    when pagina is null then false
    when e.id is null then true
    when e.estado = 'leido' then false
    when coalesce(de_paginas, 0) > 0 and e.paginas > 0 then pagina::bigint * e.paginas > e.pagina_actual::bigint * de_paginas
    else pagina > e.pagina_actual
  end
$$;

create function interno.libro_json(origen uuid, fuente text, titulo text, autor text, paginas int, tapa_url text, sinopsis text) returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('id', case when fuente <> 'manual' then origen end, 'fuente', fuente, 'titulo', titulo, 'autor', autor,
    'paginas', paginas, 'tapa_url', tapa_url, 'sinopsis', sinopsis)
$$;

-- Todo lo que se escribe comparte el tope por hora.
create or replace function interno.frenar(yo text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('escribe|' || yo, 0));
  if (select count(*) from public.comentarios c where c.usuario_id = yo and c.creado > now() - interval '1 hour')
   + (select count(*) from public.respuestas r where r.usuario_id = yo and r.creada > now() - interval '1 hour')
   + (select count(*) from public.aportes a where a.usuario_id = yo and a.creado > now() - interval '1 hour')
   + (select count(*) from public.respuestas_aporte t where t.usuario_id = yo and t.creada > now() - interval '1 hour') >= 60 then
    raise exception 'limite';
  end if;
end
$$;

-- El grupo y su gente -------------------------------------------------------------------

create function public.crear_grupo(nombre text, descripcion text) returns uuid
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
  if (select count(*) from public.grupos g where g.creado_por = yo) >= 10 then raise exception 'limite'; end if;
  insert into public.grupos (nombre, descripcion, coordinador, creado_por)
    values (llamado, interno.recortado(crear_grupo.descripcion, 500), yo, yo) returning id into nuevo;
  insert into public.rondas (grupo_id) values (nuevo);
  insert into public.integrantes (grupo_id, usuario_id, estado, invitado_por) values (nuevo, yo, 'activo', yo);
  return nuevo;
end
$$;

create function public.editar_grupo(grupo uuid, nombre text, descripcion text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  llamado text := interno.recortado(editar_grupo.nombre, 80);
begin
  if llamado = '' then raise exception 'texto'; end if;
  perform interno.entrar_grupo(editar_grupo.grupo, true);
  update public.grupos g set nombre = llamado, descripcion = interno.recortado(editar_grupo.descripcion, 500) where g.id = editar_grupo.grupo;
end
$$;

-- Todo o nada, solo amigos de quien coordina. Quien ya está o ya fue invitado se saltea.
create function public.invitar_a_grupo(grupo uuid, personas text[]) returns int
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  quienes text[];
  n int;
begin
  perform interno.entrar_grupo(invitar_a_grupo.grupo, true);
  select coalesce(array_agg(distinct p), '{}') into quienes from unnest(personas) p where p is not null;
  if cardinality(quienes) not between 1 and 50
     or exists (select 1 from unnest(quienes) p where interno.relacion(yo, p) <> 'amigo' or interno.hay_bloqueo(yo, p)) then
    raise exception 'no_disponible';
  end if;
  insert into public.integrantes (grupo_id, usuario_id, invitado_por)
    select invitar_a_grupo.grupo, p, yo from unnest(quienes) p on conflict do nothing;
  get diagnostics n = row_count;
  if (select count(*) from public.integrantes i where i.grupo_id = invitar_a_grupo.grupo) > 30 then raise exception 'lleno'; end if;
  return n;
end
$$;

create function public.responder_invitacion(grupo uuid, aceptar boolean) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  i public.integrantes;
begin
  perform 1 from public.grupos g where g.id = responder_invitacion.grupo for update;
  select * into i from public.integrantes x where x.grupo_id = responder_invitacion.grupo and x.usuario_id = yo;
  if i.estado = 'activo' and aceptar then return true; end if;
  if i.usuario_id is null or i.estado <> 'invitado' or interno.hay_bloqueo(yo, i.invitado_por) then raise exception 'no_disponible'; end if;
  if aceptar then
    update public.integrantes x set estado = 'activo', desde = clock_timestamp(), visto = clock_timestamp()
      where x.grupo_id = responder_invitacion.grupo and x.usuario_id = yo;
  else
    delete from public.integrantes x where x.grupo_id = responder_invitacion.grupo and x.usuario_id = yo;
  end if;
  return aceptar;
end
$$;

-- También sirve para cancelar una invitación.
create function public.quitar_integrante(grupo uuid, persona text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform interno.entrar_grupo(quitar_integrante.grupo, true);
  if persona = public.usuario_actual() then raise exception 'no_disponible'; end if;
  perform interno.sacar(quitar_integrante.grupo, persona);
end
$$;

create function public.salir_de_grupo(grupo uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform interno.entrar_grupo(salir_de_grupo.grupo);
  perform interno.sacar(salir_de_grupo.grupo, public.usuario_actual());
end
$$;

create function public.pasar_coordinacion(grupo uuid, persona text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform interno.entrar_grupo(pasar_coordinacion.grupo, true);
  if not interno.en_grupo(pasar_coordinacion.grupo, persona) then raise exception 'no_disponible'; end if;
  update public.grupos g set coordinador = persona where g.id = pasar_coordinacion.grupo;
end
$$;

create function public.borrar_grupo(grupo uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform interno.entrar_grupo(borrar_grupo.grupo, true);
  delete from public.grupos g where g.id = borrar_grupo.grupo;
end
$$;

-- Elegir el libro ------------------------------------------------------------------------

create function public.proponer_libro(grupo uuid, libro uuid, motivo text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  r public.rondas;
  l public.libros;
  mias int;
  nueva uuid;
begin
  perform interno.entrar_grupo(proponer_libro.grupo);
  select * into r from public.rondas x where x.grupo_id = proponer_libro.grupo and x.estado = 'votacion';
  select x.* into l from public.libros x join public.ejemplares e on e.libro_id = x.id and e.usuario_id = yo where x.id = proponer_libro.libro;
  if r.id is null or l.id is null then raise exception 'no_disponible'; end if;
  select e.paginas into mias from public.ejemplares e where e.libro_id = l.id and e.usuario_id = yo;
  if exists (select 1 from public.propuestas p where p.ronda_id = r.id and (p.origen = l.id or interno.mismo_libro(p.titulo, p.autor, l.titulo, l.autor))) then
    raise exception 'repetido';
  end if;
  if (select count(*) from public.propuestas p where p.ronda_id = r.id and p.usuario_id = yo) >= 3 then raise exception 'limite'; end if;
  insert into public.propuestas (ronda_id, usuario_id, motivo, origen, fuente, titulo, autor, paginas, tapa_url, sinopsis)
    values (r.id, yo, interno.recortado(proponer_libro.motivo, 500), l.id, l.fuente, l.titulo, l.autor, coalesce(nullif(mias, 0), l.paginas), l.tapa_url, l.sinopsis)
    returning id into nueva;
  return nueva;
end
$$;

create function public.borrar_propuesta(propuesta uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  g public.grupos;
begin
  g := interno.entrar_grupo((select r.grupo_id from public.propuestas p join public.rondas r on r.id = p.ronda_id where p.id = borrar_propuesta.propuesta));
  delete from public.propuestas p using public.rondas r
  where p.id = borrar_propuesta.propuesta and r.id = p.ronda_id and r.estado = 'votacion' and yo in (p.usuario_id, g.coordinador);
  return found;
end
$$;

create function public.votar(propuesta uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.rondas;
begin
  select x.* into r from public.propuestas p join public.rondas x on x.id = p.ronda_id where p.id = votar.propuesta;
  perform interno.entrar_grupo(r.grupo_id);
  -- Ya con el grupo trabado: la votación pudo cerrarse o la propuesta borrarse mientras tanto.
  if not exists (select 1 from public.propuestas p join public.rondas x on x.id = p.ronda_id where p.id = votar.propuesta and x.estado = 'votacion') then
    raise exception 'cambio';
  end if;
  insert into public.votos (ronda_id, usuario_id, propuesta_id) values (r.id, public.usuario_actual(), votar.propuesta)
    on conflict (ronda_id, usuario_id) do update set propuesta_id = excluded.propuesta_id;
end
$$;

-- Cierra la votación. Solo puede ganar una de las más votadas: si hay empate, decide quien coordina.
create function public.elegir_libro(propuesta uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r public.rondas;
  p public.propuestas;
  mejor int;
begin
  select x.* into r from public.propuestas q join public.rondas x on x.id = q.ronda_id where q.id = elegir_libro.propuesta;
  perform interno.entrar_grupo(r.grupo_id, true);
  select q.* into p from public.propuestas q join public.rondas x on x.id = q.ronda_id where q.id = elegir_libro.propuesta and x.estado = 'votacion';
  select max(n) into mejor from (select count(*)::int as n from public.votos v where v.ronda_id = r.id group by v.propuesta_id) t;
  if p.id is null or mejor is null or (select count(*) from public.votos v where v.propuesta_id = p.id) < mejor then raise exception 'cambio'; end if;
  update public.rondas x set estado = 'leyendo', elegida = clock_timestamp(), origen = p.origen, fuente = p.fuente, titulo = p.titulo, autor = p.autor,
    paginas = p.paginas, tapa_url = p.tapa_url, sinopsis = p.sinopsis
  where x.id = r.id;
end
$$;

-- Leer juntos ----------------------------------------------------------------------------

-- Usa el libro que ya tengo o suma una copia a mi biblioteca. Desde ahí, el avance es el de la biblioteca.
create function public.sumarme_a_lectura(ronda uuid, paginas int, dia date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  r public.rondas;
  e public.ejemplares;
  total int := greatest(coalesce(sumarme_a_lectura.paginas, 0), 0);
  lib uuid;
begin
  perform interno.entrar_grupo((select x.grupo_id from public.rondas x where x.id = sumarme_a_lectura.ronda));
  select * into r from public.rondas x where x.id = sumarme_a_lectura.ronda;
  if r.estado <> 'leyendo' then raise exception 'no_disponible'; end if;
  select * into e from interno.ejemplar_de(r.id, yo);
  if e.id is not null then return e.id; end if;
  select * into e from interno.mi_mismo_libro(r, yo);
  if e.id is null then
    if r.fuente = 'manual' then
      insert into public.libros (fuente, titulo, autor, paginas, tapa_url, creado_por)
        values ('manual', r.titulo, r.autor, nullif(total, 0), r.tapa_url, yo) returning id into lib;
    else
      lib := r.origen;
    end if;
    insert into public.ejemplares (usuario_id, libro_id, estado, paginas, inicio)
      values (yo, lib, 'leyendo', total, sumarme_a_lectura.dia) returning * into e;
  else
    update public.ejemplares x set
      paginas = case when x.paginas = 0 then total else x.paginas end,
      estado = case when x.estado in ('porleer', 'abandonado') then 'leyendo' else x.estado end,
      inicio = case when x.estado in ('porleer', 'abandonado') then coalesce(x.inicio, sumarme_a_lectura.dia) else x.inicio end
    where x.id = e.id;
  end if;
  insert into public.lecturas_grupo (ronda_id, usuario_id, ejemplar_id) values (r.id, yo, e.id)
    on conflict (ronda_id, usuario_id) do update set ejemplar_id = excluded.ejemplar_id;
  return e.id;
end
$$;

create function public.compartir_aporte(ronda uuid, tipo text, texto text, comentario text, pagina int) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  e public.ejemplares;
  t text := interno.recortado(compartir_aporte.texto, 5000);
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

-- El aporte, si soy parte del grupo y no hay bloqueo con su autor.
create function interno.aporte_visible(aporte uuid) returns setof public.aportes
language sql stable security definer set search_path = ''
as $$
  select a.* from public.aportes a join public.rondas r on r.id = a.ronda_id
  where a.id = aporte and interno.en_grupo(r.grupo_id, public.usuario_actual())
    and (a.usuario_id = public.usuario_actual() or not interno.hay_bloqueo(public.usuario_actual(), a.usuario_id))
$$;

create function public.responder_aporte(aporte uuid, texto text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  nueva uuid;
begin
  perform interno.entrar_grupo((select r.grupo_id from public.aportes a join public.rondas r on r.id = a.ronda_id where a.id = responder_aporte.aporte));
  if not exists (select 1 from interno.aporte_visible(responder_aporte.aporte)) then raise exception 'no_disponible'; end if;
  perform interno.frenar(yo);
  insert into public.respuestas_aporte (aporte_id, usuario_id, texto) values (responder_aporte.aporte, yo, interno.limpio(responder_aporte.texto))
    returning id into nueva;
  return nueva;
end
$$;

-- Lo propio se puede borrar aunque ya no esté en el grupo.
create function public.borrar_aporte(aporte uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  delete from public.aportes a using public.rondas r, public.grupos g
  where a.id = borrar_aporte.aporte and r.id = a.ronda_id and g.id = r.grupo_id
    and (a.usuario_id = yo or (g.coordinador = yo and interno.en_grupo(g.id, yo)));
  return found;
end
$$;

create function public.borrar_respuesta_aporte(respuesta uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  delete from public.respuestas_aporte t using public.aportes a, public.rondas r, public.grupos g
  where t.id = borrar_respuesta_aporte.respuesta and a.id = t.aporte_id and r.id = a.ronda_id and g.id = r.grupo_id
    and (t.usuario_id = yo or (g.coordinador = yo and interno.en_grupo(g.id, yo)));
  return found;
end
$$;

-- Terminar ---------------------------------------------------------------------------------

create function public.cerrar_lectura(ronda uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  g uuid := (select r.grupo_id from public.rondas r where r.id = cerrar_lectura.ronda);
begin
  perform interno.entrar_grupo(g, true);
  update public.rondas r set estado = 'terminado', terminada = clock_timestamp() where r.id = cerrar_lectura.ronda and r.estado = 'leyendo';
  if not found then raise exception 'cambio'; end if;
  insert into public.rondas (grupo_id) values (g);
end
$$;

create function public.dejar_cierre(ronda uuid, puntaje int, texto text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  perform interno.entrar_grupo((select r.grupo_id from public.rondas r where r.id = dejar_cierre.ronda));
  if not exists (select 1 from public.rondas r where r.id = dejar_cierre.ronda and r.estado = 'terminado') then raise exception 'no_disponible'; end if;
  insert into public.lecturas_grupo (ronda_id, usuario_id, puntaje, cierre)
    values (dejar_cierre.ronda, yo, nullif(dejar_cierre.puntaje, 0), interno.recortado(dejar_cierre.texto, 500))
    on conflict (ronda_id, usuario_id) do update set puntaje = excluded.puntaje, cierre = excluded.cierre;
end
$$;

-- Ver ---------------------------------------------------------------------------------------

-- Los integrantes que puedo ver. Quien coordina ve también a quien bloqueó o está suspendido, para poder sacarlo.
create function interno.gente(grupo uuid) returns setof public.integrantes
language sql stable security definer set search_path = ''
as $$
  select i.* from public.integrantes i join public.grupos g on g.id = i.grupo_id cross join (select public.usuario_actual() as id) yo
  where i.grupo_id = grupo and (
    i.usuario_id = yo.id or not interno.hay_bloqueo(yo.id, i.usuario_id)
    or (g.coordinador = yo.id and (interno.suspendida(i.usuario_id) or exists (select 1 from public.bloqueos b where b.quien = yo.id and b.a_quien = i.usuario_id)))
  )
$$;

-- novedad: lo más importante desde la última vez ('respuesta', 'libro' o 'votacion'); ronda: dónde pasó.
create function public.mis_grupos() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with yo as (select public.usuario_actual() as id),
  mios as (
    select i.*, g.nombre, r.id as ronda, r.estado as etapa, r.titulo, r.abierta, r.elegida,
      (select a.ronda_id from public.aportes a join public.rondas x on x.id = a.ronda_id join public.respuestas_aporte t on t.aporte_id = a.id
        where x.grupo_id = g.id and a.usuario_id = yo.id and t.usuario_id <> yo.id and t.creada > a.leido and not interno.hay_bloqueo(yo.id, t.usuario_id)
        order by t.creada desc limit 1) as respondida
    from yo join public.integrantes i on i.usuario_id = yo.id join public.grupos g on g.id = i.grupo_id
    join public.rondas r on r.grupo_id = g.id and r.estado <> 'terminado'
    where not interno.suspendida(yo.id)
  )
  select jsonb_build_object(
    'invitaciones', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.grupo_id, 'nombre', m.nombre, 'de', interno.persona(m.invitado_por),
        'integrantes', (select coalesce(jsonb_agg(interno.persona(x.usuario_id) order by x.desde), '[]') from interno.gente(m.grupo_id) x where x.estado = 'activo'))
        order by m.desde desc), '[]')
      from mios m where m.estado = 'invitado' and not interno.hay_bloqueo(m.usuario_id, m.invitado_por)
    ),
    'grupos', (
      select coalesce(jsonb_agg(jsonb_build_object('id', m.grupo_id, 'nombre', m.nombre, 'etapa', m.etapa, 'titulo', m.titulo,
        'integrantes', (select count(*) from interno.gente(m.grupo_id) x where x.estado = 'activo'),
        'novedad', case when m.respondida is not null then 'respuesta' when m.elegida > m.visto then 'libro' when m.etapa = 'votacion' and m.abierta > m.visto then 'votacion' end,
        'ronda', coalesce(m.respondida, m.ronda)) order by interno.normalizar(m.nombre), m.grupo_id), '[]')
      from mios m where m.estado = 'activo'
    ))
$$;

-- Con ronda null, la actual. null: no existe o no soy parte. Verlo marca las novedades como leídas.
create function public.ver_grupo(grupo uuid, ronda uuid) returns jsonb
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
        'estado', i.estado, 'avance', (select interno.avance(e) from interno.ejemplar_de(r.id, i.usuario_id) e)) order by i.estado, i.desde, i.usuario_id), '[]')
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
      'mi_lectura', case when mio.id is not null then jsonb_build_object('ejemplar_id', mio.id, 'pagina_actual', mio.pagina_actual, 'paginas', mio.paginas, 'estado', mio.estado) end,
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

-- Moderación ---------------------------------------------------------------------------------

alter table public.reportes drop constraint reportes_tipo_check;
alter table public.reportes add constraint reportes_tipo_check check (tipo in ('persona', 'comentario', 'recomendacion', 'respuesta', 'aporte', 'respuesta_grupo'));

create or replace function public.reportar_contenido(tipo text, ref uuid, motivo text, texto text) returns void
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
  elsif reportar_contenido.tipo = 'aporte' then
    select a.usuario_id, concat_ws(E'\n\n', a.texto, nullif(a.comentario, '')) into autor, copia from interno.aporte_visible(reportar_contenido.ref) a;
  elsif reportar_contenido.tipo = 'respuesta_grupo' then
    select t.usuario_id, t.texto into autor, copia
    from public.respuestas_aporte t cross join lateral interno.aporte_visible(t.aporte_id) a
    where t.id = reportar_contenido.ref and not interno.hay_bloqueo(yo, t.usuario_id);
  else
    raise exception 'no_disponible';
  end if;
  if autor is null or autor = yo then return; end if;
  insert into public.reportes (de, sobre, motivo, texto, tipo, ref, contenido)
  values (yo, autor, reportar_contenido.motivo, btrim(coalesce(reportar_contenido.texto, '')), reportar_contenido.tipo, reportar_contenido.ref, copia);
end
$$;

create or replace function public.mis_reportes_admin()
returns table (id uuid, creado timestamptz, motivo text, texto text, de_nombre text, sobre_id text, sobre_nombre text,
  tipo text, contenido text, sigue boolean, suspendida boolean)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.creado, r.motivo, r.texto, coalesce(d.nombre, ''), r.sobre, coalesce(s.nombre, ''), r.tipo, r.contenido,
    case r.tipo
      when 'comentario' then exists (select 1 from public.comentarios c where c.id = r.ref)
      when 'recomendacion' then exists (select 1 from public.recomendaciones c where c.id = r.ref)
      when 'respuesta' then exists (select 1 from public.respuestas c where c.id = r.ref)
      when 'aporte' then exists (select 1 from public.aportes c where c.id = r.ref)
      when 'respuesta_grupo' then exists (select 1 from public.respuestas_aporte c where c.id = r.ref)
      else false
    end,
    exists (select 1 from public.suspendidos x where x.usuario_id = r.sobre)
  from public.reportes r
  left join public.perfiles d on d.id = r.de
  left join public.perfiles s on s.id = r.sobre
  where interno.es_admin() and (not r.archivado or exists (select 1 from public.suspendidos x where x.usuario_id = r.sobre))
  order by r.creado desc
  limit 200
$$;

create or replace function public.moderar(reporte uuid, accion text) returns void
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
    delete from public.aportes c where r.tipo = 'aporte' and c.id = r.ref;
    delete from public.respuestas_aporte c where r.tipo = 'respuesta_grupo' and c.id = r.ref;
  elsif accion = 'suspender' then
    insert into public.suspendidos (usuario_id) values (r.sobre) on conflict do nothing;
  elsif accion = 'levantar' then
    delete from public.suspendidos s where s.usuario_id = r.sobre;
  else
    update public.reportes x set archivado = true where x.id = r.id;
  end if;
end
$$;

-- Permisos --------------------------------------------------------------------------------------

revoke all on all functions in schema interno from public, anonymous;
do $$
declare
  f text;
begin
  foreach f in array array[
    'crear_grupo(text, text)', 'editar_grupo(uuid, text, text)', 'invitar_a_grupo(uuid, text[])', 'responder_invitacion(uuid, boolean)', 'quitar_integrante(uuid, text)',
    'salir_de_grupo(uuid)', 'pasar_coordinacion(uuid, text)', 'borrar_grupo(uuid)', 'proponer_libro(uuid, uuid, text)', 'borrar_propuesta(uuid)', 'votar(uuid)', 'elegir_libro(uuid)',
    'sumarme_a_lectura(uuid, int, date)', 'compartir_aporte(uuid, text, text, text, int)', 'responder_aporte(uuid, text)', 'borrar_aporte(uuid)', 'borrar_respuesta_aporte(uuid)',
    'cerrar_lectura(uuid)', 'dejar_cierre(uuid, int, text)', 'mis_grupos()', 'ver_grupo(uuid, uuid)'
  ] loop
    execute 'revoke all on function public.' || f || ' from public, anonymous';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end
$$;
