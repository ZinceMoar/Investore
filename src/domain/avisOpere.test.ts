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
