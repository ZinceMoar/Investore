/**
 * Mode « montants masqués » : quand il est actif, tous les montants (valeurs,
 * plus-values, prix, totaux) et les quantités sont remplacés par des points.
 * Les pourcentages restent visibles. Le choix est mémorisé sur l'appareil.
 */
const HIDE_KEY = 'investor.hideAmounts';
const MASK = '•••••';

let amountsHidden = (() => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(HIDE_KEY) === '1';
  } catch {
    return false;
  }
})();

export const areAmountsHidden = () => amountsHidden;

export function setAmountsHidden(hidden: boolean) {
  amountsHidden = hidden;
  try {
    if (hidden) localStorage.setItem(HIDE_KEY, '1');
    else localStorage.removeItem(HIDE_KEY);
  } catch {
    /* stockage indisponible : le choix vaut pour la session */
  }
}

function currencySymbol(currency: string): string {
  try {
    const part = new Intl.NumberFormat('fr-FR', { style: 'currency', currency })
      .formatToParts(0)
      .find((x) => x.type === 'currency');
    return part?.value ?? currency;
  } catch {
    return currency;
  }
}

export function formatMoney(amount: number, currency: string): string {
  if (amountsHidden) return `${MASK} ${currencySymbol(currency)}`;
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export const formatAmounts = (amounts: Record<string, number>): string[] =>
  Object.entries(amounts)
    .sort((a, b) => b[1] - a[1])
    .map(([cur, v]) => formatMoney(v, cur));

export const formatNumber = (n: number, max = 8) =>
  amountsHidden
    ? MASK
    : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: max }).format(n);

export const formatPercent = (n: number) =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Math.abs(n))} %`;

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }).format(new Date(iso));

export const formatSignedMoney = (amount: number, currency: string) =>
  `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${formatMoney(Math.abs(amount), currency)}`;

export const toneOf = (n: number | undefined) => (n === undefined || n === 0 ? '' : n > 0 ? 'pos' : 'neg');

export const formatDay = (isoDate: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(`${isoDate}T12:00:00`),
  );

export const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
