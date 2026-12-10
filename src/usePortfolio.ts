import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Account, Holding, PortfolioData } from './domain/types';
import { LocalStorageRepository, type PortfolioRepository } from './storage/repository';

const newId = () => crypto.randomUUID();

export type AccountInput = Omit<Account, 'id' | 'createdAt'>;
export type HoldingInput = Omit<Holding, 'id' | 'createdAt'>;

export function usePortfolio(repo: PortfolioRepository = defaultRepo) {
  const [data, setData] = useState<PortfolioData>(() => repo.load());

  useEffect(() => repo.save(data), [repo, data]);

  const upsertAccount = useCallback((input: AccountInput, id?: string) => {
    setData((d) => ({
      ...d,
      accounts: id
        ? d.accounts.map((a) => (a.id === id ? { ...a, ...input } : a))
        : [...d.accounts, { ...input, id: newId(), createdAt: new Date().toISOString() }],
    }));
  }, []);

  /** Supprime le lieu et toutes les lignes qu'il contient. */
  const deleteAccount = useCallback((id: string) => {
    setData((d) => ({
      ...d,
      accounts: d.accounts.filter((a) => a.id !== id),
      holdings: d.holdings.filter((h) => h.accountId !== id),
    }));
  }, []);

  const upsertHolding = useCallback((input: HoldingInput, id?: string) => {
    setData((d) => ({
      ...d,
      holdings: id
        ? d.holdings.map((h) => (h.id === id ? { ...h, ...input } : h))
        : [...d.holdings, { ...input, id: newId(), createdAt: new Date().toISOString() }],
    }));
  }, []);

  const deleteHolding = useCallback((id: string) => {
    setData((d) => ({ ...d, holdings: d.holdings.filter((h) => h.id !== id) }));
  }, []);

  const replaceAll = useCallback((next: PortfolioData) => setData(next), []);

  const accountsById = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);

  return { data, accountsById, upsertAccount, deleteAccount, upsertHolding, deleteHolding, replaceAll };
}

const defaultRepo = new LocalStorageRepository();
