import { createHash, timingSafeEqual } from 'node:crypto';

const digest = Buffer.from('dc758aa2f38068f7a92c3e0a606bacba445c33dfb2100bf1c95a3b76af92f083', 'hex');
const expires = Date.parse('2026-12-07T23:18:46.136Z');
const links = Object.entries({
  "ultimate-guide-stress-free-christmas": "https://buy.stripe.com/aFa00jaPWemi0Z24Nd4Vy00",
  "the-bible-explained-a-complete-guide-to-the-66-books": "https://buy.stripe.com/3cI7sL6zG91YbDG7Zp4Vy01",
  "walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday": "https://buy.stripe.com/cNi4gz5vC2DAbDG1B14Vy06",
  "digitals-planners-journals-canva-templates": "https://buy.stripe.com/dRm6oHcY4fqm4be6Vl4Vy05",
  "faceless-marketing-faceless-instagram-ebook-template": "https://buy.stripe.com/28E9ATgagguqgY0a7x4Vy02",
  "marketing-sans-visage-faceless-instagram-ebook-template-fr": "https://buy.stripe.com/aFa8wP1fmcea6jmcfF4Vy03",
  "the-art-of-the-first-date-masterclass-guide": "https://buy.stripe.com/8x228r3nu5PMbDGbbB4Vy04",
  "the-resonance-blueprint": "https://buy.stripe.com/00w7sL1fmdieazCbbB4Vy07",
  "cdl-master-library-400000-digital-products": "https://buy.stripe.com/9B600jbU0cea0Z23J94Vy08",
  "the-ultimate-junior-explorer-collection": "https://buy.stripe.com/4gMaEX3nu0vsgY0bbB4Vy09",
  "the-power-of-affirmative-prayer-complete-guide-co-creating-reality": "https://buy.stripe.com/fZu28r7DKba6ePSgvV4Vy0a",
  "the-ai-marketing-edge": "https://buy.stripe.com/7sYdR90bifqm4bea7x4Vy0c",
  "michael-jackson-songs-context-truth": "https://buy.stripe.com/aFa3cv5vCba6azCbbB4Vy0b",
  "the-ai-marketing-edge-bundle": "https://buy.stripe.com/3cI9ATcY4ba6azC2F54Vy0d",
  "the-chefs-method": "https://buy.stripe.com/8x214n8HO2DAcHK1B14Vy0e",
  "the-thanksgiving-method": "https://buy.stripe.com/4gMfZh2jqa62dLO6Vl4Vy0f",
  "vacation-planner-pro-digital-excel": "https://buy.stripe.com/8x214n1fmemibDGgvV4Vy0g",
  "beauty-business-studio-complete-template-collection": "https://buy.stripe.com/28E9ATcY4guq5fi93t4Vy0h",
  "beauty-instagram-kit-160-templates-fr-en": "https://buy.stripe.com/7sY00je281zwfTWgvV4Vy0j",
  "beauty-academy-workbook-template-bundle": "https://buy.stripe.com/28EdR95vC1zw6jmgvV4Vy0i",
  "beauty-business-templates-bundle-150": "https://buy.stripe.com/dRmbJ13nua626jm3J94Vy0k",
  "etsy-4633981573": "https://buy.stripe.com/eVqcN55vC3HE37afrR4Vy0m",
  "etsy-4633927809": "https://buy.stripe.com/8x228r2jqemibDGfrR4Vy0l",
  "etsy-4633863816": "https://buy.stripe.com/28E4gz5vCemiazC3J94Vy0n",
  "etsy-4467969354": "https://buy.stripe.com/14AcN5cY46TQdLObbB4Vy0o",
  "etsy-4479266755": "https://buy.stripe.com/28E4gz3nu1zwazC0wX4Vy0p",
  "etsy-4626092201": "https://buy.stripe.com/5kQ8wPcY45PM4beenN4Vy0q",
  "etsy-4542956167": "https://buy.stripe.com/00waEX4ry1zwbDGgvV4Vy0s",
  "etsy-4624836019": "https://buy.stripe.com/dRmeVd6zGemibDGa7x4Vy0r",
  "etsy-4467531808": "https://buy.stripe.com/cNi00j4ryba6dLO2F54Vy0t",
  "etsy-4467528404": "https://buy.stripe.com/dRm28rcY43HEbDG1B14Vy0u",
  "etsy-4467516257": "https://buy.stripe.com/7sY6oHf6cdiecHK1B14Vy0v",
  "etsy-4467518386": "https://buy.stripe.com/cNibJ14ryemi37abbB4Vy0w",
  "etsy-4467515140": "https://buy.stripe.com/5kQdR9cY41zwcHK5Rh4Vy0y",
  "etsy-4521317929": "https://buy.stripe.com/9B6dR90bi7XU9vy5Rh4Vy0x",
  "etsy-4517829497": "https://buy.stripe.com/8x27sLgag0vs8ruenN4Vy0z",
  "etsy-4512199632": "https://buy.stripe.com/9B600j2jq4LIgY0gvV4Vy0A",
  "etsy-4573812695": "https://buy.stripe.com/cNidR9gagcea6jmgvV4Vy0B",
  "etsy-4569454342": "https://buy.stripe.com/bJe14n4ry6TQfTWgvV4Vy0C",
  "apple-books-6838908579": "https://buy.stripe.com/aFa3cv3nuemi0Z23J94Vy0D",
  "apple-books-6838911853": "https://buy.stripe.com/7sY00jaPWemifTWa7x4Vy0E"
});

export default async function handle(request) {
  const credential = request.headers.get('authorization') || '';
  const tokenHash = createHash('sha256').update(credential.slice(7)).digest();
  const reply = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  if (request.method !== 'POST' || Date.now() >= expires || !credential.startsWith('Bearer ') ||
      !timingSafeEqual(digest, tokenHash)) return reply({ error: 'Not found' }, 404);

  const input = await request.json().catch(() => null);
  const entry = Number.isSafeInteger(input?.index) ? links[input.index] : null;
  if (!entry) return reply({ error: 'Invalid catalogue index' }, 400);
  const [product, checkout] = entry;
  const key = process.env.STRIPE_CATALOG_KEY || '';
  if (!key.startsWith('rk_live_')) return reply({ error: 'Live catalog credential missing' }, 503);
  const headers = { authorization: `Bearer ${key}`, 'stripe-version': '2026-10-28.endive' };
  const query = new URLSearchParams({ active: 'true', limit: '100' });
  try {
    let link;
    while (true) {
      const response = await fetch(`https://api.stripe.com/v1/payment_links?${query}`, { headers, signal: AbortSignal.timeout(7000) });
      if (!response.ok) return reply({ error: 'Stripe listing failed', upstreamStatus: response.status }, 502);
      const page = await response.json();
      link = page.data.find((item) => item.url === checkout && item.livemode === true && item.metadata?.cdb_catalog_id === product);
      if (link || !page.has_more) break;
      query.set('starting_after', page.data.at(-1).id);
    }
    if (!link) return reply({ error: 'Matching live Payment Link not found' }, 409);
    if (!link.allow_promotion_codes) {
      const response = await fetch(`https://api.stripe.com/v1/payment_links/${encodeURIComponent(link.id)}`, {
        method: 'POST', headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ allow_promotion_codes: 'true' }), signal: AbortSignal.timeout(7000)
      });
      if (!response.ok) return reply({ error: 'Stripe update failed', upstreamStatus: response.status }, 502);
      link = await response.json();
    }
    if (link.url !== checkout || !link.allow_promotion_codes || !link.active || !link.livemode) {
      return reply({ error: 'Unexpected Stripe configuration' }, 502);
    }
    return reply({ product, url: checkout, allow_promotion_codes: true });
  } catch {
    return reply({ error: 'Stripe request failed' }, 502);
  }
}

export const config = { path: '/api/enable-catalog-stripe-promo', method: 'POST' };
