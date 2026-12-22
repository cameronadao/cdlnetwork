import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const GA4_ID = 'G-DE2BFDVDKV';
const ENDPOINT = 'https://region1.google-analytics.com/mp/collect';
// js/payment-return.js already measures this product in the browser.
const MEASURED_IN_BROWSER = 'the-bible-explained-a-complete-guide-to-the-66-books';

// Returns null unless the buyer accepted analytics: only then does the site add this reference to the Stripe link.
export function purchasePayload(session) {
  const visit = /^cdbga_(\d{1,20})_(\d{1,20})_(\d{1,20})$/.exec(session?.client_reference_id || '');
  const itemId = session?.metadata?.cdb_catalog_id;
  if (!visit || session.livemode !== true || session.payment_status !== 'paid' ||
      !/^[a-z0-9_-]{1,180}$/i.test(itemId || '') || itemId === MEASURED_IN_BROWSER) return null;
  const cents = session.amount_total - (session.total_details?.amount_tax || 0) - (session.total_details?.amount_shipping || 0);
  const currency = String(session.currency || '').toUpperCase();
  if (!Number.isSafeInteger(cents) || cents <= 0 || !/^[A-Z]{3}$/.test(currency)) return null;
  const value = cents / 100;
  return {
    client_id: `${visit[1]}.${visit[2]}`,
    consent: { ad_user_data: 'DENIED', ad_personalization: 'DENIED' },
    events: [{
      name: 'purchase',
      params: {
        transaction_id: 'cdb_' + createHash('sha256').update('cdb-ga4-v1:' + session.id).digest('hex'),
        value, currency, engagement_time_msec: 1,
        ...(visit[3] === '0' ? {} : { session_id: visit[3] }),
        items: [{ item_id: itemId, price: value, quantity: 1 }]
      }
    }]
  };
}

// Never throws: measurement must not delay or block a delivery.
export async function measurePurchase(session, { secret = process.env.GA4_API_SECRET, call = fetch, store } = {}) {
  let sent, key;
  try {
    const payload = secret && purchasePayload(session);
    if (!payload) return false;
    key = payload.events[0].params.transaction_id;
    sent = store || getStore({ name: 'cdb-ga4-purchases', consistency: 'strong' });
    // Stripe can deliver the same event several times: the first write wins.
    if (!(await sent.set(key, '1', { onlyIfNew: true })).modified) return false;
    const response = await call(`${ENDPOINT}?measurement_id=${GA4_ID}&api_secret=${encodeURIComponent(secret)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(2500)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return true;
  } catch (error) {
    console.warn('Purchase was not measured:', error.name);
    if (key) await sent?.delete(key).catch(() => {});
    return false;
  }
}
