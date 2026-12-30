// Links written into the HTML at build time, so they exist without JavaScript.
import { slug } from './locale-routes.mjs';
import { lightCover } from './category-covers.mjs';

export const RELATED_MAX = 3;
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const local = (value,lang) => typeof value === 'string' ? value : value?.[lang];
const anchor = (article,lang) => (article.seoTitle?.[lang] || article.title[lang]).replace(/\s*\|\s*CDB Projects$/,'');

// Address of each published article that exists in this language.
export function articleLinks(articles, entries, lang) {
  const routes = new Set(entries.filter(e=>e.kind==='article').map(e=>e.routes[lang]));
  return new Map(articles.filter(a=>a.status==='published' && a.title?.[lang]).flatMap(a=>{
    const route = '/'+lang+'/articles/'+slug(lang==='fr' ? a.id : a.title.en)+'/';
    return routes.has(route) ? [[a.id,{id:a.id,route,anchor:anchor(a,lang),title:a.title[lang],date:(typeof a.publishedAt==='string' ? a.publishedAt : a.publishedAt?.[lang]) || ''}]] : [];
  }));
}

// related: id -> [ids], or {fr:[ids], en:[ids]} when the two versions cover different topics.
export const relatedIds = (related,id,lang) => (Array.isArray(related[id]) ? related[id] : related[id]?.[lang]) || [];

export function addRelated(html, id, lang, links, related) {
  const chosen = relatedIds(related,id,lang).map(x=>links.get(x)).filter(Boolean).slice(0,RELATED_MAX);
  if (!chosen.length) return html;
  const block = '<aside class="article-detail-related article-detail-more" aria-labelledby="articles-lies"><h2 id="articles-lies">'+
    (lang==='fr' ? 'À lire aussi' : 'Read next')+'</h2><ul>'+
    chosen.map(l=>'<li><a href="'+l.route+'">'+escape(l.anchor)+'</a></li>').join('')+'</ul></aside>';
  const at = html.search(/<\/article>\s*<\/main>/i);
  if (at < 0) throw Error('No place for related articles: '+id);
  return html.slice(0,at)+block+html.slice(at);
}

// articles.js and catalog.js replace these lists as soon as they load.
export function fillArticleGrid(html, links) {
  const list = [...links.values()].sort((a,b)=>b.date.localeCompare(a.date)).map(l=>
    '<article class="article-card"><a class="article-card-link" href="'+l.route+'"><div class="article-card-body"><h3>'+escape(l.title)+'</h3></div></a></article>').join('');
  return fill(html,/(<div\b[^>]*id="articles-grid"[^>]*>)(<\/div>)/,list);
}
export function fillCatalogGrid(html, entries, products, lang) {
  // Same card as catalog.js, without price: the shop can wait several seconds for Etsy.
  const list = entries.filter(e=>e.kind==='product' && e.routes[lang]).map(e=>{
    const product = products.find(p=>p.id===e.id), cover = product.covers?.[lang] || product.cover;
    const title = product.translations?.[lang]?.title || local(product.title,lang) || e.id;
    return '<article class="catalog-card"><a class="catalog-card-early" href="'+e.routes[lang]+'">'+
      (cover ? '<img class="catalog-card-cover" src="'+escape(cover)+'" alt="" loading="lazy">' : '<div class="catalog-card-placeholder" aria-hidden="true">CDB</div>')+
      '<div class="catalog-card-body"><h2>'+escape(title)+'</h2></div></a></article>';
  }).join('');
  return fill(html,/(<div\b[^>]*data-catalog-grid[^>]*>)(<\/div>)/,list);
}
function fill(html, pattern, list) {
  if (!pattern.test(html)) throw Error('List container not found: '+pattern);
  return html.replace(pattern,(_,open,close)=>open+list+close);
}

// Category pages: the products they announce, then the other categories.
export function fillCategory(html, file, lang, categories, entries, products) {
  const routeOf = f => entries.find(e=>e.kind==='page' && e.files[lang]===f)?.routes[lang];
  const cards = categories[file].products.flatMap(id=>{
    const route = entries.find(e=>e.kind==='product' && e.id===id)?.routes[lang];
    if (!route) return []; // Not offered in this language.
    const product = products.find(p=>p.id===id), text = product.translations?.[lang] || {};
    const cover = product.covers?.[lang] || product.cover, summary = text.shortDescription || local(product.shortDescription,lang);
    return ['<article class="category-item"><a href="'+route+'">'+(cover ? '<img src="'+escape(lightCover(cover))+'" alt="" loading="lazy">' : '')+
      '<h3>'+escape(text.title || local(product.title,lang))+'</h3>'+(summary ? '<p>'+escape(summary)+'</p>' : '')+'</a></article>'];
  }).join('');
  const others = [...Object.keys(categories).filter(f=>f!==file).map(f=>[routeOf(f),categories[f].name[lang]]),
    [routeOf('free-products.html'),lang==='fr' ? 'Produits gratuits' : 'Free products']];
  const block = '<div class="category-grid">'+cards+'</div><nav class="category-others" aria-labelledby="autres-categories"><h3 id="autres-categories">'+
    (lang==='fr' ? 'Autres catégories' : 'Other categories')+'</h3><ul>'+
    others.map(([href,name])=>'<li><a href="'+href+'">'+escape(name)+'</a></li>').join('')+'</ul></nav>';
  // Six pages have a "coming soon" box to replace, two have no product section.
  const empty = /(<section\b[^>]*id="category-products"[^>]*>[\s\S]*?)<div class="category-empty">[\s\S]*?(<\/section>)/;
  if (empty.test(html)) return html.replace(empty,(_,start,end)=>start+block+end);
  const cta = /<section class="category-final-cta">/;
  if (!cta.test(html)) throw Error('No place for products: '+file);
  return html.replace(cta,found=>'<section class="category-products" id="category-products">'+block+'</section>'+found);
}
