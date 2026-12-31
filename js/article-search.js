/* Shared, accent-insensitive search for the article catalogue. */
(() => {
  const normalize = value => String(value || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const localized = (value, language) => typeof value === 'string' ? value : (value?.[language] || '');
  function matches(article, query, language, audienceLabel = '') {
    const terms = normalize(query).split(' ').filter(Boolean);
    if (!terms.length) return true;
    const fields = [article.title, article.summary, article.category, article.seoTitle,
      article.metaDescription, article.keywords].map(value => Array.isArray(value)
      ? value.join(' ') : localized(value, language));
    const haystack = normalize([...fields, audienceLabel].join(' '));
    return terms.every(term => haystack.includes(term));
  }
  const search = { normalize, matches };
  if (typeof module !== 'undefined' && module.exports) module.exports = search;
  if (typeof window !== 'undefined') window.CDBArticleSearch = search;
})();
