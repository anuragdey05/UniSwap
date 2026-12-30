-- Access hardening.
-- Clients read through row-level security and write only through security
-- definer functions, so the rules of a sale cannot be skipped by calling the
-- REST API directly.

-- 1. New tables, sequences and functions start closed. Each migration grants
--    what clients need explicitly.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
alter default privileges for role postgres
  revoke execute on functions from public;

revoke execute on function
  public.set_updated_at(), public.handle_new_user(),
  private.current_institution_id(), private.is_admin()
from public, anon, authenticated;
-- Policies call these two as the signed-in student.
grant execute on function private.current_institution_id(), private.is_admin() to authenticated;

-- 2. No direct client writes on the core tables.
revoke insert, update, delete on
  public.listings, public.listing_images, public.offers,
  public.handoff_confirmations, public.favorites, public.profiles
from authenticated;
revoke update (display_name, avatar_url, bio) on public.profiles from authenticated;

drop policy "members update their profile" on public.profiles;
drop policy "members create their listings" on public.listings;
drop policy "sellers and admins update listings" on public.listings;
drop policy "sellers delete draft listings" on public.listings;
drop policy "sellers manage listing images" on public.listing_images;
drop policy "buyers create offers" on public.offers;
drop policy "participants confirm handoff" on public.handoff_confirmations;
drop policy "users add favorites" on public.favorites;
drop policy "users remove favorites" on public.favorites;

-- 3. Hide sealed auction details and account standing by column.
--    A plain "select *" on these tables now fails for clients.
revoke select on public.auctions, public.profiles from authenticated;
grant select (
  listing_id, start_price, bid_increment, buy_now_price, current_price,
  reserve_met, bid_count, starts_at, ends_at, original_ends_at, finalized_at
) on public.auctions to authenticated;
grant select (
  user_id, institution_id, display_name, avatar_url, bio, role,
  completed_sales, average_rating, rating_count, created_at
) on public.profiles to authenticated;

-- 4. Admins act only inside their own institution.
drop policy "participants read offers" on public.offers;
create policy "participants read offers"
on public.offers for select to authenticated
using (
  buyer_id = (select auth.uid()) or exists (
    -- The listings policy already limits this to the caller's institution.
    select 1 from public.listings l
    where l.id = listing_id
      and (l.seller_id = (select auth.uid()) or (select private.is_admin()))
  )
);

drop policy "participants read transactions" on public.transactions;
create policy "participants read transactions"
on public.transactions for select to authenticated
using (
  seller_id = (select auth.uid())
  or buyer_id = (select auth.uid())
  or (institution_id = (select private.current_institution_id()) and (select private.is_admin()))
);

drop policy "participants read handoff confirmations" on public.handoff_confirmations;
create policy "participants read handoff confirmations"
on public.handoff_confirmations for select to authenticated
using (exists (
  -- The transactions policy decides who can see the sale.
  select 1 from public.transactions t where t.id = transaction_id
));

-- 5. NaN is a valid numeric that sorts above every number, so "amount > 0"
--    accepts it and a NaN bid could never be outbid.
alter table public.listings add constraint listings_price_is_a_number check (price <> 'NaN');
alter table public.offers add constraint offers_amount_is_a_number check (amount <> 'NaN');
alter table public.transactions add constraint transactions_price_is_a_number check (agreed_price <> 'NaN');
alter table public.bids add constraint bids_amounts_are_numbers
  check (maximum_amount <> 'NaN' and displayed_amount <> 'NaN');
alter table public.auctions add constraint auctions_amounts_are_numbers check (
  start_price <> 'NaN' and bid_increment <> 'NaN' and current_price <> 'NaN'
  and (reserve_price is null or reserve_price <> 'NaN')
  and (buy_now_price is null or buy_now_price <> 'NaN')
  and (highest_max_bid is null or highest_max_bid <> 'NaN')
);

-- 6. Accounts stay on their college email. The domain was checked only at signup.
create function private.guard_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed_domain text;
  candidate text;
begin
  select i.allowed_email_domain into allowed_domain
  from public.profiles p
  join public.institutions i on i.id = p.institution_id
  where p.user_id = new.id;

  foreach candidate in array array[
    case when new.email is distinct from old.email then coalesce(new.email, '') end,
    -- Supabase Auth keeps a requested address here until it is confirmed.
    case when new.email_change is distinct from old.email_change then nullif(new.email_change, '') end
  ] loop
    if candidate is not null
      and lower(split_part(candidate, '@', 2)) is distinct from allowed_domain then
      raise exception 'Email must stay on your college domain';
    end if;
  end loop;
  return new;
end;
$$;

create trigger guard_email_change
before update of email, email_change on auth.users
for each row execute function private.guard_email_change();

-- Same as before, except that names too short for the profile check fall back
-- to a neutral one instead of failing the signup.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  matched_institution uuid;
  proposed_name text;
begin
  select id into matched_institution
  from public.institutions
  where is_active = true
    and allowed_email_domain = lower(split_part(new.email, '@', 2));

  if matched_institution is null then
    raise exception 'Email domain is not approved for this marketplace';
  end if;

  proposed_name := trim(left(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(new.email, '@', 1)
  ), 60));
  if char_length(proposed_name) < 2 then
    proposed_name := 'Student';
  end if;

  insert into public.profiles (user_id, institution_id, display_name)
  values (new.id, matched_institution, proposed_name);
  return new;
end;
$$;
