const AUTHOR_ID = 6838908785;
const LOOKUP_URL = `https://itunes.apple.com/lookup?id=${AUTHOR_ID}&country=fr&entity=ebook&limit=200`;
const REQUESTED_BOOK_IDS = ['6843301285', '6843052713', '6843050582'];
const REQUESTED_BOOKS_URL = `https://itunes.apple.com/lookup?id=${REQUESTED_BOOK_IDS.join(',')}&country=fr&entity=ebook`;
const REQUESTED_BOOK_TITLES = {
  '6843301285': { en: 'Follow Through', fr: 'Follow Through' },
  '6843052713': { en: 'From Library to Catalog', fr: 'De la bibliothèque au catalogue' },
  '6843050582': { en: 'From Library to Catalog', fr: 'De la bibliothèque au catalogue' }
};
const REQUESTED_BOOK_LANGUAGES = {
  '6843301285': 'en',
  '6843052713': 'en',
  '6843050582': 'fr'
};
// Sold through Stripe: show the amount Stripe charges, even if Apple's price changes.
const STRIPE_PRICES = {
  '6843301285': 7.99,
  '6843052713': 9.99,
  '6843050582': 9.99
};
const EXCLUDED_BOOK_IDS = new Set(['6843734154']);
// Add each future translated Apple Books pair here; the product page selects
// its copy and purchase link from the visitor's active language.
const BILINGUAL_WORKS = [
  { english: '6843052713', french: '6843050582' },
  { english: '6838911853', french: '6838908579' }
];

function localizedStorefrontUrl(url, language) {
  const storefront = language === 'en' ? 'us' : language === 'fr' ? 'fr' : '';
  return storefront ? String(url || '').replace(/^(https:\/\/books\.apple\.com\/)\w+(?=\/)/i, `$1${storefront}`) : url;
}

const DESCRIPTION_OVERRIDES = {
  '6838908579': 'Un plan de 30 jours pour organiser Noël à votre rythme. En 14 chapitres courts, prenez des décisions sur le budget, les cadeaux, les repas et les traditions, avec des points d’étape de 10 minutes.',
  '6838911853': 'A 30-day plan for organising Christmas at your own pace. Make decisions about spending, gifts, meals and traditions in 14 short chapters, with 10-minute checkpoints along the way.'
};

const SHOP_SUMMARIES = {
  '6838908579': 'Un guide de 30 jours pour gérer le budget, les repas et les traditions de Noël.',
  '6838911853': 'A 30-day guide to Christmas spending, hosting and traditions.'
};

function toProduct(book) {
  const appleBooksId = String(book.trackId);
  const title = book.trackName?.trim();
  const link = /^https:\/\/books\.apple\.com\/fr\/book\/(?:[^/?#]+\/)?id(\d+)(?:[/?#]|$)/i
    .exec(book.trackViewUrl || '');
  const releaseTime = Date.parse(book.releaseDate);
  if (!title || link?.[1] !== appleBooksId || !Number.isFinite(releaseTime) || releaseTime > Date.now()) return null;

  const cover = /^https:\/\/[^/]+\.mzstatic\.com\//i.test(book.artworkUrl100 || '')
    ? book.artworkUrl100.replace(/\/100x100bb\./, '/600x600bb.')
    : undefined;
  const stripePrice = STRIPE_PRICES[appleBooksId];
  const price = stripePrice ?? (typeof book.price === 'number' && book.price >= 0 ? book.price : undefined);

  return {
    id: `apple-books-${appleBooksId}`,
    appleBooksId,
    title,
    language: REQUESTED_BOOK_LANGUAGES[appleBooksId],
    translations: REQUESTED_BOOK_TITLES[appleBooksId]
      ? Object.fromEntries(Object.entries(REQUESTED_BOOK_TITLES[appleBooksId]).map(([language, localizedTitle]) => [language, { title: localizedTitle }]))
      : undefined,
    cover,
    purchaseUrl: localizedStorefrontUrl(book.trackViewUrl, REQUESTED_BOOK_LANGUAGES[appleBooksId]),
    publishedAt: book.releaseDate,
    status: 'published',
    description: DESCRIPTION_OVERRIDES[appleBooksId] || book.description,
    shortDescription: SHOP_SUMMARIES[appleBooksId],
    author: book.artistName,
    ...(/\b(?:christmas|noël)\b/i.test(title) ? {
      audience: 'Family & Niches Market',
      subcategory: 'HOLIDAYS',
      productType: 'guidebook'
    } : {}),
    price,
    currency: stripePrice ? 'EUR' : book.currency,
    isFree: price === 0
  };
}

export default async function handler() {
  try {
    const fetchBooks = async (url) => {
      const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) throw new Error(`Apple Books returned ${response.status}`);
      const { results } = await response.json();
      if (!Array.isArray(results)) throw new Error('Invalid Apple Books response');
      return results;
    };
    const [authorBooks, requestedBooks] = await Promise.all([
      fetchBooks(LOOKUP_URL),
      fetchBooks(REQUESTED_BOOKS_URL)
    ]);

    const products = new Map();
    for (const book of [...authorBooks, ...requestedBooks]) {
      const appleBooksId = String(book?.trackId || '');
      if (EXCLUDED_BOOK_IDS.has(appleBooksId)) continue;
      if (book?.kind !== 'ebook' || (!book.artistIds?.includes(AUTHOR_ID) && !REQUESTED_BOOK_IDS.includes(appleBooksId))) continue;
      const product = toProduct(book);
      if (product) products.set(product.appleBooksId, product);
    }

    for (const work of BILINGUAL_WORKS) {
      const englishEdition = products.get(work.english);
      const frenchEdition = products.get(work.french);
      if (!englishEdition || !frenchEdition) continue;
      products.set(work.english, {
        ...englishEdition,
        aliasIds: [`apple-books-${work.french}`],
        language: ['en', 'fr'],
        covers: { en: englishEdition.cover, fr: frenchEdition.cover },
        purchaseUrl: {
          en: localizedStorefrontUrl(englishEdition.purchaseUrl, 'en'),
          fr: localizedStorefrontUrl(frenchEdition.purchaseUrl, 'fr')
        },
        translations: {
          en: { title: englishEdition.title, description: englishEdition.description },
          fr: { title: frenchEdition.title, description: frenchEdition.description }
        }
      });
      products.delete(work.french);
    }

    return Response.json({ products: [...products.values()] }, {
      headers: {
        'cache-control': 'public, max-age=300',
        'netlify-cdn-cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400'
      }
    });
  } catch (error) {
    console.error('Unable to load Apple Books:', error);
    return Response.json({ error: 'Apple Books is temporarily unavailable.' }, {
      status: 502,
      headers: { 'cache-control': 'no-store' }
    });
  }
}

export const config = { path: '/api/apple-books', method: 'GET' };
