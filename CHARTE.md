# Time-out — Charte graphique v2

« Du temps pour la suite. » Source : `Time-out-Charte.pdf` et `Time-out-Identite.zip` (logo, icônes, pictogrammes,
maquettes, DM Sans), dans le dossier du projet et dans `charte graphique/`.
Mise en œuvre : `tailwind.config.js` (jetons), `src/fonts.js` (police), `src/index.css` (fond, titres),
`src/components/Logo.jsx` (symbole), `src/components/ui.jsx` (boutons, champs, cartes), `public/` (icônes de l'application).

## Logo

Cadran ouvert (le temps), trois marches (les étapes) et un point (l'objectif).
- Logo complet à partir de 100 px de large ; en dessous, symbole seul (24 px minimum).
- Marge libre autour du logo : au moins le diamètre du point.
- Sur fond mauve : version blanche. Pas d'effet ajouté, proportions et lettrage « Time-out » conservés.
- Icône de l'application : symbole blanc sur carré violet `#5B4CE6` (`public/icon-*.png`, `apple-touch-icon.png`).

## Couleurs : couleurs de base (charte v1)

À la demande, l'application garde ses couleurs d'origine ; le blanc et mauve de la charte v2 n'est pas appliqué.

| Rôle | Couleur | Classe Tailwind | Usage |
|---|---|---|---|
| Primaire | `#5B4CE6` | `indigo-600` | boutons, élément actif, logo, icônes |
| Primaire foncé | `#4839C8` | `indigo-700` | survol et appui |
| Primaire doux | `#F1EFFD` | `indigo-50` | fonds d'accent, sélection |
| Texte | `#111827` | `zinc-900` | titres et texte ; surfaces en mode sombre |
| Texte secondaire | `#6B7280` | `zinc-500` | légendes |
| Filets | `#E3E6EE` | `zinc-200` | bordures |
| Fond clair | `#F8F9FC` | `zinc-50` | fond de page |
| Fond sombre | `#0F1117` | `zinc-950` | fond de page en mode sombre |

Couleurs d'état : vert `#10B981` (événements, compte à rebours Time-Out), ambre `#F59E0B`, bleu `#3B82F6`, rouge (erreur).
Couleurs de la charte v2, pour mémoire : mauve `#7942BC`, prune `#301C45`, brume `#F6F0FC`, lilas `#DEC8F7`.

## Typographie : DM Sans

Deux graisses, Regular 400 et Bold 700 (fichiers dans `src/assets/fonts/`, licence SIL OFL 1.1).
Tailles de référence (maquette 390 px) : durée 49 px · titre 32 · section 22 · tâche 19 · texte 16 · détail 14.

## Interface

- Une action par carte : nommer la tâche, préciser sa durée, montrer le temps qui restera libre.
- Bouton principal : texte en gras, violet ; rayon des boutons et champs 12 px (`rounded-lg`), cartes 19 px (`rounded-xl`).
- Pictogrammes : 24 px, trait de 2 px, bouts arrondis (lucide-react suit ces règles).
