import type { Account, AssetClass, Holding } from './types';

/** Montants regroupés par devise : on n'additionne jamais des devises différentes. */
export type Amounts = Record<string, number>;

export const holdingValue = (h: Holding): number => h.quantity * h.currentPrice;

export const holdingCost = (h: Holding): number | undefined =>
  h.unitCost === undefined ? undefined : h.quantity * h.unitCost;

export const holdingGain = (h: Holding): number | undefined => {
  const cost = holdingCost(h);
  return cost === undefined ? undefined : holdingValue(h) - cost;
};

export const gainPercent = (gain: number, cost: number): number | undefined =>
  cost === 0 ? undefined : (gain / cost) * 100;

function add(target: Amounts, currency: string, amount: number) {
  target[currency] = (target[currency] ?? 0) + amount;
}

export interface Totals {
  value: Amounts;
  /** Coût et valeur des seules lignes dont le PRU est connu, pour un calcul de plus-value cohérent. */
  costKnown: Amounts;
  valueWithCost: Amounts;
}

export function computeTotals(holdings: Holding[]): Totals {
  const totals: Totals = { value: {}, costKnown: {}, valueWithCost: {} };
  for (const h of holdings) {
    add(totals.value, h.currency, holdingValue(h));
    const cost = holdingCost(h);
    if (cost !== undefined) {
      add(totals.costKnown, h.currency, cost);
      add(totals.valueWithCost, h.currency, holdingValue(h));
    }
  }
  return totals;
}

export interface Slice {
  key: string;
  label: string;
  value: number;
  percent: number;
}

/** Répartition de la valeur, pour une devise donnée, selon une clé de regroupement. */
export function breakdown(
  holdings: Holding[],
  currency: string,
  keyOf: (h: Holding) => string,
  labelOf: (key: string) => string,
): Slice[] {
  const sums = new Map<string, number>();
  let total = 0;
  for (const h of holdings) {
    if (h.currency !== currency) continue;
    const v = holdingValue(h);
    total += v;
    sums.set(keyOf(h), (sums.get(keyOf(h)) ?? 0) + v);
  }
  return [...sums.entries()]
    .map(([key, value]) => ({ key, label: labelOf(key), value, percent: total ? (value / total) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);
}

export const byAccount = (accounts: Account[]) => {
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  return (key: string) => names.get(key) ?? 'Plateforme inconnue';
};

export const byAssetClassKey = (h: Holding): AssetClass => h.assetClass;

/** Devise principale : celle qui porte la plus grande valeur (EUR par défaut). */
export function mainCurrency(holdings: Holding[]): string {
  const { value } = computeTotals(holdings);
  const entries = Object.entries(value).sort((a, b) => b[1] - a[1]);
  return entries[0]?.[0] ?? 'EUR';
}

export function matchesSearch(h: Holding, account: Account | undefined, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [h.name, h.symbol, h.notes, account?.name, account?.institution]
    .filter(Boolean)
    .some((s) => s!.toLowerCase().includes(q));
}
