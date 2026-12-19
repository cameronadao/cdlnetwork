# CDB Workspace · design system et conventions d’interface

Référence pour faire évoluer l’interface de CDB Workspace (`workspace.html`) sans perdre en cohérence.
Pile inchangée : HTML, CSS et JavaScript sans framework, Netlify Functions, Netlify Blobs.

## Fichiers

| Fichier | Rôle |
|---|---|
| `css/workspace-ui.css` | Design tokens et composants partagés. Chargé après les styles historiques de `workspace.html`, qu’il harmonise sans les réécrire. |
| `js/workspace-ui.js` | Gestes, sélection intelligente, menus contextuels, notifications. Aucune requête réseau. |
| `js/data-management.js` | Règles d’affichage des actions (`CDBData`), confirmations et corbeille. Les règles sont appliquées par le serveur. |
| `js/workspace.js` | Écrans du CRM (tableau de bord, dossiers, relances…). |

Ordre de chargement obligatoire : `workspace-ui.js`, `data-management.js`, `prospection.js`, `signatures.js`, `workspace.js`.

## Design tokens (`:root` dans `css/workspace-ui.css`)

- **Couleurs** : `--c-bg`, `--c-surface` (2, 3), `--c-text` (2, 3), `--c-border` (strong), `--c-primary` (noir CDB), `--c-accent` (doré, décoratif uniquement : contraste insuffisant pour du texte), sémantiques `--c-success|info|warning|danger` et leurs variantes `-soft`, `--c-focus`.
- **Typographie** : `--f-body` (DM Sans), `--f-display` (Manrope), tailles `--fs-xs` (12) à `--fs-2xl`, graisses `--fw-*`, interlignages `--lh-*`. Chiffres tabulaires pour montants, compteurs et dates.
- **Espacements** : échelle 4 px, `--s-1` (4) à `--s-7` (48).
- **Formes et ombres** : `--r-sm|md|lg|pill`, `--sh-1|2|3`.
- **Tailles** : `--h-control` (40), `--h-touch` (44, cibles tactiles), `--nav-w`, `--row-action` (largeur d’un bouton révélé par swipe).
- **Mouvement** : `--t-fast` (120 ms), `--t-base` (200 ms), `--ease`. `prefers-reduced-motion` neutralise animations et transitions.
- **Superpositions** : `--z-sticky` < `--z-dock` < `--z-bar` < `--z-menu` < `--z-toast`.
- **Points de rupture** : mobile ≤ 750 px (barre inférieure), tablette 751–1099 px (navigation groupée horizontale), desktop ≥ 1100 px (barre latérale).

Mode sombre : non livré. Les tokens le préparent, mais une partie des styles historiques code encore ses couleurs en dur ; un mode sombre partiel serait incohérent.

## Composants

- **Boutons** : principal (noir), secondaire `.alt`, destructif `.trash`. Les actions destructives restent rouges partout (menu, swipe, barre groupée).
- **Badges** : `.badge` + `.ok | .info | .danger | .muted`. Toujours un libellé, jamais la couleur seule.
- **Ligne de liste** (`CDBUI.list`) : `.gRow > .gFace > .gCheck + .gBody + .gMore`. `.gBody` est un vrai bouton (clavier, lecteur d’écran) ; `.gMore` (⋯) porte un libellé accessible.
- **Barre d’actions groupées** `.gBar` : visible uniquement en mode sélection. Sur desktop, intégrée à l’en-tête de la liste ; sur mobile, fixée au-dessus de la barre inférieure (zones de sécurité iOS respectées).
- **Menu contextuel** `.gMenu` : à côté du pointeur sur desktop, feuille d’actions `.gSheet` sur mobile. Flèches haut et bas, Échap, retour du focus.
- **Notification** `#notice.gToast` (`say(message, {tone, undo})`) : `success`, `info`, `warn`, `error`. Les erreurs restent affichées jusqu’à fermeture, les autres disparaissent après lecture. Bouton « Annuler » pour les opérations réversibles.
- **État vide** `.gEmpty` : un titre, une explication, une action principale seulement si elle est utile.
- **Cartes d’intégration** `.integration` : nom, rôle, statut « Configuré » ou « À configurer ». « Connecté » n’est jamais affiché sans vérification réelle.

## Gestes et interactions (`CDBUI.list`)

| Interaction | Comportement |
|---|---|
| Appui ou clic | Ouvre la fiche (ou bascule la sélection en mode sélection) |
| Swipe vers la gauche | Révèle les actions de gestion (Archiver, Supprimer, Reporter…) |
| Swipe vers la droite | Révèle les actions rapides (Dupliquer, Consulter, Restaurer, Faite) |
| Appui long (450 ms) | Active la sélection multiple et sélectionne l’élément |
| ⋯ ou clic droit | Menu contextuel (inclut « Sélectionner ») |
| Échap | Ferme le menu, la ligne ouverte ou quitte la sélection |
| Cmd/Ctrl + A | En mode sélection, sélectionne les éléments affichés (hors champs de saisie) |

Paramètres (`CDBUI.T`) : appui long 450 ms ; tolérance 10 px ; détection horizontale 12 px ; révélation à 25 % de la largeur de la ligne (ou 60 % du panneau d’actions) ; animation 200 ms. Une seule ligne ouverte à la fois.

Règles de sécurité :
- Un swipe ne fait que **révéler** des boutons. Il n’exécute jamais rien, même complet.
- Les actions passent par les fonctions existantes (`dmAct`, `api`) et gardent leurs confirmations, y compris la saisie de `SUPPRIMER` pour une suppression définitive.
- Aucune requête n’est émise pendant un swipe, un appui long, une sélection ou l’ouverture d’un menu.
- Les actions rapides (vers la droite) ne sont jamais destructives : c’est vérifié par `tests/workspace-ui.test.mjs`.
- Les gestes tactiles ne s’activent pas à la souris : sur desktop, le menu et le clic droit les remplacent, et la sélection de texte reste possible.

## Sélection intelligente

- Aucune case à cocher par défaut, aucun espace réservé, aucune barre permanente.
- Le mode sélection est actif tant qu’au moins un élément est sélectionné.
- Seuls les éléments affichés peuvent être sélectionnés. Une sélection est automatiquement réduite aux éléments visibles après un filtre.
- Après une action groupée, les éléments en échec ou bloqués restent sélectionnés pour être traités autrement (par exemple archivés plutôt que supprimés). Si tout réussit, la sélection se ferme.
- Le mode sélection est quitté au changement d’onglet.

Écrans concernés : Dossiers, Prospection (prospects et entreprises), Corbeille. Relances : gestes et menu, sans sélection multiple.

## Accessibilité (contrôles réellement effectués)

- Navigation au clavier : lignes et ⋯ focalisables, focus visible (`:focus-visible`), menus pilotables aux flèches, Échap.
- Alternatives aux gestes : chaque action d’un swipe ou d’un appui long existe aussi dans le menu ⋯ et au clic droit.
- `aria-current="page"` sur l’onglet actif, `aria-pressed` sur les lignes en mode sélection, compteur de sélection annoncé (`aria-live`).
- Cibles tactiles d’au moins 44 px sur mobile.
- Pas de débordement horizontal vérifié à 320, 390, 430, 768, 1024, 1280, 1440 et 1920 px sur les 13 onglets, avec des données fictives.
- Non effectué : audit WCAG 2.2 complet, tests avec VoiceOver, TalkBack ou NVDA.

## Ajouter une liste interactive

```js
const ctl=CDBUI.list({root,bar,label:'Dossier',selection:new Set(),
 open:key=>…,                                   // appui simple
 actions:key=>({menu:[…],start:[…],end:[…]}),   // [libellé, fonction, 'trash'|'primary']
 bulk:(keys,ui)=>{ui.button('Archiver',()=>dmAct('archive',items(keys),after))}})
ctl.reset();for(const x of rows){const body=ctl.row(root,key(x),label(x));/* remplir body */}ctl.done()
```

Une fonction de `bulk` renvoie le résultat de `dmAct` (`{done, remaining}`), ou `false` si l’action est annulée.
