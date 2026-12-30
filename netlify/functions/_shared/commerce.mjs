import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { r2Settings, signR2Download } from './r2.mjs';

const productsPath = resolve(process.cwd(), 'data/products.json');
const assetsPath = resolve(process.cwd(), 'netlify/functions/_shared/delivery-assets.json');
const stripeProductsPath = resolve(process.cwd(), 'netlify/functions/_shared/stripe-products.json');

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

// Preview and branch deployments must never create or fulfill live orders.
export function isNonProduction(request, environment = process.env) {
  const context = environment.CONTEXT;
  const host = new URL(request.url).hostname;
  return Boolean((context && context !== 'production') ||
    /--[^.]+\.netlify\.app$/i.test(host) || host === 'localhost' || host === '127.0.0.1');
}

// Stripe reports an order whose promotion code covers the whole price as "no_payment_required", never "paid".
export function isSettled(session) {
  return session?.mode === 'payment' && (session.payment_status === 'paid' ||
    (session.payment_status === 'no_payment_required' && session.status === 'complete' && session.amount_total === 0));
}

export async function getProducts() {
  return JSON.parse(await readFile(productsPath, 'utf8'));
}

export async function getDeliveryAssets() {
  return JSON.parse(await readFile(assetsPath, 'utf8'));
}

export async function getStripeProducts() {
  return JSON.parse(await readFile(stripeProductsPath, 'utf8'));
}

// Listings whose content differs from the product their old address now points to.
const NOT_EQUIVALENT = new Set(['etsy-4521317929', 'etsy-4556937409', 'etsy-4569454342']);

// IDs of retired listings are kept as aliases of the product that replaced them.
export function resolveCatalogId(id, products) {
  if (NOT_EQUIVALENT.has(id)) return id;
  return products.find((item) => item?.id !== id && Array.isArray(item?.aliasIds) && item.aliasIds.includes(id))?.id || id;
}

// These two Stripe Payment Links were created with the older catalog_id/language
// metadata rather than cdb_catalog_id. Resolve each to its own private file.
// The link ID and language must agree; never infer a delivery file from a name.
const WEDDING_FAVOR_LINKS = Object.freeze({
  plink_1Us89wE2U8puF4rUQXIC8q0h: { language: 'fr', productId: 'cadeaux-invites-mariage-faits-main' },
  plink_1Us8A9E2U8puF4rUeKaDkOO3: { language: 'en', productId: 'handmade-wedding-favors' }
});

export function paymentLinkCatalogId(session) {
  if (!session?.payment_link) return undefined;
  const metadata = session.metadata || {};
  const wedding = Object.hasOwn(WEDDING_FAVOR_LINKS, session.payment_link)
    ? WEDDING_FAVOR_LINKS[session.payment_link] : null;
  if (wedding) {
    if (metadata.catalog_id === 'cadeaux-invites-mariage-faits-main' && metadata.language === wedding.language) {
      return wedding.productId;
    }
    return undefined;
  }
  return metadata.cdb_catalog_id || undefined;
}

export function getSiteUrl() {
  const value = process.env.SITE_URL || process.env.URL || 'https://cdlnetwork.netlify.app';
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error('SITE_URL must use HTTPS.');
  return url.origin;
}

export function requiredEnvironment() {
  const keys = [
    'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'SUPABASE_URL',
    'RESEND_API_KEY', 'RESEND_FROM_EMAIL'
  ];
  const missing = keys.filter((key) => !process.env[key]);
  if (!r2Settings()) missing.push('R2 configuration');
  if (!process.env.SUPABASE_SECRET_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    missing.push('SUPABASE_SECRET_KEY');
  }
  return missing;
}

export function supabaseAuthHeaders(extra = {}) {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const key = secretKey || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    apikey: key,
    ...(secretKey ? {} : { authorization: `Bearer ${key}` }),
    ...extra
  };
}

export function getProductAssets(productId, manifest) {
  const entries = manifest?.[productId];
  if (!Array.isArray(entries)) return [];
  return entries.filter((entry) => entry && typeof entry.path === 'string' && entry.path && typeof entry.name === 'string' && entry.name);
}

export async function createSignedDownloads(productId) {
  const manifest = await getDeliveryAssets();
  const entries = getProductAssets(productId, manifest);
  if (!entries.length) throw new Error(`No private delivery files are configured for ${productId}.`);

  const r2 = r2Settings();
  if (!r2) throw new Error('Private R2 EU delivery unavailable.');
  const signEntry = async (entry) => {
    const candidates = entry.name.endsWith('.epub') && !entry.path.endsWith('.epub')
      ? [entry.path, `${entry.path}.epub`]
      : [entry.path];
    return { name: entry.name, url: await signR2Download(candidates, r2) };
  };

  const links = [];
  const batchSize = 8;
  for (let offset = 0; offset < entries.length; offset += batchSize) {
    const batch = entries.slice(offset, offset + batchSize);
    links.push(...await Promise.all(batch.map(signEntry)));
  }
  return links;
}

export async function stripeRequest(path, options = {}) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      'stripe-version': process.env.STRIPE_API_VERSION || '2026-10-28.endive',
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `Stripe request failed (${response.status}).`);
  return data;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

