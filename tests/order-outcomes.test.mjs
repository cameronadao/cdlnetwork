import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import stripeWebhook from '../netlify/functions/stripe-webhook.mjs';
import orderDownload from '../netlify/functions/order-download.mjs';

const order = (changes = {}) => ({
  id: 'cs_live_outcome', livemode: true, mode: 'payment', status: 'complete', payment_status: 'paid', payment_link: 'plink_test',
  amount_total: 539, currency: 'eur', metadata: { cdb_catalog_id: 'etsy-4633927809' },
  customer_details: { email: 'buyer@example.test' }, custom_fields: [], ...changes
});
const free = { amount_total: 0, payment_status: 'no_payment_required', payment_intent: null };

test('only settled orders are delivered: paid, or fully covered by a promotion code', async (t) => {
  const saved = { ...process.env }, realFetch = globalThis.fetch;
  t.after(() => { process.env = saved; globalThis.fetch = realFetch; });
  Object.assign(process.env, { CONTEXT: 'production', STRIPE_SECRET_KEY: 'test', STRIPE_WEBHOOK_SECRET: 'whsec_test',
    SUPABASE_URL: 'https://db.example.test', R2_ENDPOINT: 'https://00000000000000000000000000000000.eu.r2.cloudflarestorage.com', R2_BUCKET: 'cdb-digital-products', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'hidden-secret', SUPABASE_SECRET_KEY: 'test',
    RESEND_API_KEY: 'test', RESEND_FROM_EMAIL: 'shop@example.test' });
  delete process.env.GA4_API_SECRET;
  let sent, session;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.resend.com/emails') { sent += 1; return Response.json({ id: 'x' }); }
    if (new URL(url).origin === process.env.R2_ENDPOINT) return new Response(null, { status: 200 });
    if (url.startsWith('https://db.example.test')) return Response.json([]);
    if (url.startsWith('https://api.stripe.com')) return Response.json(session);
    throw new Error('Unexpected call: ' + url);
  };
  const emails = async (type, value) => {
    sent = 0;
    const body = JSON.stringify({ type, livemode: true, data: { object: value } });
    const time = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', 'whsec_test').update(`${time}.${body}`).digest('hex');
    const response = await stripeWebhook(new Request('https://cdbprojects.com/api/stripe-webhook', {
      method: 'POST', body, headers: { 'stripe-signature': `t=${time},v1=${signature}` } }));
    assert.equal(response.status, 200);
    return sent;
  };
  const completed = 'checkout.session.completed';
  assert.equal(await emails(completed, order()), 1, 'paid with a partial discount');
  assert.equal(await emails(completed, order(free)), 1, 'nothing to pay');
  assert.equal(await emails('payment_intent.payment_failed', order({ payment_status: 'unpaid' })), 0, 'declined card');
  assert.equal(await emails('checkout.session.expired', order({ status: 'expired', payment_status: 'unpaid' })), 0, 'abandoned');
  assert.equal(await emails(completed, order({ payment_status: 'unpaid' })), 0, 'payment still pending');
  assert.equal(await emails(completed, order({ ...free, amount_total: 539 })), 0, 'free status with an amount due');
  assert.equal(await emails(completed, order({ ...free, mode: 'setup' })), 0, 'not a purchase');

  const status = async (changes) => {
    session = order(changes);
    return (await orderDownload(new Request('https://cdbprojects.com/api/order-download?session_id=cs_live_outcome'))).status;
  };
  assert.equal(await status({}), 200);
  assert.equal(await status(free), 200);
  assert.equal(await status({ payment_status: 'unpaid' }), 403);
  assert.equal(await status({ ...free, status: 'open' }), 403);
  assert.equal(await status({ payment_intent: { latest_charge: { refunded: true } } }), 403);
});
