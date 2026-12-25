// Tells search engines which pages describe a service sold by CDB Projects.
// Names and descriptions are read from the page itself, so they always match it.
// No price, review or rating is declared: the quote sets the final price.
import { breadcrumbSchema } from './article-html.mjs';
import { origin } from './locale-routes.mjs';

export const SERVICES = {
  'web-design.html': { fr:'Conception de sites web', en:'Web design' },
  'landing-page.html': { fr:'Création de landing page', en:'Landing page design' },
  'creation-landing-page.html': { fr:'Création de landing page', en:'Landing page design' },
  'creation-site-vitrine.html': { fr:'Création de site vitrine', en:'Business website design' },
  'e-commerce.html': { fr:'Création de boutique en ligne', en:'Online store design' },
  'creation-site-ecommerce.html': { fr:'Création de boutique en ligne', en:'Online store design' },
  'website-redesign.html': { fr:'Refonte de site web', en:'Website redesign' },
  'refonte-site-internet.html': { fr:'Refonte de site web', en:'Website redesign' },
  'maintenance.html': { fr:'Maintenance de site web', en:'Website maintenance' },
  'maintenance-site-internet.html': { fr:'Maintenance de site web', en:'Website maintenance' },
  'site-internet-independant.html': { fr:'Conception de sites web', en:'Web design' },
  'site-internet-beaute-formation.html': { fr:'Conception de sites web', en:'Web design' },
  'creation-site-internet-essonne.html': { fr:'Conception de sites web', en:'Web design' },
  'business-development.html': { fr:'Développement commercial', en:'Business development' },
  'digital-products.html': { fr:'Création de produits numériques', en:'Digital product creation' },
  'ai-content.html': { fr:'Création de contenu assistée par IA', en:'AI-assisted content creation' },
  'ugc-ia.html': { fr:'Vidéo publicitaire assistée par IA', en:'AI-assisted advertising video' },
  'video-publicitaire-ia.html': { fr:'Vidéo publicitaire assistée par IA', en:'AI-assisted advertising video' },
  'contenu-ia-reseaux-sociaux.html': { fr:'Contenu pour réseaux sociaux assisté par IA', en:'AI-assisted social media content' },
  'photographie-produit-ia.html': { fr:'Photographie produit assistée par IA', en:'AI-assisted product photography' },
  'mannequin-virtuel-ia.html': { fr:'Visuels avec mannequin virtuel', en:'Virtual model visuals' },
  'visuels-publicitaires-ia.html': { fr:'Visuels publicitaires assistés par IA', en:'AI-assisted advertising visuals' }
};

const HUB = 'prestations.html';
const decode = s => s.replace(/&(?:amp|quot|lt|gt|#39);/g,x=>({'&amp;':'&','&quot;':'"','&lt;':'<','&gt;':'>','&#39;':"'"})[x]);

export function serviceSchemas(html, entry, lang, url) {
  const file = entry.files[lang], type = SERVICES[file]?.[lang];
  if (entry.kind!=='page' || (!type && file!==HUB)) return [];
  const name = decode(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)[1]).replace(/\s*\|\s*CDB Projects$/,'').trim();
  const trail = [[lang==='fr' ? 'Accueil' : 'Home',origin+'/'+lang+'/']];
  if (!type) return [breadcrumbSchema([...trail,[lang==='fr' ? 'Prestations' : 'Services',url]])];
  trail.push(lang==='fr' ? ['Prestations',origin+'/fr/prestations/'] : ['Services',origin+'/en/services/'],[name,url]);
  const description = decode(html.match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1] || '');
  return ['<script type="application/ld+json" data-cdb-service>'+JSON.stringify({
    '@context':'https://schema.org','@type':'Service','@id':url+'#service',name,serviceType:type,
    ...(description && {description}),url,
    provider:{'@type':'Organization','@id':origin+'/#organization',name:'CDB Projects',url:origin+'/'}
  }).replace(/</g,'\\u003c')+'</script>',breadcrumbSchema(trail)];
}
