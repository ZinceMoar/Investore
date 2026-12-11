import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { emptyPortfolio, type Account, type Holding, type PortfolioData } from './domain/types';
import { createRepository } from './storage';
import type { PortfolioRepository } from './storage/repository';

const newId = () => crypto.randomUUID();

export type AccountInput = Omit<Account, 'id' | 'createdAt'>;
export type HoldingInput = Omit<Holding, 'id' | 'createdAt'>;
export type SaveStatus = 'loading' | 'ready' | 'saving' | 'error';

export function usePortfolio(repo: PortfolioRepository = defaultRepo) {
  const [data, setData] = useState<PortfolioData>(emptyPortfolio);
  const [status, setStatus] = useState<SaveStatus>('loading');
  // On n'enregistre qu'après une modification de l'utilisateur, jamais au chargement.
  const dirty = useRef(false);

  useEffect(() => {
    let alive = true;
    repo.load().then((d) => {
      if (!alive) return;
      setData(d);
      setStatus('ready');
    });
    return () => {
      alive = false;
    };
  }, [repo]);

  useEffect(() => {
    if (!dirty.current) return;
    dirty.current = false;
    setStatus('saving');
    repo
      .save(data)
      .then(() => setStatus('ready'))
      .catch((e) => {
        console.error(e);
        setStatus('error');
      });
  }, [repo, data]);

  const update = useCallback((fn: (d: PortfolioData) => PortfolioData) => {
    dirty.current = true;
    setData(fn);
  }, []);

  const upsertAccount = useCallback(
    (input: AccountInput, id?: string) =>
      update((d) => ({
        ...d,
        accounts: id
          ? d.accounts.map((a) => (a.id === id ? { ...a, ...input } : a))
          : [...d.accounts, { ...input, id: newId(), createdAt: new Date().toISOString() }],
      })),
    [update],
  );

  /** Supprime la plateforme et toutes les lignes qu'il contient. */
  const deleteAccount = useCallback(
    (id: string) =>
      update((d) => ({
        ...d,
        accounts: d.accounts.filter((a) => a.id !== id),
        holdings: d.holdings.filter((h) => h.accountId !== id),
      })),
    [update],
  );

  const upsertHolding = useCallback(
    (input: HoldingInput, id?: string) =>
      update((d) => ({
        ...d,
        holdings: id
          ? d.holdings.map((h) => (h.id === id ? { ...h, ...input } : h))
          : [...d.holdings, { ...input, id: newId(), createdAt: new Date().toISOString() }],
      })),
    [update],
  );

  const deleteHolding = useCallback(
    (id: string) => update((d) => ({ ...d, holdings: d.holdings.filter((h) => h.id !== id) })),
    [update],
  );

  const replaceAll = useCallback((next: PortfolioData) => update(() => next), [update]);

  const accountsById = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);

  return { data, status, storageInfo: status === 'loading' ? '' : repo.describe(), accountsById, upsertAccount, deleteAccount, upsertHolding, deleteHolding, replaceAll };
}

const defaultRepo = createRepository();
