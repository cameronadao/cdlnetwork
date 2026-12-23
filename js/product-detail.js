(function () {
  const target = document.getElementById('product-detail-content');
  let measuredProduct = '';
  if (!target) return;
  // Title and description written at build time for localized routes (data/seo.json, data/articles.json).
  const builtSeo = document.documentElement.dataset.cdbSeo ? {
    title: document.title,
    description: document.head.querySelector('meta[name="description"]')?.content || ''
  } : null;

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const t = (value, replacements) => window.CDL_I18N ? window.CDL_I18N.t(value, replacements) : value;
  const asValues = (value) => Array.isArray(value) ? value : (value ? [value] : []);
  const renderDescription = (value) => {
    const blocks = [];
    let paragraph = [];
    let list = [];
    const inline = (text) => escapeHtml(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>');
    const flushParagraph = () => {
      if (!paragraph.length) return;
      const text = paragraph.join(' ').trim();
      const markdownHeading = text.match(/^#{1,6}\s+(.+)$/);
      const boldHeading = /^\*\*.+\*\*$/.test(text);
      const heading = Boolean(markdownHeading || boldHeading);
      const content = markdownHeading ? markdownHeading[1] : (boldHeading ? text.slice(2, -2) : text);
      blocks.push(heading ? `<h2>${inline(t(content))}</h2>` : `<p>${inline(t(text))}</p>`);
      paragraph = [];
    };
    const flushList = () => {
      if (!list.length) return;
      blocks.push(`<ul>${list.map((item) => `<li>${inline(t(item))}</li>`).join('')}</ul>`);
      list = [];
    };
    for (const line of String(value || '').split('\n')) {
      if (!line.trim()) { flushParagraph(); flushList(); }
      else if (line.startsWith('- ')) { flushParagraph(); list.push(line.slice(2)); }
      else { flushList(); paragraph.push(line.trim()); }
    }
    flushParagraph();
    flushList();
    return blocks.join('');
  };
  const discountedPrice = window.CDB_STORE_LINKS.halfPrice;

  const formatPrice = (amount, currency) => {
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || !currency) return escapeHtml(amount);
    try {
      const locale = window.CDL_I18N?.language === 'fr' ? 'fr-FR' : 'en-US';
      return escapeHtml(new Intl.NumberFormat(locale, { style: 'currency', currency }).format(numericAmount));
    } catch {
      return escapeHtml(amount);
    }
  };

  async function syncEtsyPrice(product) {
    if (!product?.etsyListingId) return product;
    try {
      const response = await fetch(`/api/etsy-prices?id=${encodeURIComponent(product.etsyListingId)}`, {
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) return product;
      const { prices = {} } = await response.json();
      const latest = prices[String(product.etsyListingId)];
      return latest && Number.isFinite(Number(latest.amount)) && latest.currency
        ? { ...product, price: Number(latest.amount), currency: latest.currency }
        : product;
    } catch {
      return product;
    }
  }

  function setMeta(selector, attribute, key, value) {
    let element = document.head.querySelector(`${selector}[${attribute}="${key}"]`);
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute(attribute, key);
      document.head.append(element);
    }
    element.content = value;
  }

  function updateProductMetadata(product, title, description, coverPath, price) {
    const serverProduct = document.documentElement.dataset.cdbProductSeoId === product.id;
    const canonicalPage = new URL('/product.html', window.location.origin);
    canonicalPage.searchParams.set('id', product.id);
    const supportedLanguages = [...new Set([
      ...(Array.isArray(product.language) ? product.language : [product.language]),
      ...Object.entries(product.translations || {})
        .filter(([, text]) => text?.title || text?.description || text?.shortDescription)
        .map(([lang]) => lang)
    ].filter((value) => value === 'en' || value === 'fr'))];
    window.CDL_I18N?.setSeoLanguages(serverProduct ? supportedLanguages : supportedLanguages.length ? supportedLanguages : ['en']);
    const lang = window.CDL_I18N?.language || 'en';
    canonicalPage.searchParams.set('lang', lang);
    const canonicalUrl = serverProduct && window.CDL_I18N?.seoUrl ? window.CDL_I18N.seoUrl() : canonicalPage.href;
    const imageOrigin = serverProduct ? 'https://cdbprojects.com' : window.location.origin;
    const image = coverPath ? new URL(coverPath, imageOrigin).href : new URL('/assets/images/logo-black.png', imageOrigin).href;
    const localized = product.translations?.[lang];
    const seoTitle = builtSeo?.title || `${title} | CDB Projects`;
    const summary = String(localized?.shortDescription || localized?.description || product.shortDescription || description || '')
      .replace(/<[^>]*>/g, ' ').replace(/[#*_`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const canonical = document.head.querySelector('link[rel="canonical"]') || document.head.appendChild(document.createElement('link'));
    canonical.rel = 'canonical';
    canonical.href = canonicalUrl;
    setMeta('meta', 'name', 'description', builtSeo?.description || summary || `${title} — a digital product from CDB Projects.`);
    setMeta('meta', 'property', 'og:title', seoTitle);
    setMeta('meta', 'property', 'og:description', builtSeo?.description || summary);
    setMeta('meta', 'property', 'og:url', canonicalUrl);
    setMeta('meta', 'property', 'og:image', image);
    setMeta('meta', 'name', 'twitter:title', seoTitle);
    setMeta('meta', 'name', 'twitter:description', builtSeo?.description || summary);
    setMeta('meta', 'name', 'twitter:image', image);
    let structuredData = document.getElementById('product-structured-data');
    if (!structuredData) {
      structuredData = document.createElement('script');
      structuredData.id = 'product-structured-data';
      structuredData.type = 'application/ld+json';
      document.head.append(structuredData);
    }
    const schema = { '@context': 'https://schema.org', '@type': 'Product', name: title, description: summary, image: [image], sku: product.id, brand: { '@type': 'Brand', name: 'CDB Projects' }, url: canonicalUrl };
    if (product.price !== undefined && product.currency) {
      schema.offers = { '@type': 'Offer', priceCurrency: product.currency, price: Number(price ?? product.price), availability: product.availability === 'out_of_stock' ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', url: canonicalUrl };
    }
    structuredData.textContent = JSON.stringify(schema);
    const robots = document.head.querySelector('meta[name="robots"]');
    if (robots?.content.toLowerCase().includes('noindex')) robots.remove();
  }

  const showState = (title, message) => {
    target.innerHTML = `<div class="product-detail-state" role="status"><p class="eyebrow">${escapeHtml(t('CDB Projects · Digital store'))}</p><h1>${escapeHtml(t(title))}</h1><p>${escapeHtml(t(message))}</p></div>`;
    document.title = `${t(title)} | CDB Projects`;
    const robots = document.head.querySelector('meta[name="robots"]') || document.head.appendChild(document.createElement('meta'));
    robots.name = 'robots';
    robots.content = 'noindex,follow';
    document.head.querySelector('link[rel="canonical"]')?.remove();
  };

  async function loadProduct() {
    const id = document.documentElement.dataset.cdbProductSeoId || new URLSearchParams(window.location.search).get('id');
    if (!id) {
      showState('Product not found', 'This product link is missing an identifier. Return to the digital products collection and choose a product.');
      return;
    }

    let products;
    try {
      const response = await fetch('/data/products.json', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`Product data returned ${response.status}`);
      products = await response.json();
      if (!Array.isArray(products)) throw new Error('Product data must be a JSON array');
    } catch (error) {
      console.error('Unable to load product data:', error);
      showState('Product information unavailable', 'We could not load the product catalogue. Please try again later.');
      return;
    }

    let product = products.find((item) => item && (item.id === id || asValues(item.aliasIds).includes(id)));
    if (!product && /^etsy-\d+$/.test(id)) {
      try {
        const listingId = id.slice('etsy-'.length);
        const response = await fetch(`/api/etsy-products?listing_id=${encodeURIComponent(listingId)}&catalog_version=20261206`, {
          headers: { Accept: 'application/json' }
        });
        if (response.ok) {
          const payload = await response.json();
          product = Array.isArray(payload.products) ? payload.products.find((item) => item.id === id || asValues(item.aliasIds).includes(id)) : null;
        }
      } catch (error) {
        console.error('Unable to load the Etsy product:', error);
      }
    }
    if (!product && /^payhip-[a-z0-9]{4,32}$/i.test(id)) {
      try {
        const productKey = id.slice('payhip-'.length);
        const response = await fetch(`/api/payhip-products?product_key=${encodeURIComponent(productKey)}`, {
          headers: { Accept: 'application/json' }
        });
        if (response.ok) {
          const payload = await response.json();
          product = Array.isArray(payload.products) ? payload.products.find((item) => item.id === id) : null;
        }
      } catch (error) {
        console.error('Unable to load the Payhip product:', error);
      }
    }
    if (!product && /^apple-books-\d+$/.test(id)) {
      try {
        const response = await fetch('/api/apple-books?catalog_version=20261213', { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error(`Apple Books returned ${response.status}`);
        const payload = await response.json();
        product = Array.isArray(payload.products) ? payload.products.find((item) => item.id === id || asValues(item.aliasIds).includes(id)) : null;
      } catch (error) {
        console.error('Unable to load the Apple Books product:', error);
        showState('Product information unavailable', 'We could not load the product catalogue. Please try again later.');
        return;
      }
    }
    if (!product) {
      showState('Product not found', 'We could not find a product with this identifier.');
      return;
    }
    if (id !== product.id && asValues(product.aliasIds).includes(id)) {
      const canonicalUrl = new URL(window.location.href);
      canonicalUrl.searchParams.set('id', product.id);
      window.history.replaceState({}, '', `${canonicalUrl.pathname}${canonicalUrl.search}${canonicalUrl.hash}`);
    }
    if (product.status !== 'published') {
      showState('Product not published', 'This product is not currently available to the public.');
      return;
    }
    product = await syncEtsyPrice(product);
    const locale = window.CDL_I18N?.language || 'en';
    if (Object.hasOwn(window.CDB_STORE_LINKS.stripe, product.id)) {
      product = { ...product, purchaseUrl: window.CDB_STORE_LINKS.resolve(product, locale).url };
    }
    product = { ...product, price: product.prices?.[locale] ?? product.price };
    const translation = product.translations?.[locale] || {};
    const rawTitle = translation.title || product.title || 'Untitled product';
    const title = escapeHtml(t(rawTitle));
    const coverPath = product.covers?.[window.CDL_I18N?.language] || product.cover;
    const productDescription = translation.description || product.description;
    const description = productDescription
      ? `<div class="product-detail-description">${renderDescription(productDescription)}</div>`
      : `<p>${escapeHtml(t('Product information will be added soon.'))}</p>`;
    const plainDescription = productDescription ? String(productDescription).replace(/[#*_`]/g, '').replace(/\s+/g, ' ').trim() : '';
    const galleryImages = asValues(product.gallery?.[locale]);
    const cover = galleryImages.length
      ? `<section class="product-image-gallery" data-product-gallery aria-label="${escapeHtml(locale === 'fr' ? 'Galerie du produit' : 'Product image gallery')}">
          <div class="product-gallery-frame">
            <img class="product-detail-cover product-gallery-image" src="${escapeHtml(galleryImages[0])}" alt="${escapeHtml(t('Cover of {title}', { title: rawTitle }))}" data-gallery-image>
            <button class="product-gallery-arrow product-gallery-prev" type="button" aria-label="${escapeHtml(locale === 'fr' ? 'Image précédente' : 'Previous image')}" data-gallery-prev><span aria-hidden="true">‹</span></button>
            <button class="product-gallery-arrow product-gallery-next" type="button" aria-label="${escapeHtml(locale === 'fr' ? 'Image suivante' : 'Next image')}" data-gallery-next><span aria-hidden="true">›</span></button>
          </div>
          <div class="product-gallery-footer"><span data-gallery-counter>1 / ${galleryImages.length}</span><div class="product-gallery-dots" role="group" aria-label="${escapeHtml(locale === 'fr' ? 'Choisir une image' : 'Choose an image')}">${galleryImages.map((_, index) => `<button type="button" class="product-gallery-dot${index === 0 ? ' is-active' : ''}" aria-label="${escapeHtml(locale === 'fr' ? `Afficher l’image ${index + 1}` : `Show image ${index + 1}`)}" aria-pressed="${index === 0}" data-gallery-index="${index}"></button>`).join('')}</div></div>
        </section>`
      : (coverPath ? `<img class="product-detail-cover" src="${escapeHtml(coverPath)}" alt="${escapeHtml(t('Cover of {title}', { title: rawTitle }))}">` : '');
    const fields = [
      ['Category', product.category], ['Format', Array.isArray(product.formats) ? product.formats.join(', ') : product.format],
      ['Author', product.author], ['Language', product.language ? asValues(product.language).map((language) => t(({ en: 'English', fr: 'French' }[String(language).toLowerCase()] || language))).join(', ') : '']
    ].filter(([, value]) => value !== undefined && value !== null && value !== '');
    const purchaseUrls = typeof product.purchaseUrl === 'string'
      ? [product.purchaseUrl]
      : Object.values(product.purchaseUrl || {});
    const usesAppleBooks = purchaseUrls.some((url) => /^https:\/\/books\.apple\.com\//i.test(url));
    const usesStripePaymentLink = purchaseUrls.some((url) => /^https:\/\/buy\.stripe\.com\//i.test(url));
    const promoActive = (window.CDB_STORE_LINKS.isChristmasSale(product.id) || (window.CDB_SPIRITUALITY_SALE?.isActive() && window.CDB_SPIRITUALITY_SALE.appliesTo(product))) && product.isFree !== true && Number(product.price) > 0;
    const displayedPrice = promoActive
      ? `<span class="product-price-promo"><del class="price-original">${formatPrice(product.price, product.currency)}</del><strong class="price-sale">${formatPrice(discountedPrice(product.price), product.currency)}</strong><span class="price-discount-badge">-50%</span></span>`
      : formatPrice(product.price, product.currency);
    let purchaseButton = '';
    const requestedDownloadPath = typeof product.downloadUrl === 'string'
      ? product.downloadUrl
      : product.downloadUrl?.[locale] || product.downloadUrl?.en || product.downloadUrl?.fr || '';
    if (requestedDownloadPath) {
      try {
        const downloadUrl = new URL(requestedDownloadPath, window.location.origin);
        if (downloadUrl.origin === window.location.origin && downloadUrl.pathname.startsWith('/assets/downloads/')) {
          const fileName = downloadUrl.pathname.split('/').pop() || 'download.pdf';
          purchaseButton = product.isFree === true
            ? `<button class="product-detail-buy" type="button" data-free-download data-download-url="${escapeHtml(downloadUrl.pathname)}" data-download-name="${escapeHtml(fileName)}">${escapeHtml(locale === 'fr' ? 'Télécharger gratuitement' : 'Download for free')} ↧</button>`
            : `<a class="product-detail-buy" href="${escapeHtml(downloadUrl.pathname)}" download="${escapeHtml(fileName)}">${escapeHtml(locale === 'fr' ? 'Télécharger' : 'Download')} ↧</a>`;
        }
      } catch (error) {
        console.error('Invalid product download URL:', error);
      }
    }
    if (!purchaseButton && product.checkoutProvider === 'stripe') {
      purchaseButton = `<button class="product-detail-buy" type="button" data-stripe-checkout data-product-id="${escapeHtml(product.id)}">${escapeHtml(t('Buy now'))}${product.price !== undefined ? ` · ${formatPrice(promoActive ? discountedPrice(product.price) : product.price, product.currency)}` : ''}</button><p class="checkout-status" data-checkout-status role="status" aria-live="polite"></p>`;
    } else if (!purchaseButton && product.purchaseUrl) {
      try {
        const requestedPurchaseUrl = typeof product.purchaseUrl === 'string'
          ? product.purchaseUrl
          : product.purchaseUrl?.[locale] || product.purchaseUrl?.en || product.purchaseUrl?.fr || '';
        const purchaseUrl = new URL(requestedPurchaseUrl);
        const isPayhip = purchaseUrl.protocol === 'https:' && ['payhip.com', 'www.payhip.com'].includes(purchaseUrl.hostname);
        const isEtsy = purchaseUrl.protocol === 'https:' && ['etsy.com', 'www.etsy.com'].includes(purchaseUrl.hostname);
        const isAppleBooks = purchaseUrl.protocol === 'https:' && ['books.apple.com', 'itunes.apple.com'].includes(purchaseUrl.hostname);
        const productCode = purchaseUrl.pathname.match(/^\/b\/([A-Za-z0-9]+)\/?$/)?.[1];
        const isStripePaymentLink = purchaseUrl.protocol === 'https:' && purchaseUrl.hostname === 'buy.stripe.com';
        if (isPayhip || isEtsy || isAppleBooks || isStripePaymentLink) {
          const checkoutUrl = isPayhip && productCode
            ? `${purchaseUrl.origin}/buy?link=${encodeURIComponent(productCode)}`
            : purchaseUrl.href;
          const newTabAttributes = isEtsy || isAppleBooks ? ` target="_blank" rel="noopener noreferrer"` : '';
          const buttonLabel = isAppleBooks
            ? (locale === 'fr' ? 'Voir sur Apple Books' : 'View on Apple Books')
            : t('Buy now');
          purchaseButton = `<a class="product-detail-buy" href="${escapeHtml(checkoutUrl)}"${newTabAttributes}>${escapeHtml(buttonLabel)}${product.price !== undefined ? ` · ${formatPrice(promoActive ? discountedPrice(product.price) : product.price, product.currency)}` : ''}</a>`;
        }
      } catch (error) {
        console.error('Invalid product purchase URL:', error);
      }
    }

    const fr = locale === 'fr';
    const checkoutSource = document.createElement('template');
    checkoutSource.innerHTML = purchaseButton;
    const checkoutLink = checkoutSource.content.querySelector('a');
    const checkoutButton = checkoutSource.content.querySelector('[data-stripe-checkout]');
    const paid = product.isFree !== true && Number(product.price) > 0;
    const unavailable = product.availability === 'out_of_stock';
    const item = {
      id: product.id, title: t(rawTitle), price: promoActive ? discountedPrice(product.price) : Number(product.price), regularPrice: Number(product.price), prices: product.prices,
      currency: product.currency, cover: coverPath || galleryImages[0] || '',
      checkout: checkoutButton ? { type: 'stripe' } : checkoutLink ? { type: 'link', url: checkoutLink.href } : null,
      checkouts: {fr:window.CDB_STORE_LINKS?.resolve(product,'fr'),en:window.CDB_STORE_LINKS?.resolve(product,'en')}
    };
    const itemData = escapeHtml(JSON.stringify(item));
    if (checkoutLink) checkoutLink.dataset.storeBuy = JSON.stringify(item);
    const buyButton = checkoutLink || checkoutButton;
    if (measuredProduct !== product.id) {
      measuredProduct = product.id;
      window.CDLMeasurement?.event('view_item', { items: [{ ...item, price: product.isFree === true ? 0 : item.price }] });
    }
    const commerceActions = unavailable
      ? `<div class="store-unavailable"><p>${fr ? 'Temporairement indisponible' : 'Temporarily unavailable'}</p><button class="product-detail-buy" type="button" data-restock-id="${escapeHtml(product.id)}">${fr ? 'Me prévenir du retour' : 'Notify me when available'}</button></div>`
      : paid && item.checkout
        ? `<div class="store-actions">${checkoutSource.innerHTML}<button class="store-heart" type="button" data-store-favorite="${itemData}" aria-label="${fr ? 'Ajouter aux favoris' : 'Save to favorites'}">♡</button></div><div class="store-sticky" hidden><span>${escapeHtml(t(rawTitle))}</span>${buyButton.outerHTML}</div>`
        : purchaseButton;
    const covers = product.covers || {};
    const coverOptions = covers.fr && covers.en && covers.fr !== covers.en
      ? `<div class="store-cover-options" role="group" aria-label="${fr ? 'Aperçu de la couverture' : 'Cover preview'}"><span>${fr ? 'Aperçu de la couverture' : 'Cover preview'}</span><button type="button" data-cover-src="${escapeHtml(covers.fr)}" aria-pressed="${locale === 'fr'}">FR</button><button type="button" data-cover-src="${escapeHtml(covers.en)}" aria-pressed="${locale === 'en'}">EN</button></div>` : '';
    const variants = asValues(product.variants).filter(v => v && typeof v.color === 'string' && /^\/assets\/[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp)$/i.test(v.image || ''));
    const colorOptions = variants.length ? `<div class="store-cover-options" role="group" aria-label="${fr ? 'Couleur' : 'Color'}"><span>${fr ? 'Couleur' : 'Color'}</span>${variants.map(v => `<button type="button" data-cover-src="${escapeHtml(v.image)}" aria-pressed="false">${escapeHtml(v.color)}</button>`).join('')}</div>` : '';
    const zoom = coverPath || galleryImages.length ? `<button type="button" class="store-text-button" data-store-zoom>${fr ? 'Agrandir la couverture' : 'Enlarge cover'} ↗</button>` : '';
    const videoPath = typeof product.video === 'string' && /^\/assets\/videos\/[a-zA-Z0-9_./-]+\.mp4$/i.test(product.video) ? product.video : '';
    const video = videoPath ? `<video class="store-preview-video" controls autoplay muted playsinline preload="metadata"><source src="${escapeHtml(videoPath)}" type="video/mp4"></video>` : '';
    const reviews = asValues(product.reviews).filter(review => review?.approved === true && review?.verifiedPurchase === true && Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5 && typeof review.text === 'string');
    const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
    const reviewSection = reviews.length ? `<section class="store-reviews"><h2>${fr ? 'Avis clients' : 'Customer reviews'}</h2><p><span class="store-stars" style="--rating:${average * 20}%" aria-hidden="true">★★★★★</span> ${average.toFixed(1)} / 5 · ${reviews.length} ${fr ? 'avis vérifiés' : 'verified reviews'}</p>${reviews.map(review => `<blockquote><span class="store-stars" style="--rating:${review.rating * 20}%" aria-label="${review.rating} / 5">★★★★★</span><p>${escapeHtml(review.text)}</p>${asValues(review.photos).filter(src => typeof src === 'string' && /^\/assets\/[a-zA-Z0-9_./-]+\.(?:png|jpe?g|webp)$/i.test(src)).map(src => `<img class="store-review-photo" src="${escapeHtml(src)}" alt="${fr ? 'Photo du client' : 'Customer photo'}" loading="lazy">`).join('')}</blockquote>`).join('')}</section>` : '';
    const delivery = `<p class="store-delivery">↧ ${fr ? 'Produit numérique · Aucun frais de livraison physique. Les modalités de téléchargement sont indiquées après paiement par la plateforme choisie.' : 'Digital product · No physical shipping fees. The selected platform provides download instructions after payment.'}</p>`;
    const priceRow = product.price !== undefined ? `<div><dt>${escapeHtml(t('Price'))}</dt><dd>${displayedPrice}</dd></div>` : '';
    const localizedMetadata = fields.length || priceRow ? `<dl class="product-detail-meta">${fields.map(([label, value]) => `<div><dt>${escapeHtml(t(label))}</dt><dd>${escapeHtml(t(value))}</dd></div>`).join('')}${priceRow}</dl>` : '';
    const relatedProduct = product.relatedProductId
      ? products.find((item) => item && item.id === product.relatedProductId && item.status === 'published')
      : null;
    const relatedTranslation = relatedProduct?.translations?.[locale] || {};
    const relatedTitle = relatedTranslation.title || relatedProduct?.title;
    const relatedSection = relatedProduct
      ? `<section class="product-related" aria-labelledby="product-related-title"><h2 id="product-related-title">${escapeHtml(locale === 'fr' ? 'Produit similaire' : 'Similar product')}</h2><p>${escapeHtml(locale === 'fr' ? 'Voir aussi' : 'See also')}</p><a href="/product.html?id=${encodeURIComponent(relatedProduct.id)}">${escapeHtml(relatedTitle)} <span aria-hidden="true">↗</span></a></section>`
      : '';
    target.innerHTML = `
      <article class="product-detail-layout">
        <div class="product-detail-media">
          ${cover}
          ${coverOptions}
          ${colorOptions}
          ${zoom}
          ${video}
          ${localizedMetadata}
          ${commerceActions}
          ${delivery}
          ${relatedSection}
        </div>
        <div class="product-detail-copy">
          <p class="eyebrow">${escapeHtml(t('CDB Projects · Digital store'))}</p>
          <h1>${title}</h1>
          ${description}
          ${reviewSection}
        </div>
      </article>`;
    const coverPreview = target.querySelector('.product-gallery-image, .product-detail-cover');
    target.querySelectorAll('[data-cover-src]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!coverPreview) return;
        const source = button.dataset.coverSrc;
        if (!source || !/^\/(?!\/)|^https:\/\//i.test(source)) return;
        coverPreview.src = source;
        target.querySelectorAll('[data-cover-src]').forEach((option) => option.setAttribute('aria-pressed', String(option === button)));
        target.querySelector('[data-product-gallery]')?.dispatchEvent(new Event('store:cover-preview'));
      });
    });
    const freeDownloadButton = target.querySelector('[data-free-download]');
    if (freeDownloadButton) {
      const modal = document.getElementById('free-download-modal');
      const panel = modal?.querySelector('.free-download-panel');
      const form = modal?.querySelector('[data-free-download-form]');
      const status = modal?.querySelector('[data-free-download-status]');
      const downloadCopy = locale === 'fr' ? {
        eyebrow: 'Ressource numérique gratuite', heading: 'Recevoir le téléchargement gratuit', intro: 'Indiquez votre prénom et votre adresse e-mail pour accéder au fichier.',
        name: 'Prénom', email: 'Adresse e-mail', submit: 'Continuer vers le téléchargement', close: 'Fermer',
        privacy: 'Ces informations servent à traiter votre demande de téléchargement. Aucune inscription marketing ne sera créée.',
        ready: 'Votre demande a été enregistrée. Le téléchargement démarre.', error: 'Le formulaire n’a pas pu être envoyé. Vérifiez votre connexion puis réessayez.'
      } : {
        eyebrow: 'Free digital resource', heading: 'Get your free download', intro: 'Enter your first name and email address to access the file.',
        name: 'First name', email: 'Email address', submit: 'Continue to download', close: 'Close',
        privacy: 'We use these details to process your download request. No marketing subscription is created.',
        ready: 'Your request was recorded. Your download is starting.', error: 'The form could not be submitted. Check your connection and try again.'
      };
      if (modal && form) {
        modal.querySelector('[data-free-download-eyebrow]').textContent = downloadCopy.eyebrow;
        modal.querySelector('[data-free-download-heading]').textContent = downloadCopy.heading;
        modal.querySelector('[data-free-download-intro]').textContent = downloadCopy.intro;
        modal.querySelector('[data-free-download-name-label]').textContent = downloadCopy.name;
        modal.querySelector('[data-free-download-email-label]').textContent = downloadCopy.email;
        modal.querySelector('[data-free-download-submit]').textContent = downloadCopy.submit;
        modal.querySelectorAll('[data-free-download-close]').forEach((button) => button.setAttribute('aria-label', downloadCopy.close));
        const privacy = modal.querySelector('[data-free-download-privacy]');
        const privacyLink = locale === 'fr' ? '/privacy-policy.html?lang=fr' : '/privacy-policy.html?lang=en';
        privacy.innerHTML = `${escapeHtml(downloadCopy.privacy)} <a href="${privacyLink}">${escapeHtml(locale === 'fr' ? 'Politique de confidentialité' : 'Privacy policy')}</a>.`;
        form.elements['product-id'].value = product.id;
        form.elements.language.value = locale;
        let lastFocus;
        const closeModal = () => { modal.hidden = true; document.body.classList.remove('free-download-open'); lastFocus?.focus(); };
        freeDownloadButton.addEventListener('click', () => {
          lastFocus = freeDownloadButton;
          status.textContent = '';
          form.reset();
          form.elements['form-name'].value = 'free-download-gate';
          form.elements['product-id'].value = product.id;
          form.elements.language.value = locale;
          modal.hidden = false;
          document.body.classList.add('free-download-open');
          panel.focus();
        });
        modal.querySelectorAll('[data-free-download-close]').forEach((button) => button.addEventListener('click', closeModal));
        modal.onkeydown = (event) => { if (event.key === 'Escape') closeModal(); };
        form.onsubmit = async (event) => {
          event.preventDefault();
          const submit = form.querySelector('[type="submit"]');
          submit.disabled = true;
          status.textContent = '';
          try {
            const response = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(form)).toString() });
            if (!response.ok) throw new Error(`Form submission returned ${response.status}`);
            status.textContent = downloadCopy.ready;
            window.CDLMeasurement?.event('free_download_request', { items: [{ id: product.id, title: rawTitle }] });
            const link = document.createElement('a');
            link.href = freeDownloadButton.dataset.downloadUrl;
            link.download = freeDownloadButton.dataset.downloadName || 'download';
            document.body.append(link); link.click(); link.remove();
            window.setTimeout(closeModal, 1200);
          } catch (error) {
            console.error('Unable to submit the free download form:', error);
            status.textContent = downloadCopy.error;
          } finally { submit.disabled = false; }
        };
      }
    }
    if (galleryImages.length > 1) {
      const gallery = target.querySelector('[data-product-gallery]');
      const image = gallery?.querySelector('[data-gallery-image]');
      const counter = gallery?.querySelector('[data-gallery-counter]');
      const dots = [...(gallery?.querySelectorAll('[data-gallery-index]') || [])];
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      let currentIndex = 0;
      let timer;
      let previewSelected = false;
      const showImage = (index) => {
        previewSelected = false;
        target.querySelectorAll('[data-cover-src]').forEach(option => option.setAttribute('aria-pressed', 'false'));
        currentIndex = (index + galleryImages.length) % galleryImages.length;
        image.src = galleryImages[currentIndex];
        image.alt = `${t('Cover of {title}', { title: rawTitle })} — ${currentIndex + 1} / ${galleryImages.length}`;
        counter.textContent = `${currentIndex + 1} / ${galleryImages.length}`;
        dots.forEach((dot, dotIndex) => {
          dot.classList.toggle('is-active', dotIndex === currentIndex);
          dot.setAttribute('aria-pressed', String(dotIndex === currentIndex));
        });
      };
      const stopTimer = () => { if (timer) window.clearInterval(timer); timer = undefined; };
      const startTimer = () => {
        stopTimer();
        if (!reducedMotion && !document.hidden && !previewSelected) timer = window.setInterval(() => showImage(currentIndex + 1), 5000);
      };
      gallery.addEventListener('store:cover-preview', () => { previewSelected = true; stopTimer(); });
      gallery.querySelector('[data-gallery-prev]')?.addEventListener('click', () => { showImage(currentIndex - 1); startTimer(); });
      gallery.querySelector('[data-gallery-next]')?.addEventListener('click', () => { showImage(currentIndex + 1); startTimer(); });
      dots.forEach((dot) => dot.addEventListener('click', () => { showImage(Number(dot.dataset.galleryIndex)); startTimer(); }));
      gallery.addEventListener('mouseenter', stopTimer);
      gallery.addEventListener('mouseleave', startTimer);
      gallery.addEventListener('focusin', stopTimer);
      gallery.addEventListener('focusout', (event) => { if (!gallery.contains(event.relatedTarget)) startTimer(); });
      document.addEventListener('visibilitychange', () => document.hidden ? stopTimer() : startTimer());
      startTimer();
    }
    document.title = builtSeo?.title || `${t(rawTitle)} | CDB Projects`;
    const schemaPrice = promoActive ? discountedPrice(product.price) : product.price;
    updateProductMetadata(product, t(rawTitle), plainDescription, coverPath, schemaPrice);
  }

  document.addEventListener('cdl:languagechange', loadProduct);
  loadProduct();
})();
