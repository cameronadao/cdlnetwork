// HTTP integration against a loopback-only simulation. No external API or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startSandbox } from '../scripts/cdb-partner-sandbox.mjs';

test('local HTTP sandbox: referral, OTP, isolation, commission thresholds, refund and reset',async()=>{
  const sandbox=await startSandbox({port:0});
  const origin=sandbox.url, call=(path,options={})=>sandbox.fetch(origin+path,{redirect:'manual',...options});
  const post=(path,data,headers={'content-type':'application/json'})=>call(path,{method:'POST',headers,body:headers['content-type']==='application/json'?JSON.stringify(data):new URLSearchParams(data).toString()});
  const action=async(name)=>{const r=await post('/sandbox/event',{action:name},{'content-type':'application/x-www-form-urlencoded'});assert.equal(r.status,303,name+': '+await r.text());};
  const login=async email=>{const send=await post('/api/cdb-partner-dashboard?action=send',{email});assert.equal(send.status,200);const verify=await post('/api/cdb-partner-dashboard?action=verify',{email,code:'123456'});assert.equal(verify.status,200);const body=await verify.json();assert.ok(body.access_token);assert.ok(!body.refresh_token);return body.access_token;};
  const dashboard=async token=>{const r=await call('/api/cdb-partner-dashboard',{headers:{authorization:'Bearer '+token}});assert.equal(r.status,200);return r.json();};
  const state=async()=>await (await call('/sandbox/state')).json();
  try {
    assert.match(await (await call('/sandbox/')).text(),/MODE LOCAL/);
    assert.match(await (await call('/fr/espace-affilie/')).text(),/Espace affilié/);
    assert.match(await (await call('/en/partner-portal/')).text(),/Partner dashboard/);
    assert.equal((await call('/api/cdb-partner-dashboard')).status,401);
    assert.equal((await post('/api/cdb-partner-dashboard?action=send',{email:'unapproved@example.test'})).status,200);
    assert.equal((await post('/api/cdb-partner-dashboard?action=verify',{email:'unapproved@example.test',code:'123456'})).status,401);
    const token=await login('partner@example.test'),token2=await login('second@example.test');
    const initial=await dashboard(token);assert.equal(initial.mode,'test');assert.equal(initial.summary.validated,0);assert.equal(initial.offers.length,2);
    const referral=await call(initial.offers.find(x=>x.locale==='fr').link);assert.equal(referral.status,303);assert.match(referral.headers.get('location'),/^\/sandbox\/checkout\?/);
    const checkout=await call(referral.headers.get('location'));assert.match(await checkout.text(),/Checkout fictif/);
    const q=new URL(referral.headers.get('location'),origin).searchParams;
    assert.equal((await post('/sandbox/event',{action:'checkout',ref:q.get('ref'),lang:'fr'},{'content-type':'application/x-www-form-urlencoded'})).status,303);
    assert.equal((await dashboard(token)).summary.pending,1);assert.equal((await dashboard(token2)).summary.pending,0);
    await action('duplicate');assert.equal((await state()).sales.length,1);
    for(const bad of ['self','unpaid','mixed'])await action(bad);assert.equal((await state()).sales.length,1);
    await action('validate');let d=await dashboard(token);assert.equal(d.summary.validated,1);assert.equal(d.summary.rate,20);assert.equal(d.summary.approvedCents,200);
    await action('pay');assert.equal((await dashboard(token)).summary.paidCents,200);
    await action('refund');assert.equal((await dashboard(token)).summary.review,1);assert.equal((await state()).sales[0].payout_reference,'sandbox-only');
    await action('paid2');assert.equal((await dashboard(token2)).summary.pending,1);assert.equal((await dashboard(token)).summary.pending,0);
    await action('reset');await action('ten');await action('validate');d=await dashboard(token);assert.equal(d.summary.validated,10);assert.equal(d.summary.rate,30);assert.equal(d.summary.approvedCents,3000);
    await action('reset');await action('thirty');await action('validate');d=await dashboard(token);assert.equal(d.summary.validated,30);assert.equal(d.summary.rate,40);assert.equal(d.summary.approvedCents,12000);
    const cross=await call('/sandbox/event',{method:'POST',headers:{origin:'https://external.example','content-type':'application/x-www-form-urlencoded'},body:'action=reset'});assert.equal(cross.status,403);
    await action('reset');assert.equal((await state()).sales.length,0);
  } finally {await sandbox.close();}
});
