const ETSY_API_BASE = 'https://openapi.etsy.com/v3/application';
const BATCH_SIZE = 100;
const CONCURRENCY = 3;
const ATTEMPTS = 3;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function readEtsyApiKey() {
  try {
    return Netlify.env.get('ETSY_API_KEY') || process.env.ETSY_API_KEY || '';
  } catch {
    return process.env.ETSY_API_KEY || '';
  }
}

// One client per request. The deadline keeps retries inside the function's time limit.
export function etsyClient(apiKey, { budget = 8000, backoff = 400 } = {}) {
  const deadline = Date.now() + budget;

  async function get(path) {
    for (let attempt = 1; ; attempt += 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error('Etsy time budget exceeded.');
      let response, failure;
      try {
        response = await fetch(`${ETSY_API_BASE}${path}`, {
          headers: { 'x-api-key': apiKey, accept: 'application/json' },
          signal: AbortSignal.timeout(Math.min(remaining, 5000))
        });
        if (response.ok) return await response.json();
        failure = Object.assign(new Error(`Etsy request failed (${response.status}).`), { status: response.status });
      } catch (error) {
        failure = error;
      }
      const retryable = !failure.status || failure.status === 429 || failure.status >= 500;
      const retryAfter = Number(response?.headers.get('retry-after')) * 1000 || 0;
      const delay = Math.max(retryAfter, backoff * 2 ** (attempt - 1));
      if (!retryable || attempt >= ATTEMPTS || Date.now() + delay >= deadline) throw failure;
      await wait(delay);
    }
  }

  // Reads listings in groups, then asks one by one only for those the group call missed.
  // Returns the listings found; `gone` holds the ids Etsy reports as not found.
  async function listings(ids, accept = () => true) {
    const found = new Map(), gone = new Set();
    for (let index = 0; index < ids.length; index += BATCH_SIZE) {
      const group = ids.slice(index, index + BATCH_SIZE);
      try {
        const page = await get(`/listings/batch?listing_ids=${group.join(',')}&includes=Images`);
        for (const listing of Array.isArray(page.results) ? page.results : [])
          if (accept(listing)) found.set(String(listing.listing_id), listing);
      } catch (error) {
        console.warn('Etsy group request failed:', error.message);
      }
    }
    const missing = ids.filter(id => !found.has(id));
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
      while (missing.length) {
        const id = missing.shift();
        try {
          const listing = await get(`/listings/${id}?includes=Images`);
          if (accept(listing)) found.set(id, listing);
        } catch (error) {
          if (error.status === 404) gone.add(id);
        }
      }
    }));
    return { found, gone };
  }

  return { get, listings };
}
