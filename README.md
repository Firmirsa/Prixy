<img src="design/logo/icon.svg" width="96" alt="">

# Prixy

Extension Chrome et Safari qui affiche les prix étrangers dans ta devise, directement sur la page.
*Prixy* : « prix » en français, avec un air de *pricey* en anglais.

*Chrome and Safari extension that shows foreign prices in your own currency, right on the page. The interface is in English and French.*

![Une page avec des prix convertis](design/captures/page.png)

## Ce que ça fait

- Repère les prix dans environ 150 devises et pose à côté une étiquette convertie, ou remplace le prix.
- Choisit ta devise d'après la langue du navigateur. Tu peux la changer.
- Devine si `$` est américain, canadien, australien… d'après le site. Si c'est faux, tu corriges pour ce site dans la fenêtre de l'extension.
- Garde le prix d'origine au survol, et reste discret sur les anciens prix barrés.
- Suit les pages qui changent sans se recharger.
- Se met en pause site par site.

La conversion est indicative : ta banque applique son propre taux et parfois des frais.

## Installer

### Chrome, Edge, Brave, Arc

[Ajouter Prixy depuis le Chrome Web Store](https://chromewebstore.google.com/detail/pbhjfdhhadlimdjahmjfmdcaofncbmph).

Pour installer la version de développement à la main :

1. Ouvrir `chrome://extensions` et activer le **mode développeur**.
2. Cliquer sur **Charger l'extension non empaquetée** et choisir le dossier `extension/`.

### Safari (Mac, iPhone, iPad)

Il faut Xcode.

1. Ouvrir `safari/Prixy/Prixy.xcodeproj`.
2. Pour chaque cible, choisir ton équipe dans **Signing & Capabilities**.
3. Lancer le schéma **Prixy (macOS)** ou **Prixy (iOS)**.
4. Activer Prixy dans les réglages de Safari, onglet **Extensions**, puis l'autoriser sur les sites voulus.

Les deux versions partagent le dossier `extension/` : il n'y a qu'un seul code.

## Vie privée

Rien de ce que tu lis ne quitte le navigateur. L'extension télécharge une table de taux, la même pour tout le monde, au plus deux fois par jour en temps normal. Détails : [PRIVACY.md](PRIVACY.md).

## Développer

Aucune dépendance à installer. Node 22 ou plus récent.

| Commande | Effet |
| --- | --- |
| `npm test` | Teste la lecture des prix et la conversion |
| `CHROME=… npm run test:browser` | Teste l'extension dans [Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/) |
| `npm run sync` | Recopie les jetons de design dans la popup |
| `npm run site` | Construit le site dans `docs/` (ajouter `-- --taux` pour les taux du jour) |
| `npm run store` | Refait les images du Chrome Web Store (variable `CHROME` requise) |
| `npm run logo` | Régénère le logo (avec `CHROME=…` pour les PNG) |
| `npm run zip` | Prépare `dist/prixy-chrome.zip` pour le Chrome Web Store |

| Dossier | Contenu |
| --- | --- |
| `extension/core/` | Devises, lecture des prix, réglages |
| `extension/content.js` | Parcours de la page et pose des étiquettes |
| `extension/background.js` | Téléchargement et cache des taux |
| `extension/popup/` | Fenêtre de l'extension |
| `design/` | [Design system](design/DESIGN.md), jetons, logo |
| `safari/` | Projet Xcode |
| `store/` | Fiche et images du Chrome Web Store |
| `site/` | Textes, style et démo du site ; `docs/` est généré |

## Limites connues

- Les prix dessinés dans une image ou un canvas ne sont pas lus.
- `kr` et `R` seuls ne sont convertis que si le site indique son pays ou sa devise.
- Quand la place manque, l'étiquette passe sous le prix, ou le remplace dans une petite pastille ronde. Certaines mises en page peuvent encore la couper.

## Crédits

Taux : [Exchange Rate API](https://www.exchangerate-api.com), avec [Frankfurter](https://frankfurter.dev) en secours. Licence [MIT](LICENSE).
