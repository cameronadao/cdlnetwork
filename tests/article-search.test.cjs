const test = require('node:test');
const assert = require('node:assert/strict');
const { matches, normalize } = require('../js/article-search.js');

const article = {
  title: { fr: 'Créer un site vitrine', en: 'Create a showcase website' },
  summary: { fr: 'Une méthode pour les indépendants', en: 'A guide for freelancers' },
  category: { fr: 'Création web', en: 'Web design' }
};

test('French searches ignore accents, case and punctuation', () => {
  assert.equal(matches(article, 'CREER site', 'fr'), true);
  assert.equal(matches(article, 'independants, vitrine', 'fr'), true);
  assert.equal(normalize('Cœur & méthode'), 'coeur methode');
});

test('English search uses the selected language and matches every word', () => {
  assert.equal(matches(article, 'website design', 'en'), true);
  assert.equal(matches(article, 'website missing', 'en'), false);
  assert.equal(matches(article, 'vitrine', 'en'), false);
  assert.equal(matches(article, 'freelance', 'en', 'For Business Builder'), true);
  assert.equal(matches(article, '', 'fr'), true);
});
