import { getStore } from '@netlify/blobs';
import { etsyClient, readEtsyApiKey } from './_shared/etsy.mjs';
import { ENGLISH_LISTINGS } from './_shared/etsy-english.mjs';

const SHOP_SEED_LISTING_ID = '4622518758';
const PAGE_SIZE = 100;
const MAX_LISTINGS = 1000;
const SNAPSHOT_KEY = 'catalogue';
const SNAPSHOT_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const COVER_OVERRIDES = {
  '4479121975': {
    fr: '/assets/images/ai-marketing-seo-four-guides-cover-fr.jpg',
    en: '/assets/images/ai-marketing-seo-four-guides-cover-en.jpg'
  },
  '4569454342': {
    fr: '/assets/images/online-business-startup-guide-cover-fr.jpg',
    en: '/assets/images/online-business-startup-guide-cover-en.jpg'
  },
  '4649449763': {
    fr: '/assets/images/kids-flash-cards-routine-cover-fr.jpg',
    en: '/assets/images/kids-flash-cards-routine-cover-en.jpg'
  },
  '4649437358': {
    fr: '/assets/images/beauty-gift-loyalty-cards-cover-fr.jpg',
    en: '/assets/images/beauty-gift-loyalty-cards-cover-en.jpg'
  },
  '4649403230': {
    fr: '/assets/images/six-printable-posters-cover-fr.jpg',
    en: '/assets/images/six-printable-posters-cover-en.jpg'
  },
  '4623387359': {
    fr: '/assets/images/beauty-studio-welcome-guide-cover-fr.jpg',
    en: '/assets/images/beauty-studio-welcome-guide-cover-en.jpg'
  },
  '4617045137': {
    fr: '/assets/images/ai-marketing-desk-guide-portrait-cover-fr.jpg',
    en: '/assets/images/ai-marketing-desk-guide-portrait-cover-en.jpg'
  },
  '4626092201': {
    fr: '/assets/images/business-startup-kit-cover-fr.jpg',
    en: '/assets/images/business-startup-kit-cover-en.jpg'
  },
  '4633863816': {
    fr: '/assets/images/christmas-business-marketing-kit-cover-fr.jpg',
    en: '/assets/images/christmas-business-marketing-kit-cover-en.jpg'
  },
  '4633927809': {
    fr: '/assets/images/christmas-branding-kit-cover-fr.png',
    en: '/assets/images/christmas-branding-kit-cover-en.png'
  }
};
const GALLERY_OVERRIDES = {
  '4633927809': {
    fr: [
      '/assets/images/christmas-branding-kit-cover-fr.png',
      '/assets/images/christmas-branding-kit-promo-9x16.png'
    ]
  }
};
const FASHION_BEAUTY_LISTING_IDS = new Set(['4624836019', '4624733718', '4623813287', '4623387359', '4623375699']);
const HIDDEN_LISTING_IDS = new Set(['4475628519', '4475159726', '4516622469', '4555880902', '4556025451',
  // Same content as products sold on the site: their old addresses are aliases in data/products.json.
  '4556201877', '4467515140', '4467518386', '4521317929',
  // Speaking Yoruba: withdrawn, its greetings and tones are wrong. Files stay available to past buyers.
  '4573859880',
  // Maîtriser le kituba: replaced by Apprendre le kituba, its old address leads there. Files stay available to past buyers.
  '4556937409']);
// Sold through Stripe: the page must show the amount Stripe charges, whatever the Etsy price becomes.
export const STRIPE_PRICES = {
  '4633981573': 9.60,
  '4633927809': 10.79,
  '4633863816': 5.88,
  '4626092201': 8.40,
  '4624836019': 13.20,
  '4542956167': 3.59,
  '4479266755': 1.08,
  '4556776979': 5.99,
  '4556772568': 11.99,
  '4556212319': 11.99,
  '4556210697': 10.79,
  '4556217542': 9.59,
  '4556209108': 3.59,
  '4556205590': 5.99,
  '4556013869': 11.99,
  '4555999487': 17.99,
  '4555903023': 17.99,
  '4555877747': 15.59,
  '4555870638': 5.99,
  '4555858270': 15.59,
  '4575801449': 5.99,
  '4568038770': 5.99,
  '4567219720': 5.99,
  '4561127334': 5.99,
  '4561057643': 9.59,
  '4561074930': 9.59,
  '4479121975': 1.19,
  '4569411589': 9.59,
  '4517829497': 3.43,
  '4569454342': 8.39,
  '4561114970': 11.99,
  '4561108822': 9.59,
  '4561070649': 5.99,
  '4561064631': 9.59,
  '4556203420': 5.99,
  '4556004965': 5.99,
  '4617045137': 7.20,
  '4573812695': 14.39,
  '4512199632': 1.98,
  '4554772054': 6.00,
  '4555850648': 5.99,
  '4555854693': 5.99,
  '4623098079': 22.80,
  '4623813287': 17.40,
  '4623375699': 14.40,
  '4624733718': 14.40,
  '4623387359': 18.00,
  '4535762176': 2.04,
  '4556199127': 11.99,
  '4649449763': 7.19,
  '4649437358': 11.99,
  '4649403230': 9.59
};
// Language of the files when the description is written in another one, or when both editions are included.
const FILE_LANGUAGES = {
  '4633981573': ['en', 'fr'],
  '4633927809': ['en', 'fr'],
  '4633863816': ['en', 'fr'],
  '4626092201': ['en', 'fr'],
  '4624836019': ['en', 'fr'],
  '4649449763': ['en', 'fr'],
  '4649437358': ['en', 'fr'],
  '4649403230': ['en', 'fr'],
  '4624733718': 'en',
  '4623387359': 'en',
  '4623098079': 'en',
  '4617045137': 'en',
  '4479121975': 'en'
};
// Listing texts that announced something else than the files.
const TEXT_CORRECTIONS = {
  // The site delivers both editions together.
  '4649449763': [
    ['4 fichiers PDF de 37 pages', '8 fichiers PDF de 37 pages : 4 en français et 4 en anglais']
  ],
  '4649437358': [
    ['VOS FICHIERS (1 dossier .zip)', 'VOS FICHIERS (2 dossiers .zip : un en français, un en anglais)\nDans chaque dossier :'],
    ['planche A4 de 8 cartes.', 'planche A4 de 8 cartes. Les fichiers en anglais suivent les formats américains (US Letter).']
  ],
  '4512199632': [
    ['Easy to Use – Fillable sections; print at home or keep digitally.', 'Easy to Use – Clear sections to fill in; print at home or keep digitally.'],
    ['Instant Access – Download immediately after purchase – no waiting, no shipping.', 'Digital Access – Your download link arrives by email after payment. Nothing is shipped.'],
    ['Format: PDF (printable or fillable with a PDF reader)\n', 'Format: 2 PDF files to print\n\n'],
    ['Instant download – Etsy will email you the link', '\nDownload: we email you the link after payment\n'],
    ['Size: US Letter (8.5×11″) – fits any printer', '\nSize: A4 portrait (core guide) and 16:9 landscape (bonus template). Choose “Fit to page” to print on US Letter.\n'],
    ['Download the PDF after purchase.\nFill it out on your computer (Adobe Reader free) or print and write by hand.', 'Download both PDFs after purchase.\n\nPrint them and write by hand, or add your text on screen with a PDF app that lets you type on a page.']
  ],
  '4479266755': [
    ['Purchase the listing.\nAfter payment, you’ll receive an instant download link from Etsy.\nDownload the PDF file to your computer or mobile device.\nPrint at home', 'Complete your purchase.\n\nAfter payment, you’ll receive your download link by email.\n\nDownload the ZIP file to your computer, then unzip it.\n\nPrint at home']
  ],
  '4542956167': [
    ['Modern Marketer PDF', 'Modern Marketer EPUB'],
    ['1 Digital PDF File — 221 pages of actionable video marketing strategies', '1 EPUB ebook in English, to read in Apple Books, Kobo or another ebook app'],
    ['You will receive a PDF file immediately after purchase.', 'You will receive a link to an EPUB file by email after payment.'],
    ['Purchase this listing\nGo to &quot;Purchases&quot; in your Etsy account\nClick &quot;Download Files&quot; next to the order\nSave the PDF to your device\nOpen and start reading immediately!\n', 'Complete your purchase\n\nOpen the download link we send you by email\n\nSave the EPUB file to your device\n\nOpen it in your ebook app and start reading\n\n']
  ],
  '4633981573': [
    ['Téléchargez le ZIP depuis vos achats Etsy dans un navigateur après confirmation du paiement, puis décompressez-le.', 'Après le paiement, vous recevez le lien de téléchargement par e-mail. Ouvrez-le dans un navigateur, puis décompressez le ZIP.']
  ],
  '4617847784': [
    ['Appel à l&#39;action : Téléchargez', 'Téléchargez']
  ],
  '4624836019': [
    ['Editable Canva', 'Editable PowerPoint'],
    ['avec plaisir. 20 pages avec', 'avec plaisir. 24 pages avec'],
    ['1 fichier PowerPoint (20 pages, format A4 portrait) — à convertir en PDF pour l&#39;envoi client, ou à personnaliser', '2 fichiers PowerPoint modifiables : un en français, un en anglais\n\n24 pages par langue, au format portrait 4:5, à personnaliser puis à convertir en PDF pour l&#39;envoi à vos clientes\n'],
    ['politique « plus-one »', 'venue avec un proche'],
    ['(cils, sourcils, ongles, peau), aftercare, menu', '(cils, sourcils, ongles, peau), conseils après le soin, menu'],
    ['confidentialité, récapitulatif', 'droit à l&#39;image, récapitulatif, messages de confirmation, de rappel et de remerciement\n'],
    ['ateliers beauté contemporains', 'ateliers beauté contemporains\n'],
    ['Langue : anglais/français (les intitulés sont en anglais).', 'Langues : français et anglais, un fichier complet pour chaque langue.'],
    ['fichiers disponibles immédiatement après l&#39;achat', 'le lien est envoyé par e-mail après le paiement']
  ],
  '4626092201': [
    ['avec des exemples concrets pour vous montrer le chemin', 'avec des exemples illustratifs pour vous montrer le chemin'],
    ['1 fichier PowerPoint (19 pages, format A4 paysage) — à imprimer ou à personnaliser', '2 fichiers PowerPoint modifiables : un en français, un en anglais\n\n150 modèles dans chaque langue, au format A4 portrait, à imprimer ou à personnaliser'],
    ['Collection 01 — Fondations : déclaration de vision, motivation, bilan des compétences, évaluation de la préparation, ressources et contraintes, mission et valeurs, plan de vision (3 ans → 12 mois → 90 jours), définition de la réussite, synthèse', 'Construire le projet : vision et bases, validation de l&#39;idée, étude de marché, analyse des concurrents, modèle économique, offre, prix, budget de départ'],
    ['Collection 02 — Génération et sélection d&#39;idées : atelier de génération, matrice compétences/débouchés, découverte du problème client, opportunité de marché, matrice de comparaison pondérée, évaluation intérêt/compétences/demande, grille de faisabilité, évaluation des risques, fiche concept', 'Lancer et piloter : image de marque, marketing, ventes et expérience client, organisation, préparation juridique et administrative, lancement, suivi des résultats'],
    ['Des exemples fictifs intégrés (projet FORMA) pour illustrer chaque fiche\nUn design éditorial sobre et professionnel (vert forêt, beige)', '15 sections au total, avec des exemples illustratifs sur certaines fiches'],
    ['Commencez par la fiche « Déclaration de vision ». Remplissez-la en 10 minutes. Passez à la suivante le lendemain. En deux semaines, vous aurez une vision claire, des idées testables et un premier concept formulé en une phrase.', 'Commencez par la fiche « Vision de l&#39;entreprise ». Prenez environ dix minutes pour la remplir, puis passez à la suivante le lendemain. Vous n&#39;avez pas besoin des 150 modèles : choisissez ceux qui correspondent à la décision que vous devez prendre.'],
    ['un guide complet de création d&#39;entreprise. C&#39;est un ensemble de fiches de travail pour les deux premières étapes (fondations et idées). Les collections suivantes (validation, offre, marketing, finance) sont disponibles séparément [si vous les proposez].', 'un conseil juridique, fiscal ou financier. C&#39;est un ensemble de fiches de travail. Vérifiez les règles qui s&#39;appliquent à votre activité et à votre pays.'],
    ['fichier disponible immédiatement après l&#39;achat', 'le lien est envoyé par e-mail après le paiement']
  ],
  '4556937409': [
    ['• 166 pages', '• 167 pages'],
    ['Kituba au format PDF', 'Kituba aux formats PDF et EPUB'],
    ['Format : PDF (166 pages)', 'Formats : PDF (167 pages) et EPUB']
  ],
  '4556004965': [
    ['Complete Digital Book (300+ pages) in PDF and EPUB formats', 'Two PDFs in English: the complete book, The Ritual Architecture (151 pages), and a 30-slide workshop companion'],
    ['60+ Ready-to-Use Rituals', '55 Ready-to-Use Rituals'],
    ['Over 60 rituals', '55 rituals'],
    ['You will receive PDF and EPUB files', 'You will receive two PDF files']
  ],
  '4617045137': [
    ['Appel à l’action : Téléchargez', 'Téléchargez'],
    ['PDF marketing digital', 'Marketing digital'],
    ['Ce guide de 56 pages n’est pas', 'Ce guide n’est pas'],
    ['Un PDF de 56 pages, structuré', 'Un document Word modifiable de 54 pages en anglais, structuré'],
    ['Lisez le “Quick Start” (2 pages)', 'Lisez la Partie I (“Desk Quick Reference”)'],
    ['Fichier PDF, téléchargement', 'Fichier Word (.docx), téléchargement']
  ],
  '4624733718': [
    ['rassemble 19 pages prêtes', 'rassemble 30 pages prêtes'],
    ['PowerPoint (19 pages', 'PowerPoint (30 pages']
  ],
  '4623098079': [
    ['Guide d‘import Canva (PDF) avec', 'Guide d‘import Canva (dans les premières pages du fichier) avec']
  ],
  '4623375699': [
    ['Ce pack contient 10 cartes', 'Ce pack contient 12 cartes'],
    ['10 cartes après-soin au format', '12 cartes après-soin recto verso au format'],
    ['gainage BIAB, soin du visage', 'gainage BIAB, soin du visage, peeling chimique, dermaplaning'],
    ['10 Modèles PPTX', '12 Modèles PPTX'],
    ['imprimez la planche A4 ce soir', 'imprimez vos cartes ce soir'],
    ['Planche d&#39;impression A4 (8 cartes par page) avec traits de coupe', 'Format des cartes : 5 × 7 pouces (12,7 × 17,8 cm), une par page']
  ],
  '4623387359': [
    ['Appel à l&#39;action : Téléchargez', 'Téléchargez'],
    ['Ce PDF de 19 pages', 'Ce PDF de 24 pages'],
    ['Un guide de 19 pages', 'Un guide de 24 pages'],
    ['PDF, 19 pages, ratio A4', 'PDF, 24 pages, format paysage 16:9']
  ]
};
// Whole French text, when the listing describes other files than the ones delivered. English: ENGLISH_LISTINGS.
const REWRITTEN_LISTINGS = {
  // The listing announces 10 guides, the archive holds 4.
  '4479121975': {
    title: 'Marketing IA et SEO : 4 guides PDF en anglais',
    description: `4 guides PDF courts, en anglais, pour comprendre ce que l’IA change dans le référencement et la publicité en ligne.

**Les 4 guides**

- **Why Intent Matters for SEO and AI** (12 pages) : les quatre intentions de recherche, l’analyse des résultats Google et l’adaptation de vos pages.
- **How AI Is Already Changing the Face of the Internet** (14 pages) : les contenus générés par l’IA, les deepfakes et la confiance de vos lecteurs.
- **How Machine Learning is Transforming Internet Marketing** (10 pages) : les recommandations, le reciblage, le tri des prospects et les données à collecter.
- **How Programmatic Advertising Uses AI to Make Smarter Campaigns** (7 pages) : les enchères en temps réel, le ciblage, la fraude et la fin des cookies.

**Ce que vous recevez**

1 fichier ZIP avec 4 PDF en anglais, soit 43 pages. Après le paiement, vous recevez le lien de téléchargement par e-mail. Aucun article physique n’est envoyé.

**À savoir avant d’acheter**

- Ces 4 guides sont déjà dans le pack « L’avantage du marketing par l’IA », qui en contient 10. Si vous avez ce pack, n’achetez pas celui-ci.
- Ce sont des guides d’introduction. Ils ne garantissent ni position sur Google, ni ventes.
- Les outils et les règles cités évoluent : vérifiez-les avant de les appliquer.`
  }
};
// Old listing ID -> the listing that replaces it.
const REPLACED_LISTING_IDS = { '4555880902': '4556210697' };
const AUDIENCE_OVERRIDES = {
  '4561064631': ['Business Builder', 'Specialists'],
  '4561057643': ['Business Builder', 'Specialists'],
  '4561074930': ['Business Builder', 'Specialists'],
  '4556776979': ['Business Builder', 'Specialists'],
  '4556772568': ['Business Builder', 'Specialists'],
  '4542956167': 'Business Builder',
  '4556937409': 'Specialists',
  '4556212319': 'Spirituality',
  '4556210697': 'Spirituality',
  '4556203420': 'Spirituality'
};

const CACHE = {
  complete: ['public, max-age=60, s-maxage=300, stale-while-revalidate=3600', 'public, s-maxage=300, stale-while-revalidate=3600'],
  // A fallback answer is kept briefly so the next visit asks Etsy again.
  fallback: ['public, max-age=0, s-maxage=30', 'public, s-maxage=30']
};

function json(body, status = 200, cache = '') {
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': CACHE[cache]?.[0] || 'no-store' };
  if (CACHE[cache]) headers['netlify-cdn-cache-control'] = CACHE[cache][1];
  return new Response(JSON.stringify(body), { status, headers });
}

function priceForDisplay(price, taxable = true) {
  const amount = Number(price?.amount);
  const divisor = Number(price?.divisor);
  const currency = String(price?.currency_code || '').toUpperCase();
  if (!Number.isFinite(amount) || !Number.isFinite(divisor) || divisor <= 0 || !/^[A-Z]{3}$/.test(currency)) return null;
  const base = amount / divisor;
  if (!Number.isFinite(base) || base < 0) return null;
  const gross = currency === 'EUR' && taxable ? base * 1.2 : base;
  return { amount: Math.round((gross + Number.EPSILON) * 100) / 100, currency };
}

const displayPrice = (listing) => {
  const id = String(listing?.listing_id || '');
  return Object.hasOwn(STRIPE_PRICES, id)
    ? { amount: STRIPE_PRICES[id], currency: 'EUR' }
    : priceForDisplay(listing?.price, listing?.is_taxable !== false);
};
// Files bought through Stripe arrive by email, not in an Etsy account.
const forStripe = (text) => text
  .replace('after purchase through your Etsy account', 'after purchase through the link sent by email')
  .replace('from your Etsy purchases', 'from the link in your email');

const correctText = (id, text) => (TEXT_CORRECTIONS[id] || []).reduce((result, [from, to]) => result.replace(from, to), text);

// Etsy encodes these characters and the pages escape the text again, so visitors saw "l&#39;idée".
const plainText = (text) => text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// Etsy only gives the shop's language, so the description tells which one the product is in.
function productLanguage(id, description, shopLanguage) {
  if (Object.hasOwn(FILE_LANGUAGES, id)) return FILE_LANGUAGES[id];
  const count = (words) => (description.match(new RegExp(`(?<![\\p{L}])(?:${words})(?![\\p{L}])`, 'giu')) || []).length;
  const english = count('the|and|for|your|you|with|of|to');
  const french = count('le|la|les|des|pour|et|vous|une');
  if (english === french) return shopLanguage;
  return english > french ? 'en' : 'fr';
}

function classifyListing(listing) {
  const text = [listing.title, ...(listing.tags || [])].join(' ').toLowerCase();
  const listingId = String(listing.listing_id || '');
  const isBeauty = /beauty|salon|lash|eyelash|nail|esthetic|skincare|hair|makeup|maquillage|ongle|beauté|cils/.test(text);
  const isSpiritual = /spiritual|bible|prayer|prière|faith|religion|devotional/.test(text);
  const isRelationship = /relationship|dating|rendez-vous|love|couples/.test(text);
  
  let family = 'templates-documents';
  let group = 'Templates & Documents';
  let type = 'templates';
  if (/workbook|cahier|worksheet|exercise|exercice/.test(text)) {
    family = 'learning-guides'; group = 'Learning & Guides'; type = 'workbooks';
  } else if (/ebook|e-book|guide|manual|devotional|cheat sheet|course|formation|tutoriel/.test(text)) {
    family = 'learning-guides'; group = 'Learning & Guides'; type = /manual/.test(text) ? 'manual' : 'guidebook';
  } else if (/planner|planificateur|journal|calendar|calendrier|tracker/.test(text)) {
    family = 'planning-tracking'; group = 'Planning & Tracking';
    type = /journal/.test(text) ? 'journals' : (/calendar|calendrier/.test(text) ? 'calendars' : 'planners');
  } else if (/template|form|canva|powerpoint|price list|social media/.test(text)) {
    family = 'templates-documents'; group = 'Templates & Documents'; type = 'templates';
  } else if (/bundle|collection|starter kit|toolkit|pack complet|coffret/.test(text)) {
    family = 'kits-bundles'; group = 'Kits & Bundles'; type = 'all-in-one-kit';
  } else if (/spreadsheet|excel|calculator|calculateur/.test(text)) {
    family = 'planning-tracking'; group = 'Planning & Tracking'; type = 'planners';
  }

  let audience = 'Business Builder';
  let subcategory = 'BUSINESS & MONEY';
  if (FASHION_BEAUTY_LISTING_IDS.has(listingId) || isBeauty) {
    audience = 'Lifestyle & Hobbyist'; subcategory = 'FASHION & BEAUTY';
  } else if (isSpiritual) {
    audience = 'Spirituality'; subcategory = null;
  } else if (isRelationship) {
    audience = 'Love & Relationships'; subcategory = null;
  } else if (/holiday|christmas|thanksgiving|halloween|seasonal/.test(text)) {
    audience = 'Family & Niches Market'; subcategory = 'HOLIDAYS';
  } else if (/pet|animal/.test(text)) {
    audience = 'Family & Niches Market'; subcategory = 'PETS & ANIMALS';
  } else if (/parent|family|families|kids|children|child|coloring book/.test(text)) {
    audience = 'Family & Niches Market'; subcategory = 'PARENTING';
  } else if (/audiobook|audio book/.test(text)) {
    audience = 'Specialists'; subcategory = 'AUDIOBOOKS';
  } else if (/language learning|learn english|learn french|language course/.test(text)) {
    audience = 'Specialists'; subcategory = 'LANGUAGE LEARNING';
  } else if (/plr|print on demand|print-on-demand/.test(text)) {
    audience = 'Specialists'; subcategory = 'PLR & PRINT ON DEMAND';
  } else if (/canva|planner|planificateur|journal|tracker/.test(text)) {
    audience = 'Specialists'; subcategory = 'CANVA PLANNERS';
  } else if (/seo|search engine optimization|traffic/.test(text)) {
    audience = 'Digital Creators'; subcategory = 'SEO';
  } else if (/blog|blogging/.test(text)) {
    audience = 'Digital Creators'; subcategory = 'BLOGGING';
  } else if (/writing|writer|publishing|écriture|édition/.test(text)) {
    audience = 'Digital Creators'; subcategory = 'WRITING & PUBLISHING';
  } else if (/instagram|social media|réseaux sociaux|tiktok|pinterest|faceless/.test(text)) {
    audience = 'Digital Creators'; subcategory = 'SOCIAL MEDIA & NETWORKING';
  } else if (/internet marketing|online marketing/.test(text)) {
    audience = 'Business Builder'; subcategory = 'INTERNET MARKETING';
  } else if (/e-?commerce|online store|shopify/.test(text)) {
    audience = 'Business Builder'; subcategory = 'ECOMMERCE';
  } else if (/affiliate/.test(text)) {
    audience = 'Business Builder'; subcategory = 'AFFILIATE MARKETING';
  } else if (/freelance|freelancer/.test(text)) {
    audience = 'Business Builder'; subcategory = 'FREELANCE';
  } else if (/marketing|seo|content strategy|advertising/.test(text)) {
    audience = 'Business Builder'; subcategory = 'MARKETING';
  } else if (/internet|website|web design/.test(text)) {
    audience = 'Specialists'; subcategory = 'INTERNET';
  } else if (/technology|tech|artificial intelligence|\bai\b|software|computer|digital tools|learning guide|how to/.test(text)) {
    audience = 'Specialists'; subcategory = 'TECHNOLOGY & LEARNING';
  } else if (/diet|nutrition|meal plan/.test(text)) {
    audience = 'Lifestyle & Hobbyist'; subcategory = 'DIET & COOKING';
  } else if (/recipe|cooking|cookbook|cuisine/.test(text)) {
    audience = 'Lifestyle & Hobbyist'; subcategory = 'COOKING & RECIPES';
  } else if (/music|song|guitar|piano/.test(text)) {
    audience = 'Lifestyle & Hobbyist'; subcategory = 'MUSIC';
  } else if (/travel|voyage|vacation|trip/.test(text)) {
    audience = 'Lifestyle & Hobbyist'; subcategory = 'LIFESTYLE & TRAVEL';
  } else if (/hobby|craft|diy|free time/.test(text)) {
    audience = 'Lifestyle & Hobbyist'; subcategory = 'HOBBIES & FREE TIME';
  } else if (/sport|outdoor/.test(text)) {
    audience = 'Lifestyle & Hobbyist'; subcategory = 'SPORTS & OUTDOORS';
  } else if (/health|fitness|self improvement|personal development|self-help/.test(text)) {
    audience = 'Personal Growth'; subcategory = /health|fitness/.test(text) ? 'HEALTH & FITNESS' : 'SELF IMPROVEMENT';
  } else if (/business|money|finance|entrepreneur|startup/.test(text)) {
    audience = 'Business Builder'; subcategory = 'BUSINESS & MONEY';
  }

  const override = AUDIENCE_OVERRIDES[listingId];
  return {
    category: group,
    productGroup: group,
    productFamily: family,
    productType: type,
    audience: override || audience,
    subcategory
  };
}
function normalizeListing(listing) {
  const listingId = String(listing?.listing_id || '');
  const price = displayPrice(listing);
  const image = Array.isArray(listing?.images) ? listing.images[0] : null;
  const originalCover = image?.url_fullxfull || image?.url_570xN || '';
  const covers = COVER_OVERRIDES[listingId];
  const gallery = GALLERY_OVERRIDES[listingId];
  const cover = covers?.en || originalCover;
  if (!/^\d+$/.test(listingId) || !price || !listing.title || !cover || listing.listing_type !== 'download') return null;
  const languageCode = String(listing.language || 'en').toLowerCase().slice(0, 2);
  const language = ['en', 'fr'].includes(languageCode) ? languageCode : 'en';
  const rewritten = REWRITTEN_LISTINGS[listingId];
  const titleText = rewritten?.title || plainText(correctText(listingId, String(listing.title).trim()));
  const originalDescription = rewritten?.description || plainText(correctText(listingId, String(listing.description || '').trim())).slice(0, 3000);
  const description = Object.hasOwn(STRIPE_PRICES, listingId) ? forStripe(originalDescription) : originalDescription;
  const shortDescription = (description.split(/\n\s*\n|[.!?]\s/)[0] || titleText).slice(0, 220);
  const english = ENGLISH_LISTINGS[listingId];
  const listingUrl = `https://www.etsy.com/${language}/listing/${listingId}`;
  const publishedTimestamp = Number(listing.original_creation_timestamp || listing.creation_timestamp || 0);
  const aliasIds = Object.keys(REPLACED_LISTING_IDS).filter((id) => REPLACED_LISTING_IDS[id] === listingId).map((id) => `etsy-${id}`);
  return {
    id: `etsy-${listingId}`,
    ...(aliasIds.length ? { aliasIds } : {}),
    etsyListingId: listingId,
    title: titleText,
    shortDescription,
    description: description || shortDescription,
    ...(english ? { translations: { en: { ...english, shortDescription: english.description.split(/\n\s*\n/)[0] } } } : {}),
    ...classifyListing(listing),
    language: productLanguage(listingId, description, language),
    price: price.amount,
    currency: price.currency,
    formats: ['Digital download'],
    publishedAt: publishedTimestamp ? new Date(publishedTimestamp * 1000).toISOString() : new Date().toISOString(),
    cover,
    ...(covers ? { covers } : {}),
    ...(gallery ? { gallery } : {}),
    status: 'published',
    purchaseUrl: listingUrl,
    listingTags: Array.isArray(listing.tags) ? listing.tags : [],
    etsyAutoImported: true
  };
}

// Last complete catalogue, used only when Etsy does not answer.
const snapshots = {
  async read() {
    try {
      const saved = await getStore('etsy-products').get(SNAPSHOT_KEY, { type: 'json' });
      return Array.isArray(saved?.products) && Date.now() - saved.savedAt < SNAPSHOT_MAX_AGE ? saved.products : [];
    } catch { return []; }
  },
  async write(products) {
    try { await getStore('etsy-products').setJSON(SNAPSHOT_KEY, { savedAt: Date.now(), products }); }
    catch (error) { console.warn('Etsy snapshot was not saved:', error.message); }
  }
};

// A listing hidden since the last save must not come back through the saved copy.
const readSaved = async (store) => (await store.read()).filter((product) => !HIDDEN_LISTING_IDS.has(String(product.etsyListingId)));

const isVisible = (listing, shopId) => String(listing?.shop_id) === shopId && listing.state === 'active' &&
  !HIDDEN_LISTING_IDS.has(String(listing.listing_id || ''));

async function readShopId(client) {
  // Without its status, so a missing seed is never read as a missing product.
  const seed = await client.get(`/listings/${SHOP_SEED_LISTING_ID}`)
    .catch((error) => { throw new Error(`Shop lookup: ${error.message}`); });
  const shopId = String(seed?.shop_id || '');
  if (!/^\d+$/.test(shopId)) throw new Error('Etsy shop could not be identified.');
  return shopId;
}

async function readActiveListings(client, shopId) {
  const listings = new Map();
  for (let offset = 0; offset < MAX_LISTINGS; offset += PAGE_SIZE) {
    const page = await client.get(`/shops/${shopId}/listings/active?limit=${PAGE_SIZE}&offset=${offset}&sort_on=created&sort_order=desc`);
    const results = Array.isArray(page.results) ? page.results : [];
    for (const listing of results) listings.set(String(listing.listing_id), listing);
    if (!results.length || offset + results.length >= (Number(page.count) || 0)) break;
  }
  return [...listings.values()];
}

async function readCatalogue(client, store) {
  try {
    const shopId = await readShopId(client);
    const active = (await readActiveListings(client, shopId))
      .filter((listing) => isVisible(listing, shopId) && listing.listing_type === 'download');
    if (!active.length) throw new Error('Etsy returned an empty shop.');

    // The shop list has no images, so read each listing's details to get its cover.
    const ids = active.map((listing) => String(listing.listing_id));
    const { found, gone } = await client.listings(ids, (listing) => Array.isArray(listing?.images) && listing.images.length > 0);
    const missing = active.filter((listing) => !found.has(String(listing.listing_id)) && !gone.has(String(listing.listing_id)));
    const saved = missing.length ? new Map((await readSaved(store)).map((product) => [product.etsyListingId, product])) : new Map();
    const products = active.map((listing) => {
      const id = String(listing.listing_id);
      if (gone.has(id)) return null;
      const detail = found.get(id);
      if (detail) return isVisible(detail, shopId) ? normalizeListing(detail) : null;
      const previous = saved.get(id), price = displayPrice(listing);
      return normalizeListing(listing) || (previous && price ? { ...previous, price: price.amount, currency: price.currency } : null);
    }).filter(Boolean);
    if (missing.length) {
      console.warn(`Etsy catalogue: ${missing.length} of ${active.length} listings without details.`);
      return json({ products, count: products.length }, 200, 'fallback');
    }
    await store.write(products);
    return json({ products, count: products.length }, 200, 'complete');
  } catch (error) {
    console.warn('Etsy catalogue unavailable:', error.message);
    const products = await readSaved(store);
    return products.length
      ? json({ products, count: products.length }, 200, 'fallback')
      : json({ error: 'Etsy products are temporarily unavailable.' }, 502);
  }
}

async function readOne(client, store, id) {
  try {
    const [shopId, listing] = await Promise.all([readShopId(client), client.get(`/listings/${id}?includes=Images`)]);
    if (!isVisible(listing, shopId)) return json({ products: [], count: 0 }, 200, 'complete');
    const product = normalizeListing(listing);
    return json({ products: product ? [product] : [], count: product ? 1 : 0 }, 200, 'complete');
  } catch (error) {
    if (error.status === 404) return json({ products: [], count: 0 }, 200, 'fallback');
    console.warn('Etsy listing unavailable:', error.message);
    const product = (await readSaved(store)).find((item) => item.etsyListingId === id);
    return product
      ? json({ products: [product], count: 1 }, 200, 'fallback')
      : json({ error: 'Etsy products are temporarily unavailable.' }, 502);
  }
}

export async function handleEtsyProducts(request, { store = snapshots, client } = {}) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  const requestedId = (new URL(request.url).searchParams.get('listing_id') || '').replace(/^etsy-/, '');
  if (requestedId && !/^\d+$/.test(requestedId)) return json({ error: 'Invalid Etsy listing ID.' }, 400);
  const apiKey = readEtsyApiKey();
  if (!client && !apiKey.includes(':')) return json({ error: 'Etsy product sync is not configured.' }, 503);
  const etsy = client || etsyClient(apiKey);
  return requestedId ? readOne(etsy, store, REPLACED_LISTING_IDS[requestedId] || requestedId) : readCatalogue(etsy, store);
}

export default (request) => handleEtsyProducts(request);

export const config = { path: '/api/etsy-products', method: 'GET' };
