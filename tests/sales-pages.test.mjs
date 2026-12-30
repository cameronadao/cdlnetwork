import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8');
const pages = [
  {file:'offres/saint-valentin/index.html',lang:'fr',id:'the-valentines-day-blueprint',other:'/offers/valentines-day/',price:'7,99 €'},
  {file:'offers/valentines-day/index.html',lang:'en',id:'the-valentines-day-blueprint',other:'/offres/saint-valentin/',price:'€7.99'}
];
const products = JSON.parse(read('data/products.json'));
const window = {};
new Function('window',read('js/store-links.js'))(window);

for (const page of pages) test('sales page '+page.file,() => {
  const html = read(page.file), product = products.find(p=>p.id===page.id);
  const buys = [...html.matchAll(/<a\b[^>]*data-buy[^>]*href="([^"]+)"[^>]*>([^<]+)/g)];
  assert.ok(buys.length>=4);
  for (const [,href,label] of buys) {
    assert.equal(href,window.CDB_STORE_LINKS.resolve(product,page.lang).url);
    assert.ok(label.replace(/\u00a0/g,' ').includes(page.price),label);
  }
  assert.equal(Number(html.match(/data-price="([^"]+)"/)[1]),product.price);
  assert.match(html,/<meta name="robots" content="noindex, follow">/);
  assert.ok(html.includes('href="'+page.other+'"'));
  for (const [,src] of html.matchAll(/(?:src|srcset|href)="(\/(?:assets|css|js)\/[^"]+)"/g))
    assert.ok(existsSync(new URL('..'+src,import.meta.url)),src);
});
