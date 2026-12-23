import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import stripeWebhook, { plainText } from '../netlify/functions/stripe-webhook.mjs';
import fileDownload from '../netlify/functions/file-download.mjs';
import { ownDownloadUrl, readDownloadToken } from '../netlify/functions/_shared/download-links.mjs';

test('the delivery email can be answered, has a text version and links only to our own domain', async (t) => {
  const saved = { ...process.env }, realFetch = globalThis.fetch;
  t.after(() => { process.env = saved; globalThis.fetch = realFetch; });
  Object.assign(process.env, { CONTEXT: 'production', STRIPE_WEBHOOK_SECRET: 'whsec_test', SUPABASE_URL: 'https://db.example.test',
    SUPABASE_BUCKET: 'files', SUPABASE_SECRET_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test', RESEND_API_KEY: 'test' });
  delete process.env.GA4_API_SECRET;
  let sent;
  globalThis.fetch = async (input, options = {}) => {
    const url = String(input);
    if (url === 'https://api.resend.com/emails') { sent = JSON.parse(options.body); return Response.json({ id: 'x' }); }
    if (url.includes('/object/sign/')) return Response.json({ signedURL: '/object/sign/files/a.pdf?token=abc&x=1' });
    if (url.startsWith('https://db.example.test')) return Response.json([]);
    throw new Error('Unexpected call: ' + url);
  };
  const body = JSON.stringify({ type: 'checkout.session.completed', livemode: true, data: { object: {
    id: 'cs_live_test', livemode: true, mode: 'payment', payment_status: 'paid', payment_link: 'plink_test', amount_total: 119, currency: 'eur',
    metadata: { cdb_catalog_id: 'etsy-4479121975' }, customer_details: { email: 'buyer@example.test' }, custom_fields: [] } } });
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', 'whsec_test').update(`${time}.${body}`).digest('hex');
  const response = await stripeWebhook(new Request('https://cdbprojects.com/api/stripe-webhook', {
    method: 'POST', body, headers: { 'stripe-signature': `t=${time},v1=${signature}` } }));
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(sent.reply_to, 'contact@cdbprojects.com');
  assert.deepEqual(sent.to, ['buyer@example.test']);
  for (const [, url] of sent.html.matchAll(/(?:href|src)="(https?:[^"]+)"/g)) assert.equal(new URL(url).hostname, 'cdbprojects.com', url);
  assert.doesNotMatch(sent.html + sent.text, /db\.example\.test/);
  const [, link] = sent.text.match(/Télécharger[^\n]* : (https:\/\/cdbprojects\.com\/api\/file\?t=\S+)/);
  const file = await fileDownload(new Request(link));
  assert.equal(file.status, 302);
  assert.equal(file.headers.get('location'), 'https://db.example.test/storage/v1/object/sign/files/a.pdf?token=abc&x=1');
  const token = new URL(link).searchParams.get('t');
  for (const bad of ['', 'x', token.slice(0, -2), 'A' + token, token + '.x'])
    assert.equal((await fileDownload(new Request('https://cdbprojects.com/api/file?t=' + bad))).status, 400, bad);
  const old = ownDownloadUrl('etsy-4479121975', 0, { now: Date.now() - 86401e3 });
  assert.equal((await fileDownload(new Request(old))).status, 410);
  assert.equal(readDownloadToken(token, { secret: 'other' }), null);
  assert.doesNotMatch(sent.text, /<|&amp;|mso/);
});

test('plain text keeps labels and drops empty image links', () => {
  assert.equal(plainText('<p>A &amp; B</p><a href="https://cdbprojects.com/"><img src="x"></a><p>C</p>'), 'A & B\nC');
});
