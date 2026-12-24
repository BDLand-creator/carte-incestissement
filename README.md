# Suivi de collection et de prix

Application personnelle pour enregistrer une collection de cartes à collectionner et de Lego (surtout du scellé), suivre sa valeur et recevoir une alerte email quand les prix bougent. Marchés visés : France et Espagne.

> **État : étape 1 sur 8 terminée.** La collection, la saisie manuelle des prix, le tableau de bord et le CSV fonctionnent. Le reste de ce document décrit ce qui est prévu.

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
| `npm test` | Lance les tests |
| `npm run typecheck` | Vérifie les types |
| `npm run db:generate` | Crée la migration après une modification du schéma. Elle s'applique au démarrage suivant |

**Sauvegarde** : toutes les données sont dans le dossier `data/`, exclu du dépôt. Arrête l'appli, puis copie ce dossier. L'export CSV contient la collection, mais pas l'historique des prix.

## Règles de calcul

- **Prix retenu** : celui du relevé le plus récent pour l'état possédé. On prend la tendance, sinon la moyenne 30 jours, sinon le prix bas.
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
| Fiches Magic | Scryfall | Gratuit |
| Fiches Yu-Gi-Oh! | YGOPRODeck | Gratuit |
| Catalogue Lego | Rebrickable | Pas de prix |
| Prix Lego | API BrickLink | Compte vendeur nécessaire |
| Annonces eBay | Browse API | Annonces en cours, pas les ventes conclues |
| Annonces CardTrader | API CardTrader | Jeton nécessaire |
| Leboncoin, Vinted | Liens de recherche préremplis | Pas de scraping |
| Boutiques FR et ES | Flux produits ou pages publiques | Seulement si leurs conditions l'autorisent |

Les conditions d'utilisation, les limites et la couverture (langues, scellé) de chaque source restent à vérifier avant de coder son connecteur. Un prix Cardmarket peut mélanger plusieurs langues : l'appli l'indiquera et permettra une saisie manuelle.

## Architecture

TypeScript, Next.js, SQLite (Drizzle) et Vitest.

```
/src
  /core              types, montants, dates, calculs
  /db                schéma et ouverture de la base
  /catalogue         produits
  /collection        possessions, import et export CSV
  /prix              relevés, historique
  /reglages          frais de vente
  /tableau-de-bord   totaux, évolution, répartition
  /ui                composants
  /app               pages
  /sources           (à venir) un connecteur par source, même interface
  /alertes           (à venir) règles, envoi d'email
  /estimation        (à venir) lit les méthodes de /prompts
/drizzle             migrations de la base
/scripts             démonstration
/tests
/prompts             (à venir) une méthode d'estimation par licence
```

### Modèle de données

| Table | Contenu |
|---|---|
| `produit` | nom, licence, extension, type, langue, date de sortie, prix public, identifiants externes |
| `possession` | produit, quantité, état, prix d'achat, frais, date, vendeur, stockage |
| `releve_prix` | produit, état, source, date, prix bas, tendance, moyenne 30 jours, devise |
| `alerte` | produit, condition, seuil, dernier envoi |
| `vente` | possession, prix, frais, port, date |
| `reglage` | commission, port, emballage |

## Feuille de route

- [x] 1. Schéma, saisie manuelle de la collection et des prix, tableau de bord
- [ ] 2. Import Cardmarket et relevé quotidien (Pokémon d'abord)
- [ ] 3. Autres licences de cartes
- [ ] 4. Alertes email
- [ ] 5. Recherche du meilleur prix (eBay d'abord)
- [ ] 6. Lego
- [ ] 7. Estimation et stratégies
- [ ] 8. Version mobile

Une étape est terminée quand ses tests passent et qu'une démonstration a été faite.

## Règles du projet

- Ne jamais inventer un prix : sans donnée, l'appli affiche « inconnu ».
- Calculer les montants en centimes (entiers).
- Garder les clés d'API dans `.env`, jamais dans le dépôt.
- Ne pas contourner les protections anti-robots ni les conditions d'utilisation des sites.

Les suggestions de l'appli sont indicatives et ne constituent pas un conseil financier.
