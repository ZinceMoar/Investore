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

/** Titre détenu sur une plateforme, tel qu'il est enregistré. */
export interface StoredHolding {
  id: string;
  accountId: string;
  name: string;
  /** Ticker (ex. CW8.PA, AAPL, BTC-EUR) : sert à retrouver le cours du marché. */
  symbol?: string;
  /** Code ISIN, quand il est connu (sert à retrouver le titre lors d'un import). */
  isin?: string;
  assetClass: AssetClass;
  /** Dernier prix unitaire saisi à la main (utilisé si le cours du marché n'est pas connu). */
  currentPrice: number;
  currency: Currency;
  /** Date de la dernière mise à jour du prix (ISO). */
  priceUpdatedAt: string;
  notes?: string;
  createdAt: string;
}

/** Titre avec sa position calculée à partir de l'historique des opérations. */
export interface Holding extends StoredHolding {
  quantity: number;
  /** Prix de revient unitaire moyen (PRU), inconnu si un achat n'a pas de prix. */
  unitCost?: number;
  /** Plus-value déjà encaissée par des ventes. */
  realizedGain?: number;
}

export type TransactionType = 'BUY' | 'SELL';

/** Achat ou vente d'un titre. */
export interface Transaction {
  id: string;
  holdingId: string;
  type: TransactionType;
  /** Date de l'opération (AAAA-MM-JJ). */
  date: string;
  quantity: number;
  /** Prix unitaire ; inconnu pour une position reprise sans prix d'achat. */
  price?: number;
  fees?: number;
  note?: string;
  /** Position saisie avant l'historique (reprise de l'ancienne version). */
  initial?: boolean;
  createdAt: string;
}

export interface PortfolioData {
  version: 2;
  accounts: Account[];
  holdings: StoredHolding[];
  transactions: Transaction[];
}

export const emptyPortfolio = (): PortfolioData => ({ version: 2, accounts: [], holdings: [], transactions: [] });

/** Date du jour en heure locale (AAAA-MM-JJ). */
export const today = () => new Date().toLocaleDateString('sv-SE');
