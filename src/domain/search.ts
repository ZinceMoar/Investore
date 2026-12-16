import { CATALOG, findByIsin, type CatalogEntry } from './catalog';
import type { DirectoryEntry, MarketData } from './market';

/** Résultat de recherche : un titre du catalogue ou de l'annuaire public (Euronext, Xetra, Francfort). */
export interface SecurityHit extends CatalogEntry {
  /** Place de cotation lisible (Paris, Xetra…). */
  place: string;
  /** Dernier cours connu en euros (annuaire), quand il n'y a pas de cours détaillé. */
  price?: number;
}

export const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;

/** Le texte saisi est-il un code ISIN (espaces et minuscules tolérés) ? Renvoie le code nettoyé. */
export function asIsin(query: string): string | undefined {
  const s = query.replace(/\s+/g, '').toUpperCase();
  return ISIN_RE.test(s) ? s : undefined;
}

export const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, ' ')
    .trim();

/** Suffixe Yahoo de chaque place (même table que scripts/fetch-market.mjs). */
const SUFFIX: [RegExp, string, string][] = [
  [/Paris/, '.PA', 'Paris'],
  [/Amsterdam/, '.AS', 'Amsterdam'],
  [/Brussels/, '.BR', 'Bruxelles'],
  [/Milan/, '.MI', 'Milan'],
  [/Lisbon/, '.LS', 'Lisbonne'],
  [/Dublin/, '.IR', 'Dublin'],
  [/Oslo/, '.OL', 'Oslo'],
  [/Xetra/, '.DE', 'Xetra'],
  [/Frankfurt/, '.F', 'Francfort'],
];

const PLACES: Record<string, string> = { PA: 'Paris', AS: 'Amsterdam', DE: 'Xetra', F: 'Francfort', MC: 'Madrid', SW: 'Zurich', CO: 'Copenhague', MI: 'Milan', BR: 'Bruxelles' };

/** Place de cotation lisible à partir du suffixe du ticker. */
export function placeOf(symbol: string): string {
  if (symbol.endsWith('-EUR')) return 'Crypto';
  const suffix = symbol.split('.')[1];
  return suffix ? (PLACES[suffix] ?? suffix) : 'New York';
}

/** Entrée de l'annuaire sous forme de résultat de recherche (ticker au format Yahoo quand la place est connue). */
export function fromEntry(isin: string, d: DirectoryEntry): SecurityHit {
  const [name, symbol, market, price, , kind] = d;
  const s = SUFFIX.find(([re]) => re.test(market));
  const catalog = findByIsin(isin);
  return {
    symbol: catalog?.symbol ?? (s ? symbol.replace(/\s+/g, '-') + s[1] : symbol),
    name: catalog?.name ?? name,
    assetClass: catalog?.assetClass ?? (kind === 'E' || /\b(UCITS|ETF|ETC|ETN)\b/i.test(name) ? 'ETF' : kind === 'F' ? 'FONDS' : 'ACTION'),
    currency: 'EUR',
    isin,
    place: s?.[2] ?? market.replace(/^Euronext /, ''),
    price,
  };
}

interface Indexed {
  hit: () => SecurityHit;
  symbol: string;
  name: string;
  text: string;
  isin?: string;
}

const keyText = (parts: string[]) => {
  const n = parts.map(norm);
  // Chaque libellé aussi sans espaces : « loreal » trouve « L'Oréal », « sp500 » trouve « S&P 500 ».
  return [...n, ...n.map((p) => p.replace(/[ &]/g, ''))].join(' | ');
};

const catalogIndex: Indexed[] = CATALOG.map((e) => {
  const hit = { ...e, place: placeOf(e.symbol) };
  return {
    hit: () => hit,
    symbol: norm(e.symbol.replace(/\.[A-Z]+$|-EUR$/, '')),
    name: norm(e.name),
    text: keyText([e.name, e.symbol, ...(e.aliases ?? []), e.isin ?? '']),
    isin: e.isin,
  };
});

const directoryIndexes = new WeakMap<object, Indexed[]>();
function directoryIndex(directory: NonNullable<MarketData['directory']>): Indexed[] {
  let idx = directoryIndexes.get(directory);
  if (!idx) {
    const known = new Set(CATALOG.map((e) => e.isin).filter(Boolean));
    idx = Object.entries(directory)
      .filter(([isin]) => !known.has(isin))
      .map(([isin, d]) => ({
        hit: () => fromEntry(isin, d),
        symbol: norm(d[1]),
        name: norm(d[0]),
        text: keyText([d[0], d[1], isin]),
        isin,
      }));
    directoryIndexes.set(directory, idx);
  }
  return idx;
}

/**
 * Recherche par nom, ticker, alias ou code ISIN, insensible aux accents, dans le catalogue puis dans
 * l'annuaire public téléchargé avec les cours. Tout se fait sur l'appareil : rien de ce qui est tapé ne part.
 */
export function searchSecurities(query: string, market: MarketData | null, limit = 8): SecurityHit[] {
  const isin = asIsin(query);
  if (isin) {
    const c = catalogIndex.find((x) => x.isin === isin);
    const d = market?.directory?.[isin];
    // Le catalogue a un ticker suivi en détail ; l'annuaire, lui, donne le dernier cours en euros.
    if (c) return [{ ...c.hit(), price: d?.[3] }];
    return d ? [fromEntry(isin, d)] : [];
  }
  const q = norm(query);
  if (q.length < 2) return [];
  const words = q.split(' ');
  const all = market?.directory ? [...catalogIndex, ...directoryIndex(market.directory)] : catalogIndex;
  const found: { x: Indexed; score: number; order: number }[] = [];
  all.forEach((x, order) => {
    if (!words.every((w) => x.text.includes(w))) return;
    const score = x.symbol === q ? 0 : x.text.startsWith(q) ? 1 : x.name.includes(q) ? 2 : 3;
    found.push({ x, score, order });
  });
  // À score égal, le catalogue (titres suivis en détail) passe avant l'annuaire, puis l'ordre alphabétique.
  const isCatalog = (o: number) => (o < catalogIndex.length ? 0 : 1);
  return found
    .sort((a, b) => a.score - b.score || isCatalog(a.order) - isCatalog(b.order) || a.x.name.localeCompare(b.x.name))
    .slice(0, limit)
    .map((f) => f.x.hit());
}
