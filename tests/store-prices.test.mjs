import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {renderProductSeo, resolveProduct} from '../netlify/_shared/product-seo.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const store = at => {
  const window = {};
  class Clock extends Date { static now() { return Date.parse(at); } }
  vm.runInNewContext(read('js/store-links.js'), {window, URL, Date: Clock});
  return window.CDB_STORE_LINKS;
};
const during = store('2026-12-26T23:59:00+01:00'), after = store('2026-12-27T00:00:00+01:00');
const saleLinks = Object.fromEntries(Object.entries({
  'etsy-4633981573': 'q', 'etsy-4633927809': 'r', 'etsy-4633863816': 's', 'ultimate-guide-stress-free-christmas': 't'
}).map(([id, end]) => [id, Object.fromEntries(['fr', 'en'].map(locale => [locale, new RegExp(`4Vy1${end}\\?locale=${locale}$`)]))]));
const kits = {'etsy-4633981573': [9.60, 4.80], 'etsy-4633927809': [10.79, 5.39], 'etsy-4633863816': [5.88, 2.94], 'ultimate-guide-stress-free-christmas': [6.99, 3.49]};
const stripeCents = Object.fromEntries(JSON.parse(read('scripts/stripe-catalog-links.mjs').match(/const catalogue = (\[[\s\S]*?\n\]);/)[1]).map(([id,, cents]) => [id, cents]));

test('catalogue prices match the amounts charged by Stripe', () => {
  for (const product of JSON.parse(read('data/products.json')))
    if (product.id in stripeCents) assert.equal(Math.round(product.price * 100), stripeCents[product.id], product.id);
});

test('a product with one price per language shows the amount each edition charges', async () => {
  const page = read('product.html');
  for (const [id, french] of [['the-shirt-they-wear-again', 'le-t-shirt-quon-remet'], ['worth-recommending', 'ce-qui-merite-detre-recommande'], ['small-useful-finished', 'petit-utile-fini'], ['anything-else', 'et-avec-ceci'], ['who-gets-this-one', 'chacun-son-courrier'], ['a-friend-sent-me', 'de-la-part-dune-amie'], ['three-customers-first', 'trois-clients-dabord'], ['the-page-missing-from-the-box', 'la-page-qui-manquait-dans-la-boite'], ['one-more-leg-to-stand-on', 'un-pied-de-plus-sous-la-table'], ['theyd-rather-not-say', 'sans-avoir-a-le-dire'], ['we-met-on-saturday', 'on-sest-croises-samedi'], ['questions-you-keep-getting', 'repondre-questions-qui-reviennent'], ['small-affiliate-program', 'petit-programme-affiliation'], ['learning-kituba', 'apprendre-le-kituba'], ['where-were-we', 'on-en-etait-ou'], ['the-valentines-day-blueprint', 'saint-valentin-mode-demploi'], ['the-wedding-one-decision-at-a-time', 'le-mariage-decision-par-decision'], ['is-that-one-of-yours', 'elle-est-de-vous-cette-photo'], ['here-let-me-show-you', 'attendez-je-vous-montre'], ['one-answer-at-a-time', 'une-reponse-a-la-fois']]) {
    const book = await resolveProduct(id);
    assert.equal(Math.round(book.prices.en * 100), stripeCents[id]);
    assert.equal(Math.round(book.prices.fr * 100), stripeCents[french]);
    for (const lang of ['en', 'fr']) assert.match(renderProductSeo(page, book, lang), new RegExp(`"price":${book.prices[lang]},`));
  }
});

test('Resonance and First Date use their own links, the only ones the webhook delivers', () => {
  // The previous links belong to Etsy listings 4467516257 and 4467528404: other price, no delivery.
  assert.equal(during.stripe['the-resonance-blueprint'], 'https://buy.stripe.com/00w7sL1fmdieazCbbB4Vy07');
  assert.equal(during.stripe['the-art-of-the-first-date-masterclass-guide'], 'https://buy.stripe.com/8x228r3nu5PMbDGbbB4Vy04');
  const urls = Object.values(during.stripe).flatMap(link => typeof link === 'string' ? link : Object.values(link));
  assert.equal(new Set(urls).size, urls.length);
  const webhook = read('netlify/functions/stripe-webhook.mjs');
  const files = JSON.parse(read('netlify/functions/_shared/delivery-assets.json'));
  // French editions sold under their own Stripe product.
  const french = ['apple-books-6838908579', 'apple-books-6843050582', 'attendez-je-vous-montre', 'avant-dy-mettre-votre-nom', 'ce-qui-merite-detre-recommande', 'chacun-son-courrier', 'de-la-part-dune-amie', 'ecrire-a-ceux-qui-ont-dit-oui', 'et-avec-ceci', 'la-boutique-dans-leur-poche', 'la-page-qui-manquait-dans-la-boite', 'le-t-shirt-quon-remet', 'marketing-sans-visage-faceless-instagram-ebook-template-fr', 'petit-utile-fini', 'trois-clients-dabord', 'une-reponse-a-la-fois', 'un-pied-de-plus-sous-la-table', 'sans-avoir-a-le-dire', 'on-sest-croises-samedi', 'elle-est-de-vous-cette-photo', 'le-mariage-decision-par-decision', 'on-en-etait-ou', 'saint-valentin-mode-demploi', 'apprendre-le-kituba', 'petit-programme-affiliation', 'repondre-questions-qui-reviennent'];
  for (const id of [...Object.keys(during.stripe), ...french]) assert(webhook.includes(`"${id}": {`) && files[id]?.length, id);
});

test('Christmas products open their half-price link only while the sale is displayed', () => {
  for (const [id, [regular, sale]] of Object.entries(kits)) {
    assert.equal(Math.round(regular * 100), stripeCents[id]);
    assert.equal(during.isChristmasSale(id), true);
    assert.equal(during.halfPrice(regular), sale);
    for (const locale of ['fr', 'en']) assert.match(during.resolve({id}, locale).url, saleLinks[id][locale]);
    assert.equal(after.isChristmasSale(id), false);
    assert.equal(after.resolve({id}, 'fr').url, after.stripe[id] + '?locale=fr');
  }
  assert.equal(during.resolve({id: 'the-chefs-method'}, 'fr').url, during.stripe['the-chefs-method'] + '?locale=fr');
});

test('saved favorites recover the current price and link', () => {
  const old = {id: 'etsy-4633927809', price: 5.4, checkouts: {fr: {type: 'link', url: 'https://buy.stripe.com/old'}}};
  assert.equal(during.refreshItem(old).price, 5.39);
  assert.match(during.refreshItem(old).checkouts.fr.url, /4Vy1r\?locale=fr$/);
  assert.equal(after.refreshItem(old).price, 10.79);
  assert.equal(after.refreshItem(old).checkouts.fr.url, after.stripe[old.id] + '?locale=fr');
  assert.match(during.refreshItem({id: 'the-resonance-blueprint', price: 9.99}).checkout.url, /4Vy07\?locale=en$/);
});

test('products moved from Apple Books, Payhip and Etsy open Stripe in the right language', () => {
  const simplified = 'apple-books-6838911853', faceless = 'faceless-marketing-faceless-instagram-ebook-template';
  assert.match(during.resolve({id: simplified}, 'fr').url, /4Vy1u\?locale=fr$/);
  assert.match(during.resolve({id: simplified}, 'en').url, /4Vy1v\?locale=en$/);
  assert.equal(during.halfPrice(8.99), 4.49);
  assert.match(after.resolve({id: simplified}, 'fr').url, /4Vy0D\?locale=fr$/);
  assert.match(during.resolve({id: 'apple-books-6843052713'}, 'fr').url, /4Vy1j\?locale=fr$/);
  assert.match(during.resolve({id: 'apple-books-6843052713'}, 'en').url, /4Vy1k\?locale=en$/);
  for (const product of JSON.parse(read('data/products.json')))
    if (/^apple-books-/.test(product.id)) assert.equal(Math.round(product.price * 100), stripeCents[product.id], product.id);
  assert.equal(during.halfPrice(6.99), 3.49);
  assert.match(during.resolve({id: faceless}, 'fr').url, /4Vy03\?locale=fr$/);
  assert.match(during.resolve({id: faceless}, 'en').url, /4Vy02\?locale=en$/);
  for (const product of JSON.parse(read('data/products.json')))
    if (product.status === 'published' && product.price > 0) assert.equal(new URL(during.resolve(product, 'fr').url).hostname, 'buy.stripe.com', product.id);
});

test('the shop lists every published product, including those with one link per language', () => {
  const source = read('js/catalog.js');
  const start = source.indexOf('const payhipKeyFromUrl'), end = source.indexOf('const products = await syncEtsyPrices');
  const importLines = /const knownPayhipKeys[\s\S]*?(?=const uniqueProducts)/;
  const uniqueProducts = vm.runInNewContext(`(() => { ${source.slice(start, end).replace(importLines, '')} return uniqueProducts; })()`);
  const products = JSON.parse(read('data/products.json'));
  assert.deepEqual([...uniqueProducts(products)].map(p => p.id), products.map(p => p.id));
});
