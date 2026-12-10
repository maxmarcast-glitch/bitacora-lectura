-- Etapa 1: perfiles, libros, ejemplares y frases, con RLS.
-- Visibilidad: 'privado' | 'amigos' | 'todos'. "todos" = usuarios registrados;
-- el rol anonymous no recibe ningún permiso.

-- Perfiles -------------------------------------------------------------------

create table public.perfiles (
  id text primary key default auth.user_id(),
  nombre text not null,
  foto_url text,
  bio text not null default '',
  meta_anual int not null default 0 check (meta_anual >= 0),
  vis_defaults jsonb not null default
    '{"porleer":"privado","leyendo":"amigos","leido":"amigos","abandonado":"privado","frases":"privado","notas":"privado"}'
);

-- Visibilidad por defecto para un estado ('porleer', 'leyendo', 'leido',
-- 'abandonado') o para 'frases' / 'notas', según el perfil del usuario actual.
-- Si no hay perfil o falta la clave, usa el default global.
-- Cuerpo SQL estándar (begin atomic): se resuelve al crearla, así el rol
-- authenticated no necesita USAGE sobre el schema auth (no lo tiene).
create function public.vis_por_defecto(estado text) returns text
language sql stable
set search_path = ''
begin atomic
  select coalesce(
    (select p.vis_defaults ->> estado from public.perfiles p where p.id = auth.user_id()),
    case estado when 'leyendo' then 'amigos' when 'leido' then 'amigos' else 'privado' end
  );
end;

-- Libros (compartidos entre usuarios) ----------------------------------------

create table public.libros (
  id uuid primary key default gen_random_uuid(),
  fuente text not null check (fuente in ('google', 'openlibrary', 'manual')),
  fuente_id text,
  isbn text,
  titulo text not null,
  autor text not null default '',
  paginas int check (paginas >= 0),
  tapa_url text,
  sinopsis text,
  creado_por text not null default auth.user_id(),
  check (fuente = 'manual' or fuente_id is not null)
);

create unique index libros_fuente_uq on public.libros (fuente, fuente_id) where fuente <> 'manual';
create index libros_creado_por_idx on public.libros (creado_por);

-- Ejemplares (un libro en la biblioteca de un usuario) ------------------------

create table public.ejemplares (
  id uuid primary key default gen_random_uuid(),
  usuario_id text not null default auth.user_id(),
  libro_id uuid not null references public.libros (id),
  estado text not null default 'porleer' check (estado in ('porleer', 'leyendo', 'leido', 'abandonado')),
  formato text not null default '',
  genero text not null default '',
  paginas int not null default 0 check (paginas >= 0),
  pagina_actual int not null default 0 check (pagina_actual >= 0),
  inicio date,
  fin date,
  motivo text not null default '',
  puntaje int not null default 0 check (puntaje between 0 and 5),
  notas text not null default '',
  notas_vis text not null default public.vis_por_defecto('notas') check (notas_vis in ('privado', 'amigos', 'todos')),
  vis text not null default 'privado' check (vis in ('privado', 'amigos', 'todos')),
  vis_manual boolean not null default false,
  enlaces jsonb not null default '[]',
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  unique (usuario_id, libro_id)
);

create index ejemplares_libro_idx on public.ejemplares (libro_id);

-- Mientras vis_manual = false, la visibilidad sigue al estado.
create function public.ejemplares_vis_auto() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.vis_manual then
    new.vis := public.vis_por_defecto(new.estado);
  end if;
  return new;
end
$$;

create trigger ejemplares_vis_auto
  before insert or update of estado on public.ejemplares
  for each row execute function public.ejemplares_vis_auto();

create function public.tocar_actualizado() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado := now();
  return new;
end
$$;

create trigger ejemplares_actualizado
  before update on public.ejemplares
  for each row execute function public.tocar_actualizado();

-- Frases ---------------------------------------------------------------------

create table public.frases (
  id uuid primary key default gen_random_uuid(),
  usuario_id text not null default auth.user_id(),
  ejemplar_id uuid not null references public.ejemplares (id) on delete cascade,
  texto text not null,
  pagina int check (pagina >= 0),
  nota text not null default '',
  enlace jsonb,
  vis text not null default public.vis_por_defecto('frases') check (vis in ('privado', 'amigos', 'todos')),
  creada timestamptz not null default now()
);

create index frases_ejemplar_idx on public.frases (ejemplar_id);

-- Permisos -------------------------------------------------------------------

revoke all on function public.vis_por_defecto(text) from public;
revoke all on function public.ejemplares_vis_auto() from public;
revoke all on function public.tocar_actualizado() from public;
grant execute on function public.vis_por_defecto(text) to authenticated;

grant select, insert, update, delete on public.perfiles, public.libros, public.ejemplares, public.frases to authenticated;

alter table public.perfiles enable row level security;
alter table public.libros enable row level security;
alter table public.ejemplares enable row level security;
alter table public.frases enable row level security;

-- Políticas: perfiles --------------------------------------------------------

create policy perfiles_select on public.perfiles for select to authenticated
  using (true);
create policy perfiles_insert on public.perfiles for insert to authenticated
  with check (id = (select auth.user_id()));
create policy perfiles_update on public.perfiles for update to authenticated
  using (id = (select auth.user_id()))
  with check (id = (select auth.user_id()));

-- Políticas: libros ----------------------------------------------------------

create policy libros_select on public.libros for select to authenticated
  using (fuente <> 'manual' or creado_por = (select auth.user_id()));
create policy libros_insert on public.libros for insert to authenticated
  with check (creado_por = (select auth.user_id()));
create policy libros_update on public.libros for update to authenticated
  using (fuente = 'manual' and creado_por = (select auth.user_id()))
  with check (fuente = 'manual' and creado_por = (select auth.user_id()));
create policy libros_delete on public.libros for delete to authenticated
  using (fuente = 'manual' and creado_por = (select auth.user_id()));

-- Políticas: ejemplares ------------------------------------------------------
-- El libro tiene que ser visible para el usuario (la subconsulta pasa por la RLS de libros).

create policy ejemplares_select on public.ejemplares for select to authenticated
  using (usuario_id = (select auth.user_id()) or vis = 'todos');
create policy ejemplares_insert on public.ejemplares for insert to authenticated
  with check (
    usuario_id = (select auth.user_id())
    and exists (select 1 from public.libros l where l.id = ejemplares.libro_id)
  );
create policy ejemplares_update on public.ejemplares for update to authenticated
  using (usuario_id = (select auth.user_id()))
  with check (
    usuario_id = (select auth.user_id())
    and exists (select 1 from public.libros l where l.id = ejemplares.libro_id)
  );
create policy ejemplares_delete on public.ejemplares for delete to authenticated
  using (usuario_id = (select auth.user_id()));

-- Políticas: frases ----------------------------------------------------------
-- Otro usuario ve una frase 'todos' solo si también ve su ejemplar
-- (la subconsulta pasa por la RLS de ejemplares).

create policy frases_select on public.frases for select to authenticated
  using (
    usuario_id = (select auth.user_id())
    or (vis = 'todos' and exists (select 1 from public.ejemplares e where e.id = frases.ejemplar_id))
  );
create policy frases_insert on public.frases for insert to authenticated
  with check (
    usuario_id = (select auth.user_id())
    and exists (select 1 from public.ejemplares e where e.id = frases.ejemplar_id and e.usuario_id = (select auth.user_id()))
  );
create policy frases_update on public.frases for update to authenticated
  using (usuario_id = (select auth.user_id()))
  with check (
    usuario_id = (select auth.user_id())
    and exists (select 1 from public.ejemplares e where e.id = frases.ejemplar_id and e.usuario_id = (select auth.user_id()))
  );
create policy frases_delete on public.frases for delete to authenticated
  using (usuario_id = (select auth.user_id()));
