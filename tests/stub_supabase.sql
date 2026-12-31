-- Stands in for the parts of Supabase the schema needs, for local tests only.
create role anon nologin; create role authenticated nologin; create schema extensions;
grant usage on schema public, extensions to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
