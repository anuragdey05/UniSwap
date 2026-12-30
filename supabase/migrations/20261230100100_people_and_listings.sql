-- Shared helpers, then the functions for people, listings, search and photos.
-- JSON keys match lib/backend/types.ts.

-- Raises an error the app shows as is. The hint carries the app's error code.
create function private.fail(p_code text, p_message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = p_message, hint = p_code;
end;
$$;

-- The signed-in, active member. Every public function starts here.
create function private.require_member() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles;
begin
  select * into me from public.profiles where user_id = (select auth.uid()) and status = 'active';
  if me.user_id is null then
    perform private.fail('not_signed_in', 'Please sign in with an active account.');
  end if;
  return me;
end;
$$;

create function private.require_admin() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  if me.role <> 'admin' then perform private.fail('not_allowed', 'Only admins can do this.'); end if;
  return me;
end;
$$;

-- Rounds to paise and refuses NaN, Infinity and anything out of range.
create function private.check_amount(p_amount numeric, p_label text) returns numeric
language plpgsql set search_path = '' as $$
begin
  -- NaN sorts above every number, so the upper bound catches it too.
  if p_amount is null or p_amount > 10000000 or round(p_amount, 2) <= 0 then
    perform private.fail('invalid_input', p_label || ' must be between ₹0.01 and ₹1,00,00,000.');
  end if;
  return round(p_amount, 2);
end;
$$;

create function private.check_text(p_text text, p_min integer, p_max integer, p_label text) returns text
language plpgsql set search_path = '' as $$
declare
  cleaned text := nullif(trim(p_text, E' \t\r\n'), '');
begin
  if coalesce(char_length(cleaned), 0) not between p_min and p_max then
    perform private.fail('invalid_input', case when p_min = 0
      then format('%s can have at most %s characters.', p_label, p_max)
      else format('%s needs %s to %s characters.', p_label, p_min, p_max) end);
  end if;
  return cleaned;
end;
$$;

create function private.format_amount(p_amount numeric) returns text
language sql immutable set search_path = '' as $$
  select '₹' || trim_scale(p_amount)
$$;

create function private.is_blocked(p_one uuid, p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id, blocked_id) in ((p_one, p_other), (p_other, p_one))
  )
$$;

create function private.require_unblocked(p_one uuid, p_other uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.is_blocked(p_one, p_other) then
    perform private.fail('blocked', 'You can''t deal with this person.');
  end if;
end;
$$;

-- Paging. Every list sorts ascending by (key, id), with descending orders
-- negated, and fetches one row more than the page to learn if there is a next.
create function private.check_limit(p_limit integer) returns integer
language plpgsql set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 48 then
    perform private.fail('invalid_input', 'The page size must be between 1 and 48.');
  end if;
  return p_limit;
end;
$$;

create function private.read_cursor(p_cursor text, out key numeric, out id uuid)
language plpgsql set search_path = '' as $$
begin
  if p_cursor is null then
    key := '-Infinity';
    id := '00000000-0000-0000-0000-000000000000';
    return;
  end if;
  if p_cursor !~ '^-?[0-9]+(\.[0-9]+)?\|[0-9a-f-]{36}$' then
    perform private.fail('invalid_input', 'This page link is no longer valid.');
  end if;
  key := split_part(p_cursor, '|', 1)::numeric;
  id := split_part(p_cursor, '|', 2)::uuid;
end;
$$;

-- p_rows: [{ key, id, item }], in order.
create function private.make_page(p_rows jsonb, p_limit integer) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(r -> 'item' order by n)
      from jsonb_array_elements(p_rows) with ordinality as t(r, n) where n <= p_limit
    ), '[]'),
    'nextCursor', case when jsonb_array_length(p_rows) > p_limit
      then (p_rows -> (p_limit - 1) ->> 'key') || '|' || (p_rows -> (p_limit - 1) ->> 'id') end
  )
$$;

create function private.newest_first(p_time timestamptz) returns numeric
language sql immutable set search_path = '' as $$ select -extract(epoch from p_time) $$;

-- JSON shapes.
create function private.person_json(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', user_id, 'displayName', display_name, 'avatarPath', avatar_path,
    'averageRating', average_rating, 'ratingCount', rating_count, 'completedSales', completed_sales
  ) from public.profiles where user_id = p_user_id
$$;

create function private.profile_json(p_user_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.person_json(user_id) || jsonb_build_object('bio', bio, 'joinedAt', created_at)
  from public.profiles where user_id = p_user_id
$$;

create function private.category_json(p_category_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'name', name, 'slug', slug)
  from public.categories where id = p_category_id
$$;

create function private.images_json(p_listing_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'storagePath', storage_path, 'altText', alt_text, 'width', width, 'height', height
  ) order by sort_order), '[]')
  from public.listing_images where listing_id = p_listing_id
$$;

create function private.next_bid(p_auction public.auctions) returns numeric
language sql immutable set search_path = '' as $$
  select case when p_auction.bid_count = 0 then p_auction.start_price
    else p_auction.current_price + p_auction.bid_increment end
$$;

-- The part of an auction everyone may see, and what live updates carry.
create function private.auction_public_json(p_auction public.auctions) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'currentPrice', p_auction.current_price,
    'minimumNextBid', private.next_bid(p_auction),
    'bidCount', p_auction.bid_count,
    'reserveMet', p_auction.reserve_met,
    'buyNowPrice', case when p_auction.bid_count = 0 then p_auction.buy_now_price end,
    'endsAt', p_auction.ends_at,
    'isFinalized', p_auction.finalized_at is not null
  )
$$;

create function private.auction_json(p_auction public.auctions, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.auction_public_json(p_auction) || jsonb_build_object(
    'startPrice', p_auction.start_price,
    'bidIncrement', p_auction.bid_increment,
    'hasReserve', p_auction.reserve_price is not null,
    'startsAt', p_auction.starts_at,
    'isLeading', viewer_leads.yes,
    'myMaximum', (
      select max(maximum_amount) from public.bids
      where bidder_id = p_viewer and listing_id = p_auction.listing_id
    )
  ) || case when viewer_leads.yes
    then jsonb_build_object('minimumNextBid', p_auction.highest_max_bid + p_auction.bid_increment)
    else '{}' end
  from (select p_auction.highest_bidder_id is not distinct from p_viewer as yes) viewer_leads
$$;

create function private.listing_card_json(p_listing public.listings, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_listing.id,
    'title', p_listing.title,
    'format', p_listing.format,
    'status', p_listing.status,
    'condition', p_listing.condition,
    'price', coalesce(p_listing.price, a.current_price),
    'acceptsOffers', p_listing.accepts_offers,
    'category', private.category_json(p_listing.category_id),
    'coverImage', private.images_json(p_listing.id) -> 0,
    'seller', private.person_json(p_listing.seller_id),
    'auction', case when a.listing_id is not null then private.auction_json(a, p_viewer) end,
    'isFavorite', exists (
      select 1 from public.favorites where user_id = p_viewer and listing_id = p_listing.id
    ),
    'isMine', p_listing.seller_id = p_viewer,
    'publishedAt', p_listing.published_at,
    'createdAt', p_listing.created_at
  )
  from (select 1) one left join public.auctions a on a.listing_id = p_listing.id
$$;

create function private.listing_json(p_listing_id uuid, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.listing_card_json(l, p_viewer) || jsonb_build_object(
    'description', l.description,
    'handoffLocation', l.handoff_location,
    'images', private.images_json(l.id),
    'favoriteCount', (select count(*) from public.favorites where listing_id = l.id),
    'sellerJoinedAt', (select created_at from public.profiles where user_id = l.seller_id),
    'dealId', (
      select id from public.transactions
      where listing_id = l.id and status <> 'cancelled' and p_viewer in (seller_id, buyer_id)
    )
  )
  from public.listings l where l.id = p_listing_id
$$;

create function private.listing_summary_json(p_listing_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', id, 'title', title, 'status', status,
    'category', private.category_json(category_id),
    'coverImage', private.images_json(id) -> 0
  ) from public.listings where id = p_listing_id
$$;

create function private.can_see_listing(p_listing public.listings, p_viewer public.profiles) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    p_listing.institution_id = p_viewer.institution_id
    and (p_listing.status not in ('draft', 'removed')
      or p_listing.seller_id = p_viewer.user_id or p_viewer.role = 'admin'),
    false)
$$;

-- Loads a listing the viewer may see. Locking it first, everywhere, is what
-- keeps bids, purchases, offers and edits of one listing from colliding.
create function private.lock_listing(p_listing_id uuid, p_viewer public.profiles) returns public.listings
language plpgsql security definer set search_path = '' as $$
declare
  listing public.listings;
begin
  select * into listing from public.listings where id = p_listing_id for no key update;
  if not private.can_see_listing(listing, p_viewer) then
    perform private.fail('not_found', 'This listing is not available.');
  end if;
  return listing;
end;
$$;

create function private.lock_own_listing(p_listing_id uuid, p_viewer public.profiles) returns public.listings
language plpgsql security definer set search_path = '' as $$
declare
  listing public.listings := private.lock_listing(p_listing_id, p_viewer);
begin
  if listing.seller_id <> p_viewer.user_id then
    perform private.fail('not_allowed', 'Only the seller can do this.');
  end if;
  return listing;
end;
$$;

create function private.has_bids(p_listing_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.auctions where listing_id = p_listing_id and bid_count > 0)
$$;

create function private.notify(
  p_user_id uuid, p_kind public.notification_kind, p_listing_id uuid,
  p_deal_id uuid default null, p_offer_id uuid default null, p_amount numeric default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, listing_id, deal_id, offer_id, amount)
  values (p_user_id, p_kind, p_listing_id, p_deal_id, p_offer_id, p_amount)
$$;

create function private.decline_open_offers(p_listing_id uuid) returns void
language sql security definer set search_path = '' as $$
  with declined as (
    update public.offers set status = 'declined', responded_at = now()
    where listing_id = p_listing_id and status = 'pending'
    returning *
  )
  insert into public.notifications (user_id, kind, listing_id, offer_id, amount)
  select buyer_id, 'offer_declined', listing_id, id, amount from declined
$$;

-- The caller holds the listing's lock.
create function private.take_down(p_listing_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.listings set status = 'removed' where id = p_listing_id;
  update public.auctions set finalized_at = now() where listing_id = p_listing_id and finalized_at is null;
  perform private.decline_open_offers(p_listing_id);
end;
$$;

-- Checks that a student reserved these photos and that they still exist. The
-- lock keeps the cleanup job from taking them while they are attached.
create function private.lock_photos(p_paths text[], p_owner_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  usable integer;
begin
  select count(*) into usable from (
    select 1 from public.photo_uploads
    where storage_path = any (p_paths) and owner_id = p_owner_id and cleanup_started_at is null
    for update
  ) t;
  if usable <> cardinality(p_paths) then
    perform private.fail('invalid_input', 'One of the photos has to be uploaded again.');
  end if;
end;
$$;

-- True when a listing or a profile shows this photo.
create function private.photo_in_use(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.listing_images where storage_path = p_path)
    or exists (select 1 from public.profiles where avatar_path = p_path)
$$;

-- People.
create function public.get_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  return private.profile_json(me.user_id) || jsonb_build_object(
    'role', me.role,
    'institution', (select jsonb_build_object('id', id, 'name', name)
      from public.institutions where id = me.institution_id),
    'unreadNotifications', (select count(*) from public.notifications
      where user_id = me.user_id and read_at is null),
    'unreadConversations', (
      select count(*) from public.conversations c
      where me.user_id in (c.buyer_id, c.seller_id) and exists (
        select 1 from public.messages m
        where m.conversation_id = c.id and m.sender_id <> me.user_id
          and m.created_at > coalesce(
            case when c.buyer_id = me.user_id then c.buyer_read_at else c.seller_read_at end, '-infinity')
      )
    )
  );
end;
$$;

create function private.require_person(p_user_id uuid, p_viewer public.profiles) returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare
  person public.profiles;
begin
  select * into person from public.profiles
  where user_id = p_user_id and institution_id = p_viewer.institution_id;
  if person.user_id is null then perform private.fail('not_found', 'This person is not on your campus.'); end if;
  return person;
end;
$$;

create function public.get_profile(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_person(p_user_id, private.require_member());
  return private.profile_json(p_user_id);
end;
$$;

create function public.update_my_profile(p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  if p_changes ? 'displayName' then
    me.display_name := private.check_text(p_changes ->> 'displayName', 2, 60, 'Your name');
  end if;
  if p_changes ? 'bio' then
    me.bio := private.check_text(p_changes ->> 'bio', 0, 280, 'Your bio');
  end if;
  if p_changes ? 'avatarPath' then
    me.avatar_path := p_changes ->> 'avatarPath';
    if me.avatar_path is not null then perform private.lock_photos(array[me.avatar_path], me.user_id); end if;
  end if;
  update public.profiles set display_name = me.display_name, bio = me.bio, avatar_path = me.avatar_path
  where user_id = me.user_id;
  return public.get_me();
end;
$$;

-- Listings.
create function public.list_categories() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  return (
    select coalesce(jsonb_agg(private.category_json(id) order by sort_order, name), '[]')
    from public.categories
    where is_active and (institution_id is null or institution_id = me.institution_id)
  );
end;
$$;

create function private.check_category(p_category_id text, p_viewer public.profiles) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  found_id uuid;
begin
  select id into found_id from public.categories
  where id::text = p_category_id and is_active
    and (institution_id is null or institution_id = p_viewer.institution_id);
  if found_id is null then perform private.fail('invalid_input', 'Choose a category.'); end if;
  return found_id;
end;
$$;

-- Creates or replaces a draft's auction settings. Publishing sets the real times.
create function private.save_auction_terms(p_listing_id uuid, p_terms jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  start_price numeric := private.check_amount((p_terms ->> 'startPrice')::numeric, 'The starting price');
  increment numeric := private.check_amount((p_terms ->> 'bidIncrement')::numeric, 'The bid step');
  reserve numeric;
  buy_now numeric;
  hours numeric := (p_terms ->> 'durationHours')::numeric;
begin
  if p_terms ->> 'reservePrice' is not null then
    reserve := private.check_amount((p_terms ->> 'reservePrice')::numeric, 'The reserve price');
    if reserve < start_price then
      perform private.fail('invalid_input', 'The reserve price can''t be below the starting price.');
    end if;
  end if;
  if p_terms ->> 'buyNowPrice' is not null then
    buy_now := private.check_amount((p_terms ->> 'buyNowPrice')::numeric, 'The buy-now price');
    if buy_now <= start_price or buy_now < reserve then
      perform private.fail('invalid_input',
        'The buy-now price must be above the starting price and not below the reserve.');
    end if;
  end if;
  if hours is null or hours not between 1 and 336 then
    perform private.fail('invalid_input', 'An auction can run from 1 hour to 14 days.');
  end if;

  delete from public.auctions where listing_id = p_listing_id;
  insert into public.auctions (
    listing_id, start_price, bid_increment, reserve_price, buy_now_price, current_price,
    reserve_met, starts_at, ends_at, original_ends_at
  )
  select p_listing_id, start_price, increment, reserve, buy_now, start_price,
    reserve is null, now(), ends, ends
  from (select now() + make_interval(secs => (hours * 3600)::double precision) as ends) t;
end;
$$;

create function public.create_listing(p_listing jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  new_id uuid;
  is_auction boolean := (p_listing ->> 'format')::public.listing_format = 'auction';
begin
  if p_listing ->> 'format' is null or p_listing ->> 'condition' is null then
    perform private.fail('invalid_input', 'Choose how to sell the item and its condition.');
  end if;
  insert into public.listings (
    institution_id, seller_id, category_id, format, title, description, condition,
    price, accepts_offers, handoff_location
  ) values (
    me.institution_id, me.user_id,
    private.check_category(p_listing ->> 'categoryId', me),
    (p_listing ->> 'format')::public.listing_format,
    private.check_text(p_listing ->> 'title', 3, 100, 'The title'),
    private.check_text(p_listing ->> 'description', 10, 3000, 'The description'),
    (p_listing ->> 'condition')::public.item_condition,
    case when not is_auction then private.check_amount((p_listing ->> 'price')::numeric, 'The price') end,
    not is_auction and coalesce((p_listing ->> 'acceptsOffers')::boolean, false),
    private.check_text(p_listing ->> 'handoffLocation', 0, 120, 'The meeting place')
  ) returning id into new_id;
  if is_auction then perform private.save_auction_terms(new_id, p_listing -> 'auction'); end if;
  return private.listing_json(new_id, me.user_id);
end;
$$;

create function public.update_listing(p_listing_id uuid, p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings := private.lock_own_listing(p_listing_id, me);
begin
  if listing.status not in ('draft', 'published') then
    perform private.fail('conflict', 'This listing can''t be edited any more.');
  end if;
  if private.has_bids(listing.id) then
    perform private.fail('conflict', 'An auction with bids can''t be edited.');
  end if;

  if p_changes ? 'title' then
    listing.title := private.check_text(p_changes ->> 'title', 3, 100, 'The title');
  end if;
  if p_changes ? 'description' then
    listing.description := private.check_text(p_changes ->> 'description', 10, 3000, 'The description');
  end if;
  if p_changes ? 'condition' then
    listing.condition := (p_changes ->> 'condition')::public.item_condition;
  end if;
  if p_changes ? 'categoryId' then
    listing.category_id := private.check_category(p_changes ->> 'categoryId', me);
  end if;
  if p_changes ? 'handoffLocation' then
    listing.handoff_location := private.check_text(p_changes ->> 'handoffLocation', 0, 120, 'The meeting place');
  end if;
  if listing.format = 'fixed_price' then
    if p_changes ? 'price' then
      listing.price := private.check_amount((p_changes ->> 'price')::numeric, 'The price');
    end if;
    if p_changes ? 'acceptsOffers' then
      listing.accepts_offers := coalesce((p_changes ->> 'acceptsOffers')::boolean, false);
    end if;
  elsif p_changes ? 'auction' then
    if listing.status <> 'draft' then
      perform private.fail('conflict', 'Auction settings can''t change after publishing.');
    end if;
    perform private.save_auction_terms(listing.id, p_changes -> 'auction');
  end if;

  update public.listings set
    title = listing.title, description = listing.description, condition = listing.condition,
    category_id = listing.category_id, handoff_location = listing.handoff_location,
    price = listing.price, accepts_offers = listing.accepts_offers
  where id = listing.id;
  return private.listing_json(listing.id, me.user_id);
end;
$$;

create function public.get_my_auction_terms(p_listing_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  terms jsonb;
begin
  select jsonb_build_object(
    'startPrice', a.start_price, 'bidIncrement', a.bid_increment,
    'reservePrice', a.reserve_price, 'buyNowPrice', a.buy_now_price,
    'durationHours', trim_scale(round(extract(epoch from a.original_ends_at - a.starts_at) / 3600, 2))
  ) into terms
  from public.auctions a join public.listings l on l.id = a.listing_id
  where l.id = p_listing_id and l.seller_id = me.user_id;
  if terms is null then perform private.fail('not_found', 'This auction is not yours.'); end if;
  return terms;
end;
$$;

create function public.publish_listing(p_listing_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings := private.lock_own_listing(p_listing_id, me);
begin
  if listing.status <> 'draft' then
    perform private.fail('conflict', 'This listing is already published.');
  end if;
  update public.auctions set
    starts_at = now(),
    ends_at = now() + (original_ends_at - starts_at),
    original_ends_at = now() + (original_ends_at - starts_at)
  where listing_id = listing.id;
  update public.listings set status = 'published', published_at = now() where id = listing.id;
  return private.listing_json(listing.id, me.user_id);
end;
$$;

create function public.remove_listing(p_listing_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings := private.lock_own_listing(p_listing_id, me);
begin
  if listing.status = 'draft' then
    delete from public.listings where id = listing.id;
  elsif listing.status = 'published' and private.has_bids(listing.id) then
    perform private.fail('conflict', 'An auction with bids can''t be removed.');
  elsif listing.status in ('published', 'expired') then
    perform private.take_down(listing.id);
  else
    perform private.fail('conflict', 'A listing with a deal can''t be removed.');
  end if;
end;
$$;

create function public.get_listing(p_listing_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings;
begin
  select * into listing from public.listings where id = p_listing_id;
  if not private.can_see_listing(listing, me) then
    perform private.fail('not_found', 'This listing is not available.');
  end if;
  return private.listing_json(listing.id, me.user_id);
end;
$$;

create function public.search_listings(p_filters jsonb, p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  words text := nullif(trim(p_filters ->> 'text'), '');
  query tsquery := websearch_to_tsquery('english'::regconfig, words);
  sort text := coalesce(p_filters ->> 'sort', 'newest');
  wanted_format public.listing_format := (p_filters ->> 'format')::public.listing_format;
  wanted_conditions public.item_condition[];
  min_price numeric := (p_filters ->> 'minPrice')::numeric;
  max_price numeric := (p_filters ->> 'maxPrice')::numeric;
  entries jsonb;
begin
  if sort not in ('newest', 'price_asc', 'price_desc', 'ending_soon') then
    perform private.fail('invalid_input', 'Unknown sort order.');
  end if;
  if char_length(words) > 100 then
    perform private.fail('invalid_input', 'Search for at most 100 characters.');
  end if;
  if jsonb_typeof(p_filters -> 'conditions') = 'array' and p_filters -> 'conditions' <> '[]' then
    select array_agg(c::public.item_condition) into wanted_conditions
    from jsonb_array_elements_text(p_filters -> 'conditions') c;
  end if;

  with matches as (
    select l, l.id, case sort
      when 'price_asc' then coalesce(l.price, a.current_price)
      when 'price_desc' then -coalesce(l.price, a.current_price)
      when 'ending_soon' then extract(epoch from a.ends_at)
      else private.newest_first(l.published_at)
    end as key
    from public.listings l
    left join public.auctions a on a.listing_id = l.id
    left join public.categories c on c.id = l.category_id
    where l.institution_id = me.institution_id
      and l.status = 'published'
      -- An ended auction waits up to a minute to be finalized.
      and (a.listing_id is null or a.ends_at > now())
      and (sort <> 'ending_soon' or a.listing_id is not null)
      and (wanted_format is null or l.format = wanted_format)
      and (p_filters ->> 'categorySlug' is null or c.slug = p_filters ->> 'categorySlug')
      and (wanted_conditions is null or l.condition = any (wanted_conditions))
      and (min_price is null or coalesce(l.price, a.current_price) >= min_price)
      and (max_price is null or coalesce(l.price, a.current_price) <= max_price)
      and (words is null
        or l.search_vector @@ query
        or strpos(lower(l.title), lower(words)) > 0
        or extensions.word_similarity(words, l.title) >= 0.5)
      and not private.is_blocked(me.user_id, l.seller_id)
  ), page as (
    select * from matches m where (m.key, m.id) > (after.key, after.id)
    order by m.key, m.id limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.listing_card_json(l, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

create function public.list_my_listings(p_status public.listing_status, p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  with page as (
    select l, l.id, private.newest_first(l.created_at) as key from public.listings l
    where l.seller_id = me.user_id
      and (l.status = p_status or (p_status is null and l.status <> 'removed'))
      and (private.newest_first(l.created_at), l.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.listing_card_json(l, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

create function public.list_person_listings(p_user_id uuid, p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  perform private.require_person(p_user_id, me);
  with page as (
    select l, l.id, private.newest_first(l.published_at) as key from public.listings l
    where l.seller_id = p_user_id and l.status in ('published', 'reserved', 'sold')
      and (private.newest_first(l.published_at), l.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.listing_card_json(l, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

create function public.set_favorite(p_listing_id uuid, p_favorite boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings;
begin
  if not p_favorite then
    delete from public.favorites where user_id = me.user_id and listing_id = p_listing_id;
    return;
  end if;
  select * into listing from public.listings where id = p_listing_id;
  if not private.can_see_listing(listing, me) then
    perform private.fail('not_found', 'This listing is not available.');
  end if;
  insert into public.favorites (user_id, listing_id) values (me.user_id, listing.id)
  on conflict do nothing;
end;
$$;

create function public.list_favorites(p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  with page as (
    select l, l.id, private.newest_first(f.created_at) as key
    from public.favorites f join public.listings l on l.id = f.listing_id
    where f.user_id = me.user_id and private.can_see_listing(l, me)
      and (private.newest_first(f.created_at), l.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.listing_card_json(l, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

-- Photos.
create function public.reserve_photo_upload(p_content_type text, p_byte_size integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  path text;
begin
  if p_content_type is null or p_content_type not in ('image/webp', 'image/jpeg') then
    perform private.fail('invalid_input', 'Photos must be WebP or JPEG.');
  end if;
  if p_byte_size is null or p_byte_size not between 1 and 2097152 then
    perform private.fail('invalid_input', 'A photo can be at most 2 MB.');
  end if;
  -- One reservation at a time per student, so parallel calls can't pass the limit.
  perform pg_advisory_xact_lock(hashtextextended('photo:' || me.user_id, 0));
  if (select count(*) from public.photo_uploads
      where owner_id = me.user_id and created_at > now() - interval '24 hours') >= 60 then
    perform private.fail('rate_limited', 'You can upload 60 photos a day. Please try again tomorrow.');
  end if;
  path := format('%s/%s/%s.%s', me.institution_id, me.user_id, gen_random_uuid(),
    case p_content_type when 'image/webp' then 'webp' else 'jpg' end);
  insert into public.photo_uploads (storage_path, owner_id, content_type, byte_size)
  values (path, me.user_id, p_content_type, p_byte_size);
  return jsonb_build_object('storagePath', path, 'contentType', p_content_type, 'byteSize', p_byte_size);
end;
$$;

create function public.set_listing_images(p_listing_id uuid, p_images jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings := private.lock_own_listing(p_listing_id, me);
begin
  if listing.status not in ('draft', 'published') or private.has_bids(listing.id) then
    perform private.fail('conflict', 'This listing''s photos can''t change any more.');
  end if;
  if jsonb_typeof(p_images) is distinct from 'array' or jsonb_array_length(p_images) > 5 then
    perform private.fail('invalid_input', 'A listing can have at most 5 photos.');
  end if;
  perform private.lock_photos(
    array(select coalesce(i ->> 'storagePath', '') from jsonb_array_elements(p_images) i), me.user_id);
  delete from public.listing_images where listing_id = listing.id;
  insert into public.listing_images (listing_id, storage_path, alt_text, sort_order, width, height)
  select listing.id, i ->> 'storagePath',
    private.check_text(i ->> 'altText', 3, 180, 'The photo description'),
    n - 1, (i ->> 'width')::integer, (i ->> 'height')::integer
  from jsonb_array_elements(p_images) with ordinality as t(i, n);
  return private.listing_json(listing.id, me.user_id);
end;
$$;

-- For the cleanup job. Returned photos can't be attached any more, and are
-- returned again until marked deleted.
create function public.list_unused_photos(p_limit integer) returns table (storage_path text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  unused text[];
begin
  -- Two steps: the second one, after the locks, sees photos attached meanwhile.
  select array_agg(t.storage_path) into unused from (
    select p.storage_path from public.photo_uploads p
    where p.created_at < now() - interval '24 hours' and not private.photo_in_use(p.storage_path)
    order by p.created_at limit p_limit for update skip locked
  ) t;
  return query
    update public.photo_uploads u set cleanup_started_at = coalesce(u.cleanup_started_at, now())
    where u.storage_path = any (unused) and not private.photo_in_use(u.storage_path)
    returning u.storage_path;
end;
$$;

create function public.mark_photos_deleted(p_paths text[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.photo_uploads where storage_path = any (p_paths) and cleanup_started_at is not null
$$;
