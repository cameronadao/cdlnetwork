import { createHash, timingSafeEqual } from 'node:crypto';

const digest = Buffer.from('ca54736209d0e34099e54a591d7ec2439892942af53c16cde1ea215b08946ff4', 'hex');
const expires = Date.parse('2026-12-07T23:15:33.927Z');
const checkout = 'https://buy.stripe.com/3cI7sL6zG91YbDG7Zp4Vy01';
const product = 'the-bible-explained-a-complete-guide-to-the-66-books';

export default async function handle(request) {
  const credential = request.headers.get('authorization') || '';
  const tokenHash = createHash('sha256').update(credential.slice(7)).digest();
  const reply = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  if (request.method !== 'POST' || Date.now() >= expires || !credential.startsWith('Bearer ') ||
      !timingSafeEqual(digest, tokenHash)) return reply({ error: 'Not found' }, 404);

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
    return reply({ url: checkout, allow_promotion_codes: true });
  } catch {
    return reply({ error: 'Stripe request failed' }, 502);
  }
}

export const config = { path: '/api/enable-bible-stripe-promo', method: 'POST' };
