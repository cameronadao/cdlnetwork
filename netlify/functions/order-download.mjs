import {
  createSignedDownloads, getDeliveryAssets, getProductAssets, getProducts, jsonResponse, requiredEnvironment,
  resolveCatalogId, stripeRequest, isNonProduction
} from './_shared/commerce.mjs';

// Shown on a page that can be opened from an email: enough to recognize the address, not to collect it.
export const maskEmail = (value) => String(value || '').replace(/^(.)[^@]*(@.+)$/, '$1•••$2');

export default async function orderDownload(request) {
  if (request.method !== 'GET') return jsonResponse({ error: 'Method not allowed.' }, 405);
  if (isNonProduction(request)) return jsonResponse({ error: 'Delivery is disabled in previews.' }, 503);
  const missing = requiredEnvironment();
  if (missing.length) return jsonResponse({ error: 'Secure delivery is not configured yet.' }, 503);
  const sessionId = new URL(request.url).searchParams.get('session_id') || '';
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) return jsonResponse({ error: 'Invalid order reference.' }, 400);

  try {
    const session = await stripeRequest(`checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent.latest_charge`);
    if (session.payment_status !== 'paid' || session.mode !== 'payment') {
      return jsonResponse({ error: 'Payment has not been confirmed.' }, 403);
    }
    if (session.payment_intent?.latest_charge?.refunded === true) {
      return jsonResponse({ error: 'This order was refunded.' }, 403);
    }
    let productId = session.metadata?.product_id;
    if (!productId && session.payment_link && session.metadata?.cdb_catalog_id) {
      const soldId = session.metadata.cdb_catalog_id;
      productId = getProductAssets(soldId, await getDeliveryAssets()).length ? soldId : resolveCatalogId(soldId, await getProducts());
    }
    if (!productId) return jsonResponse({ error: 'No product is attached to this order.' }, 404);
    const links = await createSignedDownloads(productId);
    return jsonResponse({ email: maskEmail(session.customer_details?.email), links });
  } catch (error) {
    console.error('Order download could not be created:', error);
    return jsonResponse({ error: 'Your download is not available yet. Please contact support.' }, 500);
  }
}

export const config = { path: '/api/order-download', method: 'GET' };
