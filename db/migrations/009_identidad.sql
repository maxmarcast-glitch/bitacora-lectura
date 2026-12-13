-- La extensión pg_session_jwt se carga la primera vez que una conexión llama a auth.user_id().
-- Si esa primera vez ocurre dentro de una función "security definer", al cargarse borra
-- request.jwt.claims de esa transacción: la función ve una persona nula y responde vacío.
-- Leemos el mismo dato (lo pone la Data API después de verificar el token) sin pasar por la extensión.
create or replace function public.usuario_actual() returns text
language sql stable
set search_path = ''
begin atomic
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub';
end;
