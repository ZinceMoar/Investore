import { describe, expect, it } from 'vitest';
import { parseAvisOpere } from './avisOpere';

const ACHAT = `BoursoBank
AVIS D'OPERE
PEA N° 00000000000
Le 02/10/2025
ACHAT COMPTANT
Date d'exécution 02/10/2025 à 09:12:34 Lieu d'exécution EURONEXT PARIS
Valeur AMUNDI PEA MONDE MSCI WORLD
Code ISIN FR0011869353
Quantité 12
Cours d'exécution 5,4321 EUR
Montant brut 65,19 EUR
Courtage 1,99 EUR
Frais divers 0,00 EUR
Montant net au débit de votre compte 67,18 EUR`;

const VENTE = `BOURSORAMA BANQUE
Compte-titres ordinaire
VENTE AU MARCHE
LVMH MOET HENNESSY FR0000121014
Exécutée le 14/11/2025
3 x 612,50 = 1 837,50
Commission 4,59
Net à créditer 1 832,91`;

describe('avis d’opéré PDF', () => {
  it('lit un achat Boursorama sur PEA', () => {
    const r = parseAvisOpere(ACHAT);
    expect(r.broker).toBe('Boursorama');
    expect(r.accountType).toBe('PEA');
    expect(r.row).toMatchObject({ type: 'BUY', date: '2025-10-02', isin: 'FR0011869353', name: 'AMUNDI PEA MONDE MSCI WORLD', quantity: 12, price: 5.4321, fees: 1.99 });
  });

  it('retrouve quantité et cours sans étiquettes (q × p = brut)', () => {
    const r = parseAvisOpere(VENTE);
    expect(r.accountType).toBe('CTO');
    expect(r.row).toMatchObject({ type: 'SELL', date: '2025-11-14', isin: 'FR0000121014', quantity: 3, price: 612.5, fees: 4.59 });
    expect(r.row!.name).toBe('LVMH MOET HENNESSY');
  });

  it('écarte un relevé de dividendes', () => {
    expect(parseAvisOpere('BoursoBank\nRELEVE DE COUPONS\nDIVIDENDE TOTALENERGIES FR0000120271\n05/01/2026').row).toBeUndefined();
  });
});

describe('vraie mise en page Boursorama (2026)', () => {
  const avis = (sens: string, net: string, sensNet: string) => `OPERATION DE BOURSE
le 14/03/2026
M. DUPONT JEAN
1 RUE DE L'EXEMPLE
75000 PARIS
Références de votre compte titres
00000 00000 00000000000 Compte PEA
Résident Français
${sens} COMPTANT 000000
ACTION
Date et heure
locale d'exécution Quantité Informations sur la valeur Informations sur l'exécution
P00000 1/1
14/03/2026 20 ISHS ESTXX BNKS.30-15 AC. Référence : 010100000000
Type d'ordre : au marché
11:02:45
Code ISIN : DE000A2QP372 Cours exécuté : 20,0000 EUR
Lieu d'exécution : EURONEXT AMSTERDAM
Montant brut Commission Frais (¨) Montant net ${sensNet} de votre compte
400,00 EUR 2,00 EUR ${net} EUR
Sous réserve de bonne fin.
(¨) Frais inhérents à la Taxe sur les Transactions Financières française
Boursorama S.A. au capital de 53 576 889,20 € - RCS Nanterre 351 058 151`;

  it('lit un achat : nom, quantité, cours, frais = net − brut', () => {
    const r = parseAvisOpere(avis('ACHAT', '402,00', 'au débit'));
    expect(r).toMatchObject({ broker: 'Boursorama', accountType: 'PEA' });
    expect(r.row).toEqual({
      date: '2026-03-14',
      type: 'BUY',
      name: 'ISHS ESTXX BNKS.30-15 AC.',
      isin: 'DE000A2QP372',
      quantity: 20,
      price: 20,
      fees: 2,
      currency: 'EUR',
      assetClass: 'ETF',
    });
  });

  it('lit une vente', () => {
    expect(parseAvisOpere(avis('VENTE', '398,00', 'au crédit')).row).toMatchObject({ type: 'SELL', quantity: 20, fees: 2 });
  });
});
