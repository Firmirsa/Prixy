# Fiche Chrome Web Store

Tout ce qu'il faut copier dans le [tableau de bord développeur](https://chrome.google.com/webstore/devconsole). Fichier à envoyer : `dist/prixy-chrome.zip` (`npm run zip` pour le refaire).

Le nom et la description courte viennent de l'extension, dans les deux langues. Rien à saisir pour eux.

## 1. Fiche (Store listing)

### Description, français

```text
Prixy affiche les prix étrangers dans ta devise, directement sur la page. Tu n'ouvres plus de convertisseur.

Choisis ta devise une fois. Ensuite, chaque prix étranger reçoit une petite étiquette avec sa conversion. Tu peux aussi remplacer le prix d'origine : il reste visible au survol.

CE QU'IL SAIT LIRE
• Environ 150 devises, avec leurs signes et leurs façons d'écrire les nombres
• Les centimes en exposant, les prix « par mois » ou « par nuit », les fourchettes
• Les anciens prix barrés, qui restent barrés
• Les différents dollars : Prixy regarde le site pour décider. S'il se trompe, tu corriges une fois et il s'en souvient

DANS LA FENÊTRE DE PRIXY
• Ta devise et l'affichage, à côté du prix ou à sa place
• Un interrupteur pour mettre Prixy en pause sur le site ouvert
• Une conversion rapide, dans les deux sens

VIE PRIVÉE
Prixy lit le texte des pages pour trouver les prix. Tout se passe dans ton navigateur : rien n'est envoyé ni conservé. L'extension télécharge seulement une table de taux, la même pour tout le monde. Pas de compte, pas de publicité, pas de statistiques.

À SAVOIR
Les taux sont mis à jour chaque jour. La conversion est indicative : ta banque applique son propre taux, parfois avec des frais.

Gratuit, code ouvert.
```

### Description, anglais

```text
Prixy shows foreign prices in your own currency, right on the page. No more converter tabs.

Pick your currency once. Each foreign price then gets a small tag with its conversion. You can also replace the original price: it stays visible when you hover.

WHAT IT READS
• About 150 currencies, with their signs and number formats
• Raised cents, "per month" or "per night" prices, ranges
• Old crossed-out prices, which stay crossed out
• The different dollars: Prixy looks at the site to decide. If it gets one wrong, correct it once and it remembers

IN THE PRIXY POPUP
• Your currency and the display, beside the price or instead of it
• A switch to pause Prixy on the site you're on
• A quick converter, in both directions

PRIVACY
Prixy reads page text to find prices. This happens inside your browser: nothing is sent or kept. The extension only downloads a table of rates, the same one for everybody. No account, no ads, no analytics.

GOOD TO KNOW
Rates are updated daily. Conversions are a guide: your bank uses its own rate, sometimes with a fee.

Free and open source.
```

### Le reste de la page

| Champ | Valeur |
| --- | --- |
| Catégorie | Shopping |
| Icône 128 × 128 | `extension/icons/128.png` |
| Captures en français | `store/images/fr-1` à `fr-4`, dans l'ordre |
| Captures en anglais | `store/images/en-1` à `en-4`, dans l'ordre |
| Petite image promotionnelle | `store/images/promo-440x280.png` |
| Grande image promotionnelle | `store/images/promo-1400x560.png` |
| Page d'accueil | `https://firmirsa.github.io/Prixy/` |
| Assistance | `https://github.com/Firmirsa/Prixy/issues` |
| Contenu réservé aux adultes | Non |

## 2. Confidentialité (Privacy practices)

À remplir en anglais : c'est ce que lit l'équipe de validation.

### Single purpose

```text
Prixy converts foreign prices shown on web pages into the currency chosen by the user.
```

### Permission `storage`

```text
Stores the user's settings on their device (currency, display mode, paused sites, currency sign corrections) and a cached table of exchange rates, so rates are not downloaded on every page.
```

### Host permissions

```text
The content script runs on all http and https pages because foreign prices can appear on any site: shops, hotels, rentals, menus. It reads page text locally to find prices and adds a converted price next to them. Page content is never sent or stored, and the user can pause the extension on any site.

open.er-api.com and api.frankfurter.dev provide the daily table of exchange rates. The second is only used if the first does not answer. Requests contain no user data and no information about the page.
```

### Remote code

Répondre **No, I am not using remote code**. Les taux téléchargés sont des données, pas du code.

### Data usage

- Cocher **Website content**. Prixy lit le texte des pages, et Google demande de déclarer [même ce qui reste sur l'appareil](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq).
- Ne rien cocher d'autre dans cette liste.
- Cocher les trois engagements en dessous : Prixy ne vend rien, ne détourne rien, et ne sert pas au crédit.

### Privacy policy

```text
https://github.com/Firmirsa/Prixy/blob/main/PRIVACY.md
```

## 3. Distribution

Gratuit, visibilité publique, toutes les régions.

## 4. À faire toi-même

1. [Créer le compte développeur](https://developer.chrome.com/docs/webstore/register) et payer les frais, une seule fois. Google conseille une adresse e-mail réservée à cet usage : **elle ne pourra plus être changée ensuite**.
2. Dire si tu es un professionnel ou non ([définitions de Google](https://developer.chrome.com/docs/webstore/program-policies/trader-disclosure)). C'est à toi d'en juger.
3. Créer un élément, envoyer le zip, coller les textes ci-dessus, puis cliquer sur **Submit for review**.

Une fois Prixy accepté, mettre son adresse dans `STORES.chrome`, en haut de `scripts/build-site.mjs`, puis lancer `npm run site`. Le bouton « Ajouter à Chrome » apparaît.
