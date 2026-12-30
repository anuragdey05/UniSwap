-- Auctions, buying, offers and deals. A "deal" is a row in public.transactions.

drop function public.configure_auction(uuid, numeric, numeric, numeric, numeric, timestamptz, timestamptz);
drop function public.place_bid(uuid, numeric);
drop function public.my_bids(uuid);

create function private.deal_json(p_deal public.transactions, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_deal.id,
    'listing', private.listing_summary_json(p_deal.listing_id),
    'buyer', private.person_json(p_deal.buyer_id),
    'seller', private.person_json(p_deal.seller_id),
    'myRole', case when p_deal.buyer_id = p_viewer then 'buyer' else 'seller' end,
    'source', p_deal.source,
    'agreedPrice', p_deal.agreed_price,
    'status', p_deal.status,
    'handoffDueAt', p_deal.handoff_due_at,
    'iConfirmed', c.mine,
    'theyConfirmed', c.theirs,
    'canCancel', p_deal.status = 'pending_handoff' and not c.theirs,
    'canReview', p_deal.status = 'completed' and not r.done,
    'iReviewed', r.done,
    'cancellationReason', p_deal.cancellation_reason,
    'createdAt', p_deal.created_at,
    'completedAt', p_deal.completed_at
  )
  from (
    select coalesce(bool_or(user_id = p_viewer), false) as mine, coalesce(bool_or(user_id <> p_viewer), false) as theirs
    from public.handoff_confirmations where transaction_id = p_deal.id
  ) c, (
    select exists (select 1 from public.reviews where deal_id = p_deal.id and author_id = p_viewer) as done
  ) r
$$;

create function private.offer_json(p_offer public.offers, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_offer.id,
    'listing', private.listing_summary_json(l.id),
    'buyer', private.person_json(p_offer.buyer_id),
    'seller', private.person_json(l.seller_id),
    'amount', p_offer.amount,
    'status', case when p_offer.status = 'pending' and not open.yes then 'expired' else p_offer.status::text end,
    'isMine', p_offer.made_by = p_viewer,
    'needsMyAnswer', open.yes and p_offer.made_by <> p_viewer,
    'parentOfferId', p_offer.parent_offer_id,
    'expiresAt', p_offer.expires_at,
    'createdAt', p_offer.created_at
  )
  from public.listings l,
    (select p_offer.status = 'pending' and p_offer.expires_at > now() as yes) open
  where l.id = p_offer.listing_id
$$;

create function private.is_active(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where user_id = p_user_id and status = 'active')
$$;

-- Reserves the listing for a buyer. The caller holds the listing's lock and
-- has checked that it is for sale.
create function private.open_deal(
  p_listing public.listings, p_buyer_id uuid, p_source public.transaction_source, p_price numeric
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into public.transactions (institution_id, listing_id, seller_id, buyer_id, source, agreed_price)
  values (p_listing.institution_id, p_listing.id, p_listing.seller_id, p_buyer_id, p_source, p_price)
  returning id into new_id;
  update public.listings set status = 'reserved' where id = p_listing.id;
  update public.auctions set finalized_at = now() where listing_id = p_listing.id;
  perform private.decline_open_offers(p_listing.id);
  return new_id;
end;
$$;

-- Loads a deal of the viewer, with its listing and then itself locked.
create function private.lock_deal(p_deal_id uuid, p_viewer_id uuid) returns public.transactions
language plpgsql security definer set search_path = '' as $$
declare
  deal public.transactions;
begin
  perform 1 from public.listings
  where id = (select listing_id from public.transactions where id = p_deal_id) for no key update;
  select * into deal from public.transactions
  where id = p_deal_id and p_viewer_id in (buyer_id, seller_id) for no key update;
  if deal.id is null then perform private.fail('not_found', 'This deal is not yours.'); end if;
  return deal;
end;
$$;

-- These two assume both locks are held and the deal is still open.
create function private.complete_deal(p_deal public.transactions) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.transactions set status = 'completed', completed_at = now() where id = p_deal.id;
  update public.listings set status = 'sold' where id = p_deal.listing_id;
  update public.profiles set completed_sales = completed_sales + 1 where user_id = p_deal.seller_id;
  perform private.notify(person, 'deal_completed', p_deal.listing_id, p_deal.id, null, p_deal.agreed_price)
  from unnest(array[p_deal.buyer_id, p_deal.seller_id]) person;
end;
$$;

create function private.void_deal(p_deal public.transactions, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.transactions
  set status = 'cancelled', cancelled_at = now(), cancellation_reason = p_reason where id = p_deal.id;
  -- A finished auction can't resume, so the seller has to list the item again.
  -- A suspended seller's item stays off the market.
  update public.listings
  set status = case
    when not private.is_active(p_deal.seller_id) then 'removed'
    when format = 'auction' then 'expired'
    else 'published' end::public.listing_status
  where id = p_deal.listing_id;
  perform private.notify(person, 'deal_cancelled', p_deal.listing_id, p_deal.id, null, p_deal.agreed_price)
  from unnest(array[p_deal.buyer_id, p_deal.seller_id]) person
  where person is distinct from (select auth.uid());
end;
$$;

-- Auctions.
create function public.place_bid(p_listing_id uuid, p_maximum_amount numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  bid numeric := private.check_amount(p_maximum_amount, 'Your bid');
  listing public.listings := private.lock_listing(p_listing_id, me);
  auction public.auctions;
  previous_leader uuid;
  minimum numeric;
  -- Read after waiting for the lock; now() would be when the call began.
  moment timestamptz := clock_timestamp();
begin
  if listing.format <> 'auction' then
    perform private.fail('invalid_input', 'This listing is not an auction.');
  end if;
  if listing.seller_id = me.user_id then
    perform private.fail('not_allowed', 'You can''t bid on your own listing.');
  end if;
  perform private.require_unblocked(me.user_id, listing.seller_id);
  select * into auction from public.auctions where listing_id = listing.id for update;
  if listing.status <> 'published' or auction.finalized_at is not null
    or moment < auction.starts_at or moment >= auction.ends_at then
    perform private.fail('conflict', 'This auction has ended.');
  end if;

  previous_leader := auction.highest_bidder_id;
  minimum := case when previous_leader = me.user_id
    then auction.highest_max_bid + auction.bid_increment else private.next_bid(auction) end;
  if bid < minimum then
    perform private.fail('bid_too_low', 'Bid at least ' || private.format_amount(minimum) || '.');
  end if;

  if previous_leader is null then
    auction.highest_bidder_id := me.user_id;
    auction.highest_max_bid := bid;
  elsif previous_leader = me.user_id then
    auction.highest_max_bid := bid;
  elsif bid > auction.highest_max_bid then
    auction.current_price := least(bid, auction.highest_max_bid + auction.bid_increment);
    auction.highest_bidder_id := me.user_id;
    auction.highest_max_bid := bid;
  else
    -- The earlier bidder keeps the lead, on a tie too.
    auction.current_price := least(auction.highest_max_bid, bid + auction.bid_increment);
  end if;
  auction.reserve_met := auction.reserve_price is null or auction.highest_max_bid >= auction.reserve_price;
  if auction.reserve_met then
    auction.current_price := greatest(auction.current_price, auction.reserve_price);
  end if;
  auction.bid_count := auction.bid_count + 1;
  if auction.ends_at - moment <= interval '2 minutes' then
    auction.ends_at := auction.ends_at + interval '2 minutes';
  end if;

  update public.auctions set
    current_price = auction.current_price, highest_bidder_id = auction.highest_bidder_id,
    highest_max_bid = auction.highest_max_bid, reserve_met = auction.reserve_met,
    bid_count = auction.bid_count, ends_at = auction.ends_at
  where listing_id = listing.id;
  insert into public.bids (listing_id, bidder_id, maximum_amount, displayed_amount, was_leading, created_at)
  values (listing.id, me.user_id, bid, auction.current_price, auction.highest_bidder_id = me.user_id, moment);
  if previous_leader <> auction.highest_bidder_id then
    perform private.notify(previous_leader, 'outbid', listing.id, null, null, auction.current_price);
  end if;
  return private.auction_json(auction, me.user_id);
end;
$$;

create function public.list_my_bids(p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  with mine as (
    select listing_id, private.newest_first(max(created_at)) as key
    from public.bids where bidder_id = me.user_id group by listing_id
  ), page as (
    select l, l.id, m.key from mine m join public.listings l on l.id = m.listing_id
    where private.can_see_listing(l, me) and (m.key, l.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.listing_card_json(l, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

-- Runs every minute. Skips rows another run is finalizing.
create or replace function private.finalize_expired_auctions() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  listing public.listings;
  auction public.auctions;
  deal_id uuid;
  finalized integer := 0;
begin
  for listing in
    select l.* from public.listings l join public.auctions a on a.listing_id = l.id
    where a.finalized_at is null and a.ends_at <= now() and l.status = 'published'
    for no key update of l skip locked
  loop
    select * into auction from public.auctions where listing_id = listing.id for update;
    -- A bid may have extended the auction between the query and the lock.
    continue when auction.finalized_at is not null or auction.ends_at > clock_timestamp();
    -- Someone suspended while leading doesn't win.
    if auction.reserve_met and private.is_active(auction.highest_bidder_id) then
      deal_id := private.open_deal(listing, auction.highest_bidder_id, 'auction', auction.current_price);
      perform private.notify(auction.highest_bidder_id, 'auction_won', listing.id, deal_id, null, auction.current_price);
      perform private.notify(listing.seller_id, 'auction_sold', listing.id, deal_id, null, auction.current_price);
    else
      update public.listings set status = 'expired' where id = listing.id;
      update public.auctions set finalized_at = now() where listing_id = listing.id;
      perform private.notify(listing.seller_id, 'auction_unsold', listing.id);
    end if;
    finalized := finalized + 1;
  end loop;
  return finalized;
end;
$$;

create function public.buy_now(p_listing_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings;
  auction public.auctions;
  deal public.transactions;
  new_id uuid;
  price numeric;
begin
  -- One purchase at a time per buyer, so parallel calls can't pass the limits,
  -- which stop one student from reserving everything on sale.
  perform pg_advisory_xact_lock(hashtextextended('buy:' || me.user_id, 0));
  listing := private.lock_listing(p_listing_id, me);
  price := listing.price;
  if listing.seller_id = me.user_id then
    perform private.fail('not_allowed', 'You can''t buy your own listing.');
  end if;
  perform private.require_unblocked(me.user_id, listing.seller_id);
  if listing.status <> 'published' then
    perform private.fail('conflict', 'This item is no longer available.');
  end if;
  if listing.format = 'auction' then
    select * into auction from public.auctions where listing_id = listing.id for update;
    if auction.buy_now_price is null or auction.bid_count > 0 or clock_timestamp() >= auction.ends_at then
      perform private.fail('conflict', 'Buy now is not available for this auction.');
    end if;
    price := auction.buy_now_price;
  end if;
  -- Auctions won count too, but winning one is never refused.
  if (select count(*) from public.transactions
      where buyer_id = me.user_id and status in ('pending_handoff', 'disputed')) >= 5 then
    perform private.fail('rate_limited', 'You have 5 open deals. Finish or cancel one before buying more.');
  end if;
  perform private.enforce_rate_limit('buy_now', 10, interval '1 day');
  new_id := private.open_deal(
    listing, me.user_id,
    case listing.format when 'auction' then 'buy_now' else 'fixed_price' end::public.transaction_source, price);
  select * into deal from public.transactions where id = new_id;
  perform private.notify(listing.seller_id, 'listing_bought', listing.id, deal.id, null, price);
  return private.deal_json(deal, me.user_id);
end;
$$;

-- Offers.
create function private.check_offer(p_listing public.listings, p_amount numeric) returns numeric
language plpgsql set search_path = '' as $$
declare
  amount numeric := private.check_amount(p_amount, 'The offer');
begin
  if p_listing.status <> 'published' or not p_listing.accepts_offers then
    perform private.fail('conflict', 'This listing is not taking offers.');
  end if;
  if amount > p_listing.price then
    perform private.fail('invalid_input', 'The offer can''t be above the asking price.');
  end if;
  return amount;
end;
$$;

create function public.make_offer(p_listing_id uuid, p_amount numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings := private.lock_listing(p_listing_id, me);
  offer public.offers;
begin
  if listing.seller_id = me.user_id then
    perform private.fail('not_allowed', 'You can''t make an offer on your own listing.');
  end if;
  perform private.require_unblocked(me.user_id, listing.seller_id);
  p_amount := private.check_offer(listing, p_amount);
  update public.offers set status = 'expired'
  where listing_id = listing.id and buyer_id = me.user_id and status = 'pending' and expires_at <= now();
  if exists (select 1 from public.offers
      where listing_id = listing.id and buyer_id = me.user_id and status = 'pending') then
    perform private.fail('conflict', 'You already have an open offer on this item.');
  end if;
  insert into public.offers (listing_id, buyer_id, made_by, amount)
  values (listing.id, me.user_id, me.user_id, p_amount) returning * into offer;
  perform private.notify(listing.seller_id, 'offer_received', listing.id, null, offer.id, offer.amount);
  return private.offer_json(offer, me.user_id);
end;
$$;

-- Loads an open offer the viewer is part of, with its listing locked.
create function private.lock_offer(
  p_offer_id uuid, p_viewer public.profiles, out offer public.offers, out listing public.listings
)
language plpgsql security definer set search_path = '' as $$
begin
  select l.* into listing from public.listings l
  where l.id = (select listing_id from public.offers where id = p_offer_id) for no key update;
  select o.* into offer from public.offers o where o.id = p_offer_id for update;
  if offer.id is null or p_viewer.user_id not in (offer.buyer_id, listing.seller_id) then
    perform private.fail('not_found', 'This offer is not yours.');
  end if;
  if offer.status <> 'pending' or offer.expires_at <= clock_timestamp() then
    perform private.fail('conflict', 'This offer is no longer open.');
  end if;
end;
$$;

create function public.answer_offer(p_offer_id uuid, p_action text, p_amount numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  offer public.offers;
  listing public.listings;
  other uuid;
  deal_id uuid;
begin
  select (t.offer).* into offer from private.lock_offer(p_offer_id, me) t;
  select * into listing from public.listings where id = offer.listing_id;
  other := offer.made_by;
  if other = me.user_id then
    perform private.fail('not_allowed', 'The other person has to answer this offer.');
  end if;

  if p_action = 'decline' then
    update public.offers set status = 'declined', responded_at = now()
    where id = offer.id returning * into offer;
    perform private.notify(other, 'offer_declined', listing.id, null, offer.id, offer.amount);
    return private.offer_json(offer, me.user_id);
  end if;

  perform private.require_unblocked(me.user_id, other);
  if not private.is_active(other) then
    perform private.fail('conflict', 'This person can''t trade at the moment.');
  end if;
  if p_action = 'accept' then
    if listing.status <> 'published' then
      perform private.fail('conflict', 'This item is no longer available.');
    end if;
    update public.offers set status = 'accepted', responded_at = now()
    where id = offer.id returning * into offer;
    deal_id := private.open_deal(listing, offer.buyer_id, 'offer', offer.amount);
    perform private.notify(other, 'offer_accepted', listing.id, deal_id, offer.id, offer.amount);
  elsif p_action = 'counter' then
    p_amount := private.check_offer(listing, p_amount);
    update public.offers set status = 'countered', responded_at = now() where id = offer.id;
    insert into public.offers (listing_id, buyer_id, made_by, amount, parent_offer_id)
    values (listing.id, offer.buyer_id, me.user_id, p_amount, offer.id) returning * into offer;
    perform private.notify(other, 'offer_countered', listing.id, null, offer.id, offer.amount);
  else
    perform private.fail('invalid_input', 'Accept, decline or counter the offer.');
  end if;
  return private.offer_json(offer, me.user_id);
end;
$$;

create function public.withdraw_offer(p_offer_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  offer public.offers;
begin
  select (t.offer).* into offer from private.lock_offer(p_offer_id, me) t;
  if offer.made_by <> me.user_id then
    perform private.fail('not_allowed', 'Only the person who made this offer can withdraw it.');
  end if;
  update public.offers set status = 'withdrawn', responded_at = now()
  where id = offer.id returning * into offer;
  return private.offer_json(offer, me.user_id);
end;
$$;

create function public.list_offers(p_role text, p_listing_id uuid, p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  if p_role is null or p_role not in ('buyer', 'seller') then
    perform private.fail('invalid_input', 'Choose offers as a buyer or as a seller.');
  end if;
  with page as (
    select o, o.id, private.newest_first(o.created_at) as key
    from public.offers o join public.listings l on l.id = o.listing_id
    where case p_role when 'buyer' then o.buyer_id else l.seller_id end = me.user_id
      and (p_listing_id is null or l.id = p_listing_id)
      and (private.newest_first(o.created_at), o.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.offer_json(o, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

-- Deals.
create function public.list_deals(p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  with page as (
    select t, t.id, private.newest_first(t.created_at) as key from public.transactions t
    where (t.buyer_id = me.user_id or t.seller_id = me.user_id)
      and (private.newest_first(t.created_at), t.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.deal_json(t, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

create function public.get_deal(p_deal_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  deal public.transactions;
begin
  select * into deal from public.transactions where id = p_deal_id and me.user_id in (buyer_id, seller_id);
  if deal.id is null then perform private.fail('not_found', 'This deal is not yours.'); end if;
  return private.deal_json(deal, me.user_id);
end;
$$;

create function public.confirm_handoff(p_deal_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  deal public.transactions := private.lock_deal(p_deal_id, me.user_id);
  is_new boolean;
begin
  if deal.status <> 'pending_handoff' then
    perform private.fail('conflict', 'This deal is no longer waiting for a handoff.');
  end if;
  insert into public.handoff_confirmations (transaction_id, user_id) values (deal.id, me.user_id)
  on conflict do nothing;
  is_new := found;
  if (select count(*) from public.handoff_confirmations where transaction_id = deal.id) = 2 then
    perform private.complete_deal(deal);
  elsif is_new then
    perform private.notify(
      case when me.user_id = deal.buyer_id then deal.seller_id else deal.buyer_id end,
      'handoff_confirmed', deal.listing_id, deal.id, null, deal.agreed_price);
  end if;
  return public.get_deal(deal.id);
end;
$$;

create function public.cancel_deal(p_deal_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  reason text := private.check_text(p_reason, 3, 500, 'The reason');
  deal public.transactions := private.lock_deal(p_deal_id, me.user_id);
begin
  if deal.status <> 'pending_handoff' then
    perform private.fail('conflict', 'This deal can''t be cancelled any more.');
  end if;
  if exists (select 1 from public.handoff_confirmations
      where transaction_id = deal.id and user_id <> me.user_id) then
    perform private.fail('conflict', 'The other person already confirmed the handoff. Report the deal if that is wrong.');
  end if;
  perform private.void_deal(deal, reason);
  return public.get_deal(deal.id);
end;
$$;

create function private.review_json(p_review public.reviews) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_review.id, 'rating', p_review.rating, 'comment', p_review.comment,
    'author', private.person_json(p_review.author_id), 'createdAt', p_review.created_at)
$$;

create function public.submit_review(p_deal_id uuid, p_rating integer, p_comment text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  deal public.transactions := private.lock_deal(p_deal_id, me.user_id);
  review public.reviews;
begin
  if p_rating is null or p_rating not between 1 and 5 then
    perform private.fail('invalid_input', 'Give 1 to 5 stars.');
  end if;
  if deal.status <> 'completed' then
    perform private.fail('conflict', 'You can review once the handoff is confirmed by both.');
  end if;
  perform private.enforce_rate_limit('submit_review', 30, interval '1 day');
  insert into public.reviews (deal_id, author_id, subject_id, rating, comment)
  values (deal.id, me.user_id,
    case when me.user_id = deal.buyer_id then deal.seller_id else deal.buyer_id end,
    p_rating, private.check_text(p_comment, 0, 500, 'The review'))
  on conflict (deal_id, author_id) do nothing returning * into review;
  if review.id is null then perform private.fail('conflict', 'You already reviewed this deal.'); end if;
  -- Locked before counting, so simultaneous reviews are all included.
  perform 1 from public.profiles where user_id = review.subject_id for no key update;
  update public.profiles set (average_rating, rating_count) = (
    select round(avg(rating), 2), count(*) from public.reviews where subject_id = review.subject_id
  ) where user_id = review.subject_id;
  perform private.notify(review.subject_id, 'review_received', deal.listing_id, deal.id);
  return private.review_json(review);
end;
$$;

create function public.list_reviews(p_user_id uuid, p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  perform private.require_person(p_user_id, me);
  with page as (
    select r, r.id, private.newest_first(r.created_at) as key from public.reviews r
    where r.subject_id = p_user_id
      and (private.newest_first(r.created_at), r.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.review_json(r)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;
