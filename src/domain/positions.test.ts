import { describe, expect, it } from 'vitest';
import { derivePosition, quantityAt } from './positions';
import { technicalSignal } from './signals';
import { valueHolding, findQuote, priceFreshness, type MarketData, type Quote } from './market';
import type { Holding, StoredHolding, Transaction } from './types';
import { parsePortfolio } from '../storage/repository';
// @ts-expect-error script Node sans types
import { addDeutscheBoerse, buildDirectory, fundLinks, parseFundPage, indicators, parseT7Csv, readableName, parseEuronextCsv, rsi, sma, parseRss, sparkQuotes, yahooSymbol } from '../../scripts/fetch-market.mjs';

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

import { CATALOG } from './catalog';
import { placeOf, searchSecurities } from './search';
const searchCatalog = (q: string) => searchSecurities(q, null);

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

describe('annuaire Euronext (script de marché)', () => {
  it('garde les cotations en euros, la place préférée et le dernier cours', () => {
    const csv = `Name;ISIN;Symbol;Market;Currency;"Open Price";"High Price";"low Price";"last Price";"last Trade MIC Time";"Time Zone";Volume;Turnover;"Closing Price";"Closing Price DateTime"
"European Equities"
"11 Dec 2026"
2CRSI;FR0013341781;AL2SI;"Euronext Growth Paris";EUR;19.31;19.43;18.92;19.12;" 17:35";CET;94019;1802879.15;19.12;
"3030 DVD";NO0010955917;DVD;"Euronext Growth Oslo";NOK;2.53;2.575;2.425;2.43;" 16:25";CET;2757597;6897585.35;2.43;
"3D SYSTEMS CORP";US88554D2053;4DDD;EuroTLX;EUR;1.337;1.337;1.337;1.337;" 12:31";CET;300;401.10;1.119;
"3D SYSTEMS CORP";US88554D2053;1DDD;"Euronext Global Equity Market";EUR;1.202;1.321;1.139;1.139;" 17:30";CET;1;1;1.139;
"AB SCIENCE BSA";FR001400ZRT0;ABBS;"Euronext Paris";EUR;-;-;-;-;-;CET;-;-;-;-`;
    const d = buildDirectory(parseEuronextCsv(csv));
    expect(Object.keys(d).sort()).toEqual(['FR0013341781', 'US88554D2053']);
    expect(d.FR0013341781).toEqual(['2CRSI', 'AL2SI', 'Euronext Growth Paris', 19.12, null, 'A']);
    expect(d.US88554D2053[1]).toBe('1DDD');
  });
});

describe('fraîcheur des cours', () => {
  const now = Date.parse('2026-12-11T15:00:00Z');
  it('signale une ligne sans cours, un cours ancien ou une clôture', () => {
    expect(priceFreshness({ live: false, priceUpdatedAt: '2026-12-11T14:59:00Z' }, now)).toBe('none');
    expect(priceFreshness({ live: true, priceUpdatedAt: '2026-12-11T14:40:00Z' }, now)).toBe('fresh');
    expect(priceFreshness({ live: true, priceUpdatedAt: '2026-12-09T16:30:00Z' }, now)).toBe('old');
    const quote = { closeOnly: true } as Quote;
    expect(priceFreshness({ live: true, priceUpdatedAt: '2026-12-11T14:59:00Z', quote }, now)).toBe('old');
  });
});

describe('choix du cours', () => {
  const base = { symbol: '', name: '', kind: 'Action', previousClose: null, changePct: null, perf1mPct: null, perfYtdPct: null, perf1yPct: null, sma50: null, sma200: null, rsi14: null, high52: null, low52: null };
  const holding = { id: 'h', accountId: 'a', name: 'Microsoft', isin: 'US5949181045', symbol: 'MSFT', currency: 'EUR', quantity: 2, currentPrice: 100, priceUpdatedAt: '2026-12-01T00:00:00Z', assetClass: 'ACTION' } as unknown as Holding;
  const market = (time: string | null): MarketData => ({
    generatedAt: '2026-12-11T15:00:00Z',
    news: [],
    quotes: {
      'EURUSD=X': { ...base, symbol: 'EURUSD=X', currency: 'USD', price: 1.1, updatedAt: '2026-12-11T15:00:00Z' },
      MSFT: { ...base, symbol: 'MSFT', currency: 'USD', price: 440, updatedAt: '2026-12-11T14:58:00Z' },
    },
    directory: { US5949181045: ['MICROSOFT', '1MSF', 'EuroTLX', 380, time] },
  });
  it('préfère le cours en séance converti à la clôture en euros de la veille', () => {
    const v = valueHolding(holding, market(null));
    expect(v.currentPrice).toBeCloseTo(400);
    expect(priceFreshness(v, Date.parse('2026-12-11T15:00:00Z'))).toBe('fresh');
  });
  it("prend le cours en séance de l'annuaire quand le serveur l'a relevé", () => {
    const v = valueHolding({ ...holding, symbol: undefined, isin: 'FR0013341781' } as unknown as Holding, {
      ...market(null),
      directory: { FR0013341781: ['2CRSI', 'AL2SI', 'Euronext Growth Paris', 18.91, '2026-12-11T14:50:00Z'] },
    });
    expect(v.currentPrice).toBe(18.91);
    expect(v.quote?.closeOnly).toBe(false);
  });
});

describe('symboles Yahoo de l’annuaire', () => {
  it('ajoute le suffixe de la place', () => {
    expect(yahooSymbol('AL2SI', 'Euronext Growth Paris')).toBe('AL2SI.PA');
    expect(yahooSymbol('CEMU', 'Euronext Amsterdam')).toBe('CEMU.AS');
    expect(yahooSymbol('1MSF', 'EuroTLX')).toBeUndefined();
    expect(sparkQuotes({ spark: { result: [{ symbol: 'A.PA', response: [{ meta: { regularMarketPrice: 2, regularMarketTime: 10, currency: 'EUR' } }] }] } })).toEqual({ 'A.PA': [2, 10, 'EUR'] });
  });
});

describe('annuaire sur plusieurs fichiers', () => {
  it('garde Paris même si EuroTLX arrive dans un second fichier', () => {
    const head = 'Name;ISIN;Symbol;Market;Currency;Open;High;low;last;t;tz;v;to;close;cd\n';
    const all = buildDirectory(parseEuronextCsv(head + 'TOTALENERGIES;FR0000120271;TTE;"Euronext Paris";EUR;1;1;1;60;x;CET;1;1;60;'));
    buildDirectory(parseEuronextCsv(head + 'TOTALENERGIES;FR0000120271;4TTE;EuroTLX;EUR;1;1;1;81;x;CET;1;1;81;'), all);
    expect(all.FR0000120271[1]).toBe('TTE');
  });
});

describe('annuaire Deutsche Börse (Xetra, Francfort)', () => {
  const csv = `Market:;XETR
Date Last Update:;01.12.2026
Product Status;Instrument Status;Instrument;ISIN;WKN;Mnemonic;Instrument Type;Currency
Active;Active;ISHSIII-EXEMPLE WLD U.ETF;IE0000000017;A00001;EXWD;ETF;EUR
Active;Active;SOCIETE AMERICAINE;US0000000012;000002;XUSA;CS;EUR
Active;Active;BUND 2030;DE0001102499;110249;;BOND;EUR
Active;Active;SOCIETE EXEMPLE;FR0000000019;000003;XSE;CS;EUR`;
  it('lit le tableau par nom de colonne, garde actions et ETF en euros, sans écraser Euronext', () => {
    const rows = parseT7Csv(csv);
    expect(rows).toHaveLength(4);
    const all: Record<string, unknown[]> = { FR0000000019: ['SOCIETE EXEMPLE', 'XSE', 'Euronext Paris', 100, null, 'A'] };
    const { added } = addDeutscheBoerse(rows, 'Xetra', all);
    expect(added).toBe(2);
    expect(all.IE0000000017).toEqual(['iShares EXEMPLE WORLD U.ETF', 'EXWD', 'Xetra', null, null, 'E']);
    expect(all.US0000000012[5]).toBe('A');
    expect(all.FR0000000019[2]).toBe('Euronext Paris');
    expect(all.DE0001102499).toBeUndefined();
    expect(yahooSymbol('EXWD', 'Xetra')).toBe('EXWD.DE');
    expect(yahooSymbol('XUSA', 'Börse Frankfurt')).toBe('XUSA.F');
    expect(readableName('XTR.(IE)-MSCI WORLD 1C')).toBe('Xtrackers MSCI WORLD 1C');
  });
});

describe('recherche dans l’annuaire', () => {
  const market = {
    generatedAt: '2026-12-01T00:00:00Z',
    quotes: {},
    news: [],
    directory: {
      IE0000000017: ['iShares EXEMPLE WORLD U.ETF', 'EXWD', 'Xetra', 50, null, 'E'],
      FR0000000019: ['SOCIETE EXEMPLE', 'XSE', 'Euronext Paris', 100, null, 'A'],
    },
  } as MarketData;
  it('trouve par code ISIN, même tapé en minuscules avec des espaces', () => {
    const [hit] = searchSecurities(' ie0000000017 ', market);
    expect(hit).toMatchObject({ symbol: 'EXWD.DE', isin: 'IE0000000017', assetClass: 'ETF', place: 'Xetra', price: 50, currency: 'EUR' });
    expect(searchSecurities('IE0000000000', market)).toEqual([]);
  });
  it('trouve par nom et par ticker les titres hors catalogue', () => {
    expect(searchSecurities('exemple world', market).map((h) => h.isin)).toContain('IE0000000017');
    expect(searchSecurities('societe exemple', market)[0]).toMatchObject({ symbol: 'XSE.PA', assetClass: 'ACTION', place: 'Paris' });
  });
  it('un titre du catalogue garde son ticker suivi quand on tape son ISIN', () => {
    const known = CATALOG.find((e) => e.isin)!;
    expect(searchSecurities(known.isin!, market)[0].symbol).toBe(known.symbol);
  });
});

describe('fonds non cotés (fiches publiques)', () => {
  it('lit ISIN, valeur liquidative et date sur une fiche', () => {
    const html = `<html><head><title>Fonds&nbsp;Exemple Solidaire - BNP Paribas Epargne &amp; Retraite Entreprises</title></head><h1>Notre site fait peau neuve</h1><div><h2>Dernière valeur liquidative</h2><p><strong>1 234,5678</strong> EURO</p>
      <p>Calculé au 05.12.26</p><h2>Code ISIN</h2><span>FR0000000027</span> Copié</div></html>`;
    expect(parseFundPage(html)).toEqual({ isin: 'FR0000000027', name: 'Fonds Exemple Solidaire', price: 1234.5678, date: '2026-12-05' });
    expect(parseFundPage('<h1>Sans cours</h1>')).toBeUndefined();
  });
  it('trouve les liens des fiches dans la liste', () => {
    const html = '<a href="https://ex.test/fonds/">Tous</a><a href="https://ex.test/fonds/fonds-a/">A</a><a href="/fonds/fonds-b-2/">B</a><a href="/fonds/fonds-a/">A</a>';
    expect(fundLinks(html, 'https://ex.test/fonds/')).toEqual(['https://ex.test/fonds/fonds-a/', 'https://ex.test/fonds/fonds-b-2/']);
  });
});
