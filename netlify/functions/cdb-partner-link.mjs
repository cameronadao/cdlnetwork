import { getMode, codePattern, db, eq, checkoutLink, json } from './_shared/cdb-partners.mjs';
export default async function partnerLink(request) {
  if (request.method!=='GET') return json({error:'Method not allowed'},405);
  const mode=getMode();
  if (!mode) return json({error:'Partner programme not open'},503);
  const q=new URL(request.url).searchParams;
  const code=q.get('code')||'',product=q.get('product')||'',locale=q.get('lang')==='fr'?'fr':'en';
  if (!codePattern.test(code)||!/^[-a-z0-9]{1,120}$/.test(product)) return json({error:'Invalid link'},404);
  try {
    const [partners,offers]=await Promise.all([
      db('cdb_partners?code=eq.'+eq(code)+'&status=eq.active&select=id&limit=1'),
      db('cdb_partner_offers?product_id=eq.'+eq(product)+'&locale=eq.'+locale+'&mode=eq.'+mode+'&enabled=eq.true&select=payment_link_url&limit=1')
    ]);
    if (!partners?.length || !offers?.length) return json({error:'Link unavailable'},404);
    return new Response(null,{status:303,headers:{location:checkoutLink(offers[0].payment_link_url,code,mode),'cache-control':'no-store','referrer-policy':'no-referrer'}});
  } catch { return json({error:'Partner link temporarily unavailable'},503); }
}
export const config={path:'/api/cdb-partner-link',method:'GET'};
