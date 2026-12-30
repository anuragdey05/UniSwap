-- Chat, notifications, blocks and reports.

create function private.message_json(p_message public.messages) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', p_message.id, 'conversationId', p_message.conversation_id,
    'senderId', p_message.sender_id, 'body', p_message.body, 'createdAt', p_message.created_at)
$$;

create function private.conversation_json(p_conversation public.conversations, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_conversation.id,
    'listing', private.listing_summary_json(p_conversation.listing_id),
    'otherPerson', private.person_json(side.other),
    'lastMessage', (
      select jsonb_build_object('body', body, 'isMine', sender_id = p_viewer, 'createdAt', created_at)
      from public.messages where conversation_id = p_conversation.id
      order by created_at desc, id limit 1
    ),
    'unreadCount', (
      select count(*) from public.messages
      where conversation_id = p_conversation.id and sender_id <> p_viewer
        and created_at > coalesce(side.my_read, '-infinity')
    ),
    'otherReadAt', side.other_read,
    'canSend', not private.is_blocked(p_viewer, side.other),
    'updatedAt', coalesce(p_conversation.last_message_at, p_conversation.created_at)
  )
  from (
    select p_conversation.seller_id as other, p_conversation.buyer_read_at as my_read,
      p_conversation.seller_read_at as other_read
    where p_conversation.buyer_id = p_viewer
    union all
    select p_conversation.buyer_id, p_conversation.seller_read_at, p_conversation.buyer_read_at
    where p_conversation.seller_id = p_viewer
  ) side
$$;

create function private.require_conversation(p_conversation_id uuid, p_viewer_id uuid) returns public.conversations
language plpgsql stable security definer set search_path = '' as $$
declare
  conversation public.conversations;
begin
  select * into conversation from public.conversations
  where id = p_conversation_id and p_viewer_id in (buyer_id, seller_id);
  if conversation.id is null then perform private.fail('not_found', 'This conversation is not yours.'); end if;
  return conversation;
end;
$$;

create function public.start_conversation(p_listing_id uuid, p_buyer_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings;
  buyer uuid := coalesce(p_buyer_id, me.user_id);
  conversation public.conversations;
begin
  select * into listing from public.listings where id = p_listing_id;
  if not private.can_see_listing(listing, me) then
    perform private.fail('not_found', 'This listing is not available.');
  end if;
  if me.user_id not in (buyer, listing.seller_id) then
    perform private.fail('not_allowed', 'You can''t start this conversation.');
  end if;
  if buyer = listing.seller_id then
    perform private.fail('invalid_input', 'Choose a buyer to write to.');
  end if;
  select * into conversation from public.conversations where listing_id = listing.id and buyer_id = buyer;
  if conversation.id is null then
    perform private.require_unblocked(buyer, listing.seller_id);
    if buyer <> me.user_id
      and not exists (select 1 from public.offers where listing_id = listing.id and buyer_id = buyer)
      and not exists (select 1 from public.bids where listing_id = listing.id and bidder_id = buyer)
      and not exists (select 1 from public.transactions where listing_id = listing.id and buyer_id = buyer) then
      perform private.fail('not_allowed', 'You can write first only to people who made an offer, a bid or a deal.');
    end if;
    perform private.enforce_rate_limit('start_conversation', 30, interval '1 hour');
    insert into public.conversations (listing_id, buyer_id, seller_id)
    values (listing.id, buyer, listing.seller_id) on conflict do nothing;
    select * into conversation from public.conversations where listing_id = listing.id and buyer_id = buyer;
  end if;
  return private.conversation_json(conversation, me.user_id);
end;
$$;

create function public.get_conversation(p_conversation_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  return private.conversation_json(private.require_conversation(p_conversation_id, me.user_id), me.user_id);
end;
$$;

create function public.list_conversations(p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  with page as (
    select c, c.id, private.newest_first(c.last_message_at) as key from public.conversations c
    where (c.buyer_id = me.user_id or c.seller_id = me.user_id) and c.last_message_at is not null
      and (private.newest_first(c.last_message_at), c.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.conversation_json(c, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

create function public.list_messages(p_conversation_id uuid, p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  perform private.require_conversation(p_conversation_id, me.user_id);
  with page as (
    select m, m.id, private.newest_first(m.created_at) as key from public.messages m
    where m.conversation_id = p_conversation_id
      and (private.newest_first(m.created_at), m.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.message_json(m)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

create function public.send_message(p_conversation_id uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  conversation public.conversations := private.require_conversation(p_conversation_id, me.user_id);
  message public.messages;
begin
  perform private.require_unblocked(conversation.buyer_id, conversation.seller_id);
  p_body := private.check_text(p_body, 1, 2000, 'The message');
  perform private.enforce_rate_limit('send_message', 30, interval '1 minute');
  -- A day of messages from one student has to stay small on the free database.
  perform private.enforce_rate_limit('send_message_daily', 500, interval '1 day');
  -- Locked first, so that messages are stamped in the order they are saved.
  perform 1 from public.conversations where id = conversation.id for no key update;
  insert into public.messages (conversation_id, sender_id, body)
  values (conversation.id, me.user_id, p_body) returning * into message;
  update public.conversations set
    last_message_at = message.created_at,
    buyer_read_at = case when buyer_id = me.user_id then message.created_at else buyer_read_at end,
    seller_read_at = case when seller_id = me.user_id then message.created_at else seller_read_at end
  where id = conversation.id;
  return private.message_json(message);
end;
$$;

create function public.mark_conversation_read(p_conversation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  perform private.require_conversation(p_conversation_id, me.user_id);
  perform 1 from public.conversations where id = p_conversation_id for no key update;
  update public.conversations set
    buyer_read_at = case when buyer_id = me.user_id then clock_timestamp() else buyer_read_at end,
    seller_read_at = case when seller_id = me.user_id then clock_timestamp() else seller_read_at end
  where id = p_conversation_id;
end;
$$;

-- Notifications.
create function private.notification_json(p_notification public.notifications) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_notification.id,
    'kind', p_notification.kind,
    'listing', (select jsonb_build_object('id', id, 'title', title)
      from public.listings where id = p_notification.listing_id),
    'dealId', p_notification.deal_id,
    'offerId', p_notification.offer_id,
    'amount', p_notification.amount,
    'isRead', p_notification.read_at is not null,
    'createdAt', p_notification.created_at)
$$;

create function public.list_notifications(p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  with page as (
    select n, n.id, private.newest_first(n.created_at) as key from public.notifications n
    where n.user_id = me.user_id
      and (private.newest_first(n.created_at), n.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.notification_json(n)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

create function public.mark_notifications_read(p_ids uuid[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  update public.notifications set read_at = now()
  where user_id = me.user_id and read_at is null and (p_ids is null or id = any (p_ids));
end;
$$;

-- Blocks.
create function public.set_blocked(p_user_id uuid, p_blocked boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  if p_user_id = me.user_id then perform private.fail('invalid_input', 'You can''t block yourself.'); end if;
  if not p_blocked then
    delete from public.user_blocks where blocker_id = me.user_id and blocked_id = p_user_id;
    return;
  end if;
  perform private.require_person(p_user_id, me);
  perform private.enforce_rate_limit('block_person', 30, interval '1 hour');
  insert into public.user_blocks (blocker_id, blocked_id) values (me.user_id, p_user_id)
  on conflict do nothing;
end;
$$;

create function public.list_blocked() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
begin
  return (
    select coalesce(jsonb_agg(private.person_json(blocked_id) order by created_at desc), '[]')
    from public.user_blocks where blocker_id = me.user_id
  );
end;
$$;

-- Reports.
-- An admin never learns who reported them, or what they wrote.
create function private.report_json(p_report public.reports, p_viewer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_report.id, 'reason', p_report.reason, 'status', p_report.status,
    'details', case when p_report.person_id is distinct from p_viewer then p_report.details end,
    'reporter', case when p_report.person_id is distinct from p_viewer
      then private.person_json(p_report.reporter_id) end,
    'listing', private.listing_summary_json(p_report.listing_id),
    'person', private.person_json(p_report.person_id),
    'dealId', p_report.deal_id, 'createdAt', p_report.created_at)
$$;

create function public.submit_report(p_target jsonb, p_reason public.report_reason, p_details text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_member();
  listing public.listings;
  deal public.transactions;
  person uuid;
begin
  if p_target ->> 'listingId' is not null then
    select * into listing from public.listings where id = (p_target ->> 'listingId')::uuid;
    if not private.can_see_listing(listing, me) then
      perform private.fail('not_found', 'This listing is not available.');
    end if;
    person := listing.seller_id;
  elsif p_target ->> 'userId' is not null then
    person := (private.require_person((p_target ->> 'userId')::uuid, me)).user_id;
  elsif p_target ->> 'dealId' is not null then
    deal := private.lock_deal((p_target ->> 'dealId')::uuid, me.user_id);
    listing.id := deal.listing_id;
    person := case when me.user_id = deal.buyer_id then deal.seller_id else deal.buyer_id end;
  else
    perform private.fail('invalid_input', 'Choose what to report.');
  end if;
  if person = me.user_id then perform private.fail('invalid_input', 'You can''t report yourself.'); end if;
  if p_reason is null then perform private.fail('invalid_input', 'Choose a reason.'); end if;
  perform private.enforce_rate_limit('submit_report', 10, interval '1 day');

  insert into public.reports (institution_id, reporter_id, listing_id, person_id, deal_id, reason, details)
  values (me.institution_id, me.user_id, listing.id, person, deal.id, p_reason,
    private.check_text(p_details, 0, 1000, 'The details'))
  on conflict do nothing;
  if not found then perform private.fail('conflict', 'You already reported this. An admin will look at it.'); end if;
  if deal.status = 'pending_handoff' then
    update public.transactions set status = 'disputed' where id = deal.id;
  end if;
end;
$$;

create function public.list_reports(p_status public.report_status, p_cursor text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  page_size integer := private.check_limit(p_limit);
  after record := private.read_cursor(p_cursor);
  entries jsonb;
begin
  with page as (
    select r, r.id, private.newest_first(r.created_at) as key from public.reports r
    where r.institution_id = me.institution_id and r.status = p_status
      and (private.newest_first(r.created_at), r.id) > (after.key, after.id)
    order by 3, 2 limit page_size + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', key, 'id', id, 'item', private.report_json(r, me.user_id)
  ) order by key, id), '[]') into entries from page;
  return private.make_page(entries, page_size);
end;
$$;

-- Suspends someone and clears what they leave behind: listings, offers and
-- deals. Deals where someone confirmed the handoff stay open, because the item
-- may have changed hands, unless it is the deal being decided (p_deal_id).
create function private.suspend_person(p_user_id uuid, p_deal_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  listing public.listings;
  deal public.transactions;
begin
  -- First, so that void_deal keeps this person's items off the market.
  update public.profiles set status = 'suspended' where user_id = p_user_id;
  for listing in
    select * from public.listings l
    where (l.seller_id = p_user_id and l.status = 'published')
      or exists (select 1 from public.offers
        where listing_id = l.id and buyer_id = p_user_id and status = 'pending')
      or exists (select 1 from public.transactions
        where listing_id = l.id and p_user_id in (buyer_id, seller_id)
          and status in ('pending_handoff', 'disputed'))
    order by id for no key update
  loop
    if listing.seller_id = p_user_id and listing.status = 'published' then
      perform private.take_down(listing.id);
    end if;
    update public.offers set status = 'withdrawn', responded_at = now()
    where listing_id = listing.id and buyer_id = p_user_id and status = 'pending';

    select * into deal from public.transactions
    where listing_id = listing.id and p_user_id in (buyer_id, seller_id)
      and status in ('pending_handoff', 'disputed') for no key update;
    if deal.id = p_deal_id or (deal.id is not null and not exists (
      select 1 from public.handoff_confirmations where transaction_id = deal.id
    )) then
      perform private.void_deal(deal, 'Cancelled because an account was suspended.');
      -- Nothing is left to decide in reports about this deal.
      update public.reports set status = 'resolved', resolved_by = (select auth.uid()), resolved_at = now()
      where deal_id = deal.id and status = 'open';
    end if;
  end loop;
end;
$$;

create function public.resolve_report(p_report_id uuid, p_decision text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles := private.require_admin();
  report public.reports;
  listing public.listings;
  deal public.transactions;
  person public.profiles;
begin
  select * into report from public.reports
  where id = p_report_id and institution_id = me.institution_id for update;
  if report.id is null then perform private.fail('not_found', 'This report does not exist.'); end if;
  if report.status <> 'open' then perform private.fail('conflict', 'This report is already closed.'); end if;
  -- A deal report always involves the reporter and names the other side.
  if me.user_id in (report.reporter_id, report.person_id) then
    perform private.fail('not_allowed', 'Another admin has to decide a report that involves you.');
  end if;
  -- Suspending locks every listing it touches itself, in order.
  if p_decision is distinct from 'suspend_person' then
    select * into listing from public.listings where id = report.listing_id for no key update;
    select * into deal from public.transactions where id = report.deal_id for no key update;
  end if;

  if p_decision in ('complete_deal', 'cancel_deal') then
    if deal.status is distinct from 'disputed' then
      perform private.fail('conflict', 'There is no disputed deal to decide.');
    elsif p_decision = 'complete_deal' then
      perform private.complete_deal(deal);
    else
      perform private.void_deal(deal, 'Cancelled by an admin after a report.');
    end if;
  elsif p_decision = 'remove_listing' then
    if listing.status is null or listing.status not in ('published', 'expired') then
      perform private.fail('conflict', 'This listing is not on sale. Decide its deal first.');
    end if;
    perform private.take_down(listing.id);
    perform private.notify(listing.seller_id, 'listing_removed', listing.id);
  elsif p_decision = 'suspend_person' then
    select * into person from public.profiles where user_id = report.person_id;
    if person.role = 'admin' then
      perform private.fail('not_allowed', 'An admin can''t be suspended from a report.');
    end if;
    perform private.suspend_person(person.user_id, report.deal_id);
  elsif p_decision is distinct from 'dismiss' then
    perform private.fail('invalid_input', 'Unknown decision.');
  end if;

  -- A dispute that was not decided goes back to waiting for the handoff.
  if deal.status = 'disputed' and p_decision not in ('complete_deal', 'cancel_deal') then
    update public.transactions set status = 'pending_handoff' where id = deal.id;
  end if;
  update public.reports set
    status = case p_decision when 'dismiss' then 'dismissed' else 'resolved' end::public.report_status,
    resolved_by = me.user_id, resolved_at = now()
  where id = report.id returning * into report;
  return private.report_json(report, me.user_id);
end;
$$;
