import type { Holding, PortfolioData, StoredHolding, Transaction } from './types';

export const sortTransactions = (txs: Transaction[]) =>
  [...txs].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

/** Calcule quantité, PRU moyen pondéré et plus-value réalisée à partir des opérations. */
export function derivePosition(h: StoredHolding, txs: Transaction[]): Holding {
  let quantity = 0;
  let cost = 0;
  let costKnown = true;
  let realized = 0;
  let hasSell = false;
  for (const t of sortTransactions(txs)) {
    const fees = t.fees ?? 0;
    if (t.type === 'BUY') {
      if (t.price === undefined) costKnown = false;
      else cost += t.quantity * t.price + fees;
      quantity += t.quantity;
    } else {
      const q = Math.min(t.quantity, quantity);
      if (q <= 0) continue;
      hasSell = true;
      const avg = quantity > 0 ? cost / quantity : 0;
      if (costKnown && t.price !== undefined) realized += q * t.price - fees - q * avg;
      cost -= avg * q;
      quantity -= q;
    }
  }
  quantity = Number(quantity.toFixed(10));
  return {
    ...h,
    quantity,
    unitCost: costKnown && quantity > 0 ? cost / quantity : undefined,
    realizedGain: hasSell && costKnown ? realized : undefined,
  };
}

export function derivePositions(data: PortfolioData): Holding[] {
  const byHolding = new Map<string, Transaction[]>();
  for (const t of data.transactions) {
    const list = byHolding.get(t.holdingId) ?? [];
    list.push(t);
    byHolding.set(t.holdingId, list);
  }
  return data.holdings.map((h) => derivePosition(h, byHolding.get(h.id) ?? []));
}

/** Quantité détenue à une date, pour vérifier qu'une vente est possible. */
export function quantityAt(txs: Transaction[], holdingId: string, excludeId?: string): number {
  return sortTransactions(txs.filter((t) => t.holdingId === holdingId && t.id !== excludeId)).reduce(
    (q, t) => (t.type === 'BUY' ? q + t.quantity : Math.max(0, q - t.quantity)),
    0,
  );
}
