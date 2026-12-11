import type { Quote } from './market';
import type { Valued } from './market';
import { ASSET_CLASSES } from './types';

/**
 * Règles simples et transparentes d'analyse technique. Ce ne sont pas des
 * conseils en investissement : chaque signal affiche les raisons qui le motivent.
 */

export type Tone = 'buy' | 'sell' | 'neutral';

export interface Signal {
  score: number;
  tone: Tone;
  reasons: string[];
}

const fmt = (n: number, d = 0) => n.toLocaleString('fr-FR', { maximumFractionDigits: d });

export function technicalSignal(q: Quote): Signal | null {
  const { price, sma50, sma200, rsi14, high52, perf1mPct } = q;
  if (price === null) return null;
  let score = 0;
  const reasons: string[] = [];
  // Tendance : le cours et la moyenne 50 jours au-dessus (ou au-dessous) de la moyenne 200 jours.
  if (sma200 !== null) {
    const above = price > sma200;
    const golden = sma50 === null ? above : sma50 > sma200;
    if (above && golden) {
      score += 1;
      reasons.push('Tendance de fond haussière (au-dessus de sa moyenne sur 200 jours)');
    } else if (!above && !golden) {
      score -= 1;
      reasons.push('Tendance de fond baissière (sous sa moyenne sur 200 jours)');
    }
  }
  if (rsi14 !== null) {
    if (rsi14 < 30) {
      score += 2;
      reasons.push(`Survendu à court terme (RSI ${fmt(rsi14)})`);
    } else if (rsi14 > 70) {
      score -= 2;
      reasons.push(`Suracheté à court terme (RSI ${fmt(rsi14)})`);
    }
  }
  if (high52 !== null && high52 > 0) {
    const dd = ((high52 - price) / high52) * 100;
    if (dd >= 20 && sma200 !== null && price > sma200 * 0.9) {
      score += 1;
      reasons.push(`${fmt(dd)} % sous son plus haut sur un an`);
    }
  }
  if (perf1mPct !== null) {
    if (perf1mPct >= 15) {
      score -= 1;
      reasons.push(`Forte hausse récente (+${fmt(perf1mPct)} % en un mois)`);
    } else if (perf1mPct <= -15) {
      reasons.push(`Forte baisse récente (${fmt(perf1mPct)} % en un mois)`);
    }
  }
  return { score, tone: score >= 2 ? 'buy' : score <= -2 ? 'sell' : 'neutral', reasons };
}

export const marketLabel = (s: Signal) =>
  s.score >= 2 ? "Signal d'achat" : s.score === 1 ? 'Plutôt favorable' : s.score === -1 ? 'Plutôt défavorable' : s.score <= -2 ? 'Signal de vente' : 'Neutre';
export const toneOfScore = (score: number): Tone => (score > 0 ? 'buy' : score < 0 ? 'sell' : 'neutral');
export const portfolioLabel = (t: Tone) => (t === 'buy' ? 'Renforcer' : t === 'sell' ? 'Alléger' : 'Conserver');

export interface Advice {
  tone: Tone;
  title: string;
  detail: string;
}

/** Conseils de structure du portefeuille (diversification, prises de bénéfices…). */
export function portfolioAdvice(rows: Valued[], currency: string): Advice[] {
  const list = rows.filter((r) => r.currency === currency && r.quantity > 0);
  const total = list.reduce((s, r) => s + r.value, 0);
  if (total <= 0) return [];
  const out: Advice[] = [];
  for (const r of list) {
    const w = (r.value / total) * 100;
    const diversified = r.assetClass === 'ETF' || r.assetClass === 'FONDS' || r.assetClass === 'FONDS_EUROS' || r.assetClass === 'LIQUIDITES';
    if (w > 25 && !diversified && r.assetClass !== 'CRYPTO') {
      out.push({
        tone: 'sell',
        title: `${r.name} pèse ${fmt(w)} % du portefeuille`,
        detail: 'Une seule ligne aussi lourde vous expose fortement. Alléger ou diversifier réduit le risque.',
      });
    }
    const sig = r.quote ? technicalSignal(r.quote) : null;
    if (r.gainPct !== undefined && r.gainPct >= 50 && sig?.tone !== 'buy') {
      out.push({
        tone: 'sell',
        title: `${r.name} : +${fmt(r.gainPct)} % depuis l'achat`,
        detail: 'Prendre une partie des bénéfices permet de sécuriser une partie du gain.',
      });
    }
    if (r.gainPct !== undefined && r.gainPct <= -20 && sig?.tone === 'sell') {
      out.push({
        tone: 'sell',
        title: `${r.name} : ${fmt(r.gainPct)} % et tendance baissière`,
        detail: "La baisse se poursuit : réexaminez les raisons de l'achat avant de renforcer.",
      });
    }
  }
  const byClass = new Map<string, number>();
  for (const r of list) byClass.set(r.assetClass, (byClass.get(r.assetClass) ?? 0) + r.value);
  const crypto = ((byClass.get('CRYPTO') ?? 0) / total) * 100;
  if (crypto > 15) {
    out.push({
      tone: 'sell',
      title: `Les cryptos représentent ${fmt(crypto)} % du portefeuille`,
      detail: 'Actif très volatil : beaucoup de guides conseillent de ne pas dépasser 5 à 10 %.',
    });
  }
  const top = [...byClass.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top && byClass.size === 1 && list.length > 0) {
    out.push({
      tone: 'neutral',
      title: `Tout est en ${ASSET_CLASSES[top[0] as keyof typeof ASSET_CLASSES] ?? top[0]}`,
      detail: "Répartir sur plusieurs classes d'actifs (actions, obligations, fonds euros…) amortit les baisses.",
    });
  }
  return out;
}
