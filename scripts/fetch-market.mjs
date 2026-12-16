#!/usr/bin/env node
/**
 * Récupère les données de marché publiques (cours sur 1 an, actualités) et écrit
 * un fichier market.json servi avec l'application. Lancé par GitHub Actions :
 * aucune donnée personnelle n'est utilisée ici, seulement une liste fixe de titres.
 *
 * Usage : node scripts/fetch-market.mjs <fichier-de-sortie.json>
 */
import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';

const KIND = { ETF: 'ETF', ACTION: 'Action', CRYPTO: 'Crypto', MATIERE_PREMIERE: 'Matière première' };

/** Titres référencés dans l'application (src/data/catalog.json), plus les indices de référence. */
const CATALOG = JSON.parse(readFileSync(new URL('../src/data/catalog.json', import.meta.url), 'utf8'));

export const UNIVERSE = [
  { symbol: '^FCHI', name: 'CAC 40', kind: 'Indice' },
  { symbol: '^STOXX50E', name: 'Euro Stoxx 50', kind: 'Indice' },
  { symbol: '^GSPC', name: 'S&P 500', kind: 'Indice' },
  { symbol: '^IXIC', name: 'Nasdaq Composite', kind: 'Indice' },
  { symbol: 'GC=F', name: 'Or (once, USD)', kind: 'Change' },
  { symbol: 'EURUSD=X', name: 'Euro / Dollar', kind: 'Change' },
  // Taux de change pour convertir en euros les comptes tenus dans d'autres devises (non affichés).
  ...['AUD', 'GBP', 'CHF', 'CAD', 'JPY', 'NZD'].map((c) => ({ symbol: `EUR${c}=X`, name: `Euro / ${c}`, kind: 'Devise' })),
  ...CATALOG.map((c) => ({ symbol: c.symbol, name: c.name, kind: KIND[c.assetClass] ?? 'Autre', isin: c.isin })),
];

const UA = 'Mozilla/5.0 (compatible; investore-app/1.0)';

async function get(url, type = 'json', tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return type === 'json' ? await res.json() : await res.text();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
}

const round = (n, d = 4) => (n === null || n === undefined || !Number.isFinite(n) ? null : Number(n.toFixed(d)));

export function sma(values, n) {
  if (values.length < n) return null;
  return values.slice(-n).reduce((a, b) => a + b, 0) / n;
}

/** RSI de Wilder sur n périodes. */
export function rsi(values, n = 14) {
  if (values.length <= n) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= n; i++) {
    const d = values[i] - values[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= n;
  loss /= n;
  for (let i = n + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    gain = (gain * (n - 1) + Math.max(d, 0)) / n;
    loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

const pct = (a, b) => (a && b ? ((a - b) / b) * 100 : null);

/** Calcule les indicateurs à partir des clôtures (anciennes → récentes). */
export function indicators(closes, timestamps, price, marketTime) {
  const lastDay = (t) => new Date(t * 1000).toISOString().slice(0, 10);
  // Si la dernière bougie est celle de la séance en cours, la clôture précédente est l'avant-dernière.
  const sameSession = marketTime && timestamps.length && lastDay(timestamps.at(-1)) === lastDay(marketTime);
  const previousClose = sameSession ? closes.at(-2) : closes.at(-1);
  const series = sameSession ? [...closes.slice(0, -1), price] : [...closes, price];
  const year = new Date().getUTCFullYear();
  const ytdIdx = timestamps.findIndex((t) => new Date(t * 1000).getUTCFullYear() === year);
  return {
    price: round(price),
    previousClose: round(previousClose),
    changePct: round(pct(price, previousClose), 2),
    perf1mPct: round(pct(price, series.at(-22)), 2),
    perfYtdPct: ytdIdx > 0 ? round(pct(price, closes[ytdIdx - 1]), 2) : null,
    perf1yPct: round(pct(price, series[0]), 2),
    sma50: round(sma(series, 50)),
    sma200: round(sma(series, 200)),
    rsi14: round(rsi(series, 14), 1),
    high52: round(Math.max(...series)),
    low52: round(Math.min(...series)),
    spark: series.filter((_, i) => i % 5 === 0 || i === series.length - 1).slice(-52).map((v) => round(v, 2)),
  };
}

/** Places européennes en euros, par ordre de préférence, pour retrouver un titre par son ISIN. */
const EUR_EXCHANGES = ['PAR', 'AMS', 'GER', 'FRA', 'MIL', 'BRU'];

/** Ticker Yahoo d'un ISIN public du catalogue, si le ticker prévu ne répond pas. */
async function symbolForIsin(isin) {
  const json = await get(`https://query2.finance.yahoo.com/v1/finance/search?q=${isin}&quotesCount=10&newsCount=0`);
  const found = (json?.quotes ?? []).filter((q) => EUR_EXCHANGES.includes(q.exchange));
  found.sort((a, b) => EUR_EXCHANGES.indexOf(a.exchange) - EUR_EXCHANGES.indexOf(b.exchange));
  return found[0]?.symbol;
}

async function quote(item) {
  let first;
  try {
    first = await quoteOf(item, item.symbol);
    if (!item.isin || first.currency === 'EUR') return first;
  } catch (e) {
    if (!item.isin) throw e;
  }
  // Ticker absent ou pas en euros : on cherche une cotation en euros par l'ISIN, sinon on garde l'autre devise
  // (l'appli convertit avec le taux EUR/USD).
  try {
    const alt = await symbolForIsin(item.isin);
    if (alt && alt !== item.symbol) {
      console.log(`${item.symbol} → ${alt} (par ISIN)`);
      return { ...(await quoteOf(item, alt)), symbol: item.symbol };
    }
  } catch (e) {
    if (!first) throw e;
  }
  if (first) return first;
  throw new Error(`aucune cotation trouvée pour ${item.isin}`);
}

async function quoteOf(item, symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`;
  const json = await get(url);
  const r = json?.chart?.result?.[0];
  if (!r) throw new Error('réponse vide');
  const ts = r.timestamp ?? [];
  const raw = r.indicators?.quote?.[0]?.close ?? [];
  const closes = [];
  const times = [];
  raw.forEach((c, i) => {
    if (typeof c === 'number') {
      closes.push(c);
      times.push(ts[i]);
    }
  });
  const price = r.meta?.regularMarketPrice ?? closes.at(-1);
  return {
    symbol: item.symbol,
    name: item.name,
    kind: item.kind,
    currency: r.meta?.currency ?? null,
    updatedAt: r.meta?.regularMarketTime ? new Date(r.meta.regularMarketTime * 1000).toISOString() : null,
    ...indicators(closes, times, price, r.meta?.regularMarketTime),
  };
}

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();

export function parseRss(xml, limit = 10) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const tag = (t) => decode(m[1].match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] ?? '');
    const link = tag('link');
    if (!/^https:\/\//.test(link)) continue;
    const date = new Date(tag('pubDate'));
    items.push({
      title: tag('title'),
      link,
      source: tag('source') || null,
      publishedAt: Number.isNaN(date.getTime()) ? null : date.toISOString(),
    });
    if (items.length >= limit) break;
  }
  return items;
}

async function pool(items, size, fn) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (i < items.length) {
        const item = items[i++];
        out.push(await fn(item));
      }
    }),
  );
  return out;
}

/** Lignes « ; » d'un export CSV Euronext (guillemets gérés). */
export function parseEuronextCsv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = [];
    let cell = '';
    let q = false;
    for (const c of line) {
      if (c === '"') q = !q;
      else if (c === ';' && !q) {
        cells.push(cell.trim());
        cell = '';
      } else cell += c;
    }
    cells.push(cell.trim());
    rows.push(cells);
  }
  return rows;
}

/** Ordre de préférence des places quand un titre est coté plusieurs fois. */
const MARKET_RANK = ['Euronext Paris', 'Euronext Growth Paris', 'Euronext Amsterdam', 'Euronext Brussels', 'Euronext Milan', 'Euronext Global Equity Market', 'EuroTLX'];
const rank = (m) => (MARKET_RANK.indexOf(m) + 1 || MARKET_RANK.length + 1);

/**
 * Annuaire public ISIN → dernier cours en euros de tous les titres cotés sur Euronext
 * (actions européennes, et actions américaines cotées en euros). Le téléphone y cherche
 * lui-même ses titres : la liste de ce que l'utilisateur détient ne sort jamais de l'appareil.
 * Entrée : [nom, ticker, place, cours, date ou heure, genre] (genre « E » = fonds indiciel / ETP, « F » = autre fonds, « A » = action).
 */
export function buildDirectory(rows, out = {}, kind = 'A') {
  for (const r of rows) {
    const [name, isin, symbol, market, currency, , , , last, , , , , close, closeDate] = r;
    if (!ISIN_RE.test(isin ?? '') || currency !== 'EUR') continue;
    const price = Number(last) || Number(close);
    if (!Number.isFinite(price) || price <= 0) continue;
    const prev = out[isin];
    if (prev && rank(prev[2]) <= rank(market)) continue;
    out[isin] = [name, symbol, market, price, closeDate || null, kind];
  }
  return out;
}

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;

/**
 * Fichier « All tradable instruments » de la Deutsche Börse (Xetra, Börse Frankfurt) : quelques lignes
 * d'en-tête, puis un tableau « ; » dont on lit les colonnes par leur nom.
 */
export function parseT7Csv(text) {
  const rows = parseEuronextCsv(text);
  const h = rows.findIndex((r) => r.includes('ISIN') && r.includes('Mnemonic'));
  if (h < 0) return [];
  const head = rows[h];
  return rows.slice(h + 1).map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
}

/** Abréviations des noms Deutsche Börse (« ISHSIII-CORE MSCI WLD ») rendues lisibles et cherchables. */
export function readableName(name) {
  return name
    .replace(/^ISHS?[IVX]*[- ]+/i, 'iShares ')
    .replace(/^XTR\.?(\(IE\))?[- ]*/i, 'Xtrackers ')
    .replace(/^AIS-/i, 'Amundi ')
    .replace(/^AMU(NDI)?[- .]+/i, 'Amundi ')
    .replace(/^VANG(UARD)?[- .]+/i, 'Vanguard ')
    .replace(/^INV(ESCO)?\.?[- ]+/i, 'Invesco ')
    .replace(/^SPDR[- ]+/i, 'SPDR ')
    .replace(/^WISDOMTREE[- ]+|^WIS[- ]+/i, 'WisdomTree ')
    .replace(/\bWLD\b/g, 'WORLD')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Types d'instruments gardés : actions, certificats de dépôt, fonds indiciels et autres ETP (autres fonds ; pas d'obligations ni de warrants). */
const T7_KINDS = { CS: 'A', PS: 'A', DR: 'A', ADR: 'A', GDR: 'A', REIT: 'A', ETF: 'E', ETC: 'E', ETN: 'E', ETP: 'E', FUN: 'F' };

/** Ajoute à l'annuaire les titres cotés en euros d'une place allemande, quand l'ISIN n'y est pas déjà. */
export function addDeutscheBoerse(rows, market, out = {}) {
  const types = {};
  let added = 0;
  for (const r of rows) {
    const isin = r.ISIN;
    const type = (r['Instrument Type'] ?? '').toUpperCase();
    types[type] = (types[type] ?? 0) + 1;
    const kind = T7_KINDS[type];
    const currency = r.Currency ?? r['Settlement Currency'] ?? 'EUR';
    if (!kind || !ISIN_RE.test(isin ?? '') || !r.Mnemonic || (currency && currency !== 'EUR') || out[isin]) continue;
    if (r['Instrument Status'] && !/active/i.test(r['Instrument Status'])) continue;
    out[isin] = [readableName(r.Instrument || isin), r.Mnemonic, market, null, null, kind];
    added++;
  }
  return { added, types };
}

const DIRECTORY_SOURCES = [
  'https://live.euronext.com/en/pd_es/data/stocks/download?mics=dm_all_stock',
  // ETF de toutes les places Euronext (Paris, Amsterdam, Bruxelles, Milan, Lisbonne, Dublin, Oslo, EuroTLX).
  'https://live.euronext.com/pd_es/data/track/download?mics=XPAR,XAMS,XBRU,XMIL,XLIS,XDUB,XOSL,ETLX',
];

const DEUTSCHE_BOERSE_SOURCES = [
  ['Xetra', 'https://www.cashmarket.deutsche-boerse.com/resource/blob/1528/b52ea43a2edac92e8283d40645d1c076/data/t7-xetr-allTradableInstruments.csv'],
  ['Börse Frankfurt', 'https://www.cashmarket.deutsche-boerse.com/resource/blob/2289108/af62aa4116e6e5ec6953702081cea715/data/t7-xfra-BF-allTradableInstruments.csv'],
];

/** Suffixe Yahoo de chaque place Euronext (les places non listées n'ont pas de cours en séance). */
const YAHOO_SUFFIX = [
  [/Paris/, '.PA'],
  [/Amsterdam/, '.AS'],
  [/Brussels/, '.BR'],
  [/Milan/, '.MI'],
  [/Lisbon/, '.LS'],
  [/Dublin/, '.IR'],
  [/Oslo/, '.OL'],
  [/Xetra/, '.DE'],
  [/Frankfurt/, '.F'],
];
export function yahooSymbol(symbol, market) {
  const suffix = YAHOO_SUFFIX.find(([re]) => re.test(market ?? ''))?.[1];
  return suffix && symbol ? symbol.replace(/\s+/g, '-') + suffix : undefined;
}

/** Dernier cours et heure d'une réponse « spark » Yahoo (formats v7 et v8). */
export function sparkQuotes(json) {
  const out = {};
  for (const r of json?.spark?.result ?? []) {
    const m = r?.response?.[0]?.meta;
    if (m?.regularMarketPrice > 0 && m.regularMarketTime) out[r.symbol] = [m.regularMarketPrice, m.regularMarketTime, m.currency];
  }
  if (!json?.spark) {
    for (const [sym, v] of Object.entries(json ?? {})) {
      const t = v?.timestamp?.at(-1);
      const c = v?.close?.at(-1);
      if (c > 0 && t) out[sym] = [c, t, 'EUR'];
    }
  }
  return out;
}

/**
 * Cours en séance (≈ 15 min de décalage) de TOUS les titres de l'annuaire, par lots de 20 :
 * la liste interrogée est publique et complète, elle ne dit rien de ce que l'utilisateur détient.
 */
async function intraday(all) {
  const bySymbol = {};
  for (const [isin, e] of Object.entries(all)) {
    const y = yahooSymbol(e[1], e[2]);
    if (y) (bySymbol[y] ??= []).push(isin);
  }
  const symbols = Object.keys(bySymbol);
  const batches = [];
  for (let i = 0; i < symbols.length; i += 20) batches.push(symbols.slice(i, i + 20));
  let updated = 0;
  await pool(batches, 6, async (batch) => {
    try {
      const url = `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${batch.map(encodeURIComponent).join(',')}&range=1d&interval=1d`;
      const found = sparkQuotes(await get(url, 'json', 2));
      for (const [sym, [price, time, currency]] of Object.entries(found)) {
        if (currency && currency !== 'EUR') continue;
        for (const isin of bySymbol[sym] ?? []) {
          all[isin][3] = price;
          all[isin][4] = new Date(time * 1000).toISOString();
          updated++;
        }
      }
    } catch {
      /* lot indisponible : on garde la clôture Euronext */
    }
  });
  console.log(`Annuaire : ${updated}/${symbols.length} cours en séance via Yahoo.`);
  for (const isin of ['FR0000120271', 'FR0000121014']) if (all[isin]) console.log(`  ${all[isin].join(' | ')}`);
}

/** Texte d'une page HTML : balises retirées, entités courantes décodées, espaces réduits. */
export function htmlText(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&#8217;|&rsquo;/g, '’')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fiche publique d'un fonds d'épargne salariale (FCPE) : nom, ISIN, dernière valeur liquidative
 * et sa date (« Calculé au 11.12.26 »). Renvoie undefined si la page n'a pas ces informations.
 */
export function parseFundPage(html) {
  const text = htmlText(html);
  const isin = /Code ISIN\s*([A-Z]{2}[A-Z0-9]{9}\d)/.exec(text)?.[1];
  const nav = /Derni[eè]re valeur liquidative\s*([\d .]+,\d+)\s*EUR/i.exec(text)?.[1];
  const date = /Calcul[ée] au\s*(\d{2})\.(\d{2})\.(\d{2,4})/i.exec(text);
  // Le premier <h1> peut être un bandeau du site (« Notre site fait peau neuve ») : on prend le titre de la page.
  const title =
    /<meta[^>]+property="og:title"[^>]+content="([^"]*)"/i.exec(html)?.[1] ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const price = nav ? Number(nav.replace(/[ .]/g, '').replace(',', '.')) : NaN;
  if (!isin || !(price > 0)) return undefined;
  const year = date ? (date[3].length === 2 ? `20${date[3]}` : date[3]) : null;
  const name = title ? htmlText(title).replace(/\s+[-–|]\s+BNP Paribas.*$/i, '').trim() : '';
  return { isin, name: name || isin, price, date: date ? `${year}-${date[2]}-${date[1]}` : null };
}

/** Liens vers les fiches de fonds d'une page de liste. */
export function fundLinks(html, base) {
  const out = new Set();
  for (const m of html.matchAll(/href="([^"]*\/fonds\/[a-z0-9-]+\/?)"/gi)) {
    const url = new URL(m[1], base).href;
    if (url !== new URL(base).href) out.add(url);
  }
  return [...out];
}

/**
 * Fonds non cotés (épargne salariale) : gammes publiques complètes, dont chaque fiche donne la valeur
 * liquidative. On lit toute la gamme : rien ne dit quels fonds l'utilisateur détient.
 */
const FUND_RANGES = [['BNP Paribas ERE', 'https://epargne-retraite-entreprises.bnpparibas/fonds/']];

async function unlistedFunds(all) {
  for (const [market, list] of FUND_RANGES) {
    try {
      const links = fundLinks(await get(list, 'text', 2), list);
      let added = 0;
      await pool(links, 3, async (url) => {
        try {
          const f = parseFundPage(await get(url, 'text', 2));
          if (f && !all[f.isin]) {
            all[f.isin] = [f.name, '', market, f.price, f.date, 'F'];
            added++;
          }
        } catch {
          /* fiche indisponible */
        }
      });
      console.log(`Annuaire ${market} : +${added} fonds non cotés sur ${links.length} fiches.`);
      // Gamme publique complète : la liste des noms et cours lus sert de contrôle dans les journaux.
      for (const e of Object.values(all)) if (e[2] === market) console.log(`  ${e[0]} | ${e[3]} | ${e[4]}`);
    } catch (e) {
      console.log(`Annuaire indisponible (${market}) : ${e.message}`);
    }
  }
}

async function directory() {
  const all = {};
  for (const url of DIRECTORY_SOURCES) {
    try {
      // Même tri des places d'un fichier à l'autre (un titre de Paris ne doit pas être remplacé par EuroTLX).
      buildDirectory(parseEuronextCsv(await get(url, 'text', 2)), all, url.includes('/track/') ? 'E' : 'A');
    } catch (e) {
      console.log(`Annuaire indisponible (${url}) : ${e.message}`);
    }
  }
  console.log(`Annuaire Euronext : ${Object.keys(all).length} titres.`);
  // Titres absents d'Euronext (fonds indiciels de Francfort, actions américaines…), cotés en euros en Allemagne.
  for (const [market, url] of DEUTSCHE_BOERSE_SOURCES) {
    try {
      const { added, types } = addDeutscheBoerse(parseT7Csv(await get(url, 'text', 2)), market, all);
      console.log(`Annuaire ${market} : +${added} titres. Types lus : ${JSON.stringify(types)}`);
    } catch (e) {
      console.log(`Annuaire indisponible (${market}) : ${e.message}`);
    }
  }
  await intraday(all);
  await unlistedFunds(all);
  // Sans aucun cours (ni clôture Euronext ni cours Yahoo), un titre ne servirait à rien.
  for (const [isin, e] of Object.entries(all)) if (!(e[3] > 0)) delete all[isin];
  const byMarket = {};
  for (const e of Object.values(all)) byMarket[e[2]] = (byMarket[e[2]] ?? 0) + 1;
  console.log(`Annuaire par place (avec cours) : ${JSON.stringify(byMarket)}`);
  return all;
}

async function main(outFile, directoryFile) {
  const errors = [];
  const quotes = {};
  await pool(UNIVERSE, 4, async (item) => {
    try {
      quotes[item.symbol] = await quote(item);
    } catch (e) {
      errors.push(`${item.symbol}: ${e.message}`);
    }
  });

  let news = [];
  try {
    const q = encodeURIComponent('bourse OR "marchés financiers" OR CAC 40 when:2d');
    news = parseRss(await get(`https://news.google.com/rss/search?q=${q}&hl=fr&gl=FR&ceid=FR:fr`, 'text'), 12);
  } catch (e) {
    errors.push(`actualités: ${e.message}`);
  }

  // Actualités par titre (actions uniquement), en anglais via Yahoo Finance.
  await pool(
    UNIVERSE.filter((u) => u.kind === 'Action' && quotes[u.symbol]),
    4,
    async (u) => {
      try {
        const xml = await get(
          `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(u.symbol)}&region=US&lang=en-US`,
          'text',
          2,
        );
        quotes[u.symbol].news = parseRss(xml, 3);
      } catch {
        /* facultatif */
      }
    },
  );

  const data = { generatedAt: new Date().toISOString(), quotes, news, errors };
  await writeFile(outFile, JSON.stringify(data));
  console.log(`${Object.keys(quotes).length}/${UNIVERSE.length} cours, ${news.length} actualités.`);
  if (errors.length) console.log('Erreurs :\n' + errors.join('\n'));
  // Contrôle : cours convertis (dollars) et cryptos, avec leur heure, pour vérifier la fraîcheur dans les journaux.
  for (const q of Object.values(quotes)) {
    if (q.currency !== 'EUR' || q.kind === 'Crypto') console.log(`  ${q.symbol} ${q.price} ${q.currency} @ ${q.updatedAt}`);
  }
  if (directoryFile) {
    const items = await directory();
    await writeFile(directoryFile, JSON.stringify({ generatedAt: new Date().toISOString(), items }));
    console.log(`Annuaire : ${Object.keys(items).length} titres cotés en euros (actions et ETF).`);
  }
  if (Object.keys(quotes).length === 0) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv[2] ?? 'market.json', process.argv[3]);
}
