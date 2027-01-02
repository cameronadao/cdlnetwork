import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import checkout from '../netlify/functions/create-checkout-session.mjs';
import webhook from '../netlify/functions/stripe-webhook.mjs';
import download from '../netlify/functions/order-download.mjs';
const read = f => JSON.parse(readFileSync(f));
const products = read('data/products.json');
const prices = read('netlify/functions/_shared/stripe-products.json');
const assets = read('netlify/functions/_shared/delivery-assets.json');
const site = 'https://cdbprojects.com';
const ids=products.filter(p=>p.id.startsWith('cdb-careme-2027-')).map(p=>p.id);
assert.ok(ids.length);
for(const [n,productId] of ids.entries()) for(const locale of ['fr','en']) {
  test(productId+' '+locale+' standard checkout, webhook, R2 and confirmation', async t=>{
    const saved = {...process.env}, original = globalThis.fetch;
    t.after(()=>{process.env=saved;globalThis.fetch=original});
    Object.assign(process.env,{CONTEXT:'production',SITE_URL:site,STRIPE_SECRET_KEY:'mock',STRIPE_WEBHOOK_SECRET:'mock',
      R2_ENDPOINT:'https://00000000000000000000000000000000.eu.r2.cloudflarestorage.com',R2_BUCKET:'cdb-digital-products',
      R2_SECRET_ACCESS_KEY:'mock',R2_ACCESS_KEY_ID:'mock',RESEND_FROM_EMAIL:'test@example.test',RESEND_API_KEY:'mock',
      SUPABASE_SECRET_KEY:'mock',SUPABASE_URL:'https://db.example.test'});
    const p=products.find(x=>x.id===productId), title=p.translations[locale].title;
    const entry=locale==='fr'?prices[productId]:prices[productId].en;
    const amount=Math.round(p.price*100);
    const session={id:'cs_live_mock'+n+locale,livemode:true,mode:'payment',payment_status:'paid',amount_total:amount,
      currency:'eur',customer_details:{email:'test@example.test'}};
    let sent,form;
    globalThis.fetch=async (input,opts={})=>{
      const url=new URL(input);
      if(url.href==='https://api.stripe.com/v1/prices/'+entry.priceId+'?expand[]=product') return Response.json({
        active:true,livemode:true,unit_amount:amount,currency:'eur',tax_behavior:'inclusive',
        product:{active:true,id:entry.productId,name:title,tax_code:entry.taxCode}});
      if(url.href==='https://api.stripe.com/v1/checkout/sessions'){
        form=opts.body;
        session.metadata={product_id:form.get('metadata[product_id]'),locale:form.get('metadata[locale]')};
        return Response.json({url:'https://checkout.stripe.com/mock'});
      }
      if(url.pathname==='/v1/checkout/sessions/'+session.id)return Response.json(session);
      if(url.origin===process.env.R2_ENDPOINT && opts.method==='HEAD')return new Response(null,{status:200});
      if(url.origin===process.env.SUPABASE_URL)return Response.json([]);
      if(url.href==='https://api.resend.com/emails'){sent=JSON.parse(opts.body);return Response.json({id:'mock'})}
      throw Error(url.hostname);
    };
    const response=await checkout(new Request(site+'/api/checkout',{method:'POST',body:JSON.stringify({productId,locale})}));
    assert.equal(response.status,200);
    assert.equal(form.get('line_items[0][price]'),entry.priceId);
    assert.equal(form.has('managed_payments[enabled]'),false);
    assert.equal(form.get('locale'),locale);
    const body=JSON.stringify({livemode:true,type:'checkout.session.completed',data:{object:session}});
    const time=Math.floor(Date.now()/1000);
    const sig=createHmac('sha256','mock').update(time+'.'+body).digest('hex');
    const result=await webhook(new Request(site+'/api/stripe-webhook',{method:'POST',body,headers:{'stripe-signature':'t='+time+',v1='+sig}}));
    assert.equal(result.status,200);
    assert.ok(sent.subject.includes(title));
    const paths=assets[productId].map(f=>'/cdb-digital-products/'+f.path);
    assert.deepEqual(paths.map(x=>x.slice(-6)).sort(),['EN.zip','FR.zip']);
    for(const path of paths)
    assert.ok(sent.html.includes(process.env.R2_ENDPOINT+path+'?'));
    const get=()=>download(new Request(site+'/api/order-download?session_id='+session.id));
    const {links}=await (await get()).json();
    assert.equal(links.length,2);
    assert.deepEqual(links.map(l=>new URL(l.url).pathname).sort(),paths.sort());
    session.payment_status='unpaid';
    assert.equal((await get()).status,403);
  });
}
