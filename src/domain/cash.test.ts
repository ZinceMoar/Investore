import { describe, expect, it } from 'vitest';
import { cashBalance, interestByMonth, interestStats, newInterests, parseBankStatement, valueCash } from './cash';
import type { MarketData } from './market';
import type { CashAccount, CashEntry } from './types';

// Montants inventés.
const e = (kind: CashEntry['kind'], date: string, amount: number, id = `${kind}${date}`): CashEntry => ({
  id,
  cashId: 'c1',
  kind,
  date,
  amount,
  createdAt: `${date}T10:00:00Z`,
});

describe('solde et intérêts', () => {
  const entries = [e('BALANCE', '2026-01-10', 1000), e('INTEREST', '2026-01-31', 4), e('BALANCE', '2026-02-05', 1504), e('INTEREST', '2026-02-28', 5)];

  it('ajoute au dernier solde les intérêts versés après', () => {
    expect(cashBalance(entries)).toEqual({ balance: 1509, date: '2026-02-28' });
  });

  it('regroupe les intérêts par mois', () => {
    expect(interestByMonth(entries).map((m) => [m.month, m.amount])).toEqual([
      ['2026-02', 5],
      ['2026-01', 4],
    ]);
  });

  it('calcule les totaux et le rendement observé', () => {
    const s = interestStats(entries, 1200, '2026-02-15');
    expect(s.total).toBe(9);
    expect(s.thisMonth).toBe(5);
    expect(s.last12).toBe(9);
    // 9 sur 2 mois → 54 par an, sur 1200 = 4,5 %
    expect(s.observedYield).toBeCloseTo(4.5);
  });
});

describe('valorisation en euros', () => {
  const account: CashAccount = { id: 'c1', accountId: 'a1', name: 'Épargne', currency: 'AUD', createdAt: '2026-01-01T00:00:00Z' };
  const market = { generatedAt: '', news: [], quotes: { 'EURAUD=X': { price: 2 } } } as unknown as MarketData;

  it('convertit le solde avec le cours EURAUD', () => {
    const r = valueCash(account, [e('BALANCE', '2026-01-10', 1000), e('INTEREST', '2026-01-31', 10)], market);
    expect(r.currency).toBe('EUR');
    expect(r.value).toBe(505);
    expect(r.gain).toBe(5);
    expect(r.cash.balance).toBe(1010);
  });

  it('reste dans la devise du compte sans taux de change', () => {
    const r = valueCash(account, [e('BALANCE', '2026-01-10', 1000)], null);
    expect(r.currency).toBe('AUD');
    expect(r.value).toBe(1000);
  });
});

describe('relevé bancaire CSV', () => {
  it('lit un export au format Westpac (du plus récent au plus ancien)', () => {
    const csv = [
      'Bank Account,Date,Narrative,Debit Amount,Credit Amount,Balance,Categories,Serial',
      '000000000,31/03/2026,BONUS INTEREST,,3.10,1215.60,INT,',
      '000000000,31/03/2026,INTEREST PAID,,1.50,1212.50,INT,',
      '000000000,15/03/2026,TRANSFER TO OTHER ACCOUNT,50.00,,1211.00,OTHER,',
      '000000000,28/02/2026,INTEREST PAID,,2.00,1261.00,INT,',
      '000000000,01/02/2026,DEPOSIT ONLINE,,259.00,1259.00,DEP,',
    ].join('\n');
    const s = parseBankStatement(csv);
    expect(s.lines).toBe(5);
    expect(s.interests).toEqual([
      { date: '2026-02-28', amount: 2 },
      { date: '2026-03-31', amount: 3.1 },
      { date: '2026-03-31', amount: 1.5 },
    ]);
    expect(s.lastBalance).toEqual({ date: '2026-03-31', amount: 1215.6 });
  });

  it('lit un export sans en-tête (date, montant, libellé, solde)', () => {
    const csv = ['01/02/2026,"+259.00","Deposit","+1259.00"', '28/02/2026,"+2.00","Credit Interest","+1261.00"', '03/03/2026,"-50.00","Interest charged","+1211.00"'].join('\n');
    const s = parseBankStatement(csv);
    expect(s.interests).toEqual([{ date: '2026-02-28', amount: 2 }]);
    expect(s.lastBalance).toEqual({ date: '2026-03-03', amount: 1211 });
  });

  it('écarte les intérêts déjà enregistrés', () => {
    expect(newInterests([e('INTEREST', '2026-02-28', 2)], [{ date: '2026-02-28', amount: 2 }, { date: '2026-03-31', amount: 1.5 }])).toEqual([
      { date: '2026-03-31', amount: 1.5 },
    ]);
  });
});
