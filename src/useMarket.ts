import { useEffect, useMemo, useState } from 'react';
import type { MarketData } from './domain/market';

/**
 * Données de marché publiques (cours, actualités), générées plusieurs fois par jour
 * par GitHub Actions et servies avec l'application. Aucune donnée personnelle n'est envoyée.
 */
export function useMarket() {
  const [market, setMarket] = useState<MarketData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [directory, setDirectory] = useState<MarketData['directory']>();
  useEffect(() => {
    let alive = true;
    const load = () => {
      // Annuaire de tous les titres cotés sur Euronext (cours de clôture).
      fetch(`${import.meta.env.BASE_URL}directory.json`, { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => alive && d && typeof d.items === 'object' && setDirectory(d.items))
        .catch(() => {});
      return (
      fetch(`${import.meta.env.BASE_URL}market.json`, { cache: 'no-cache' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((d: MarketData) => {
          if (!alive) return;
          if (!d || typeof d.quotes !== 'object') throw new Error('format');
          setMarket(d);
          setState('ready');
        })
        // Hors connexion, on garde les derniers cours chargés.
        .catch(() => alive && setState((s) => (s === 'ready' ? s : 'unavailable')))
      );
    };
    load();
    // Rafraîchit quand l'application revient au premier plan, et toutes les 5 minutes si elle reste ouverte.
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(onVisible, 5 * 60 * 1000);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(timer);
    };
  }, []);
  const merged = useMemo(() => (market && directory ? { ...market, directory } : market), [market, directory]);
  return { market: merged, marketState: state };
}
