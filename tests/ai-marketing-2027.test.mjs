import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const articles=JSON.parse(read('data/articles.json'));
const article=articles.find(a=>a.id==='the-ai-marketing-edge-strategie-2027');
test('AI marketing 2027 is published in both languages with useful content',()=>{
  assert.equal(article.status,'published');
  for(const lang of ['fr','en']){
    const text=article.sections.map(s=>s.text?.[lang]||'').join(' ');
    assert.ok(text.split(/\s+/).length>850);
    const path=article.url[lang].split('?')[0].slice(1),html=read(path);
    assert.ok(html.includes('lang="'+lang+'"'));
    assert.ok(html.includes('data-article-id="'+article.id+'"'));
    assert.ok(html.includes('data-article-content'));
    assert.ok(html.includes('BlogPosting'));
    assert.ok(html.includes('hreflang="fr"')&&html.includes('hreflang="en"'));
    assert.ok(read('sitemap.xml').includes('https://cdbprojects.com/'+article.url[lang].slice(1)));
  }
  assert.ok(existsSync(new URL('../'+article.image.slice(1),import.meta.url)));
  assert.ok(article.sections.some(s=>s.type==='table'));
  assert.ok(article.sections.some(s=>s.type==='sources'));
});
