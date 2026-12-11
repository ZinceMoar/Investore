import { describe, expect, it } from 'vitest';
import { applyImport, parseDate, parseImport, parseNumber, previewPositions } from './importer';
import { derivePositions } from './positions';
import { emptyPortfolio, type PortfolioData } from './types';

const TR_HEADER =
  '"datetime","date","account_type","category","type","asset_class","name","symbol","shares","price","amount","fee","tax","currency","original_amount","original_currency","fx_rate","description","transaction_id","counterparty_name","counterparty_iban","payment_reference","mcc_code"';
const trRow = (date: string, category: string, type: string, cls: string, name: string, isin: string, shares: string, price: string, amount: string, fee = '') =>
  `"${date}T10:00:00.000000Z","${date}","DEFAULT","${category}","${type}","${cls}","${name}","${isin}","${shares}","${price}","${amount}","${fee}","","EUR","","","","","id","","","",""`;

const TR = [
  TR_HEADER,
  trRow('2024-05-15', 'CASH', 'CARD_ORDERING_FEE', '', '', '', '', '', '-5.00'),
  trRow('2024-06-01', 'TRADING', 'BUY', 'FUND', 'iShares Core MSCI World USD (Acc)', 'IE00B4L5Y983', '10.000000', '90.000000', '-901.00', '-1.00'),
  trRow('2024-07-01', 'TRADING', 'SAVINGS_PLAN', 'FUND', 'iShares Core MSCI World USD (Acc)', 'IE00B4L5Y983', '1.000000', '100.000000', '-100.00'),
  trRow('2024-08-01', 'TRADING', 'SELL', 'STOCK', 'Apple', 'US0378331005', '-2.000000', '200.000000', '399.00', '-1.00'),
  trRow('2024-03-01', 'TRADING', 'BUY', 'STOCK', 'Apple', 'US0378331005', '5.000000', '150.000000', '-751.00', '-1.00'),
  trRow('2024-09-01', 'CASH', 'DIVIDEND', 'STOCK', 'Apple', 'US0378331005', '3.000000', '', '0.70'),
].join('\n');

describe('lecture des nombres et dates', () => {
  it('comprend les formats français et anglais', () => {
    expect(parseNumber('1 234,56 €')).toBe(1234.56);
    expect(parseNumber('1.234,56')).toBe(1234.56);
    expect(parseNumber('1,234.56')).toBe(1234.56);
    expect(parseNumber('-53.060000')).toBe(-53.06);
    expect(parseNumber('12,5')).toBe(12.5);
    expect(parseNumber('')).toBeUndefined();
    expect(parseNumber('abc')).toBeUndefined();
  });
  it('comprend les dates usuelles', () => {
    expect(parseDate('2024-05-15T12:15:59.231683Z')).toBe('2024-05-15');
    expect(parseDate('15/05/2024')).toBe('2024-05-15');
    expect(parseDate('5.3.24')).toBe('2024-03-05');
  });
});

describe('export Trade Republic', () => {
  it('garde achats, plans et ventes, ignore le reste', () => {
    const p = parseImport(TR);
    expect(p.format).toBe('traderepublic');
    expect(p.rows).toHaveLength(4);
    expect(p.skipped).toEqual({ CARD_ORDERING_FEE: 1, DIVIDEND: 1 });
    const sell = p.rows.find((r) => r.type === 'SELL')!;
    expect(sell).toMatchObject({ name: 'Apple', isin: 'US0378331005', quantity: 2, price: 200, fees: 1, assetClass: 'ACTION' });
    const prev = previewPositions(p.rows);
    expect(prev.find((x) => x.name === 'Apple')!.quantity).toBe(3);
    expect(prev.find((x) => x.isin === 'IE00B4L5Y983')!.quantity).toBe(11);
  });

  it("s'ajoute au portefeuille sans doublon si on réimporte", () => {
    let id = 0;
    const gen = () => `id${++id}`;
    let data: PortfolioData = { ...emptyPortfolio(), accounts: [{ id: 'a', name: 'TR', institution: 'Trade Republic', type: 'CTO', createdAt: '' }] };
    const rows = parseImport(TR).rows;
    const first = applyImport(data, 'a', rows, gen);
    expect(first.summary).toEqual({ newHoldings: 2, newTransactions: 4, duplicates: 0 });
    data = first.data;
    const again = applyImport(data, 'a', rows, gen);
    expect(again.summary).toEqual({ newHoldings: 0, newTransactions: 0, duplicates: 4 });
    const pos = derivePositions(data);
    const world = pos.find((h) => h.isin === 'IE00B4L5Y983')!;
    expect(world.quantity).toBe(11);
    expect(world.unitCost).toBeCloseTo((900 + 1 + 100) / 11);
    expect(world.assetClass).toBe('ETF');
    expect(world.currentPrice).toBe(100);
  });
});

describe('tableau générique (Boursorama, copier-coller…)', () => {
  it('lit un historique en français séparé par des points-virgules', () => {
    const csv = [
      'Mouvements PEA',
      'Date opération;Opération;Valeur;Code ISIN;Quantité;Cours;Montant net;Frais',
      '02/01/2024;ACHAT COMPTANT;AMUNDI PEA MONDE;FR0011869353;10;25,10;-252,50;1,50',
      '03/02/2024;VENTE COMPTANT;AMUNDI PEA MONDE;FR0011869353;4;27,00;106,50;1,50',
      '04/03/2024;DIVIDENDE;TOTALENERGIES;FR0000120271;5;;3,20;',
    ].join('\n');
    const p = parseImport(csv);
    expect(p.format).toBe('generic');
    expect(p.kind).toBe('operations');
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ date: '2024-01-02', type: 'BUY', name: 'AMUNDI PEA MONDE', isin: 'FR0011869353', quantity: 10, price: 25.1, fees: 1.5 });
    expect(p.skipped).toEqual({ DIVIDENDE: 1 });
  });

  it('lit une liste de positions collée depuis un site (tabulations, sans date)', () => {
    const pasted = ['Libellé\tQuantité\tPRU\tCours\tValorisation', 'Air Liquide\t12\t150,20 €\t170,00 €\t2 040,00 €', 'TotalEnergies\t30\t55,00 €\t60,00 €\t1 800,00 €'].join('\n');
    const p = parseImport(pasted);
    expect(p.kind).toBe('positions');
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ name: 'Air Liquide', quantity: 12, price: 150.2, type: 'BUY' });
    let data: PortfolioData = { ...emptyPortfolio(), accounts: [{ id: 'b', name: 'PEA', institution: 'Boursorama', type: 'PEA', createdAt: '' }] };
    data = applyImport(data, 'b', p.rows).data;
    expect(data.transactions.every((t) => t.initial)).toBe(true);
    expect(derivePositions(data).map((h) => h.quantity)).toEqual([12, 30]);
  });
});

describe('vrai export Trade Republic (format 2026)', () => {
  const H = 'datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency,original_amount,original_currency,fx_rate,description,transaction_id,counterparty_name,counterparty_iban,payment_reference,mcc_code';
  const rows = [
    '2025-10-29T13:28:37Z,2025-10-29,DEFAULT,CASH,TRANSFER_INBOUND,,JEAN DUPONT,,,,1000.000000,,,EUR,,,,Virement,tx1,JEAN DUPONT,FR7630001007941234567890185,Loyer,',
    '2025-10-30T07:22:35Z,2025-10-30,DEFAULT,TRADING,BUY,STOCK,NVIDIA,US67066G1040,1.3994620000,178.6000000000,-249.94,-1.00,,EUR,,,,,tx2,,,,',
    '2025-11-03T07:45:10Z,2025-11-03,DEFAULT,TRADING,BUY,CRYPTO,Bitcoin,BTC,0.0010390000,96184.1100000000,-99.94,,,EUR,,,,,tx3,,,,',
    '2026-07-02T09:08:44Z,2026-07-02,DEFAULT,TRADING,BUY,STOCK,Safran,FR0000073272,0.2844950000,351.5000000000,-100.00,,-0.40,EUR,,,,,tx4,,,,',
    '2026-11-17T07:06:30Z,2026-11-17,DEFAULT,CASH,IPO_SUBSCRIPTION,STOCK,Anthropic,US03703U1079,,,-400.000000,-1.00,,EUR,,,,,tx5,,,,',
    '2026-11-19T10:53:46Z,2026-11-19,DEFAULT,TRADING,BUY,STOCK,Anthropic,US03703U1079,2.0000000000,75.6595140000,,,,EUR,,,,,tx6,,,,',
    '2026-11-19T17:39:59Z,2026-11-19,DEFAULT,TRADING,SELL,STOCK,Anthropic,US03703U1079,-2.0000000000,89.9600000000,179.92,-1.00,,EUR,,,,,tx7,,,,',
    '2025-12-11T11:27:44Z,2025-12-11,DEFAULT,CASH,DIVIDEND,STOCK,Microsoft,US5949181045,0.4434580000,,0.340000,,-0.15,EUR,0.40,USD,0.859550,,tx8,,,,',
    '2026-01-01T14:56:02Z,2026-01-01,DEFAULT,CASH,INTEREST_PAYMENT,,,,,,0.140000,,-0.04,EUR,,,,,tx9,,,,',
  ];
  const csv = [H, ...rows].join('\n');

  it('écarte IBAN, contreparties et noms des virements avant analyse', async () => {
    const { sanitize } = await import('./importer');
    const clean = sanitize(csv);
    expect(clean.text).not.toMatch(/FR76|DUPONT|Loyer|tx1/);
    expect(clean.removed).toEqual(expect.arrayContaining(['counterparty_iban', 'counterparty_name', 'payment_reference', 'transaction_id', 'description']));
    // Le fichier déjà retraité (17 colonnes) donne le même résultat.
    const trimmed = csv.split('\n').map((l) => l.split(',').slice(0, 17).join(',')).join('\n');
    expect(parseImport(trimmed).rows).toEqual(parseImport(csv).rows);
  });

  it('reprend achats, ventes, crypto et taxe sur les transactions', () => {
    const p = parseImport(csv);
    expect(p.format).toBe('traderepublic');
    expect(p.rows).toHaveLength(5);
    expect(p.skipped).toEqual({ TRANSFER_INBOUND: 1, IPO_SUBSCRIPTION: 1, DIVIDEND: 1, INTEREST_PAYMENT: 1 });
    expect(p.rows.find((r) => r.name === 'Safran')).toMatchObject({ fees: 0.4, isin: 'FR0000073272' });
    expect(p.rows.find((r) => r.name === 'Bitcoin')).toMatchObject({ assetClass: 'CRYPTO', quantity: 0.001039 });
    const prev = previewPositions(p.rows);
    expect(prev.find((x) => x.name === 'Anthropic')!.quantity).toBe(0);
    expect(prev.find((x) => x.name === 'NVIDIA')!.unitCost).toBeCloseTo(249.94 / 1.399462 + 1 / 1.399462, 2);
  });

  it('accepte le fichier repassé par Google Sheets en français (virgules décimales, dates JJ/MM/AAAA)', () => {
    const sheet = [
      'datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency',
      '2025-10-30T07:22:35.309Z,30/10/2025,DEFAULT,TRADING,BUY,STOCK,NVIDIA,US67066G1040,"1,399462","178,6","-249,94","-1",,EUR',
    ].join('\n');
    expect(parseImport(sheet).rows[0]).toMatchObject({ date: '2025-10-30', quantity: 1.399462, price: 178.6, fees: 1 });
  });
});

describe('choix automatique de la plateforme', () => {
  it('range un export Trade Republic dans la plateforme Trade Republic, ou la crée', async () => {
    const { autoTargets } = await import('./importer');
    const p = parseImport(TR);
    expect(autoTargets(emptyPortfolio(), p)).toEqual([
      { rows: p.rows, target: { create: { name: 'Trade Republic', institution: 'Trade Republic', type: 'CTO' } } },
    ]);
    const data: PortfolioData = {
      ...emptyPortfolio(),
      accounts: [
        { id: 'pea', name: 'PEA Bourso', institution: 'Boursorama', type: 'PEA', createdAt: '' },
        { id: 'tr', name: 'Mon TR', institution: 'trade republic', type: 'CTO', createdAt: '' },
      ],
    };
    expect(autoTargets(data, p)[0].target).toEqual({ accountId: 'tr' });
  });

  it("devine la plateforme d'un tableau d'après les titres déjà détenus", async () => {
    const { autoTargets } = await import('./importer');
    const pasted = parseImport('Libellé\tQuantité\tPRU\nAir Liquide\t12\t150,20');
    const accounts = [
      { id: 'a', name: 'A', institution: '', type: 'PEA' as const, createdAt: '' },
      { id: 'b', name: 'B', institution: '', type: 'CTO' as const, createdAt: '' },
    ];
    expect(autoTargets({ ...emptyPortfolio(), accounts }, pasted)[0].target).toBeUndefined();
    const holdings = [{ id: 'h', accountId: 'b', name: 'AIR LIQUIDE', assetClass: 'ACTION' as const, currentPrice: 1, currency: 'EUR', priceUpdatedAt: '', createdAt: '' }];
    expect(autoTargets({ ...emptyPortfolio(), accounts, holdings }, pasted)[0].target).toEqual({ accountId: 'b' });
  });
});

describe('cours retrouvé par ISIN', () => {
  it('donne le ticker du catalogue à un titre importé et valorise au cours du marché', async () => {
    const { valueHolding } = await import('./market');
    const data: PortfolioData = { ...emptyPortfolio(), accounts: [{ id: 'p', name: 'PEA', institution: 'Boursorama', type: 'PEA', createdAt: '' }] };
    const row = { date: '2026-03-14', type: 'BUY' as const, name: 'ISHS VI-ISMWSPE EOA', isin: 'IE0002XZSHO1', quantity: 400, price: 7, currency: 'EUR' };
    const next = applyImport(data, 'p', [row]).data;
    expect(next.holdings[0].symbol).toBe('WPEA.PA');
    // Ancienne ligne importée sans ticker : l'ISIN suffit.
    const h = { ...derivePositions(next)[0], symbol: undefined };
    const market = { generatedAt: '', news: [], quotes: { 'WPEA.PA': { symbol: 'WPEA.PA', name: '', kind: 'ETF', currency: 'EUR', updatedAt: null, price: 6.86, previousClose: 7.03, changePct: null, perf1mPct: null, perfYtdPct: null, perf1yPct: null, sma50: null, sma200: null, rsi14: null, high52: null, low52: null } } };
    expect(valueHolding(h, market)).toMatchObject({ live: true, currentPrice: 6.86 });
    expect(valueHolding(h, market).value).toBeCloseTo(400 * 6.86);
  });
});

describe('annuaire Euronext', () => {
  it('valorise un titre inconnu du catalogue grâce à son ISIN dans l’annuaire public', async () => {
    const { valueHolding } = await import('./market');
    const h = { ...derivePositions({ ...emptyPortfolio(), holdings: [{ id: 'h', accountId: 'a', name: '2CRSI', isin: 'FR0013341781', assetClass: 'ACTION' as const, currentPrice: 27.9, currency: 'EUR', priceUpdatedAt: '', createdAt: '' }], transactions: [{ id: 't', holdingId: 'h', type: 'BUY' as const, date: '2026-04-02', quantity: 10, price: 27.9, createdAt: '' }] })[0] };
    const market = { generatedAt: '2026-12-11T15:00:00Z', quotes: {}, news: [], directory: { FR0013341781: ['2CRSI', 'AL2SI', 'Euronext Growth Paris', 19.12, null] as [string, string, string, number, null] } };
    expect(valueHolding(h, market)).toMatchObject({ live: true, currentPrice: 19.12 });
    expect(valueHolding(h, null)).toMatchObject({ live: false, currentPrice: 27.9 });
  });
});

describe('cours en dollars pour une ligne en euros', () => {
  const q = (symbol: string, currency: string, price: number) => ({ symbol, name: '', kind: 'Action', currency, updatedAt: null, price, previousClose: price, changePct: null, perf1mPct: null, perfYtdPct: null, perf1yPct: null, sma50: null, sma200: null, rsi14: null, high52: null, low52: null });
  const line = { id: 'h', accountId: 'a', name: 'Microsoft', symbol: 'MSFT', isin: 'US5949181045', assetClass: 'ACTION' as const, currentPrice: 434.3, priceUpdatedAt: '', createdAt: '', currency: 'EUR', quantity: 2 };

  it('convertit le cours en euros avec le taux EUR/USD au lieu de garder le prix d’achat', async () => {
    const { valueHolding } = await import('./market');
    const market = { generatedAt: '', news: [], quotes: { MSFT: q('MSFT', 'USD', 480), 'EURUSD=X': q('EURUSD=X', 'USD', 1.2) } };
    expect(valueHolding(line, market)).toMatchObject({ live: true, currentPrice: 400, value: 800 });
  });

  it('préfère le cours en séance converti à une clôture en euros de la veille (annuaire)', async () => {
    const { valueHolding } = await import('./market');
    const market = {
      generatedAt: '',
      news: [],
      quotes: { MSFT: q('MSFT', 'USD', 480), 'EURUSD=X': q('EURUSD=X', 'USD', 1.2) },
      directory: { US5949181045: ['MICROSOFT', '1MSFT', 'Euronext Global Equity Market', 405, null] as [string, string, string, number, null] },
    };
    expect(valueHolding(line, market).currentPrice).toBe(400);
    const intraday = { ...market, directory: { US5949181045: ['MICROSOFT', '1MSFT', 'Euronext Paris', 405, '2026-12-11T15:00:00Z'] as [string, string, string, number, string] } };
    // Cotée en euros ET relevée en séance : elle passe devant la conversion.
    expect(valueHolding(line, intraday).currentPrice).toBe(405);
  });
});
