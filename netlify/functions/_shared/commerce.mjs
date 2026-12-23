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
const NOT_EQUIVALENT = new Set(['etsy-4521317929']);

// IDs of retired listings are kept as aliases of the product that replaced them.
export function resolveCatalogId(id, products) {
  if (NOT_EQUIVALENT.has(id)) return id;
  return products.find((item) => item?.id !== id && Array.isArray(item?.aliasIds) && item.aliasIds.includes(id))?.id || id;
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
  // Supabase always holds the orders; its bucket is only needed while it may serve the files.
  if (!r2Settings()) keys.push('SUPABASE_BUCKET');
  const missing = keys.filter((key) => !process.env[key]);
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
  const signEntry = async (entry) => {
    const candidates = entry.name.endsWith('.epub') && !entry.path.endsWith('.epub')
      ? [entry.path, `${entry.path}.epub`]
      : [entry.path];
    if (r2) {
      try {
        return { name: entry.name, url: await signR2Download(candidates, r2) };
      } catch (error) {
        if (!process.env.SUPABASE_BUCKET) throw new Error(`Private file signing failed for ${entry.name} (${error.message}).`);
        console.error(`R2 could not serve ${entry.name}, using Supabase instead:`, error.message);
      }
    }
    const base = process.env.SUPABASE_URL.replace(/\/$/, '');
    const bucket = encodeURIComponent(process.env.SUPABASE_BUCKET);
    let response;
    for (const candidate of candidates) {
      const objectPath = candidate.split('/').map((segment) => encodeURIComponent(segment).replace(/%3A/gi, ':')).join('/');
      response = await fetch(`${base}/storage/v1/object/sign/${bucket}/${objectPath}`, {
        method: 'POST',
        headers: supabaseAuthHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ expiresIn: 86400 })
      });
      if (response.ok || ![400, 404].includes(response.status)) break;
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const code = String(data.code || data.error || '').replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 60);
      throw new Error(`Private file signing failed for ${entry.name} (${response.status}${code ? ` ${code}` : ''}).`);
    }
    const signedUrl = data.signedURL || data.signedUrl;
    if (!signedUrl) throw new Error('Storage did not return a signed download URL.');
    const downloadUrl = /^https?:\/\//i.test(signedUrl)
      ? signedUrl
      : `${base}/storage/v1${signedUrl.startsWith('/') ? signedUrl : `/${signedUrl}`}`;
    return { name: entry.name, url: downloadUrl };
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
