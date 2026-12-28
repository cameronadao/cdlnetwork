import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import { getMode, checkoutLink, verifySignature, eligibleSale, tierRate, commissionPreview } from '../netlify/functions/_shared/cdb-partners.mjs';
import partnerLink from '../netlify/functions/cdb-partner-link.mjs';
import webhook from '../netlify/functions/cdb-partner-webhook.mjs';
const code='abcdefghijklmnop';
test('no programme enabled by default; live disabled outside production',()=>{
  assert.equal(getMode({}),null);assert.equal(getMode({CDB_PARTNERS_MODE:'live',CONTEXT:'deploy-preview'}),null);
  assert.equal(getMode({CDB_PARTNERS_MODE:'live',CONTEXT:'production'}),'live');
});
test('checkout is Stripe-only, references are opaque, mode enforced',()=>{
  const url=checkoutLink('https://buy.stripe.com/test_example?utm_source=abc',code,'test');
  assert.equal(new URL(url).searchParams.get('client_reference_id'),'cdbp_'+code);
  assert.throws(()=>checkoutLink('https://example.com/',code,'live'));assert.throws(()=>checkoutLink('https://buy.stripe.com/example',code,'test'));assert.throws(()=>checkoutLink('https://buy.stripe.com/test_example',code,'live'));assert.throws(()=>checkoutLink('https://buy.stripe.com/example','bad','live'));
});
test('signature validation rejects invalid body and stale timestamp',()=>{
  const stamp=1000,raw='{"id":"evt_1"}',secret='test';
  const sig=createHmac('sha256',secret).update(stamp+'.'+raw).digest('hex');
  assert.equal(verifySignature(raw,'t='+stamp+',v1='+sig,secret,stamp),true);
  assert.equal(verifySignature(raw+'!','t='+stamp+',v1='+sig,secret,stamp),false);
  assert.equal(verifySignature(raw,'t='+stamp+',v1='+sig,secret,stamp+301),false);
});
test('only paid, eligible, non-self referral EUR transactions with known tax',()=>{
  const p={code,status:'active',contact_email:'partner@example.com'};
  const s={client_reference_id:'cdbp_'+code,payment_status:'paid',currency:'eur',payment_intent:'pi_test',payment_link:'plink_test',customer_details:{email:'other@example.com'},amount_total:1200,total_details:{amount_tax:200}};
  assert.equal(eligibleSale(s,p),1000);
  for(const change of [{payment_status:'unpaid'},{currency:'usd'},{total_details:{}},{customer_details:{email:'PARTNER@example.com'}},{client_reference_id:'other'}]) assert.equal(eligibleSale({...s,...change},p),null);
  assert.equal(eligibleSale(s,{...p,status:'suspended'}),null);
});
test('tier thresholds and no payment for pending/rejected/test records',()=>{
  assert.deepEqual([0,1,9,10,29,30].map(tierRate),[0,20,20,30,30,40]);
  const sales=Array.from({length:10},()=>({status:'validated',mode:'live',amount_ex_tax_cents:1000}));
  sales.push({status:'pending',mode:'live',amount_ex_tax_cents:9000},{status:'validated',mode:'test',amount_ex_tax_cents:9000});
  assert.deepEqual(commissionPreview(sales),{count:10,rate:30,totalCents:3000});
});
test('public pages have bilingual content and programme explicitly not open',async()=>{
  for(const page of ['ecosystem','academy','licensing','partners']){
    const html=await readFile(page+'.html','utf8');
    assert.match(html,/data-home-lang="fr"/);assert.match(html,/data-home-lang="en"/);assert.match(html,/class="eco-main"/);
  }
  const data=JSON.parse(await readFile('data/cdb-ecosystem.json','utf8'));
  assert.equal(data.modules.length,15);assert.equal(data.licenses.length,5);assert.equal(data.status,'prelaunch');
  const routes=await readFile('scripts/locale-routes.mjs','utf8');
  for(const page of ['ecosystem','academy','licensing','partners']) assert.ok(routes.includes("['"+page+".html'"));
});
test('disabled endpoints reject requests rather than contacting Stripe or DB',async()=>{
  const previous=process.env.CDB_PARTNERS_MODE;delete process.env.CDB_PARTNERS_MODE;
  try {
    assert.equal((await partnerLink(new Request('https://example.test/api/cdb-partner-link'))).status,503);
    assert.equal((await webhook(new Request('https://example.test/api/cdb-partner-webhook',{method:'POST'}))).status,503);
  } finally { if(previous!==undefined) process.env.CDB_PARTNERS_MODE=previous; }
});
test('migration guarded by RLS and no enabled seed offers',async()=>{
  const sql=await readFile('supabase/cdb-ecosystem.sql','utf8');
  for(const tab of ['cdb_partners','cdb_partner_offers','cdb_partner_sales','cdb_partner_adjustments','cdb_license_offers','cdb_license_entitlements']) assert.ok(sql.includes('alter table public.'+tab+' enable row level security;'));
  assert.match(sql,/from public, anon, authenticated/);assert.doesNotMatch(sql,/INSERT INTO/i);
});
