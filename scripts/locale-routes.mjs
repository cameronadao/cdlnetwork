import { readFile } from 'node:fs/promises';
import { WRITTEN_IN } from './seo.mjs';
import { supportedLocales } from '../netlify/_shared/product-seo.mjs';

// Each pair is a stable public URL. A historical URL with an explicit language
// redirects to its route; without one it stays available (see build-localized-routes).
const pages = [
  ['index.html','',''],
  ['prestations.html','prestations','services'],
  ['web-design.html','creation-web','web-design'],
  ['ai-content.html','creation-contenu-ia','ai-content'],
  ['digital-products.html','produits-numeriques','digital-products'],
  ['e-commerce.html','e-commerce','e-commerce'],
  ['ai-tools-resources.html','outils-ia','ai-tools-resources'],
  ['business-development.html','developpement-entreprise','business-development'],
  ['business-resources.html','ressources-professionnelles','business-resources'],
  ['bundles-collections.html','collections','bundles-collections'],
  ['courses-learning.html','formations','courses-learning'],
  ['ecosystem.html','ecosysteme','ecosystem'],
  ['academy.html','academie','academy'],
  ['library.html','bibliotheque','library'],
  ['licensing.html','licences','licensing'],
  ['partners.html','affiliation','partners'],
  ['partner-portal.html','espace-affilie','partner-portal'],
  ['digital-systems.html','systemes-numeriques','digital-systems'],
  ['website-redesign.html','refonte-web','web-redesign'],
  ['contact.html','contact','contact'],
  ['landing-page.html','landing-page','landing-page'],
  ['maintenance.html','maintenance','maintenance'],
  ['planners-journals.html','planners-journaux','planners-journals'],
  ['templates.html','modeles','templates'],
  ['workbooks-guides.html','guides-cahiers','workbooks-guides'],
  ['ontourwithcam.html','ontourwithcam','ontourwithcam'],
  ['pricing/tarifs.html','tarifs','pricing'],
  ['free-products.html','produits-gratuits','free-products'],
  ['visual-identity-beauty-salon.html','identite-visuelle-salon','beauty-salon-identity'],
  ['conseils-apres-soin-beaute-support-ecrit.html','conseils-apres-soin-beaute','beauty-aftercare-guide'],
  ['creation-site-vitrine.html','creation-site-vitrine','website-design'],
  ['creation-site-ecommerce.html','creation-site-ecommerce','ecommerce-website'],
  ['site-internet-independant.html','site-internet-independant','website-for-independents'],
  ['site-internet-beaute-formation.html','site-internet-beaute-formation','website-for-beauty-and-training'],
  ['refonte-site-internet.html','refonte-site-internet','website-redesign'],
  ['maintenance-site-internet.html','maintenance-site-internet','website-maintenance'],
  ['creation-landing-page.html','creation-landing-page','landing-page-design'],
  ['creation-site-internet-essonne.html','creation-site-internet-essonne','website-design-essonne'],
  ['video-publicitaire-ia.html','video-publicitaire-ia','ai-advertising-video'],
  ['photographie-produit-ia.html','photographie-produit-ia','ai-product-photography'],
  ['mannequin-virtuel-ia.html','mannequin-virtuel-ia','ai-virtual-model'],
  ['visuels-publicitaires-ia.html','visuels-publicitaires-ia','ai-advertising-visuals'],
  ['contenu-ia-reseaux-sociaux.html','contenu-ia-reseaux-sociaux','ai-social-content'],
  ['ugc-ia.html','ugc-ia','ai-ugc'],
  ['templates-canva.html','templates-canva','canva-templates'],
  ['ebooks.html','ebooks','ebooks'],
  ['kits-marketing.html','kits-marketing','marketing-kits'],
  ['planners-digitaux.html','planners-digitaux','digital-planners'],
  ['templates-powerpoint.html','templates-powerpoint','powerpoint-templates'],
  ['ressources-entrepreneurs.html','ressources-entrepreneurs','entrepreneur-resources'],
  ['ressources-gratuites.html','ressources-gratuites','free-resources'],
  ['shop.html','boutique','shop'],
  ['articles.html','articles','articles'],
  ['notre-histoire.html','notre-histoire','our-story'],
  ['legal-notice.html','mentions-legales','legal-notice'],
  ['privacy-policy.html','confidentialite','privacy-policy'],
  ['refund-policy.html','remboursements','refund-policy'],
  ['mobile-terms-of-service.html','conditions','terms'],
  ['identite-visuelle-institut-beaute.html','identite-visuelle-institut-beaute','beauty-salon-brand-identity'],
  ['consultation-client-facialiste-methode-structurer.html','consultation-client-facialiste','facialist-client-consultation'],
  ['valider-idee-entreprise-methode-fondations.html','valider-idee-entreprise','validate-business-idea'],
  ['noel-sans-stress-methode-organisation.html','noel-sans-stress','stress-free-christmas']
];

export const origin = 'https://cdbprojects.com';
export const slug = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100).replace(/-$/,'');
const pathFor = (lang, name) => '/' + lang + '/' + (name ? name + '/' : '');
const legacyPath = value => new URL(value, origin).pathname;

export async function makeMatrix() {
  const [articles, products] = await Promise.all(['data/articles.json','data/products.json']
    .map(async file => JSON.parse(await readFile(file,'utf8'))));
  const entries = pages.map(([file,fr,en]) => ({
    kind:'page', files:{fr:file,en:file}, routes:{fr:pathFor('fr',fr),en:pathFor('en',en)},
    aliases: file === 'index.html' ? ['/','/index.html'] : ['/'+file,'/'+file.slice(0,-5)]
  }));
  for (const article of articles) {
    const files = {}, routes = {}, aliases = [];
    for (const lang of ['fr','en']) {
      const source = typeof article.url === 'string' ? article.url : article.url?.[lang];
      if (!source || !article.title?.[lang]) continue;
      const file = legacyPath(source).slice(1);
      files[lang] = file;
      routes[lang] = pathFor(lang,'articles/'+(lang==='fr' ? slug(article.id) : slug(article.title.en)));
      aliases.push('/'+file);
    }
    if (Object.keys(files).length) entries.push({kind:'article',files,routes,aliases:[...new Set(aliases)]});
  }
  // Six articles are also reachable at an older page address. The article route is
  // the main address: the other one stays online but points search engines to it.
  for (const page of entries.filter(e=>e.kind==='page')) for (const lang of ['fr','en']) {
    const file = page.files[lang], written = WRITTEN_IN[file] || lang;
    const main = entries.find(e=>e.kind==='article' && e.files[written]===file)?.routes[written];
    if (main) (page.main ||= {})[lang] = main;
  }
  const productRoutes = {};
  for (const product of products.filter(p=>p.status==='published')) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(product.id)) continue;
    const locales = supportedLocales(product);
    if (!locales.length) continue;
    const routes = Object.fromEntries(locales.map(lang=>[lang,pathFor(lang,(lang==='fr'?'produits/':'products/')+product.id)]));
    const entry = {kind:'product',id:product.id,files:Object.fromEntries(locales.map(l=>[l,'product.html'])),routes,aliases:[]};
    entries.push(entry);
    for (const id of [product.id,...(product.aliasIds||[])]) productRoutes[id]=routes;
  }
  const seen = new Set(), aliases = {};
  for (const entry of entries) {
    for (const route of Object.values(entry.routes)) {
      if (seen.has(route)) throw Error('Duplicate route: '+route);
      seen.add(route);
    }
    for (const alias of entry.aliases) aliases[alias]=entry.routes;
  }
  return {entries, client:{aliases,products:productRoutes}};
}
