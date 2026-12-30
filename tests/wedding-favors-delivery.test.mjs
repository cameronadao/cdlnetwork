import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import stripeWebhook from '../netlify/functions/stripe-webhook.mjs';
import orderDownload from '../netlify/functions/order-download.mjs';
import fileDownload from '../netlify/functions/file-download.mjs';
import { paymentLinkCatalogId } from '../netlify/functions/_shared/commerce.mjs';

const cases = [
  ['fr', 'plink_1Us89wE2U8puF4rUQXIC8q0h', 'cadeaux-invites-mariage-faits-main', 'Cadeaux_invites_mariage_faits_main_FR.epub', 'Votre téléchargement'],
  ['en', 'plink_1Us8A9E2U8puF4rUeKaDkOO3', 'handmade-wedding-favors', 'Handmade_Wedding_Favors_EN.epub', 'Your download']
];

for (const [language, payment_link, productId, fileName, subject] of cases) {
  test(`legacy ${language} Payment Link delivers only the purchased edition, and can be renewed without paying again`, async t => {
    const saved = { ...process.env }, realFetch = globalThis.fetch;
    t.after(() => { process.env = saved; globalThis.fetch = realFetch; });
    Object.assign(process.env, {
      CONTEXT: 'production', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_SECRET_KEY: 'sk_test_mock',
      SUPABASE_URL: 'https://db.example.test', SUPABASE_SECRET_KEY: 'test',
      R2_ENDPOINT: 'https://00000000000000000000000000000000.eu.r2.cloudflarestorage.com',
      R2_BUCKET: 'cdb-digital-products', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'mock',
      RESEND_API_KEY: 'mock', RESEND_FROM_EMAIL: 'mock@example.test'
    });
    delete process.env.GA4_API_SECRET;
    const session = {
      id: 'cs_live_testWedding123', livemode: true, mode: 'payment', payment_status: 'paid',
      status: 'complete', payment_link, amount_total: 900, currency: 'eur', payment_intent: 'pi_test',
      metadata: { catalog_id: 'cadeaux-invites-mariage-faits-main', language },
      locale: 'auto', customer_details: { email: 'buyer@example.test', address: { country: 'FR' } }, custom_fields: []
    };
    let order, sent = [], paths = [];
    globalThis.fetch = async (input, options = {}) => {
      const url = new URL(String(input));
      if (url.origin === process.env.R2_ENDPOINT) {
        assert.equal(options.method, 'HEAD');
        paths.push(decodeURIComponent(url.pathname));
        return new Response(null, { status: 200 });
      }
      if (url.origin === 'https://api.stripe.com') {
        assert.equal(url.pathname, '/v1/checkout/sessions/' + session.id);
        return Response.json(session);
      }
      if (url.origin === 'https://db.example.test') {
        if (options.method === 'POST') order = JSON.parse(options.body);
        if (options.method === 'PATCH') Object.assign(order, JSON.parse(options.body));
        return Response.json(order ? [order] : []);
      }
      if (url.href === 'https://api.resend.com/emails') {
        assert.equal(options.headers['idempotency-key'], 'cdl-order-' + session.id);
        sent.push(JSON.parse(options.body)); return Response.json({ id: 'mail_1' });
      }
      throw new Error('Unexpected request: ' + url.origin);
    };
    const signedEvent = () => {
      const body = JSON.stringify({ type: 'checkout.session.completed', livemode: true, data: { object: session } });
      const time = Math.floor(Date.now() / 1000);
      const signature = createHmac('sha256', 'whsec_test').update(`${time}.${body}`).digest('hex');
      return new Request('https://cdbprojects.com/api/stripe-webhook', {
        method: 'POST', body, headers: { 'stripe-signature': `t=${time},v1=${signature}` }
      });
    };
    assert.deepEqual(await (await stripeWebhook(signedEvent())).json(), { received: true, delivered: true });
    assert.equal(order.product_id, productId);
    assert.ok(order.delivered_at);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].subject.startsWith(subject));
    assert.deepEqual(sent[0].to, ['buyer@example.test']);
    const link = sent[0].html.match(/https:\/\/cdbprojects\.com\/api\/file\?t=[^"]+/)[0];
    const download = await fileDownload(new Request(link));
    assert.equal(download.status, 302);
    assert.equal(decodeURIComponent(new URL(download.headers.get('location')).pathname), '/cdb-digital-products/' + fileName);
    const request = () => new Request('https://cdbprojects.com/api/order-download?session_id=' + session.id);
    const renewal = await orderDownload(request());
    assert.equal(renewal.status, 200);
    const data = await renewal.json();
    assert.deepEqual(data.links.map(l => l.name), [fileName]);
    assert.ok(paths.every(path => path === '/cdb-digital-products/' + fileName));
    assert.equal((await stripeWebhook(signedEvent())).status, 200);
    assert.equal(sent.length, 1, 'replayed event must not send a second email');
    session.payment_status = 'unpaid';
    assert.equal((await orderDownload(request())).status, 403);
    session.payment_status = 'paid';
    session.payment_intent = { latest_charge: { refunded: true } };
    assert.equal((await orderDownload(request())).status, 403);
  });
}

test('legacy mapping is constrained to the two known links and their purchased languages', () => {
  const [language, payment_link] = cases[0];
  assert.equal(paymentLinkCatalogId({ payment_link, metadata: { catalog_id: 'cadeaux-invites-mariage-faits-main', language: 'en' } }), undefined);
  assert.equal(paymentLinkCatalogId({ payment_link: 'plink_unknown', metadata: { catalog_id: 'cadeaux-invites-mariage-faits-main', language } }), undefined);
  assert.equal(paymentLinkCatalogId({ payment_link: 'plink_other', metadata: { cdb_catalog_id: 'existing-product' } }), 'existing-product');
});
