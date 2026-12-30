import {test, afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {etsyClient} from '../netlify/functions/_shared/etsy.mjs';
import {readdirSync, readFileSync} from 'node:fs';
import {handleEtsyProducts, STRIPE_PRICES} from '../netlify/functions/etsy-products.mjs';
import {ENGLISH_LISTINGS} from '../netlify/functions/_shared/etsy-english.mjs';

const realFetch = globalThis.fetch, realWarn = console.warn;
afterEach(() => { globalThis.fetch = realFetch; console.warn = realWarn; });

const IDS = Array.from({length: 73}, (_, i) => String(1000 + i));
const listing = (id, images = true) => ({
  listing_id: Number(id), shop_id: 7, state: 'active', listing_type: 'download', title: 'Product ' + id,
  description: 'Text', language: 'en', is_taxable: true, price: {amount: 499, divisor: 100, currency_code: 'EUR'},
  ...(images ? {images: [{url_fullxfull: `https://i.etsystatic.com/${id}.jpg`}]} : {})
});
const reply = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {status, headers});

// `single` and `batch` decide how the fake Etsy answers each kind of call.
function etsy({ids = IDS, batch = wanted => reply({results: wanted.map(id => listing(id))}), single = id => reply(listing(id)), shop} = {}) {
  const calls = [];
  console.warn = () => {};
  globalThis.fetch = async url => {
    const {pathname, searchParams} = new URL(url);
    calls.push(pathname);
    if (pathname.endsWith('/listings/4622518758')) return reply({shop_id: 7});
    if (pathname.endsWith('/listings/batch')) return batch(searchParams.get('listing_ids').split(','), calls);
    if (pathname.endsWith('/listings/active')) return shop ? shop() : reply({count: ids.length, results: ids.map(id => listing(id, false))});
    return single(pathname.split('/').pop(), calls);
  };
  return calls;
}
const memory = (products = []) => ({products, writes: 0, async read() { return this.products; }, async write(p) { this.products = p; this.writes += 1; }});
const run = async (store, query = '') => {
  const response = await handleEtsyProducts(new Request('https://cdbprojects.com/api/etsy-products' + query),
    {store, client: etsyClient('key:secret', {backoff: 1, budget: 3000})});
  return {status: response.status, cdn: response.headers.get('netlify-cdn-cache-control'), ...await response.json()};
};

test('the whole shop is read in three calls and saved', async () => {
  const calls = etsy(), store = memory();
  const result = await run(store);
  assert.equal(result.count, 73);
  assert.equal(result.products[0].price, 5.99);
  assert.equal(calls.length, 3);
  assert.equal(store.writes, 1);
  assert.match(result.cdn, /s-maxage=300/);
});

test('rate-limited calls are retried', async () => {
  let refusals = 2;
  etsy({batch: ids => refusals-- > 0 ? reply({}, 429, {'retry-after': '0'}) : reply({results: ids.map(id => listing(id))})});
  assert.equal((await run(memory())).count, 73);
});

test('listings missing from the group call are read one by one, never more than three at once', async () => {
  let active = 0, peak = 0;
  etsy({
    batch: ids => reply({results: ids.slice(20).map(id => listing(id))}),
    single: async id => { peak = Math.max(peak, ++active); await new Promise(r => setTimeout(r, 2)); active -= 1; return reply(listing(id)); }
  });
  const store = memory();
  assert.equal((await run(store)).count, 73);
  assert(peak <= 3, String(peak));
  assert.equal(store.writes, 1);
});

test('listings Etsy refuses keep their saved details with the current price', async () => {
  etsy();
  const store = memory();
  await run(store);
  store.products[0].price = 1;
  etsy({batch: ids => reply({results: ids.slice(5).map(id => listing(id))}), single: () => reply({}, 429)});
  const result = await run(store);
  assert.equal(result.count, 73);
  assert.equal(result.products[0].cover, 'https://i.etsystatic.com/1000.jpg');
  assert.equal(result.products[0].price, 5.99);
  assert.equal(store.writes, 1, 'an incomplete answer must not replace the saved copy');
  assert.match(result.cdn, /s-maxage=30$/);
});

test('an unavailable shop serves the saved copy, or an error without one', async () => {
  etsy();
  const store = memory();
  await run(store);
  etsy({shop: () => reply({}, 503)});
  assert.equal((await run(store)).count, 73);
  assert.equal((await run(memory())).status, 502);
});

test('removed listings disappear', async () => {
  etsy();
  const store = memory();
  await run(store);
  etsy({ids: IDS.slice(1)});
  const result = await run(store);
  assert.equal(result.count, 72);
  assert(!result.products.some(p => p.etsyListingId === IDS[0]));
});

test('a product page survives an Etsy failure but not a removed listing', async () => {
  etsy();
  const store = memory();
  await run(store);
  etsy({single: () => reply({}, 429)});
  assert.equal((await run(store, '?listing_id=1003')).products[0].id, 'etsy-1003');
  etsy({single: () => reply({}, 404)});
  assert.equal((await run(store, '?listing_id=1003')).count, 0);
  assert.equal((await run(store, '?listing_id=abc')).status, 400);
});

test('a retired listing stays hidden, even in the saved copy', async () => {
  const retired = '4516622469', ids = ['1000', retired];
  etsy({ids});
  assert.deepEqual((await run(memory())).products.map(p => p.etsyListingId), ['1000']);
  assert.equal((await run(memory(), '?listing_id=' + retired)).count, 0);
  const saved = ids.map(id => ({etsyListingId: id, title: 'Saved ' + id}));
  etsy({ids, shop: () => reply({}, 500), single: () => reply({}, 500)});
  assert.deepEqual((await run(memory(saved))).products.map(p => p.etsyListingId), ['1000']);
  assert.notEqual((await run(memory(saved), '?listing_id=' + retired)).count, 1);
});

test('Speaking Yoruba is no longer sold, but past buyers keep their file', async () => {
  const id = '4573859880', read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  etsy({ids: ['1000', id]});
  assert.deepEqual((await run(memory())).products.map(p => p.etsyListingId), ['1000']);
  assert.equal((await run(memory(), '?listing_id=' + id)).count, 0);
  for (const file of ['js/store-links.js', 'data/categories.json', 'scripts/stripe-catalog-links.mjs']) assert(!read(file).includes(id), file);
  assert(JSON.parse(read('netlify/functions/_shared/delivery-assets.json'))['etsy-' + id]?.length);
  assert(read('netlify/functions/stripe-webhook.mjs').includes('etsy-' + id));
});

test('the old Kituba guide leads to the new book, but past buyers keep their own file', async () => {
  const id = '4556937409', read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  etsy({ids: ['1000', id]});
  assert.deepEqual((await run(memory())).products.map(p => p.etsyListingId), ['1000']);
  for (const file of ['js/store-links.js', 'data/categories.json', 'scripts/stripe-catalog-links.mjs']) assert(!read(file).includes(id), file);
  const products = JSON.parse(read('data/products.json'));
  assert.equal(products.find(p => p.aliasIds?.includes('etsy-' + id))?.id, 'learning-kituba');
  const { resolveCatalogId } = await import('../netlify/functions/_shared/commerce.mjs');
  assert.equal(resolveCatalogId('etsy-' + id, products), 'etsy-' + id);
  assert(JSON.parse(read('netlify/functions/_shared/delivery-assets.json'))['etsy-' + id].every(file => file.path.includes('Maitriser_le_Kituba')));
  assert.match(read('_redirects'), new RegExp('/fr/produits/etsy-' + id + '/? /fr/produits/learning-kituba/ 301!'));
});

test('the Online Business Startup Guide leads to the new edition, but past buyers keep their own files', async () => {
  const id = '4569454342', read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  etsy({ids: ['1000', id]});
  assert.deepEqual((await run(memory())).products.map(p => p.etsyListingId), ['1000']);
  for (const file of ['js/store-links.js', 'data/categories.json', 'scripts/stripe-catalog-links.mjs']) assert(!read(file).includes(id), file);
  const products = JSON.parse(read('data/products.json'));
  assert.equal(products.find(p => p.aliasIds?.includes('etsy-' + id))?.id, 'the-first-revenue-stream');
  const { resolveCatalogId } = await import('../netlify/functions/_shared/commerce.mjs');
  assert.equal(resolveCatalogId('etsy-' + id, products), 'etsy-' + id);
  assert(JSON.parse(read('netlify/functions/_shared/delivery-assets.json'))['etsy-' + id].every(file => file.path.includes('Online_Business_Startup_Guide')));
  assert.match(read('_redirects'), new RegExp('/fr/produits/etsy-' + id + '/ /fr/produits/the-first-revenue-stream/ 301!'));
});

test('listings sold through Stripe show the amount Stripe charges, even if the Etsy price changes', async () => {
  const source = readFileSync(new URL('../js/store-links.js', import.meta.url), 'utf8');
  const linked = [...source.matchAll(/^    "etsy-(\d+)": "https/gm)].map(match => match[1]);
  assert.deepEqual(Object.keys(STRIPE_PRICES).sort(), linked.sort());
  const cents = Object.fromEntries(JSON.parse(readFileSync(new URL('../scripts/stripe-catalog-links.mjs', import.meta.url), 'utf8')
    .match(/const catalogue = (\[[\s\S]*?\n\]);/)[1]).map(([id,, amount]) => [id, amount]));
  for (const id of linked) assert.equal(Math.round(STRIPE_PRICES[id] * 100), cents['etsy-' + id], id);
  etsy({ids: ['4556210697', '1001']});
  const {products} = await run(memory());
  assert.deepEqual(products.map(p => p.price), [10.79, 5.99]);
});

test('the replaced Bible Study Toolkit listing is hidden and its old address opens the kept one', async () => {
  etsy({ids: ['4556210697', '4555880902']});
  assert.deepEqual((await run(memory())).products.map(p => p.id), ['etsy-4556210697']);
  const [kept] = (await run(memory(), '?listing_id=4555880902')).products;
  assert.equal(kept.id, 'etsy-4556210697');
  assert.deepEqual(kept.aliasIds, ['etsy-4555880902']);
});

test('the product page shows the language of the product, not the language of the Etsy shop', async () => {
  const texts = {
    1001: 'This planner is made for you and your team, with the tools to grow.',
    1002: 'Ce guide est fait pour vous et pour les équipes, avec une méthode simple.',
    4617045137: 'Ce guide n’est pas un livre. Fichier PDF, téléchargement instantané pour vous et les équipes.',
    4626092201: 'Les fiches pour vous et les équipes.'
  };
  etsy({ids: Object.keys(texts), batch: ids => reply({results: ids.map(id => ({...listing(id), language: 'fr', description: texts[id]}))})});
  const products = Object.fromEntries((await run(memory())).products.map(p => [p.etsyListingId, p]));
  assert.equal(products[1001].language, 'en');
  assert.equal(products[1002].language, 'fr');
  assert.equal(products[4617045137].language, 'en');
  assert.match(products[4617045137].description, /Fichier Word/);
  assert.deepEqual(products[4626092201].language, ['en', 'fr']);
});

test('a listing described in French offers its English text on the English page only', async () => {
  const id = '4623098079', french = 'Votre carte de tarifs devrait ressembler à votre studio, pas à un document Word.';
  etsy({ids: [id, '1000'], batch: ids => reply({results: ids.map(item => ({...listing(item), description: item === id ? french : 'Text'}))})});
  const products = Object.fromEntries((await run(memory())).products.map(product => [product.etsyListingId, product]));
  assert.equal(products[id].description, french);
  assert.deepEqual(Object.keys(products[id].translations), ['en']);
  assert.match(products[id].translations.en.description, /^Your price list should look like your studio/);
  assert.equal(products[id].translations.en.shortDescription, 'Your price list should look like your studio, not like a Word document.');
  assert.equal('translations' in products[1000], false);
});

test('every English listing text is complete, in English and short enough for a card', () => {
  for (const [id, {title, description}] of Object.entries(ENGLISH_LISTINGS)) {
    assert(Object.hasOwn(STRIPE_PRICES, id), id);
    assert(description.split('\n\n')[0].length <= 160, id);
    assert.doesNotMatch(`${title || ''} ${description}`, /(?<!\p{L})(?:vous|votre|les|des|pour|avec)(?!\p{L})|&#39;|\[/u, id);
  }
});

for (const [id, name] of [['4626092201', 'business-startup-kit'], ['4617045137', 'ai-marketing-desk-guide-portrait'], ['4479121975', 'ai-marketing-seo-four-guides'], ['4623387359', 'beauty-studio-welcome-guide'],
  ['4649449763', 'kids-flash-cards-routine'], ['4649437358', 'beauty-gift-loyalty-cards'], ['4649403230', 'six-printable-posters']]) {
  test(`${name} shows its own cover in each language`, async () => {
    etsy({ids: [id]});
    const [product] = (await run(memory())).products;
    for (const lang of ['fr', 'en']) {
      assert(product.covers[lang].endsWith(`/${name}-cover-${lang}.jpg`));
      assert(readFileSync(new URL('..' + product.covers[lang], import.meta.url)).length > 1000);
    }
  });
}

test('characters encoded by Etsy are shown as plain text', async () => {
  etsy({ids: ['1000'], batch: () => reply({results: [{...listing('1000'), title: 'L&#39;id&eacute;e &amp; l&#39;offre', description: 'Le &quot;kit&quot; d&#39;essai &lt;b&gt;'}]})});
  const [product] = (await run(memory())).products;
  assert.equal(product.title, "L'id&eacute;e & l'offre");
  assert.equal(product.description, 'Le "kit" d\'essai &lt;b&gt;');
});

test('the AI and SEO set announces the four guides it delivers, in both languages', async () => {
  const id = '4479121975';
  etsy({ids: [id], batch: () => reply({results: [{...listing(id), title: 'Complete Bundle', description: 'What is inside: 10. How Machine Learning'}]})});
  const [product] = (await run(memory())).products;
  assert.equal(product.price, 1.19);
  assert.equal(product.language, 'en');
  assert.match(product.title, /4 guides PDF/);
  for (const text of [product, product.translations.en]) {
    assert.equal(text.description.match(/^- \*\*/gm).length, 4);
    assert.doesNotMatch(text.description, /10\. How/);
  }
});

test('corrected listing texts match the delivered files', async () => {
  const id = '4624836019';
  etsy({ids: [id], batch: () => reply({results: [{...listing(id), title: 'Salon Client Guide | Editable Canva', description: '1 fichier PowerPoint (20 pages, format A4 portrait) — à convertir en PDF pour l&#39;envoi client, ou à personnaliser'}]})});
  const [product] = (await run(memory())).products;
  assert.equal(product.title, 'Salon Client Guide | Editable PowerPoint');
  assert.match(product.description, /24 pages par langue, au format portrait 4:5/);
  assert.doesNotMatch(product.description, /20 pages|A4/);
});

test('nothing on the site sends a product to its Etsy listing', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const pages = readdirSync(new URL('..', import.meta.url)).filter(file => file.endsWith('.html'));
  for (const file of [...pages, 'data/articles.json']) assert.doesNotMatch(read(file), /etsy\.com\/[^"]*listing\//, file);
  // The shop only imports the listings that are paid for on the site.
  assert.match(read('js/catalog.js'), /Object\.hasOwn\(window\.CDB_STORE_LINKS\?\.stripe \|\| \{\}, product\?\.id\)/);
});

test('every Etsy listing sold here has a payment link, a price and files to deliver', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const links = read('js/store-links.js'), webhook = read('netlify/functions/stripe-webhook.mjs');
  const assets = JSON.parse(read('netlify/functions/_shared/delivery-assets.json'));
  for (const id of ['4649449763', '4649437358', '4649403230']) {
    assert.match(links, new RegExp(`"etsy-${id}": "https://buy\\.stripe\\.com/`), id);
    assert(webhook.includes(`"etsy-${id}": {`), id);
    assert(STRIPE_PRICES[id] > 0 && assets['etsy-' + id].length > 1, id);
  }
});
