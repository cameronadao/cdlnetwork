import test from 'node:test';
import assert from 'node:assert/strict';
import {startSandbox} from '../scripts/cdb-partner-sandbox.mjs';

test('local administration: complete affiliate and licensing lifecycle',async t=>{
  const s=await startSandbox({port:0});
  const get=(p,headers={})=>s.fetch(s.url+p,{redirect:'manual',headers});
  const post=(p,data,json=false)=>s.fetch(s.url+p,{method:'POST',redirect:'manual',headers:{'content-type':json?'application/json':'application/x-www-form-urlencoded'},body:json?JSON.stringify(data):new URLSearchParams(data)});
  const admin=(action,key='',extra={})=>post('/sandbox/admin/action',{action,key,...extra});
  const state=async()=>await (await get('/sandbox/admin/state')).json();
  const sales=async()=>await (await get('/sandbox/state')).json();
  const login=async email=>{await post('/api/cdb-partner-dashboard?action=send',{email},true);return post('/api/cdb-partner-dashboard?action=verify',{email,code:'123456'},true);};
  try{
    await t.test('bilingual forms, fictitious data only, terms required and deduplication',async()=>{
      assert.match(await (await get('/sandbox/apply/?lang=en')).text(),/Join CDB Partners/);
      assert.match(await (await get('/sandbox/admin/')).text(),/Rapprochement mensuel/);
      const data={name:'Test Applicant',email:'candidate@example.test',locale:'en',channel:'Newsletter',accept:'yes'};
      assert.equal((await post('/sandbox/apply/',{...data,email:'someone@example.com'})).status,400);
      assert.equal((await post('/sandbox/apply/',{...data,accept:'no'})).status,400);
      assert.equal((await post('/sandbox/apply/',data)).status,303);
      assert.equal((await post('/sandbox/apply/',data)).status,409);
      assert.equal((await login(data.email)).status,401);
      assert.equal((await state()).outbox[0].subject,'Application received');
    });
    let p,token;
    await t.test('approve, provision unique account and send simulated notice',async()=>{
      const a=(await state()).applications[0];assert.equal((await admin('approve',a.id)).status,303);assert.equal((await admin('approve',a.id)).status,409);
      p=(await state()).partners.find(x=>x.contact_email===a.email);assert.ok(p.code);assert.equal(p.terms_version,'sandbox-v1');
      const r=await login(a.email);assert.equal(r.status,200);token=(await r.json()).access_token;
      assert.equal((await state()).outbox.at(-1).subject,'Application approved: test account available');
    });
    await t.test('refuse application without creating an account',async()=>{
      await post('/sandbox/apply/',{name:'Rejected',email:'rejected@example.test',accept:'yes',locale:'fr'});
      assert.equal((await admin('refuse',(await state()).applications.at(-1).id)).status,303);assert.equal((await login('rejected@example.test')).status,401);
    });
    await t.test('suspension blocks referral and authenticated dashboard; reactivation restores it',async()=>{
      const path='/api/cdb-partner-link?code='+p.code+'&product=sandbox-business-guide&lang=fr';
      assert.equal((await get(path)).status,303);assert.equal((await admin('suspend',p.id)).status,303);assert.equal((await get(path)).status,404);assert.equal((await get('/api/cdb-partner-dashboard',{authorization:'Bearer '+token})).status,401);
      assert.equal((await admin('reactivate',p.id)).status,303);assert.equal((await get(path)).status,303);
    });
    await t.test('pilot candidate is disabled by default; only selected mock checkout works',async()=>{
      const product='three-customers-first',path='/api/cdb-partner-link?code='+p.code+'&product='+product+'&lang=en';
      assert.equal((await get(path)).status,404);assert.equal((await admin('enable-offer','not-a-pilot')).status,400);assert.equal((await admin('enable-offer',product)).status,303);
      const r=await get(path);assert.equal(r.status,303);const q=new URL(r.headers.get('location'),s.url).searchParams;
      assert.match(await (await get(r.headers.get('location'))).text(),/Checkout fictif/);
      assert.equal((await post('/sandbox/event',{action:'checkout',ref:q.get('ref'),lang:q.get('lang'),offer:q.get('offer')})).status,303);
      const rows=(await sales()).sales;assert.equal(rows.length,1);assert.equal(rows[0].partner_id,p.id);assert.equal(rows[0].offer_id,(await state()).offers.find(x=>x.product_id===product).id);
      assert.equal((await admin('disable-offer',product)).status,303);assert.equal((await get(path)).status,404);
      assert.equal((await post('/sandbox/event',{action:'checkout',ref:q.get('ref'),lang:q.get('lang'),offer:q.get('offer')})).status,400);
    });
    const period=new Date().toISOString().slice(0,7);
    await t.test('monthly closing requires elapsed waiting period; payout requires reconciliation',async()=>{
      assert.equal((await admin('reconcile','',{period})).status,409);assert.equal((await admin('mark-paid','',{period})).status,409);
      await admin('advance');await admin('advance');assert.equal((await admin('reconcile','',{period})).status,303);let r=(await sales()).sales[0];assert.equal(r.status,'validated');assert.equal(r.commission_cents,200);
      assert.equal((await admin('mark-paid','',{period})).status,303);r=(await sales()).sales[0];assert.equal(r.status,'paid');assert.match(r.payout_reference,/sandbox-/);
      assert.equal((await admin('mark-paid','',{period})).status,409);
    });
    await t.test('late refund preserves payout reference and blocks unsafe rejection',async()=>{
      const prev=(await sales()).sales[0];await post('/sandbox/event',{action:'refund'});const r=(await sales()).sales[0];assert.equal(r.status,'review_required');assert.equal(r.payout_reference,prev.payout_reference);assert.equal((await admin('reject-sale',r.stripe_session_id)).status,409);
    });
    const grant={email:'buyer@example.test',locale:'en',payment:'sim_unique-123456',amount:'9999',paid:'yes',accept:'yes'};
    await t.test('license remains unavailable until rights audit and explicit activation',async()=>{
      assert.equal((await state()).licenses.length,5);assert.equal((await admin('license-grant','plr',grant)).status,400);assert.equal((await admin('license-enable','plr')).status,409);
      assert.equal((await admin('license-evidence','plr',{evidence:'real-content',confirm:'yes'})).status,400);assert.equal((await admin('license-evidence','plr',{evidence:'synthetic-owned-demo',confirm:'yes'})).status,303);assert.equal((await admin('license-enable','plr')).status,303);
    });
    await t.test('exact simulated price, acceptance, idempotency, entitlement and revocation',async()=>{
      assert.equal((await admin('license-grant','plr',{...grant,amount:'1'})).status,400);assert.equal((await admin('license-grant','plr',{...grant,accept:'no'})).status,400);assert.equal((await admin('license-grant','plr',grant)).status,303);assert.equal((await admin('license-grant','plr',grant)).status,409);
      const e=(await state()).entitlements[0];assert.equal(e.product,'synthetic-owned-demo');assert.equal((await get('/sandbox/license/?token=fake')).status,403);assert.equal((await get('/sandbox/license/?token='+e.token)).status,200);
      assert.equal((await admin('license-revoke',e.id)).status,303);assert.equal((await get('/sandbox/license/?token='+e.token)).status,403);assert.ok((await state()).outbox.every(m=>m.status==='simulated'&&m.to.endsWith('.test')));
    });
    await t.test('cross-origin actions denied and resetting removes all synthetic records',async()=>{
      assert.equal((await s.fetch(s.url+'/sandbox/admin/action',{method:'POST',headers:{origin:'https://example.com'},body:'action=advance'})).status,403);
      await post('/sandbox/event',{action:'reset'});const x=await state();assert.equal(x.applications.length,0);assert.equal(x.entitlements.length,0);assert.equal(x.outbox.length,0);assert.ok(x.licenses.every(l=>l.status==='draft'));
    });
  }finally{await s.close();}
});
