-- 1) Cambiar la visibilidad a mano la deja fija; volver vis_manual a false la
--    recalcula según el estado.
-- 2) Las notas pasan a su propia tabla: la RLS es por fila, así que con las
--    notas dentro de ejemplares cualquiera que viera el ejemplar las leía.

create or replace function public.ejemplares_vis_auto() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.vis is distinct from old.vis
     and not (old.vis_manual and not new.vis_manual) then
    new.vis_manual := true;
  end if;
  if not new.vis_manual then
    new.vis := public.vis_por_defecto(new.estado);
  end if;
  return new;
end
$$;

drop trigger ejemplares_vis_auto on public.ejemplares;
create trigger ejemplares_vis_auto
  before insert or update of estado, vis, vis_manual on public.ejemplares
  for each row execute function public.ejemplares_vis_auto();

-- Notas -----------------------------------------------------------------------

alter table public.ejemplares drop column notas, drop column notas_vis;

create table public.notas (
  ejemplar_id uuid primary key references public.ejemplares (id) on delete cascade,
  usuario_id text not null default auth.user_id(),
  texto text not null default '',
  vis text not null default public.vis_por_defecto('notas') check (vis in ('privado', 'amigos', 'todos')),
  actualizado timestamptz not null default now()
);

create trigger notas_actualizado
  before update on public.notas
  for each row execute function public.tocar_actualizado();

grant select, insert, update, delete on public.notas to authenticated;
alter table public.notas enable row level security;

-- Otro usuario ve una nota 'todos' solo si también ve su ejemplar
-- (la subconsulta pasa por la RLS de ejemplares).
create policy notas_select on public.notas for select to authenticated
  using (
    usuario_id = (select auth.user_id())
    or (vis = 'todos' and exists (select 1 from public.ejemplares e where e.id = notas.ejemplar_id))
  );
create policy notas_insert on public.notas for insert to authenticated
  with check (
    usuario_id = (select auth.user_id())
    and exists (select 1 from public.ejemplares e where e.id = notas.ejemplar_id and e.usuario_id = (select auth.user_id()))
  );
create policy notas_update on public.notas for update to authenticated
  using (usuario_id = (select auth.user_id()))
  with check (
    usuario_id = (select auth.user_id())
    and exists (select 1 from public.ejemplares e where e.id = notas.ejemplar_id and e.usuario_id = (select auth.user_id()))
  );
create policy notas_delete on public.notas for delete to authenticated
  using (usuario_id = (select auth.user_id()));
