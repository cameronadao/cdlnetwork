import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import handle, { renderProductSeo, resolveProduct, supportedLocales } from '../netlify/_shared/product-seo.mjs';
import catalog from '../data/products.json' with {type:'json'};

const base = await readFile(new URL('../product.html', import.meta.url), 'utf8');
const root = 'https://cdbprojects.com/product.html';
const path = (id,lang,host=root) => host + '?id=' + id + (lang ? '&lang=' + lang : '');
const html = ()=>new Response(base,{headers:{'content-type':'text/html','etag':'before','content-length':'52','content-encoding':'gzip'}});
const id='ultimate-guide-stress-free-christmas';
const route = (id,lang) => 'https://cdbprojects.com/'+lang+(lang==='fr' ? '/produits/' : '/products/')+id+'/';
const alternate=(product,lang,l)=>'hreflang="'+l+'" href="'+route(product.id,lang)+'"';

test('48 explicit catalog variants have crawlable, escaped content and a stable canonical',()=>{
  let checked=0;
  for (const product of catalog.filter(p=>p.status==='published')) {
    for(const lang of ['fr','en']){
      const text=renderProductSeo(base,product,lang);
      assert.notEqual(text,base,product.id+' '+lang);
      assert.match(text,/<h1>[^<]+<\/h1>/);
      assert.match(text,/<title>[^<]+ \| CDB Projects<\/title>/);
      assert.ok(text.includes('<html lang="'+lang+'" data-cdb-product-seo-id="'+product.id+'"'));
      const supported=supportedLocales(product), canonicalLang = supported.includes(lang) ? lang : supported[0] || 'en';
      assert.ok(text.includes('rel="canonical" href="'+route(product.id,canonicalLang)+'"'));
      assert.equal((text.match(/<link rel="canonical"/g)||[]).length,1);
      assert.equal((text.match(/<link rel="alternate"/g)||[]).length,supported.length ? supported.length+1 : 0);
      for (const l of supported) assert.ok(text.includes(alternate(product,l,l)));
      assert.ok(text.includes('src="/js/product-detail.js" defer'));
      assert.ok(text.includes('src="/js/checkout.js" defer'));
      assert.doesNotMatch(text,/Loading product…/);
      assert.doesNotMatch(text,/<a class="product-detail-buy"/);
      checked++;
    }
  }
  assert.ok(checked>=48);
});
for (const lang of ['fr','en']) test(lang + ' guide page names the product and no longer sends buyers to Apple Books',async()=>{
  const item=catalog.find(p=>p.id===id);
  const moved=await handle(new Request(path(id,lang)+'&utm_source=linkedin'),{next:()=>assert.fail('unexpected render')});
  assert.equal(moved.status,301);
  assert.equal(moved.headers.get('location'),route(id,lang)+'?utm_source=linkedin');
  const text=renderProductSeo(base,item,lang);
  assert.ok(text.includes('<h1>'+item.translations[lang].title+'</h1>'));
  assert.doesNotMatch(text,/books\.apple\.com/);
});
test('a plain product link is rendered without stale headers',async()=>{
  const response=await handle(new Request(path(id)),{next:html});
  const text=await response.text();
  assert.match(text,/<h1>[^<]+<\/h1>/);
  assert.equal(response.headers.get('etag'),null);
  assert.equal(response.headers.get('content-length'),null);
  assert.equal(response.headers.get('content-encoding'),null);
  assert.equal(response.headers.get('netlify-cdn-cache-control'),'no-store');
  assert.equal(response.headers.get('x-robots-tag'),null);
});
test('preview host noindex and default locale work with a plain product link',async()=>{
  const response=await handle(new Request(path(id,null,'https://preview.example/product.html')),{next:html});
  assert.equal(response.headers.get('x-robots-tag'),'noindex');
  assert.ok((await response.text()).includes('rel="canonical" href="'+route(id,'en')+'"'));
});
test('Etsy, Payhip and Apple resolve through existing read-only feeds including aliases',async()=>{
  for(const [request,id,feed] of [['etsy-123','etsy-123','etsy-products?listing_id=123&catalog_version=20261206'],['payhip-Ab12','payhip-Ab12','payhip-products?product_key=Ab12'],['apple-books-23','apple-books-24','apple-books?catalog_version=20261213']]){
    const product={id,title:'An item',description:'The guide',status:'published',language:'en',aliasIds:[request]};
    let called=0;
    const match=await resolveProduct(request,'https://preview.example',async(url,options)=>{
      called++; assert.equal(url.href,'https://preview.example/api/'+feed); assert.equal(options.redirect,'error');
      return Response.json({products:[{id:'mismatch'},product]});
    });
    assert.equal(match.id,id); assert.equal(called,1);
  }
  assert.equal(await resolveProduct('etsy-123','https://preview.example',async()=>{throw Error('offline');}),null);
  assert.equal(await resolveProduct('apple-books-bad','https://preview.example',()=>assert.fail('unexpected fetch')),null);
  assert.equal((await resolveProduct(id,'https://preview.example',()=>assert.fail('unexpected fetch'))).id,id);
});
test('Netlify preview Etsy reads the public production feed without credentials', async()=>{
  const item=await resolveProduct('etsy-123','https://deploy-preview-49--cdbprojects.netlify.app',async(url,options)=>{
    assert.equal(url.origin,'https://cdbprojects.com');
    assert.equal(url.searchParams.get('listing_id'),'123');
    assert.equal(options.headers.Authorization,undefined);
    return Response.json({products:[{id:'etsy-123'}]});
  });
  assert.equal(item.id,'etsy-123');
});
test('other routes and ambiguous query parameters are untouched',async()=>{
  for(const url of [path(id,'fr')+'&lang=en',path(id,'en')+'&id=other',path(id,'fr',root.replace('product','shop'))])
    assert.equal(await handle(new Request(url),{next:()=>assert.fail('unexpected intervention')}),undefined);
  assert.equal(await handle(new Request(path(id,'fr'),{method:'POST'}),{next:()=>assert.fail('unexpected intervention')}),undefined);
});
test('a missing or unknown product answers 404 and is not indexed',async()=>{
  for (const url of [root,root+'?id=another&lang=fr']) {
    const response=await handle(new Request(url),{next:html});
    assert.equal(response.status,404);
    assert.equal(response.headers.get('x-robots-tag'),'noindex');
  }
});
test('the published offer never differs from the price shown',()=>{
  const offer=product=>JSON.parse(renderProductSeo(base,product,'fr').match(/id="product-structured-data">([\s\S]*?)<\/script>/)[1]).offers;
  const chef=catalog.find(p=>p.id==='the-chefs-method');
  assert.equal(offer(chef).price,chef.price);
  if (Date.now()<Date.parse('2026-12-27T00:00:00+01:00')) assert.equal(offer(catalog.find(p=>p.id===id)),undefined);
});
test('the site build, which reads its own copy of the catalogue, still publishes the offer',()=>{
  const bible=structuredClone(catalog.find(p=>p.id==='the-bible-explained-a-complete-guide-to-the-66-books'));
  for (const lang of ['fr','en']) {
    const {offers}=JSON.parse(renderProductSeo(base,bible,lang).match(/id="product-structured-data">([\s\S]*?)<\/script>/)[1]);
    assert.equal(offers.price,bible.price);
    assert.equal(offers.priceCurrency,'EUR');
  }
});
test('upstream errors, unpublished products, or future template changes fail open',async()=>{
  const upstream=new Response('not found',{status:404});
  assert.equal(await handle(new Request(path(id)),{next:async()=>upstream}),upstream);
  const product=catalog[0];
  const changed=base.replace('Loading product…','Template changed');
  assert.equal(renderProductSeo(changed,product,'fr'),changed);
  assert.equal(renderProductSeo(base,{...product,status:'draft'},'fr'),base);
});
test('provider content cannot inject tags, internal links or free file URLs',()=>{
  const product={id:'payhip-stub',status:'published',language:'en',title:'</h1><svg/onload=alert(1)>H & L',description:'A useful &amp; readable guide.',cover:'javascript:alert(1)',downloadUrl:'https://example.com/private-file',purchaseUrl:'https://example.com/admin'};
  const text=renderProductSeo(base,product,'en');
  assert.match(text,/<h1>H &amp; L<\/h1>/);
  assert.doesNotMatch(text,/javascript:alert|<svg\/onload|private-file|example\.com\/admin/);
});
