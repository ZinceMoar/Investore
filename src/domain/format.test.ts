import { afterEach, describe, expect, it } from 'vitest';
import { formatMoney, formatNumber, formatPercent, formatSignedMoney, setAmountsHidden } from './format';

describe('masquage des montants', () => {
  afterEach(() => setAmountsHidden(false));

  it('masque montants et quantités mais garde les pourcentages', () => {
    setAmountsHidden(true);
    expect(formatMoney(1234.5, 'EUR')).toBe('••••• €');
    expect(formatSignedMoney(-12, 'EUR')).toBe('−••••• €');
    expect(formatNumber(3)).toBe('•••••');
    expect(formatPercent(4.2)).toBe('+4,2 %');
    expect(formatMoney(1, 'EUR')).not.toMatch(/\d/);
  });

  it('affiche les montants quand le masquage est désactivé', () => {
    setAmountsHidden(false);
    expect(formatMoney(10, 'EUR')).toMatch(/10/);
    expect(formatNumber(3)).toBe('3');
  });
});
