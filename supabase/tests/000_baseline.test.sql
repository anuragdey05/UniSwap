-- Rules every table in the public schema must follow, including tables added later.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(3);

select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity $$,
  'every public table has row level security enabled'
);

select is_empty(
  $$ select table_name::text, privilege_type::text from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'anon' $$,
  'signed-out visitors have no table privileges'
);

select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosecdef
       and not exists (select 1 from unnest(p.proconfig) s where s like 'search_path=%') $$,
  'every security definer function pins its search_path'
);

select * from finish();
rollback;
