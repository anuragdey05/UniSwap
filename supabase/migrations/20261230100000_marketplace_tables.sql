-- Tables behind chat, notifications, reviews, reports, blocks and photo
-- uploads. Clients get no direct access to any of them: every read and write
-- goes through the functions in the next migrations.

create extension if not exists pg_trgm with schema extensions;

create type public.notification_kind as enum (
  'outbid', 'auction_won', 'auction_sold', 'auction_unsold',
  'offer_received', 'offer_countered', 'offer_accepted', 'offer_declined',
  'listing_bought', 'listing_removed', 'handoff_confirmed',
  'deal_completed', 'deal_cancelled', 'review_received'
);
create type public.report_reason as enum (
  'prohibited_item', 'scam', 'harassment', 'no_show', 'misleading', 'other'
);
create type public.report_status as enum ('open', 'resolved', 'dismissed');

-- Pictures come only from our own photo storage; an outside address could track viewers.
alter table public.profiles rename column avatar_url to avatar_path;

-- Search.
alter table public.listings add column search_vector tsvector generated always as (
  setweight(to_tsvector('english'::regconfig, title), 'A') ||
  setweight(to_tsvector('english'::regconfig, description), 'B')
) stored;
create index listings_search_vector_idx on public.listings using gin (search_vector);

-- Offers: either side can make one, and a buyer has one open offer per listing.
alter table public.offers add column made_by uuid references public.profiles(user_id);
update public.offers set made_by = buyer_id;
alter table public.offers alter column made_by set not null;
create unique index offers_one_open_idx on public.offers(listing_id, buyer_id) where status = 'pending';
create index offers_expiry_idx on public.offers(expires_at) where status = 'pending';

-- A listing can be sold again after its deal is cancelled.
alter table public.transactions drop constraint transactions_listing_id_key;
create unique index transactions_one_active_idx on public.transactions(listing_id) where status <> 'cancelled';

drop index public.bids_bidder_id_idx;
create index bids_bidder_listing_idx on public.bids(bidder_id, listing_id);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  buyer_id uuid not null references public.profiles(user_id) on delete cascade,
  seller_id uuid not null references public.profiles(user_id) on delete cascade,
  buyer_read_at timestamptz,
  seller_read_at timestamptz,
  -- Null until the first message; empty conversations stay out of the inbox.
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  unique (listing_id, buyer_id),
  check (buyer_id <> seller_id)
);
create index conversations_buyer_idx on public.conversations(buyer_id, last_message_at desc);
create index conversations_seller_idx on public.conversations(seller_id, last_message_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default clock_timestamp()
);
create index messages_conversation_idx on public.messages(conversation_id, created_at desc, id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  kind public.notification_kind not null,
  listing_id uuid references public.listings(id) on delete cascade,
  deal_id uuid references public.transactions(id) on delete cascade,
  offer_id uuid references public.offers(id) on delete cascade,
  amount numeric(12, 2),
  read_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);
create index notifications_unread_idx on public.notifications(user_id) where read_at is null;
create index notifications_listing_idx on public.notifications(listing_id);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.transactions(id) on delete cascade,
  author_id uuid not null references public.profiles(user_id) on delete cascade,
  subject_id uuid not null references public.profiles(user_id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  unique (deal_id, author_id),
  check (author_id <> subject_id)
);
create index reviews_subject_idx on public.reviews(subject_id, created_at desc);

create table public.user_blocks (
  blocker_id uuid not null references public.profiles(user_id) on delete cascade,
  blocked_id uuid not null references public.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_idx on public.user_blocks(blocked_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id),
  reporter_id uuid not null references public.profiles(user_id) on delete cascade,
  -- What was reported. A deal report also names the other person.
  listing_id uuid references public.listings(id) on delete cascade,
  person_id uuid references public.profiles(user_id) on delete cascade,
  deal_id uuid references public.transactions(id) on delete cascade,
  reason public.report_reason not null,
  details text check (char_length(details) <= 1000),
  status public.report_status not null default 'open',
  resolved_by uuid references public.profiles(user_id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (listing_id is not null or person_id is not null)
);
create unique index reports_one_open_idx
  on public.reports(reporter_id, listing_id, person_id, deal_id) nulls not distinct where status = 'open';
create index reports_queue_idx on public.reports(institution_id, status, created_at desc);

create table public.photo_uploads (
  storage_path text primary key,
  owner_id uuid references public.profiles(user_id) on delete set null,
  content_type text not null check (content_type in ('image/webp', 'image/jpeg')),
  byte_size integer not null check (byte_size between 1 and 2097152),
  created_at timestamptz not null default now(),
  -- Set when handed to the cleanup job. From then on it can't be attached.
  cleanup_started_at timestamptz
);
create index photo_uploads_owner_idx on public.photo_uploads(owner_id, created_at desc);
create unique index profiles_avatar_path_idx on public.profiles(avatar_path);
create index photo_uploads_created_idx on public.photo_uploads(created_at);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.reviews enable row level security;
alter table public.user_blocks enable row level security;
alter table public.reports enable row level security;
alter table public.photo_uploads enable row level security;
revoke all on public.conversations, public.messages, public.notifications, public.reviews,
  public.user_blocks, public.reports, public.photo_uploads from anon, authenticated;
