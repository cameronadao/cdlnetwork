import catalog from '../../data/products.json' with { type: 'json' };

const ORIGIN = 'https://cdbprojects.com';
const LOCALES = ['en', 'fr'];
const list = value => Array.isArray(value) ? value : value ? [value] : [];
const matches = (item, id) => item?.id === id || list(item?.aliasIds).includes(id);
const local = new Map(catalog.flatMap(item => [[item.id,item],...list(item.aliasIds).map(alias=>[alias,item])]));
const routePath = (id, lang) => '/' + lang + (lang === 'fr' ? '/produits/' : '/products/') + id + '/';
// Products of the local catalogue have their own page per language. Feed products do not.
const hasRoute = (id, lang) => local.get(id)?.id === id && local.get(id).status === 'published' &&
  /^[a-z0-9][a-z0-9-]*$/.test(id) && supportedLocales(local.get(id)).includes(lang);
const canonicalUrl = (id, lang) => {
  if (hasRoute(id, lang)) return ORIGIN + routePath(id, lang);
  const url = new URL('/product.html', ORIGIN);
  url.searchParams.set('id', id);
  url.searchParams.set('lang', lang);
  return url.href;
};
// These prices are halved in the browser until this date: publish no price that differs from the page.
const SALE_ENDS = Date.parse('2026-12-27T00:00:00+01:00');
const ON_SALE = new Set(['ultimate-guide-stress-free-christmas','apple-books-6838911853']);
const esc = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const clean = value => String(value || '').replace(/<[^>]*>/g, ' ')
  .replace(/&(amp|quot|apos|nbsp|lt|gt|#39);/g, (entity, key) =>
    ({amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>','#39':"'"})[key])
  .replace(/[#*_\x60]/g, '').replace(/\s+/g,' ').trim();
const safeImage = value => {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value, ORIGIN);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch { return null; }
};
const state = /<div class="product-detail-state"><p class="eyebrow">CDB Projects · Digital store<\/p><h1>Loading product…<\/h1><\/div>/;
const headTitle = /<title>Product \| CDB Projects<\/title>/;
const headDescription = /<meta name="description" content="Explore a CDB Projects digital product\.">/;
const copy = {
  fr: { eyebrow:'CDB Projects · Boutique numérique', cover:'Couverture', format:'Format', switch:'Lire en français', back:'Retour aux produits numériques', locale:'fr_FR', generic:'Un produit numérique de CDB Projects.' },
  en: { eyebrow:'CDB Projects · Digital store', cover:'Cover', format:'Format', switch:'Read in English', back:'Back to digital products', locale:'en_US', generic:'A digital product from CDB Projects.' },
};
export function supportedLocales(product) {
  const values = [...list(product.language), ...Object.entries(product.translations || {})
    .filter(([,text]) => text?.title || text?.description || text?.shortDescription)
    .map(([lang]) => lang)];
  return LOCALES.filter(lang=>values.includes(lang));
}
export function renderProductSeo(html, product, requestedLang) {
  if (product?.status !== 'published' || !product.id || !state.test(html) ||
      !headTitle.test(html) || !headDescription.test(html) || !html.includes('<html lang="en">')) return html;
  const supported = supportedLocales(product);
  const primary = supported[0] || 'en';
  const displayLang = LOCALES.includes(requestedLang) ? requestedLang : primary;
  const canonicalLang = supported.includes(displayLang) ? displayLang : primary;
  const localeProduct = product.translations?.[displayLang] || {};
  const name = clean(localeProduct.title || product.title);
  if (!name) return html;
  const label = copy[displayLang];
  const description = clean(localeProduct.description || product.description || localeProduct.shortDescription || product.shortDescription);
  const summary = (clean(localeProduct.shortDescription || localeProduct.description || product.shortDescription) || description || label.generic).slice(0, 300);
  const image = safeImage(product.covers?.[displayLang] || list(product.gallery?.[displayLang])[0] || product.cover);
  const canonical = canonicalUrl(product.id, canonicalLang);
  const title = name + ' | CDB Projects';
  const actualImage = image?.href ?? new URL('/assets/images/logo-black.png', ORIGIN).href;
  const schema = JSON.stringify({
    '@context':'https://schema.org', '@type':'Product', name, description:summary,
    ...(image ? {image:[image.href]} : {}), sku:product.id, url:canonical,
    brand:{'@type':'Brand',name:'CDB Projects'},
    ...(local.get(product.id)?.id === product.id && Number.isFinite(product.price) && /^[A-Z]{3}$/.test(product.currency || '') &&
      !(ON_SALE.has(product.id) && Date.now() < SALE_ENDS) ? {offers:{'@type':'Offer',price:product.prices?.[displayLang] ?? product.price,priceCurrency:product.currency,
        availability:'https://schema.org/'+(product.availability === 'out_of_stock' ? 'OutOfStock' : 'InStock'),url:canonical}} : {})
  }).replace(/</g,'\\u003c');

  const head = [
    `<link rel="canonical" href="${esc(canonical)}">`,
    ...supported.map(l => `<link rel="alternate" hreflang="${l}" href="${esc(canonicalUrl(product.id,l))}">`),
    ...(supported.length ? [`<link rel="alternate" hreflang="x-default" href="${esc(canonicalUrl(product.id,primary))}">`] : []),
    ...Object.entries({'og:title':title,'og:description':summary,'og:url':canonical,'og:image':actualImage,'og:locale':label.locale}).map(([key,value]) => `<meta property="${key}" content="${esc(value)}">`),
    `<script type="application/ld+json" id="product-structured-data">${schema}</script>`
  ].join('\n  ');
  const switches = supported.filter(l=>l!==displayLang).map(l=>{
    const url = new URL(canonicalUrl(product.id,l));
    return `<a href="${esc(url.pathname+url.search)}" hreflang="${l}" lang="${l}">${copy[l].switch}</a>`;
  }).join(' ');
  const format = list(product.formats || product.format).join(', ');
  const src = image?.origin === ORIGIN ? image.pathname+image.search : image?.href;
  const article = `<article class="product-detail-layout"><div class="product-detail-media">
    ${src ? `<img class="product-detail-cover" src="${esc(src)}" alt="${esc(label.cover+' : '+name)}">` : ''}
    ${format ? `<dl class="product-detail-meta"><div><dt>${label.format}</dt><dd>${esc(format)}</dd></div></dl>` : ''}
  </div><div class="product-detail-copy"><p class="eyebrow">${label.eyebrow}</p>
    <h1>${esc(name)}</h1>
    <div class="product-detail-description"><p>${esc(description.slice(0,5000) || summary)}</p></div>
    ${switches}
  </div></article>`;
  return html.replace('<html lang="en">', `<html lang="${displayLang}" data-cdb-product-seo-id="${esc(product.id)}" data-cdb-product-seo-languages="${supported.join(',')}">`)
    .replace(headTitle, () => `<title>${esc(title)}</title>\n  ${head}`)
    .replace(headDescription, () => `<meta name="description" content="${esc(summary)}">`)
    .replace('← Back to digital products</a>', () => `← ${label.back}</a>`)
    .replace(state, () => article);
}

function feedPath(id) {
  if (/^etsy-\d{1,20}$/.test(id)) return '/api/etsy-products?listing_id='+id.slice(5)+'&catalog_version=20261206';
  if (/^payhip-[a-z0-9]{4,32}$/i.test(id)) return '/api/payhip-products?product_key='+id.slice(7);
  if (/^apple-books-\d{1,20}$/.test(id)) return '/api/apple-books?catalog_version=20261213';
  return null;
}
export async function resolveProduct(id, origin, fetcher = fetch) {
  const existing = local.get(id);
  if (existing) return existing;
  const path = feedPath(id);
  if (!path) return null;
  try {
    // Etsy secrets are production-only on this project. A Deploy Preview can
    // verify the same public, read-only catalogue response without adding secrets.
    const usePublicEtsy = path.startsWith('/api/etsy-products?') &&
      /^https:\/\/(?:deploy-preview-\d+|[a-f0-9]{24})--cdbprojects\.netlify\.app$/.test(origin);
    const response = await fetcher(new URL(path, usePublicEtsy ? ORIGIN : origin), {
      headers: {Accept:'application/json'}, redirect:'error', signal:AbortSignal.timeout(5000)
    });
    if (!response.ok) return null;
    const {products} = await response.json();
    return Array.isArray(products) ? products.find(item=>matches(item,id)) : null;
  } catch {
    // Network/credential/feed failures keep the existing browser page intact.
    return null;
  }
}
// The page itself explains that the product is missing: keep it, with the right status.
function notFound(response) {
  const headers = new Headers(response.headers);
  for (const header of ['etag','last-modified']) headers.delete(header);
  headers.set('x-robots-tag','noindex');
  headers.set('cache-control','no-store');
  return new Response(response.body,{status:response.status === 200 ? 404 : response.status,headers});
}
export default async function handle(request, context) {
  const url = new URL(request.url);
  // Without a product there is nothing to show or index.
  if (request.method === 'GET' && url.pathname === '/product.html' && !url.searchParams.get('id')) return notFound(await context.next());
  const id = url.searchParams.get('id'), lang = url.searchParams.get('lang');
  if (request.method !== 'GET' || url.pathname !== '/product.html' ||
      url.searchParams.getAll('id').length !== 1 || url.searchParams.getAll('lang').length > 1 ||
      !id) return;
  if (!local.has(id) && !feedPath(id)) return notFound(await context.next());
  const known = local.get(id);
  if (known && hasRoute(known.id, lang)) {
    const target = new URL(routePath(known.id, lang), url.origin);
    for (const [key, value] of url.searchParams) if (key !== 'id' && key !== 'lang') target.searchParams.append(key, value);
    return new Response(null, {status:301, headers:{location:target.href,'cache-control':'public, max-age=3600'}});
  }
  const [product,response] = await Promise.all([resolveProduct(id,url.origin), context.next()]);
  if (product?.status !== 'published' || response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return response;
  const before = await response.text();
  const after = renderProductSeo(before,product,lang);
  const headers = new Headers(response.headers);
  for (const header of ['content-length','content-encoding','etag','last-modified','content-md5','digest','content-digest']) headers.delete(header);
  headers.set('cache-control','no-store');
  headers.set('netlify-cdn-cache-control','no-store');
  headers.set('cdn-cache-control','no-store');
  if (url.origin !== ORIGIN) headers.set('x-robots-tag','noindex');
  return new Response(after,{status:response.status,headers});
}
