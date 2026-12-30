-- Run ONLY against the disposable PostgreSQL container created by the local runner.
-- Server-side schema smoke test; Supabase Auth is represented by a minimal local stub.
\set ON_ERROR_STOP on
create schema auth;
create table auth.users(id uuid primary key);
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
insert into auth.users values ('11111111-1111-4111-8111-111111111111');
\i /tmp/cdb-ecosystem.sql
-- Reapply to check additive migration is idempotent on a disposable DB.
\i /tmp/cdb-ecosystem.sql
begin;
do $$
declare t text; p uuid; o uuid; l uuid; total integer;
begin
  foreach t in array array['cdb_partners','cdb_partner_offers','cdb_partner_sales','cdb_partner_adjustments','cdb_license_offers','cdb_license_entitlements'] loop
    if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then raise exception 'RLS missing for %',t;end if;
    if has_table_privilege('anon','public.'||t,'SELECT') or has_table_privilege('authenticated','public.'||t,'SELECT') or has_table_privilege('authenticated','public.'||t,'INSERT') then raise exception 'Client privilege leaked on %',t;end if;
    if not has_table_privilege('service_role','public.'||t,'SELECT') then raise exception 'Server role missing grant on %',t;end if;
  end loop;
  insert into public.cdb_partners(auth_user_id,code,contact_email,terms_version,accepted_at,status) values('11111111-1111-4111-8111-111111111111','localTestPartner123','partner@example.test','local-v1',now(),'active') returning id into p;
  begin
    insert into public.cdb_partners(code,contact_email,status) values('localNoTermsPartner','pending@example.test','active');
    raise exception 'Active without terms accepted';
  exception when check_violation then null;end;
  begin
    insert into public.cdb_partners(code,contact_email) values('localTestPartner123','duplicate@example.test');
    raise exception 'Duplicate partner code accepted';
  exception when unique_violation then null;end;
  insert into public.cdb_partner_offers(product_id,locale,payment_link_id,payment_link_url,mode) values('sandbox-guide','fr','plink_local1','https://buy.stripe.com/test_sandbox','test') returning id into o;
  if exists(select 1 from public.cdb_partner_offers where id=o and enabled) then raise exception 'Offer enabled by default';end if;
  insert into public.cdb_partner_sales(stripe_session_id,partner_id,offer_id,payment_intent_id,currency,amount_ex_tax_cents,mode,sold_at,eligible_after) values('cs_test_local',p,o,'pi_test_local','eur',1000,'test',now(),now()+interval '30 days');
  begin
    insert into public.cdb_partner_sales(stripe_session_id,partner_id,offer_id,payment_intent_id,currency,amount_ex_tax_cents,mode,sold_at,eligible_after) values('cs_test_local',p,o,'pi_test_local','eur',1000,'test',now(),now());
    raise exception 'Duplicate Checkout Session accepted';
  exception when unique_violation then null;end;
  begin
    update public.cdb_partner_sales set status='validated' where stripe_session_id='cs_test_local';
    raise exception 'Validation without reconciliation fields accepted';
  exception when check_violation then null;end;
  update public.cdb_partner_sales set status='validated',validated_at=now(),commission_rate=20,commission_cents=200 where stripe_session_id='cs_test_local';
  begin
    update public.cdb_partner_sales set status='paid' where stripe_session_id='cs_test_local';
    raise exception 'Paid without reference accepted';
  exception when check_violation then null;end;
  update public.cdb_partner_sales set status='paid',payout_reference='local-only' where stripe_session_id='cs_test_local';
  update public.cdb_partner_sales set status='review_required' where stripe_session_id='cs_test_local';
  if not exists(select 1 from public.cdb_partner_sales where stripe_session_id='cs_test_local' and status='review_required' and payout_reference='local-only') then raise exception 'Payout reference lost';end if;
  insert into public.cdb_license_offers(product_id,license_type,terms_version,terms_asset_key,price_cents) values('sandbox-guide','plr','local-v1','sandbox/terms.pdf',9999) returning id into l;
  begin
    update public.cdb_license_offers set enabled=true where id=l;
    raise exception 'Unreviewed licence enabled';
  exception when check_violation then null;end;
  update public.cdb_license_offers set rights_review_status='approved',reviewed_at=now(),enabled=true where id=l;
  select count(*) into total from public.cdb_license_entitlements;
  if total<>0 then raise exception 'Unexpected seeded entitlement';end if;
  raise notice 'PASS: RLS, client privileges, terms, unique ids, defaults, validation, payout reference, and licence approval gates.';
end $$;
rollback;
