(() => {
  const stripe = {
    "etsy-4633981573": "https://buy.stripe.com/eVqcN55vC3HE37afrR4Vy0m",
    "etsy-4633927809": "https://buy.stripe.com/8x228r2jqemibDGfrR4Vy0l",
    "etsy-4633863816": "https://buy.stripe.com/28E4gz5vCemiazC3J94Vy0n",
    "etsy-4626092201": "https://buy.stripe.com/5kQ8wPcY45PM4beenN4Vy0q",
    "etsy-4624836019": "https://buy.stripe.com/dRmeVd6zGemibDGa7x4Vy0r",
    "beauty-business-templates-bundle-150": "https://buy.stripe.com/dRmbJ13nua626jm3J94Vy0k",
    "beauty-business-studio-complete-template-collection": "https://buy.stripe.com/28E9ATcY4guq5fi93t4Vy0h",
    "beauty-academy-workbook-template-bundle": "https://buy.stripe.com/28EdR95vC1zw6jmgvV4Vy0i",
    "beauty-instagram-kit-160-templates-fr-en": "https://buy.stripe.com/7sY00je281zwfTWgvV4Vy0j",
    "vacation-planner-pro-digital-excel": "https://buy.stripe.com/8x214n1fmemibDGgvV4Vy0g",
    "the-thanksgiving-method": "https://buy.stripe.com/4gMfZh2jqa62dLO6Vl4Vy0f",
    "the-chefs-method": "https://buy.stripe.com/8x214n8HO2DAcHK1B14Vy0e",
    "michael-jackson-songs-context-truth": "https://buy.stripe.com/aFa3cv5vCba6azCbbB4Vy0b",
    "the-power-of-affirmative-prayer-complete-guide-co-creating-reality": "https://buy.stripe.com/fZu28r7DKba6ePSgvV4Vy0a",
    "the-resonance-blueprint": "https://buy.stripe.com/00w7sL1fmdieazCbbB4Vy07",
    "the-art-of-the-first-date-masterclass-guide": "https://buy.stripe.com/8x228r3nu5PMbDGbbB4Vy04",
    "digitals-planners-journals-canva-templates": "https://buy.stripe.com/dRm6oHcY4fqm4be6Vl4Vy05",
    "walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday": "https://buy.stripe.com/cNi4gz5vC2DAbDG1B14Vy06",
    "etsy-4542956167": "https://buy.stripe.com/00waEX4ry1zwbDGgvV4Vy0s",
    "etsy-4479266755": "https://buy.stripe.com/28E4gz3nu1zwazC0wX4Vy0p"
  };

  // Christmas sale: the discount is a Stripe promotion code, so the checkout link
  // must carry it for the amount charged to match the price displayed.
  // Amounts are the regular prices, used for carts saved before the price was stored.
  const christmas = {
    endsAt: Date.parse('2026-12-27T00:00:00+01:00'),
    codes: {fr:'NOEL',en:'CHRISTMAS'},
    products: {
      'etsy-4633981573': 9.60,
      'etsy-4633927809': 10.79,
      'etsy-4633863816': 5.88,
      'ultimate-guide-stress-free-christmas': 6.99
    }
  };
  const isChristmasSale = (id, now = Date.now()) => now < christmas.endsAt && Object.hasOwn(christmas.products, id);
  // Stripe rounds the discount itself up to the cent: 10.79 becomes 5.39, not 5.40.
  const halfPrice = amount => {
    const cents = Math.round(Number(amount) * 100);
    return Number.isFinite(cents) && cents > 0 ? (cents - Math.round(cents / 2)) / 100 : amount;
  };
  const stripeLink = (id, locale) => {
    const url = new URL(stripe[id]);
    if (isChristmasSale(id)) url.searchParams.set('prefilled_promo_code', christmas.codes[locale] || christmas.codes.en);
    return {type:'link',url:url.href};
  };
  // Saved carts keep a copy of the price and link: bring both up to date.
  const refreshItem = item => {
    const updated = {...item};
    if (Object.hasOwn(stripe, item.id)) {
      updated.checkouts = {fr:stripeLink(item.id,'fr'),en:stripeLink(item.id,'en')};
      updated.checkout = updated.checkouts.en;
    }
    if (Object.hasOwn(christmas.products, item.id)) {
      updated.regularPrice = item.regularPrice || christmas.products[item.id];
      updated.price = isChristmasSale(item.id) ? halfPrice(updated.regularPrice) : updated.regularPrice;
    }
    return updated;
  };

  const resolve = (product, locale) => {
    if (Object.hasOwn(stripe, product.id)) return stripeLink(product.id, locale);
    if (product.checkoutProvider === 'stripe') return {type:'stripe'};
    const source = typeof product.purchaseUrl === 'string' ? product.purchaseUrl : product.purchaseUrl?.[locale] || product.purchaseUrl?.en || product.purchaseUrl?.fr;
    try {
      const url = new URL(source);
      if (url.protocol !== 'https:' || !['payhip.com','www.payhip.com','etsy.com','www.etsy.com','cdbproject.etsy.com','books.apple.com','itunes.apple.com','buy.stripe.com'].includes(url.hostname)) return null;
      const code = ['payhip.com','www.payhip.com'].includes(url.hostname) && url.pathname.match(/^\/b\/([A-Za-z0-9]+)\/?$/)?.[1];
      return {type:'link',url:code ? url.origin+'/buy?link='+encodeURIComponent(code) : url.href};
    } catch { return null; }
  };
  window.CDB_STORE_LINKS = {stripe,resolve,isChristmasSale,halfPrice,refreshItem};
})();
