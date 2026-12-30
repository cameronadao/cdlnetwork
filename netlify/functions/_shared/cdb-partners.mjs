import { createHmac, timingSafeEqual } from 'node:crypto';

export const codePattern = /^[A-Za-z0-9_-]{16,48}$/;
export function getMode(env = process.env) {
  const mode = env.CDB_PARTNERS_MODE;
  if (mode !== 'test' && mode !== 'live') return null;
  if (mode === 'live' && env.CONTEXT !== 'production') return null;
  return mode;
}
export function json(data, status=200) {
  return new Response(JSON.stringify(data), {status, headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}});
}
export async function db(path, options={}) {
  const root = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!root || !key) throw Error('Database unavailable');
  const headers = { apikey:key, authorization:'Bearer '+key, 'content-type':'application/json', ...options.headers };
  const res = await fetch(root.replace(/\/$/,'')+'/rest/v1/'+path,{...options,headers});
  if (!res.ok) throw Error('Database request failed: '+res.status);
  const body = await res.text();
  return body ? JSON.parse(body) : null;
}
export const eq = value => encodeURIComponent(String(value));
export function checkoutLink(url, code, mode) {
  if (!codePattern.test(code)) throw Error('Invalid partner');
  const u = new URL(url);
  if (u.protocol!=='https:' || u.hostname!=='buy.stripe.com' || u.username || u.password || u.port) throw Error('Invalid checkout URL');
  if (mode==='test' && !u.pathname.startsWith('/test_')) throw Error('Not a test link');
  if (mode==='live' && u.pathname.startsWith('/test_')) throw Error('Not a live link');
  u.searchParams.set('client_reference_id','cdbp_'+code);
  return u.toString();
}
export function verifySignature(body, header, secret, nowSeconds=Math.floor(Date.now()/1000)) {
  if (!secret || !header) return false;
  const entries = header.split(',').map(p=>p.split('='));
  const stamp=entries.find(x=>x[0]==='t')?.[1];
  if (!/^\d+$/.test(stamp||'') || Math.abs(nowSeconds-Number(stamp))>300) return false;
  const expected=createHmac('sha256',secret).update(stamp+'.'+body).digest();
  return entries.filter(x=>x[0]==='v1' && /^[a-f0-9]{64}$/i.test(x[1]||'')).some(x=>timingSafeEqual(expected,Buffer.from(x[1],'hex')));
}
export function eligibleSale(session, partner) {
  const code=String(session?.client_reference_id||'').replace(/^cdbp_/,'');
  if (!String(session?.client_reference_id||'').startsWith('cdbp_') || !codePattern.test(code) || partner?.code!==code || partner.status!=='active') return null;
  if (session.payment_status!=='paid' || session.currency!=='eur' || typeof session.payment_intent!=='string' || typeof session.payment_link!=='string') return null;
  const email=String(session.customer_details?.email||session.customer_email||'').trim().toLowerCase();
  if (!email || email===String(partner.contact_email||'').trim().toLowerCase()) return null;
  // Net of amount_total's discounts and collected tax. Hold if tax is not known.
  const gross=session.amount_total,tax=session.total_details?.amount_tax;
  if (!Number.isSafeInteger(gross)||!Number.isSafeInteger(tax)||gross<=tax||tax<0) return null;
  return gross-tax;
}
export function tierRate(count) {
  if (!Number.isSafeInteger(count)||count<0) throw Error('Invalid count');
  return count>=30?40:count>=10?30:count>=1?20:0;
}
export function commissionPreview(sales) {
  // At month close, apply the tier to all fully reconciled sales from that month.
  // This is a calculation only; never validates or pays a sale.
  const rows=sales.filter(s=>s.status==='validated'&&s.mode==='live');
  const rate=tierRate(rows.length);
  return {count:rows.length,rate,totalCents:rows.reduce((sum,s)=>sum+Math.floor(s.amount_ex_tax_cents*rate/100),0)};
}
