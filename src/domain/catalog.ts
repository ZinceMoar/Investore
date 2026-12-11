import raw from '../data/catalog.json';
import type { AssetClass } from './types';

export interface CatalogEntry {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  currency: string;
  aliases?: string[];
  isin?: string;
}

export const CATALOG = raw as CatalogEntry[];

const BY_ISIN = new Map(CATALOG.filter((e) => e.isin).map((e) => [e.isin!, e]));
/** Titre du catalogue correspondant à un code ISIN (lu dans un import). */
export const findByIsin = (isin: string | undefined) => (isin ? BY_ISIN.get(isin) : undefined);

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, ' ')
    .trim();

const index = CATALOG.map((e) => {
  const parts = [e.name, e.symbol, ...(e.aliases ?? [])].map(norm);
  // Chaque libellé aussi sans espaces : « loreal » trouve « L'Oréal », « sp500 » trouve « S&P 500 ».
  const text = [...parts, ...parts.map((p) => p.replace(/[ &]/g, ''))].join(' | ');
  return { e, symbol: norm(e.symbol.replace(/\.[A-Z]+$|-EUR$/, '')), text };
});

/** Recherche par nom, ticker ou alias, insensible aux accents. Les tickers exacts passent en premier. */
export function searchCatalog(query: string, limit = 8): CatalogEntry[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const words = q.split(' ');
  return index
    .map((x) => {
      if (!words.every((w) => x.text.includes(w))) return null;
      const score = x.symbol === q ? 0 : x.text.startsWith(q) ? 1 : norm(x.e.name).includes(q) ? 2 : 3;
      return { e: x.e, score };
    })
    .filter((x): x is { e: CatalogEntry; score: number } => x !== null)
    .sort((a, b) => a.score - b.score || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map((x) => x.e);
}

const PLACES: Record<string, string> = {
  PA: 'Paris',
  AS: 'Amsterdam',
  DE: 'Francfort',
  MC: 'Madrid',
  SW: 'Zurich',
  CO: 'Copenhague',
};

/** Place de cotation lisible à partir du suffixe du ticker. */
export function placeOf(symbol: string): string {
  if (symbol.endsWith('-EUR')) return 'Crypto';
  const suffix = symbol.split('.')[1];
  return suffix ? (PLACES[suffix] ?? suffix) : 'New York';
}
