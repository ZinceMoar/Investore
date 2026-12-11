/**
 * Modèle de domaine de l'application.
 *
 * Une « plateforme » (Account) est l'endroit où se trouvent les
 * investissements : un PEA chez un courtier, une assurance-vie dans une
 * banque, un compte sur une plateforme crypto, etc.
 * Une « ligne » (Holding) est un investissement détenu sur cette plateforme.
 */

export const ACCOUNT_TYPES = {
  PEA: 'PEA',
  PEA_PME: 'PEA-PME',
  CTO: 'Compte-titres (CTO)',
  ASSURANCE_VIE: 'Assurance-vie',
  PER: 'PER',
  LIVRET: "Livret d'épargne",
  COMPTE_COURANT: 'Compte courant',
  CRYPTO_EXCHANGE: 'Plateforme crypto',
  CRYPTO_WALLET: 'Portefeuille crypto (wallet)',
  IMMOBILIER: 'Immobilier / SCPI',
  CROWDFUNDING: 'Crowdfunding',
  EPARGNE_SALARIALE: 'Épargne salariale (PEE/PERCO)',
  AUTRE: 'Autre',
} as const;
export type AccountType = keyof typeof ACCOUNT_TYPES;

export const ASSET_CLASSES = {
  ACTION: 'Action',
  ETF: 'ETF / Tracker',
  FONDS: 'Fonds / OPCVM',
  OBLIGATION: 'Obligation',
  FONDS_EUROS: 'Fonds euros',
  LIQUIDITES: 'Liquidités',
  CRYPTO: 'Crypto-actif',
  IMMOBILIER: 'Immobilier / SCPI',
  MATIERE_PREMIERE: 'Matière première',
  AUTRE: 'Autre',
} as const;
export type AssetClass = keyof typeof ASSET_CLASSES;

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD'] as const;
export type Currency = string;

export interface Account {
  id: string;
  /** Nom libre, ex. « PEA Boursorama ». */
  name: string;
  /** Établissement : courtier, banque, assureur, plateforme… */
  institution: string;
  type: AccountType;
  notes?: string;
  createdAt: string;
}

export interface Holding {
  id: string;
  accountId: string;
  name: string;
  /** Ticker, ISIN ou symbole (optionnel). Servira aux futures données de marché. */
  symbol?: string;
  assetClass: AssetClass;
  quantity: number;
  /** Prix de revient unitaire (PRU), optionnel. */
  unitCost?: number;
  /** Dernier prix unitaire connu (saisi manuellement pour l'instant). */
  currentPrice: number;
  currency: Currency;
  /** Date de la dernière mise à jour du prix (ISO). */
  priceUpdatedAt: string;
  notes?: string;
  createdAt: string;
}

export interface PortfolioData {
  version: 1;
  accounts: Account[];
  holdings: Holding[];
}

export const emptyPortfolio = (): PortfolioData => ({ version: 1, accounts: [], holdings: [] });
