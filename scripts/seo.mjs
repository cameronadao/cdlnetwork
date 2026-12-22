// Search titles and descriptions for the localized routes.
// Pages and products: data/seo.json. Articles: seoTitle/metaDescription in data/articles.json.
const BRAND = ' | CDB Projects';
export const TITLE_MAX = 65;

// These static articles exist in one language only, whatever route serves them.
// Their title stays in the language of the text the visitor actually reads.
export const WRITTEN_IN = {
  'visual-identity-beauty-salon.html':'en',
  'identite-visuelle-institut-beaute.html':'fr',
  'conseils-apres-soin-beaute-support-ecrit.html':'fr'
};

const escape = s => String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
export const withBrand = title => {
  const bare = String(title).replace(/\s*\|\s*CDB Projects$/,'');
  return (bare+BRAND).length <= TITLE_MAX ? bare+BRAND : bare;
};
const filesOf = article => (typeof article.url==='string' ? [article.url] : Object.values(article.url||{}))
  .map(url=>new URL(url,'https://cdbprojects.com').pathname.slice(1));

export function seoFor(entry, lang, {seo, articles}) {
  if (entry.kind==='product') return seo.products[entry.id]?.[lang];
  const file = entry.files[lang];
  const page = seo.pages[file]?.[lang];
  if (page) return page;
  const article = articles.find(item=>filesOf(item).includes(file));
  if (!article) return undefined;
  const written = WRITTEN_IN[file] || lang;
  return {title:article.seoTitle?.[written] || article.title?.[written],
    description:article.metaDescription?.[written] || article.summary?.[written]};
}

function setMeta(html, attribute, key, value, add) {
  const tag = new RegExp('<meta\\s+'+attribute+'="'+key+'"[^>]*>','i');
  const next = '<meta '+attribute+'="'+key+'" content="'+escape(value)+'">';
  if (tag.test(html)) return html.replace(tag,()=>next);
  return add ? html.replace('</head>',()=>next+'\n</head>') : html;
}

export function applySeo(html, lang, entry = {}) {
  if (!entry.title && !entry.description) return html;
  if (entry.title) {
    const title = withBrand(entry.title);
    html = html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i,()=>'<title>'+escape(title)+'</title>');
    html = setMeta(html,'property','og:title',title,true);
    html = setMeta(html,'name','twitter:title',title,false);
  }
  if (entry.description) {
    html = setMeta(html,'name','description',entry.description,true);
    html = setMeta(html,'property','og:description',entry.description,true);
    html = setMeta(html,'name','twitter:description',entry.description,false);
  }
  // Tells the page scripts not to overwrite these values in the browser.
  return html.replace(/<html\b/i,'<html data-cdb-seo="'+lang+'"');
}
