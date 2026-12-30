-- The parts of a Supabase project the migrations rely on, for plain Postgres.
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema auth;
create schema extensions;
create schema cron;
create schema realtime;
grant usage on schema auth, extensions, realtime, public to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  email_change text default '',
  raw_user_meta_data jsonb not null default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;

create table cron.job (jobname text primary key, schedule text not null, command text not null);
create function cron.schedule(name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job values (name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command;
  select 1::bigint;
$$;

create table realtime.messages (
  id bigint generated always as identity,
  topic text not null,
  event text,
  payload jsonb,
  private boolean default false,
  extension text not null default 'broadcast'
);
alter table realtime.messages enable row level security;
grant select, insert on realtime.messages to authenticated;
create function realtime.topic() returns text language sql stable as
$$ select nullif(current_setting('realtime.topic', true), '') $$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void language sql security definer as
$$ insert into realtime.messages (payload, event, topic, private) values ($1, $2, $3, $4) $$;
