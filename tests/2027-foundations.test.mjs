import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import stripeWebhook, { deliveryLocale } from '../netlify/functions/stripe-webhook.mjs';
import orderDownload, { maskEmail } from '../netlify/functions/order-download.mjs';
import { resolveCatalogId } from '../netlify/functions/_shared/commerce.mjs';
import { knownContact } from '../netlify/functions/_shared/netlify-inquiry.mjs';
import { renderArticle } from '../scripts/article-html.mjs';

const products = JSON.parse(readFileSync(new URL('../data/products.json', import.meta.url)));
const articles = JSON.parse(readFileSync(new URL('../data/articles.json', import.meta.url)));

// Fake Stripe, R2, Supabase and Resend. Nothing leaves the test.
function world(t, { orders = new Map(), mailFails = false, storageFails = false, session } = {}) {
  const saved = { ...process.env }, realFetch = globalThis.fetch, realError = console.error;
  t.after(() => { process.env = saved; globalThis.fetch = realFetch; console.error = realError; });
  console.error = () => {};
  Object.assign(process.env, { CONTEXT: 'production', STRIPE_SECRET_KEY: 'x', STRIPE_WEBHOOK_SECRET: 'whsec_test', SUPABASE_URL: 'https://db.example.test',
    R2_ENDPOINT: 'https://00000000000000000000000000000000.eu.r2.cloudflarestorage.com', R2_BUCKET: 'cdb-digital-products', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'hidden-secret', SUPABASE_SECRET_KEY: 'test', RESEND_API_KEY: 'test', RESEND_FROM_EMAIL: 'a@example.test' });
  delete process.env.GA4_API_SECRET;
  const state = { orders, mails: [], signed: [], mailFails, storageFails };
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    if (url.host === 'api.stripe.com') return Response.json(session);
    if (url.host === 'api.resend.com') {
      const mail = JSON.parse(options.body);
      if (state.mailFails && mail.to[0] !== 'contact@cdbprojects.com') return Response.json({ name: 'error' }, { status: 500 });
      state.mails.push({ ...mail, key: options.headers['idempotency-key'] });
      return Response.json({ id: 'x' });
    }
    if (url.origin === process.env.R2_ENDPOINT) {
      if (state.storageFails) return Response.json({ code: 'NoSuchKey' }, { status: 404 });
      state.signed.push(decodeURIComponent(url.pathname));
      return new Response(null, { status: 200 });
    }
    if (url.host === 'db.example.test') {
      const id = url.searchParams.get('stripe_session_id')?.slice(3);
      if (options.method === 'POST') { const row = JSON.parse(options.body); orders.set(row.stripe_session_id, { ...orders.get(row.stripe_session_id), ...row }); return new Response(''); }
      if (options.method === 'PATCH') { Object.assign(orders.get(id), JSON.parse(options.body)); return new Response(''); }
      return Response.json(orders.has(id) ? [orders.get(id)] : []);
    }
    throw new Error('Unexpected call: ' + url);
  };
  return state;
}
const paid = (fields = {}) => ({ id: 'cs_live_abc', livemode: true, mode: 'payment', payment_status: 'paid', payment_link: 'plink_x', amount_total: 999,
  currency: 'eur', metadata: { cdb_catalog_id: 'the-resonance-blueprint' }, customer_details: { email: 'buyer@example.test' }, custom_fields: [], ...fields });
function send(session, { type = 'checkout.session.completed', secret = 'whsec_test' } = {}) {
  const body = JSON.stringify({ type, livemode: true, data: { object: session } }), time = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret).update(`${time}.${body}`).digest('hex');
  return stripeWebhook(new Request('https://cdbprojects.com/api/stripe-webhook', { method: 'POST', body, headers: { 'stripe-signature': `t=${time},v1=${signature}` } }));
}
const download = () => orderDownload(new Request('https://cdbprojects.com/api/order-download?session_id=cs_live_abc'));

test('PAY-04: a repeated event delivers once, a bad signature or an unpaid session never does', async (t) => {
  const state = world(t);
  assert.equal((await send(paid(), { secret: 'wrong' })).status, 400);
  await send(paid({ payment_status: 'unpaid' }));
  assert.equal(state.orders.size, 0);
  for (let i = 0; i < 3; i++) assert.equal((await send(paid())).status, 200);
  assert.equal(state.orders.size, 1);
  assert.equal(state.mails.length, 1);
});

test('PAY-04: a delayed payment is delivered when it succeeds', async (t) => {
  const state = world(t);
  await send(paid({ payment_status: 'unpaid' }));
  assert.equal(state.mails.length, 0);
  await send(paid(), { type: 'checkout.session.async_payment_succeeded' });
  assert.equal(state.mails.length, 1);
});

test('PAY-05: a failed delivery stays visible, alerts the owner and succeeds on retry', async (t) => {
  const state = world(t, { mailFails: true });
  assert.equal((await send(paid())).status, 500);
  assert.equal(state.orders.get('cs_live_abc').payment_status, 'paid');
  assert.equal(state.orders.get('cs_live_abc').delivered_at, undefined);
  assert.deepEqual(state.mails.map(m => m.to[0]), ['contact@cdbprojects.com']);
  state.mailFails = false;
  assert.equal((await send(paid())).status, 200);
  assert.ok(state.orders.get('cs_live_abc').delivered_at);
  assert.equal(state.mails.at(-1).to[0], 'buyer@example.test');
});

test('PAY-05: a missing file is reported instead of being ignored', async (t) => {
  const state = world(t, { storageFails: true });
  assert.equal((await send(paid())).status, 500);
  assert.match(state.mails[0].text, /the-resonance-blueprint/);
  assert.doesNotMatch(state.mails[0].text, /buyer@example\.test/);
});

test('PAY-01: older payment links deliver the product that replaced the listing', async (t) => {
  const files = JSON.parse(readFileSync(new URL('../netlify/functions/_shared/delivery-assets.json', import.meta.url)));
  for (const id of ['etsy-4467515140', 'etsy-4467518386', 'etsy-4467516257', 'etsy-4467528404', 'etsy-4467531808', 'etsy-4467969354'])
    assert.ok(files[resolveCatalogId(id, products)]?.length, id);
  const state = world(t);
  await send(paid({ metadata: { cdb_catalog_id: 'etsy-4467516257' } }));
  assert.equal(state.orders.get('cs_live_abc').product_id, 'the-resonance-blueprint');
  assert.equal(state.mails[0].to[0], 'buyer@example.test');
});

test('PAY-01: a listing with different content is never swapped, the owner is told', async (t) => {
  const state = world(t);
  const response = await send(paid({ metadata: { cdb_catalog_id: 'etsy-4521317929' } }));
  assert.deepEqual(await response.json(), { received: true, delivered: false });
  assert.deepEqual(state.mails.map(m => m.to[0]), ['contact@cdbprojects.com']);
});

test('PAY-09: the delivery email follows the language of the buyer', async (t) => {
  assert.equal(deliveryLocale({ locale: 'en-GB' }), 'en');
  assert.equal(deliveryLocale({ locale: 'auto', customer_details: { address: { country: 'US' } } }), 'en');
  assert.equal(deliveryLocale({ locale: 'auto', customer_details: { address: { country: 'BE' } } }), 'fr');
  assert.equal(deliveryLocale({}), 'fr');
  const state = world(t);
  await send(paid({ locale: 'en' }));
  assert.match(state.mails[0].subject, /^Your download: /);
  assert.match(state.mails[0].html, /<html lang="en">[\s\S]*order-confirmation\.html\?lang=en#session_id=cs_live_abc/);
  assert.doesNotMatch(state.mails[0].text, /Télécharg|Bonjour|Cordialement/);
});

test('PAY-06/07: downloads need a paid, unrefunded order and hide the full address', async (t) => {
  const state = world(t, { session: paid() });
  const ok = await (await download()).json();
  assert.equal(ok.links.length, 1);
  assert.equal(ok.email, 'b•••@example.test');
  assert.equal(maskEmail(''), '');
  t.mock.method(globalThis, 'fetch', async () => Response.json(paid({ payment_status: 'unpaid' })));
  assert.equal((await download()).status, 403);
  t.mock.method(globalThis, 'fetch', async () => Response.json(paid({ payment_intent: { latest_charge: { refunded: true } } })));
  assert.equal((await download()).status, 403);
  assert.equal(state.signed.length, 1);
});

test('CRM-03: a known contact is flagged, not merged', () => {
  const row = { id: 'new', email: 'a@example.test', company: 'Studio' };
  const found = knownContact(row, [{ id: '1', email: 'A@example.test' }, { id: '2', email: 'b@example.test', company: 'studio' },
    { id: '3', email: 'a@example.test', deleted: true }, { id: '4', email: 'c@example.test', company: '' }, { id: 'new', email: 'a@example.test' }]);
  assert.deepEqual(found.map(item => item.id), ['1', '2']);
});

test('GEO-02: every article has its text in the HTML, in the language of the page', () => {
  let filled = 0;
  for (const article of articles.filter(a => a.sections?.length || a.sections?.fr?.length)) for (const lang of ['fr', 'en']) {
    const url = typeof article.url === 'string' ? article.url : article.url[lang];
    const html = readFileSync(new URL('..' + new URL(url, 'https://cdbprojects.com').pathname, import.meta.url), 'utf8');
    if (!html.includes('data-article-id="' + article.id + '"')) continue;
    const text = renderArticle(html, article, lang).match(/data-article-content[^>]*>([\s\S]*)<\/div>/)[1].replace(/<[^>]*>/g, ' ');
    assert.ok(text.length > 1500, article.id + ' ' + lang + ' ' + text.length);
    filled++;
  }
  assert.ok(filled >= 40);
});

test('UX-09: mobile menu links are light on the dark mobile panel', async () => {
  const css = await (await import('node:fs/promises')).readFile(new URL('../css/style.css', import.meta.url), 'utf8');
  assert.match(css, /@media\(max-width:900px\)\{\.header \.nav-menu \.nav-link\{color:#e6e3dc\}/);
});

test('UX-01: the home message comes before the studio film', async () => {
  const html = await (await import('node:fs/promises')).readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('class="hero-value"') < html.indexOf('class="intro-film"'));
  assert.match(html, /class="intro-film-video"[^>]*preload="none"/);
});

test('DATA-03: Trustpilot, Kit and Cal.com are never requested on page load', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const root = new URL('../', import.meta.url);
  for (const file of (await readdir(root)).filter(name => name.endsWith('.html'))) {
    const html = await readFile(new URL(file, root), 'utf8');
    assert.doesNotMatch(html, /<script[^>]*src="[^"]*(trustpilot|kit\.com|cal\.com)/i, file);
    assert.doesNotMatch(html, /invitejs\.trustpilot/, file);
  }
  const booking = await readFile(new URL('js/contact-modal.js', root), 'utf8');
  assert.match(booking, /function loadCal\(/);
  assert.match(await readFile(new URL('js/script.js', root), 'utf8'), /addEventListener\('toggle'/);
});
