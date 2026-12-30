-- Per-student write limits, counted in fixed windows.

create table private.rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (user_id, action, window_start)
);
create index rate_limits_window_start_idx on private.rate_limits(window_start);
alter table private.rate_limits enable row level security;
revoke all on private.rate_limits from public, anon, authenticated;

-- Call from security definer functions. Work without a signed-in student, such
-- as cron jobs, is not limited. A refused call rolls back with its transaction.
create function private.enforce_rate_limit(p_action text, p_max integer, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  current_hits integer;
begin
  if caller is null then return; end if;

  insert into private.rate_limits as r (user_id, action, window_start)
  values (caller, p_action, date_bin(p_window, now(), timestamptz '2000-01-01'))
  on conflict (user_id, action, window_start) do update set hits = r.hits + 1
  returning r.hits into current_hits;

  if current_hits > p_max then
    raise exception 'You are doing that too often. Please try again later.'
      using errcode = 'P0001', hint = 'rate_limited';
  end if;
end;
$$;
revoke all on function private.enforce_rate_limit(text, integer, interval) from public, anon, authenticated;

-- Trigger arguments: action, maximum, window.
create function private.enforce_write_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.enforce_rate_limit(tg_argv[0], tg_argv[1]::integer, tg_argv[2]::interval);
  return new;
end;
$$;
revoke all on function private.enforce_write_limit() from public, anon, authenticated;

create trigger enforce_write_limit before insert on public.listings
for each row execute function private.enforce_write_limit('create_listing', '20', '1 day');
create trigger enforce_write_limit before insert on public.offers
for each row execute function private.enforce_write_limit('make_offer', '30', '1 hour');
create trigger enforce_write_limit before insert on public.bids
for each row execute function private.enforce_write_limit('place_bid', '120', '1 hour');
create trigger enforce_write_limit before insert on public.favorites
for each row execute function private.enforce_write_limit('save_listing', '300', '1 hour');

create function private.prune_rate_limits()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.rate_limits where window_start < now() - interval '2 days'
$$;
revoke all on function private.prune_rate_limits() from public, anon, authenticated;

select cron.schedule('prune-rate-limits', '17 * * * *', 'select private.prune_rate_limits()');
