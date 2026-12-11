import { describe, expect, it } from 'vitest';
import { derivePosition, quantityAt } from './positions';
import { technicalSignal } from './signals';
import { valueHolding, findQuote, type MarketData, type Quote } from './market';
import type { StoredHolding, Transaction } from './types';
import { parsePortfolio } from '../storage/repository';
// @ts-expect-error script Node sans types
import { indicators, rsi, sma, parseRss } from '../../scripts/fetch-market.mjs';

const h: StoredHolding = {
  id: 'h',
  accountId: 'a',
  name: 'ETF',
  symbol: 'CW8',
  assetClass: 'ETF',
  currentPrice: 100,
  currency: 'EUR',
  priceUpdatedAt: '2026-01-01',
  createdAt: '2026-01-01',
};
let n = 0;
const tx = (p: Partial<Transaction>): Transaction => ({
  id: String(n++),
  holdingId: 'h',
  type: 'BUY',
  date: '2026-01-01',
  quantity: 1,
  price: 100,
  createdAt: `2026-01-01T00:00:0${n}`,
  ...p,
});

describe('positions', () => {
  it('calcule le PRU moyen pondéré avec les frais', () => {
    const pos = derivePosition(h, [tx({ quantity: 10, price: 100, fees: 10 }), tx({ quantity: 10, price: 120, date: '2026-02-01' })]);
    expect(pos.quantity).toBe(20);
    expect(pos.unitCost).toBeCloseTo(110.5);
  });

  it('une vente garde le PRU et calcule la plus-value réalisée', () => {
    const pos = derivePosition(h, [tx({ quantity: 10, price: 100 }), tx({ type: 'SELL', quantity: 4, price: 150, fees: 2, date: '2026-03-01' })]);
    expect(pos.quantity).toBe(6);
    expect(pos.unitCost).toBe(100);
    expect(pos.realizedGain).toBe(198);
  });

  it("trie par date, quel que soit l'ordre de saisie", () => {
    const pos = derivePosition(h, [tx({ type: 'SELL', quantity: 5, date: '2026-05-01' }), tx({ quantity: 5, date: '2026-01-01' })]);
    expect(pos.quantity).toBe(0);
  });

  it('PRU inconnu si un achat est sans prix', () => {
    expect(derivePosition(h, [tx({ price: undefined })]).unitCost).toBeUndefined();
  });

  it('quantité disponible pour une vente', () => {
    const txs = [tx({ quantity: 3 }), tx({ id: 's', type: 'SELL', quantity: 1 })];
    expect(quantityAt(txs, 'h')).toBe(2);
    expect(quantityAt(txs, 'h', 's')).toBe(3);
  });
});

describe('migration', () => {
  it("convertit l'ancien format en historique", () => {
    const d = parsePortfolio({
      accounts: [{ id: 'a', name: 'PEA', type: 'PEA' }],
      holdings: [{ ...h, quantity: 12, unitCost: 80 }],
    });
    expect(d.version).toBe(2);
    expect(d.transactions).toHaveLength(1);
    expect(d.transactions[0]).toMatchObject({ type: 'BUY', quantity: 12, price: 80, initial: true });
    expect(derivePosition(d.holdings[0], d.transactions).quantity).toBe(12);
  });
});

const quote = (p: Partial<Quote>): Quote => ({
  symbol: 'CW8.PA',
  name: 'MSCI World',
  kind: 'ETF',
  currency: 'EUR',
  updatedAt: '2026-12-11T10:00:00Z',
  price: 110,
  previousClose: 100,
  changePct: 10,
  perf1mPct: 2,
  perfYtdPct: 5,
  perf1yPct: 10,
  sma50: 105,
  sma200: 100,
  rsi14: 50,
  high52: 112,
  low52: 90,
  ...p,
});

describe('marché', () => {
  const market: MarketData = { generatedAt: '', news: [], quotes: { 'CW8.PA': quote({}) } };
  it('retrouve un ticker sans suffixe', () => {
    expect(findQuote(market, 'cw8')?.symbol).toBe('CW8.PA');
    expect(findQuote(market, 'XYZ')).toBeUndefined();
  });
  it('valorise au cours du marché avec la variation du jour', () => {
    const v = valueHolding({ ...h, quantity: 2, unitCost: 50 }, market);
    expect(v.live).toBe(true);
    expect(v.value).toBe(220);
    expect(v.gain).toBe(120);
    expect(v.dayChange).toBe(20);
  });
  it('signaux techniques', () => {
    expect(technicalSignal(quote({ rsi14: 25 }))!.tone).toBe('buy');
    expect(technicalSignal(quote({ price: 90, sma50: 95, sma200: 100, rsi14: 75 }))!.tone).toBe('sell');
    expect(technicalSignal(quote({ rsi14: 55, sma50: 99 }))!.tone).toBe('neutral');
  });
});

describe('script de données de marché', () => {
  it('moyenne et RSI', () => {
    expect(sma([1, 2, 3, 4], 2)).toBe(3.5);
    expect(rsi(Array.from({ length: 30 }, (_, i) => i), 14)).toBe(100);
  });
  it('indicateurs avec la séance en cours', () => {
    const closes = Array.from({ length: 260 }, (_, i) => 100 + i);
    const ts = closes.map((_, i) => 1_700_000_000 + i * 86400);
    const ind = indicators(closes, ts, 400, ts.at(-1));
    expect(ind.previousClose).toBe(358);
    expect(ind.price).toBe(400);
  });
  it('lit un flux RSS et ignore les liens non https', () => {
    const xml = '<rss><item><title><![CDATA[Titre &amp; co]]></title><link>https://ex.com/a</link><pubDate>Thu, 11 Dec 2026 10:00:00 GMT</pubDate></item><item><title>x</title><link>javascript:alert(1)</link></item></rss>';
    const items = parseRss(xml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Titre & co');
  });
});

import { searchCatalog, placeOf, CATALOG } from './catalog';

describe('catalogue', () => {
  it('trouve par nom sans accents, par alias et par ticker', () => {
    expect(searchCatalog('loreal')[0].symbol).toBe('OR.PA');
    expect(searchCatalog('msci world').map((e) => e.symbol)).toContain('CW8.PA');
    expect(searchCatalog('cw8')[0].symbol).toBe('CW8.PA');
    expect(searchCatalog('bitcoin')[0].symbol).toBe('BTC-EUR');
    expect(searchCatalog('google')[0].symbol).toBe('GOOGL');
    expect(searchCatalog('x')).toEqual([]);
  });
  it('place de cotation', () => {
    expect(placeOf('CW8.PA')).toBe('Paris');
    expect(placeOf('AAPL')).toBe('New York');
    expect(placeOf('BTC-EUR')).toBe('Crypto');
  });
  it('tickers uniques', () => {
    expect(new Set(CATALOG.map((e) => e.symbol)).size).toBe(CATALOG.length);
  });
});
