import {createHash} from 'node:crypto';

const PRODUCT='the-bible-explained-a-complete-guide-to-the-66-books';
const LINK='plink_1Uk5XEE2U8puF4rUl8R62bxQ';
const SITE='https://cdbprojects.com';
const ID=/^cs_live_[A-Za-z0-9]{6,160}$/;
const MAX_AGE=2*60*60;
const SEND_HEADERS={
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'
};

export function mapPurchase(s,id,now=Date.now()){
  const created=s?.created;
  if(!ID.test(id)||s?.id!==id||s.livemode!==true||s.payment_link!==LINK||
    s.metadata?.cdb_catalog_id!==PRODUCT||s.mode!=='payment'||s.status!=='complete'||
    s.payment_status!=='paid'||s.currency!=='eur'||!Number.isSafeInteger(created))return null;
  const age=Math.floor(now/1000)-created;
  if(age<0||age>MAX_AGE)return null;
  const total=s.amount_total,tax=s.total_details?.amount_tax,shipping=s.total_details?.amount_shipping;
  if(![total,tax,shipping].every(n=>Number.isSafeInteger(n)&&n>=0)||
    total<=tax+shipping||total-tax-shipping>699)return null;
  const value=(total-tax-shipping)/100;
  const transaction_id='cdb_'+createHash('sha256').update('cdb-ga4-v1:'+id).digest('hex');
  return {transaction_id,value,currency:'EUR',items:[{item_id:PRODUCT,price:value,quantity:1}]};
}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:SEND_HEADERS});
function hasConsent(cookie,now){
  const entries=(cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('eu-consent='));
  if(entries.length!==1)return false;
  try{
    const j=JSON.parse(decodeURIComponent(entries[0].slice(11)));
    const age=now-Date.parse(j.changedAt);
    return j.version===1&&j.analytics===true&&typeof j.changedAt==='string'&&age>=0&&age<183*864e5;
  }catch{return false;}
}
export function buildVerifier({environment=process.env,call=fetch,now=Date.now}={}){
  return async function verify(request){
    // The canonical production domain is authoritative. Netlify build-time
    // CONTEXT is not always injected into a running function.
    if((environment.CONTEXT&&environment.CONTEXT!=='production')||new URL(request.url).origin!==SITE)
      return json({purchase:null},404);
    if(request.method!=='POST')return json({purchase:null},405);
    if(request.headers.get('origin')!==SITE||
      request.headers.get('sec-fetch-site')==='cross-site'||
      request.headers.get('content-type')?.split(';')[0]!=='application/json'||
      !hasConsent(request.headers.get('cookie'),now()))return json({purchase:null},403);
    const key=environment.STRIPE_PURCHASE_READ_KEY||environment.STRIPE_SECRET_KEY||'';
    if(!/^(?:rk|sk)_live_[A-Za-z0-9]+$/.test(key))return json({purchase:null},503);
    // The browser sends the opaque reference in the POST body, never the URL.
    let id;
    try{
      const data=await request.text(); if(data.length>220)return json({purchase:null},400);
      id=JSON.parse(data)?.session_id;
      if(typeof id!=='string'||!ID.test(id))return json({purchase:null},400);
    }catch{return json({purchase:null},400);}
    try{
      const r=await call('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(id),{
        method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4500),
        headers:{authorization:'Bearer '+key,'stripe-version':environment.STRIPE_API_VERSION||'2026-10-28.endive'}
      });
      if(r.status===404)return json({purchase:null},404);
      if(!r.ok)return json({purchase:null},503);
      const purchase=mapPurchase(await r.json(),id,now());
      return purchase?json({purchase}):json({purchase:null},404);
    }catch{return json({purchase:null},503);}
  };
}
export default buildVerifier();
export const config={path:'/api/stripe-purchase-verify'};
