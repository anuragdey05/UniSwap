-- Load test data: 1,500 students, 600 listings and one auction everybody wants.
-- For a throwaway local database only.
insert into auth.users (instance_id, id, email, aud, role, raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'load' || n || '@college.edu',
  'authenticated', 'authenticated', jsonb_build_object('display_name', 'Load Student ' || n)
from generate_series(1, 1500) n;

insert into public.listings (institution_id, seller_id, category_id, format, status, title, description, condition, price, published_at)
select p.institution_id, p.user_id, c.id, 'fixed_price', 'published', 'Study lamp ' || p.n,
  'A lamp that has seen many late nights.', 'good', 100 + p.n, now() - p.n * interval '1 minute'
from (select *, row_number() over (order by user_id) n from public.profiles limit 599) p
cross join lateral (select id from public.categories order by md5(id::text || p.n) limit 1) c;

with item as (
  insert into public.listings (institution_id, seller_id, category_id, format, status, title, description, condition, published_at)
  select institution_id, user_id, (select id from public.categories where slug = 'cycles'), 'auction', 'published',
    'Load test bicycle', 'The bicycle that everybody wants.', 'good', now()
  from public.profiles order by user_id limit 1
  returning id
)
insert into public.auctions (listing_id, start_price, bid_increment, current_price, starts_at, ends_at, original_ends_at)
select id, 100, 10, 100, now(), now() + interval '1 hour', now() + interval '1 hour' from item;

analyze;
