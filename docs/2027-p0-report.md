# Rapport 2027 · P0 · Aperçu uniquement

Les identifiants ci-dessous servent au suivi de ce lot. Aucun document distinct contenant les identifiants du plan intégral n’était présent dans le dépôt inspecté. Les fonctions existantes sont conservées. Aucune modification de prix, transaction réelle ou publication en production n’a été effectuée.

## P0-01 · Paiement et livraison

- **Fichiers** `netlify/functions/_shared/commerce.mjs`, `create-checkout-session.mjs`, `order-download.mjs`, `stripe-webhook.mjs`, `js/checkout.js`.
- **Constat** Le paiement direct, la validation serveur, les liens privés Supabase et le webhook existaient déjà. Les fonctions directes pouvaient être appelées depuis un aperçu si les variables étaient disponibles.
- **Correction** Blocage des fonctions de paiement, de livraison et de webhook dans les aperçus et les environnements explicitement non productifs. Le comportement de production et les prix sont conservés.
- **Tests** Requêtes locales aux trois fonctions, refus attendu sans appel externe. Les liens de paiement de plateformes tierces restent des liens externes existants.
- **Reste** Vérifier les liens externes et faire une recette Stripe en mode test sur un environnement isolé, avec stockage et e-mails de test. Vérifier la configuration des variables et les événements Stripe en production avant mise en ligne. Aucun paiement réel lancé.

## P0-02 · Consentement et mesure

- **Fichiers** `js/cookie-consent.js`, `js/checkout.js`, `js/product-detail.js`, `js/project-inquiry-confirmed.js`.
- **Constat** Le gestionnaire de consentement et GTM existaient. Une date de consentement invalide ou future pouvait être acceptée. Le suivi d’achat spécialisé existait déjà.
- **Correction** Rejet des dates invalides ou futures, désactivation des balises sur les domaines d’aperçu, événements limités à des identifiants et sources autorisés après consentement. Les événements ne contiennent pas de coordonnées.
- **Tests** Suite existante de consentement et de vérification des achats, contrôle syntaxique. Les événements `cdb_view_item`, `cdb_begin_checkout` et `cdb_generate_lead` sont des événements de couche de données.
- **Reste** Vérifier dans le conteneur GTM les déclencheurs et leur correspondance GA4, notamment l’absence de doublons et de données personnelles. Le contenu du conteneur n’a pas été modifié. Le suivi d’achat existant reste limité à son périmètre actuel.

## P0-03 · Routes et langues

- **Fichiers** `scripts/locale-routes.mjs`, `scripts/build-localized-routes.mjs`, `scripts/write-url-matrix.mjs`, `js/i18n.js`, `js/product-detail.js`, `js/article-detail.js`, `netlify.toml`, `.gitignore`.
- **Constat** Les URL historiques utilisent des fichiers HTML et des paramètres de langue. Le catalogue peut également provenir de sources externes.
- **Correction** Génération de destinations statiques `/fr/…/` et `/en/…/`, avec identifiants produits conservés. Bascule de langue vers la page correspondante et conservation des paramètres de campagne. La matrice figure dans `docs/2027-url-matrix.md`. Les anciennes URL restent accessibles. Aucune nouvelle redirection permanente.
- **Tests** Génération, unicité et présence de chaque destination, contrôles des identifiants et des liens de langue dans le HTML.
- **Reste** Compléter les routes des produits externes absents du catalogue local et relire les traductions éditoriales non couvertes par le dictionnaire. Tester les routes en ligne avant toute redirection.

## P0-04 · Canonical, hreflang et sitemap

- **Fichiers** `scripts/build-localized-routes.mjs`, `js/i18n.js`, `js/article-detail.js`.
- **Constat** Les balises et le sitemap reposaient sur les URL historiques.
- **Correction** Canonical et alternatives réciproques générés pour les routes disponibles. Le sitemap garde les entrées historiques sans destination vérifiée.
- **Tests** Analyse XML et vérification des balises et entrées pour chaque route générée.
- **Reste** Vérifier les réponses HTTP et les éventuelles erreurs de couverture dans Search Console après validation de l’aperçu. Examiner les entrées historiques conservées avant migration complète.

## P0-05 · Formulaires et CRM

- **Fichiers** `netlify/functions/submission-created.mjs`, `netlify/functions/_shared/netlify-inquiry.mjs`, `index.html`, `e-commerce.html`, `prestations.html`.
- **Constat** Les formulaires Fillout et leur intégration CRM existaient. Les demandes Netlify du site n’étaient pas reliées à ce pipeline.
- **Correction** Enregistrement des soumissions Netlify vérifiées dans le stockage CRM existant, avec identifiant stable, filtrage du formulaire et du piège antispam. Les liens Fillout restent inchangés. L’écriture est réservée au déploiement publié en production.
- **Tests** Normalisation, rejet des données invalides et stabilité des identifiants en local.
- **Reste** Vérifier après validation les réglages de détection des formulaires Netlify et la réception d’une soumission de test autorisée. Aucune soumission réelle envoyée pendant ce lot.

## P0-06 · Vidéo de notre histoire

- **Fichiers** `notre-histoire.html`, `js/story-video.js`, `assets/videos/cdb-notre-histoire-en-mobile.mp4`, `assets/videos/cdb-notre-histoire-en-web.mp4`.
- **Constat** La page anglaise utilisait la vidéo française.
- **Correction** Vidéo anglaise verticale sur mobile et horizontale sur ordinateur. La vidéo française reste inchangée. Le lecteur conserve la lecture automatique et le repli sans son lorsque le navigateur l’impose.
- **Tests** Formats et dimensions des fichiers contrôlés, présence des sources dans la page générée, syntaxe JavaScript vérifiée.
- **Reste** Vérifier la lecture et le plein écran sur les appareils cibles. Les navigateurs peuvent demander un geste pour activer le son ou le plein écran.

## P0-07 · Livraison de l’aperçu

- **Fichiers** `netlify.toml`, `tests/2027-p0.test.mjs`, scripts de génération et ce rapport.
- **Correction** La compilation prépare un répertoire public dédié. Les fichiers de configuration et les fonctions restent hors du répertoire publié. L’identité visuelle et les polices existantes sont conservées.
- **Tests** Suite Node existante et nouveaux tests du lot, compilation et validation du sitemap. Aucun appel de paiement réel.
- **Reste** Contrôler le Deploy Preview, les journaux de compilation, la navigation mobile et les intégrations externes en environnement de test. La mise en production nécessite une validation explicite et une fusion séparée.
