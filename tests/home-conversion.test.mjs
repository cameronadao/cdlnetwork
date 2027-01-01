import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const home = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('homepage guides visitors from the offer to proof and contact', () => {
  const anchors = ['home', 'services', 'portfolio', 'testimonials', 'products', 'about', 'faq', 'contact', 'newsletter'];
  let previous = -1;
  for (const id of anchors) {
    const position = home.indexOf(`id="${id}"`, home.indexOf('<main>'));
    assert.ok(position > previous, `${id} must exist in the expected order`);
    previous = position;
  }
});

test('offer cards have bilingual labels and working local destinations', async () => {
  const offers = home.slice(home.indexOf('<section class="conversion-offers'), home.indexOf('<section class="portfolio'));
  for (const route of ['web-design', 'ai-content', 'business-development', 'digital-products']) {
    assert.ok(offers.includes(`href="/${route}"`));
    await readFile(new URL(`../${route}.html`, import.meta.url));
  }
  assert.match(offers, /data-home-lang="fr"/);
  assert.match(offers, /data-home-lang="en"/);
  assert.match(home, /href="\/devis" class="btn btn-dark"/);
  assert.match(home, /href="\/quote" class="btn btn-dark"/);
});

test('homepage section IDs remain unique', () => {
  const ids = [...home.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
});
