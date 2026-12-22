import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { makeMatrix } from '../scripts/locale-routes.mjs';
import { isNonProduction } from '../netlify/functions/_shared/commerce.mjs';
import { normalizeNetlifyInquiry } from '../netlify/functions/_shared/netlify-inquiry.mjs';
import checkout from '../netlify/functions/create-checkout-session.mjs';
import download from '../netlify/functions/order-download.mjs';
import webhook from '../netlify/functions/stripe-webhook.mjs';

test('Preview blocks checkout, delivery and webhook before any external request', async () => {
  const request = () => new Request('https://deploy-preview-123--cdbprojects.netlify.app/api/checkout', {method:'POST'});
  assert.equal(isNonProduction(request(), {}), true);
  assert.equal(isNonProduction(new Request('https://cdbprojects.com/api/checkout'), {CONTEXT:'production'}), false);
  for (const handler of [checkout, webhook]) assert.equal((await handler(request())).status, 503);
  assert.equal((await download(new Request(request().url))).status, 503);
});

test('Netlify inquiries are filtered and use stable submission IDs', () => {
  const payload = {id:'abc',form_name:'project-inquiry',data:{name:'Example',email:'TEST@example.com',lead_source:'services_page',message:'Bonjour'}};
  const row = normalizeNetlifyInquiry(payload);
  assert.equal(row.email, 'test@example.com');
  assert.equal(row.id, normalizeNetlifyInquiry(payload).id);
  assert.equal(row.source, 'Netlify Forms');
  assert.equal(normalizeNetlifyInquiry({...payload,form_name:'other'}), null);
  assert.equal(normalizeNetlifyInquiry({...payload,data:{...payload.data,'bot-field':'spam'}}), null);
  assert.equal(normalizeNetlifyInquiry({...payload,data:{email:'invalid'}}), null);
});

test('Build produces reachable, unique bilingual routes and SEO metadata', async () => {
  const build = spawnSync(process.execPath, ['scripts/build-localized-routes.mjs'], {encoding:'utf8'});
  assert.equal(build.status, 0, build.stderr);
  const {entries,client} = await makeMatrix();
  const sitemap = await readFile('_site/sitemap.xml','utf8');
  const seen = new Set();
  for (const entry of entries) for (const [lang,route] of Object.entries(entry.routes)) {
    assert(!seen.has(route), route); seen.add(route);
    assert(!/[?]|\.html/.test(route));
    const html = await readFile('_site'+route+'index.html','utf8');
    assert(html.includes('rel="canonical" href="https://cdbprojects.com'+(entry.main?.[lang] || route)+'"'), route);
    assert.equal(sitemap.includes('<loc>https://cdbprojects.com'+route+'</loc>'), !entry.main, route);
    if (entry.main) assert(!sitemap.includes(entry.files.fr), entry.files.fr);
    if (entry.main) assert(!html.includes('hreflang="fr" href="https://cdbprojects.com'), route);
    else for (const [other,path] of Object.entries(entry.routes))
      assert(html.includes('hreflang="'+other+'" href="https://cdbprojects.com'+path+'"'), route);
    if (entry.kind==='product') assert(html.includes('data-cdb-product-seo-id="'+entry.id+'"'));
  }
  assert(seen.size > 100);
  assert(client.products && client.aliases['/notre-histoire.html']);
  const story = await readFile('_site/en/our-story/index.html','utf8');
  assert(story.includes('data-en-mobile=') && story.includes('data-en-desktop='));
  for (const name of ['mobile','web']) assert((await stat('_site/assets/videos/cdb-notre-histoire-en-'+name+'.mp4')).size > 1000000);
  // Only an old address with an explicit language is redirected, and only to an existing page.
  const rules = (await readFile('_site/_redirects','utf8')).split('\n').filter(line=>/ lang=(fr|en) /.test(line));
  assert(rules.length > 200);
  for (const rule of rules) {
    const [from,,to,status] = rule.split(' ');
    assert.equal(status,'301!'); assert.notEqual(from,to);
    assert((await stat('_site'+to+'index.html')).isFile(), rule);
  }
});
