# Investore

Application web pour suivre tous ses investissements et savoir **où ils se trouvent** (PEA, assurance-vie, compte-titres, plateforme crypto, livret, etc.).

## Fonctionnalités

Trois onglets, accessibles par la barre en bas de l'écran :

- **Portefeuille** : valeur totale, variation du jour ou depuis l'achat, montants par plateforme, et pour chaque titre un détail dépliable (quantité, PRU, cours, plus-value latente et encaissée, courbe sur un an, boutons Acheter / Vendre).
- **Recommandations** : indices, actualité des marchés, titres en tendance favorable ou défavorable, puis des conseils ciblés sur votre portefeuille (concentration, prises de bénéfices, part de crypto…). Règles d'analyse technique simples et affichées (moyennes mobiles 50/200 jours, RSI, distance au plus haut) : ce ne sont pas des conseils en investissement.
- **Historique** : tous les achats et ventes, du plus récent au plus ancien. Le PRU (moyenne pondérée, frais inclus), les quantités et la plus-value réalisée sont recalculés à partir de cet historique.

Les cours et actualités viennent de `market.json`, généré par `scripts/fetch-market.mjs` dans GitHub Actions (toutes les 15 min en semaine) pour une liste fixe de titres : aucune donnée personnelle ne quitte le téléphone. Un titre dont le ticker est dans cette liste (ex. `CW8.PA`, `AAPL`, `BTC-EUR`) est valorisé au cours du marché ; sinon au dernier prix saisi.

## Utiliser l'application (sans rien installer)

Adresse : **https://zincemoar.github.io/Investore/**

Elle s'installe comme une application sur le téléphone (« Sur l'écran d'accueil ») et fonctionne hors connexion. Les données restent sur l'appareil ; un rappel propose chaque jour d'en exporter une sauvegarde.

La mise en ligne est automatique à chaque modification de `main` (workflow `.github/workflows/deploy.yml`). Réglage requis une fois : *Settings → Pages → Build and deployment → Source : GitHub Actions*.

## Lancer l'application en local

Prérequis : [Node.js](https://nodejs.org) 20 ou plus.

```bash
npm install
npm run dev      # puis ouvrir http://localhost:5173
```

Autres commandes : `npm test` (tests), `npm run build` (version de production dans `dist/`), `npm run lint`.

## Architecture

```
src/
  domain/        modèle (types.ts), calculs (portfolio.ts), formatage — sans dépendance à React
  storage/       interface PortfolioRepository + implémentation localStorage, validation des imports
  components/    composants d'interface
  usePortfolio.ts  état de l'application (ajout / modification / suppression)
```

Pensé pour évoluer vers les prochaines étapes du projet :

- **Données de marché** : le champ `symbol` (ticker/ISIN) et `priceUpdatedAt` permettront une mise à jour automatique des prix.
- **Synchronisation / backend** : remplacer `LocalStorageRepository` par une implémentation API derrière la même interface.
- **Recommandations** (profil investisseur, signaux d'achat/vente) : nouveaux modules dans `domain/` qui s'appuient sur les mêmes calculs.
