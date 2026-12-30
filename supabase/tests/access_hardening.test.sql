-- Access rules on the core tables, checked as real client roles.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

insert into public.institutions (id, name, slug, allowed_email_domain) values
  ('00000000-0000-0000-0000-00000000000a', 'Alpha', 'alpha-test', 'alpha.test'),
  ('00000000-0000-0000-0000-00000000000b', 'Beta', 'beta-test', 'beta.test');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'seller@alpha.test'),
  ('00000000-0000-0000-0000-000000000002', 'buyer@alpha.test'),
  ('00000000-0000-0000-0000-000000000003', 'admin@alpha.test'),
  ('00000000-0000-0000-0000-000000000004', 'outsider@beta.test'),
  ('00000000-0000-0000-0000-000000000005', 'suspended@alpha.test'),
  ('00000000-0000-0000-0000-000000000006', 'admin@beta.test');
update public.profiles set role = 'admin' where user_id in
  ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000006');
update public.profiles set status = 'suspended' where user_id = '00000000-0000-0000-0000-000000000005';

insert into public.listings (id, institution_id, seller_id, format, status, title, description, condition, price, accepts_offers)
select v.id::uuid, '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000001',
  v.format::public.listing_format, v.status::public.listing_status, v.title, 'A long enough description', 'good', v.price, true
from (values
  ('00000000-0000-0000-0000-0000000000f1', 'fixed_price', 'published', 'Fixed listing', 100.00),
  ('00000000-0000-0000-0000-0000000000f2', 'auction', 'published', 'Live auction', null),
  ('00000000-0000-0000-0000-0000000000f3', 'auction', 'draft', 'Draft auction', null),
  ('00000000-0000-0000-0000-0000000000f4', 'fixed_price', 'removed', 'Removed listing', 5.00)
) as v(id, format, status, title, price);

insert into public.auctions (listing_id, start_price, bid_increment, reserve_price, current_price, starts_at, ends_at, original_ends_at)
select id, 10, 1, 50, 10, now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day'
from public.listings where format = 'auction' and seller_id = '00000000-0000-0000-0000-000000000001';

insert into public.listing_images (listing_id, storage_path, alt_text, sort_order, width, height)
select id, 'test/' || id, 'Photo', 0, 10, 10 from public.listings
where seller_id = '00000000-0000-0000-0000-000000000001';

insert into public.offers (listing_id, buyer_id, made_by, amount) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 80);
insert into public.transactions (id, institution_id, listing_id, seller_id, buyer_id, source, agreed_price) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f1',
   '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'offer', 80);
insert into public.handoff_confirmations (transaction_id, user_id) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000001');

-- Clients have no direct write access to any table in public.
select is_empty(
  $$ select r.rolname, c.relname, p.priv
     from pg_class c
     cross join (values ('anon'), ('authenticated')) r(rolname)
     cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and (has_table_privilege(r.rolname, c.oid, p.priv)
         or (p.priv in ('INSERT', 'UPDATE') and has_any_column_privilege(r.rolname, c.oid, p.priv))) $$,
  'client roles cannot write to any public table directly');

select is_empty(
  $$ select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and (has_table_privilege('anon', c.oid, 'SELECT') or has_any_column_privilege('anon', c.oid, 'SELECT')) $$,
  'signed-out visitors cannot read any public table');

select is_empty(
  $$ select relname from pg_class
     where relnamespace in ('public'::regnamespace, 'private'::regnamespace)
       and relkind in ('r', 'p') and not relrowsecurity $$,
  'every table has row-level security');

select is_empty(
  $$ select oid::regprocedure from pg_proc
     where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
       and has_function_privilege('anon', oid, 'EXECUTE') $$,
  'signed-out visitors cannot call any app function');

select is_empty(
  $$ select oid::regprocedure from pg_proc
     where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
       and prosecdef and not coalesce(proconfig::text like '%search_path=%', false) $$,
  'every security definer function pins its search path');

-- New objects start closed.
create table public.zz_new_table (id integer);
create function public.zz_new_function() returns integer language sql as 'select 1';
select ok(not has_table_privilege('authenticated', 'public.zz_new_table', 'SELECT'), 'new tables are closed to clients');
select ok(not has_function_privilege('authenticated', 'public.zz_new_function()', 'EXECUTE'), 'new functions are closed to clients');
drop table public.zz_new_table;
drop function public.zz_new_function();

-- NaN sorts above every number in Postgres, so it must never be stored as money.
select throws_ok(
  $$ insert into public.bids (listing_id, bidder_id, maximum_amount, displayed_amount, was_leading)
     values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-000000000002', 'NaN', 10, true) $$,
  '23514', null, 'a NaN bid is rejected');
select throws_ok(
  $$ update public.auctions set highest_max_bid = 'NaN' where listing_id = '00000000-0000-0000-0000-0000000000f2' $$,
  '23514', null, 'a NaN highest bid is rejected');
select throws_ok(
  $$ update public.offers set amount = 'NaN' $$, '23514', null, 'a NaN offer is rejected');
select throws_ok(
  $$ update public.listings set price = 'NaN' where format = 'fixed_price' $$, '23514', null, 'a NaN price is rejected');
select throws_ok(
  $$ update public.transactions set agreed_price = 'NaN' $$, '23514', null, 'a NaN sale price is rejected');

-- Account rules.
select throws_ok(
  $$ update auth.users set email = 'buyer@gmail.com' where id = '00000000-0000-0000-0000-000000000002' $$,
  'P0001', null, 'an account cannot move to an outside email');
select throws_ok(
  $$ update auth.users set email_change = 'buyer@gmail.com' where id = '00000000-0000-0000-0000-000000000002' $$,
  'P0001', null, 'a change to an outside email cannot be requested');
select throws_ok(
  $$ update auth.users set email = 'buyer@beta.test' where id = '00000000-0000-0000-0000-000000000002' $$,
  'P0001', null, 'an account cannot move to another college');
select lives_ok(
  $$ update auth.users set email = 'Buyer2@Alpha.test', email_change = '' where id = '00000000-0000-0000-0000-000000000002' $$,
  'an account can move within its college');
select throws_ok(
  $$ insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000007', 'x@gmail.com') $$,
  'P0001', null, 'outsiders cannot sign up');
select lives_ok(
  $$ insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000008', 'q@alpha.test') $$,
  'a one-letter email name can sign up');

-- Buyer.
select pg_temp.login('00000000-0000-0000-0000-000000000002');
select throws_ok('select highest_max_bid from public.auctions', '42501', null, 'the highest maximum bid is hidden');
select throws_ok('select reserve_price from public.auctions', '42501', null, 'the reserve price is hidden');
select throws_ok('select highest_bidder_id from public.auctions', '42501', null, 'the leading bidder is hidden');
select throws_ok('select status from public.profiles', '42501', null, 'account standing is hidden');
select throws_ok('select * from public.bids', '42501', null, 'bids are hidden');
select results_eq('select listing_id, current_price, reserve_met from public.auctions',
  $$ values ('00000000-0000-0000-0000-0000000000f2'::uuid, 10.00::numeric, false) $$,
  'a buyer sees the live auction but not the draft one');
select is((select count(*)::int from public.listings), 2, 'a buyer does not see draft or removed listings');
select is((select count(*)::int from public.listing_images), 2, 'a buyer does not see photos of draft or removed listings');
select is((select count(*)::int from public.offers), 1, 'a buyer sees their offer');
select throws_ok(
  $$ insert into public.offers (listing_id, buyer_id, amount, status)
     values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000002', 1, 'accepted') $$,
  '42501', null, 'a buyer cannot insert an accepted offer');
reset role;

-- Seller.
select pg_temp.login('00000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.listings), 4, 'a seller sees their own drafts and removed listings');
select throws_ok(
  $$ update public.listings set status = 'draft' where id = '00000000-0000-0000-0000-0000000000f2' $$,
  '42501', null, 'a seller cannot unpublish a live auction directly');
select throws_ok('delete from public.listings', '42501', null, 'a seller cannot delete listings directly');
reset role;

-- Admins stay inside their own college.
select pg_temp.login('00000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.transactions), 1, 'an admin sees sales at their college');
select is((select count(*)::int from public.offers), 1, 'an admin sees offers at their college');
select is((select count(*)::int from public.handoff_confirmations), 1, 'an admin sees handoffs at their college');
reset role;
select pg_temp.login('00000000-0000-0000-0000-000000000006');
select is((select count(*)::int from public.transactions), 0, 'an admin does not see sales at another college');
select is((select count(*)::int from public.offers), 0, 'an admin does not see offers at another college');
select is((select count(*)::int from public.handoff_confirmations), 0, 'an admin does not see handoffs at another college');
reset role;

-- Another college and suspended accounts see nothing.
select pg_temp.login('00000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.listings), 0, 'another college sees no listings');
select is((select count(*)::int from public.auctions), 0, 'another college sees no auctions');
reset role;
select pg_temp.login('00000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.listings), 0, 'a suspended student sees no listings');
select is((select count(user_id)::int from public.profiles), 0, 'a suspended student sees no profiles');
reset role;

select * from finish();
rollback;
