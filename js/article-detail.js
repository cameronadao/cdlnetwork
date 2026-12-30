(() => {
  const article = document.querySelector('[data-article-id]') || document.querySelector('article.article-detail');
  if (!article) return;
  // Title and description written at build time for localized routes (data/seo.json, data/articles.json).
  const builtSeo = document.documentElement.dataset.cdbSeo ? {
    title: document.title,
    description: document.head.querySelector('meta[name="description"]')?.content || ''
  } : null;
  const title = article.querySelector('[data-article-title]');
  const summary = article.querySelector('[data-article-summary]');
  const category = article.querySelector('[data-article-category]');
  const date = article.querySelector('[data-article-date]');
  const content = article.querySelector('[data-article-content]');
  const toc = article.querySelector('[data-article-toc]');
  let currentArticle;
  const text = (value, language) => typeof value === 'string' ? value : (value?.[language] || value?.en || value?.fr || '');
  const slug = (value) => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const safeArticleUrl = (value) => {
    if (!value) return '';
    try {
      const url = new URL(value, window.location.origin);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  };

  function setMeta(selector, attribute, key, value) {
    let element = document.head.querySelector(`${selector}[${attribute}="${key}"]`);
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute(attribute, key);
      document.head.append(element);
    }
    element.content = value;
  }

  function updateArticleMetadata(language) {
    const routeRoot = document.documentElement.dataset;
    const main = routeRoot[language === 'fr' ? 'cdbMainFr' : 'cdbMainEn'];
    const route = main || routeRoot[language === 'fr' ? 'cdbRouteFr' : 'cdbRouteEn'];
    const localizedPage = currentArticle.id === 'the-ai-marketing-edge-strategie-2027' && currentArticle.url?.[language];
    const canonicalPage = new URL(route || localizedPage || window.location.pathname, route ? 'https://cdbprojects.com' : window.location.origin);
    if (!route) canonicalPage.searchParams.set('lang', language);
    const canonicalUrl = canonicalPage.href;
    const supportedLanguages = Object.keys(currentArticle.title || {}).filter((value) => value === 'en' || value === 'fr');
    window.CDL_I18N?.setSeoLanguages(supportedLanguages.length ? supportedLanguages : [language]);
    if (!main && (route || localizedPage)) {
      for (const lang of ['fr','en']) {
        const alternateRoute = routeRoot[lang === 'fr' ? 'cdbRouteFr' : 'cdbRouteEn'];
        if (route && !alternateRoute) continue;
        let alternate = document.head.querySelector('link[rel="alternate"][hreflang="'+lang+'"]');
        if (!alternate) {
          alternate = document.createElement('link'); alternate.rel = 'alternate'; alternate.hreflang = lang;
          document.head.append(alternate);
        }
        alternate.href = new URL(alternateRoute || currentArticle.url[lang], alternateRoute ? 'https://cdbprojects.com' : window.location.origin).href;
      }
    }
    const headline = text(currentArticle.title, language);
    const seoTitle = builtSeo?.title || text(currentArticle.seoTitle, language) || `${headline} | CDB Projects`;
    const description = builtSeo?.description || text(currentArticle.metaDescription, language) || text(currentArticle.summary, language);
    const image = new URL(text(currentArticle.image, language) || '/assets/images/logo-black.png', window.location.origin).href;
    const canonical = document.head.querySelector('link[rel="canonical"]') || document.head.appendChild(document.createElement('link'));
    canonical.rel = 'canonical';
    canonical.href = canonicalUrl;
    setMeta('meta', 'name', 'description', description);
    setMeta('meta', 'property', 'og:title', seoTitle);
    setMeta('meta', 'property', 'og:description', description);
    setMeta('meta', 'property', 'og:url', canonicalUrl);
    setMeta('meta', 'property', 'og:image', image);
    setMeta('meta', 'name', 'twitter:title', seoTitle);
    setMeta('meta', 'name', 'twitter:description', description);
    setMeta('meta', 'name', 'twitter:image', image);
    let structuredData = document.getElementById('article-structured-data');
    if (!structuredData) {
      structuredData = document.createElement('script');
      structuredData.id = 'article-structured-data';
      structuredData.type = 'application/ld+json';
      document.head.append(structuredData);
    }
    structuredData.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline,
      description,
      image: [image],
      datePublished: text(currentArticle.publishedAt, language),
      inLanguage: language,
      mainEntityOfPage: canonicalUrl,
      author: { '@type': 'Organization', name: 'CDB Projects', url: 'https://cdbprojects.com/' },
      publisher: { '@type': 'Organization', name: 'CDB Projects', url: 'https://cdbprojects.com/' }
    });
  }

  let linkedProduct = null;

  function productIdFromUrl(rawUrl) {
    try {
      const url = new URL(rawUrl, window.location.origin);
      const explicitId = url.searchParams.get('id');
      if (explicitId) return explicitId;
      const listingId = url.pathname.match(/\/listing\/(\d+)(?:\/|$)/)?.[1];
      if (listingId) return `etsy-${listingId}`;
      const payhipKey = url.searchParams.get('product_key') || url.pathname.match(/\/b\/([A-Za-z0-9]+)(?:\/|$)/)?.[1];
      if (payhipKey) return `payhip-${payhipKey}`;
    } catch (error) {
      console.error('Unable to read the linked product URL:', error);
    }
    return '';
  }

  async function loadLinkedProduct() {
    const productUrl = text(currentArticle?.productUrl, window.CDL_I18N?.language || 'en') || article.querySelector('.article-detail-product-link')?.href || '';
    const id = productIdFromUrl(productUrl);
    if (!id) return null;
    try {
      const catalogResponse = await fetch('/data/products.json', { headers: { Accept: 'application/json' } });
      if (catalogResponse.ok) {
        const catalog = await catalogResponse.json();
        const product = Array.isArray(catalog) ? catalog.find((item) => item?.id === id && item.status === 'published') : null;
        if (product) return product;
      }
    } catch (error) {
      console.error('Unable to load product covers from the catalogue:', error);
    }
    let endpoint = '';
    if (/^etsy-\d+$/.test(id)) endpoint = `/api/etsy-products?listing_id=${encodeURIComponent(id.slice(5))}`;
    else if (/^payhip-[a-z0-9]{4,32}$/i.test(id)) endpoint = `/api/payhip-products?product_key=${encodeURIComponent(id.slice(7))}`;
    if (!endpoint) return null;
    try {
      const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
      if (!response.ok) return null;
      const payload = await response.json();
      return Array.isArray(payload.products) ? payload.products.find((item) => item?.id === id) || null : null;
    } catch (error) {
      console.error('Unable to load the linked product cover:', error);
      return null;
    }
  }

  function renderLinkedProductCover(language) {
    const aside = article.querySelector('.article-detail-aside');
    const productLink = aside?.querySelector('.article-detail-product-link');
    if (!aside || !productLink || !linkedProduct) return;
    let image = aside.querySelector(':scope > img');
    if (!image) {
      image = document.createElement('img');
      image.loading = 'lazy';
      productLink.before(image);
    }
    const cover = linkedProduct.covers?.[language] || linkedProduct.cover;
    if (!cover) return;
    const productTitle = linkedProduct.translations?.[language]?.title || linkedProduct.title || '';
    image.src = cover;
    image.alt = language === 'fr' ? `Couverture du produit : ${productTitle}` : `Product cover: ${productTitle}`;
    image.dataset.productId = linkedProduct.id;
  }

  function render() {
    if (!currentArticle) return;
    const language = window.CDL_I18N?.language || 'en';
    const t = (value) => text(value, language);
    title.textContent = t(currentArticle.title);
    summary.textContent = t(currentArticle.summary);
    category.textContent = t(currentArticle.category);
    document.title = builtSeo?.title || text(currentArticle.seoTitle, language) || `${t(currentArticle.title)} | CDB Projects`;
    updateArticleMetadata(language);
    renderLinkedProductCover(language);
    if (currentArticle.publishedAt) {
      date.dateTime = t(currentArticle.publishedAt);
      date.textContent = new Intl.DateTimeFormat(language === 'fr' ? 'fr-FR' : 'en-US', { dateStyle: 'long' }).format(new Date(`${t(currentArticle.publishedAt)}T12:00:00`));
    }
    content.replaceChildren();
    toc.replaceChildren(Object.assign(document.createElement('p'), { textContent: t({ fr: 'Dans cet article', en: 'In this article' }) }));
    // Sections can be one shared list, or one list per language when the examples differ.
    const sections = Array.isArray(currentArticle.sections) ? currentArticle.sections : (currentArticle.sections?.[language] || []);
    sections.forEach((section, index) => {
      if (section.type === 'image' || section.type === 'imageGroup') {
        const images = section.type === 'image' ? [section] : (section.images?.[language] || section.images?.en || section.images?.fr || []);
        const group = document.createElement('div');
        group.className = section.type === 'imageGroup' ? 'article-detail-image-group' : 'article-detail-figure';
        images.forEach((item) => {
          const figure = document.createElement('figure');
          const image = document.createElement('img');
          image.src = text(item.src, language);
          image.alt = text(item.alt, language);
          image.loading = 'lazy';
          image.decoding = 'async';
          figure.append(image);
          const caption = text(item.caption, language);
          if (caption) {
            const figcaption = document.createElement('figcaption');
            figcaption.textContent = caption;
            figure.append(figcaption);
          }
          group.append(figure);
        });
        content.append(group);
        return;
      }
      if (section.type === 'table') {
        const headers = section.headers?.[language] || section.headers?.en || section.headers?.fr || [];
        const rows = section.rows?.[language] || section.rows?.en || section.rows?.fr || [];
        const wrapper = document.createElement('div');
        wrapper.className = 'article-detail-table-wrap';
        wrapper.tabIndex = 0;
        wrapper.setAttribute('role', 'region');
        wrapper.setAttribute('aria-label', text(section.label, language));
        const table = document.createElement('table');
        const thead = document.createElement('thead');
        const headerRow = document.createElement('tr');
        headers.forEach((value) => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = value; headerRow.append(th); });
        thead.append(headerRow);
        const tbody = document.createElement('tbody');
        rows.forEach((row) => {
          const tr = document.createElement('tr');
          row.forEach((value, index) => { const cell = document.createElement(index === 0 ? 'th' : 'td'); if (index === 0) cell.scope = 'row'; else cell.dataset.label = headers[index] || ''; cell.textContent = value; tr.append(cell); });
          tbody.append(tr);
        });
        table.append(thead, tbody);
        wrapper.append(table);
        content.append(wrapper);
        return;
      }
      if (section.type === 'relatedProducts') {
        const box = document.createElement('section'); box.className = 'article-detail-related';
        const heading = document.createElement('h2'); heading.textContent = t(section.title); box.append(heading);
        const list = document.createElement('ul');
        (section.items || []).forEach((item) => {
          const li = document.createElement('li'); const link = document.createElement('a');
          link.href = safeArticleUrl(item.url); link.textContent = t(item.title);
          li.append(link); list.append(li);
        });
        box.append(list); content.append(box); return;
      }
      if (section.type === 'sources') {
        const box = document.createElement('aside'); box.className = 'article-detail-sources';
        const heading = document.createElement('h2'); heading.textContent = t(section.title); box.append(heading);
        const list = document.createElement('ul');
        (section.items || []).forEach((source) => {
          const item = document.createElement('li'); const link = document.createElement('a');
          link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = t(source.label);
          item.append(link); list.append(item);
        });
        box.append(list); content.append(box); return;
      }
      if (section.type === 'cta') {
        const box = document.createElement('aside'); box.className = 'article-detail-cta';
        const p = document.createElement('p'); p.textContent = t(section.text);
        const link = document.createElement('a'); link.href = t(currentArticle.productUrl); link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = `${t(section.button)} ↗`;
        box.append(p, link); content.append(box); return;
      }
      if (section.type === 'list') {
        const list = document.createElement('ol');
        (section.items?.[language] || section.items?.en || []).forEach((item) => { const li = document.createElement('li'); li.textContent = item; list.append(li); });
        content.append(list); return;
      }
      const tag = ({ lead: 'p', p: 'p', h2: 'h2', h3: 'h3' })[section.type] || 'p';
      const element = document.createElement(tag); element.textContent = t(section.text);
      if (section.type === 'lead') element.className = 'article-detail-lead';
      if (section.type === 'h2') {
        const id = slug(t(section.text)); element.id = id;
        const link = document.createElement('a'); link.href = `#${id}`; link.textContent = t(section.text); link.addEventListener('click', (event) => { event.preventDefault(); document.getElementById(id)?.scrollIntoView(); });
        toc.append(link);
      }
      content.append(element);
    });
    const backLabels = article.querySelectorAll('.article-detail-back span,.article-detail-end a:first-child span');
    backLabels.forEach((item) => { item.textContent = t({ fr: 'Tous les articles', en: 'All articles' }); });
    const productLink = article.querySelector('.article-detail-product-link');
    const isAiArticle = ['adapter-strategie-marketing-ere-ia', 'choisir-premier-chantier-ia-marketing', 'the-ai-marketing-edge-strategie-2027'].includes(currentArticle.id);
    const isDiscographyArticle = currentArticle.id === 'analyser-discographie-nourrir-creativite';
    const isFamilyHostingArticle = currentArticle.id === 'organiser-grand-repas-famille-sans-epuisement';
    const isChefMethodArticle = currentArticle.id === 'arreter-dependre-recettes-cuisiner-methode';
    const isFacelessMarketingArticle = currentArticle.id === 'faceless-instagram-proof-before-passive-income';
    const isTravelBudgetArticle = currentArticle.id === 'travel-budget-separate-commitments-estimates';
    const isPlrCatalogArticle = currentArticle.id === 'sell-plr-products-personalization-proof';
    const isBeautyInstagramArticle = currentArticle.id === 'instagram-beaute-identite-visuelle-reconnaissable';
    const isChristmasCampaignArticle = currentArticle.id === 'campagne-noel-librairie-precommandes-retrait';
    const isBeautyPriceListArticle = currentArticle.id === 'carte-tarifs-beaute-reference-unique';
    const isBeautyWelcomePackArticle = currentArticle.id === 'livret-accueil-client-institut-beaute';
    const isBeautyBrandIdentityArticle = currentArticle.id === 'beauty-brand-identity-consistent-touchpoints';
    const isChristmasCandleArticle = currentArticle.id === 'etiquette-bougie-noel-impression';
    const isChristmasGuideArticle = currentArticle.id === 'noel-sans-stress-methode-organisation';
    const isEbookGuideArticle = ['par-ou-commencer-la-bible', 'ancien-prix-affiche-sur-votre-site-que-faire', 'ia-dit-que-vous-etiez-ouvert-que-faire', 'demande-produit-gratuit-que-repondre', 'depot-vente-ou-achat-ferme-createur', 'photo-client-site-autorisation', 'lingala-ou-kituba-lequel-apprendre', 'enregistrer-langue-grands-parents-telephone', 'saint-valentin-savoir-ce-que-veut-son-partenaire', 'cours-particulier-annule-faire-payer', 'apprendre-francais-a-son-conjoint', 'tester-boutique-en-ligne-telephone', 'licence-plr-dix-questions', 'newsletter-a-qui-ecrire', 'signaler-lien-affilie', 'tester-guide-avant-vente', 'accessoire-inclus-ou-vendu-a-part', 'repondre-demande-recommandation-groupe', 'combien-de-t-shirts-commander-association', 'demande-liste-adresses-email-que-repondre', 'de-la-part-d-un-ami-vous-me-faites-un-prix', 'corriger-refaire-supprimer-video-youtube', 'super-idee-savoir-si-quelqu-un-paierait', 'trop-complique-remboursement-que-repondre', 'tirage-au-sort-stand-garder-adresses', 'prestataire-mariage-annule-que-recuperer', 'devis-traiteur-mariage-prix-par-personne', 'client-raconte-sa-vie-message-que-repondre', 'client-demande-exclusivite-que-repondre'].includes(currentArticle.id);
    if (productLink) {
      productLink.href = t(currentArticle.productUrl);
      productLink.textContent = currentArticle.productLabel
        ? `${t(currentArticle.productLabel)} ↗`
        : isChristmasCandleArticle
        ? t({ fr: 'Acheter le Christmas Branding Kit ↗', en: 'Shop the Christmas Branding Kit ↗' })
        : isChristmasGuideArticle
        ? t({ fr: 'Découvrir le Guide ultime pour un Noël sans stress ↗', en: 'Explore The Ultimate Guide to a Stress-free Christmas ↗' })
        : isAiArticle
        ? t({ fr: 'Découvrir THE AI MARKETING EDGE ↗', en: 'Explore THE AI MARKETING EDGE ↗' })
        : isDiscographyArticle
          ? t({ fr: 'Découvrir MICHAEL JACKSON / Songs, Context, Truth ↗', en: 'Explore MICHAEL JACKSON / Songs, Context, Truth ↗' })
          : isFamilyHostingArticle
            ? t({ fr: 'Découvrir La Méthode Thanksgiving ↗', en: 'Explore The Thanksgiving Method ↗' })
            : isChefMethodArticle
              ? t({ fr: 'Découvrir La Méthode du Chef ↗', en: 'Explore The Chef’s Method ↗' })
              : isFacelessMarketingArticle
                ? t({ fr: 'Découvrir Marketing sans visage ↗', en: 'Explore Faceless Marketing ↗' })
                : isTravelBudgetArticle
                  ? t({ fr: 'Découvrir l’Organisateur de Voyage Pro ↗', en: 'Explore Vacation Planner Pro ↗' })
                  : isPlrCatalogArticle
                    ? t({ fr: 'Découvrir CDL Master Library ↗', en: 'Explore CDL Master Library ↗' })
                    : isBeautyPriceListArticle
                      ? t({ fr: 'Découvrir le Beauty Price List Bundle ↗', en: 'Explore the Beauty Price List Bundle ↗' })
        : isBeautyWelcomePackArticle
          ? t({ fr: 'Découvrir le Beauty Client Welcome Pack ↗', en: 'Explore the Beauty Client Welcome Pack ↗' })
        : isBeautyBrandIdentityArticle
          ? t({ fr: 'Découvrir le Beauty Visual Identity Kit ↗', en: 'Explore the Beauty Visual Identity Kit ↗' })
                      : isBeautyInstagramArticle
                      ? t({ fr: 'Découvrir le Beauty Instagram Kit ↗', en: 'Explore the Beauty Instagram Kit ↗' })
                      : isChristmasCampaignArticle
                        ? t({ fr: 'Découvrir le Christmas Business Marketing Kit ↗', en: 'Explore the Christmas Business Marketing Kit ↗' })
                        : t({ fr: 'Découvrir les planificateurs ↗', en: 'Explore the planners ↗' });
    }
    const categoryLink = article.querySelector('.article-detail-end a:last-child');
    // An article about a service ends on that service, not on a shop category.
    const serviceUrl = currentArticle.productLabel && !productIdFromUrl(t(currentArticle.productUrl)) ? t(currentArticle.productUrl) : '';
    if (categoryLink && serviceUrl) {
      categoryLink.href = serviceUrl;
      categoryLink.textContent = `${t(currentArticle.productLabel)} ↗`;
    } else if (categoryLink) {
      categoryLink.href = (isChristmasCampaignArticle || isChristmasCandleArticle) ? '/shop.html?group=templates-documents' : isChristmasGuideArticle ? '/shop.html?audience=family-niches-market' : (isBeautyInstagramArticle || isBeautyPriceListArticle || isBeautyWelcomePackArticle || isBeautyBrandIdentityArticle) ? '/shop.html?audience=lifestyle-hobbyist&subcategory=beauty-fashion' : isPlrCatalogArticle ? '/shop.html?audience=business-builder' : isTravelBudgetArticle ? '/shop.html?audience=lifestyle-hobbyist' : isFacelessMarketingArticle ? '/shop.html?audience=business-builder' : (isAiArticle || isEbookGuideArticle) ? '/shop.html?group=learning-guides' : (isDiscographyArticle || isFamilyHostingArticle || isChefMethodArticle) ? '/shop.html?group=strategy-frameworks' : '/shop.html?group=planning-tracking';
      categoryLink.textContent = isChristmasCandleArticle
        ? t({ fr: 'Explorer les templates et documents ↗', en: 'Explore Templates & Documents ↗' })
        : isChristmasCampaignArticle
        ? t({ fr: 'Explorer les templates et documents ↗', en: 'Explore Templates & Documents ↗' })
        : isChristmasGuideArticle
        ? t({ fr: 'Explorer les ressources pour la famille ↗', en: 'Explore family resources ↗' })
        : (isAiArticle || isEbookGuideArticle)
        ? t({ fr: 'Explorer Learning & Guides ↗', en: 'Explore Learning & Guides ↗' })
        : (isDiscographyArticle || isFamilyHostingArticle || isChefMethodArticle)
          ? t({ fr: 'Explorer Strategy & Frameworks ↗', en: 'Explore Strategy & Frameworks ↗' })
          : isFacelessMarketingArticle
            ? t({ fr: 'Explorer les ressources pour les entrepreneurs ↗', en: 'Explore resources for business builders ↗' })
            : isTravelBudgetArticle
              ? t({ fr: 'Explorer les ressources de voyage ↗', en: 'Explore travel resources ↗' })
              : isPlrCatalogArticle
                ? t({ fr: 'Explorer les ressources pour les entrepreneurs ↗', en: 'Explore resources for business builders ↗' })
                : isBeautyPriceListArticle
          ? t({ fr: 'Explorer les ressources beauté ↗', en: 'Explore beauty resources ↗' })
        : (isBeautyWelcomePackArticle || isBeautyBrandIdentityArticle)
          ? t({ fr: 'Explorer les ressources beauté ↗', en: 'Explore beauty resources ↗' })
          : t({ fr: 'Explorer Planning & Tracking ↗', en: 'Explore Planning & Tracking ↗' });
    }
  }

  if (!article.dataset.articleId) {
    loadLinkedProduct().then((product) => {
      linkedProduct = product;
      renderLinkedProductCover(window.CDL_I18N?.language || 'en');
    });
    document.addEventListener('cdl:languagechange', () => renderLinkedProductCover(window.CDL_I18N?.language || 'en'));
    return;
  }

  fetch('/data/articles.json', { headers: { Accept: 'application/json' } })
    .then((response) => { if (!response.ok) throw new Error(`Articles returned ${response.status}`); return response.json(); })
    .then((articles) => {
      currentArticle = articles.find((item) => item.id === article.dataset.articleId && item.status === 'published');
      if (!currentArticle) throw new Error('Article not found');
      render();
      loadLinkedProduct().then((product) => {
        linkedProduct = product;
        renderLinkedProductCover(window.CDL_I18N?.language || 'en');
      });
      document.addEventListener('cdl:languagechange', render);
    })
    .catch((error) => { console.error('Unable to load article:', error); title.textContent = 'Article unavailable'; content.textContent = 'Please return to the articles page and try again.'; });
})();
