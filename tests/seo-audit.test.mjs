import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { audit, readPage } from '../scripts/seo-audit.mjs';
import { articleLinks, addRelated, relatedIds, fillArticleGrid, fillCatalogGrid, fillCategory } from '../scripts/internal-links.mjs';
import { makeMatrix } from '../scripts/locale-routes.mjs';
import { categoryCovers, lightCover } from '../scripts/category-covers.mjs';

const json = async file => JSON.parse(await readFile(file,'utf8'));
const [articles, products, related] = await Promise.all(['data/articles.json','data/products.json','data/related-articles.json'].map(json));
const { entries } = await makeMatrix();
const page = (url,{title='Titre '+url,h1='<h1>x</h1>',body='',canonical='https://cdbprojects.com'+url,head=''}={}) => ({url,
  html:'<html><head><title>'+title+'</title><meta name="description" content="'+'d'.repeat(100)+'"><link rel="canonical" href="'+canonical+'">'+head+
  '</head><body><nav><a href="/fr/b/">menu</a></nav><main>'+h1+body+'</main></body></html>'});
const rules = (issues,url,level='bloquant') => issues.filter(i=>i.url===url && i.level===level).map(i=>i.rule);

test('every published article has related articles that exist, and never itself', () => {
  const ids = new Set(articles.map(a=>a.id));
  for (const a of articles.filter(a=>a.status==='published')) for (const lang of ['fr','en']) assert.ok(relatedIds(related,a.id,lang).length >= 3,a.id);
  for (const id of Object.keys(related)) for (const lang of ['fr','en']) {
    const list = relatedIds(related,id,lang);
    assert.ok(ids.has(id),id);
    assert.equal(new Set(list).size,list.length,id);
    for (const other of list) assert.ok(ids.has(other) && other!==id,id+' -> '+other);
  }
});

test('each language gets three related links to real addresses', () => {
  for (const lang of ['fr','en']) {
    const links = articleLinks(articles,entries,lang), routes = new Set(entries.map(e=>e.routes[lang]));
    for (const id of links.keys()) {
      const hrefs = readPage(addRelated('<main><article></article>\n</main>',id,lang,links,related)).links;
      assert.equal(hrefs.length,3,lang+' '+id);
      for (const href of hrefs) assert.ok(routes.has(href),href);
    }
  }
});

test('article and shop lists contain every address before JavaScript runs', async () => {
  for (const lang of ['fr','en']) {
    const links = articleLinks(articles,entries,lang);
    assert.equal(readPage(fillArticleGrid('<main><div id="articles-grid"></div></main>',links)).links.length,links.size);
    const shop = readPage(fillCatalogGrid(await readFile('shop.html','utf8'),entries,products,lang)).links;
    for (const e of entries.filter(e=>e.kind==='product' && e.routes[lang])) assert.ok(shop.includes(e.routes[lang]),e.id);
  }
});

test('the check reports blocking problems and ignores menu links', () => {
  const issues = audit([page('/fr/a/',{body:'<a href="/fr/b/">b</a>'}), page('/fr/b/',{h1:'',body:'[CHECK: mesure]'}),
    page('/fr/c/',{title:'Même'}), page('/fr/d/',{title:'même',canonical:'https://cdbprojects.com/fr/c/',head:'<meta name="robots" content="noindex">'})]);
  assert.deepEqual(rules(issues,'/fr/a/'),[]);
  assert.deepEqual(rules(issues,'/fr/b/'),['H1 absent','repère de brouillon visible']);
  assert.deepEqual(rules(issues,'/fr/c/'),['titre en double']);
  assert.deepEqual(rules(issues,'/fr/d/'),['noindex dans le sitemap','canonique différente']);
  assert.equal(issues.find(i=>i.url==='/fr/b/' && i.rule==='peu de liens internes').detail,'1 page(s)');
});

test('category pages show real products instead of an empty box, and link to each other', async () => {
  const categories = await json('data/category-pages.json'), files = Object.keys(categories);
  for (const file of files) {
    for (const id of categories[file].products) assert.ok(products.some(p=>p.id===id && p.status==='published'),id);
    for (const lang of ['fr','en']) {
      const html = fillCategory(await readFile(file,'utf8'),file,lang,categories,entries,products), { links } = readPage(html);
      assert.doesNotMatch(html,/category-empty|YOUR-PRODUCT-LINK/,file);
      assert.ok(links.filter(l=>/^\/(fr\/produits|en\/products)\//.test(l)).length >= 3,lang+' '+file);
      for (const other of files.filter(f=>f!==file)) assert.ok(links.includes(entries.find(e=>e.kind==='page' && e.files[lang]===other).routes[lang]),file+' -> '+other);
    }
  }
});
test('no page links to courses while none are sold', async () => {
  const { readdir } = await import('node:fs/promises');
  for (const file of (await readdir('.')).filter(f=>f.endsWith('.html') && f!=='courses-learning.html')) {
    assert.doesNotMatch(await readFile(file,'utf8'),/href="[^"]*(?:group=courses-training|\/courses-learning)/,file);
  }
});

test('category pages use light covers', async () => {
  for (const cover of categoryCovers()) {
    const light = lightCover(cover);
    if (/^https?:/.test(light)) continue; // Hosted elsewhere, already 600 px.
    const { size } = await stat('.'+decodeURIComponent(light.replace(/^\/?/,'/')));
    assert.ok(size < 150*1024,cover+' weighs '+Math.round(size/1024)+' KB on the category pages: run node scripts/category-covers.mjs');
  }
  assert.equal(lightCover('/assets/images/missing.png'),'/assets/images/missing.png');
});
