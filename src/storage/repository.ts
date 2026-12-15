import { ACCOUNT_TYPES, ASSET_CLASSES, emptyPortfolio, type PortfolioData, type StoredHolding, type Transaction } from '../domain/types';

/**
 * Abstraction du stockage. Aujourd'hui les données restent dans le navigateur
 * (localStorage) ; plus tard on pourra brancher une API ou une base de données
 * en fournissant une autre implémentation de cette interface.
 */
export interface PortfolioRepository {
  load(): Promise<PortfolioData>;
  save(data: PortfolioData): Promise<void>;
  /** Où sont enregistrées les données, en une phrase pour l'utilisateur. */
  describe(): string;
}

export const STORAGE_KEY = 'investor.portfolio.v1';

export class LocalStorageRepository implements PortfolioRepository {
  private storage: Storage;
  constructor(storage: Storage = window.localStorage) {
    this.storage = storage;
  }

  async load(): Promise<PortfolioData> {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return emptyPortfolio();
      return parsePortfolio(JSON.parse(raw));
    } catch (e) {
      console.error('Données locales illisibles, portefeuille vide utilisé.', e);
      return emptyPortfolio();
    }
  }

  async save(data: PortfolioData): Promise<void> {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  describe() {
    return 'Données enregistrées uniquement dans ce navigateur. Pensez à exporter une sauvegarde.';
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown, field: string): string => {
  if (typeof v !== 'string') throw new Error(`Champ « ${field} » invalide`);
  return v;
};
const optStr = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined);
const num = (v: unknown, field: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Champ « ${field} » invalide`);
  return v;
};

const optNum = (v: unknown, field: string) => (v === undefined || v === null ? undefined : num(v, field));

/**
 * Valide des données importées (fichier JSON exporté par l'application).
 * Accepte l'ancien format (v1, sans historique) : chaque ligne devient une
 * position initiale dans l'historique.
 */
export function parsePortfolio(input: unknown): PortfolioData {
  if (!isObj(input) || !Array.isArray(input.accounts) || !Array.isArray(input.holdings)) {
    throw new Error("Ce fichier n'est pas un export de portefeuille valide.");
  }
  const now = new Date().toISOString();
  const accounts = input.accounts.map((a, i) => {
    if (!isObj(a)) throw new Error(`Plateforme n°${i + 1} invalide`);
    const type = str(a.type, 'type');
    return {
      id: str(a.id, 'id'),
      name: str(a.name, 'name'),
      institution: typeof a.institution === 'string' ? a.institution : '',
      type: (type in ACCOUNT_TYPES ? type : 'AUTRE') as keyof typeof ACCOUNT_TYPES,
      notes: optStr(a.notes),
      createdAt: optStr(a.createdAt) ?? now,
    };
  });
  const ids = new Set(accounts.map((a) => a.id));
  const legacy: Transaction[] = [];
  const holdings: StoredHolding[] = input.holdings.map((h, i) => {
    if (!isObj(h)) throw new Error(`Investissement n°${i + 1} invalide`);
    const accountId = str(h.accountId, 'accountId');
    if (!ids.has(accountId)) throw new Error(`Investissement n°${i + 1} : plateforme inconnue`);
    const cls = str(h.assetClass, 'assetClass');
    const id = str(h.id, 'id');
    const createdAt = optStr(h.createdAt) ?? now;
    if (!Array.isArray(input.transactions)) {
      const quantity = num(h.quantity, 'quantity');
      if (quantity > 0) {
        legacy.push({
          id: `init-${id}`,
          holdingId: id,
          type: 'BUY',
          date: createdAt.slice(0, 10),
          quantity,
          price: optNum(h.unitCost, 'unitCost'),
          initial: true,
          createdAt,
        });
      }
    }
    return {
      id,
      accountId,
      name: str(h.name, 'name'),
      symbol: optStr(h.symbol),
      isin: optStr(h.isin),
      assetClass: (cls in ASSET_CLASSES ? cls : 'AUTRE') as keyof typeof ASSET_CLASSES,
      currentPrice: num(h.currentPrice, 'currentPrice'),
      currency: optStr(h.currency) ?? 'EUR',
      priceUpdatedAt: optStr(h.priceUpdatedAt) ?? now,
      notes: optStr(h.notes),
      createdAt,
    };
  });
  const holdingIds = new Set(holdings.map((h) => h.id));
  const transactions: Transaction[] = Array.isArray(input.transactions)
    ? input.transactions.map((t, i) => {
        if (!isObj(t)) throw new Error(`Opération n°${i + 1} invalide`);
        const holdingId = str(t.holdingId, 'holdingId');
        if (!holdingIds.has(holdingId)) throw new Error(`Opération n°${i + 1} : titre inconnu`);
        const date = str(t.date, 'date');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Opération n°${i + 1} : date invalide`);
        return {
          id: str(t.id, 'id'),
          holdingId,
          type: t.type === 'SELL' ? 'SELL' : 'BUY',
          date,
          quantity: num(t.quantity, 'quantity'),
          price: optNum(t.price, 'price'),
          fees: optNum(t.fees, 'fees'),
          note: optStr(t.note),
          initial: t.initial === true ? true : undefined,
          createdAt: optStr(t.createdAt) ?? now,
        };
      })
    : legacy;
  const cashAccounts = (Array.isArray(input.cashAccounts) ? input.cashAccounts : []).map((c, i) => {
    if (!isObj(c)) throw new Error(`Compte bancaire n°${i + 1} invalide`);
    const accountId = str(c.accountId, 'accountId');
    if (!ids.has(accountId)) throw new Error(`Compte bancaire n°${i + 1} : plateforme inconnue`);
    return {
      id: str(c.id, 'id'),
      accountId,
      name: str(c.name, 'name'),
      currency: optStr(c.currency) ?? 'EUR',
      rate: optNum(c.rate, 'rate'),
      notes: optStr(c.notes),
      createdAt: optStr(c.createdAt) ?? now,
    };
  });
  const cashIds = new Set(cashAccounts.map((c) => c.id));
  const cashEntries = (Array.isArray(input.cashEntries) ? input.cashEntries : []).map((e, i) => {
    if (!isObj(e)) throw new Error(`Mouvement bancaire n°${i + 1} invalide`);
    const cashId = str(e.cashId, 'cashId');
    if (!cashIds.has(cashId)) throw new Error(`Mouvement bancaire n°${i + 1} : compte inconnu`);
    const date = str(e.date, 'date');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Mouvement bancaire n°${i + 1} : date invalide`);
    return {
      id: str(e.id, 'id'),
      cashId,
      kind: e.kind === 'INTEREST' ? ('INTEREST' as const) : ('BALANCE' as const),
      date,
      amount: num(e.amount, 'amount'),
      createdAt: optStr(e.createdAt) ?? now,
    };
  });
  return { version: 2, accounts, holdings, transactions, cashAccounts, cashEntries };
}
