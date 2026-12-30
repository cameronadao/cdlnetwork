import { getMode, codePattern, db, eq, eligibleSale, verifySignature, json } from './_shared/cdb-partners.mjs';
const paidTypes=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded']);
const adjustmentTypes=new Set(['charge.refunded','charge.dispute.created']);
export default async function partnerWebhook(request) {
  if (request.method!=='POST') return json({error:'Method not allowed'},405);
  const mode=getMode();
  if (!mode) return json({error:'Partner programme not open'},503);
  const raw=await request.text();
  if (!verifySignature(raw,request.headers.get('stripe-signature'),process.env.CDB_PARTNER_WEBHOOK_SECRET)) return json({error:'Invalid signature'},400);
  try {
    const event=JSON.parse(raw);
    if (event.livemode!==(mode==='live')) return json({received:true});
    const object=event.data?.object;
    if (adjustmentTypes.has(event.type)) {
      if (typeof object?.payment_intent!=='string') return json({error:'Missing payment intent; review event'},422);
      await db('cdb_partner_adjustments?on_conflict=event_id',{method:'POST',headers:{prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({event_id:event.id,payment_intent_id:object.payment_intent,mode,event_type:event.type})});
      // Even if already paid, require reconciliation; payout_reference is retained.
      await db('cdb_partner_sales?payment_intent_id=eq.'+eq(object.payment_intent)+'&mode=eq.'+mode,{method:'PATCH',headers:{prefer:'return=minimal'},body:JSON.stringify({status:'review_required'})});
      return json({received:true});
    }
    if (!paidTypes.has(event.type)) return json({received:true});
    const ref=String(object?.client_reference_id||'');
    if (!ref.startsWith('cdbp_') || !codePattern.test(ref.slice(5)) || typeof object?.payment_link!=='string') return json({received:true});
    const [partners,offers]=await Promise.all([
      db('cdb_partners?code=eq.'+eq(ref.slice(5))+'&status=eq.active&select=id,code,status,contact_email&limit=1'),
      db('cdb_partner_offers?payment_link_id=eq.'+eq(object.payment_link)+'&mode=eq.'+mode+'&enabled=eq.true&select=id&limit=1')
    ]);
    const partner=partners?.[0], offer=offers?.[0]; const amount=eligibleSale(object,partner);
    if (!offer||amount===null) return json({received:true});
    const sold=Number(event.created)*1000;
    if (!Number.isSafeInteger(sold)||sold<=0) return json({error:'Invalid settlement event date'},422);
    // Duplicate deliveries do not overwrite validation or a refund/dispute state.
    await db('cdb_partner_sales?on_conflict=stripe_session_id',{method:'POST',headers:{prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({stripe_session_id:object.id,partner_id:partner.id,offer_id:offer.id,payment_intent_id:object.payment_intent,currency:'eur',amount_ex_tax_cents:amount,mode,status:'pending',sold_at:new Date(sold).toISOString(),eligible_after:new Date(sold+30*86400000).toISOString()})});
    // A refund/dispute can arrive before a delayed checkout event.
    const adjustments=await db('cdb_partner_adjustments?payment_intent_id=eq.'+eq(object.payment_intent)+'&mode=eq.'+mode+'&select=event_id&limit=1');
    if (adjustments?.length) await db('cdb_partner_sales?stripe_session_id=eq.'+eq(object.id),{method:'PATCH',headers:{prefer:'return=minimal'},body:JSON.stringify({status:'review_required'})});
    return json({received:true});
  } catch { return json({error:'Attribution not recorded; retry'},500); }
}
export const config={path:'/api/cdb-partner-webhook',method:'POST'};
