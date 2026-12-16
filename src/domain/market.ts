import { findByIsin } from './catalog';
import type { Holding } from './types';

export interface NewsItem {
  title: string;
  link: string;
  source: string | null;
  publishedAt: string | null;
}

export interface Quote {
  symbol: string;
  name: string;
  kind: string;
  currency: string | null;
  updatedAt: string | null;
  price: number | null;
  previousClose: number | null;
  changePct: number | null;
  perf1mPct: number | null;
  perfYtdPct: number | null;
  perf1yPct: number | null;
  sma50: number | null;
  sma200: number | null;
  rsi14: number | null;
  high52: number | null;
  low52: number | null;
  spark?: number[];
  news?: NewsItem[];
  /** Cours de clôture de la dernière séance seulement (annuaire Euronext), pas de cours en séance. */
  closeOnly?: boolean;
}

export interface MarketData {
  generatedAt: string;
  quotes: Record<string, Quote>;
  news: NewsItem[];
  /**
   * Annuaire public ISIN → [nom, ticker, place, dernier cours en euros, date] de tous
   * les titres cotés sur Euronext (fichier directory.json). Le téléphone y cherche ses
   * propres titres : rien ne part vers un serveur.
   */
  directory?: Record<string, DirectoryEntry>;
}

/** [nom, ticker de la place, place, dernier cours en euros, date ou heure ISO, genre « E » (ETF/ETP), « F » (autre fonds) ou « A » (action)]. */
export type DirectoryEntry = [string, string, string, number, string | null, ('A' | 'E' | 'F')?];

/** Cours tiré de l'annuaire Euronext (cours de clôture, sans indicateurs). */
export function fromDirectory(market: MarketData | null, isin: string | undefined): Quote | undefined {
  const d = isin ? market?.directory?.[isin] : undefined;
  if (!d) return undefined;
  const [name, symbol, place, price, time] = d;
  // Heure ISO = cours en séance relevé par le serveur ; sinon clôture Euronext de la veille.
  const intraday = !!time && time.includes('T');
  return {
    symbol,
    name: `${name} (${place})`,
    kind: 'Annuaire',
    currency: 'EUR',
    updatedAt: intraday ? time : market!.generatedAt,
    closeOnly: !intraday,
    price,
    previousClose: null,
    changePct: null,
    perf1mPct: null,
    perfYtdPct: null,
    perf1yPct: null,
    sma50: null,
    sma200: null,
    rsi14: null,
    high52: null,
    low52: null,
  };
}

/** Variantes usuelles d'un ticker saisi par l'utilisateur (CW8 → CW8.PA, BTC → BTC-EUR…). */
export function findQuote(market: MarketData | null, symbol: string | undefined): Quote | undefined {
  if (!market || !symbol) return undefined;
  const s = symbol.trim().toUpperCase();
  const q = market.quotes;
  return q[s] ?? q[`${s}.PA`] ?? q[`${s}-EUR`] ?? Object.values(q).find((x) => x.symbol.split('.')[0] === s);
}

export interface Valued extends Holding {
  quote?: Quote;
  /** Le prix vient-il du marché (et non d'une saisie) ? */
  live: boolean;
  value: number;
  cost?: number;
  gain?: number;
  gainPct?: number;
  dayChange?: number;
  dayChangePct?: number;
}

/** Nombre d'unités de `currency` pour 1 euro (EURUSD=X, EURAUD=X…), si le cours est connu. */
function perEuro(market: MarketData | null, currency: string): number | undefined {
  if (currency === 'EUR') return 1;
  const p = market?.quotes[`EUR${currency}=X`]?.price;
  return p ? p : undefined;
}

/** Taux de conversion d'une devise vers une autre (en passant par l'euro). */
export function fxRate(market: MarketData | null, from: string | null, to: string): number | undefined {
  if (!from || from === to) return from ? 1 : undefined;
  const a = perEuro(market, from);
  const b = perEuro(market, to);
  return a && b ? b / a : undefined;
}

/** Valorise une ligne avec le cours du marché, converti dans la devise de la ligne si besoin. */
export function valueHolding(h: Holding, market: MarketData | null): Valued {
  // Sans ticker saisi, l'ISIN (repris d'un import) suffit à retrouver le cours.
  const candidates = [findQuote(market, h.symbol), findQuote(market, findByIsin(h.isin)?.symbol), fromDirectory(market, h.isin)].filter(
    (q): q is Quote => !!q && q.price !== null,
  );
  // Un cours en séance d'abord (une clôture de la veille seulement en dernier recours), dans la devise
  // de la ligne si possible (ex. Nvidia en euros), sinon converti (dollars → euros).
  const usable = (q: Quote) => fxRate(market, q.currency, h.currency) !== undefined;
  const pick = (list: Quote[]) => list.find((q) => q.currency === h.currency) ?? list.find(usable);
  const quote = pick(candidates.filter((q) => !q.closeOnly)) ?? pick(candidates.filter((q) => q.closeOnly));
  const rate = quote ? fxRate(market, quote.currency, h.currency) : undefined;
  const live = !!quote && rate !== undefined;
  const price = live ? quote!.price! * rate! : h.currentPrice;
  const value = h.quantity * price;
  const cost = h.unitCost === undefined ? undefined : h.quantity * h.unitCost;
  const gain = cost === undefined ? undefined : value - cost;
  const prev = live && quote!.previousClose ? quote!.previousClose * rate! : null;
  return {
    ...h,
    currentPrice: price,
    priceUpdatedAt: live && quote!.updatedAt ? quote!.updatedAt : h.priceUpdatedAt,
    quote,
    live,
    value,
    cost,
    gain,
    gainPct: gain !== undefined && cost ? (gain / cost) * 100 : undefined,
    dayChange: prev ? h.quantity * (price - prev) : undefined,
    dayChangePct: prev ? ((price - prev) / prev) * 100 : undefined,
  };
}

/**
 * Fraîcheur du cours d'une ligne : 'none' = aucun cours de marché (prix d'achat ou saisi),
 * 'old' = clôture de la veille ou cours de plus de 20 heures (marché fermé…), 'fresh' sinon.
 */
export function priceFreshness(v: Pick<Valued, 'live' | 'priceUpdatedAt' | 'quote'>, now = Date.now()): 'fresh' | 'old' | 'none' {
  if (!v.live) return 'none';
  if (v.quote?.closeOnly) return 'old';
  const t = v.priceUpdatedAt ? new Date(v.priceUpdatedAt).getTime() : NaN;
  if (Number.isNaN(t)) return 'old';
  return now - t > 20 * 3600 * 1000 ? 'old' : 'fresh';
}

export interface Sum {
  value: number;
  cost: number;
  gain: number;
  dayChange: number;
  /** Valeur de veille des lignes dont la variation du jour est connue. */
  dayBase: number;
  dayKnown: boolean;
}

/** Totaux pour les lignes d'une devise donnée. */
export function sum(rows: Valued[], currency: string): Sum {
  const s: Sum = { value: 0, cost: 0, gain: 0, dayChange: 0, dayBase: 0, dayKnown: false };
  for (const r of rows) {
    if (r.currency !== currency) continue;
    s.value += r.value;
    if (r.cost !== undefined) {
      s.cost += r.cost;
      s.gain += r.gain!;
    }
    if (r.dayChange !== undefined) {
      s.dayKnown = true;
      s.dayChange += r.dayChange;
      s.dayBase += r.value - r.dayChange;
    }
  }
  return s;
}
