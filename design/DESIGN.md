# Design system Prixy

**L'idée : l'étiquette de prix du marché.** Jaune franc, encre sombre, gros chiffres. Aperçu : ouvrir [`apercu.html`](apercu.html). Valeurs : [`tokens.css`](tokens.css).

## Nom et ton

Prixy, avec une majuscule dans un texte ; le logo est en minuscules. On tutoie, on écrit court, on dit ce qui se passe : « 9 prix convertis », « En pause ici ». Pas de jargon financier.

## Logo

Une pièce coupée en deux et décalée : une moitié pour la devise du site, une pour la tienne. Ensemble, elles forment un P.

- `icon.svg` partout où le fond est inconnu ; `mark-*.svg` sur un aplat de la palette.
- `logo-ink.svg` sur fond clair, `logo-paper.svg` sur fond sombre.
- Marge libre autour : au moins le quart de la hauteur de l'icône. Taille minimale : 16 px.
- Ne pas recolorer, incliner, ni ressouder les deux moitiés.

Tous les fichiers sortent de `scripts/build-logo.mjs`. Pour changer le dessin, modifier ce script.

## Couleurs

| Nom | Valeur | Rôle |
| --- | --- | --- |
| Jonquille | `#FFD02E` | L'étiquette, l'icône, le haut de la popup |
| Encre | `#17211D` | Texte, logo, fond du thème sombre |
| Papier | `#F7F8F3` | Fond du thème clair |
| Sapin | `#1F7A5C` | Actif (menthe `#7FD6B2` sur fond sombre) |
| Tomate | `#C93A22` | Erreur (`#FF8A73` sur fond sombre) |

Deux règles :
1. **Le jaune veut dire « prix converti »** ou « Prixy ». Jamais un simple décor, jamais un bouton secondaire.
2. Sur jaune, le texte est toujours encre. Jamais de texte jaune sur fond clair.

## Typographie

Polices du système, arrondies quand elles existent : rien à télécharger. Chiffres alignés (`tabular-nums`). Quatre tailles : 12, 14, 20 et 52 px. Le géant est réservé à la devise ou au prix principal d'un écran.

Dans une page web, l'étiquette reprend la police du site, en gras.

## Formes et espaces

- **La pointe** : l'étiquette pointe à gauche, vers le prix d'origine.
- **Prix barré** : l'étiquette perd son fond jaune et se barre aussi, pour laisser la vedette au prix actuel.
- **Fiche étroite** : l'étiquette passe sous le prix plutôt que d'être coupée.
- **Pastille ronde trop petite** : pas d'étiquette, le prix est remplacé sur place et l'original s'affiche au survol.
- **Le cran** : le bord en zigzag ferme une zone jaune. Un seul par écran.
- Espacements : 4, 8, 12, 16, 24, 32 px. Rayons : 6 px (champs), 10 px (cartes).
- Pas d'ombre, pas de dégradé.

## Mouvement et accès

Transitions de 140 ms, coupées si l'utilisateur réduit les animations. Focus toujours visible (3 px). Zones cliquables d'au moins 40 px dans la popup. Contraste du texte : 4,5:1 au minimum.
