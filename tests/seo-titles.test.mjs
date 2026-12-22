import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeMatrix } from '../scripts/locale-routes.mjs';
import { applySeo, seoFor, withBrand, TITLE_MAX } from '../scripts/seo.mjs';
import { renderProductSeo } from '../netlify/_shared/product-seo.mjs';

const json = async file => JSON.parse(await readFile(file,'utf8'));
const [seo, articles, products] = await Promise.all(['data/seo.json','data/articles.json','data/products.json'].map(json));
const { entries } = await makeMatrix();
const decode = s => s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');

test('every localized route has its own title and a usable description', async () => {
  const titles = new Map(), descriptions = new Map();
  for (const entry of entries) for (const [lang,route] of Object.entries(entry.routes)) {
    let html = await readFile(entry.files[lang],'utf8');
    if (entry.kind==='product') html = renderProductSeo(html,products.find(p=>p.id===entry.id),lang);
    html = applySeo(html,lang,seoFor(entry,lang,{seo,articles}));
    const title = decode(html.match(/<title>([\s\S]*?)<\/title>/)[1]);
    const description = decode(html.match(/<meta\s+name="description"\s+content="([^"]*)"/)[1]);
    if (!['/fr/','/en/','/fr/e-commerce/','/en/e-commerce/'].includes(route))
      assert.ok(title.length <= TITLE_MAX, route+' title: '+title.length);
    assert.ok(description.length >= 65 && description.length <= 175, route+' description: '+description.length);
    assert.doesNotMatch(description,/…$/,route);
    // One source file may be reachable at two addresses; different files must never share a title.
    const source = entry.kind==='product' ? entry.id+lang : entry.files[lang];
    for (const [map,value] of [[titles,title],[descriptions,description]]) {
      const previous = map.get(value);
      if (previous) assert.ok(previous.source===source && entry.kind!=='product' && !seo.pages[source],
        route+' repeats '+previous.route+': '+value);
      else map.set(value,{source,route});
    }
  }
});

test('titles keep the brand only when it fits, and values are escaped once', () => {
  assert.equal(withBrand('Ebooks'),'Ebooks | CDB Projects');
  assert.equal(withBrand('Ebooks | CDB Projects'),'Ebooks | CDB Projects');
  assert.equal(withBrand('x'.repeat(60)),'x'.repeat(60));
  const html = applySeo('<html lang="fr"><head><title>a</title></head></html>','fr',{title:'A & "B"',description:'$& <c>'});
  assert.match(html,/<title>A &amp; &quot;B&quot; \| CDB Projects<\/title>/);
  assert.match(html,/name="description" content="\$&amp; &lt;c&gt;"/);
  assert.match(html,/<html data-cdb-seo="fr"/);
});

test('each article page loads its own article', async () => {
  for (const article of articles) {
    const urls = typeof article.url==='string' ? [article.url] : Object.values(article.url);
    for (const url of new Set(urls.map(u=>new URL(u,'https://cdbprojects.com').pathname))) {
      const id = (await readFile(url.slice(1),'utf8')).match(/data-article-id="([^"]+)"/)?.[1];
      if (id) assert.equal(id,article.id,url);
    }
  }
});

test('six articles have one main address, shared by their older addresses', async () => {
  const secondary = entries.filter(entry=>entry.main);
  assert.equal(secondary.length,6);
  const articleRoutes = new Set(entries.filter(e=>e.kind==='article').flatMap(e=>Object.values(e.routes)));
  for (const entry of secondary) for (const lang of ['fr','en']) assert.ok(articleRoutes.has(entry.main[lang]),entry.files[lang]);
  const main = file => secondary.find(e=>e.files.fr===file).main;
  assert.match(main('visual-identity-beauty-salon.html').fr,/^\/en\/articles\//);
  assert.match(main('conseils-apres-soin-beaute-support-ecrit.html').en,/^\/fr\/articles\//);
});
