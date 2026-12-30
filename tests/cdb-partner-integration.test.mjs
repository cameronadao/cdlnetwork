// Isolated integration simulation. No external API or payment is contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import webhook from '../netlify/functions/cdb-partner-webhook.mjs';
import link from '../netlify/functions/cdb-partner-link.mjs';
import { makeHandler } from '../netlify/functions/cdb-partner-dashboard.mjs';
const secret='local-test-secret',code='cdbTestPartner123456',uid='11111111-1111-1111-1111-111111111111';
const partner={id:'partner-1',code,status:'active',contact_email:'affiliate@example.test'};
const offer={id:'offer-1',payment_link_id:'plink_test1',payment_link_url:'https://buy.stripe.com/test_sample'};
const session={id:'cs_test1',client_reference_id:'cdbp_'+code,payment_status:'paid',currency:'eur',payment_intent:'pi_test1',payment_link:offer.payment_link_id,customer_details:{email:'customer@example.test'},amount_total:1200,total_details:{amount_tax:200}};
const wrap=(object, type='checkout.session.completed', id='evt_local_1',livemode=false)=>({id,type,livemode,created:Math.floor(Date.now()/1000),data:{object}});
function signed(event,valid=true){const raw=JSON.stringify(event),t=Math.floor(Date.now()/1000),sig=createHmac('sha256',valid?secret:'wrong').update(t+'.'+raw).digest('hex');return new Request('https://preview.example.test/api/cdb-partner-webhook',{method:'POST',headers:{'stripe-signature':`t=${t},v1=${sig}`},body:raw});}
async function isolated(run){
  const original=globalThis.fetch, saved={}; const env={CDB_PARTNERS_MODE:'test',CDB_PARTNER_WEBHOOK_SECRET:secret,SUPABASE_URL:'https://mock-supabase.example.test',SUPABASE_SECRET_KEY:'local-test-key'};
  for(const [k,v] of Object.entries(env)){saved[k]=process.env[k];process.env[k]=v;}
  const sales=new Map(),adjustments=new Map(),calls=[];
  globalThis.fetch=async (url,options={})=>{
    const u=new URL(url);assert.equal(u.origin,'https://mock-supabase.example.test');const table=u.pathname.split('/').pop();const method=options.method||'GET';calls.push({table,method,query:u.searchParams});
    const body=options.body?JSON.parse(options.body):null;
    if(table==='cdb_partners') return Response.json(u.searchParams.get('code')==='eq.'+code?[partner]:[]);
    if(table==='cdb_partner_offers')return Response.json(u.searchParams.get('mode')==='eq.test'&&(u.searchParams.get('payment_link_id')==='eq.'+offer.payment_link_id||u.searchParams.get('product_id')==='eq.sample')?[offer]:[]);
    if(table==='cdb_partner_sales'){
      if(method==='POST'){if(!sales.has(body.stripe_session_id))sales.set(body.stripe_session_id,body);return new Response(null,{status:201});}
      if(method==='PATCH'){for(const s of sales.values()){const id=u.searchParams.get('stripe_session_id'),pi=u.searchParams.get('payment_intent_id'),mode=u.searchParams.get('mode');if((!id||id==='eq.'+s.stripe_session_id)&&(!pi||pi==='eq.'+s.payment_intent_id)&&(!mode||mode==='eq.'+s.mode))Object.assign(s,body);}return new Response(null,{status:204});}
    }
    if(table==='cdb_partner_adjustments'){
      if(method==='POST'){if(!adjustments.has(body.event_id))adjustments.set(body.event_id,body);return new Response(null,{status:201});}
      return Response.json([...adjustments.values()].filter(a=>u.searchParams.get('payment_intent_id')==='eq.'+a.payment_intent_id&&u.searchParams.get('mode')==='eq.'+a.mode));
    }
    throw Error('unexpected mocked path '+table);
  };
  try { await run({sales,adjustments,calls}); } finally{globalThis.fetch=original;for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
}
test('partner link resolves only eligible product to Stripe test checkout',()=>isolated(async({calls})=>{
  const r=await link(new Request(`https://preview.example.test/api/cdb-partner-link?code=${code}&product=sample&lang=fr`));assert.equal(r.status,303);const target=new URL(r.headers.get('location'));assert.equal(target.hostname,'buy.stripe.com');assert.equal(target.pathname,'/test_sample');assert.equal(target.searchParams.get('client_reference_id'),'cdbp_'+code);
  const unavailable=await link(new Request(`https://preview.example.test/api/cdb-partner-link?code=${code}&product=other&lang=fr`));assert.equal(unavailable.status,404);assert.ok(calls.every(c=>c.method==='GET'));
}));
test('signed paid event creates a pending test sale and duplicate preserves state',()=>isolated(async({sales})=>{
  assert.equal((await webhook(signed(wrap(session)))).status,200);assert.equal(sales.size,1);const row=sales.get(session.id);assert.equal(row.amount_ex_tax_cents,1000);assert.equal(row.mode,'test');assert.equal(row.status,'pending');assert.equal(Date.parse(row.eligible_after)-Date.parse(row.sold_at),30*86400000);assert.ok(!JSON.stringify(row).includes('customer@example.test'));
  row.status='validated';assert.equal((await webhook(signed(wrap(session)))).status,200);assert.equal(sales.size,1);assert.equal(row.status,'validated');
}));
test('invalid signature and mixed mode never write an attributed sale',()=>isolated(async({sales,calls})=>{
  assert.equal((await webhook(signed(wrap(session),false))).status,400);assert.equal((await webhook(signed(wrap(session,'checkout.session.completed','evt_live',true)))).status,200);assert.equal(sales.size,0);assert.equal(calls.length,0);
}));
test('unpaid, self purchase, unknown tax and invalid link never create sales',()=>isolated(async({sales})=>{
  for(const overrides of [{payment_status:'unpaid'},{customer_details:{email:'AFFILIATE@example.test'}},{total_details:{}},{payment_link:'plink_unavailable'}])assert.equal((await webhook(signed(wrap({...session,...overrides})))).status,200);assert.equal(sales.size,0);
}));
test('refund delivered before delayed successful payment triggers review; repeated adjustment idempotent',()=>isolated(async({sales,adjustments})=>{
  const refund=wrap({payment_intent:session.payment_intent},'charge.refunded','evt_refund');assert.equal((await webhook(signed(refund))).status,200);assert.equal((await webhook(signed(refund))).status,200);assert.equal(adjustments.size,1);assert.equal((await webhook(signed(wrap(session,'checkout.session.async_payment_succeeded')))).status,200);assert.equal(sales.get(session.id).status,'review_required');
}));
test('a refund after paid sale marks review without losing payout reference',()=>isolated(async({sales})=>{
  await webhook(signed(wrap(session)));const s=sales.get(session.id);s.status='paid';s.payout_reference='mock-payout';assert.equal((await webhook(signed(wrap({payment_intent:session.payment_intent},'charge.dispute.created','evt_dispute')))).status,200);assert.equal(s.status,'review_required');assert.equal(s.payout_reference,'mock-payout');
}));
test('no public OTP signup; existing approved account only; no refresh token exposed',async()=>{
  const calls=[];const env={CDB_PARTNERS_MODE:'test',CDB_PARTNERS_PORTAL_ENABLED:'true',SUPABASE_URL:'https://mock.example.test',SUPABASE_PARTNER_PUBLISHABLE_KEY:'mock'};
  const h=makeHandler({env,database:async path=>path.includes('affiliate%40example.test')||path.includes(uid)?[partner]:[],fetcher:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return url.endsWith('/verify')?Response.json({access_token:'mock-access',refresh_token:'never-return',user:{id:uid}}):Response.json({})}});
  const post=(action,body)=>new Request('https://preview.example.test/api/cdb-partner-dashboard?action='+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  let r=await h(post('send',{email:'unapproved@example.test'}));assert.equal(r.status,200);assert.equal(calls.length,0);
  r=await h(post('send',{email:'affiliate@example.test'}));assert.equal(r.status,200);assert.equal(calls.length,1);assert.equal(calls[0].body.create_user,false);
  r=await h(post('verify',{email:'affiliate@example.test',code:'123456'}));assert.equal(r.status,200);assert.deepEqual(await r.json(),{access_token:'mock-access'});
});
