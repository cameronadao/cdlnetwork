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
    "the-resonance-blueprint": "https://buy.stripe.com/7sY6oHf6cdiecHK1B14Vy0v",
    "the-art-of-the-first-date-masterclass-guide": "https://buy.stripe.com/dRm28rcY43HEbDG1B14Vy0u",
    "digitals-planners-journals-canva-templates": "https://buy.stripe.com/dRm6oHcY4fqm4be6Vl4Vy05",
    "walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday": "https://buy.stripe.com/cNi4gz5vC2DAbDG1B14Vy06",
    "etsy-4542956167": "https://buy.stripe.com/00waEX4ry1zwbDGgvV4Vy0s",
    "etsy-4479266755": "https://buy.stripe.com/28E4gz3nu1zwazC0wX4Vy0p"
  };

  const resolve = (product, locale) => {
    if (stripe[product.id]) return {type:'link',url:stripe[product.id]};
    if (product.checkoutProvider === 'stripe') return {type:'stripe'};
    const source = typeof product.purchaseUrl === 'string' ? product.purchaseUrl : product.purchaseUrl?.[locale] || product.purchaseUrl?.en || product.purchaseUrl?.fr;
    try {
      const url = new URL(source);
      if (url.protocol !== 'https:' || !['payhip.com','www.payhip.com','etsy.com','www.etsy.com','cdbproject.etsy.com','books.apple.com','itunes.apple.com','buy.stripe.com'].includes(url.hostname)) return null;
      const code = ['payhip.com','www.payhip.com'].includes(url.hostname) && url.pathname.match(/^\/b\/([A-Za-z0-9]+)\/?$/)?.[1];
      return {type:'link',url:code ? url.origin+'/buy?link='+encodeURIComponent(code) : url.href};
    } catch { return null; }
  };
  window.CDB_STORE_LINKS = {stripe,resolve};
})();
