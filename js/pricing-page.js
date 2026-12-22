(() => {
  const applyLanguage = () => {
    const language = window.CDL_I18N?.language || document.documentElement.lang || navigator.language || 'en';
    const current = String(language).toLowerCase().startsWith('fr') ? 'fr' : 'en';
    // Localized routes already carry their own title and description.
    const builtSeo = document.documentElement.dataset.cdbSeo;
    if (!builtSeo) document.title = current === 'fr' ? 'Tarifs | CDB Projects' : 'Pricing | CDB Projects';
    const description = document.querySelector('meta[name="description"]');
    if (description && !builtSeo) description.content = current === 'fr'
      ? 'Découvrez les tarifs des services web, du contenu IA, du développement commercial et des forfaits CDB Projects.'
      : 'Explore CDB Projects rates for web design, AI content creation, maintenance, sales development and packages.';
    document.querySelectorAll('[data-pricing-language]').forEach((section) => {
      section.hidden = section.dataset.pricingLanguage !== current;
    });
  };
  applyLanguage();
  document.addEventListener('cdl:languagechange', applyLanguage);
})();
