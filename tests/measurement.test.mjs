import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {execSync} from 'node:child_process';
import {measurePurchase, purchasePayload} from '../netlify/functions/_shared/purchase-measurement.mjs';

const script = readFileSync(new URL('../js/cookie-consent.js', import.meta.url), 'utf8');
const item = {id: 'demo-kit', title: 'Demo', price: 5.39, currency: 'EUR', email: 'a@example.test'};
function browser({analytics, host = 'cdbprojects.com', ga = '; _ga=GA1.1.111.222; _ga_DE2BFDVDKV=GS2.1.s333$o1$g1'} = {}) {
  const loaded = [];
  const window = {};
  const consent = value => 'eu-consent=' + encodeURIComponent(JSON.stringify({version: 1, analytics: value, marketing: false, changedAt: new Date().toISOString()}));
  const document = {
    cookie: (analytics === undefined ? 'x=1' : consent(analytics)) + ga, readyState: 'loading', documentElement: {lang: 'fr'},
    addEventListener() {}, getElementById: id => loaded.find(s => s.id === id), createElement: () => ({}), head: {append: s => loaded.push(s)}
  };
  vm.runInNewContext(script, {window, document, location: {hostname: host, protocol: 'https:'}, navigator: {language: 'fr'}, URL, console, setTimeout});
  return {m: window.CDLMeasurement, loaded, events: () => JSON.parse(JSON.stringify((window.dataLayer || []).map(x => [...x]).filter(x => x[0] === 'event')))};
}

test('an accepted event reaches GA4 with its value and without contact details', () => {
  const b = browser({analytics: true});
  b.m.event('begin_checkout', {items: [item], email: 'a@example.test', lead_source: 'a@example.test'});
  assert.deepEqual(b.events(), [['event', 'begin_checkout', {send_to: 'G-DE2BFDVDKV', items: [{item_id: 'demo-kit', index: 0, quantity: 1, item_name: 'Demo', price: 5.39}], currency: 'EUR', value: 5.39}]]);
  assert.equal(b.loaded.length, 1);
});
test('nothing is sent or loaded after a refusal, before a choice, on a preview or for an unknown event', () => {
  for (const b of [browser({analytics: false}), browser(), browser({analytics: true, host: 'deploy-preview-1--cdbprojects.netlify.app'})]) {
    b.m.event('view_item', {items: [item]});
    assert.deepEqual(b.events(), []); assert.equal(b.loaded.length, 0);
    assert.equal(b.m.stripeUrl('https://buy.stripe.com/abc'), 'https://buy.stripe.com/abc');
  }
  const b = browser({analytics: true}); b.m.event('purchase', {items: [item]}); assert.deepEqual(b.events(), []);
});
test('the Stripe link keeps its promo code and carries the visit', () => {
  const url = new URL(browser({analytics: true}).m.stripeUrl('https://buy.stripe.com/abc?prefilled_promo_code=NOEL'));
  assert.equal(url.searchParams.get('prefilled_promo_code'), 'NOEL');
  assert.equal(url.searchParams.get('client_reference_id'), 'cdbga_111_222_333');
  assert.equal(browser({analytics: true}).m.stripeUrl('https://www.etsy.com/x'), 'https://www.etsy.com/x');
});

const session = {id: 'cs_live_abc123', livemode: true, payment_status: 'paid', currency: 'eur', amount_total: 539, total_details: {amount_tax: 0},
  client_reference_id: 'cdbga_111_222_333', metadata: {cdb_catalog_id: 'etsy-4633927809'}, customer_details: {email: 'buyer@example.test'}};
const memory = () => { const keys = new Set(); return {async set(k) { const modified = !keys.has(k); keys.add(k); return {modified}; }, async delete(k) { keys.delete(k); }}; };

test('a paid order is measured once, without the buyer or the Stripe reference', async () => {
  const calls = [], store = memory(), options = {secret: 's', store, call: async (...a) => { calls.push(a); return {ok: true}; }};
  assert.equal(await measurePurchase(session, options), true);
  assert.equal(await measurePurchase(session, options), false);
  assert.equal(calls.length, 1);
  const body = JSON.parse(calls[0][1].body);
  assert.equal(body.client_id, '111.222');
  assert.deepEqual([body.events[0].params.value, body.events[0].params.session_id], [5.39, '333']);
  assert.doesNotMatch(calls[0][1].body, /buyer|cs_live/);
});
test('a failed call can be retried and never throws; no key or no consent sends nothing', async () => {
  const store = memory();
  assert.equal(await measurePurchase(session, {secret: 's', store, call: async () => { throw new Error('down'); }}), false);
  assert.equal(await measurePurchase(session, {secret: 's', store, call: async () => ({ok: true})}), true);
  const never = async () => assert.fail('must not call Google');
  assert.equal(await measurePurchase(session, {secret: '', store: memory(), call: never}), false);
  for (const change of [{client_reference_id: null}, {livemode: false}, {payment_status: 'unpaid'}, {metadata: {cdb_catalog_id: 'the-bible-explained-a-complete-guide-to-the-66-books'}}])
    assert.equal(purchasePayload({...session, ...change}), null);
});
test('every project inquiry page loads the confirmed sending script', () => {
  for (const file of execSync(`git grep -l 'name="project-inquiry"' -- '*.html'`, {encoding: 'utf8'}).trim().split('\n'))
    assert(readFileSync(file, 'utf8').includes('/js/project-inquiry-confirmed.js'), file);
});
