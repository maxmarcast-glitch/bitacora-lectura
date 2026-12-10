-- Ajustes a 003 tras la re-revisión.
-- 1) motivo hasta 2000 (el formulario permite 300 y la Bitácora anterior puede traer más).
-- 2) vis_defaults con tope de tamaño: la Data API aceptaba cualquier jsonb.
-- Idempotente: se puede correr de nuevo sin efecto.

alter table public.ejemplares drop constraint if exists ejemplares_largos_ck;
alter table public.ejemplares add constraint ejemplares_largos_ck check (
  char_length(motivo) <= 2000 and char_length(genero) <= 200 and char_length(formato) <= 200
) not valid;
alter table public.ejemplares validate constraint ejemplares_largos_ck;

alter table public.perfiles drop constraint if exists perfiles_vis_defaults_ck;
alter table public.perfiles add constraint perfiles_vis_defaults_ck check (
  jsonb_typeof(vis_defaults) = 'object' and octet_length(vis_defaults::text) <= 1000
) not valid;
alter table public.perfiles validate constraint perfiles_vis_defaults_ck;
