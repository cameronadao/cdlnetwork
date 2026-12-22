# Rapport 2027 · Fondations du site

État au 22 décembre 2026, branche `audit-2027/fondations`. Ce rapport couvre le site et ses fonctions. Aucun prix modifié, aucun paiement réel, aucune mise en production.

## Contrôles effectués

- 260 tests automatiques réussis.
- 209 pages rendues en 375 et 1280 pixels dans Chrome : une seule langue et un seul titre principal par page, aucun débordement, aucune image locale manquante, aucune erreur JavaScript.
- Aperçu Netlify : redirections, conservation des paramètres de campagne, 404, formulaires et en-têtes contrôlés par requêtes HTTP.
- Refus des cookies contrôlé sur le site en ligne : aucun traceur Google, Clarity ou Meta chargé. L’acceptation et le retrait restent à tester.

## Choix d’architecture

Le plan proposait le français à la racine. Les adresses `/fr/…/` et `/en/…/` étaient déjà en ligne et présentes dans le sitemap : elles sont conservées pour éviter une seconde migration. La liste complète est dans `docs/2027-url-matrix.md`.

## Fichiers principaux

| Sujet | Fichiers |
| --- | --- |
| Livraison | `netlify/functions/stripe-webhook.mjs`, `order-download.mjs`, `_shared/commerce.mjs`, `js/order-confirmation.js`, `js/store-links.js` |
| Routes et référencement | `scripts/build-localized-routes.mjs`, `scripts/locale-routes.mjs`, `scripts/article-html.mjs`, `netlify/_shared/product-seo.mjs`, `js/i18n.js`, `_redirects` |
| Demandes | `netlify/functions/submission-created.mjs`, `_shared/netlify-inquiry.mjs`, `contact.html` |
| Tests | `tests/2027-foundations.test.mjs` |

## TECH

| ID | État | Fait | Reste |
| --- | --- | --- | --- |
| TECH-01 | Vérifié | Branche audit-2027/fondations, PR 101, aperçu Netlify | Retour arrière : republier le déploiement précédent dans Netlify |
| TECH-02 | Vérifié | Routes, fonctions, liens et stockage relus ; matrice des URL générée | Refaire l'inventaire des comptes externes |
| TECH-03 | Vérifié | Commandes fermées aux visiteurs, fichiers payants privés, adresses internes en 404 | Test client A / client B du CRM avec de vrais comptes |
| TECH-04 | À faire | Le paiement répond en ligne, donc il est configuré | Comparer les noms des variables production / test dans Netlify |
| TECH-05 | Vérifié | HTTPS, www, 404 et en-têtes contrôlés ; aperçus non indexés | La politique de sécurité du contenu reste en observation |
| TECH-06 | Corrigé, à mettre en ligne | E-mail d'alerte si une commande payée n'est pas livrée | Provoquer un incident en mode test |
| TECH-07 | À faire | Procédure écrite | Faire un test de restauration |

## PAY

| ID | État | Fait | Reste |
| --- | --- | --- | --- |
| PAY-01 | Vérifié | Liens actifs, prix et fichiers rapprochés ; fichiers présents | Retirer les liens de paiement qui ne servent plus |
| PAY-02 | Vérifié | The Resonance Blueprint et Art of First Date : prix, titre et fichier cohérents | Achat en mode test |
| PAY-03 | Vérifié | Prix et produit décidés par le serveur ; produit inconnu refusé | — |
| PAY-04 | Vérifié | Signature et doublons couverts par les tests | Achat complet en mode test Stripe |
| PAY-05 | Corrigé, à mettre en ligne | Échec puis reprise testés ; alerte au propriétaire | Achat complet en mode test Stripe |
| PAY-06 | Corrigé, à mettre en ligne | Page FR/EN, adresse masquée, référence retirée de l'URL | Contrôle avec une commande de test |
| PAY-07 | À faire | Paiement différé, doublon, échec, remboursement et langue couverts par les tests automatiques | Refus, annulation, code promo et téléchargement mobile en mode test Stripe |
| PAY-08 | Corrigé, à mettre en ligne | Commande remboursée : téléchargement refusé | Choisir la règle de remboursement avec le juriste |
| PAY-09 | Corrigé, à mettre en ligne | E-mail de livraison FR/EN avec lien de renouvellement | Recevoir un test dans Gmail et Zoho |

## DATA

| ID | État | Fait | Reste |
| --- | --- | --- | --- |
| DATA-03 | Vérifié | Refus testé sur le site en ligne : aucun traceur Google, Clarity ou Meta chargé | Tester acceptation et retrait. Trustpilot, Kit et Cal.com chargent même après un refus : à examiner |
| DATA-04 | À faire | Événements présents dans le code, achat envoyé par le serveur | Contrôle DebugView dans GA4 |
| DATA-05 | À faire | Demande confirmée suivie après consentement | qualify_lead et close_convert_lead depuis le CRM |
| DATA-06 | À faire | Campagnes conservées après redirection | Suivre une campagne jusqu'au paiement et au dossier |
| DATA-07 | Préparé, à valider | Convention et onglet Campagnes | — |
| DATA-09 | Vérifié | Refus testé en ligne : ni Meta, ni Clarity, ni Google | Vérifier conversions et doublons dans Meta et GTM après acceptation |

## SEO

| ID | État | Fait | Reste |
| --- | --- | --- | --- |
| SEO-01 | Vérifié | /fr/…/ et /en/…/ conservés, car déjà en ligne : différent de la proposition du plan | — |
| SEO-02 | Corrigé, à mettre en ligne | Langue fixée par l'adresse, une seule langue dans le HTML ; 209 pages contrôlées | — |
| SEO-03 | Corrigé, à mettre en ligne | Anciennes adresses avec langue redirigées en 301, campagnes conservées ; vérifié sur l'aperçu | Refaire le contrôle après mise en ligne |
| SEO-04 | Corrigé, à mettre en ligne | /pricing redirigé, /contact créé | — |
| SEO-05 | Corrigé, à mettre en ligne | Canoniques, langues et cartes sociales alignées | Inspecter 5 à 10 adresses dans Search Console |
| SEO-06 | Corrigé, à mettre en ligne | Fiches redirigées vers leur adresse finale ; produit absent ou inconnu en 404 | — |
| SEO-07 | Corrigé, à mettre en ligne | 209 adresses finales, aucune rompue | Renvoyer le sitemap après mise en ligne |
| SEO-08 | Corrigé, à mettre en ligne | Un titre principal par page, titres et descriptions en place | Deux pages refonte et deux pages maintenance traitent le même sujet : choisir la principale |
| SEO-09 | Corrigé, à mettre en ligne | Aucune image sans attribut alt | Essai avec un lecteur d'écran |
| SEO-10 | Corrigé, à mettre en ligne | Organisation, fil d'Ariane, produit, offre et article ; aucun avis inventé | Rich Results Test après mise en ligne |
| SEO-11 | Corrigé, à mettre en ligne | Aucun lien interne rompu ; liens directs vers les adresses finales | Ajouter 3 à 5 liens contextuels aux prochains articles |
| SEO-12 | À faire | — | Search Console après mise en ligne |
| SEO-13 | À faire | — | Mesurer PageSpeed en ligne, avant et après |
| SEO-14 | Différé | — | Après validation commerciale |

## GEO

| ID | État | Fait | Reste |
| --- | --- | --- | --- |
| GEO-01 | Corrigé, à mettre en ligne | Profils officiels et ancien nom ajoutés aux données de marque ; fiche identité écrite | Aligner les profils, surtout Facebook |
| GEO-02 | Corrigé, à mettre en ligne | Texte des articles présent sans JavaScript | Appliquer le modèle aux prochains articles |
| GEO-03 | Préparé, à valider | 12 sujets, dont 4 mises à jour | Écrire les deux articles de janvier |
| GEO-05 | Vérifié | robots.txt relu, pages publiques accessibles | Décider du cas des robots d'entraînement |
| GEO-06 | Préparé, à valider | Dix questions fixes | Premier relevé en janvier |
| GEO-07 | Différé | — | Seulement si la demande existe |

## UX

| ID | État | Fait | Reste |
| --- | --- | --- | --- |
| UX-01 | Corrigé, à mettre en ligne | Titre, sous-titre et deux boutons du plan | Le film passe avant le titre : décider de l'ordre |
| UX-02 | Vérifié | Trois piliers, prestations, preuves et produits déjà présents | — |
| UX-03 | Corrigé, à mettre en ligne | Menu et recherche existants ; liens du menu mobile éclaircis, ils étaient presque illisibles | — |
| UX-04 | À faire | Pages existantes | Compléter durée, prérequis et exclusions par prestation |
| UX-05 | Vérifié | Prix de départ affichés conformes au plan | Comparer PDF et CRM ; harmoniser les mentions HT |
| UX-06 | À faire | — | Choisir deux démonstrations étiquetées |
| UX-07 | Corrigé, à mettre en ligne | Boutons devis, audit, partenariat et support actifs dans la bonne langue | — |
| UX-08 | Corrigé, à mettre en ligne | Pied de page relié à la page contact | Lien X absent ; Facebook à l'ancien nom |
| UX-09 | Corrigé, à mettre en ligne | 209 pages rendues en 375 et 1280 px dans Chrome : aucun débordement ni erreur ; contraste du menu mobile corrigé | iPhone, Safari, Firefox et clavier |
| UX-10 | Différé | — | Cinq personnes cibles |

## CRM

| ID | État | Fait | Reste |
| --- | --- | --- | --- |
| CRM-01 | Vérifié | CDB Workspace reste la référence | Vérifier les connexions Zoho, Cal.com et Apollo |
| CRM-02 | À faire | Les 13 formulaires s’ouvrent | Envoyer une soumission de test par formulaire et vérifier le dossier |
| CRM-03 | Corrigé, à mettre en ligne | Contrôle des champs, contact déjà connu signalé | Deux soumissions de test |
| CRM-04 | Vérifié | Étapes et statut de paiement séparés | Donner une prochaine action à chaque dossier |
| CRM-05 | Corrigé, à mettre en ligne | Alerte et échéance de 24 h pour les demandes du site | Test avec une vraie demande |
| CRM-06 | À faire | — | Réservation de test, puis annulation |
| CRM-07 | Vérifié | Devis, contrats et factures existants | Validation fiscale avant usage |
| CRM-08 | Préparé, à valider | Procédures 3 et 4 | Simuler un dossier complet |
| CRM-09 | Préparé, à valider | Procédure 8 et réponses FR/EN | Traiter une demande de test |
| CRM-10 | Différé | — | Pas de nouvelle automatisation sans besoin mesuré |
