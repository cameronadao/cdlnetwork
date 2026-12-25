import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeMatrix, origin } from '../scripts/locale-routes.mjs';
import { serviceSchemas, SERVICES } from '../scripts/service-schema.mjs';

const { entries } = await makeMatrix();
const parse = tags => tags.map(tag=>JSON.parse(tag.replace(/^<script[^>]*>|<\/script>$/g,'')));
const page = '<title>Site &amp; boutique | CDB Projects</title><meta name="description" content="Un texte &quot;exact&quot;.">';

test('every listed service is a real page in both languages',()=>{
  for (const file of Object.keys(SERVICES)) {
    const entry = entries.find(e=>e.kind==='page' && e.files.fr===file);
    assert.ok(entry?.routes.fr && entry.routes.en,file);
  }
});
test('a service page describes the service without price or rating',()=>{
  const entry = entries.find(e=>e.files.fr==='web-design.html'), url = origin+entry.routes.fr;
  const [service,crumbs] = parse(serviceSchemas(page,entry,'fr',url));
  assert.equal(service['@type'],'Service');
  assert.equal(service.name,'Site & boutique');
  assert.equal(service.description,'Un texte "exact".');
  assert.equal(service.url,url);
  for (const key of ['offers','aggregateRating','review']) assert.ok(!(key in service));
  assert.deepEqual(crumbs.itemListElement.map(i=>i.name),['Accueil','Prestations','Site & boutique']);
});
test('other pages receive no service data',()=>{
  const shop = entries.find(e=>e.files.fr==='shop.html');
  assert.deepEqual(serviceSchemas(page,shop,'fr',origin+shop.routes.fr),[]);
});
test('every page footer leads to the quote form, the shop and business development',async()=>{
  for (const file of ['index.html','shop.html','articles.html','web-design.html','refund-policy.html']) {
    const html = await readFile(file,'utf8'), footer = html.slice(html.lastIndexOf('<footer'));
    for (const link of ['href="/devis"','href="/quote"','href="/shop.html"','href="/business-development"']) assert.ok(footer.includes(link),file+' '+link);
  }
});
