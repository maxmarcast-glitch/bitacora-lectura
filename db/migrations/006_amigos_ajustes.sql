-- Ajustes a 005 tras la revisión final.

-- 1) Un ejemplar solo puede apuntar a un libro de catálogo o a uno manual propio. Sumar el libro
--    manual de otra persona crea una copia: si no, quien lo creó podría seguir editándolo.
drop policy ejemplares_insert on public.ejemplares;
create policy ejemplares_insert on public.ejemplares for insert to authenticated
  with check (
    usuario_id = (select auth.user_id())
    and exists (select 1 from public.libros l where l.id = ejemplares.libro_id and (l.fuente <> 'manual' or l.creado_por = (select auth.user_id())))
  );
drop policy ejemplares_update on public.ejemplares;
create policy ejemplares_update on public.ejemplares for update to authenticated
  using (usuario_id = (select auth.user_id()))
  with check (
    usuario_id = (select auth.user_id())
    and exists (select 1 from public.libros l where l.id = ejemplares.libro_id and (l.fuente <> 'manual' or l.creado_por = (select auth.user_id())))
  );

-- 2) Cancelar un pedido y eliminar una amistad son dos cosas: un "Cancelar pedido" tocado cuando la
--    otra persona ya aceptó no puede borrar la amistad.
create function public.cancelar_pedido(otro text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  perform interno.trabar_par(yo, otro);
  delete from public.amistades m
  where m.a = least(yo, otro) and m.b = greatest(yo, otro) and m.estado = 'pendiente' and m.pedida_por = yo;
  update public.amistades m set visible = false
  where m.a = least(yo, otro) and m.b = greatest(yo, otro) and m.estado = 'rechazada' and m.pedida_por = yo;
  return interno.relacion(yo, otro);
end
$$;

create or replace function public.quitar_amistad(otro text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  yo text := public.usuario_actual();
begin
  perform interno.trabar_par(yo, otro);
  delete from public.amistades m
  where m.a = least(yo, otro) and m.b = greatest(yo, otro) and m.estado = 'aceptada';
  return interno.relacion(yo, otro);
end
$$;

-- 3) Bloquear a quien ya me había bloqueado no puede mostrarme su nombre: eso delataría el bloqueo.
--    (Si el mío fue primero, lo sigo viendo.)
create or replace function public.mis_bloqueados() returns table (id text, nombre text, foto_url text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.nombre, p.foto_url
  from public.bloqueos k join public.perfiles p on p.id = k.a_quien
  where k.quien = public.usuario_actual()
    and not exists (
      select 1 from public.bloqueos v where v.quien = k.a_quien and v.a_quien = k.quien and v.creado < k.creado
    )
  order by interno.normalizar(p.nombre), p.id
$$;

revoke all on function public.cancelar_pedido(text) from public, anonymous;
grant execute on function public.cancelar_pedido(text) to authenticated;
