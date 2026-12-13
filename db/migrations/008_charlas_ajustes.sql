-- Ajustes de la revisión de la entrega 2.

-- Si la persona dueña de la frase bloquea a alguien, sus comentarios dejan de verse para todos.
create or replace function interno.comentarios_de(frase uuid, dueno_frase text) returns setof public.comentarios
language sql stable security definer set search_path = ''
as $$
  select c.* from public.comentarios c
  where c.frase_id = frase and c.dueno = dueno_frase
    and (c.usuario_id = public.usuario_actual()
      or (not interno.hay_bloqueo(public.usuario_actual(), c.usuario_id) and not interno.hay_bloqueo(dueno_frase, c.usuario_id)))
$$;

-- Un reporte archivado sigue a la vista mientras la cuenta esté suspendida: desde ahí se levanta.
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
