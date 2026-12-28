-- Additive, review in an isolated Supabase environment before running in production.
-- No seed offers, users, purchases or rights: everything starts disabled.
begin;
create table if not exists public.cdb_partners (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  code text unique not null check (code ~ '^[A-Za-z0-9_-]{16,48}$'),
  contact_email text not null,
  status text not null default 'pending' check (status in ('pending','active','suspended')),
  terms_version text,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'active' or (terms_version is not null and accepted_at is not null))
);
create table if not exists public.cdb_partner_offers (
  id uuid primary key default gen_random_uuid(),
  product_id text not null,
  locale text not null check (locale in ('fr','en')),
  payment_link_id text not null unique check (payment_link_id ~ '^plink_[A-Za-z0-9]+$'),
  payment_link_url text not null check (payment_link_url ~ '^https://buy[.]stripe[.]com/'),
  mode text not null check (mode in ('test','live')),
  enabled boolean not null default false,
  unique (product_id,locale,mode)
);
create table if not exists public.cdb_partner_sales (
  stripe_session_id text primary key,
  partner_id uuid not null references public.cdb_partners(id),
  offer_id uuid not null references public.cdb_partner_offers(id),
  payment_intent_id text not null,
  currency text not null check (currency='eur'),
  amount_ex_tax_cents integer not null check (amount_ex_tax_cents > 0),
  mode text not null check (mode in ('test','live')),
  status text not null default 'pending' check (status in ('pending','validated','review_required','rejected','paid')),
  sold_at timestamptz not null,
  eligible_after timestamptz not null,
  validated_at timestamptz,
  commission_rate integer check (commission_rate in (20,30,40)),
  commission_cents integer check (commission_cents >= 0),
  payout_reference text,
  created_at timestamptz not null default now(),
  check (status not in ('validated','paid') or (validated_at is not null and commission_rate is not null and commission_cents is not null)),
  check (status <> 'paid' or payout_reference is not null)
);
create index if not exists cdb_partner_sales_partner_month_idx on public.cdb_partner_sales(partner_id,sold_at);
create index if not exists cdb_partner_sales_payment_idx on public.cdb_partner_sales(payment_intent_id);
create table if not exists public.cdb_partner_adjustments (
  event_id text primary key,
  payment_intent_id text not null,
  mode text not null check (mode in ('test','live')),
  event_type text not null,
  created_at timestamptz not null default now()
);
create index if not exists cdb_partner_adjustments_payment_idx on public.cdb_partner_adjustments(payment_intent_id, mode);
create table if not exists public.cdb_license_offers (
  id uuid primary key default gen_random_uuid(),
  product_id text not null,
  license_type text not null check (license_type in ('personal','commercial','rr','mrr','plr')),
  terms_version text not null,
  terms_asset_key text not null,
  rights_review_status text not null default 'pending' check (rights_review_status in ('pending','approved','rejected')),
  reviewed_at timestamptz,
  currency text not null default 'eur',
  price_cents integer not null check (price_cents >= 0),
  enabled boolean not null default false,
  unique(product_id,license_type,terms_version),
  check (not enabled or (rights_review_status='approved' and reviewed_at is not null))
);
create table if not exists public.cdb_license_entitlements (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.cdb_license_offers(id),
  stripe_session_id text not null,
  purchaser_id uuid references auth.users(id) on delete set null,
  terms_version text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique(offer_id,stripe_session_id)
);
-- All data is server-only. Clients never receive service role keys.
alter table public.cdb_partners enable row level security;
alter table public.cdb_partner_offers enable row level security;
alter table public.cdb_partner_sales enable row level security;
alter table public.cdb_partner_adjustments enable row level security;
alter table public.cdb_license_offers enable row level security;
alter table public.cdb_license_entitlements enable row level security;
revoke all on public.cdb_partners, public.cdb_partner_offers, public.cdb_partner_sales, public.cdb_partner_adjustments, public.cdb_license_offers, public.cdb_license_entitlements from public, anon, authenticated;
grant select,insert,update,delete on public.cdb_partners, public.cdb_partner_offers, public.cdb_partner_sales, public.cdb_partner_adjustments, public.cdb_license_offers, public.cdb_license_entitlements to service_role;
commit;
