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
- Icône de l'application : symbole blanc sur carré mauve uni (`public/icon-*.png`, `apple-touch-icon.png`).

## Couleurs : blanc et mauve

Le blanc structure l'écran ; le mauve attire le regard sur le temps disponible et la prochaine action.

| Nom | Couleur | Classe Tailwind | Usage |
|---|---|---|---|
| Blanc | `#FFFFFF` | `white` | fond principal (page, cartes) |
| Brume | `#F6F0FC` | `indigo-50` | fond des cartes d'accent, sélection |
| Lilas | `#DEC8F7` | `indigo-200` | repères et tracés |
| Mauve | `#7942BC` | `indigo-600` | logo, boutons, élément actif |
| Mauve foncé | `#65359F` | `indigo-700` | survol et appui des boutons |
| Prune | `#301C45` | `zinc-900` / `indigo-950` | titres et texte ; surfaces en mode sombre |
| Texte secondaire | `#6B567E` | `zinc-500` | sous-titres, légendes |
| Filets | `#E9DDF5` | `zinc-200` | bordures, séparateurs |

`indigo` et `zinc` sont redéfinis dans `tailwind.config.js` : les classes existantes suivent la charte.
Contrastes : prune sur blanc 15,2:1 · blanc sur mauve 6,3:1 · mauve sur brume 5,7:1. Sur lilas, écrire en prune.
Couleurs d'état conservées : vert (événements, compte à rebours Time-Out), ambre (attention), rouge (erreur).

## Typographie : DM Sans

Deux graisses, Regular 400 et Bold 700 (fichiers dans `src/assets/fonts/`, licence SIL OFL 1.1).
Tailles de référence (maquette 390 px) : durée 49 px · titre 32 · section 22 · tâche 19 · texte 16 · détail 14.

## Interface

- Une action par carte : nommer la tâche, préciser sa durée, montrer le temps qui restera libre.
- Bouton principal : texte en gras, mauve ; rayon des boutons et champs 12 px (`rounded-lg`), cartes 19 px (`rounded-xl`).
- Pictogrammes : 24 px, trait de 2 px, bouts arrondis (lucide-react suit ces règles).
