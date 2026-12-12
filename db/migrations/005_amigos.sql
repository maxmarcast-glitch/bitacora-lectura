-- Etapa 2, entrega 1: amistades (pedir y aceptar), bloqueos y reportes.
-- Las tablas nuevas no tienen permisos para nadie: la app las usa solo por las
-- funciones security definer de public. El esquema interno no lo publica la Data API.

-- Tablas -----------------------------------------------------------------------

-- Un par de personas tiene a lo sumo una fila, siempre con a < b.
create table public.amistades (
  a text not null,
  b text not null,
  pedida_por text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'rechazada')),
  -- En una rechazada: si quien pidió sigue viendo "Pedido enviado" (false = lo canceló).
  visible boolean not null default true,
  creada timestamptz not null default now(),
  respondida timestamptz,
  primary key (a, b),
  check (a < b),
  check (pedida_por in (a, b))
);
create index amistades_b_idx on public.amistades (b);

create table public.bloqueos (
  quien text not null,
  a_quien text not null,
  creado timestamptz not null default now(),
  primary key (quien, a_quien),
  check (quien <> a_quien)
);
create index bloqueos_a_quien_idx on public.bloqueos (a_quien);

create table public.reportes (
  id uuid primary key default gen_random_uuid(),
  de text not null,
  sobre text not null,
  motivo text not null check (motivo in ('spam', 'ofensivo', 'suplantacion', 'otro')),
  texto text not null default '' check (char_length(texto) <= 1000),
  creado timestamptz not null default now()
);
create index reportes_de_idx on public.reportes (de, creado);

create table public.administradores (usuario_id text primary key);

alter table public.amistades enable row level security;
alter table public.bloqueos enable row level security;
alter table public.reportes enable row level security;
alter table public.administradores enable row level security;
revoke all on public.amistades, public.bloqueos, public.reportes, public.administradores from public, authenticated, anonymous;

-- Esquema interno ----------------------------------------------------------------

create schema interno;
revoke all on schema interno from public;
grant usage on schema interno to authenticated;

create function interno.hay_bloqueo(x text, y text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.bloqueos k
    where (k.quien = x and k.a_quien = y) or (k.quien = y and k.a_quien = x)
  )
$$;

-- Cómo ve `yo` su relación con `otro`. Un rechazo no se delata: quien pidió sigue
-- viendo 'enviada' durante 30 días, salvo que cancele.
create function interno.relacion(yo text, otro text) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case
      when m.estado = 'aceptada' then 'amigo'
      when m.estado = 'pendiente' and m.pedida_por = yo then 'enviada'
      when m.estado = 'pendiente' then 'recibida'
      when m.pedida_por = yo and m.visible and m.respondida > now() - interval '30 days' then 'enviada'
      else 'ninguna'
    end
    from public.amistades m
    where m.a = least(yo, otro) and m.b = greatest(yo, otro)
  ), 'ninguna')
$$;

-- ¿Puede el usuario actual ver algo de `dueno` que tiene visibilidad `vis`?
create function interno.puede_ver(dueno text, vis text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when vis = 'privado' or public.usuario_actual() is null then false
    when interno.hay_bloqueo(public.usuario_actual(), dueno) then false
    when vis = 'todos' then true
    else interno.relacion(public.usuario_actual(), dueno) = 'amigo'
  end
$$;

-- Un libro cargado a mano se ve si lo tengo yo o si alguien que lo tiene me deja ver su ejemplar.
create function interno.libro_compartido(libro uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ejemplares e
    where e.libro_id = libro
      and (e.usuario_id = public.usuario_actual() or interno.puede_ver(e.usuario_id, e.vis))
  )
$$;

-- Minúsculas y sin tildes, para buscar.
create function interno.normalizar(t text) returns text
language sql immutable set search_path = ''
as $$
  select translate(lower(normalize(t, NFC)), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc')
$$;

-- Los libros que `dueno` está leyendo y el usuario actual puede ver.
create function interno.leyendo(dueno text) returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(t.titulo order by t.actualizado desc), '{}')
  from (
    select l.titulo, e.actualizado
    from public.ejemplares e join public.libros l on l.id = e.libro_id
    where e.usuario_id = dueno and e.estado = 'leyendo' and interno.puede_ver(e.usuario_id, e.vis)
    order by e.actualizado desc limit 5
  ) t
$$;

-- Una operación por vez sobre cada par de personas.
create function interno.trabar_par(x text, y text) returns void
language sql volatile set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended(least(x, y) || '|' || greatest(x, y), 0))
$$;

-- Funciones que llama la app --------------------------------------------------------

create function public.ver_lector(otro text)
returns table (id text, nombre text, foto_url text, bio text, relacion text, leyendo text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nombre, p.foto_url, p.bio, interno.relacion(public.usuario_actual(), p.id), interno.leyendo(p.id)
  from public.perfiles p
  where p.id = otro and p.id <> public.usuario_actual()
    and not interno.hay_bloqueo(public.usuario_actual(), p.id)
$$;

create function public.buscar_lectores(texto text)
returns table (id text, nombre text, foto_url text, bio text, relacion text, leyendo text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nombre, p.foto_url, p.bio, interno.relacion(public.usuario_actual(), p.id), interno.leyendo(p.id)
  from (
    select q.*, strpos(interno.normalizar(q.nombre), interno.normalizar(btrim(texto))) as pos
    from public.perfiles q
  ) p
  where char_length(btrim(texto)) between 2 and 100
    and p.pos > 0
    and p.id <> public.usuario_actual()
    and not interno.hay_bloqueo(public.usuario_actual(), p.id)
  order by (p.pos = 1) desc, interno.normalizar(p.nombre), p.id
  limit 20
$$;

create function public.mis_lectores()
returns table (id text, nombre text, foto_url text, bio text, relacion text, leyendo text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nombre, p.foto_url, p.bio, r.relacion, interno.leyendo(p.id)
  from public.amistades m
  join public.perfiles p on p.id = case when m.a = public.usuario_actual() then m.b else m.a end
  cross join lateral (select interno.relacion(public.usuario_actual(), p.id) as relacion) r
  where public.usuario_actual() in (m.a, m.b)
    and r.relacion <> 'ninguna'
    and not interno.hay_bloqueo(public.usuario_actual(), p.id)
  order by interno.normalizar(p.nombre), p.id
$$;

create function public.pedir_amistad(otro text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
  fila public.amistades;
begin
  if yo is null or otro is null or otro = yo then
    raise exception 'no_disponible';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pide|' || yo, 0));
  perform interno.trabar_par(yo, otro);
  -- Mismo error para todo: no se puede saber si alguien te bloqueó o no existe.
  if (select count(*) from public.perfiles p where p.id in (yo, otro)) < 2 or interno.hay_bloqueo(yo, otro) then
    raise exception 'no_disponible';
  end if;

  select * into fila from public.amistades m where m.a = least(yo, otro) and m.b = greatest(yo, otro);
  if interno.relacion(yo, otro) in ('amigo', 'enviada') then
    return interno.relacion(yo, otro);
  end if;
  -- Ya me lo había pedido (aunque yo lo haya rechazado y su pedido siga en pie): amigos.
  if fila.pedida_por = otro and (
    fila.estado = 'pendiente'
    or (fila.estado = 'rechazada' and fila.visible and fila.respondida > now() - interval '30 days')
  ) then
    update public.amistades m set estado = 'aceptada', visible = true, respondida = now()
    where m.a = fila.a and m.b = fila.b;
    return 'amigo';
  end if;

  if (
    select count(*) from public.amistades m
    where m.pedida_por = yo and (
      m.estado = 'pendiente'
      or (m.estado = 'rechazada' and m.visible and m.respondida > now() - interval '30 days')
    )
  ) >= 50 then
    raise exception 'limite';
  end if;

  if fila.pedida_por = yo and fila.estado = 'rechazada' and fila.respondida > now() - interval '30 days' then
    -- Rechazado hace poco: para mí queda enviado; a la otra persona no le vuelve a llegar.
    update public.amistades m set visible = true where m.a = fila.a and m.b = fila.b;
  else
    insert into public.amistades (a, b, pedida_por) values (least(yo, otro), greatest(yo, otro), yo)
    on conflict (a, b) do update
      set pedida_por = excluded.pedida_por, estado = 'pendiente', visible = true, creada = now(), respondida = null;
  end if;
  return 'enviada';
end
$$;

create function public.responder_amistad(otro text, aceptar boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  perform interno.trabar_par(yo, otro);
  update public.amistades m
  set estado = case when aceptar then 'aceptada' else 'rechazada' end, visible = true, respondida = now()
  where m.a = least(yo, otro) and m.b = greatest(yo, otro) and m.estado = 'pendiente' and m.pedida_por = otro;
  return interno.relacion(yo, otro);
end
$$;

-- Cancela un pedido propio o termina una amistad. Un pedido recibido no se toca: eso es rechazar.
create function public.quitar_amistad(otro text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  perform interno.trabar_par(yo, otro);
  delete from public.amistades m
  where m.a = least(yo, otro) and m.b = greatest(yo, otro)
    and (m.estado = 'aceptada' or (m.estado = 'pendiente' and m.pedida_por = yo));
  update public.amistades m set visible = false
  where m.a = least(yo, otro) and m.b = greatest(yo, otro) and m.estado = 'rechazada' and m.pedida_por = yo;
  return interno.relacion(yo, otro);
end
$$;

create function public.bloquear(otro text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  perform interno.trabar_par(yo, otro);
  insert into public.bloqueos (quien, a_quien)
  select yo, p.id from public.perfiles p where p.id = otro and p.id <> yo
  on conflict do nothing;
  if found then
    delete from public.amistades m where m.a = least(yo, otro) and m.b = greatest(yo, otro) and m.estado <> 'rechazada';
    -- El rechazo se conserva oculto: bloquear y desbloquear no saltea los 30 días.
    update public.amistades m set visible = false where m.a = least(yo, otro) and m.b = greatest(yo, otro);
  end if;
end
$$;

create function public.desbloquear(otro text) returns void
language sql security definer set search_path = ''
as $$
  delete from public.bloqueos k where k.quien = public.usuario_actual() and k.a_quien = otro
$$;

create function public.mis_bloqueados() returns table (id text, nombre text, foto_url text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nombre, p.foto_url
  from public.bloqueos k join public.perfiles p on p.id = k.a_quien
  where k.quien = public.usuario_actual()
  order by interno.normalizar(p.nombre), p.id
$$;

-- Reportar a alguien que no existe no da error: si lo diera, delataría un bloqueo.
create function public.reportar(otro text, motivo text, texto text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  if (select count(*) from public.reportes r where r.de = yo and r.creado > now() - interval '1 day') >= 20 then
    raise exception 'limite';
  end if;
  insert into public.reportes (de, sobre, motivo, texto)
  select yo, p.id, reportar.motivo, btrim(coalesce(reportar.texto, ''))
  from public.perfiles p where p.id = otro and p.id <> yo;
end
$$;

create function public.mis_reportes_admin()
returns table (id uuid, creado timestamptz, motivo text, texto text, de_nombre text, sobre_id text, sobre_nombre text)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.creado, r.motivo, r.texto, coalesce(d.nombre, ''), r.sobre, coalesce(s.nombre, '')
  from public.reportes r
  left join public.perfiles d on d.id = r.de
  left join public.perfiles s on s.id = r.sobre
  where exists (select 1 from public.administradores x where x.usuario_id = public.usuario_actual())
  order by r.creado desc
  limit 200
$$;

-- Permisos de las funciones -----------------------------------------------------------

revoke all on all functions in schema public from public, anonymous;
revoke all on all functions in schema interno from public, anonymous;
-- Las políticas corren con los permisos de quien consulta: solo necesitan estas dos.
grant execute on function interno.puede_ver(text, text), interno.libro_compartido(uuid) to authenticated;
grant execute on function
  public.ver_lector(text), public.buscar_lectores(text), public.mis_lectores(),
  public.pedir_amistad(text), public.responder_amistad(text, boolean), public.quitar_amistad(text),
  public.bloquear(text), public.desbloquear(text), public.mis_bloqueados(),
  public.reportar(text, text, text), public.mis_reportes_admin()
to authenticated;

-- Políticas ----------------------------------------------------------------------------

-- Lo público de un perfil ajeno (nombre, foto, bio) sale solo por las funciones de arriba:
-- la fila completa tiene la meta anual y los ajustes de privacidad.
drop policy perfiles_select on public.perfiles;
create policy perfiles_select on public.perfiles for select to authenticated
  using (id = (select auth.user_id()));

drop policy libros_select on public.libros;
create policy libros_select on public.libros for select to authenticated
  using (fuente <> 'manual' or creado_por = (select auth.user_id()) or interno.libro_compartido(id));

drop policy ejemplares_select on public.ejemplares;
create policy ejemplares_select on public.ejemplares for select to authenticated
  using (usuario_id = (select auth.user_id()) or interno.puede_ver(usuario_id, vis));

-- Frases y notas: además hay que poder ver su ejemplar (la subconsulta pasa por la RLS de ejemplares).
drop policy frases_select on public.frases;
create policy frases_select on public.frases for select to authenticated
  using (
    usuario_id = (select auth.user_id())
    or (interno.puede_ver(usuario_id, vis) and exists (select 1 from public.ejemplares e where e.id = frases.ejemplar_id))
  );

drop policy notas_select on public.notas;
create policy notas_select on public.notas for select to authenticated
  using (
    usuario_id = (select auth.user_id())
    or (interno.puede_ver(usuario_id, vis) and exists (select 1 from public.ejemplares e where e.id = notas.ejemplar_id))
  );

notify pgrst, 'reload schema';
