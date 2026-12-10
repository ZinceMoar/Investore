export function formatMoney(amount: number, currency: string): string {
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
  new Intl.NumberFormat('fr-FR', { maximumFractionDigits: max }).format(n);

export const formatPercent = (n: number) =>
  `${n > 0 ? '+' : ''}${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n)} %`;

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }).format(new Date(iso));
