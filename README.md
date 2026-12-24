# Suivi de collection et de prix

Application personnelle pour enregistrer une collection de cartes à collectionner et de Lego (surtout du scellé), suivre sa valeur et recevoir une alerte email quand les prix bougent. Marchés visés : France et Espagne.

> **État : étape 5 sur 8 terminée, avec une première version de la stratégie d'achat.** La collection, le tableau de bord, le CSV, le relevé quotidien des prix, les alertes email, la recherche du meilleur prix et le classement des displays fonctionnent pour Pokémon, One Piece, Yu-Gi-Oh!, Magic et Dragon Ball Fusion World. Le reste de ce document décrit ce qui est prévu.

## Démarrer

Il faut [Node.js](https://nodejs.org) 22.18 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

L'appli s'ouvre sur <http://127.0.0.1:3000>. Elle n'a pas de mot de passe et n'est accessible que depuis cet ordinateur.

| Commande | Effet |
|---|---|
| `npm run demo` | Ouvre l'appli sur <http://127.0.0.1:3001> avec des données fictives, sans toucher à ta base |
| `npm run releve` | Relève les prix du jour, envoie les alertes et cherche les annonces sous tes prix cibles, sans ouvrir l'appli |
| `npm test` | Lance les tests |
| `npm run typecheck` | Vérifie les types |
| `npm run db:generate` | Crée la migration après une modification du schéma. Elle s'applique au démarrage suivant |

**Sauvegarde** : toutes les données sont dans le dossier `data/`, exclu du dépôt. Arrête l'appli, puis copie ce dossier. L'export CSV contient la collection, mais ni l'historique des prix, ni les liens vers Cardmarket, ni les images choisies. Les sous-dossiers `data/cache/` et `data/images/` se retéléchargent tout seuls.

## Relevé quotidien

1. Dans **Catalogue**, choisis la licence. La première fois, clique sur **Télécharger**.
2. Cherche un produit scellé (nom anglais) ou une carte, puis choisis-le. Sa fiche est créée et reliée à Cardmarket. Un produit déjà créé se relie depuis sa fiche.
3. L'appli relève les prix à son lancement, puis vérifie toutes les heures si ceux du jour sont parus. La page **Relevés** montre le résultat et les erreurs.

| Licence | Chercher une carte par | Versions proposées |
|---|---|---|
| Pokémon | nom dans sa langue, numéro | normale, reverse, etc. |
| Magic | nom dans sa langue, numéro | normale, foil |
| Yu-Gi-Oh! | nom français ou anglais | une par fiche Cardmarket, sans rareté |
| One Piece, Dragon Ball | numéro ou nom anglais | une par fiche Cardmarket, sans le nom de l'illustration |

Une licence n'est relevée que si elle a au moins un produit : ses fichiers pèsent de 3 à 27 Mo par jour.

Cardmarket ne publie que les prix du jour : un jour sans relevé ne se rattrape pas. Pour ne pas dépendre de l'ouverture de l'appli, programme la commande une fois par jour.

macOS ou Linux, avec `crontab -e` (adapte le chemin) :

```
0 9 * * * cd /chemin/vers/carte-incestissement && npm run releve
```

Windows, dans l'invite de commandes (adapte le chemin) :

```bat
schtasks /create /tn "Releve collection" /sc daily /st 09:00 /tr "cmd /c cd /d C:\chemin\vers\carte-incestissement && npm run releve"
```

**Limites des prix Cardmarket**
- Les fichiers ne séparent pas les langues. Le prix porte donc la mention « toutes langues ». Sur chaque fiche, tu peux choisir de valoriser le produit avec tes prix saisis à la main.
- Le prix s'applique à l'état « scellé » pour le scellé et « à la pièce » pour les cartes. « Sans boîte » se saisit à la main.
- La moyenne 30 jours n'existe pas pour le scellé.
- Le nom des extensions n'est pas publié. Pour Yu-Gi-Oh!, One Piece et Dragon Ball, l'appli le déduit du scellé, sinon elle affiche « Extension n° … ».
- Quand plusieurs fiches portent le même nom, rien ne les distingue dans les fichiers. L'appli les numérote et donne un lien vers la page Cardmarket pour vérifier.
- Pour One Piece et Dragon Ball, les éditions « Non-English » ont leurs propres fiches et leurs propres prix.
- Pour Magic, le prix d'une carte française ou japonaise est celui de la fiche commune à toutes les langues. Les foils gravées (*etched*) n'ont pas de prix automatique.

## Alertes email

Une alerte se crée sur la fiche d'un produit, possédé ou non. La page **Alertes** les réunit, avec les produits suivis sans être possédés.

| Condition | L'email part quand |
|---|---|
| Seuil haut | le prix atteint ou dépasse le seuil |
| Seuil bas, prix d'achat cible | le prix atteint le seuil ou passe en dessous |
| Variation sur 7 ou 30 jours | le prix a bougé d'au moins X %, à la hausse ou à la baisse |

**Configurer Gmail**

1. Active la [validation en deux étapes](https://myaccount.google.com/signinoptions/two-step-verification) de ton compte Google.
2. Crée un [mot de passe d'application](https://myaccount.google.com/apppasswords). Changer le mot de passe du compte l'annule : il faut alors en créer un autre.
3. Ajoute ces lignes au fichier `.env`, à la racine du dossier (modèle : `.env.example`) :

   ```
   GMAIL_ADRESSE=toi@gmail.com
   GMAIL_MOT_DE_PASSE=abcd efgh ijkl mnop
   ```

4. Relance l'appli, puis clique sur **Envoyer un email de test** dans les réglages. Pour recevoir les alertes à une autre adresse, ajoute `ALERTES_DESTINATAIRE`.

**Fonctionnement**
- La vérification a lieu au lancement de l'appli puis toutes les heures, après chaque prix saisi, et avec `npm run releve`. Un seul email regroupe toutes les alertes d'une vérification.
- Une alerte part une fois, puis se réarme quand le prix repasse de l'autre côté du seuil.
- Si l'envoi échoue, l'erreur s'affiche dans l'appli et l'envoi est retenté à la vérification suivante, tant que le prix remplit encore la condition.
- Le seuil se compare au prix retenu pour l'état choisi (voir les règles de calcul). C'est un prix de repère, pas une annonce.
- Une variation compare au dernier relevé d'il y a au moins 7 ou 30 jours. L'email donne sa date. Sans relevé assez ancien, l'alerte attend.

## Meilleur prix

Sur la fiche d'un produit, **Chercher le meilleur prix** ouvre une page en deux parties.

1. **Des liens de recherche**, sans aucune clé : Leboncoin, Vinted, eBay France et Espagne, Wallapop, Todocolección, Philibert, Google. Les mots cherchés sont déduits du nom, en français et en anglais, et se modifient.
2. **Une comparaison des annonces**, classées par coût total (prix + port + frais connus) site par site.

| Source | Clé dans `.env` | Ce que l'appli lit |
|---|---|---|
| CardTrader | `CARDTRADER_JETON` | Les 25 offres les moins chères de la fiche. Ni port, ni frais |
| eBay | `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` | Annonces à prix fixe de France et d'Espagne, livrables chez toi. L'accès en production n'est pas garanti par eBay |
| Recherche web (Brave) | `BRAVE_CLE` | Boutiques, et pages Leboncoin, Vinted et Wallapop connues de Brave. Jusqu'à 6 requêtes par recherche. Service payant au-delà de son crédit gratuit |

**Limites**
- Vinted (dans ses conditions) et Leboncoin (dans son `robots.txt`) refusent la lecture automatique sans autorisation. Brave n'en connaît qu'une partie, souvent avec retard. Pour ne rien manquer, enregistre la recherche sur ces sites : ils préviennent des nouvelles annonces.
- Un port ou des frais inconnus sont signalés, jamais comptés comme gratuits.
- La langue d'une annonce eBay est lue dans son titre. Si rien ne l'indique, l'annonce reste affichée avec la mention « non précisée ».
- Un prix lu par Brave vient d'un extrait de page : il est à vérifier.
- Les annonces d'eBay et les résultats de Brave ne sont jamais enregistrés, comme leurs conditions le demandent.
- Les connecteurs CardTrader, eBay et Brave ont été testés avec des réponses simulées, pas encore avec de vraies clés.

**Signalements** : prix à plus de 40 % sous le repère, titre de boîte vide, de copie ou de rescellé, vendeur sans historique ou mal noté, particulier à prix bas pour du scellé, vendeur hors Union européenne.

**Chaque jour**, l'appli cherche sur eBay et CardTrader les produits qui ont une alerte « prix d'achat cible », et envoie un email si une annonce passe dessous. Un seul email part tant qu'il reste une annonce sous le prix. Les annonces suspectes sont comptées, pas listées.

## Stratégie d'achat

La page **Stratégie** classe les displays par potentiel et répartit un budget.

- **Historique** : prix des ventes récentes de TCGplayer (États-Unis, édition anglaise), un relevé par trimestre depuis le 8 février 2024, tiré des archives de TCGCSV. Il n'existe pas de source publique équivalente en Europe. Environ 40 Mo la première fois.
- **Priorité** : ce qu'ont fait, un an plus tard, les displays de la même licence au même âge. Haute à partir de +25 % si au moins trois quarts du groupe n'ont pas baissé, moyenne à partir de +8 %. La hausse passée d'une display ne compte qu'autant qu'elle annonçait la suite dans sa licence.
- **Progression** : depuis le prix de départ, si tu le saisis, et sur toute la période des ventes américaines, à partir du premier relevé après la sortie : les prix de précommande sont écartés.
- **Édition arrêtée** : aucune source ne le dit. Au-delà de 3 ans, l'appli affiche « sans doute arrêtée », une supposition que tu peux corriger. « Encore imprimée » baisse la priorité d'un cran.
- **Prix à vérifier** : prix européen plus de deux fois au-dessus ou en dessous de l'américain.
- **Budget** : au plus un tiers par display et 40 % par licence, d'abord des displays différentes, puis des exemplaires supplémentaires. Port non compris.
- **Confiance** : jamais élevée. Moins de trois ans de recul, sur une période très favorable, ne permettent pas de prévoir le long terme.

## Images

L'appli télécharge chaque image une seule fois, puis la garde dans `data/images/`.

| Produits | Source |
|---|---|
| Cartes Pokémon | TCGdex |
| Cartes Magic | Scryfall |
| Cartes Yu-Gi-Oh! | YGOPRODeck, qui demande de garder une copie chez soi |
| Cartes One Piece et Dragon Ball, scellé de toutes les licences | Catalogue TCGplayer, par TCGCSV |

Une image n'est mise d'office que si elle correspond à coup sûr. Sinon, **Choisir une image** sur la fiche propose les plus proches. La première liste d'images d'une licence se télécharge en arrière-plan, en une à cinq minutes. Le scellé montre l'édition anglaise, ou japonaise pour Pokémon.

## Règles de calcul

- **Prix retenu** : celui du relevé le plus récent pour l'état possédé, chez Cardmarket si le produit y est relié, sauf choix contraire sur sa fiche. On prend la tendance, sinon la moyenne 30 jours, sinon le prix bas.
- **Investi** : prix d'achat unitaire × quantité + frais d'achat de la ligne.
- **Plus-value nette** : plus-value brute, moins la commission en %, moins le port et l'emballage de chaque article. Elle reste inconnue tant que ces trois frais ne sont pas saisis dans les réglages.
- **Évolution** : seules sont comparées les lignes qui ont un prix aux deux dates, avec la même source et le même type de prix.
- **Donnée absente** : affichée « inconnu », exclue des totaux et signalée.

## Périmètre

- **Cartes** : Pokémon, One Piece, Yu-Gi-Oh!, Magic, Dragon Ball Fusion World, en français, anglais et japonais. Chaque langue est un produit distinct, avec ses propres prix.
- **Lego** : sets et minifigs à l'unité.
- **Support** : PC d'abord, puis téléphone (responsive, puis PWA).
- **Plus tard** : Playmobil, manga, achat depuis l'appli.

## Fonctionnalités de la V1

- **Catalogue** : recherche par licence, extension, type (display, ETB, coffret, carte, set) et langue.
- **Collection** : quantité, langue, état, prix d'achat, frais, date, vendeur, lieu de stockage. Import et export CSV.
- **Prix** : un relevé par jour, historique conservé, source et date affichées sur chaque prix.
- **Tableau de bord** : montant investi, valeur actuelle, plus-value brute et nette (frais de vente, port, emballage), évolution à 7 jours, 30 jours et 1 an, répartition par licence et par langue.
- **Watchlist et alertes email** : seuil haut, seuil bas, variation en %, prix d'achat cible.
- **Meilleur prix** : offres classées par coût total (prix + port + frais acheteur, devise convertie), avec signalement des annonces suspectes.
- **Liens d'achat et de revente** : Cardmarket, eBay, Leboncoin, BrickLink.
- **Stratégie** : garder, vendre ou revendre à la pièce, avec les raisons et le niveau de confiance.

## Sources de données

| Domaine | Source | Remarque |
|---|---|---|
| Prix cartes et scellé (Europe) | Fichiers *price guide* et *product catalog* de Cardmarket | Source principale. Prix de repère, pas les annonces |
| Fiches Pokémon | TCGdex | Sans authentification |
| Fiches Magic | Scryfall | Sans authentification |
| Noms français et images Yu-Gi-Oh! | YGOPRODeck | Sans authentification, 20 requêtes par seconde au plus |
| Images One Piece, Dragon Ball et scellé | TCGCSV (catalogue TCGplayer) | Sans authentification |
| Historique des ventes de displays | Archives de TCGCSV | Prix américains, depuis février 2024 |
| Taux de change | Banque centrale européenne | Un taux par jour ouvré |
| Catalogue Lego | Rebrickable | Pas de prix |
| Prix Lego | API BrickLink | Compte vendeur nécessaire |
| Annonces eBay | Browse API | Annonces en cours, pas les ventes conclues. Compte développeur nécessaire |
| Annonces CardTrader | API CardTrader | Jeton nécessaire |
| Leboncoin, Vinted | Liens de recherche préremplis | Pas de scraping |
| Boutiques et reste du web | API Brave Search | Clé nécessaire |

Les conditions d'utilisation, les limites et la couverture (langues, scellé) de chaque source restent à vérifier avant de coder son connecteur. Un prix Cardmarket peut mélanger plusieurs langues : l'appli l'indiquera et permettra une saisie manuelle.

## Architecture

TypeScript, Next.js, SQLite (Drizzle) et Vitest.

```
/src
  /core              types, montants, dates, calculs
  /db                schéma et ouverture de la base
  /catalogue         produits, recherche et fiches des cartes
  /images            choix et copie locale des images
  /collection        possessions, import et export CSV
  /prix              relevés, historique
  /sources           un fichier par site
  /offres            meilleur prix : mots cherchés, liens, signalements, passage quotidien
  /strategie         historique, classement des displays, budget
  /alertes           règles, vérification, envoi d'email
  /reglages          frais de vente, livraison
  /tableau-de-bord   totaux, évolution, répartition
  /ui                composants
  /app               pages
  /estimation        (à venir) lit les méthodes de /prompts
/drizzle             migrations de la base
/scripts             démonstration
/tests
/prompts             (à venir) une méthode d'estimation par licence
```

### Modèle de données

| Table | Contenu |
|---|---|
| `produit` | nom, licence, extension, type, langue, date de sortie, prix public, identifiants externes, source de la valeur, image, mots cherchés |
| `possession` | produit, quantité, état, prix d'achat, frais, date, vendeur, stockage |
| `releve_prix` | produit, état, source, date, prix bas, tendance, moyenne 30 jours, devise |
| `catalogue_cardmarket` | scellé avec son dernier prix ; cartes One Piece, Yu-Gi-Oh! et Dragon Ball |
| `catalogue_image`, `groupe_image` | images disponibles, version de chaque groupe déjà lu |
| `fichier_source`, `passage` | version des fichiers téléchargés, journal des relevés |
| `alerte` | produit, état, condition, seuil, active, déjà envoyée, dernier envoi, dernière recherche d'annonces |
| `envoi` | journal des emails : date, contenu, erreur |
| `vente` | possession, prix, frais, port, date |
| `reglage` | commission, port, emballage, pays et code postal de livraison |
| `display`, `cote_us` | produit américain, sortie, prix de départ, édition ; historique trimestriel en dollars |
| `fiche_cardtrader`, `extension_cardtrader` | fiches CardTrader reliées aux numéros Cardmarket |

## Feuille de route

- [x] 1. Schéma, saisie manuelle de la collection et des prix, tableau de bord
- [x] 2. Import Cardmarket et relevé quotidien (Pokémon d'abord)
- [x] 3. Autres licences de cartes
- [x] 4. Alertes email
- [x] 5. Recherche du meilleur prix
- [ ] 6. Lego
- [ ] 7. Estimation et stratégies (fait : priorité d'achat des displays et budget)
- [ ] 8. Version mobile

Une étape est terminée quand ses tests passent et qu'une démonstration a été faite.

## Règles du projet

- Ne jamais inventer un prix : sans donnée, l'appli affiche « inconnu ».
- Calculer les montants en centimes (entiers).
- Garder les clés d'API dans `.env`, jamais dans le dépôt.
- Ne pas contourner les protections anti-robots ni les conditions d'utilisation des sites.

Les suggestions de l'appli sont indicatives et ne constituent pas un conseil financier.
