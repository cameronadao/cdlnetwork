import { createHmac, timingSafeEqual } from 'node:crypto';
import { createSignedDownloads, escapeHtml, getProducts, jsonResponse, supabaseAuthHeaders } from './_shared/commerce.mjs';

const previewProducts = {
  "etsy-4555854693": { title: "Bible Study Cheat Sheet" },
  "digitals-planners-journals-canva-templates": { title: "Spiritual Planners" },
  "the-ultimate-junior-explorer-collection": { title: "The Ultimate Junior Explorer Collection" },
  "beauty-business-studio-complete-template-collection": { title: "Beauty Business Studio" },
  "beauty-academy-workbook-template-bundle": { title: "Beauty Academy Workbook" },
  "etsy-4623387359": { title: "Beauty Client Welcome Pack" },
  "etsy-4479266755": { title: "Weekly Wellness Tracker" },
  "etsy-4542956167": { title: "Video That Converts" },
  "etsy-4554772054": { title: "The Scripture Compass Workbook" },
  "etsy-4555850648": { title: "The Sacred Canon Workbook" },
  "walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday": { title: "Walking with Jesus Through Lent" },
  "faceless-marketing-faceless-instagram-ebook-template": { title: "Faceless Marketing" },
  "the-art-of-the-first-date-masterclass-guide": { title: "The Art of the First Date" },
  "the-resonance-blueprint": { title: "The Resonance Blueprint" },
  "the-power-of-affirmative-prayer-complete-guide-co-creating-reality": { title: "The Power of Affirmative Prayer" },
  "the-ai-marketing-edge": { title: "The AI Marketing Edge" },
  "the-ai-marketing-edge-cheat-sheet": { title: "The AI Marketing Edge — Cheat Sheet" },
  "michael-jackson-songs-context-truth": { title: "Michael Jackson — Songs, Context, Truth" },
  "the-ai-marketing-edge-resources-report": { title: "The AI Marketing Edge — Resources Report" },
  "the-ai-marketing-edge-bundle": { title: "The AI Marketing Edge Bundle" },
  "the-chefs-method": { title: "The Chef’s Method" },
  "the-thanksgiving-method": { title: "The Thanksgiving Method" },
  "vacation-planner-pro-digital-excel": { title: "Vacation Planner Pro" },
  "instagram-b-roll-hooks-bonus": { title: "Instagram B-Roll Hooks & Bonus" },
  "beauty-instagram-kit-160-templates-fr-en": { title: "Beauty Instagram Kit" },
  "beauty-feed-method-30-day-workbook": { title: "Beauty Feed Method" },
  "beauty-business-templates-bundle-150": { title: "Beauty Business Starter Bundle" },
  "etsy-4624836019": { title: "Beauty Booking Policy Kit" },
  "apple-books-6838908579": { title: "Christmas, Simplified" },
  "etsy-4626092201": { title: "Business Startup Kit" },
  "ultimate-guide-stress-free-christmas": { title: "The Ultimate Guide to a Stress-Free Christmas" },
  "apple-books-6843052713": { title: "From Library to Catalog" },
  "apple-books-6843301285": { title: "Follow Through" },
  "etsy-4633927809": { title: "Christmas Branding Kit" },
  "etsy-4633981573": { title: "Christmas Sale Campaign Kit" },
  'etsy-4633863816': { title: 'Christmas Business Marketing Kit' },
  'etsy-4467969354': {
    title: '400 000 Digital Products',
    translations: { fr: { title: '400 000 produits digitaux' } }
  }
};

function isValidSignature(rawBody, header, secret) {
  const parts = header.split(',').map((part) => part.trim().split('='));
  const timestamp = Number(parts.find(([key]) => key === 't')?.[1]);
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300 || !signatures.length) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
  return signatures.some((signature) => {
    const supplied = Buffer.from(signature, 'hex');
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
}

async function supabaseRequest(path, options = {}) {
  const base = process.env.SUPABASE_URL.replace(/\/$/, '');
  const response = await fetch(`${base}/rest/v1/${path}`, {
    ...options,
    headers: supabaseAuthHeaders({ 'content-type': 'application/json', ...(options.headers || {}) })
  });
  if (!response.ok) throw new Error(`Order database request failed (${response.status}).`);
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}

function emailMarkup(product, links, locale, hasConfirmationPage) {
  const title = escapeHtml(product.translations?.[locale]?.title || product.title);
  const downloads = links.map((link) => `<li><a href="${escapeHtml(link.url)}">${escapeHtml(link.name)}</a></li>`).join('');
  const renewalFr = hasConfirmationPage ? ' Vous pouvez revenir à la page de confirmation pour en générer de nouveaux si nécessaire.' : '';
  const renewalEn = hasConfirmationPage ? ' You can return to the confirmation page to generate new links if needed.' : '';
  if (locale === 'fr') {
    return { subject: `Votre téléchargement : ${title}`, html: `<p>Merci pour votre achat !</p><h1>${title}</h1><p>Vos liens de téléchargement privés expirent dans 24 heures.${renewalFr}</p><ul>${downloads}</ul><p>CDB Projects</p>` };
  }
  return { subject: `Your download: ${title}`, html: `<p>Thank you for your purchase!</p><h1>${title}</h1><p>Your private download links expire in 24 hours.${renewalEn}</p><ul>${downloads}</ul><p>CDB Projects</p>` };
}

function brandedDeliveryEmail(product, links, session) {
  const title = escapeHtml(product.translations?.fr?.title || product.title);
  const multipleFiles = links.length > 1;
  const firstName = session.customer_details?.individual_name?.trim().split(/\s+/)[0];
  const greeting = firstName ? `Bonjour ${escapeHtml(firstName)},` : 'Bonjour,';
  const orderReference = escapeHtml(session.id);
  const downloads = links.map((link) => `
    <tr><td style="padding:0 0 12px;">
      <a href="${escapeHtml(link.url)}" style="display:inline-block;background:#080808;border:1px solid #080808;padding:12px 18px;color:#ffffff;font-weight:700;text-decoration:none;">${multipleFiles ? `Télécharger ${escapeHtml(link.name)}` : 'Télécharger mon produit'}</a>
      <p style="margin:12px 0 4px;">Si le bouton ne s’ouvre pas, copiez cette adresse dans votre navigateur.</p>
      <div style="color:#505050;font-size:13px;word-break:break-all;overflow-wrap:anywhere;">${escapeHtml(link.url)}</div>
    </td></tr>`).join('');
  return {
    subject: `Votre téléchargement : ${product.translations?.fr?.title || product.title}`,
    html: `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CDB Projects</title></head>
    <body style="margin:0;padding:0;background:#f5f5f5;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f5f5f5"><tr><td align="center" style="padding:24px 12px;">
        <!--[if mso]><table role="presentation" width="620"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:620px;border:1px solid #e5e5e5;font-family:Arial,sans-serif;">
          <tr><td bgcolor="#080808" style="padding:22px 24px;border-bottom:1px solid #414141;">
            <table role="presentation" cellpadding="0" cellspacing="0"><tr>
              <td width="42" style="padding-right:12px;"><img src="https://cdbprojects.com/assets/images/logo-black.png" width="42" height="42" alt="" style="display:block;border:0;border-radius:50%;background:#ffffff;"></td>
              <td style="font:700 17px/22px Arial,sans-serif;"><a href="https://cdbprojects.com/" style="color:#ffffff;text-decoration:none;">CDB Projects</a></td>
            </tr></table>
          </td></tr>
          <tr><td bgcolor="#080808" style="padding:24px;color:#ffffff;">
            <h1 style="margin:0;font-size:30px;line-height:36px;">Votre produit est prêt</h1>
          </td></tr>
          <tr><td style="padding:28px 24px 16px;color:#171816;font-size:16px;line-height:25px;">
            <p style="margin:0 0 12px;">${greeting}</p>
            <p style="margin:0 0 18px;">Merci pour votre achat chez <strong>CDB Projects</strong> ! Votre produit numérique <strong>${title}</strong> est prêt. Cliquez sur le bouton ci-dessous pour accéder à vos fichiers.</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${downloads}</table>
            <p style="margin:0;">${multipleFiles ? 'Les liens de téléchargement expirent dans 24 heures.' : 'Le lien de téléchargement expire dans 24 heures.'} Nous vous conseillons d’enregistrer vos fichiers sur votre appareil pour les retrouver facilement.</p>
          </td></tr>
          <tr><td style="padding:8px 24px 28px;color:#171816;font-size:14px;line-height:22px;">
            <p style="margin:0 0 12px;">Vous avez une question ou un souci avec le téléchargement ? Répondez à cet e-mail en indiquant votre numéro de commande <strong style="overflow-wrap:anywhere;word-break:break-all;">${orderReference}</strong>. Nous vous aiderons à accéder à vos fichiers.</p>
            <p style="margin:0 0 8px;">Cordialement,<br><strong>CDB Projects</strong><br><a href="https://cdbprojects.com/" style="color:#171816;">cdbprojects.com</a><br><a href="tel:+33767468194" style="color:#171816;">+33 7 67 46 81 94</a></p>
            <p style="margin:0 0 12px;font-size:11px;font-weight:700;">CRÉER. CONSTRUIRE. GRANDIR. │ <span lang="en">CREATE. BUILD. GROW.</span></p>
            <a href="https://cdbprojects.com/"><img src="https://cdbprojects.com/assets/images/logo.png" alt="CDB Projects" width="64" height="64" style="display:block;border:0;border-radius:50%;"></a>
          </td></tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td></tr></table>
    </body></html>`
  };
}

export default async function stripeWebhook(request) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);
  const hostname = new URL(request.url).hostname;
  const preview = process.env.CONTEXT === 'deploy-preview' || /^[a-z0-9-]+--cdbprojects\.netlify\.app$/i.test(hostname);
  const secret = preview ? process.env.STRIPE_WEBHOOK_SECRET_PREVIEW : process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    const variable = preview ? 'STRIPE_WEBHOOK_SECRET_PREVIEW' : 'STRIPE_WEBHOOK_SECRET';
    console.error(`Stripe webhook signing secret unavailable: ${variable}.`);
    return jsonResponse({ error: 'Webhook is not configured.' }, 503);
  }
  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature') || '';
  if (!isValidSignature(rawBody, signature, secret)) return jsonResponse({ error: 'Invalid Stripe signature.' }, 400);

  try {
    const event = JSON.parse(rawBody);
    if (preview && event.livemode !== false) return jsonResponse({ received: true });
    if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
      return jsonResponse({ received: true });
    }
    const session = event.data?.object;
    if (!session || session.payment_status !== 'paid' || session.mode !== 'payment') return jsonResponse({ received: true });
    const catalogId = session.metadata?.cdb_catalog_id;
    const classicLink = Boolean(session.payment_link && catalogId);
    if (!preview && classicLink && event.livemode !== true) return jsonResponse({ received: true });
    if (preview && !classicLink) return jsonResponse({ received: true });
    const previewProduct = preview && Object.hasOwn(previewProducts, catalogId) ? previewProducts[catalogId] : null;
    if (classicLink && !previewProduct && catalogId !== 'the-bible-explained-a-complete-guide-to-the-66-books') {
      return jsonResponse({ received: true });
    }
    const productId = classicLink ? catalogId : session.metadata?.product_id;
    const email = session.customer_details?.email;
    if (!productId || !email) throw new Error('Paid session is missing product or customer email.');

    const orders = await supabaseRequest(`orders?stripe_session_id=eq.${encodeURIComponent(session.id)}&select=stripe_session_id,delivered_at`);
    if (orders?.[0]?.delivered_at) return jsonResponse({ received: true, delivered: true });
    await supabaseRequest('orders?on_conflict=stripe_session_id', {
      method: 'POST',
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        stripe_session_id: session.id, product_id: productId, customer_email: email,
        payment_intent_id: typeof session.payment_intent === 'string' ? session.payment_intent : null,
        amount_total: session.amount_total, currency: session.currency, payment_status: 'paid'
      })
    });

    const [links, products] = await Promise.all([createSignedDownloads(productId), getProducts()]);
    const product = previewProduct || products.find((item) => item.id === productId);
    if (!product) throw new Error(`Product ${productId} was not found.`);
    const useBrandedEmail = preview && classicLink;
    const message = useBrandedEmail
      ? brandedDeliveryEmail(product, links, session)
      : emailMarkup(product, links, classicLink || session.metadata?.locale === 'fr' ? 'fr' : 'en', !classicLink);
    const sender = classicLink && !preview
      ? 'CDB Projects <downloads@transactional.cdbprojects.com>'
      : process.env.RESEND_FROM_EMAIL;
    if (!process.env.RESEND_API_KEY || !sender) {
      throw new Error('Delivery email configuration is incomplete.');
    }
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'content-type': 'application/json',
        'idempotency-key': `cdl-order-${session.id}`
      },
      body: JSON.stringify({
        from: sender,
        ...(useBrandedEmail ? { reply_to: 'contact@cdbprojects.com' } : {}),
        to: [email], subject: message.subject, html: message.html
      })
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      const name = typeof problem.name === 'string' && /^[a-z_]{1,60}$/.test(problem.name) ? problem.name : 'unknown';
      const detail = typeof problem.message === 'string' ? problem.message : '';
      const reason = /only send testing emails/i.test(detail) ? 'test recipient restricted'
        : /domain is not verified/i.test(detail) ? 'sender domain not verified'
        : name;
      throw new Error(`Delivery email could not be sent (${response.status}: ${reason}).`);
    }
    await supabaseRequest(`orders?stripe_session_id=eq.${encodeURIComponent(session.id)}`, {
      method: 'PATCH', headers: { prefer: 'return=minimal' },
      body: JSON.stringify({ delivered_at: new Date().toISOString() })
    });
    return jsonResponse({ received: true, delivered: true });
  } catch (error) {
    console.error('Stripe webhook fulfillment failed:', error);
    return jsonResponse({ error: 'Order fulfillment will be retried.' }, 500);
  }
}

export const config = { path: '/api/stripe-webhook', method: 'POST' };
