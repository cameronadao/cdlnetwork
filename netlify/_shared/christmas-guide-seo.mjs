import catalog from '../../data/products.json' with { type: 'json' };

const ID = 'ultimate-guide-stress-free-christmas';
const ORIGIN = 'https://cdbprojects.com';
const product = catalog.find(entry => entry.id === ID && entry.status === 'published');
const languages = ['fr', 'en'];
const productUrl = (lang, origin = ORIGIN) => {
  const url = new URL('/product.html', origin);
  url.searchParams.set('id', ID);
  url.searchParams.set('lang', lang);
  return url.href;
};
const esc = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const state = /<div class="product-detail-state"><p class="eyebrow">CDB Projects · Digital store<\/p><h1>Loading product…<\/h1><\/div>/;
const headTitle = /<title>Product \| CDB Projects<\/title>/;
const headDescription = /<meta name="description" content="Explore a CDB Projects digital product\.">/;
const copy = {
  fr: { eyebrow:'CDB Projects · Boutique numérique', cover:'Couverture', format:'Format', buy:'Voir sur Apple Books', switch:'Read in English', back:'Retour aux produits numériques', locale:'fr_FR' },
  en: { eyebrow:'CDB Projects · Digital store', cover:'Cover', format:'Format', buy:'View on Apple Books', switch:'Lire en français', back:'Back to digital products', locale:'en_US' },
};

export function renderGuide(html, lang) {
  if (!languages.includes(lang) || !state.test(html) || !headTitle.test(html) ||
      !headDescription.test(html) || !html.includes('<html lang="en">')) return html;

  const item = product?.translations?.[lang];
  const cover = product?.covers?.[lang];
  let checkout;
  try { checkout = new URL(product?.purchaseUrl?.[lang]); } catch { return html; }
  if (!item?.title || !item.description || !item.shortDescription || !cover?.startsWith('/assets/') ||
      checkout.protocol !== 'https:' || checkout.hostname !== 'books.apple.com') return html;

  const other = lang === 'fr' ? 'en' : 'fr', label = copy[lang], title = item.title + ' | CDB Projects';
  const canonical = productUrl(lang), image = new URL(cover, ORIGIN).href;
  const relative = new URL(productUrl(other)).pathname + new URL(productUrl(other)).search;
  const schema = JSON.stringify({
    '@context':'https://schema.org', '@type':'Product', name:item.title,
    description:item.shortDescription, image:[image], sku:ID, url:canonical,
    brand:{'@type':'Brand',name:'CDB Projects'}
  }).replace(/</g, '\\u003c');

  const head = [
    `<link rel="canonical" href="${esc(canonical)}">`,
    ...[...languages,'x-default'].map(l => `<link rel="alternate" hreflang="${l}" href="${esc(productUrl(l === 'x-default' ? 'en' : l))}">`),
    ...Object.entries({'og:title':title,'og:description':item.shortDescription,'og:url':canonical,'og:image':image,'og:locale':label.locale}).map(([name,value]) => `<meta property="${name}" content="${esc(value)}">`),
    `<script type="application/ld+json" id="product-structured-data">${schema}</script>`
  ].join('\n  ');
  const article = `<article class="product-detail-layout"><div class="product-detail-media">
    <img class="product-detail-cover" src="${esc(cover)}" alt="${esc(label.cover + ' : ' + item.title)}">
    <dl class="product-detail-meta"><div><dt>${label.format}</dt><dd>${esc(product.formats.join(', '))}</dd></div></dl>
    <a class="product-detail-buy" href="${esc(checkout.href)}" target="_blank" rel="noopener noreferrer">${label.buy}</a>
  </div><div class="product-detail-copy"><p class="eyebrow">${label.eyebrow}</p>
    <h1>${esc(item.title)}</h1>
    <div class="product-detail-description"><p>${esc(item.description)}</p></div>
    <a href="${esc(relative)}" hreflang="${other}" lang="${other}">${label.switch}</a>
  </div></article>`;
  return html.replace('<html lang="en">', `<html lang="${lang}" data-cdb-guide-seo>`)
    .replace(headTitle, () => `<title>${esc(title)}</title>\n  ${head}`)
    .replace(headDescription, () => `<meta name="description" content="${esc(item.shortDescription)}">`)
    .replace('← Back to digital products</a>', () => `← ${label.back}</a>`)
    .replace(state, () => article);
}

export default async function handle(request, context) {
  const url = new URL(request.url);
  const lang = url.searchParams.get('lang');
  if (request.method !== 'GET' || url.pathname !== '/product.html' ||
      url.searchParams.getAll('id').length !== 1 || url.searchParams.get('id') !== ID ||
      url.searchParams.getAll('lang').length !== 1 || !languages.includes(lang)) return;

  const response = await context.next();
  if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return response;
  const before = await response.text();
  const after = renderGuide(before, lang);
  const headers = new Headers(response.headers);
  for (const header of ['content-length','content-encoding','etag','last-modified','content-md5','digest','content-digest']) headers.delete(header);
  headers.set('cache-control','no-store');
  // Do not let an origin's surrogate/cache rule survive a variant transform.
  headers.set('netlify-cdn-cache-control','no-store');
  headers.set('cdn-cache-control','no-store');
  if (url.origin !== ORIGIN) headers.set('x-robots-tag','noindex');
  return new Response(after, {status: response.status, headers});
}
