#!/usr/bin/env node
/**
 * Récupère les données de marché publiques (cours sur 1 an, actualités) et écrit
 * un fichier market.json servi avec l'application. Lancé par GitHub Actions :
 * aucune donnée personnelle n'est utilisée ici, seulement une liste fixe de titres.
 *
 * Usage : node scripts/fetch-market.mjs <fichier-de-sortie.json>
 */
import { writeFile } from 'node:fs/promises';

export const UNIVERSE = [
  // Indices et grands ETF
  { symbol: '^FCHI', name: 'CAC 40', kind: 'Indice' },
  { symbol: '^STOXX50E', name: 'Euro Stoxx 50', kind: 'Indice' },
  { symbol: '^GSPC', name: 'S&P 500', kind: 'Indice' },
  { symbol: '^IXIC', name: 'Nasdaq Composite', kind: 'Indice' },
  { symbol: 'CW8.PA', name: 'Amundi MSCI World (PEA)', kind: 'ETF' },
  { symbol: 'EWLD.PA', name: 'Amundi PEA Monde MSCI World', kind: 'ETF' },
  { symbol: 'WPEA.PA', name: 'iShares MSCI World Swap PEA', kind: 'ETF' },
  { symbol: 'ESE.PA', name: 'BNP Paribas Easy S&P 500', kind: 'ETF' },
  { symbol: 'PUST.PA', name: 'Amundi PEA Nasdaq-100', kind: 'ETF' },
  { symbol: 'PAEEM.PA', name: 'Amundi PEA Émergents', kind: 'ETF' },
  { symbol: 'IWDA.AS', name: 'iShares Core MSCI World', kind: 'ETF' },
  { symbol: 'VWCE.DE', name: 'Vanguard FTSE All-World', kind: 'ETF' },
  // Actions françaises
  { symbol: 'MC.PA', name: 'LVMH', kind: 'Action' },
  { symbol: 'TTE.PA', name: 'TotalEnergies', kind: 'Action' },
  { symbol: 'AIR.PA', name: 'Airbus', kind: 'Action' },
  { symbol: 'OR.PA', name: "L'Oréal", kind: 'Action' },
  { symbol: 'RMS.PA', name: 'Hermès', kind: 'Action' },
  { symbol: 'SAN.PA', name: 'Sanofi', kind: 'Action' },
  { symbol: 'SU.PA', name: 'Schneider Electric', kind: 'Action' },
  { symbol: 'AI.PA', name: 'Air Liquide', kind: 'Action' },
  { symbol: 'BNP.PA', name: 'BNP Paribas', kind: 'Action' },
  { symbol: 'SAF.PA', name: 'Safran', kind: 'Action' },
  { symbol: 'EL.PA', name: 'EssilorLuxottica', kind: 'Action' },
  { symbol: 'CS.PA', name: 'AXA', kind: 'Action' },
  { symbol: 'DG.PA', name: 'Vinci', kind: 'Action' },
  { symbol: 'KER.PA', name: 'Kering', kind: 'Action' },
  { symbol: 'STLAP.PA', name: 'Stellantis', kind: 'Action' },
  { symbol: 'CAP.PA', name: 'Capgemini', kind: 'Action' },
  // Actions américaines
  { symbol: 'AAPL', name: 'Apple', kind: 'Action' },
  { symbol: 'MSFT', name: 'Microsoft', kind: 'Action' },
  { symbol: 'NVDA', name: 'Nvidia', kind: 'Action' },
  { symbol: 'AMZN', name: 'Amazon', kind: 'Action' },
  { symbol: 'GOOGL', name: 'Alphabet', kind: 'Action' },
  { symbol: 'META', name: 'Meta', kind: 'Action' },
  { symbol: 'TSLA', name: 'Tesla', kind: 'Action' },
  // Crypto, or, change
  { symbol: 'BTC-EUR', name: 'Bitcoin', kind: 'Crypto' },
  { symbol: 'ETH-EUR', name: 'Ethereum', kind: 'Crypto' },
  { symbol: 'SOL-EUR', name: 'Solana', kind: 'Crypto' },
  { symbol: 'GC=F', name: 'Or (once)', kind: 'Matière première' },
  { symbol: 'EURUSD=X', name: 'Euro / Dollar', kind: 'Change' },
];

const UA = 'Mozilla/5.0 (compatible; investor-app/1.0)';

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

async function quote(item) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(item.symbol)}?range=1y&interval=1d`;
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

async function main(outFile) {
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
  if (Object.keys(quotes).length === 0) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv[2] ?? 'market.json');
}
