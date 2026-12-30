-- Per-student write limits. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into public.institutions (id, name, slug, allowed_email_domain) values
  ('00000000-0000-0000-0000-00000000000a', 'Alpha', 'alpha-test', 'alpha.test');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'one@alpha.test'),
  ('00000000-0000-0000-0000-000000000002', 'two@alpha.test');

create function pg_temp.act_as(p_user text) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', p_user)::text, true) $$;
create function pg_temp.add_listings(p_count integer) returns void language sql as $$
  insert into public.listings (institution_id, seller_id, format, title, description, condition, price)
  select '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000001',
    'fixed_price', 'Item ' || n, 'A long enough description', 'good', 5 from generate_series(1, p_count) n $$;

select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select lives_ok($$ select private.enforce_rate_limit('test', 2, interval '1 day') from generate_series(1, 2) $$,
  'calls up to the limit pass');

do $$
declare v_state text; v_hint text;
begin
  perform private.enforce_rate_limit('test', 2, interval '1 day');
  perform set_config('test.error', 'none', true);
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_hint = pg_exception_hint;
  perform set_config('test.error', v_state || ' ' || v_hint, true);
end $$;
select is(current_setting('test.error', true), 'P0001 rate_limited', 'the next call fails with the rate_limited hint');

select lives_ok($$ select private.enforce_rate_limit('other', 2, interval '1 day') $$, 'actions are counted separately');
select pg_temp.act_as('00000000-0000-0000-0000-000000000002');
select lives_ok($$ select private.enforce_rate_limit('test', 2, interval '1 day') $$, 'students are counted separately');

select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
update private.rate_limits set window_start = window_start - interval '1 day';
select lives_ok($$ select private.enforce_rate_limit('test', 2, interval '1 day') $$, 'the limit resets in the next window');

select lives_ok($$ select pg_temp.add_listings(20) $$, 'a student can create 20 listings in a day');
select throws_ok($$ select pg_temp.add_listings(1) $$, 'P0001', null, 'the 21st listing in a day is refused');
select set_config('request.jwt.claims', '', true);
select lives_ok($$ select pg_temp.add_listings(1) $$, 'scheduled jobs are not limited');

select is(
  (select count(distinct tgrelid)::int from pg_trigger
   where tgname = 'enforce_write_limit' and tgenabled = 'O'),
  4, 'listings, offers, bids and favorites are all limited');
select ok(not has_table_privilege('authenticated', 'private.rate_limits', 'SELECT, INSERT, UPDATE, DELETE'),
  'students cannot touch the counters');
select ok(not has_function_privilege('authenticated', 'private.enforce_rate_limit(text, integer, interval)', 'EXECUTE'),
  'students cannot call the limiter');

update private.rate_limits set window_start = window_start - interval '10 days';
select private.prune_rate_limits();
select is((select count(*)::int from private.rate_limits), 0, 'old counters are pruned');

select * from finish();
rollback;
