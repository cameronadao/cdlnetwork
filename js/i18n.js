(() => {
  const languageStorageKey = 'cdl-network-language-override';
  const originalText = new WeakMap();
  const translatedText = new WeakMap();
  const originalAttributes = new WeakMap();
  const translatedAttributes = new WeakMap();
  const translatableAttributes = ['alt', 'aria-description', 'aria-label', 'content', 'placeholder', 'title'];
  let translations = { en: {}, fr: {} };

  function detectSystemLanguage() {
    const candidates = [
      ...(Array.isArray(navigator.languages) ? navigator.languages : []),
      navigator.language
    ].filter(Boolean);

    for (const candidate of candidates) {
      const languageCode = String(candidate).trim().toLowerCase().split(/[-_]/)[0];
      if (languageCode === 'fr') return 'fr';
      if (languageCode === 'en') return 'en';
    }

    return document.documentElement.lang?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  }

  const routeRoot = document.documentElement.dataset;
  const routeLanguage = routeRoot.cdbRouteFr || routeRoot.cdbRouteEn
    ? document.documentElement.lang : null;
  const requestedLanguage = routeLanguage || new URLSearchParams(window.location.search).get('lang');
  let language = requestedLanguage === 'fr' || requestedLanguage === 'en' ? requestedLanguage : detectSystemLanguage();

  if (requestedLanguage !== 'fr' && requestedLanguage !== 'en') {
    try {
      const savedLanguage = localStorage.getItem(languageStorageKey);
      if (savedLanguage === 'fr' || savedLanguage === 'en') language = savedLanguage;
    } catch (error) {
      // Automatic detection still works if storage is unavailable.
    }
  }

  const serverProductId = document.documentElement.dataset.cdbProductSeoId;
  const serverLocales = (document.documentElement.dataset.cdbProductSeoLanguages || '').split(',').filter(l => l === 'fr' || l === 'en');
  let seoLanguages = serverProductId ? serverLocales : ['en', 'fr'];

  const routed = Boolean(routeLanguage);
  const mainRoute = (nextLanguage) => routeRoot[nextLanguage === 'fr' ? 'cdbMainFr' : 'cdbMainEn'];

  // Historical address of a page that now has one route per language.
  const altRoute = (nextLanguage) => routeRoot[nextLanguage === 'fr' ? 'cdbAltFr' : 'cdbAltEn'];
  const hasRoutes = routed || Boolean(altRoute('fr') || altRoute('en'));

  function canonicalLocaleUrl(nextLanguage = language) {
    if (mainRoute(nextLanguage)) return new URL(mainRoute(nextLanguage), 'https://cdbprojects.com');
    const route = routeRoot[nextLanguage === 'fr' ? 'cdbRouteFr' : 'cdbRouteEn'];
    if (route) return new URL(route, 'https://cdbprojects.com');
    if (altRoute(nextLanguage)) return new URL(altRoute(nextLanguage), 'https://cdbprojects.com');
    const current = new URL(window.location.href);
    const serverProduct = current.pathname === '/product.html' && Boolean(serverProductId);
    const canonical = new URL(current.pathname === '/index.html' ? '/' : current.pathname,
      serverProduct ? 'https://cdbprojects.com' : window.location.origin);
    if (canonical.pathname === '/product.html') {
      const productId = serverProduct ? serverProductId : current.searchParams.get('id');
      if (productId) canonical.searchParams.set('id', productId);
    }
    const fallback = seoLanguages.includes('en') ? 'en' : seoLanguages[0] || 'en';
    canonical.searchParams.set('lang', serverProduct && !seoLanguages.includes(nextLanguage) ? fallback : nextLanguage);
    return canonical;
  }

  function ensureMeta(selector, attribute, key, value) {
    let element = document.head.querySelector(`${selector}[${attribute}="${key}"]`);
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute(attribute, key);
      document.head.append(element);
    }
    element.content = value;
  }

  function syncLocaleSeo() {
    const current = new URL(window.location.href);
    if (!hasRoutes && current.searchParams.get('lang') !== language) {
      current.searchParams.set('lang', language);
      window.history.replaceState(window.history.state, '', `${current.pathname}${current.search}${current.hash}`);
    }

    const canonicalUrl = canonicalLocaleUrl().href;
    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.append(canonical);
    }
    canonical.href = canonicalUrl;
    ensureMeta('meta', 'property', 'og:url', canonicalUrl);
    const localeMeta = document.head.querySelector('meta[property="og:locale"]');
    if (localeMeta) localeMeta.content = language === 'fr' ? 'fr_FR' : 'en_US';

    // A secondary address lists no alternates; a route lists only languages that exist.
    const hasLocale = (locale) => !mainRoute(language) && seoLanguages.includes(locale)
      && (!hasRoutes || Boolean(altRoute(locale) || routeRoot[locale === 'fr' ? 'cdbRouteFr' : 'cdbRouteEn']));
    for (const locale of ['en', 'fr']) {
      let link = document.head.querySelector(`link[rel="alternate"][hreflang="${locale}"]`);
      if (hasLocale(locale)) {
        if (!link) {
          link = document.createElement('link');
          link.rel = 'alternate';
          link.hreflang = locale;
          document.head.append(link);
        }
        link.href = canonicalLocaleUrl(locale).href;
      } else if (link) {
        link.remove();
      }
    }
    let defaultLink = document.head.querySelector('link[rel="alternate"][hreflang="x-default"]');
    const defaultLocale = hasRoutes && hasLocale('fr') ? 'fr' : hasLocale('en') ? 'en' : (serverProductId || routed) && hasLocale(seoLanguages[0]) ? seoLanguages[0]
      : routed && hasLocale('fr') ? 'fr' : null;
    if (defaultLocale) {
      if (!defaultLink) {
        defaultLink = document.createElement('link');
        defaultLink.rel = 'alternate';
        defaultLink.hreflang = 'x-default';
        document.head.append(defaultLink);
      }
      defaultLink.href = canonicalLocaleUrl(defaultLocale).href;
    } else if (defaultLink) {
      defaultLink.remove();
    }
  }

  function localizeInternalLinks(root) {
    if (!root?.querySelectorAll) return;
    const anchors = [];
    if (root.nodeType === Node.ELEMENT_NODE && root.matches('a[href]')) anchors.push(root);
    anchors.push(...root.querySelectorAll('a[href]'));
    anchors.forEach((anchor) => {
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#')) return;
      try {
        const url = new URL(href, window.location.origin);
        if (url.origin !== window.location.origin) return;
        const maps = window.CDB_LOCALE_ROUTES;
        if (routeLanguage || maps) {
          // Leave forms, files, checkout and historical unmapped links untouched.
          const productId = url.pathname === '/product.html' ? url.searchParams.get('id') : null;
          const pair = productId ? maps?.products?.[productId] : maps?.aliases?.[url.pathname];
          if (!pair?.[language]) return;
          url.pathname = pair[language];
          url.searchParams.delete('lang');
          if (productId) url.searchParams.delete('id');
          anchor.setAttribute('href', url.pathname + url.search + url.hash);
          return;
        }
        url.searchParams.set('lang', language);
        anchor.setAttribute('href', `${url.pathname}${url.search}${url.hash}`);
      } catch (error) {
        // Leave non-URL and malformed links unchanged.
      }
    });
  }

  const normalize = (value) => String(value).replace(/\s+/g, ' ').trim();
  const translatedValue = (value) => {
    const source = normalize(value);
    return translations[language]?.[source] ?? value;
  };

  function translateTextNode(node) {
    if (!node?.parentElement || node.parentElement.closest('[data-service-copy]') || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(node.parentElement.tagName)) return;
    const current = node.nodeValue;
    if (!originalText.has(node) || (translatedText.has(node) && current !== translatedText.get(node))) {
      originalText.set(node, current);
    }
    const source = originalText.get(node);
    const trimmed = source.trim();
    if (!trimmed) return;
    const leading = source.match(/^\s*/)?.[0] || '';
    const trailing = source.match(/\s*$/)?.[0] || '';
    const next = `${leading}${translatedValue(trimmed)}${trailing}`;
    if (node.nodeValue !== next) node.nodeValue = next;
    translatedText.set(node, next);
  }

  function translateAttribute(element, attribute) {
    if (!element.hasAttribute(attribute)) return;
    let saved = originalAttributes.get(element);
    if (!saved) {
      saved = new Map();
      originalAttributes.set(element, saved);
    }
    let applied = translatedAttributes.get(element);
    if (!applied) {
      applied = new Map();
      translatedAttributes.set(element, applied);
    }
    const current = element.getAttribute(attribute);
    if (!saved.has(attribute) || (applied.has(attribute) && current !== applied.get(attribute))) {
      saved.set(attribute, current);
    }
    const source = saved.get(attribute);
    const next = translatedValue(source);
    if (current !== next) element.setAttribute(attribute, next);
    applied.set(attribute, next);
  }

  function translateElement(element) {
    if (element.nodeType === Node.TEXT_NODE) {
      translateTextNode(element);
      return;
    }
    if (element.nodeType !== Node.ELEMENT_NODE) return;
    translatableAttributes.forEach((attribute) => translateAttribute(element, attribute));
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) translateTextNode(walker.currentNode);
  }

  function applyLanguage() {
    document.documentElement.lang = language;
    translateElement(document.documentElement);
    syncLocaleSeo();
    localizeInternalLinks(document.body);
    updateLanguageControls();
    document.dispatchEvent(new CustomEvent('cdl:languagechange', { detail: { language } }));
  }

  function setLanguage(nextLanguage) {
    if (nextLanguage !== 'en' && nextLanguage !== 'fr') return;
    if (routeLanguage) {
      const target = routeRoot[nextLanguage === 'fr' ? 'cdbRouteFr' : 'cdbRouteEn'];
      if (!target || nextLanguage === language) return;
      try { localStorage.setItem(languageStorageKey, nextLanguage); } catch {}
      const destination = new URL(target, location.origin);
      const current = new URL(location.href);
      for (const [key,value] of current.searchParams) if (key !== 'lang') destination.searchParams.append(key,value);
      destination.hash = current.hash;
      location.assign(destination.href);
      return;
    }
    language = nextLanguage;
    try {
      localStorage.setItem(languageStorageKey, language);
    } catch (error) {
      // The URL remains the source of truth when storage is unavailable.
    }
    applyLanguage();
  }

  function updateLanguageControls() {
    document.querySelectorAll('.language-switch').forEach((group) => {
      group.setAttribute('aria-label', translatedValue('Choose language'));
      group.querySelectorAll('[data-language]').forEach((button) => {
        const active = button.dataset.language === language;
        button.setAttribute('aria-pressed', String(active));
        button.classList.toggle('is-active', active);
      });
    });
  }

  function mountLanguageControls() {
    const makeSwitch = (standalone = false) => {
      const group = document.createElement('div');
      group.className = standalone ? 'language-switch language-switch--standalone' : 'language-switch';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', translatedValue('Choose language'));
      group.innerHTML = '<button type="button" data-language="en" aria-label="English" aria-pressed="false"><span aria-hidden="true">🇬🇧</span><span>EN</span></button><button type="button" data-language="fr" aria-label="Français" aria-pressed="false"><span aria-hidden="true">🇫🇷</span><span>FR</span></button>';
      group.addEventListener('click', (event) => {
        const button = event.target.closest('[data-language]');
        if (button) setLanguage(button.dataset.language);
      });
      return group;
    };

    const navs = document.querySelectorAll('.nav-menu');
    navs.forEach((nav) => {
      if (nav.querySelector('.language-switch')) return;
      const group = makeSwitch();
      const callToAction = nav.querySelector('.nav-cta');
      if (callToAction) nav.insertBefore(group, callToAction);
      else nav.appendChild(group);
    });
    if (!navs.length && !document.querySelector('.language-switch')) {
      document.body.appendChild(makeSwitch(true));
    }
    updateLanguageControls();
  }

  window.CDL_I18N = {
    get language() { return language; },
    t(value, replacements = {}) {
      let result = translatedValue(value);
      Object.entries(replacements).forEach(([key, replacement]) => {
        result = result.replaceAll(`{${key}}`, String(replacement));
      });
      return result;
    },
    setLanguage,
    seoUrl: () => canonicalLocaleUrl().href,
    setSeoLanguages(values) {
      const supported = [...new Set((values || []).filter((value) => value === 'en' || value === 'fr'))];
      seoLanguages = supported.length || serverProductId ? supported : [language];
      syncLocaleSeo();
    }
  };

  mountLanguageControls();

  const observer = new MutationObserver((records) => {
    records.forEach((record) => {
      if (record.type === 'characterData') translateTextNode(record.target);
      if (record.type === 'attributes') translateAttribute(record.target, record.attributeName);
      record.addedNodes?.forEach((node) => {
        translateElement(node);
        localizeInternalLinks(node);
      });
    });
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: translatableAttributes,
    characterData: true,
    childList: true,
    subtree: true
  });

  fetch('/data/translations.json', { headers: { Accept: 'application/json' } })
    .then((response) => {
      if (!response.ok) throw new Error(`Translation data returned ${response.status}`);
      return response.json();
    })
    .then((data) => {
      translations = data;
      applyLanguage();
    })
    .catch((error) => console.error('Unable to load site translations:', error));
})();
