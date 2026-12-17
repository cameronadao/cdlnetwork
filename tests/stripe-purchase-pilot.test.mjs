import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildVerifier,mapPurchase} from '../netlify/functions/stripe-purchase-verify.mjs';
const date=new Date('2026-12-17T20:50:00Z').valueOf();
const id='cs_live_SyntheticPilotReference123456';
const PRODUCT='the-bible-explained-a-complete-guide-to-the-66-books';
const session={id,livemode:true,payment_link:'plink_1Uk5XEE2U8puF4rUl8R62bxQ',
  metadata:{cdb_catalog_id:PRODUCT},currency:'eur',amount_total:699,
  total_details:{amount_tax:0,amount_shipping:0},created:Math.floor(date/1e3)-20,
  mode:'payment',status:'complete',payment_status:'paid',customer_details:{email:'example@example.invalid'}};
const site='https://cdbprojects.com';
const fn='/api/stripe-purchase-verify';
const cookie=(analytics,changedAt=new Date(date-500).toISOString())=>'eu-consent='+encodeURIComponent(JSON.stringify({version:1,analytics,changedAt}));
function req(what={}){
 const {url=site+fn,headers={},data={session_id:id},method='POST'}=what;
 return new Request(url,{method,headers:{'content-type':'application/json',origin:site,cookie:cookie(true),...headers},...(method==='POST'?{body:JSON.stringify(data)}:{})});
}
const env={CONTEXT:'production',STRIPE_PURCHASE_READ_KEY:['rk','live','FakeCredentialForTests'].join('_')};
const setup=(body=session,status=200,environment=env)=>{
 const calls=[];
 return {calls,verify:buildVerifier({environment,now:()=>date,call:async(...a)=>{calls.push(a);return new Response(JSON.stringify(body),{status});}})};
};
test('real amount mapping, stable transaction ID, no e-mail or Stripe reference',()=>{
 const a=mapPurchase(session,id,date),b=mapPurchase(session,id,date);
 assert.equal(a.value,6.99);assert.match(a.transaction_id,/^cdb_[a-f0-9]{64}$/);assert.deepEqual(a,b);
 assert.deepEqual(a.items,[{item_id:PRODUCT,price:6.99,quantity:1}]);
 assert.doesNotMatch(JSON.stringify(a),/example|cs_live_/);
 assert.equal(mapPurchase({...session,total_details:{amount_tax:100,amount_shipping:0}},id,date).value,5.99);
});
test('rejects unpaid, open, foreign link/product/mode/currency, stale and impossible amounts',()=>{
 for(const delta of [{payment_status:'unpaid'},{status:'open'},{payment_link:'other'},{metadata:{}},{livemode:false},
  {mode:'setup'},{currency:'usd'},{created:Math.floor(date/1e3)-7300},{amount_total:700},{amount_total:0}])
   assert.equal(mapPurchase({...session,...delta},id,date),null);
 assert.equal(mapPurchase(session,id+'x',date),null);
});
test('only eligible verified paid session is returned',async()=>{
 const {verify,calls}=setup();
 const r=await verify(req());
 assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal((await r.json()).purchase.value,6.99);
 assert.equal(calls.length,1);assert.equal(calls[0][0],'https://api.stripe.com/v1/checkout/sessions/'+id);
 assert.equal(calls[0][1].method,'GET');
});
test('no client-side transition can trigger Stripe without consent, origin or a live reference',async()=>{
 const {verify,calls}=setup();
 for(const h of [{cookie:cookie(false)},{cookie:''},{cookie:cookie(true,'2025-01-01T00:00:00Z')},{cookie:cookie(true,'2032-01-01T00:00:00Z')},{origin:'https://example.invalid'},{'sec-fetch-site':'cross-site'}])
  assert.equal((await verify(req({headers:h}))).status,403);
 assert.equal((await verify(req({url:'https://deploy-preview.netlify.app'+fn}))).status,404);
 assert.equal((await verify(req({method:'GET'}))).status,405);
 assert.equal((await verify(req({data:{session_id:'cs_test_notproduction'}}))).status,400);
 assert.equal((await verify(req({data:{session_id:id,unwanted:'x'.repeat(250)}}))).status,400);
 assert.equal(calls.length,0);
});
test('preview, missing credentials and Stripe failures never create a purchase',async()=>{
 for(const [args,status] of [[[session,200,{...env,CONTEXT:'deploy-preview'}],404],
  [[session,200,{CONTEXT:'production',STRIPE_SECRET_KEY:['sk','test','FixtureOnly'].join('_')}],503],
  [[{},401],503],[[{},404],404],[[{...session,payment_status:'unpaid'},200],404]]){
  const r=await setup(...args).verify(req());assert.equal(r.status,status);assert.deepEqual(await r.json(),{purchase:null});
 }
});

test('custom primary domain works when platform omits build-time context',async()=>{
 const environment={...env}; delete environment.CONTEXT;
 const {verify,calls}=setup(session,200,environment);
 assert.equal((await verify(req())).status,200);
 assert.equal((await verify(req({url:'https://demo.netlify.app'+fn}))).status,404);
 assert.equal(calls.length,1);
});
