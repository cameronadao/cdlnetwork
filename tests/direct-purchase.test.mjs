import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('products are bought directly, without a cart', () => {
  for (const file of ['js/product-detail.js', 'js/store-experience.js', 'js/catalog.js']) {
    assert.doesNotMatch(read(file), /Ajouter au panier|Add to cart|data-store-add/);
  }
  assert.match(read('js/product-detail.js'), /checkoutLink\.dataset\.storeBuy/);
  assert.match(read('js/store-experience.js'), /measure\('begin_checkout',\[item\]/);
});

test('the retired Create In Me listing leads to the full Lent devotional', () => {
  const kept = JSON.parse(read('data/products.json')).filter(product => product.aliasIds?.includes('etsy-4521317929'));
  assert.deepEqual(kept.map(product => product.id), ['walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday']);
  assert.match(read('netlify/functions/etsy-products.mjs').match(/HIDDEN_LISTING_IDS = new Set\(\[[\s\S]*?\]\)/)[0], /'4521317929'/);
});
