import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const json = async file => JSON.parse(await readFile(new URL('../data/'+file,import.meta.url),'utf8'));
const categories = await json('categories.json');
const products = await json('products.json');
const translations = await json('translations.json');
const nodes = categories.flatMap(c => [c,...c.subcategories.flatMap(s => [s,...(s.sections || [])])]);
const filed = nodes.flatMap(n => n.products);

test('every product published on the site has a category', () => {
  const missing = products.filter(p => p.status==='published' && !filed.includes(p.id)).map(p => p.id);
  assert.deepEqual(missing,[], 'add these products to data/categories.json');
});

test('categories only name products that exist on the site or in the shop feeds', () => {
  const known = new Set(products.map(p => p.id));
  assert.deepEqual(filed.filter(id => !known.has(id) && !/^(?:etsy|apple-books)-\d+$/.test(id)),[]);
});

test('category addresses, old and new, each lead to one place', () => {
  const main = categories.flatMap(c => [c.id,...(c.aliases || [])]);
  const sub = categories.flatMap(c => c.subcategories.flatMap(s => [s.id,...(s.aliases || []),...(s.sections || []).map(x => x.id)]));
  for (const list of [main,sub]) assert.equal(new Set(list).size,list.length);
});

test('every category name has a French translation', () => {
  assert.deepEqual(nodes.map(n => n.name).filter(name => !(name in translations.fr)),[]);
});

test('a product has at most one subcategory per category', () => {
  for (const c of categories) {
    const ids = [...c.products,...c.subcategories.flatMap(s => [...s.products,...(s.sections || []).flatMap(x => x.products)])];
    assert.equal(new Set(ids).size,ids.length,c.id);
  }
});

test('the menu of every page lists the current categories', async () => {
  const html = await readFile(new URL('../shop.html',import.meta.url),'utf8');
  const links = [...html.matchAll(/<li><a href="\/shop\.html\?audience=([a-z-]+)"/g)].map(m => m[1]);
  assert.deepEqual(links,categories.map(c => c.id));
});
