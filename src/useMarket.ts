import { useEffect, useState } from 'react';
import type { MarketData } from './domain/market';

/**
 * Données de marché publiques (cours, actualités), générées plusieurs fois par jour
 * par GitHub Actions et servies avec l'application. Aucune donnée personnelle n'est envoyée.
 */
export function useMarket() {
  const [market, setMarket] = useState<MarketData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  useEffect(() => {
    let alive = true;
    fetch(`${import.meta.env.BASE_URL}market.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: MarketData) => {
        if (!alive) return;
        if (!d || typeof d.quotes !== 'object') throw new Error('format');
        setMarket(d);
        setState('ready');
      })
      .catch(() => alive && setState('unavailable'));
    return () => {
      alive = false;
    };
  }, []);
  return { market, marketState: state };
}
