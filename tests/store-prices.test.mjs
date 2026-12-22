import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const store = at => {
  const window = {};
  class Clock extends Date { static now() { return Date.parse(at); } }
  vm.runInNewContext(read('js/store-links.js'), {window, URL, Date: Clock});
  return window.CDB_STORE_LINKS;
};
const during = store('2026-12-26T23:59:00+01:00'), after = store('2026-12-27T00:00:00+01:00');
const kits = {'etsy-4633981573': [9.60, 4.80], 'etsy-4633927809': [10.79, 5.39], 'etsy-4633863816': [5.88, 2.94]};
const stripeCents = Object.fromEntries(JSON.parse(read('scripts/stripe-catalog-links.mjs').match(/const catalogue = (\[[\s\S]*?\n\]);/)[1]).map(([id,, cents]) => [id, cents]));

test('catalogue prices match the amounts charged by Stripe', () => {
  for (const product of JSON.parse(read('data/products.json')))
    if (product.id in stripeCents) assert.equal(Math.round(product.price * 100), stripeCents[product.id], product.id);
});

test('Resonance and First Date use their own links, the only ones the webhook delivers', () => {
  // The previous links belong to Etsy listings 4467516257 and 4467528404: other price, no delivery.
  assert.equal(during.stripe['the-resonance-blueprint'], 'https://buy.stripe.com/00w7sL1fmdieazCbbB4Vy07');
  assert.equal(during.stripe['the-art-of-the-first-date-masterclass-guide'], 'https://buy.stripe.com/8x228r3nu5PMbDGbbB4Vy04');
  assert.equal(new Set(Object.values(during.stripe)).size, Object.keys(during.stripe).length);
  const webhook = read('netlify/functions/stripe-webhook.mjs');
  const files = JSON.parse(read('netlify/functions/_shared/delivery-assets.json'));
  for (const id of Object.keys(during.stripe)) assert(webhook.includes(`"${id}": {`) && files[id]?.length, id);
});

test('Christmas checkout links carry the discount only while the sale is displayed', () => {
  for (const [id, [regular, sale]] of Object.entries(kits)) {
    assert.equal(Math.round(regular * 100), stripeCents[id]);
    assert.equal(during.isChristmasSale(id), true);
    assert.equal(during.halfPrice(regular), sale);
    assert.equal(new URL(during.resolve({id}, 'fr').url).searchParams.get('prefilled_promo_code'), 'NOEL');
    assert.equal(new URL(during.resolve({id}, 'en').url).searchParams.get('prefilled_promo_code'), 'CHRISTMAS');
    assert.equal(after.isChristmasSale(id), false);
    assert.equal(after.resolve({id}, 'fr').url, after.stripe[id]);
  }
  assert.equal(during.resolve({id: 'the-chefs-method'}, 'fr').url, during.stripe['the-chefs-method']);
});

test('saved carts recover the current price and link', () => {
  const old = {id: 'etsy-4633927809', price: 5.4, checkouts: {fr: {type: 'link', url: 'https://buy.stripe.com/old'}}};
  assert.equal(during.refreshItem(old).price, 5.39);
  assert.match(during.refreshItem(old).checkouts.fr.url, /4Vy0l\?prefilled_promo_code=NOEL$/);
  assert.equal(after.refreshItem(old).price, 10.79);
  assert.equal(after.refreshItem(old).checkouts.fr.url, after.stripe[old.id]);
  assert.match(during.refreshItem({id: 'the-resonance-blueprint', price: 9.99}).checkout.url, /4Vy07$/);
});
