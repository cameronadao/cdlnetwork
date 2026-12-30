# CDB Workspace · Finance · Audit du 20 décembre 2026

**Version de revue, sans mise en ligne.** Base GitHub vérifiée sur main, commit 8944f97. Les modifications locales du tableau Analyse commerciale sont incluses. Aucun règlement, envoi de document, changement de configuration distante, ni migration de données.

## Audit

Le CRM utilise la fonction Netlify cdb-sales et le magasin privé cdb-sales-v1 en cohérence forte. Les dossiers, les PDF des devis et contrats et les enveloppes SignWell sont conservés dans des entrées séparées. La session du propriétaire, le contrôle d’origine, les références de dossier, les révisions, les tarifs et les calculs des remises ont été réutilisés.

Dans la base de départ, la fonction de paiement réel renvoie 403. La facturation test ne doit jamais servir de preuve. Le suivi des tâches contrôlait la livraison des livrables sans vérifier l’argent encaissé. La transition directe vers Terminé était également possible. Ces contrôles sont maintenant appliqués côté serveur pour les modifications du projet, les livrables, la clôture et l’activation ou le renouvellement des abonnements. Le CRM ne peut pas empêcher un transfert manuel de fichiers hors de ses écrans.

Le webhook Stripe de la boutique contrôle sa signature et traite les produits numériques. Aucun changement de ce circuit. Aucun rapprochement automatique Stripe ou Revolut pour les prestations. Aucune configuration de webhook CRM vérifiée. Le lien ou le statut de la simulation ne compte jamais dans les règlements. Les mouvements doivent être attestés sur relevé, avec une référence stable et unique. Pour une future connexion, vérifier la signature du corps brut, le compte, le mode réel, la devise et la référence de facture, puis rapprocher l’identifiant du paiement avec les saisies manuelles avant tout import. Les événements bancaires et les références métier doivent rester distincts.

La seule définition SQL suivie dans le dépôt, supabase/orders.sql, concerne la boutique. Elle active la RLS sur public.orders, révoque les droits de public, anon et authenticated et accorde les droits à service_role. Les requêtes sur le catalogue distant ont expiré et le service a indiqué une mise en veille. L’état réel, les autres tables et les politiques de production restent à contrôler. Aucune migration Supabase.

## Parcours et contrôles

1. Choisir 100 % à la double signature, ou 50 % à la double signature puis le reste à la finalisation. Les prévisions commerciales à 30, 60 et 90 jours sont des horizons de signature, jamais des échéances de facture.
2. Dans Finance, rapprocher un dossier signé, son devis et son contrat CRM. Le serveur lit l’enveloppe SignWell réelle terminée si les deux références y figurent. Sinon le propriétaire doit attester et référencer les deux signatures. Aucune reconnaissance automatique du contenu de la preuve manuelle.
3. Vérifier le brouillon, le soumettre à validation, puis confirmer l’émission. L’aperçu ne consomme aucun numéro. Le PDF émis est figé et relu avec contrôle d’empreinte. Une confirmation séparée enregistre un envoi déjà effectué hors CRM. Elle ne transmet aucun message. Les événements CRM et les messages Slack avec clé de dédoublonnage restent internes.
4. Confirmer les mouvements constatés. Un versement partiel reste insuffisant pour démarrer tant que le seuil contractuel n’est pas atteint. Les frais réduisent le montant net reçu et non le montant payé. Une contestation ouverte suspend les autorisations. Un remboursement réduit le montant acquis.
5. Confirmer la finalisation. Dans le parcours 50/50, la facture finale reprend les lignes, la remise et la référence de la facture d’acompte et déduit l’acompte. Le registre ne compte que la seconde tranche. La livraison exige le paiement intégral et la finalisation. Un avoir corrige la facturation, sans créer de remboursement. Par prudence tout avoir émis bloque le projet en attente de rapprochement. La reprise après une correction contractuelle exige encore une procédure dédiée.
6. Les filtres portent sur les dates de signature, émission et transaction respectives. Les soldes sont les soldes actuels des factures sélectionnées. Un encaissement ultérieur peut donc solder une facture d’une période antérieure. Le panier moyen est basé sur les contrats rapprochés. La ventilation utilise la prestation principale du dossier. Exports CSV, XLSX et ZIP des PDF émis. Aucune vente boutique incluse.

## Stockage et limites

- finance/v1/ledger conserve les instantanés, les compteurs annuels, les opérations et le journal. Un seul enregistrement conditionnel par version publie la numérotation et le document ensemble. Les trois types de facture partagent FAC. Les séries AVR, PV et BL sont distinctes. Confirmer le bien-fondé et la continuité de la série des avoirs avant activation. Les nouvelles références DEV et CTR utilisent des compteurs séparés, sans renommer les documents existants. Une création commerciale interrompue peut réserver un numéro DEV ou CTR.
- Les PDF sont stockés sous finance/pdf par empreinte. La fiche du dossier est réservée avant publication du registre. Les écritures ne constituent pas une transaction distribuée. Un conflit peut laisser un PDF orphelin et une fiche verrouillée. Recharger et contrôler le journal avant de réessayer. Ne jamais substituer une nouvelle référence bancaire pour forcer un doublon. Le verrou est applicatif et ne protège pas contre un administrateur du stockage.
- Capacité maximale du registre fixée à 3,5 Mo. Prévoir des alertes, sauvegardes, restauration testée et un stockage transactionnel durable avant extension. Préserver le registre global, les compteurs, les PDF et les preuves ensemble. Aucun retour arrière par suppression de numéro.
- Périmètre limité aux prestations ponctuelles EUR compatibles avec le profil du modèle. La devise est unique. Contrats récurrents, commissions, anciens règlements et anciennes modalités hors 50/100 nécessitent un rapprochement spécifique. Les dossiers sans rapprochement resteront bloqués. Ne pas déployer sur les dossiers actifs sans plan de reprise. Les justificatifs sont des références et non des pièces jointes. Aucun envoi automatique ni notification Slack réelle.

## Vérifications françaises avant activation

Le modèle existant indique Cameron ADAO EI, SIREN 989 337 092, SIRET 989 337 092 00013, une adresse à Savigny-sur-Orge et la franchise de TVA. Ces éléments ne sont pas certifiés. Comparer à l’attestation RNE ou Sirene, confirmer le régime réel, l’article de TVA applicable à la date d’émission et les éventuelles mentions d’immatriculation et d’assurance. Vérifier les coordonnées de facturation, la date effective du versement ou de la prestation, les bons de commande, l’escompte, les pénalités et les conditions propres au client. Les 40 € de recouvrement ne figurent que pour les professionnels. Faire valider le calendrier d’émission en cas de paiement intégral avant exécution, les mentions fiscales et les avoirs. Le modèle ne gère pas la TVA collectée ni les cas transfrontaliers.

Pour les entreprises concernées, réception électronique depuis le 1er septembre 2026 et émission et e-reporting pour les PME et microentreprises à partir du 1er septembre 2027. Confirmer le champ applicable, sélectionner une plateforme agréée, organiser les flux et les statuts. Le PDF seul ne fournit pas ces fonctions. Organiser la conservation des pièces comptables pendant dix ans et les preuves d’intégrité.

Sources officielles consultées

- https://entreprendre.service-public.gouv.fr/vosdroits/F31808
- https://www.economie.gouv.fr/entreprises/gerer-son-entreprise-au-quotidien/gerer-sa-comptabilite-et-ses-demarches/mentions-obligatoires-dune-facture-tout-savoir
- https://bofip.impots.gouv.fr/bofip/142-PGP.html
- https://www.impots.gouv.fr/professionnel/questions/partir-de-quand-suis-je-concerne-par-la-reforme-de-la-facturation

## Paramètres de facturation vérifiés dans la branche

Le titulaire a confirmé le 20 décembre 2026 son identité, son adresse et les identifiants figurant dans legal-notice.html. Cette déclaration est distincte du contrôle administratif. Les contrôles de longueur, de chiffres et de rattachement SIRET au SIREN sont positifs. Ils ne prouvent ni le statut actif ni la TVA. Aucun retour exploitable des registres publics pour établir la situation individuelle. Demander l’extrait RNE actualisé et le régime fiscal actuel avant de confirmer le profil.

Le paramètre serveur CDB_FINANCE_CONFIG reste désactivé par défaut. Les contrôles indépendants portent sur le SIRET du modèle, identityVerified, franchise293B, seriesVerified, eInvoicingChecked, noEarlyDiscount et enabled. Aucun escompte pour paiement anticipé par défaut depuis le 20 décembre 2026. La valeur explicite false de noEarlyDiscount suspend l’émission pour révision des conditions. Les remises commerciales restent indépendantes. Les anciennes chaînes de texte libre payment, discount et penalty n’autorisent plus l’émission. Ne pas activer ce profil en cas de TVA collectée. La branche ne modifie aucun paramètre distant.

La mention de franchise suit le régime confirmé avec référence à l’article 293 B du CGI jusqu’au 31 décembre 2026, puis à l’article L. 233-3 du CIBS à partir du 1er janvier 2027 (ordonnance n° 2026-671 du 27 juillet 2026, qui reporte l’échéance du 1er septembre). Référence reprise de Bpifrance Création, à confirmer sur Légifrance ou par un comptable. Si la situation est inconnue, le PDF indique que la TVA reste à confirmer. Les factures professionnelles utilisent par défaut le taux de refinancement de la BCE majoré de dix points, sous réserve de cohérence avec les clauses négociées. Les particuliers ne reçoivent ni cette clause ni l’indemnité forfaitaire. Les nouveaux documents distinguent date d’émission et échéance contractuelle. Une émission tardive ne reporte pas la date de règlement.

- https://www.impots.gouv.fr/professionnel/questions/je-suis-micro-entrepreneur-ou-la-tete-dune-micro-entreprise-ai-je-des
- https://entreprendre.service-public.gouv.fr/vosdroits/F23211

## Fichiers et essais

- workspace.html, css/workspace-ui.css, js/workspace.js, js/sales-cycle.js, js/analytics.js, js/finance.js et js/finance-export.js pour les vues et exports.
- netlify/functions/cdb-sales.mjs et netlify/functions/_shared/finance.mjs, finance-policy.mjs, finance-legal.mjs, data-management.mjs et signatures.mjs pour l’API, les contrôles, le stockage et les PDF.
- tests/analytics.test.mjs, tests/finance-api.test.mjs, tests/finance-legal.test.mjs et tests/finance.test.mjs pour les contrôles complémentaires.

Commande de test locale : node --test tests/*.test.mjs

181 tests réussis, sans appel bancaire réel. Cas couverts dont 100 %, 50/50, centime impair, remises, émission concurrente, doublons, clôture, avoir, contestation, remboursement, simulation, authentification, prévisualisation et PDF figé. Six PDF fictifs contrôlés avec pdfinfo. Extraction de la facture finale et vérification de la structure ZIP/XML du XLSX. Recette visuelle sur navigateur et iPhone, contrôle dans Excel, tests des services réels, validation comptable et reprise historique encore nécessaires.

## Rapprochement assisté des prestations

Dans Finance, choisir Stripe, Virement Revolut ou Lien Revolut puis un relevé CSV homogène. Le fichier reste en mémoire locale, avec un maximum de 2 Mo et 2 000 mouvements. Colonnes du modèle à renseigner dans l’ordre souhaité : ID, Date, Facture, Montant, Frais, Currency, Status. Dates AAAA-MM-JJ ou JJ/MM/AAAA, EUR, montants bruts et frais positifs ou nuls en euros sans séparateur de milliers. Utiliser uniquement des relevés réels, le statut Succeeded pour Stripe ou Completed pour Revolut. Adapter les colonnes si nécessaire. Ne jamais substituer la date de création à la date d’encaissement.

La comparaison est indicative. Elle ne vérifie pas l’authenticité du fichier. Vérifier le mouvement sur le relevé original. Seule la ligne validée individuellement est transmise au registre, sous réserve de configuration active. Après actualisation, comparer à nouveau le relevé pour traiter les autres lignes. Les tests incluent 5 contrôles complémentaires depuis la première version du profil fiscal, pour un total de 185 tests.

## Préparation de la bascule en lecture seule

État de la branche après 189 tests locaux réussis. Aucun dossier réel migré. La consultation du diagnostic et son export CSV ne valident aucun règlement. Le contrôle de reprise porte sur les métadonnées des fiches chargées, archives incluses, hors corbeille et tests. Il ne valide ni le contenu des PDF ni les relevés. Un compteur nul ne vaut pas autorisation de mise en service.

1. Avant mise en ligne, conserver la référence du déploiement précédent et vérifier la capacité de restaurer ensemble dossiers, registre, compteurs, justificatifs et PDF. Tester cette restauration sur une copie isolée.
2. Maintenir enabled et reconciliationVerified désactivés. L’absence de configuration doit laisser les écritures financières bloquées. Attention, même dans ce mode, les contrôles de démarrage et livraison s’appliquent aux dossiers existants. Prévoir une fenêtre sans livraison et ne pas basculer sans procédure de reprise des dossiers actifs.
3. En environnement isolé, comparer les fiches et contrats aux relevés et aux factures antérieures. Dans Finance, ouvrir Contrôle de reprise puis exporter la liste des exceptions. Ne jamais refacturer un dossier historique ni transformer une simulation en paiement. Vérifier les dates, les séries déjà employées et les contrats récurrents séparément. La migration des anciennes écritures reste à organiser.
4. Après validation de la reprise seulement, le paramètre serveur reconciliationVerified peut être confirmé. Il ne remplace ni les autres contrôles ni l’autorisation explicite du propriétaire. Ne pas activer la facturation tant que le régime de TVA reste incertain.
5. Contrôler après bascule la lecture des dossiers, les filtres et les aperçus sans émission. En cas d’écart, suspendre les écritures, conserver une copie du registre et rapprocher les événements. Ne pas rétablir une ancienne version dépourvue des verrous sans suspendre également les livraisons.

## Sauvegarde locale et exercice de restauration

Le script scripts/crm-backup.mjs est indépendant du site. Il ne contient aucun appel d’écriture distante. La commande capture lit les deux magasins Netlify du site indiqué et vérifie leurs versions avant et après lecture. Planifier une période sans modification. Ce contrôle ne remplace pas un instantané transactionnel. Le script charge la copie en mémoire et vise des volumes modestes.

Le périmètre comprend les dossiers, les documents et leurs corbeilles, les archives SignWell déjà présentes, les traces d’envoi, les compteurs, le registre Finance, les objectifs, les listes de prospection et leur historique. Les sessions, paramètres d’intégration, secrets, données de la boutique et pièces conservées uniquement chez un prestataire externe restent hors périmètre. Les fiches et documents peuvent eux-mêmes contenir des données confidentielles.

1. Préparer hors dépôt une destination privée et une clé aléatoire indépendante de 32 octets représentée par 64 caractères hexadécimaux. Garder la clé dans un coffre distinct, sans la saisir dans le chat, dans Git ou dans les arguments de commande.
2. Sur un poste autorisé, injecter CDB_BACKUP_KEY, NETLIFY_SITE_ID et NETLIFY_AUTH_TOKEN dans l’environnement du processus. Vérifier le site et restreindre les accès à la lecture. Ne pas utiliser le répertoire publié.
3. Depuis la racine du dépôt, exécuter `node scripts/crm-backup.mjs capture /chemin/prive/copie-unique.cdb`. Le script refuse l’écrasement. Une exécution en erreur ne valide aucune sauvegarde.
4. Sur une machine isolée disposant des dépendances du projet et de la clé seule, exécuter `node scripts/crm-backup.mjs verify /chemin/prive/copie-unique.cdb`. Les enregistrements sont restaurés en mémoire et vérifiés sans contacter Netlify. Comparer les volumes au relevé de départ et vérifier les derniers numéros. Le résumé affiche des nombres d’entrées, pas des données clients.
5. Conserver une copie chiffrée indépendante avec contrôle d’accès, rotation et vérifications périodiques. Ne jamais écraser le registre en service avec une copie antérieure. La restauration distante et le rapprochement des écritures postérieures exigent un plan séparé et une validation préalable.

Essais sur deux magasins fictifs, avec PDF du générateur et copie chiffrée temporaire. Contrôle du déchiffrement, de la restauration en mémoire, des liens, des compteurs et des droits de livraison. Vérification du refus de doublons, de données manquantes, de clé erronée et de modification concurrente. Aucun contrôle de sauvegarde réelle effectué.

## Contrôle de mise en service du 21 décembre 2026

Les cinq exemples UBL fictifs de la PR 69 ont passé la validation du bac à sable. Le journal de production se synchronise à l’ouverture du panneau Finance puis toutes les cinq minutes quand il est visible. Un événement de transmission ne valide aucun paiement.

En l’absence de CDB_FINANCE_CONFIG, les écritures restent bloquées. Vérifier le registre, les séries FAC et AVR et les dossiers avant toute activation. Le dépôt électronique exige en plus CDB_PDP_SEND réglé sur enabled en production, une facture émise, un contrôle UBL valide, la saisie de la référence et une confirmation explicite. En cas de dépôt incertain, consulter SUPER PDP et rapprocher la référence avant toute nouvelle tentative.
