import { describe, expect, it } from 'vitest';
import { breakdown, computeTotals, holdingGain, holdingValue, mainCurrency, matchesSearch } from './portfolio';
import type { Account, Holding } from './types';
import { parsePortfolio } from '../storage/repository';

const acc = (id: string, name: string): Account => ({ id, name, institution: 'Banque', type: 'PEA', createdAt: '' });
const h = (p: Partial<Holding>): Holding => ({
  id: Math.random().toString(),
  accountId: 'a1',
  name: 'Ligne',
  assetClass: 'ETF',
  quantity: 1,
  currentPrice: 100,
  currency: 'EUR',
  priceUpdatedAt: '2026-01-01',
  createdAt: '',
  ...p,
});

describe('portfolio', () => {
  it('calcule valeur et plus-value', () => {
    const x = h({ quantity: 10, unitCost: 80, currentPrice: 100 });
    expect(holdingValue(x)).toBe(1000);
    expect(holdingGain(x)).toBe(200);
    expect(holdingGain(h({}))).toBeUndefined();
  });

  it('additionne par devise et isole les lignes sans PRU', () => {
    const t = computeTotals([
      h({ quantity: 2, currentPrice: 50, unitCost: 40 }),
      h({ currentPrice: 300 }),
      h({ currentPrice: 10, currency: 'USD' }),
    ]);
    expect(t.value).toEqual({ EUR: 400, USD: 10 });
    expect(t.costKnown).toEqual({ EUR: 80 });
    expect(t.valueWithCost).toEqual({ EUR: 100 });
  });

  it('répartit par plateforme', () => {
    const accounts = [acc('a1', 'PEA'), acc('a2', 'Assurance-vie')];
    const slices = breakdown(
      [h({ currentPrice: 300 }), h({ accountId: 'a2', currentPrice: 100 }), h({ currentPrice: 5, currency: 'USD' })],
      'EUR',
      (x) => x.accountId,
      (k) => accounts.find((a) => a.id === k)!.name,
    );
    expect(slices.map((s) => [s.label, s.percent])).toEqual([
      ['PEA', 75],
      ['Assurance-vie', 25],
    ]);
  });

  it('choisit la devise principale', () => {
    expect(mainCurrency([])).toBe('EUR');
    expect(mainCurrency([h({ currency: 'USD', currentPrice: 1000 }), h({})])).toBe('USD');
  });

  it('recherche dans la ligne et la plateforme', () => {
    expect(matchesSearch(h({ symbol: 'CW8' }), undefined, 'cw8')).toBe(true);
    expect(matchesSearch(h({}), acc('a1', 'PEA Boursorama'), 'bourso')).toBe(true);
    expect(matchesSearch(h({}), acc('a1', 'PEA'), 'binance')).toBe(false);
  });
});

describe('import', () => {
  it('valide un export', () => {
    const data = parsePortfolio({ accounts: [acc('a1', 'PEA')], holdings: [h({ id: 'h1' })] });
    expect(data.holdings[0].id).toBe('h1');
  });
  it('rejette une ligne rattachée à une plateforme inconnue', () => {
    expect(() => parsePortfolio({ accounts: [], holdings: [h({})] })).toThrow(/plateforme inconnue/);
  });
  it('rejette un fichier quelconque', () => {
    expect(() => parsePortfolio({ foo: 1 })).toThrow();
  });
});
