-- Correção: concede as permissões (GRANT) das tabelas aos papéis do Supabase.
-- Rode isto no SQL Editor se você aplicou o schema antes desta correção.
-- A segurança continua na RLS; o service_role ignora a RLS (BYPASSRLS).
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
