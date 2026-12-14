-- Igual que en 009: sumarme_a_lectura agrega un ejemplar desde una función "security definer", y ahí
-- auth.user_id() puede venir vacío en una conexión nueva. El libro quedaría con la privacidad general
-- en vez de la que eligió la persona.
create or replace function public.vis_por_defecto(estado text) returns text
language sql stable
set search_path = ''
begin atomic
  select coalesce(
    (select p.vis_defaults ->> estado from public.perfiles p where p.id = public.usuario_actual()),
    case estado when 'leyendo' then 'amigos' when 'leido' then 'amigos' else 'privado' end
  );
end;
