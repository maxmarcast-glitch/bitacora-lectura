-- Endurecimiento antes de abrir la app (revisión final de la etapa 1).
-- Se puede correr sobre una base con datos: todo es idempotente y los CHECK se
-- agregan NOT VALID y se validan después de normalizar lo existente.
--
-- 1) libros.creado_por deja de delatar quién agregó cada libro del catálogo
--    compartido (Google / Open Library): en esas filas queda siempre null.
-- 2) Las tapas de catálogo solo pueden venir de Google Books u Open Library.
-- 3) Topes de largo en texto y jsonb (la Data API acepta cualquier tamaño).
-- 4) anonymous no tiene ningún permiso, explícitamente.

-- 1) creado_por ---------------------------------------------------------------

-- Igual que vis_por_defecto: cuerpo SQL estándar, resuelto al crearla, así el
-- trigger (que corre como authenticated, sin USAGE sobre el schema auth) lo puede usar.
create or replace function public.usuario_actual() returns text
language sql stable
set search_path = ''
begin atomic
  select auth.user_id();
end;

alter table public.libros alter column creado_por drop not null;
alter table public.libros alter column creado_por drop default;

-- Catálogo (fuente <> 'manual'): creado_por siempre null.
-- Manual: al crearlo, el usuario actual; después no cambia nunca.
create or replace function public.libros_creado_por() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.fuente <> 'manual' then
    new.creado_por := null;
  elsif tg_op = 'UPDATE' and old.fuente = 'manual' then
    new.creado_por := old.creado_por;
  else
    new.creado_por := coalesce(public.usuario_actual(), new.creado_por);
  end if;
  return new;
end
$$;

drop trigger if exists libros_creado_por on public.libros;
create trigger libros_creado_por
  before insert or update on public.libros
  for each row execute function public.libros_creado_por();

update public.libros set creado_por = null where fuente <> 'manual' and creado_por is not null;

drop policy if exists libros_insert on public.libros;
create policy libros_insert on public.libros for insert to authenticated
  with check (
    (fuente = 'manual' and creado_por = (select auth.user_id()))
    or (fuente <> 'manual' and creado_por is null)
  );
-- Sin cambios de fondo: solo el dueño edita sus libros manuales; los de catálogo no se editan.
drop policy if exists libros_update on public.libros;
create policy libros_update on public.libros for update to authenticated
  using (fuente = 'manual' and creado_por = (select auth.user_id()))
  with check (fuente = 'manual' and creado_por = (select auth.user_id()));

-- Helper: agrega un CHECK NOT VALID si no existe y lo valida (falla si algún dato viejo no cumple).
create or replace function pg_temp.chequeo(tabla regclass, nombre text, expr text) returns void
language plpgsql as $$
begin
  if not exists (select 1 from pg_constraint where conrelid = tabla and conname = nombre) then
    execute format('alter table %s add constraint %I check (%s) not valid', tabla, nombre, expr);
  end if;
  execute format('alter table %s validate constraint %I', tabla, nombre);
end
$$;

select pg_temp.chequeo('public.libros', 'libros_creado_por_ck',
  $c$(fuente = 'manual') = (creado_por is not null)$c$);

-- 2) Tapas ----------------------------------------------------------------------
-- Catálogo: null o https en los hosts que arma src/lib/busqueda.ts.
-- Manual: null o https (la URL pública del storage de Neon; el endpoint depende de la rama).
select pg_temp.chequeo('public.libros', 'libros_tapa_url_ck', $c$
  tapa_url is null or (
    char_length(tapa_url) <= 2000 and case
      when fuente = 'manual' then tapa_url like 'https://%'
      else tapa_url ~ '^https://(books\.google\.com|books\.googleusercontent\.com|covers\.openlibrary\.org)/'
    end
  )$c$);

-- 3) Largos ---------------------------------------------------------------------

select pg_temp.chequeo('public.libros', 'libros_largos_ck', $c$
  char_length(titulo) <= 500 and char_length(autor) <= 500
  and (sinopsis is null or char_length(sinopsis) <= 10000)
  and (isbn is null or char_length(isbn) <= 20)
  and (fuente_id is null or char_length(fuente_id) <= 200)$c$);

select pg_temp.chequeo('public.ejemplares', 'ejemplares_largos_ck', $c$
  char_length(motivo) <= 200 and char_length(genero) <= 200 and char_length(formato) <= 200$c$);

select pg_temp.chequeo('public.ejemplares', 'ejemplares_enlaces_ck', $c$
  case when jsonb_typeof(enlaces) = 'array'
    then jsonb_array_length(enlaces) <= 20 and octet_length(enlaces::text) <= 20000
    else false
  end$c$);

select pg_temp.chequeo('public.frases', 'frases_largos_ck', $c$
  char_length(texto) <= 5000 and char_length(nota) <= 5000
  and (enlace is null or octet_length(enlace::text) <= 4000)$c$);

select pg_temp.chequeo('public.notas', 'notas_largos_ck', $c$char_length(texto) <= 20000$c$);

select pg_temp.chequeo('public.perfiles', 'perfiles_largos_ck', $c$
  char_length(nombre) <= 100 and char_length(bio) <= 160
  and (foto_url is null or (char_length(foto_url) <= 2000 and foto_url like 'https://%'))$c$);

-- 4) Permisos -------------------------------------------------------------------

revoke all on all tables in schema public from anonymous;
revoke all on all sequences in schema public from anonymous;
revoke all on all functions in schema public from public, anonymous;
grant execute on function public.vis_por_defecto(text) to authenticated;
grant execute on function public.usuario_actual() to authenticated;
-- Las funciones que se creen después tampoco quedan abiertas a PUBLIC por defecto.
alter default privileges in schema public revoke execute on functions from public;
