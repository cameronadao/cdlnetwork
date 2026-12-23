import { createHmac, timingSafeEqual } from 'node:crypto';

const LIFETIME = 86400;
const sign = (payload, secret) => createHmac('sha256', secret).update(`download-link:${payload}`).digest('base64url');

// The email links to our own domain: links to the storage host get the message filtered as spam.
export function ownDownloadUrl(productId, index, { secret = process.env.STRIPE_WEBHOOK_SECRET, now = Date.now() } = {}) {
  if (!secret) throw new Error('Download links cannot be signed.');
  const payload = Buffer.from(JSON.stringify([productId, index, Math.floor(now / 1000) + LIFETIME])).toString('base64url');
  return `https://cdbprojects.com/api/file?t=${payload}.${sign(payload, secret)}`;
}

export function readDownloadToken(token, { secret = process.env.STRIPE_WEBHOOK_SECRET, now = Date.now() } = {}) {
  const [payload, signature, extra] = String(token || '').split('.');
  if (!secret || !payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret)), received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  const [productId, index, expires] = JSON.parse(Buffer.from(payload, 'base64url').toString());
  return { productId, index, expired: expires < now / 1000 };
}
