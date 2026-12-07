import { createHash, timingSafeEqual } from 'node:crypto';

// Public CDB Projects catalogue snapshot, 2026-12-07. Prices are TTC in euro cents.
const catalogue = [
  [
    "ultimate-guide-stress-free-christmas",
    "Le Guide ultime pour un Noël sans stress",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-bible-explained-a-complete-guide-to-the-66-books",
    "La Bible expliquée : guide complet des 66 livres",
    699,
    "eur",
    "txcd_10302000"
  ],
  [
    "walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday",
    "Marcher avec Jésus pendant le Carême : dévotionnel de 46 jours, du mercredi des Cendres au dimanche de la Résurrection",
    599,
    "eur",
    "txcd_10302000"
  ],
  [
    "digitals-planners-journals-canva-templates",
    "Digitals Planners & Journals (Canva Templates)",
    3999,
    "eur",
    "txcd_10503000"
  ],
  [
    "faceless-marketing-faceless-instagram-ebook-template",
    "Faceless Marketing & Faceless Instagram eBook and Template",
    1499,
    "eur",
    "txcd_10000000"
  ],
  [
    "marketing-sans-visage-faceless-instagram-ebook-template-fr",
    "Marketing Sans Visage & Faceless Instagram eBook and Template",
    1499,
    "eur",
    "txcd_10000000"
  ],
  [
    "the-art-of-the-first-date-masterclass-guide",
    "L’Art du Premier Rendez-vous : Le Guide Masterclass",
    799,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-resonance-blueprint",
    "The Resonance Blueprint",
    999,
    "eur",
    "txcd_10302000"
  ],
  [
    "cdl-master-library-400000-digital-products",
    "CDL Master Library: 400,000+ Digital Products",
    499,
    "eur",
    "txcd_10000000"
  ],
  [
    "the-ultimate-junior-explorer-collection",
    "The Ultimate Junior Explorer Collection",
    2499,
    "eur",
    "txcd_10000000"
  ],
  [
    "the-power-of-affirmative-prayer-complete-guide-co-creating-reality",
    "La Puissance de la Prière Affirmative / Guide Complet pour Cocréer sa Réalité",
    999,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-ai-marketing-edge",
    "L’AVANTAGE DU MARKETING PAR L’IA",
    1499,
    "eur",
    "txcd_10302000"
  ],
  [
    "michael-jackson-songs-context-truth",
    "MICHAEL JACKSON / Songs, Context, Truth",
    2499,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-ai-marketing-edge-bundle",
    "The AI Marketing Edge Bundle",
    2499,
    "eur",
    "txcd_10000000"
  ],
  [
    "the-chefs-method",
    "La Méthode du Chef",
    1499,
    "eur",
    "txcd_10302000"
  ],
  [
    "the-thanksgiving-method",
    "La Méthode Thanksgiving",
    1699,
    "eur",
    "txcd_10302000"
  ],
  [
    "vacation-planner-pro-digital-excel",
    "Organisateur de Voyage Pro",
    1079,
    "eur",
    "txcd_10503000"
  ],
  [
    "beauty-business-studio-complete-template-collection",
    "Beauty Business Studio — Collection complète de templates pour les professionnels de la beauté",
    9900,
    "eur",
    "txcd_10503000"
  ],
  [
    "beauty-instagram-kit-160-templates-fr-en",
    "Beauty Instagram Kit : 160 templates personnalisables pour les professionnels de la beauté (FR/EN)",
    2399,
    "eur",
    "txcd_10503000"
  ],
  [
    "beauty-academy-workbook-template-bundle",
    "Pack de templates de formation pour académie de beauté",
    1920,
    "eur",
    "txcd_10503000"
  ],
  [
    "beauty-business-templates-bundle-150",
    "Beauty Business Studio : 150 modèles modifiables",
    1680,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4633981573",
    "Christmas Sale Campaign Kit – Modèles Canva de Noël pour boutique",
    960,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4633927809",
    "Christmas Branding Kit — Étiquettes de bougies de Noël et identité visuelle, modèles Canva",
    1079,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4633863816",
    "Kit marketing de Noël pour boutique, templates Canva modifiables français et anglais",
    588,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4467969354",
    "The Ultimate Digital Empire Vault – 400,000+ PLR & MRR Assets",
    576,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4479266755",
    "Weekly Wellness Tracker – Printable PDF for Points & Meal Planning | Weight Watchers® Compatible",
    108,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4626092201",
    "Kit Création Entreprise | Fiches de Vision, Compétences & Idées Business | Template Planner Entrepreneur | Modèles Modifiables PowerPoint",
    840,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4542956167",
    "Video Marketing Guide Digital Download | Business Marketing Strategy Ebook | Video Content Creation Tips | Modern Marketer PDF",
    359,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4624836019",
    "Beauty Booking Policy Template | Salon Client Guide & Cancellation Policy | Esthetician Lash Brow Nail Studio Welcome Kit | Editable Canva",
    1320,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4467531808",
    "Le coffre-fort ultime de l'empire numérique - Plus de 400 000 Produits Digitaux (PLR et MRR)",
    959,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4467528404",
    "L'Art du Premier Date",
    1079,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4467516257",
    "The Resonance Blueprint: A Masterclass in Somatic Pleasure & Modern Intimacy",
    3240,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4467518386",
    "Faceless Instagram Masterclass + Templates",
    1799,
    "eur",
    "txcd_10000000"
  ],
  [
    "etsy-4467515140",
    "The Complete Spiritual & Manifestation Journal Bundle (30+ Printables)",
    959,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4521317929",
    "Create In Me – 40-Day Spiritual Transformation System | Lent Devotional, Prayer Journal, Surrender Workbook | Digital PDF",
    119,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4517829497",
    "The Travel Companion – Digital Ebook | 100 Travel Tips for Planning, Packing, Hotels & Safety",
    343,
    "eur",
    "txcd_10302000"
  ],
  [
    "etsy-4512199632",
    "Funeral & Memorial Planning Guide | End of Life Organizer | Digital PDF | Estate and Final Wishes Workbook",
    198,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4573812695",
    "French Speaking Practice Guide | Learn to Speak French Without Freezing | Adult French Conversation Workbook | Digital Download PDF",
    1439,
    "eur",
    "txcd_10503000"
  ],
  [
    "etsy-4569454342",
    "Online Business Startup Guide PDF, Email Marketing System for Beginners, Digital Product Planner",
    839,
    "eur",
    "txcd_10503000"
  ],
  [
    "apple-books-6838908579",
    "Noël, simplifié : un plan de 30 jours pour les dépenses de vacances, l'hébergement et les traditions",
    899,
    "eur",
    "txcd_10302000"
  ],
  [
    "apple-books-6838911853",
    "Christmas, Simplified: A 30-Day Plan for Holiday Spending, Hosting and Traditions",
    899,
    "eur",
    "txcd_10302000"
  ]
];

const fingerprint = (values) => createHash('sha256').update(JSON.stringify(values)).digest('hex');

async function stripe(path, fields, idempotencyKey) {
  const headers = {
    authorization: `Bearer ${process.env.STRIPE_CATALOG_KEY}`,
    'stripe-version': '2026-10-28.endive'
  };
  const options = { headers, signal: AbortSignal.timeout(15000) };
  if (fields) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    headers['idempotency-key'] = idempotencyKey;
    options.method = 'POST';
    options.body = new URLSearchParams(fields);
  }
  const response = await fetch(`https://api.stripe.com/v1/${path}`, options);
  const data = await response.json();
  if (!response.ok) {
    const code = String(data.error?.code || data.error?.type || 'unknown');
    const detail = String(data.error?.message || '').replace(/(?:sk|rk)_(?:live|test)_[a-z0-9_]+/gi, '[redacted]').slice(0, 400);
    throw Object.assign(new Error(`Stripe HTTP ${response.status} (${code}) on ${path.split('?')[0]}: ${detail}`), { status: response.status });
  }
  return data;
}

async function listActiveLinks() {
  const links = new Map();
  const query = new URLSearchParams({ active: 'true', limit: '100' });
  while (true) {
    const page = await stripe(`payment_links?${query}`);
    for (const link of page.data) {
      const reference = link.metadata?.cdb_catalog_reference;
      if (reference) links.set(reference, link);
    }
    if (!page.has_more) return links;
    query.set('starting_after', page.data.at(-1).id);
  }
}

async function provision([id, title, amount, currency, taxCode], activeLinks) {
  const reference = fingerprint([id, amount, currency, taxCode, 'classic-v1']);
  const existing = activeLinks.get(reference);
  if (existing) return existing;

  const productId = `prod_cdb_${fingerprint([id, taxCode]).slice(0, 32)}`;
  let product;
  try {
    product = await stripe(`products/${productId}`);
  } catch (error) {
    if (error.status !== 404) throw error;
    product = await stripe('products', {
      id: productId, name: title, tax_code: taxCode, 'metadata[cdb_catalog_id]': id
    }, productId);
  }
  if (!product.livemode || !product.active || product.tax_code !== taxCode || product.metadata?.cdb_catalog_id !== id) {
    throw new Error('Stripe product does not match the catalog.');
  }

  const lookup = `cdb_${fingerprint([id, amount, currency, taxCode, 'managed-v1'])}`;
  const query = new URLSearchParams({ 'lookup_keys[]': lookup, product: productId, active: 'true' });
  const price = (await stripe(`prices?${query}`)).data[0] || await stripe('prices', {
    product: productId, unit_amount: String(amount), currency, lookup_key: lookup, tax_behavior: 'inclusive'
  }, lookup);
  if (!price.livemode || !price.active || price.type !== 'one_time' || price.unit_amount !== amount ||
      price.currency !== currency || price.tax_behavior !== 'inclusive') {
    throw new Error('Stripe price does not match the catalog.');
  }

  return stripe('payment_links', {
    'line_items[0][price]': price.id,
    'line_items[0][quantity]': '1',
    'metadata[cdb_catalog_id]': id,
    'metadata[cdb_catalog_reference]': reference
  }, `cdb-link-${reference}`);
}


const authorizationDigest = Buffer.from('f86f0c4e010ffaceee1b834a421e65b73780ebcd386ba33cbf98cd7e05324f19', 'hex');
const expiresAt = Date.parse('2026-12-07T18:45:58.612Z');

export default async function handle(request) {
  const credential = request.headers.get('authorization') || '';
  const tokenDigest = createHash('sha256').update(credential.slice(7)).digest();
  const headers = { 'cache-control': 'no-store' };
  const reply = (data, status = 200) => Response.json(data, { headers, status });
  if (request.method !== 'POST' || Date.now() >= expiresAt ||
      !credential.startsWith('Bearer ') || !timingSafeEqual(authorizationDigest, tokenDigest)) {
    return reply({ error: 'Not found' }, 404);
  }
  if (!/^rk_live_/.test(process.env.STRIPE_CATALOG_KEY || '')) {
    return reply({ error: 'The production Stripe catalog secret is missing or has the wrong type.' }, 503);
  }
  const input = await request.json().catch(() => null);
  const item = Number.isSafeInteger(input?.index) ? catalogue[input.index] : null;
  if (!item) return reply({ error: 'Invalid catalogue index' }, 400);
  const [id, title, amount, currency] = item;
  try {
    const link = await provision(item, await listActiveLinks());
    if (!link.active || !link.livemode || !/^https:\/\/buy\.stripe\.com\//.test(link.url)) {
      return reply({ id, error: 'Stripe did not return an active live payment URL.' }, 502);
    }
    return reply({ id, title, amount, currency, url: link.url });
  } catch (error) {
    return reply({ id, error: error.message }, error.status === 429 ? 429 : 502);
  }
}

export const config = { path: '/api/stripe-catalog-run', method: 'POST' };
