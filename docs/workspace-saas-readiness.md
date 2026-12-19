# CDB Workspace · préparation à la commercialisation

État au 19 décembre 2026, après les PR « gestion des données » (#56) et « expérience premium ».
CDB Workspace reste aujourd’hui un **outil mono-entreprise**, celui de CDB Projects. Il n’est **pas prêt** à accueillir plusieurs entreprises : l’isolation des données et des accès n’existe pas.

## Maturité par domaine

| Domaine | Statut | Constat |
|---|---|---|
| Qualité de l’interface | Partiellement opérationnel | Tokens, navigation groupée, listes cohérentes. Certains écrans (fiche dossier, devis, signatures) gardent des styles historiques. |
| Expérience utilisateur | Partiellement opérationnel | Gestes, sélection, annulation, états vides sur les listes principales. Formulaires longs (fiche dossier) non refondus. |
| Cohérence graphique | Partiellement opérationnel | Couleurs codées en dur restantes dans `workspace.html`. |
| Responsive | Opérationnel | Vérifié de 320 à 1920 px, sans débordement. Pas de test sur appareil réel. |
| Accessibilité | Partiellement opérationnel | Clavier, focus, alternatives aux gestes. Pas d’audit WCAG complet ni de test avec un lecteur d’écran. |
| Performance | Non vérifié | Mesures locales seulement (serveur fictif). Pas de Lighthouse en production. |
| Maintenabilité | Partiellement opérationnel | Modules partagés et 101 tests. `workspace.js` reste un fichier monolithique d’environ 1 000 lignes. |
| Sécurité | Partiellement opérationnel | Session par code, contrôle d’origine, CSP stricte, verrous financiers. Un seul compte, sans rôles. |
| Personnalisation | À développer | Nom, logo, coordonnées et modèles de documents codés pour CDB Projects. |
| Internationalisation | À développer | Interface en français uniquement, libellés dans le code. Documents FR et EN pour les clients. |
| Isolation des données | À développer | Stockages Netlify Blobs globaux (`cdb-sales-v1`, `cdb-prospects-v1`), aucun espace de travail. |
| Gestion des utilisateurs | À développer | Un accès unique (code envoyé à la boîte du studio). |
| Permissions | À développer | Aucun rôle. |
| Facturation SaaS | À développer | Stripe sert aux clients de CDB, pas à un abonnement. |
| Documentation | Partiellement opérationnel | Design system, conventions et politique de conservation documentés. Pas de guide utilisateur. |
| Onboarding | À développer | États vides indicatifs seulement. |
| Sauvegarde et récupération | Partiellement opérationnel | Corbeille et restauration. Pas de sauvegarde externe ni d’export complet. |
| Export et portabilité | À développer | Import CSV des prospects, pas d’export global. |
| Protection des données | Partiellement opérationnel | Conservation configurable, purge manuelle, historique sans données personnelles. Pas de registre RGPD ni de procédure d’accès ou d’effacement. |

## Éléments propres à CDB Projects (à rendre configurables)

- Nom « CDB Projects » et logo (`/assets/images/logo.png`) dans l’en-tête et les PDF.
- Boîte de contact et objets des e-mails (`CDB Projects — Devis`).
- Prestations, sources, prochaines actions et livrables prédéfinis (`presets` dans `js/workspace.js`).
- Pondérations de la prévision, étapes du pipeline, barème de qualification.
- Références de documents (`DEV-`, `CTR-`), mentions légales et modèles de devis et contrats.
- Formulaires Fillout et redirections (`_redirects`).

## Ce qui est déjà préparé, et ce qui ne l’est pas

- **Préparé** : tokens CSS centralisés (couleur principale, rayons, typographie, densité), composants partagés, actions et protections centralisées côté serveur.
- **Non implémenté** : choix du logo, du nom, de la couleur, de la langue, de la devise ou du fuseau horaire. Ces réglages demandent un stockage par espace de travail.

## Feuille de route proposée (non engagée)

1. **Fondations** : découper `workspace.js` en modules par écran ; migrer les couleurs codées en dur vers les tokens ; ajouter un mode sombre complet.
2. **Configuration d’espace** : un document `settings/workspace` (nom, logo, couleur, devise, fuseau, préréglages), lu par l’interface et la génération de PDF.
3. **Comptes et rôles** : utilisateurs nominatifs, invitations, rôles (propriétaire, commercial, lecture), journal d’activité par utilisateur.
4. **Isolation** : préfixer chaque clé Blobs par espace de travail (`ws/<id>/…`) avec migration non destructive, contrôlée par des tests d’isolation.
5. **Portabilité et conformité** : export complet (JSON et CSV), procédure d’effacement RGPD, sauvegardes externes.
6. **Abonnements** : facturation Stripe distincte de celle des clients, limites d’usage, période d’essai.
7. **Onboarding** : assistant de configuration, données d’exemple isolées, guide intégré.

Chaque étape demande une validation explicite. Les étapes 3 à 6 impliquent l’authentification et le stockage : elles sont hors du périmètre des missions d’interface.
