/**
 * Comptes bancaires rémunérés (livrets, comptes épargne) : solde, intérêts
 * mensuels et rendement observé. Le solde est converti en euros pour les totaux.
 */
import { findHeaderRow, parseDate, parseNumber, parseTable } from './importer';
import { fxRate, type MarketData, type Valued } from './market';
import type { CashAccount, CashEntry } from './types';

const byDate = (a: CashEntry, b: CashEntry) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);

/**
 * Solde actuel : dernier solde relevé, plus les intérêts versés après cette date
 * (un solde relevé inclut déjà les intérêts versés avant).
 */
export function cashBalance(entries: CashEntry[]): { balance: number; date?: string } {
  const sorted = [...entries].sort(byDate);
  const last = [...sorted].reverse().find((e) => e.kind === 'BALANCE');
  let balance = last?.amount ?? 0;
  let date = last?.date;
  for (const e of sorted) {
    if (e.kind !== 'INTEREST' || (last && e.date <= last.date)) continue;
    balance += e.amount;
    date = e.date;
  }
  return { balance, date };
}

export interface MonthInterest {
  /** AAAA-MM */
  month: string;
  amount: number;
  entries: CashEntry[];
}

/** Intérêts regroupés par mois, du plus récent au plus ancien. */
export function interestByMonth(entries: CashEntry[]): MonthInterest[] {
  const map = new Map<string, MonthInterest>();
  for (const e of [...entries].sort(byDate)) {
    if (e.kind !== 'INTEREST') continue;
    const month = e.date.slice(0, 7);
    const m = map.get(month) ?? { month, amount: 0, entries: [] };
    m.amount += e.amount;
    m.entries.push(e);
    map.set(month, m);
  }
  return [...map.values()].sort((a, b) => b.month.localeCompare(a.month));
}

const addMonths = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

export interface InterestStats {
  total: number;
  /** Mois en cours. */
  thisMonth: number;
  /** 12 derniers mois (mois en cours compris). */
  last12: number;
  /** Rendement annuel observé en %, d'après les intérêts des derniers mois et le solde. */
  observedYield?: number;
}

export function interestStats(entries: CashEntry[], balance: number, today = new Date().toLocaleDateString('sv-SE')): InterestStats {
  const months = interestByMonth(entries);
  const current = today.slice(0, 7);
  const from = addMonths(current, -11);
  const total = months.reduce((t, m) => t + m.amount, 0);
  const thisMonth = months.find((m) => m.month === current)?.amount ?? 0;
  const recent = months.filter((m) => m.month >= from && m.month <= current);
  const last12 = recent.reduce((t, m) => t + m.amount, 0);
  // Rendement sur les mois couverts (jusqu'à 12), ramené à l'année.
  let observedYield: number | undefined;
  if (recent.length > 0 && balance > 0) {
    const oldest = recent[recent.length - 1].month;
    const [y1, m1] = oldest.split('-').map(Number);
    const [y2, m2] = recent[0].month.split('-').map(Number);
    const span = (y2 - y1) * 12 + (m2 - m1) + 1;
    observedYield = ((last12 / span) * 12 * 100) / balance;
  }
  return { total, thisMonth, last12, observedYield };
}

export interface CashRow extends Valued {
  cash: {
    account: CashAccount;
    entries: CashEntry[];
    /** Solde dans la devise du compte. */
    balance: number;
    balanceDate?: string;
    /** Taux de conversion utilisé (devise du compte → euros), absent si inconnu. */
    rate?: number;
    stats: InterestStats;
  };
}

export const isCashRow = (r: Valued): r is CashRow => 'cash' in r;

/**
 * Ligne de portefeuille pour un compte bancaire, valorisée en euros quand le taux
 * de change est connu (sinon dans la devise du compte). Les intérêts perçus
 * comptent comme gain « depuis l'achat ».
 */
export function valueCash(account: CashAccount, all: CashEntry[], market: MarketData | null, target = 'EUR'): CashRow {
  const entries = all.filter((e) => e.cashId === account.id);
  const { balance, date } = cashBalance(entries);
  const stats = interestStats(entries, balance);
  const rate = fxRate(market, account.currency, target);
  const k = rate ?? 1;
  const currency = rate !== undefined ? target : account.currency;
  const value = balance * k;
  const gain = stats.total * k;
  const cost = value - gain;
  return {
    id: account.id,
    accountId: account.accountId,
    name: account.name,
    assetClass: 'LIQUIDITES',
    currentPrice: value,
    currency,
    priceUpdatedAt: date ?? account.createdAt,
    notes: account.notes,
    createdAt: account.createdAt,
    quantity: 1,
    unitCost: cost,
    live: false,
    value,
    cost,
    gain,
    gainPct: cost > 0 ? (gain / cost) * 100 : undefined,
    cash: { account, entries, balance, balanceDate: date, rate, stats },
  };
}

// ---------------------------------------------------------------------------
// Import d'un relevé bancaire (CSV Westpac et autres), lu sur l'appareil
// ---------------------------------------------------------------------------

export interface BankStatement {
  /** Intérêts versés détectés (date + montant seulement, aucun libellé gardé). */
  interests: { date: string; amount: number }[];
  /** Dernier solde du relevé, si la colonne existe. */
  lastBalance?: { date: string; amount: number };
  /** Nombre de lignes d'opérations lues. */
  lines: number;
}

const INTEREST_RE = /\b(interest|interets?|intérêts?|bonus interest|interest paid|int paid|credit interest)\b/i;
/** Intérêts débiteurs, frais : à ne pas compter. */
const NOT_INTEREST_RE = /\b(debit interest|interest charged?|overdraft|fee|frais|agios)\b/i;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const amount = (s: string | undefined) => parseNumber(s?.replace(/AUD|NZD|CAD|\$/gi, ''));

/**
 * Lit un relevé CSV : colonnes repérées par leur en-tête (Date, Narrative/Libellé,
 * Credit/Debit Amount ou Montant, Balance/Solde). Sans en-tête, devine la date,
 * le montant et le libellé (format « date, montant, libellé, solde »).
 */
export function parseBankStatement(text: string): BankStatement {
  const table = parseTable(text);
  if (table.length === 0) return { interests: [], lines: 0 };
  const h = findHeaderRow(table);
  const headers = table[h].map(norm);
  const hasHeader = headers.some((c) => /date/.test(c));
  const find = (re: RegExp) => headers.findIndex((c) => re.test(c));
  let iDate = hasHeader ? find(/date/) : -1;
  let iDesc = hasHeader ? find(/narrative|description|libelle|details?|transaction|memo|reference/) : -1;
  let iCredit = hasHeader ? find(/credit/) : -1;
  let iDebit = hasHeader ? find(/debit/) : -1;
  let iAmount = hasHeader && iCredit < 0 ? find(/^(amount|montant)\b|\b(amount|montant)$/) : -1;
  let iBalance = hasHeader ? find(/balance|solde/) : -1;
  const body = hasHeader ? table.slice(h + 1) : table;
  if (!hasHeader) {
    // Format sans en-tête : première colonne de dates, première colonne de nombres, plus longue colonne de texte.
    const sample = body.slice(0, 10);
    const width = Math.max(...sample.map((r) => r.length));
    const share = (i: number, test: (c: string) => boolean) => sample.filter((r) => r[i] && test(r[i])).length / sample.length;
    const cols = [...Array(width).keys()];
    iDate = cols.find((i) => share(i, (c) => !!parseDate(c)) > 0.6) ?? -1;
    const numeric = cols.filter((i) => i !== iDate && share(i, (c) => amount(c) !== undefined) > 0.6);
    iAmount = numeric[0] ?? -1;
    iBalance = numeric[1] ?? -1;
    iDesc = cols
      .filter((i) => i !== iDate && !numeric.includes(i))
      .sort((a, b) => sample.reduce((t, r) => t + (r[b]?.length ?? 0), 0) - sample.reduce((t, r) => t + (r[a]?.length ?? 0), 0))[0] ?? -1;
  }
  if (iDate < 0 || (iCredit < 0 && iAmount < 0)) {
    throw new Error("Relevé non reconnu : il faut au moins une colonne de dates et une colonne de montants.");
  }

  const interests: BankStatement['interests'] = [];
  const balances: { date: string; amount: number }[] = [];
  let lines = 0;
  for (const r of body) {
    const date = parseDate(r[iDate]);
    if (!date) continue;
    lines++;
    const credit = iCredit >= 0 ? amount(r[iCredit]) : undefined;
    const debit = iDebit >= 0 ? amount(r[iDebit]) : undefined;
    const value = iAmount >= 0 ? amount(r[iAmount]) : credit !== undefined ? credit : debit !== undefined ? -Math.abs(debit) : undefined;
    const desc = iDesc >= 0 ? (r[iDesc] ?? '') : r.join(' ');
    if (value !== undefined && value > 0 && INTEREST_RE.test(desc) && !NOT_INTEREST_RE.test(desc)) {
      interests.push({ date, amount: Math.round(value * 100) / 100 });
    }
    const bal = iBalance >= 0 ? amount(r[iBalance]) : undefined;
    if (bal !== undefined) balances.push({ date, amount: bal });
  }
  // Relevé du plus récent au plus ancien (Westpac) ou l'inverse : le solde final est celui
  // de la dernière opération du jour le plus récent.
  let lastBalance: BankStatement['lastBalance'];
  if (balances.length) {
    const newestFirst = balances[0].date > balances[balances.length - 1].date;
    const list = newestFirst ? balances : [...balances].reverse();
    lastBalance = list.reduce((best, b) => (b.date > best.date ? b : best), list[0]);
  }
  return { interests: interests.sort((a, b) => a.date.localeCompare(b.date)), lastBalance, lines };
}

/** Écarte les intérêts déjà enregistrés (même date, même montant). */
export function newInterests(existing: CashEntry[], found: BankStatement['interests']) {
  const seen = new Set(existing.filter((e) => e.kind === 'INTEREST').map((e) => `${e.date}|${e.amount.toFixed(2)}`));
  return found.filter((f) => !seen.has(`${f.date}|${f.amount.toFixed(2)}`));
}
