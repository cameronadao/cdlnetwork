(function () {
  const root = document.querySelector('[data-catalog]');
  if (!root) return;

  const grid = root.querySelector('[data-catalog-grid]');
  const status = root.querySelector('[data-catalog-status]');
  const pagination = root.querySelector('[data-catalog-pagination]');
  const audienceSelect = root.querySelector('#audience-filter');
  const subcategorySelect = root.querySelector('#subcategory-filter');
  const typeSelect = root.querySelector('#product-type-filter');
  const languageSelect = root.querySelector('#language-filter');
  const sortSelect = root.querySelector('#catalog-sort');
  const clearButton = root.querySelector('[data-clear-filters]');
  const searchInput = root.querySelector('#catalog-search');
  const freeOnly = root.dataset.freeOnly === 'true';
  const expectedGroup = new URLSearchParams(location.search).get('group') || '';
  const expectedProductIds = (root.dataset.productIds || '').split(',').map((id) => id.trim()).filter(Boolean);
  let catalogProducts = null;
  let productTypeFamilies = [];
  const pageSize = 15;
  let currentPage = 1;

  const audiences = [
    ['business-builder', 'Business Builder'],
    ['family-niches-market', 'Family & Niches Market'],
    ['lifestyle-hobbyist', 'Lifestyle & Hobbyist'],
    ['digital-creators', 'Digital Creators'],
    ['specialists', 'Specialists'],
    ['love-relationships', 'Love & Relationships'],
    ['personal-growth', 'Personal Growth'],
    ['spirituality', 'Spirituality']
  ];

  const subcategoriesByAudience = {
    'business-builder': ['AFFILIATE MARKETING', 'BUSINESS & MONEY', 'FREELANCE', 'MARKETING', 'INTERNET MARKETING', 'ECOMMERCE'],
    'family-niches-market': ['ENTERTAINMENT', 'HOLIDAYS', 'PARENTING', 'PETS & ANIMALS'],
    'lifestyle-hobbyist': ['COOKING & RECIPES', 'MUSIC', 'DIET & COOKING', 'LIFESTYLE & TRAVEL', 'HOBBIES & FREE TIME', 'SPORTS & OUTDOORS', 'FASHION & BEAUTY'],
    'digital-creators': ['BLOGGING', 'SOCIAL MEDIA & NETWORKING', 'WRITING & PUBLISHING', 'SEO'],
    'specialists': ['PLR & PRINT ON DEMAND', 'INTERNET', 'LANGUAGE LEARNING', 'AUDIOBOOKS', 'TECHNOLOGY & LEARNING', 'CANVA PLANNERS'],
    'personal-growth': ['SELF IMPROVEMENT', 'HEALTH & FITNESS'],
    'love-relationships': [],
    'spirituality': []
  };
  const subcategories = [...new Set(Object.values(subcategoriesByAudience).flat())];
  const productLanguages = [['en', 'English'], ['fr', 'French']];
  const fashionBeautyProductIds = new Set([
    'etsy-4624836019', 'etsy-4624733718', 'etsy-4623813287', 'etsy-4623387359', 'etsy-4623375699',
    'beauty-business-templates-bundle-150', 'beauty-feed-method-30-day-workbook',
    'beauty-business-studio-complete-template-collection', 'beauty-academy-workbook-template-bundle',
    'beauty-instagram-kit-160-templates-fr-en'
  ]);

  const slug = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const searchNormalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const t = (value, replacements) => window.CDL_I18N ? window.CDL_I18N.t(value, replacements) : value;
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const localizedCardCopy = {
  "the-bible-explained-a-complete-guide-to-the-66-books": {
    "en": {
      "title": "The Bible Explained: A Complete Guide to the 66 Books",
      "shortDescription": "A complete guide to the Bible’s 66 books, from Genesis to Revelation."
    },
    "fr": {
      "title": "La Bible expliquée : guide complet des 66 livres",
      "shortDescription": "Un guide complet des 66 livres de la Bible, de la Genèse à l’Apocalypse."
    }
  },
  "walking-with-jesus-through-lent-46-day-devotional-ash-wednesday-resurrection-sunday": {
    "en": {
      "title": "Walking with Jesus Through Lent: A 46-Day Devotional",
      "shortDescription": "A gentle 46-day devotional journey from Ash Wednesday to Easter."
    },
    "fr": {
      "title": "Marcher avec Jésus pendant le Carême : dévotionnel de 46 jours",
      "shortDescription": "Un parcours de dévotion de 46 jours, du mercredi des Cendres à Pâques."
    }
  },
  "digitals-planners-journals-canva-templates": {
    "en": {
      "title": "Digital Planners & Journals (Canva Templates)",
      "shortDescription": "30+ planners and journals on prayer, gratitude and intentions."
    },
    "fr": {
      "title": "Planners et journaux numériques (modèles Canva)",
      "shortDescription": "Plus de 30 planners et journaux sur la prière, la gratitude et les intentions."
    }
  },
  "faceless-marketing-faceless-instagram-ebook-template": {
    "en": {
      "title": "Faceless Marketing & Instagram Guide",
      "shortDescription": "Build and grow a brand online without showing your face."
    },
    "fr": {
      "title": "Marketing sans visage : guide Instagram",
      "shortDescription": "Créez et développez une marque en ligne sans montrer votre visage."
    }
  },
  "marketing-sans-visage-faceless-instagram-ebook-template-fr": {
    "en": {
      "title": "Faceless Marketing & Instagram Guide",
      "shortDescription": "Create a brand, publish content and grow your audience anonymously."
    },
    "fr": {
      "title": "Marketing sans visage : guide Instagram",
      "shortDescription": "Créez une marque, publiez du contenu et développez votre audience anonymement."
    }
  },
  "the-art-of-the-first-date-masterclass-guide": {
    "en": {
      "title": "The Art of the First Date: A Masterclass Guide",
      "shortDescription": "A short guide for men: five first-date mistakes and what to do instead."
    },
    "fr": {
      "title": "L’art du premier rendez-vous : guide masterclass",
      "shortDescription": "Un guide court pour les hommes : cinq erreurs du premier rendez-vous et comment les éviter."
    }
  },
  "the-resonance-blueprint": {
    "en": {
      "title": "The Resonance Blueprint",
      "shortDescription": "A guide to physical intimacy for men in a relationship. For adults only."
    },
    "fr": {
      "title": "Le Blueprint de la résonance",
      "shortDescription": "Un guide de l’intimité physique pour les hommes en couple. Réservé aux adultes."
    }
  },
  "cdl-master-library-400000-digital-products": {
    "en": {
      "title": "CDL Master Library: 400,000+ Digital Products",
      "shortDescription": "A large digital resource library covering 25+ popular niches."
    },
    "fr": {
      "title": "Bibliothèque CDL : plus de 400 000 produits numériques",
      "shortDescription": "Une vaste bibliothèque de ressources numériques couvrant plus de 25 niches."
    }
  },
  "the-ultimate-junior-explorer-collection": {
    "en": {
      "title": "The Ultimate Junior Explorer Collection",
      "shortDescription": "A wide-ranging activity library for curious young learners."
    },
    "fr": {
      "title": "La collection ultime des jeunes explorateurs",
      "shortDescription": "Une grande bibliothèque d’activités pour les jeunes esprits curieux."
    }
  },
  "the-power-of-affirmative-prayer-complete-guide-co-creating-reality": {
    "en": {
      "title": "The Power of Affirmative Prayer: A Complete Guide",
      "shortDescription": "Ten chapters and a five-step practice to discover affirmative prayer."
    },
    "fr": {
      "title": "La puissance de la prière affirmative : guide complet",
      "shortDescription": "Dix chapitres et une pratique en cinq étapes pour découvrir la prière affirmative."
    }
  },
  "the-ai-marketing-edge-resources-report": {
    "en": {
      "title": "The AI Marketing Edge: Resources Report",
      "shortDescription": "50+ AI tools, platforms and learning resources for digital marketers."
    },
    "fr": {
      "title": "L’avantage du marketing par l’IA : rapport de ressources",
      "shortDescription": "Plus de 50 outils, plateformes et ressources d’apprentissage en IA pour le marketing."
    }
  },
  "the-ai-marketing-edge-bundle": {
    "en": {
      "title": "The AI Marketing Edge Bundle",
      "shortDescription": "A practical bundle to plan, improve and scale AI-powered marketing."
    },
    "fr": {
      "title": "Pack L’avantage du marketing par l’IA",
      "shortDescription": "Un pack pratique pour planifier et développer votre marketing avec l’IA."
    }
  },
  "the-thanksgiving-method": {
    "en": {
      "title": "The Thanksgiving Method",
      "shortDescription": "Plan a calmer, more intentional Thanksgiving with a practical hosting system."
    },
    "fr": {
      "title": "La méthode Thanksgiving",
      "shortDescription": "Organisez Thanksgiving avec plus de sérénité grâce à une méthode pratique."
    }
  },
  "vacation-planner-pro-digital-excel": {
    "en": {
      "title": "Vacation Planner Pro: Excel Travel Planner",
      "shortDescription": "Organize your itinerary, travel budget, packing list and trip checklist."
    },
    "fr": {
      "title": "Vacation Planner Pro : planificateur de voyage Excel",
      "shortDescription": "Organisez votre itinéraire, votre budget, vos bagages et votre liste de voyage."
    }
  },
  "instagram-b-roll-hooks-bonus": {
    "en": {
      "title": "Instagram Bonus: 100 B-Roll Ideas & 30 Hooks",
      "shortDescription": "A free content toolkit with hooks, captions, B-roll ideas and adaptable templates."
    },
    "fr": {
      "title": "Bonus Instagram : 100 idées B-roll et 30 accroches",
      "shortDescription": "Un kit gratuit avec accroches, légendes, idées de B-roll et modèles adaptables."
    }
  },
  "beauty-instagram-kit-160-templates-fr-en": {
    "en": {
      "title": "Beauty Instagram Kit: 160 Editable Templates (FR/EN)",
      "shortDescription": "160 editable Instagram templates in French and English for beauty brands."
    },
    "fr": {
      "title": "Kit Instagram Beauté : 160 modèles modifiables (FR/EN)",
      "shortDescription": "160 modèles Instagram modifiables en français et en anglais pour les marques beauté."
    }
  },
  "etsy-4633981573": {
    "en": {
      "title": "Christmas Sale Campaign Kit for Shops",
      "shortDescription": "Compare a holiday bundle with a discount, plan your campaign and review the margin."
    },
    "fr": {
      "title": "Kit de campagne de Noël pour boutique",
      "shortDescription": "Comparez coffret et remise, préparez votre campagne et évaluez votre marge."
    }
  },
  "etsy-4633927809": {
    "en": {
      "title": "Christmas Branding Kit for Candle Makers",
      "shortDescription": "Create a coordinated holiday identity and candle packaging in editable PPTX."
    },
    "fr": {
      "title": "Kit d’identité de Noël pour bougies",
      "shortDescription": "Créez une identité de Noël cohérente et des emballages de bougies en PPTX modifiable."
    }
  },
  "etsy-4633863816": {
    "en": {
      "title": "Christmas Business Marketing Kit for Shops",
      "shortDescription": "Plan a holiday offer and coordinate preorders, in-store pickup and campaign materials.",
      "subcategory": "HOLIDAYS"
    },
    "fr": {
      "title": "Kit marketing de Noël pour boutique",
      "shortDescription": "Préparez une offre de Noël, les précommandes, le retrait et vos supports de campagne.",
      "subcategory": "HOLIDAYS"
    }
  },
  "etsy-4467969354": {
    "en": {
      "title": "The Ultimate Digital Empire Vault: 400,000+ PLR Assets",
      "shortDescription": "A large library of digital products and assets across 25+ niches."
    },
    "fr": {
      "title": "La bibliothèque Digital Empire : plus de 400 000 ressources PLR",
      "shortDescription": "Une vaste bibliothèque de produits et ressources numériques dans plus de 25 niches."
    }
  },
  "etsy-4479266755": {
    "en": {
      "title": "Weekly Wellness Tracker: Printable Meal & Points Planner",
      "shortDescription": "Track meals, points, weekly goals and reflections in one printable planner."
    },
    "fr": {
      "title": "Suivi bien-être hebdomadaire : repas et points",
      "shortDescription": "Suivez repas, points, objectifs et bilans hebdomadaires dans un planner imprimable."
    }
  },
  "etsy-4626092201": {
    "en": {
      "title": "Business Idea & Startup Planning Kit",
      "shortDescription": "Guided worksheets for clarifying your vision, skills, ideas and first business concept."
    },
    "fr": {
      "title": "Kit de création d’entreprise : vision, compétences et idées",
      "shortDescription": "Des fiches guidées pour clarifier votre vision, vos compétences et votre projet."
    }
  },
  "etsy-4542956167": {
    "en": {
      "title": "Video Marketing Guide: Create Content That Converts",
      "shortDescription": "A practical guide to video strategy, storytelling, SEO and short-form content."
    },
    "fr": {
      "title": "Guide du marketing vidéo : créer des contenus qui convertissent",
      "shortDescription": "Un guide pratique sur la stratégie vidéo, le storytelling, le SEO et les formats courts."
    }
  },
  "etsy-4624836019": {
    "en": {
      "title": "Beauty Booking Policy Template & Client Guide",
      "shortDescription": "A polished salon welcome guide covering booking, cancellations and client care."
    },
    "fr": {
      "title": "Modèle de politique de réservation et guide clientèle beauté",
      "shortDescription": "Un guide professionnel sur les réservations, annulations et soins en institut."
    }
  },
  "etsy-4623813287": {
    "en": {
      "title": "Beauty Visual Identity Kit: 160 Editable Templates",
      "shortDescription": "160 coordinated templates for brand identity, Instagram posts and stories."
    },
    "fr": {
      "title": "Kit d’identité visuelle beauté : 160 modèles modifiables",
      "shortDescription": "160 modèles coordonnés pour votre identité de marque, vos posts et stories."
    }
  },
  "etsy-4467511386": {
    "en": {
      "title": "The Bible Explained: A Guide to All 66 Books",
      "shortDescription": "Explore the historical setting, structure and key themes of every book of the Bible."
    },
    "fr": {
      "title": "La Bible expliquée : guide des 66 livres",
      "shortDescription": "Découvrez le contexte, la structure et les thèmes essentiels des livres bibliques."
    }
  },
  "etsy-4623387359": {
    "en": {
      "title": "Beauty Studio Welcome Guide: Your First Visit",
      "shortDescription": "A gentle guide to choosing a treatment and knowing what to expect at your first visit."
    },
    "fr": {
      "title": "Guide de bienvenue en institut de beauté : votre première visite",
      "shortDescription": "Un guide pour choisir un soin et savoir à quoi vous attendre lors d’une première visite."
    }
  },
  "etsy-4623375699": {
    "en": {
      "title": "Beauty Salon Aftercare Cards: 10 Editable Templates",
      "shortDescription": "10 printable aftercare cards for lashes, brows, nails and facial treatments."
    },
    "fr": {
      "title": "Cartes après-soin beauté : 10 modèles modifiables",
      "shortDescription": "10 cartes imprimables pour les soins des cils, sourcils, ongles et du visage."
    }
  },
  "etsy-4555999487": {
    "en": {
      "title": "AI Prompt System for Church Leaders",
      "shortDescription": "A structured, theologically grounded prompt library for ministry teams."
    },
    "fr": {
      "title": "Système de prompts IA pour responsables d’Église",
      "shortDescription": "Une bibliothèque de prompts structurée et ancrée dans la théologie pour les équipes."
    }
  },
  "etsy-4555903023": {
    "en": {
      "title": "Bible Study SOP System & Ministry Handbook",
      "shortDescription": "A five-part operations system for Bible study teams, with practical templates."
    },
    "fr": {
      "title": "Système de procédures et manuel pour l’étude biblique",
      "shortDescription": "Un système opérationnel en cinq parties, accompagné de modèles pratiques."
    }
  },
  "etsy-4555877747": {
    "en": {
      "title": "The Bible, The Method, The Skill: A Three-Part Study System",
      "shortDescription": "A practical system for understanding, studying and applying Scripture."
    },
    "fr": {
      "title": "La Bible, la méthode, la compétence : système d’étude en trois volets",
      "shortDescription": "Une méthode pratique pour comprendre, étudier et mettre les Écritures en pratique."
    }
  },
  "etsy-4555880902": {
    "en": {
      "title": "Bible Study Toolkit: A Guide to the 66 Books",
      "shortDescription": "A visual overview and practical resources for studying and teaching the Bible."
    },
    "fr": {
      "title": "Kit d’étude biblique : guide des 66 livres",
      "shortDescription": "Un aperçu visuel et des outils pratiques pour étudier et enseigner la Bible."
    }
  },
  "etsy-4555870638": {
    "en": {
      "title": "Bible Study Operating System: 66-Book Checklist",
      "shortDescription": "A structured toolkit to track reading, deepen understanding and apply Scripture."
    },
    "fr": {
      "title": "Système d’étude biblique : checklist des 66 livres",
      "shortDescription": "Un kit structuré pour suivre vos lectures, approfondir et appliquer les Écritures."
    }
  },
  "etsy-4555854693": {
    "en": {
      "title": "Bible Study Cheat Sheet: A Guide to the 66 Books",
      "shortDescription": "A quick reference to the structure, themes and key ideas of all 66 books."
    },
    "fr": {
      "title": "Fiche mémo d’étude biblique : guide des 66 livres",
      "shortDescription": "Une référence rapide sur la structure, les thèmes et les idées des 66 livres."
    }
  },
  "etsy-4555858270": {
    "en": {
      "title": "Bible Reading Tracker Journal & Scripture Planner",
      "shortDescription": "A gentle, undated journal to follow your reading and reflections across the Bible."
    },
    "fr": {
      "title": "Journal de lecture biblique et planner des Écritures",
      "shortDescription": "Un journal non daté pour suivre vos lectures et réflexions bibliques en douceur."
    }
  },
  "etsy-4555850648": {
    "en": {
      "title": "Bible Study Workbook: A Guide to the 66 Books",
      "shortDescription": "A structured workbook with reading plans, exercises and self-assessment tools."
    },
    "fr": {
      "title": "Cahier d’étude biblique : guide des 66 livres",
      "shortDescription": "Un cahier structuré avec plans de lecture, exercices et outils d’autoévaluation."
    }
  },
  "etsy-4554772054": {
    "en": {
      "title": "The Scripture Compass: 66-Book Bible Workbook",
      "shortDescription": "A guided 12-week journey through the Bible with reflection and practical exercises."
    },
    "fr": {
      "title": "La boussole des Écritures : cahier sur les 66 livres",
      "shortDescription": "Un parcours guidé de 12 semaines avec réflexions et exercices pratiques."
    }
  }
};
  const asValues = (value) => Array.isArray(value) ? value : (value ? [value] : []);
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

  async function syncEtsyPrices(products) {
    const listingIds = [...new Set(products.map((product) => product?.etsyListingId).filter(Boolean))];
    if (!listingIds.length) return products;
    try {
      const query = listingIds.map((id) => `id=${encodeURIComponent(id)}`).join('&');
      const response = await fetch(`/api/etsy-prices?${query}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) return products;
      const { prices = {} } = await response.json();
      return products.map((product) => {
        const latest = prices[String(product?.etsyListingId)];
        return latest && Number.isFinite(Number(latest.amount)) && latest.currency
          ? { ...product, price: Number(latest.amount), currency: latest.currency }
          : product;
      });
    } catch {
      return products;
    }
  }

  function fillSelect(select, values, firstLabel) {
    if (!select) return;
    select.innerHTML = `<option value="">${escapeHtml(t(firstLabel))}</option>` + values.map((item) => {
      const value = typeof item === 'string' ? item : item[0];
      const label = t(typeof item === 'string' ? item : item[1]);
      return `<option value="${escapeHtml(slug(value))}">${escapeHtml(label)}</option>`;
    }).join('');
  }

  function fillProductTypeSelect() {
    if (!typeSelect) return;
    const groups = productTypeFamilies.map((family) => {
      const allFormats = `<option value="${escapeHtml(family.id)}">${escapeHtml(t(family.name))} — ${escapeHtml(t('All product types'))}</option>`;
      const options = family.types.map((type) => `<option value="${escapeHtml(type.id)}">${escapeHtml(t(type.name))}</option>`).join('');
      return `<optgroup label="${escapeHtml(t(family.name))}">${allFormats}${options}</optgroup>`;
    }).join('');
    typeSelect.innerHTML = `<option value="">${escapeHtml(t('All product types'))}</option>${groups}`;
  }

  fillSelect(audienceSelect, audiences, 'All audiences');
  const fillSubcategorySelect = (audienceId = '', selectedValue = '') => {
    if (!subcategorySelect) return;
    const groups = audienceId
      ? audiences.filter(([id]) => id === audienceId)
      : audiences;
    const options = groups.map(([id, label]) => {
      const values = subcategoriesByAudience[id] || [];
      if (!values.length) return '';
      const items = values.map((value) =>
        `<option value="${escapeHtml(slug(value))}">${escapeHtml(t(value))}</option>`
      ).join('');
      return `<optgroup label="${escapeHtml(t(label))}">${items}</optgroup>`;
    }).join('');
    subcategorySelect.innerHTML = `<option value="">${escapeHtml(t('All subcategories'))}</option>${options}`;
    if (selectedValue && [...subcategorySelect.options].some((option) => option.value === selectedValue)) {
      subcategorySelect.value = selectedValue;
    }
  };
  fillSubcategorySelect();
  fillSelect(languageSelect, productLanguages, 'All languages');

  function matches(product) {
    const searchTerm = searchNormalize(searchInput?.value);
    const localizedFields = Object.values(product.translations || {}).flatMap((translation) => [translation?.title, translation?.shortDescription, translation?.description]);
    const searchableText = searchNormalize([
      product.title, product.id, product.subcategory, product.productType,
      ...asValues(product.audiences || product.audience || product.marketSegments),
      ...asValues(product.productGroups || product.productGroup || product.group),
      product.shortDescription, product.description, ...localizedFields
    ].filter(Boolean).join(' '));
    const searchMatch = !searchTerm || searchableText.includes(searchTerm);
    const audienceValue = (product.audiences || product.audience || product.marketSegments || []);
    const audienceMatch = !audienceSelect?.value || asValues(audienceValue).some((value) => slug(value) === audienceSelect.value);
    const subcategoryMatch = !subcategorySelect?.value || slug(product.subcategory) === subcategorySelect.value;
    const selectedType = typeSelect?.value || '';
    const selectedFamily = productTypeFamilies.find((family) => family.id === selectedType);
    const typeMatch = !selectedType || (selectedFamily
      ? selectedFamily.types.some((type) => type.id === product.productType || asValues(product.productTypes).includes(type.id))
      : product.productType === selectedType || asValues(product.productTypes).includes(selectedType));
    const languageMatch = !languageSelect?.value || asValues(product.language).some((language) => slug(language) === languageSelect.value);
    const groups = asValues(product.productGroups || product.productGroup || product.group);
    const groupMatch = !expectedGroup || groups.some((group) => slug(group) === slug(expectedGroup));
    const freeMatch = !freeOnly || product.isFree === true;
    const productIdMatch = !expectedProductIds.length || expectedProductIds.includes(product.id);
    return searchMatch && audienceMatch && subcategoryMatch && typeMatch && languageMatch && groupMatch && freeMatch && productIdMatch;
  }

  const discountedPrice = window.CDB_STORE_LINKS.halfPrice;

  function card(product) {
    const locale = window.CDL_I18N?.language || 'en';
    const translation = { ...(product.translations?.[locale] || {}), ...(localizedCardCopy[product.id]?.[locale] || {}) };
    const rawTitle = translation.title || product.title || 'Untitled product';
    const title = escapeHtml(t(rawTitle));
    const coverPath = product.covers?.[window.CDL_I18N?.language] || product.cover;
    const cover = coverPath
      ? `<img class="catalog-card-cover" src="${escapeHtml(coverPath)}" alt="${escapeHtml(t('Cover of {title}', { title: rawTitle }))}" loading="lazy">`
      : '<div class="catalog-card-placeholder" aria-hidden="true">CDB</div>';
    const cardDescription = translation.shortDescription || translation.description || product.shortDescription || product.description;
    const description = cardDescription ? `<p>${escapeHtml(t(cardDescription))}</p>` : '';
    const displayAudience = Array.isArray(product.audience) ? product.audience[0] : product.audience;
    const category = t(translation.subcategory || product.subcategory || displayAudience || product.productGroup || '');
    const paidPrice = product.isFree !== true && product.price !== undefined && Number(product.price) > 0;
    const promoActive = (window.CDB_STORE_LINKS.isChristmasSale(product.id) || (window.CDB_SPIRITUALITY_SALE?.isActive() && window.CDB_SPIRITUALITY_SALE.appliesTo(product))) && paidPrice;
    const regularPrice = product.price !== undefined ? formatPrice(product.price, product.currency) : '';
    const price = product.isFree === true
      ? `<span class=\"catalog-card-price\">${escapeHtml(t('Free'))}</span>`
      : promoActive
        ? `<span class=\"catalog-card-price is-on-sale\"><del class=\"price-original\">${regularPrice}</del><strong class=\"price-sale\">${formatPrice(discountedPrice(product.price), product.currency)}</strong><span class=\"price-discount-badge\">-50%</span></span>`
        : regularPrice ? `<span class=\"catalog-card-price\">${regularPrice}</span>` : '';
    const favorite = paidPrice && product.availability !== 'out_of_stock'
      ? `<button type="button" class="store-heart catalog-heart" data-store-favorite="${escapeHtml(JSON.stringify({id:product.id,title:t(rawTitle),price:promoActive ? discountedPrice(product.price) : Number(product.price),regularPrice:Number(product.price),prices:product.prices,currency:product.currency,cover:coverPath || '',checkout:window.CDB_STORE_LINKS?.resolve(product,locale),checkouts:{fr:window.CDB_STORE_LINKS?.resolve(product,'fr'),en:window.CDB_STORE_LINKS?.resolve(product,'en')}}))}" aria-label="${locale === 'fr' ? 'Ajouter aux favoris' : 'Save to favorites'}">♡</button>` : '';
    return `<article class="catalog-card">${cover}${favorite}<div class="catalog-card-body">${category ? `<p class="catalog-card-category">${escapeHtml(category)}</p>` : ''}<h2>${title}</h2>${description}<div class="catalog-card-footer">${price || '<span></span>'}<a href="/product.html?id=${encodeURIComponent(product.id)}">${escapeHtml(t('View product'))} <span aria-hidden="true">↗</span></a></div></div></article>`;
  }

  const listId = (location.pathname.replace(/\/$/, '').split('/').pop() || 'shop').replace(/\.html$/, '').replace(/[^a-z0-9]+/gi, '_').toLowerCase().slice(0, 40);
  const measuredItem = (product) => {
    const locale = window.CDL_I18N?.language || 'en';
    const onSale = window.CDB_STORE_LINKS.isChristmasSale(product.id) || (window.CDB_SPIRITUALITY_SALE?.isActive() && window.CDB_SPIRITUALITY_SALE.appliesTo(product));
    const price = product.isFree === true ? 0 : Number(product.price);
    return { id: product.id, title: product.translations?.[locale]?.title || product.title, price: onSale && price > 0 ? discountedPrice(price) : price };
  };
  let shownItems = [], measuredList = '', listTimer;
  // Waits for the filters to settle, so typing a search counts one list and not one per letter.
  function measureList(items) {
    shownItems = items;
    clearTimeout(listTimer);
    listTimer = setTimeout(() => {
      const key = items.map((product) => product.id).join();
      if (!key || key === measuredList) return;
      measuredList = key;
      window.CDLMeasurement?.event('view_item_list', { item_list_id: listId, items: items.map(measuredItem) });
    }, 1000);
  }
  grid.addEventListener('click', (event) => {
    const id = new URL(event.target.closest('a[href^="/product.html?id="]')?.href || location.href).searchParams.get('id');
    const product = shownItems.find((item) => item.id === id);
    if (product) window.CDLMeasurement?.event('select_item', { item_list_id: listId, items: [measuredItem(product)] });
  });

  function render(products) {
    const matchesNow = products.filter((product) => product && product.status === 'published' && matches(product))
      // Some products have one price per language.
      .map((product) => ({ ...product, price: product.prices?.[window.CDL_I18N?.language || 'en'] ?? product.price }));
    const priceOf = (product) => {
      const price = Number(product.price);
      return Number.isFinite(price) ? price : Number.POSITIVE_INFINITY;
    };
    const dateOf = (product) => {
      const timestamp = Date.parse(product.publishedAt || product.createdAt || '');
      return Number.isFinite(timestamp) ? timestamp : 0;
    };
    if (!sortSelect && expectedProductIds.length) {
      const order = new Map(expectedProductIds.map((id, index) => [id, index]));
      matchesNow.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
    }
    switch (sortSelect?.value) {
      case 'price-asc':
        matchesNow.sort((a, b) => priceOf(a) - priceOf(b));
        break;
      case 'price-desc':
        matchesNow.sort((a, b) => priceOf(b) - priceOf(a));
        break;
      case 'title-asc':
        matchesNow.sort((a, b) => String(localizedCardCopy[a.id]?.[window.CDL_I18N?.language]?.title || a.translations?.[window.CDL_I18N?.language]?.title || a.title || '').localeCompare(String(localizedCardCopy[b.id]?.[window.CDL_I18N?.language]?.title || b.translations?.[window.CDL_I18N?.language]?.title || b.title || ''), window.CDL_I18N?.language === 'fr' ? 'fr' : 'en'));
        break;
      case 'title-desc':
        matchesNow.sort((a, b) => String(localizedCardCopy[b.id]?.[window.CDL_I18N?.language]?.title || b.translations?.[window.CDL_I18N?.language]?.title || b.title || '').localeCompare(String(localizedCardCopy[a.id]?.[window.CDL_I18N?.language]?.title || a.translations?.[window.CDL_I18N?.language]?.title || a.title || ''), window.CDL_I18N?.language === 'fr' ? 'fr' : 'en'));
        break;
      case 'newest':
        matchesNow.sort((a, b) => dateOf(b) - dateOf(a));
        break;
      case 'oldest':
        matchesNow.sort((a, b) => dateOf(a) - dateOf(b));
        break;
    }
    const pageCount = Math.ceil(matchesNow.length / pageSize);
    currentPage = Math.max(1, Math.min(currentPage, pageCount || 1));
    const pageItems = matchesNow.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    grid.innerHTML = pageItems.map(card).join('');
    measureList(pageItems);
    if (pagination) {
      pagination.hidden = pageCount <= 1;
      pagination.replaceChildren();
      if (pageCount > 1) {
        const language = window.CDL_I18N?.language || 'en';
        const previous = document.createElement('button');
        previous.type = 'button'; previous.textContent = language === 'fr' ? 'Précédent' : 'Previous';
        previous.disabled = currentPage === 1;
        previous.addEventListener('click', () => { currentPage -= 1; render(products); grid.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        const indicator = document.createElement('span');
        indicator.textContent = language === 'fr' ? `Page ${currentPage} sur ${pageCount}` : `Page ${currentPage} of ${pageCount}`;
        const next = document.createElement('button');
        next.type = 'button'; next.textContent = language === 'fr' ? 'Suivant' : 'Next';
        next.disabled = currentPage === pageCount;
        next.addEventListener('click', () => { currentPage += 1; render(products); grid.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        pagination.append(previous, indicator, next);
      }
    }
    if (matchesNow.length) {
      const countMessage = freeOnly
        ? (matchesNow.length === 1 ? '{count} free product found.' : '{count} free products found.')
        : (matchesNow.length === 1 ? '{count} product found.' : '{count} products found.');
      status.textContent = t(countMessage, { count: matchesNow.length });
    } else {
      status.textContent = t(freeOnly
        ? 'No free products are available yet. Check back soon.'
        : 'No products match these filters yet. Published products will appear here.');
    }
  }

  document.addEventListener('cdl:languagechange', () => {
    const selectedAudience = audienceSelect?.value || '';
    const selectedSubcategory = subcategorySelect?.value || '';
    const selectedType = typeSelect?.value || '';
    const selectedLanguage = languageSelect?.value || '';
    fillSelect(audienceSelect, audiences, 'All audiences');
    if (audienceSelect) audienceSelect.value = selectedAudience;
    fillSubcategorySelect(selectedAudience, selectedSubcategory);
    fillSelect(languageSelect, productLanguages, 'All languages');
    if (languageSelect) languageSelect.value = selectedLanguage;
    fillProductTypeSelect();
    if (typeSelect) typeSelect.value = selectedType;
    if (catalogProducts) render(catalogProducts);
  });

  async function init() {
    try {
      const [productsResponse, productTypesResponse, etsyResponse, payhipResponse, appleBooksResponse] = await Promise.all([
        fetch('/data/products.json', { headers: { Accept: 'application/json' } }),
        fetch('/data/product-types.json', { headers: { Accept: 'application/json' } }),
        fetch('/api/etsy-products', { headers: { Accept: 'application/json' } }).catch(() => null),
        fetch('/api/payhip-products', { headers: { Accept: 'application/json' } }).catch(() => null),
        root.hasAttribute('data-apple-books')
          ? fetch('/api/apple-books?catalog_version=20261213', { headers: { Accept: 'application/json' } }).catch(() => null)
          : null
      ]);
      if (!productsResponse.ok) throw new Error(`Product data returned ${productsResponse.status}`);
      if (!productTypesResponse.ok) throw new Error(`Product type data returned ${productTypesResponse.status}`);
      const [sourceProducts, families, etsyPayload, payhipPayload, appleBooksPayload] = await Promise.all([
        productsResponse.json(),
        productTypesResponse.json(),
        etsyResponse?.ok ? etsyResponse.json().catch(() => ({})) : Promise.resolve({}),
        payhipResponse?.ok ? payhipResponse.json().catch(() => ({})) : {},
        appleBooksResponse?.ok ? appleBooksResponse.json().catch(() => ({})) : {}
      ]);
      if (!Array.isArray(sourceProducts)) throw new Error('Product data must be a JSON array');
      if (!Array.isArray(families)) throw new Error('Product type data must be a JSON array');
      const knownListingIds = new Set(sourceProducts.flatMap((product) => [
        ...asValues(product?.etsyListingId).map(String),
        ...asValues(product?.aliasIds).map((id) => String(id).match(/^etsy-(\d+)$/)?.[1]).filter(Boolean)
      ]).filter(Boolean));
      const importedProducts = (Array.isArray(etsyPayload.products) ? etsyPayload.products : [])
        .filter((product) => !knownListingIds.has(String(product?.etsyListingId || '')));
      const payhipKeyFromUrl = (value) => {
        const url = String(value || '');
        return url.match(/\/b\/([a-z0-9]{4,32})(?:[/?#]|$)/i)?.[1]
          || url.match(/[?&]link=([a-z0-9]{4,32})(?:&|$)/i)?.[1]
          || '';
      };
      const knownPayhipKeys = new Set(sourceProducts.map((product) => String(product?.payhipProductKey || payhipKeyFromUrl(product?.purchaseUrl))).filter(Boolean));
      const importedPayhip = (Array.isArray(payhipPayload.products) ? payhipPayload.products : [])
        .filter((product) => !knownPayhipKeys.has(String(product?.payhipProductKey || '')));
      const uniqueProducts = (items) => {
        const seenIdentities = new Set();
        const seenLocalizedTitles = new Set();
        return items.filter((product) => {
          // Some products have one link per language.
          const link = typeof product?.purchaseUrl === 'object' ? Object.values(product.purchaseUrl || {})[0] : product?.purchaseUrl;
          const listingId = String(product?.etsyListingId || product?.id?.match(/^etsy-(\d+)$/)?.[1] || '');
          const payhipKey = String(product?.payhipProductKey || payhipKeyFromUrl(link) || '');
          const externalIdentity = listingId ? `etsy:${listingId}`
            : payhipKey ? `payhip:${payhipKey}`
              : link ? `url:${String(link).trim().replace(/\?.*$/, '').replace(/#.*$/, '').replace(/\/$/, '').toLowerCase()}`
                : '';
          const title = String(product?.title || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
          const languages = (Array.isArray(product?.language) ? product.language : [product?.language])
            .filter(Boolean).map((language) => String(language).toLowerCase().slice(0, 2));
          const titleKeys = title ? (languages.length ? languages : ['unknown']).map((language) => `title:${language}:${title}`) : [];
          if ((externalIdentity && seenIdentities.has(externalIdentity)) || titleKeys.some((key) => seenLocalizedTitles.has(key))) return false;
          if (externalIdentity) seenIdentities.add(externalIdentity);
          titleKeys.forEach((key) => seenLocalizedTitles.add(key));
          return true;
        });
      };
      const appleBookIdFromUrl = (value) => String(value || '')
        .match(/^https:\/\/books\.apple\.com\/[^/]+\/book\/(?:[^/?#]+\/)?id(\d+)(?:[/?#]|$)/i)?.[1];
      const knownAppleBookIds = new Set(sourceProducts.flatMap((product) => {
        const { purchaseUrl } = product || {};
        const urls = typeof purchaseUrl === 'object' && purchaseUrl ? Object.values(purchaseUrl) : [purchaseUrl];
        return urls.map(appleBookIdFromUrl).filter(Boolean);
      }));
      const importedAppleBooks = (Array.isArray(appleBooksPayload.products) ? appleBooksPayload.products : [])
        .filter((product) => {
          const purchaseUrl = product?.purchaseUrl;
          const urls = typeof purchaseUrl === 'object' && purchaseUrl ? Object.values(purchaseUrl) : [purchaseUrl];
          const editionIds = [String(product?.appleBooksId || ''), ...asValues(product?.aliasIds)
            .map((id) => String(id).match(/^apple-books-(\d+)$/)?.[1]).filter(Boolean)];
          const hasMatchingEdition = urls.some((url) => editionIds.includes(appleBookIdFromUrl(url)));
          return hasMatchingEdition && !editionIds.some((id) => knownAppleBookIds.has(id));
        });

      const normalizedProducts = uniqueProducts([...sourceProducts, ...importedProducts, ...importedPayhip]).concat(importedAppleBooks).map((product) => {
        const listingId = String(product?.etsyListingId || '');
        if (!fashionBeautyProductIds.has(String(product?.id || '')) && !fashionBeautyProductIds.has(`etsy-${listingId}`)) return product;
        const translations = { ...(product.translations || {}) };
        for (const language of ['en', 'fr']) {
          translations[language] = { ...(translations[language] || {}), subcategory: language === 'fr' ? 'MODE ET BEAUTÉ' : 'FASHION & BEAUTY' };
        }
        return { ...product, audience: 'Lifestyle & Hobbyist', subcategory: 'FASHION & BEAUTY', translations };
      });
      const products = await syncEtsyPrices(normalizedProducts.map((product) => {
        if (product.id === 'the-bible-explained-a-complete-guide-to-the-66-books') {
          return { ...product, audience: ['Personal Growth', 'Spirituality'], subcategory: null };
        }
        return product;
      }));
      catalogProducts = products;
      productTypeFamilies = families;

      fillProductTypeSelect();

      const params = new URLSearchParams(location.search);
      if (audienceSelect && params.has('audience')) audienceSelect.value = slug(params.get('audience'));
      if (subcategorySelect && params.has('subcategory')) fillSubcategorySelect(audienceSelect?.value || '', slug(params.get('subcategory')));
      if (typeSelect && params.has('type')) typeSelect.value = slug(params.get('type'));
      if (languageSelect && params.has('language')) languageSelect.value = slug(params.get('language'));

      audienceSelect?.addEventListener('change', () => {
        currentPage = 1;
        fillSubcategorySelect(audienceSelect.value);
        render(products);
      });
      [subcategorySelect, typeSelect, languageSelect, sortSelect].forEach((select) => select?.addEventListener('change', () => { currentPage = 1; render(products); }));
      searchInput?.addEventListener('input', () => { currentPage = 1; render(products); });
      clearButton?.addEventListener('click', () => {
        currentPage = 1;
        [audienceSelect, typeSelect, languageSelect].forEach((select) => { if (select) select.value = ''; });
        if (searchInput) searchInput.value = '';
        fillSubcategorySelect();
        if (sortSelect) sortSelect.value = 'newest';
        render(products);
      });
      render(products);
    } catch (error) {
      console.error('Unable to load the product catalogue:', error);
      status.textContent = t('The product catalogue could not be loaded. Please try again later.');
      grid.innerHTML = '';
    }
  }

  init();
})();
