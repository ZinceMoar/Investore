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
