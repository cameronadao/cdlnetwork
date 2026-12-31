import { createHmac, timingSafeEqual } from 'node:crypto';
import { measurePurchase } from './_shared/purchase-measurement.mjs';
import { createSignedDownloads, escapeHtml, getProducts, jsonResponse, supabaseAuthHeaders, isNonProduction, isSettled, resolveCatalogId, paymentLinkCatalogId } from './_shared/commerce.mjs';
import { ownDownloadUrl } from './_shared/download-links.mjs';

const stripeDeliveryProducts = {
  "cadeaux-invites-mariage-faits-main": {
    "title": "Cadeaux d’invités de mariage faits main : 12 idées à fabriquer en série, personnaliser et offrir le jour J"
  },
  "handmade-wedding-favors": {
    "title": "Handmade Wedding Favors: 12 Ideas to Make in Batches, Personalize, and Give on the Day"
  },
  "etsy-4633981573": {
    "title": "Christmas Sale Campaign Kit"
  },
  "etsy-4633927809": {
    "title": "Christmas Branding Kit"
  },
  "etsy-4633863816": {
    "title": "Christmas Business Marketing Kit"
  },
  "etsy-4626092201": {
    "title": "Business Startup Kit"
  },
  "etsy-4624836019": {
    "title": "Beauty Booking Policy Kit"
  },
  "beauty-business-templates-bundle-150": {
    "title": "Beauty Business Starter Bundle"
  },
  "beauty-business-studio-complete-template-collection": {
    "title": "Beauty Business Studio"
  },
  "beauty-academy-workbook-template-bundle": {
    "title": "Beauty Academy Workbook"
  },
  "beauty-instagram-kit-160-templates-fr-en": {
    "title": "Beauty Instagram Kit"
  },
  "vacation-planner-pro-digital-excel": {
    "title": "Vacation Planner Pro"
  },
  "the-thanksgiving-method": {
    "title": "The Thanksgiving Method"
  },
  "the-chefs-method": {
    "title": "The Chef’s Method"
  },
  "michael-jackson-songs-context-truth": {
    "title": "Michael Jackson — Songs, Context, Truth"
  },
  "the-power-of-affirmative-prayer-complete-guide-co-creating-reality": {
    "title": "The Power of Affirmative Prayer"
  },
  "the-resonance-blueprint": {
    "title": "The Resonance Blueprint"
  },
  "the-art-of-the-first-date-masterclass-guide": {
    "title": "The Art of the First Date"
  },
  "digitals-planners-journals-canva-templates": {
    "title": "Spiritual Planners"
  },
  "walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday": {
    "title": "Walking with Jesus Through Lent"
  },
  "etsy-4542956167": {
    "title": "Video That Converts"
  },
  "etsy-4479266755": {
    "title": "Weekly Wellness Tracker"
  },
  "ultimate-guide-stress-free-christmas": {
    "title": "The Ultimate Guide to a Stress-free Christmas"
  },
  "apple-books-6838911853": {
    "title": "Christmas, Simplified"
  },
  "apple-books-6838908579": {
    "title": "Noël, simplifié"
  },
  "apple-books-6843052713": {
    "title": "From Library to Catalog"
  },
  "apple-books-6843050582": {
    "title": "De la bibliothèque au catalogue"
  },
  "one-answer-at-a-time": {
    "title": "Finding Clients in Online Communities: One Answer at a Time"
  },
  "une-reponse-a-la-fois": {
    "title": "Trouver des clients dans les groupes en ligne : Une réponse à la fois"
  },
  "the-shirt-they-wear-again": {
    "title": "Selling a Print-on-Demand Shirt: The Shirt They Wear Again"
  },
  "le-t-shirt-quon-remet": {
    "title": "Vendre un t-shirt imprimé à la demande : Le t-shirt qu'on remet"
  },
  "here-let-me-show-you": {
    "title": "A YouTube Channel for Your Small Business: Here, Let Me Show You"
  },
  "attendez-je-vous-montre": {
    "title": "Une chaîne YouTube pour votre petite activité : Attendez, je vous montre"
  },
  "three-customers-first": {
    "title": "Testing an Online Business Idea: Three Customers First"
  },
  "trois-clients-dabord": {
    "title": "Tester une idée d'activité en ligne : Trois clients d'abord"
  },
  "the-page-missing-from-the-box": {
    "title": "Helping Customers Use What They Bought: The Page Missing from the Box"
  },
  "la-page-qui-manquait-dans-la-boite": {
    "title": "Aider vos clients à utiliser leur achat : La page qui manquait dans la boîte"
  },
  "one-more-leg-to-stand-on": {
    "title": "Adding a Second Source of Income: One More Leg to Stand On"
  },
  "un-pied-de-plus-sous-la-table": {
    "title": "Ajouter une deuxième source de revenus : Un pied de plus sous la table"
  },
  "the-first-revenue-stream": {
    "title": "Your First Digital Product, Sold by Email: The First Revenue Stream"
  },
  "the-wedding-one-decision-at-a-time": {
    "title": "The Wedding, One Decision at a Time"
  },
  "le-mariage-decision-par-decision": {
    "title": "Le Mariage, décision par décision"
  },
  "is-that-one-of-yours": {
    "title": "Licensing Your Photos: Is That One of Yours?"
  },
  "elle-est-de-vous-cette-photo": {
    "title": "Vendre les droits de vos photos : Elle est de vous, cette photo ?"
  },
  "the-valentines-day-blueprint": {
    "title": "The Valentine’s Day Blueprint"
  },
  "saint-valentin-mode-demploi": {
    "title": "Saint-Valentin, mode d’emploi"
  },
  "where-were-we": {
    "title": "Teaching a Language One-to-One: Where Were We?"
  },
  "on-en-etait-ou": {
    "title": "Donner des cours particuliers de langue : On en était où ?"
  },
  "learning-kituba": {
    "title": "Learning Kituba"
  },
  "apprendre-le-kituba": {
    "title": "Apprendre le kituba"
  },
  "small-affiliate-program": {
    "title": "Starting a Small Affiliate Program: Their Fair Share"
  },
  "petit-programme-affiliation": {
    "title": "Créer un petit programme d'affiliation : La part des autres"
  },
  "questions-you-keep-getting": {
    "title": "Answering the Questions You Keep Getting: Still True Next Year"
  },
  "repondre-questions-qui-reviennent": {
    "title": "Répondre aux questions qui reviennent : Encore vrai l'an prochain"
  },
  "we-met-on-saturday": {
    "title": "Staying in Touch After the Market: We Met on Saturday"
  },
  "on-sest-croises-samedi": {
    "title": "Garder le contact après le marché : On s'est croisés samedi"
  },
  "theyd-rather-not-say": {
    "title": "Serving Embarrassed Customers: They'd Rather Not Say"
  },
  "sans-avoir-a-le-dire": {
    "title": "Bien recevoir un client gêné : Sans avoir à le dire"
  },
  "a-friend-sent-me": {
    "title": "Getting Referrals from Your Clients: A Friend Sent Me"
  },
  "de-la-part-dune-amie": {
    "title": "Se faire recommander par ses clients : De la part d'une amie"
  },
  "who-gets-this-one": {
    "title": "Sorting a Small Email List: Who Gets This One?"
  },
  "chacun-son-courrier": {
    "title": "Trier sa liste e-mail : Chacun son courrier"
  },
  "anything-else": {
    "title": "Offering a Second Purchase Without Pushing: Anything Else?"
  },
  "et-avec-ceci": {
    "title": "Proposer un deuxième achat sans insister : Et avec ceci ?"
  },
  "small-useful-finished": {
    "title": "Making Your First Digital Product: Small, Useful, Finished"
  },
  "petit-utile-fini": {
    "title": "Créer son premier produit numérique : Petit, utile, fini"
  },
  "worth-recommending": {
    "title": "Honest Affiliate Marketing: Worth Recommending"
  },
  "ce-qui-merite-detre-recommande": {
    "title": "Débuter dans l'affiliation honnêtement : Ce qui mérite d'être recommandé"
  },
  "write-to-the-people-who-said-yes": {
    "title": "Starting Your First Newsletter: Write to the People Who Said Yes"
  },
  "ecrire-a-ceux-qui-ont-dit-oui": {
    "title": "Créer sa première newsletter : Écrire à ceux qui ont dit oui"
  },
  "before-you-put-your-name-on-it": {
    "title": "Buying and Reworking PLR Content: Before You Put Your Name on It"
  },
  "avant-dy-mettre-votre-nom": {
    "title": "Acheter et retravailler un contenu PLR : Avant d’y mettre votre nom"
  },
  "the-shop-in-their-pocket": {
    "title": "Building an Online Store for Phones: The Shop in Their Pocket"
  },
  "la-boutique-dans-leur-poche": {
    "title": "Créer une boutique en ligne pour téléphone : La boutique dans leur poche"
  },
  "apple-books-6843301285": {
    "title": "Follow Through"
  },
  "faceless-marketing-faceless-instagram-ebook-template": {
    "title": "Faceless Marketing"
  },
  "marketing-sans-visage-faceless-instagram-ebook-template-fr": {
    "title": "Marketing sans visage"
  },
  "the-ai-marketing-edge": {
    "title": "The AI Marketing Edge"
  },
  "the-ai-marketing-edge-bundle": {
    "title": "The AI Marketing Edge Bundle"
  },
  "cdl-master-library-400000-digital-products": {
    "title": "CDL Master Library"
  },
  "etsy-4556776979": {
    "title": "AI Marketing Tracker Workbook"
  },
  "etsy-4556772568": {
    "title": "EDGEWORK Marketing Planner Toolkit"
  },
  "etsy-4556212319": {
    "title": "Faith Entrepreneur Ideas"
  },
  "etsy-4556210697": {
    "title": "Bible Study Toolkit"
  },
  "etsy-4556217542": {
    "title": "Bible Companion Guide"
  },
  "etsy-4556209108": {
    "title": "Pastoral Competency Assessment"
  },
  "etsy-4556205590": {
    "title": "Strategic Transformation Roadmap"
  },
  "etsy-4556013869": {
    "title": "Bible Overview Study Deck"
  },
  "etsy-4555999487": {
    "title": "The Sacred Prompt Library"
  },
  "etsy-4555903023": {
    "title": "Bible Study SOP System"
  },
  "etsy-4555877747": {
    "title": "The Bible, The Method, The Skill"
  },
  "etsy-4555870638": {
    "title": "Bible Study Operating System"
  },
  "etsy-4555858270": {
    "title": "Bible Reading Tracker Journal"
  },
  "etsy-4575801449": {
    "title": "Bible Study Q&A Companion"
  },
  "etsy-4568038770": {
    "title": "Bible Study Guide Manual"
  },
  "etsy-4567219720": {
    "title": "Bible Study Guide Bundle"
  },
  "etsy-4561127334": {
    "title": "AI Marketing Quick Start Guide"
  },
  "etsy-4561057643": {
    "title": "AI Marketing Executive Action Plan"
  },
  "etsy-4561074930": {
    "title": "AI Marketing Toolkit 260 Cards"
  },
  "etsy-4479121975": {
    "title": "AI Marketing & SEO Mastery Bundle"
  },
  "etsy-4569411589": {
    "title": "Content Marketing Guide"
  },
  "etsy-4517829497": {
    "title": "The Travel Companion"
  },
  "etsy-4569454342": {
    "title": "Online Business Startup Guide"
  },
  "etsy-4561114970": {
    "title": "AI Marketing Complete Library Guidebook Edition"
  },
  "etsy-4561108822": {
    "title": "AI Marketing Complete Library 343 Pages"
  },
  "etsy-4561070649": {
    "title": "AI Marketing Complete Library 147 Pages"
  },
  "etsy-4561064631": {
    "title": "AI Marketing Strategy Framework ROI Calculator"
  },
  "etsy-4556203420": {
    "title": "The Alabaster Year Planner"
  },
  "etsy-4556004965": {
    "title": "Rituals: The Ritual Architecture"
  },
  "etsy-4617045137": {
    "title": "AI Marketing Desk Guide 2026"
  },
  "etsy-4573812695": {
    "title": "Speaking French Without Freezing"
  },
  "etsy-4573859880": {
    "title": "Speaking Yoruba"
  },
  "etsy-4512199632": {
    "title": "Funeral & Memorial Planning Guide"
  },
  "etsy-4554772054": {
    "title": "La boussole biblique / The Scripture Compass"
  },
  "etsy-4555850648": {
    "title": "The Sacred Canon Workbook"
  },
  "etsy-4555854693": {
    "title": "The Bible Compendium Cheat Sheet"
  },
  "etsy-4623098079": {
    "title": "Beauty Price List Template Bundle"
  },
  "etsy-4623813287": {
    "title": "Kit Identité Visuelle Beauté"
  },
  "etsy-4649449763": {
    "title": "Cartes éducatives et tableaux de routine / Kids Flash Cards & Routine Charts"
  },
  "etsy-4649437358": {
    "title": "Bons cadeaux et cartes de fidélité / Gift Certificates & Loyalty Cards"
  },
  "etsy-4649403230": {
    "title": "Six affiches à imprimer / Six Printable Wall Art Posters"
  },
  "etsy-4623375699": {
    "title": "Cartes Après-Soin Institut de Beauté"
  },
  "etsy-4624733718": {
    "title": "Beauty Consultation Forms"
  },
  "etsy-4623387359": {
    "title": "Beauty Studio Welcome Guide"
  },
  "etsy-4556937409": {
    "title": "Maîtriser le kituba"
  },
  "etsy-4535762176": {
    "title": "The AI Marketing Edge Playbook"
  },
  "etsy-4556199127": {
    "title": "Cartes d’étude de l’Ancien Testament / Old Testament Study Cards"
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

// The sending subdomain has no mailbox: customer replies must go to the real one.
const REPLY_TO = 'contact@cdbprojects.com';

// Text version of the email: mail filters distrust messages sent as HTML only.
export function plainText(html) {
  return html.replace(/<!--[\s\S]*?-->|<head>[\s\S]*?<\/head>/gi, '')
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, url, label) => {
      const name = label.replace(/<[^>]*>/g, '').trim();
      return !name ? '' : /^https:\/\/[^/]+\/?$|^tel:/.test(url) ? name : `${name} : ${url}`;
    })
    .replace(/<br\s*\/?>|<\/(?:p|h1|li|tr|div)>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (_, code) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[code])
    .split('\n').map((line) => line.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function deliveryFirstName(session) {
  const firstName = session.custom_fields?.find((field) => field.key === 'first_name' && field.type === 'text')?.text?.value;
  return firstName?.trim() || session.customer_details?.individual_name?.trim().split(/\s+/)[0];
}

function emailMarkup(product, links, locale, hasConfirmationPage, session) {
  const firstName = deliveryFirstName(session);
  const greeting = firstName
    ? `<p>${locale === 'fr' ? 'Bonjour' : 'Hello'} ${escapeHtml(firstName)},</p>`
    : '';
  const title = escapeHtml(product.translations?.[locale]?.title || product.title);
  const downloads = links.map((link) => `<li><a href="${escapeHtml(link.url)}">${escapeHtml(link.name)}</a></li>`).join('');
  const renewalFr = hasConfirmationPage ? ' Vous pouvez revenir à la page de confirmation pour en générer de nouveaux si nécessaire.' : '';
  const renewalEn = hasConfirmationPage ? ' You can return to the confirmation page to generate new links if needed.' : '';
  if (locale === 'fr') {
    return { subject: `Votre téléchargement : ${title}`, html: `${greeting}<p>Merci pour votre achat !</p><h1>${title}</h1><p>Vos liens de téléchargement privés expirent dans 24 heures.${renewalFr}</p><ul>${downloads}</ul><p>CDB Projects</p>` };
  }
  return { subject: `Your download: ${title}`, html: `${greeting}<p>Thank you for your purchase!</p><h1>${title}</h1><p>Your private download links expire in 24 hours.${renewalEn}</p><ul>${downloads}</ul><p>CDB Projects</p>` };
}

// The language chosen at checkout wins, then the billing country. French is the default.
const FRENCH_COUNTRIES = new Set(['FR', 'BE', 'LU', 'MC', 'CH', 'GP', 'MQ', 'GF', 'RE', 'YT', 'PF', 'NC', 'PM', 'WF', 'BL', 'MF',
  'CI', 'SN', 'CM', 'BJ', 'TG', 'ML', 'BF', 'NE', 'GA', 'CG', 'CD', 'MG', 'GN', 'TD', 'CF', 'KM', 'DJ', 'HT', 'TN', 'DZ', 'MA']);
export function deliveryLocale(session) {
  const chosen = String(session.metadata?.locale || session.metadata?.language || session.locale || '').slice(0, 2).toLowerCase();
  if (chosen === 'fr' || chosen === 'en') return chosen;
  const country = session.customer_details?.address?.country;
  return country && !FRENCH_COUNTRIES.has(country) ? 'en' : 'fr';
}

const EMAIL_COPY = {
  fr: {
    subject: 'Votre téléchargement', hello: 'Bonjour', ready: 'Votre produit est prêt',
    intro: (title) => `Merci pour votre achat chez <strong>CDB Projects</strong> ! Votre produit numérique <strong>${title}</strong> est prêt. Cliquez sur le bouton ci-dessous pour accéder à vos fichiers.`,
    download: 'Télécharger', single: 'Télécharger mon produit',
    expiry: (many) => many ? 'Les liens de téléchargement expirent dans 24 heures.' : 'Le lien de téléchargement expire dans 24 heures.',
    save: 'Nous vous conseillons d’enregistrer vos fichiers sur votre appareil pour les retrouver facilement.',
    renew: 'Lien expiré ? Obtenez-en un nouveau',
    help: (order) => `Vous avez une question ou un souci avec le téléchargement ? Répondez à cet e-mail en indiquant votre numéro de commande ${order}. Nous vous aiderons à accéder à vos fichiers.`,
    regards: 'Cordialement'
  },
  en: {
    subject: 'Your download', hello: 'Hello', ready: 'Your product is ready',
    intro: (title) => `Thank you for your purchase from <strong>CDB Projects</strong>! Your digital product <strong>${title}</strong> is ready. Use the button below to access your files.`,
    download: 'Download', single: 'Download my product',
    expiry: (many) => many ? 'The download links expire in 24 hours.' : 'The download link expires in 24 hours.',
    save: 'We recommend saving your files to your device so you can find them easily.',
    renew: 'Link expired? Get a new one',
    help: (order) => `Do you have a question or a problem with your download? Reply to this email and include your order number ${order}. We will help you access your files.`,
    regards: 'Kind regards'
  }
};

function brandedDeliveryEmail(product, links, session, locale) {
  const copy = EMAIL_COPY[locale];
  const plainTitle = product.translations?.[locale]?.title || product.title;
  const title = escapeHtml(plainTitle);
  // The order reference stays in the fragment: it is never sent to a server log or to analytics.
  const renewal = `https://cdbprojects.com/order-confirmation.html?lang=${locale}#session_id=${encodeURIComponent(session.id)}`;
  const multipleFiles = links.length > 1;
  const firstName = deliveryFirstName(session);
  const greeting = `${copy.hello}${firstName ? ` ${escapeHtml(firstName)}` : ''},`;
  const orderReference = escapeHtml(session.id);
  const downloads = links.map((link) => `
    <tr><td style="padding:0 0 12px;">
      <a href="${escapeHtml(link.url)}" style="display:inline-block;background:#080808;border:1px solid #080808;padding:12px 18px;color:#ffffff;font-weight:700;text-decoration:none;">${multipleFiles ? `${copy.download} ${escapeHtml(link.name)}` : copy.single}</a>
    </td></tr>`).join('');
  return {
    subject: `${copy.subject}${locale === 'fr' ? ' ' : ''}: ${plainTitle}`,
    html: `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CDB Projects</title></head>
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
            <h1 style="margin:0;font-size:30px;line-height:36px;">${copy.ready}</h1>
          </td></tr>
          <tr><td style="padding:28px 24px 16px;color:#171816;font-size:16px;line-height:25px;">
            <p style="margin:0 0 12px;">${greeting}</p>
            <p style="margin:0 0 18px;">${copy.intro(title)}</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${downloads}</table>
            <p style="margin:0;">${copy.expiry(multipleFiles)} ${copy.save}</p>
            <p style="margin:12px 0 0;"><a href="${escapeHtml(renewal)}" style="color:#171816;">${copy.renew}</a></p>
          </td></tr>
          <tr><td style="padding:8px 24px 28px;color:#171816;font-size:14px;line-height:22px;">
            <p style="margin:0 0 12px;">${copy.help(`<strong style="overflow-wrap:anywhere;word-break:break-all;">${orderReference}</strong>`)}</p>
            <p style="margin:0 0 8px;">${copy.regards},<br><strong>CDB Projects</strong><br><a href="https://cdbprojects.com/" style="color:#171816;">cdbprojects.com</a><br><a href="tel:+33767468194" style="color:#171816;">+33 7 67 46 81 94</a></p>
            <p style="margin:0 0 12px;font-size:11px;font-weight:700;">CRÉER. CONSTRUIRE. GRANDIR. │ <span lang="en">CREATE. BUILD. GROW.</span></p>
            <a href="https://cdbprojects.com/"><img src="https://cdbprojects.com/assets/images/logo.png" alt="CDB Projects" width="64" height="64" style="display:block;border:0;border-radius:50%;"></a>
          </td></tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td></tr></table>
    </body></html>`
  };
}

// A paid order that cannot be delivered must never stay silent. One message per order and problem.
async function alertOwner(session, productId, reason) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'idempotency-key': `cdb-alert-${reason}-${session.id}` },
      body: JSON.stringify({
        from: 'CDB Projects <downloads@transactional.cdbprojects.com>', to: [REPLY_TO],
        subject: 'Commande payée à livrer manuellement',
        text: `Une commande payée n’a pas été livrée automatiquement.\n\nCommande : ${session.id}\nProduit : ${productId || 'inconnu'}\nMotif : ${reason}\n\nOuvrez la commande dans Stripe pour retrouver le client.`
      }),
      signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) console.error('Owner alert was refused:', response.status);
  } catch (error) {
    console.error('Owner alert failed:', error.name);
  }
}

export default async function stripeWebhook(request) {
  if (isNonProduction(request)) return jsonResponse({ error: 'Preview fulfillment is disabled.' }, 503);
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);
  const hostname = new URL(request.url).hostname;
  const preview = process.env.CONTEXT === 'deploy-preview' || /^[a-z0-9-]+--cdbprojects\.netlify\.app$/i.test(hostname);
  const secret = preview ? process.env.STRIPE_WEBHOOK_SECRET_PREVIEW : process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return jsonResponse({ error: 'Webhook is not configured.' }, 503);
  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature') || '';
  if (!isValidSignature(rawBody, signature, secret)) return jsonResponse({ error: 'Invalid Stripe signature.' }, 400);

  let paid;
  try {
    const event = JSON.parse(rawBody);
    if (preview && event.livemode !== false) return jsonResponse({ received: true });
    if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
      return jsonResponse({ received: true });
    }
    const session = event.data?.object;
    if (!isSettled(session)) return jsonResponse({ received: true });
    const soldId = paymentLinkCatalogId(session);
    const classicLink = Boolean(session.payment_link && soldId);
    // Older payment links carry the ID of a retired listing: deliver the product that replaced it.
    const catalogId = classicLink && !Object.hasOwn(stripeDeliveryProducts, soldId)
      ? resolveCatalogId(soldId, await getProducts()) : soldId;
    if (!preview && classicLink && event.livemode !== true) return jsonResponse({ received: true });
    if (preview && !classicLink) return jsonResponse({ received: true });
    if (classicLink) await measurePurchase(session);
    const stripeDeliveryProduct = classicLink && Object.hasOwn(stripeDeliveryProducts, catalogId)
      ? stripeDeliveryProducts[catalogId]
      : null;
    const isJuniorExplorer = classicLink && catalogId === 'the-ultimate-junior-explorer-collection';
    if (classicLink && !stripeDeliveryProduct && !isJuniorExplorer && catalogId !== 'the-bible-explained-a-complete-guide-to-the-66-books') {
      // Retrying cannot help here: no file is linked to this product.
      console.error('Paid order without a delivery file:', soldId);
      await alertOwner(session, soldId, 'no-delivery-file');
      return jsonResponse({ received: true, delivered: false });
    }
    const productId = classicLink ? catalogId : session.metadata?.product_id;
    const email = session.customer_details?.email;
    paid = { session, productId };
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
    const product = products.find((item) => item.id === productId) || stripeDeliveryProduct;
    if (!product) throw new Error(`Product ${productId} was not found.`);
    const message = classicLink
      ? brandedDeliveryEmail(product, links.map((link, index) => ({ ...link, url: ownDownloadUrl(productId, index, { secret }) })), session, deliveryLocale(session))
      : emailMarkup(product, links, deliveryLocale(session), !classicLink, session);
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
        to: [email], reply_to: REPLY_TO, subject: message.subject, html: message.html, text: plainText(message.html)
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
    if (paid) await alertOwner(paid.session, paid.productId || paid.session.metadata?.catalog_id, 'delivery-error');
    return jsonResponse({ error: 'Order fulfillment will be retried.' }, 500);
  }
}

export const config = { path: '/api/stripe-webhook', method: 'POST' };

