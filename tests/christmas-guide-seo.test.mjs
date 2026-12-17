import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import handle, { renderGuide } from '../netlify/_shared/christmas-guide-seo.mjs';
import catalog from '../data/products.json' with {type:'json'};

const base = await readFile(new URL('../product.html', import.meta.url), 'utf8');
const item = catalog.find(x=>x.id==='ultimate-guide-stress-free-christmas');
const root = 'https://cdbprojects.com/product.html';
const path = (lang, host=root) => host + '?id=' + item.id + '&lang=' + lang;

test('shared production template is not modified', () => {
  assert.match(base, /<title>Product \| CDB Projects<\/title>/);
  assert.match(base, /<h1>Loading product…<\/h1>/);
});

for (const lang of ['fr','en']) {
  test(lang + ': HTTP response contains entire localized product fallback before JS', async () => {
    const url = path(lang);
    const response = await handle(new Request(url), {
      next: async () => new Response(base, {headers:{'content-type':'text/html','etag':'before','content-length':'52','content-encoding':'gzip'}})
    });
    const text = await response.text();
    const meta = item.translations[lang];
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('etag'), null);
    assert.equal(response.headers.get('content-length'), null);
    assert.equal(response.headers.get('content-encoding'), null);
    assert.equal(response.headers.get('x-robots-tag'), null);
    assert.equal(response.headers.get('netlify-cdn-cache-control'),'no-store');
    assert.ok(text.includes('<html lang="'+lang+'" data-cdb-guide-seo>'));
    assert.ok(text.includes('<title>'+meta.title+' | CDB Projects</title>'));
    assert.ok(text.includes('<h1>'+meta.title+'</h1>'));
    assert.ok(text.includes('content="'+meta.shortDescription+'"'));
    assert.ok(text.includes(meta.description));
    assert.ok(text.includes('src="'+item.covers[lang]+'"'));
    assert.ok(text.includes('href="'+item.purchaseUrl[lang]+'"'));
    assert.ok(text.includes('rel="canonical" href="'+url.replace('&','&amp;')+'"'));
    for (const alternate of ['fr','en','x-default']) {
      assert.ok(text.includes('hreflang="'+alternate+'" href="'+path(alternate==='x-default' ? 'en' : alternate).replace('&','&amp;')+'"'));
    }
    const schema = JSON.parse(text.match(/<script type="application\/ld\+json" id="product-structured-data">(.*?)<\/script>/)[1]);
    assert.equal(schema.name, meta.title);
    assert.equal(schema.url, url);
    assert.doesNotMatch(text,/Loading product…/);
    assert.equal((text.match(/<link rel="canonical"/g)||[]).length,1);
    assert.ok(text.includes('src="/js/product-detail.js" defer'));
    assert.ok(text.includes('src="/js/checkout.js" defer'));
    assert.equal(item.price,6.99);
  });
}
test('preview host noindex; original canonical maintained', async () => {
  const response = await handle(new Request(path('fr','https://preview.example/product.html')),{
    next: async () => new Response(base,{headers:{'content-type':'text/html'}})
  });
  assert.equal(response.headers.get('x-robots-tag'),'noindex');
  assert.match(await response.text(), /rel="canonical" href="https:\/\/cdbprojects\.com\//);
});
test('unknown, missing, ambiguous or other routes skip the pilot', async () => {
  for (const url of [root, root+'?id=another&lang=fr',path('de'), path('fr')+'&lang=en',path('en')+'&id=other',root.replace('product','shop')+'?id='+item.id+'&lang=en']) {
    assert.equal(await handle(new Request(url), {next:()=>assert.fail('unexpected intervention')}),undefined);
  }
  assert.equal(await handle(new Request(path('fr'),{method:'POST'}),{next:()=>assert.fail('unexpected intervention')}),undefined);
});
test('a later template change fails open',()=>{
  const changed=base.replace('Loading product…','Template changed');
  assert.equal(renderGuide(changed,'fr'),changed);
});
test('upstream non-200 remains unchanged',async()=>{
  const upstream=new Response('not found',{status:404});
  assert.equal(await handle(new Request(path('fr')),{next:async()=>upstream}),upstream);
});
