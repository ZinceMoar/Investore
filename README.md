# Investor

Application web pour suivre tous ses investissements et savoir **où ils se trouvent** (PEA, assurance-vie, compte-titres, plateforme crypto, livret, etc.).

## Fonctionnalités (v0.1)

- **Plateformes** : courtier, banque, assureur, plateforme ; avec leur type (PEA, PEA-PME, CTO, assurance-vie, PER, livret, crypto…).
- **Investissements** : nom, ticker/ISIN, classe d'actif, quantité, prix de revient (PRU), prix actuel, devise, notes.
- **Tableau de bord** : valeur totale, montant investi, plus/moins-value, répartition par plateforme et par classe d'actif.
- Recherche et filtres par type de compte et classe d'actif.
- Export / import JSON pour sauvegarder ses données.

Saisie manuelle pour l'instant. Les données restent dans le navigateur (localStorage) : rien n'est envoyé sur un serveur.

## Utiliser l'application (sans rien installer)

Adresse : **https://zincemoar.github.io/Investor/**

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
