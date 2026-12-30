-- Live updates: private Realtime Broadcast channels fed by triggers.
-- Topics and payloads are described in lib/backend/types.ts.

create function private.broadcast_auction() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(private.auction_public_json(new), 'auction_updated', 'listing:' || new.listing_id, true);
  return null;
end;
$$;
create trigger broadcast_auction after update on public.auctions for each row
when ((old.current_price, old.bid_count, old.reserve_met, old.ends_at, old.finalized_at)
  is distinct from (new.current_price, new.bid_count, new.reserve_met, new.ends_at, new.finalized_at))
execute function private.broadcast_auction();

create function private.broadcast_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('status', new.status), 'listing_updated', 'listing:' || new.id, true);
  return null;
end;
$$;
create trigger broadcast_listing after update on public.listings for each row
when (old.status is distinct from new.status)
execute function private.broadcast_listing();

create function private.broadcast_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
begin
  select case when buyer_id = new.sender_id then seller_id else buyer_id end into recipient
  from public.conversations where id = new.conversation_id;
  perform realtime.send(private.message_json(new), 'message_created', 'conversation:' || new.conversation_id, true);
  perform realtime.send(jsonb_build_object('conversationId', new.conversation_id),
    'message_received', 'user:' || recipient, true);
  return null;
end;
$$;
create trigger broadcast_message after insert on public.messages for each row
execute function private.broadcast_message();

create function private.broadcast_read() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  by_buyer boolean := old.buyer_read_at is distinct from new.buyer_read_at;
begin
  perform realtime.send(jsonb_build_object(
    'readerId', case when by_buyer then new.buyer_id else new.seller_id end,
    'readAt', case when by_buyer then new.buyer_read_at else new.seller_read_at end
  ), 'conversation_read', 'conversation:' || new.id, true);
  return null;
end;
$$;
-- Sending a message also marks it read for the sender; that needs no event.
create trigger broadcast_read after update on public.conversations for each row
when (old.last_message_at is not distinct from new.last_message_at
  and (old.buyer_read_at, old.seller_read_at) is distinct from (new.buyer_read_at, new.seller_read_at))
execute function private.broadcast_read();

create function private.broadcast_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(private.notification_json(new), 'notification_created', 'user:' || new.user_id, true);
  return null;
end;
$$;
create trigger broadcast_notification after insert on public.notifications for each row
execute function private.broadcast_notification();

-- Who may listen. Nobody may send: there is no insert policy.
create function private.can_listen(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles;
  target uuid;
begin
  if p_topic is null
    or p_topic !~ '^(listing|conversation|user):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;
  target := split_part(p_topic, ':', 2)::uuid;
  select * into me from public.profiles where user_id = (select auth.uid()) and status = 'active';
  if me.user_id is null then return false; end if;
  return case split_part(p_topic, ':', 1)
    when 'user' then target = me.user_id
    when 'conversation' then exists (
      select 1 from public.conversations where id = target and me.user_id in (buyer_id, seller_id))
    else exists (
      select 1 from public.listings l where l.id = target and private.can_see_listing(l, me))
  end;
end;
$$;

create policy "members listen to their channels"
on realtime.messages for select to authenticated
using (extension = 'broadcast' and (select private.can_listen((select realtime.topic()))));

-- Housekeeping keeps the free database small.
create function private.run_housekeeping() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.offers set status = 'expired' where status = 'pending' and expires_at <= now();
  delete from public.notifications where created_at < now() - interval '90 days';
  -- Frees the photos of removed listings for the cleanup job.
  delete from public.listing_images i using public.listings l
  where l.id = i.listing_id and l.status = 'removed' and l.updated_at < now() - interval '30 days';
end;
$$;
select cron.schedule('marketplace-housekeeping', '*/10 * * * *', 'select private.run_housekeeping()');

-- Access. Everything is closed, then the app's functions are opened by name.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.current_institution_id(), private.is_admin(), private.can_listen(text)
  to authenticated;

do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'get_me', 'get_profile', 'update_my_profile', 'list_reviews', 'set_blocked', 'list_blocked',
      'list_categories', 'search_listings', 'get_listing', 'list_my_listings', 'list_person_listings',
      'create_listing', 'update_listing', 'get_my_auction_terms', 'reserve_photo_upload',
      'set_listing_images', 'publish_listing', 'remove_listing', 'set_favorite', 'list_favorites',
      'place_bid', 'list_my_bids', 'buy_now', 'make_offer', 'answer_offer', 'withdraw_offer', 'list_offers',
      'list_deals', 'get_deal', 'confirm_handoff', 'cancel_deal', 'submit_review',
      'start_conversation', 'get_conversation', 'list_conversations', 'list_messages', 'send_message',
      'mark_conversation_read', 'list_notifications', 'mark_notifications_read',
      'submit_report', 'list_reports', 'resolve_report'
    )
  loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

-- Only the server's cleanup job, with the service key, may call these.
revoke execute on function public.list_unused_photos(integer), public.mark_photos_deleted(text[])
  from public, anon, authenticated;
grant execute on function public.list_unused_photos(integer), public.mark_photos_deleted(text[]) to service_role;
