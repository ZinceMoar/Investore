/**
 * Import des investissements depuis un fichier exporté par une autre application
 * (Trade Republic, Boursorama…) ou un tableau copié-collé.
 * Tout est analysé ici, dans le navigateur : rien n'est envoyé ailleurs.
 */
import { findByIsin } from './catalog';
import { searchSecurities } from './search';
import type { Account, AccountType, AssetClass, PortfolioData, StoredHolding, Transaction, TransactionType } from './types';
import { today } from './types';

// ---------------------------------------------------------------------------
// Lecture du texte (CSV, TSV, tableau collé)
// ---------------------------------------------------------------------------

const DELIMS = [';', ',', '\t', '|'];

function countOutsideQuotes(line: string, d: string) {
  let n = 0;
  let q = false;
  for (const c of line) {
    if (c === '"') q = !q;
    else if (c === d && !q) n++;
  }
  return n;
}

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 15);
  let best = ',';
  let bestScore = -1;
  for (const d of DELIMS) {
    const counts = sample.map((l) => countOutsideQuotes(l, d));
    const max = Math.max(...counts);
    if (max === 0) continue;
    // Le bon séparateur revient le même nombre de fois sur la plupart des lignes.
    const same = counts.filter((c) => c === max).length;
    const score = same * 100 + max;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

/** Découpe un texte CSV/TSV en tableau de cellules (gère les guillemets). */
export function parseTable(text: string): string[][] {
  const clean = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const lines = clean.split('\n').filter((l) => l.trim() !== '');
  if (lines.length === 0) return [];
  const d = detectDelimiter(lines);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (q) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === '') {
      q = true;
      cell = '';
    } else if (c === d) {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n') {
      row.push(cell.trim());
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell.trim());
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

/** Nombre écrit à la française (« 1 234,56 € ») ou à l'anglaise (« 1,234.56 »). */
export function parseNumber(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  let s = raw.replace(/[\s  ]/g, '').replace(/[€$£%]|EUR|USD|GBP|CHF/gi, '');
  if (s === '' || s === '-') return undefined;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith('-')) {
    neg = true;
    s = s.slice(0, -1);
  }
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    s = (s.match(/,/g)!.length > 1 ? s.replace(/,/g, '') : s.replace(',', '.'));
  } else if (lastDot >= 0 && s.match(/\./g)!.length > 1) {
    s = s.replace(/\./g, '');
  }
  if (!/^[+-]?\d*\.?\d+(e[+-]?\d+)?$/i.test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : undefined;
}

/** Date AAAA-MM-JJ à partir de « 2024-05-15T12:15Z », « 15/05/2024 », « 15.05.24 »… */
export function parseDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const mo = m[2].padStart(2, '0');
    const d = m[1].padStart(2, '0');
    if (Number(mo) > 12 || Number(d) > 31) return undefined;
    return `${y}-${mo}-${d}`;
  }
  return undefined;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const ISIN_RE = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/;

// ---------------------------------------------------------------------------
// Correspondance des colonnes
// ---------------------------------------------------------------------------

export const FIELDS = {
  date: 'Date',
  type: 'Type d’opération',
  name: 'Nom du titre',
  isin: 'ISIN / code',
  quantity: 'Quantité',
  price: 'Prix unitaire / PRU',
  amount: 'Montant',
  fees: 'Frais',
  currency: 'Devise',
} as const;
export type Field = keyof typeof FIELDS;
/** Pour chaque information, l'indice de la colonne du fichier (ou -1). */
export type ColumnMap = Record<Field, number>;

const SYNONYMS: Record<Field, string[]> = {
  date: ['date', 'date operation', 'date d operation', 'date execution', 'date valeur', 'datetime', 'jour'],
  type: ['type', 'operation', 'sens', 'nature', 'type d operation', 'libelle operation', 'transaction'],
  name: ['name', 'nom', 'libelle', 'valeur', 'titre', 'instrument', 'produit', 'support', 'designation', 'actif', 'description'],
  isin: ['isin', 'code isin', 'symbol', 'code', 'code valeur', 'ticker', 'symbole'],
  quantity: ['quantite', 'qte', 'shares', 'quantity', 'nombre', 'nb titres', 'nombre de titres', 'parts', 'nb parts'],
  price: ['pru', 'prix de revient', 'prix de revient unitaire', 'prix moyen', 'pam', 'cours moyen', 'prix unitaire', 'cours d execution', 'prix', 'price', 'cours'],
  amount: ['montant', 'amount', 'montant net', 'net', 'total', 'montant brut'],
  fees: ['frais', 'fee', 'fees', 'commission', 'courtage'],
  currency: ['devise', 'currency', 'monnaie'],
};

/** Devine quelle colonne contient quoi, d'après les en-têtes. */
export function guessColumns(headers: string[]): ColumnMap {
  const h = headers.map(norm);
  const used = new Set<number>();
  const map = {} as ColumnMap;
  // Ordre : les champs aux noms les plus spécifiques d'abord.
  const order: Field[] = ['isin', 'quantity', 'fees', 'currency', 'date', 'price', 'amount', 'type', 'name'];
  for (const f of order) {
    let idx = -1;
    for (const syn of SYNONYMS[f]) {
      idx = h.findIndex((x, i) => !used.has(i) && x === syn);
      if (idx >= 0) break;
    }
    if (idx < 0) {
      for (const syn of SYNONYMS[f]) {
        idx = h.findIndex((x, i) => !used.has(i) && (x.startsWith(syn + ' ') || x.endsWith(' ' + syn)));
        if (idx >= 0) break;
      }
    }
    if (idx >= 0) used.add(idx);
    map[f] = idx;
  }
  return map;
}

/** Ligne d'en-tête : la première ligne surtout faite de texte, suivie de lignes de même largeur. */
export function findHeaderRow(table: string[][]): number {
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    const r = table[i];
    const filled = r.filter((c) => c !== '');
    if (filled.length < 2) continue;
    const texty = filled.filter((c) => parseNumber(c) === undefined && !parseDate(c)).length;
    if (texty / filled.length >= 0.7 && (table[i + 1]?.length ?? 0) >= filled.length - 1) return i;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Informations bancaires : jamais conservées
// ---------------------------------------------------------------------------

/** En-têtes de colonnes qui contiennent des informations bancaires ou personnelles. */
const SENSITIVE_RE =
  /\b(iban|bic|swift|rib|counterparty\w*|beneficiaire|benef\w*|emetteur|donneur|payment reference|reference virement|ref virement|mcc\w*|card\w*|carte|transaction id|id transaction|account number|numero de compte|n de compte|titulaire)\b/;

/** Colonnes de l'export Trade Republic utiles à l'import ; toutes les autres sont écartées. */
const TR_KEEP = new Set(['datetime', 'date', 'account_type', 'category', 'type', 'asset_class', 'name', 'symbol', 'shares', 'price', 'amount', 'fee', 'tax', 'currency']);

const toTsv = (table: string[][]) => table.map((r) => r.map((c) => c.replace(/[\t\n]/g, ' ').replace(/"/g, '')).join('\t')).join('\n');

/**
 * Retire d'un fichier les informations bancaires (IBAN, nom et IBAN des
 * contreparties, références de virement, cartes…) avant toute analyse.
 * Le texte rendu est le seul conservé par l'application, et seulement le temps
 * de l'import.
 */
export function sanitize(text: string): { text: string; removed: string[] } {
  const table = parseTable(text);
  if (table.length === 0) return { text: '', removed: [] };
  const hi = findHeaderRow(table);
  const headers = table[hi];
  const tr = isTradeRepublic(headers);
  const keep = headers.map((h) => (tr ? TR_KEEP.has(h.trim().toLowerCase()) : !SENSITIVE_RE.test(norm(h.replace(/_/g, ' ')))));
  // On signale les colonnes réellement bancaires (pas fx_rate, account_type…).
  const isBank = (h: string) => SENSITIVE_RE.test(norm(h.replace(/_/g, ' '))) || norm(h) === 'description';
  const removed = headers.filter((h, i) => !keep[i] && isBank(h));
  const kept = headers.filter((_, i) => keep[i]).map((h) => h.trim().toLowerCase());
  const symIdx = kept.indexOf('symbol');
  const nameIdx = kept.indexOf('name');
  const out = table.slice(hi).map((r, ri) => {
    // Colonnes en trop sans en-tête : rien d'utile, on les retire aussi.
    const cells = r.slice(0, headers.length).filter((_, i) => keep[i]);
    // Sur un virement, Trade Republic met le nom de l'émetteur dans « name » : sans titre, on l'efface.
    if (tr && ri > 0 && symIdx >= 0 && nameIdx >= 0 && !cells[symIdx]) cells[nameIdx] = '';
    return cells;
  });
  return { text: toTsv(out), removed };
}

// ---------------------------------------------------------------------------
// Conversion en opérations
// ---------------------------------------------------------------------------

export interface ImportedRow {
  /** AAAA-MM-JJ ; absent pour une position sans date (relevé de positions). */
  date?: string;
  type: TransactionType;
  name: string;
  isin?: string;
  quantity: number;
  price?: number;
  fees?: number;
  currency: string;
  assetClass?: AssetClass;
  /** Compte indiqué par le fichier (colonne account_type de Trade Republic, ou PEA/CTO lu dans un PDF). */
  account?: string;
  /** Courtier reconnu dans le document (avis d'opéré PDF). */
  broker?: string;
}

export interface ParsedImport {
  /** Format reconnu automatiquement, ou « generic » (colonnes devinées). */
  format: 'traderepublic' | 'generic' | 'pdf';
  /** Historique d'opérations, ou simple liste de positions actuelles. */
  kind: 'operations' | 'positions';
  headers: string[];
  columns: ColumnMap;
  rows: ImportedRow[];
  /** Lignes ignorées (dividendes, virements, frais…), par libellé. */
  skipped: Record<string, number>;
}

const BUY_RE = /\b(achat|buy|bought|acquisition|souscription|kauf|purchase|savings ?plan|sparplan|investissement|versement programme|plan d investissement)\b/;
const SELL_RE = /\b(vente|sell|sold|cession|verkauf|sale|rachat|remboursement)\b/;
const IGNORE_RE = /\b(dividend\w*|divid|coupon|interest|interet\w*|tax\w*|impot|fee|fees|frais|virement|transfer|deposit|withdraw\w*|retrait|depot|card|carte|cash|distribution|prelevement|droits de garde|commission)\b/;

const TR_CLASS: Record<string, AssetClass> = {
  STOCK: 'ACTION',
  EQUITY: 'ACTION',
  SHARE: 'ACTION',
  ETF: 'ETF',
  FUND: 'ETF',
  ETP: 'ETF',
  CRYPTO: 'CRYPTO',
  BOND: 'OBLIGATION',
  DERIVATIVE: 'AUTRE',
};

export function guessAssetClass(name: string, hint?: string): AssetClass {
  if (hint) {
    const k = hint.toUpperCase();
    for (const [key, cls] of Object.entries(TR_CLASS)) if (k.includes(key)) return cls;
  }
  const n = norm(name);
  if (/\b(etf|ucits|tracker|msci|ishs|ish|lyx|xtr|amun|s p 500|stoxx|index|indice|amundi|ishares|lyxor|vanguard|xtrackers|spdr|bnp paribas easy)\b/.test(n)) return 'ETF';
  if (/\b(bitcoin|ethereum|solana|crypto|btc|eth)\b/.test(n)) return 'CRYPTO';
  return 'ACTION';
}

const label = (s: string) => s.trim() || '(sans type)';

/** Reconnaît l'export « transactions » de Trade Republic. */
function isTradeRepublic(headers: string[]) {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  return h.has('shares') && h.has('asset_class') && (h.has('datetime') || h.has('category'));
}

function tradeRepublicRows(headers: string[], body: string[][]) {
  const col = (n: string) => headers.findIndex((h) => h.trim().toLowerCase() === n);
  const c = {
    date: col('date') >= 0 ? col('date') : col('datetime'),
    datetime: col('datetime'),
    category: col('category'),
    type: col('type'),
    cls: col('asset_class'),
    account: col('account_type'),
    name: col('name'),
    symbol: col('symbol'),
    shares: col('shares'),
    price: col('price'),
    amount: col('amount'),
    fee: col('fee'),
    currency: col('currency'),
    tax: col('tax'),
  };
  const rows: ImportedRow[] = [];
  const skipped: Record<string, number> = {};
  for (const r of body) {
    const type = r[c.type] ?? '';
    const t = norm(type.replace(/_/g, ' '));
    const shares = parseNumber(r[c.shares]);
    const amount = parseNumber(r[c.amount]);
    const name = r[c.name] ?? '';
    let dir: TransactionType | undefined;
    if (SELL_RE.test(t)) dir = 'SELL';
    else if (BUY_RE.test(t)) dir = 'BUY';
    else if (!IGNORE_RE.test(t) && norm(r[c.category] ?? '') !== 'cash' && shares && name) {
      // Type inconnu mais des titres échangés : le sens se lit au signe du montant.
      dir = amount !== undefined && amount > 0 ? 'SELL' : shares < 0 ? 'SELL' : 'BUY';
    }
    if (!dir || !shares || !name) {
      skipped[label(type)] = (skipped[label(type)] ?? 0) + 1;
      continue;
    }
    const qty = Math.abs(shares);
    // Frais de courtage + taxe sur les transactions financières (achats d'actions françaises).
    const fee = Math.abs(parseNumber(r[c.fee]) ?? 0) + Math.abs(parseNumber(r[c.tax]) ?? 0);
    let price = parseNumber(r[c.price]);
    if ((price === undefined || price === 0) && amount !== undefined) price = Math.abs(amount) / qty;
    const symbol = r[c.symbol] ?? '';
    rows.push({
      date: parseDate(r[c.date]) ?? parseDate(r[c.datetime]),
      type: dir,
      name,
      isin: ISIN_RE.exec(symbol)?.[1],
      quantity: qty,
      price: price === undefined ? undefined : Math.abs(price),
      fees: fee ? Number(fee.toFixed(4)) : undefined,
      currency: (r[c.currency] || 'EUR').toUpperCase(),
      assetClass: guessAssetClass(name, r[c.cls]),
      account: r[c.account] || undefined,
    });
  }
  return { rows, skipped };
}

/** Applique une correspondance de colonnes choisie (ou devinée) aux lignes du fichier. */
export function mapRows(body: string[][], cols: ColumnMap): { rows: ImportedRow[]; skipped: Record<string, number>; kind: ParsedImport['kind'] } {
  const kind: ParsedImport['kind'] = cols.date >= 0 ? 'operations' : 'positions';
  const rows: ImportedRow[] = [];
  const skipped: Record<string, number> = {};
  const get = (r: string[], f: Field) => (cols[f] >= 0 ? (r[cols[f]] ?? '') : '');
  for (const r of body) {
    const type = get(r, 'type');
    const t = norm(type);
    let qty = parseNumber(get(r, 'quantity'));
    const amount = parseNumber(get(r, 'amount'));
    const rawName = get(r, 'name');
    const code = get(r, 'isin');
    const isin = ISIN_RE.exec(code)?.[1] ?? ISIN_RE.exec(rawName)?.[1];
    const name = rawName.replace(ISIN_RE, '').replace(/\s{2,}/g, ' ').replace(/^[\s\-–:]+|[\s\-–:]+$/g, '') || code;
    let dir: TransactionType | undefined;
    if (cols.type >= 0 && t) {
      if (SELL_RE.test(t)) dir = 'SELL';
      else if (BUY_RE.test(t)) dir = 'BUY';
    } else if (qty !== undefined) {
      dir = qty < 0 ? 'SELL' : 'BUY';
    }
    if (!dir || !qty || !name || (kind === 'operations' && !parseDate(get(r, 'date')))) {
      const why = cols.type >= 0 ? label(type) : !qty ? 'sans quantité' : 'illisible';
      skipped[why] = (skipped[why] ?? 0) + 1;
      continue;
    }
    qty = Math.abs(qty);
    const fees = parseNumber(get(r, 'fees'));
    let price = parseNumber(get(r, 'price'));
    if (price === undefined && amount !== undefined) price = Math.max(0, Math.abs(amount) - (dir === 'BUY' ? Math.abs(fees ?? 0) : -Math.abs(fees ?? 0))) / qty;
    rows.push({
      date: parseDate(get(r, 'date')),
      type: dir,
      name,
      isin,
      quantity: qty,
      price: price === undefined ? undefined : Math.abs(price),
      fees: fees ? Math.abs(fees) : undefined,
      currency: (get(r, 'currency').match(/[A-Za-z]{3}/)?.[0] ?? 'EUR').toUpperCase(),
      assetClass: guessAssetClass(name),
    });
  }
  return { rows, skipped, kind };
}

/** Analyse un fichier ou un tableau collé. */
export function parseImport(text: string, columns?: ColumnMap): ParsedImport {
  const table = parseTable(sanitize(text).text);
  if (table.length < 2) throw new Error('Aucun tableau trouvé : vérifiez le fichier ou le texte collé.');
  const hi = findHeaderRow(table);
  const headers = table[hi];
  const body = table.slice(hi + 1);
  if (!columns && isTradeRepublic(headers)) {
    const { rows, skipped } = tradeRepublicRows(headers, body);
    return { format: 'traderepublic', kind: 'operations', headers, columns: guessColumns(headers), rows, skipped };
  }
  const cols = columns ?? guessColumns(headers);
  const { rows, skipped, kind } = mapRows(body, cols);
  return { format: 'generic', kind, headers, columns: cols, rows, skipped };
}

// ---------------------------------------------------------------------------
// Fusion dans le portefeuille
// ---------------------------------------------------------------------------

export interface ImportSummary {
  newHoldings: number;
  newTransactions: number;
  duplicates: number;
}

const close = (a: number | undefined, b: number | undefined) =>
  a === b || (a !== undefined && b !== undefined && Math.abs(a - b) <= Math.max(1e-6, Math.abs(a) * 1e-4));

/** Ticker du catalogue quand le nom désigne sans ambiguïté un seul titre suivi. */
function catalogSymbol(name: string): string | undefined {
  const hits = searchSecurities(name, null, 2);
  return hits.length === 1 ? hits[0].symbol : undefined;
}

/**
 * Ajoute les opérations importées à une plateforme. Les titres sont retrouvés
 * par ISIN puis par nom ; une opération déjà présente n'est pas ajoutée deux
 * fois, on peut donc réimporter un fichier sans créer de doublons.
 */
export function applyImport(
  data: PortfolioData,
  accountId: string,
  rows: ImportedRow[],
  newId: () => string = () => crypto.randomUUID(),
): { data: PortfolioData; summary: ImportSummary } {
  const nowIso = new Date().toISOString();
  const holdings = [...data.holdings];
  const transactions = [...data.transactions];
  const summary: ImportSummary = { newHoldings: 0, newTransactions: 0, duplicates: 0 };
  const sorted = [...rows].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));

  const find = (r: ImportedRow) =>
    holdings.find(
      (h) =>
        h.accountId === accountId &&
        ((r.isin && h.isin === r.isin) || (!(r.isin && h.isin) && norm(h.name) === norm(r.name))),
    );

  for (const r of sorted) {
    let h = find(r);
    if (!h) {
      const created: StoredHolding = {
        id: newId(),
        accountId,
        name: r.name,
        isin: r.isin,
        symbol: findByIsin(r.isin)?.symbol ?? catalogSymbol(r.name),
        assetClass: r.assetClass ?? guessAssetClass(r.name),
        currentPrice: r.price ?? 0,
        currency: r.currency,
        priceUpdatedAt: r.date ? new Date(r.date).toISOString() : nowIso,
        createdAt: nowIso,
      };
      holdings.push(created);
      summary.newHoldings++;
      h = created;
    } else if (r.isin && !h.isin) {
      const withIsin = { ...h, isin: r.isin };
      holdings[holdings.indexOf(h)] = withIsin;
      h = withIsin;
    }
    const date = r.date ?? today();
    const holdingId = h.id;
    const dup = transactions.some(
      (t) => t.holdingId === holdingId && t.type === r.type && t.date === date && close(t.quantity, r.quantity) && close(t.price, r.price),
    );
    if (dup) {
      summary.duplicates++;
      continue;
    }
    transactions.push({
      id: newId(),
      holdingId,
      type: r.type,
      date,
      quantity: r.quantity,
      price: r.price,
      fees: r.fees,
      note: 'Importé',
      initial: r.date ? undefined : true,
      createdAt: nowIso,
    } satisfies Transaction);
    summary.newTransactions++;
    // Le prix le plus récent sert de dernier prix connu.
    if (r.price !== undefined && (!h.priceUpdatedAt || date >= h.priceUpdatedAt.slice(0, 10))) {
      holdings[holdings.indexOf(h)] = { ...h, currentPrice: r.price, priceUpdatedAt: new Date(date).toISOString() };
    }
  }
  return { data: { ...data, holdings, transactions }, summary };
}

/** Aperçu : quantité nette et PRU par titre, pour vérifier avant d'importer. */
export function previewPositions(rows: ImportedRow[]) {
  const map = new Map<string, { name: string; isin?: string; currency: string; quantity: number; cost: number; costKnown: boolean; ops: number }>();
  for (const r of [...rows].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))) {
    const key = r.isin ?? norm(r.name);
    const p = map.get(key) ?? { name: r.name, isin: r.isin, currency: r.currency, quantity: 0, cost: 0, costKnown: true, ops: 0 };
    p.ops++;
    if (r.type === 'BUY') {
      p.quantity += r.quantity;
      if (r.price === undefined) p.costKnown = false;
      else p.cost += r.quantity * r.price + (r.fees ?? 0);
    } else {
      const q = Math.min(r.quantity, p.quantity);
      const avg = p.quantity > 0 ? p.cost / p.quantity : 0;
      p.cost -= avg * q;
      p.quantity -= q;
    }
    map.set(key, p);
  }
  return [...map.values()]
    .map((p) => ({ ...p, quantity: Number(p.quantity.toFixed(8)), unitCost: p.costKnown && p.quantity > 0 ? p.cost / p.quantity : undefined }))
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// Choix automatique de la plateforme
// ---------------------------------------------------------------------------

export type ImportTarget = { accountId: string } | { create: { name: string; institution: string; type: AccountType } };

export interface ImportGroup {
  /** Plateforme choisie automatiquement, ou absente si l'appli ne peut pas deviner. */
  target?: ImportTarget;
  rows: ImportedRow[];
}

const sameInstitution = (a: Account, institution: string) => {
  const n = norm(institution).replace(/ /g, '');
  return norm(a.institution).replace(/ /g, '').includes(n) || norm(a.name).replace(/ /g, '').includes(n);
};

/**
 * Range les lignes importées dans la bonne plateforme sans rien demander :
 * - export Trade Republic : la plateforme Trade Republic existante du bon type
 *   (PEA ou compte-titres), sinon elle est créée ;
 * - autre fichier : la plateforme qui détient déjà ces titres, ou la seule
 *   plateforme existante ; sinon on laisse l'utilisateur choisir.
 */
export function autoTargets(data: PortfolioData, parsed: ParsedImport): ImportGroup[] {
  const accounts = data.accounts;
  if (parsed.format === 'traderepublic' || parsed.format === 'pdf') {
    const groups = new Map<string, ImportedRow[]>();
    for (const r of parsed.rows) {
      const broker = parsed.format === 'traderepublic' ? 'Trade Republic' : (r.broker ?? '');
      const k = `${broker}|${r.account ?? ''}`;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return [...groups.entries()].map(([k, rows]) => {
      const [broker, acct] = k.split('|');
      if (!broker) return { rows, target: guessExisting(data, rows) };
      const known = /pea/i.test(acct) ? 'PEA' : acct === 'CTO' || /default/i.test(acct) ? 'CTO' : undefined;
      const mine = accounts.filter((a) => sameInstitution(a, broker));
      const found = mine.find((a) => a.type === (known ?? 'CTO')) ?? (mine.length === 1 && (groups.size === 1 || !known) ? mine[0] : undefined);
      if (found) return { rows, target: { accountId: found.id } };
      // Type de compte inconnu et rien d'existant : on laisse choisir.
      if (!known && parsed.format === 'pdf') return { rows, target: guessExisting(data, rows) };
      const type: AccountType = known ?? 'CTO';
      return { rows, target: { create: { name: type === 'PEA' ? `${broker} · PEA` : broker, institution: broker, type } } };
    });
  }
  return [{ rows: parsed.rows, target: guessExisting(data, parsed.rows) }];
}

/** Plateforme dont l'utilisateur détient déjà le plus de titres du fichier. */
function guessExisting(data: PortfolioData, rows: ImportedRow[]): ImportTarget | undefined {
  {
    const keys = new Set(rows.flatMap((r) => [r.isin, norm(r.name)].filter(Boolean) as string[]));
    const score = new Map<string, number>();
    for (const h of data.holdings) {
      if ((h.isin && keys.has(h.isin)) || keys.has(norm(h.name))) score.set(h.accountId, (score.get(h.accountId) ?? 0) + 1);
    }
    const best = [...score.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) return { accountId: best[0] };
  }
  return data.accounts.length === 1 ? { accountId: data.accounts[0].id } : undefined;
}
