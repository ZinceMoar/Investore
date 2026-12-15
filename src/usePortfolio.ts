import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { derivePositions } from './domain/positions';
import { emptyPortfolio, today, type Account, type CashAccount, type CashEntry, type PortfolioData, type StoredHolding, type Transaction } from './domain/types';
import { createRepository } from './storage';
import type { PortfolioRepository } from './storage/repository';

const newId = () => crypto.randomUUID();
const now = () => new Date().toISOString();

export type AccountInput = Omit<Account, 'id' | 'createdAt'>;
export type HoldingInput = Omit<StoredHolding, 'id' | 'createdAt'>;
export type TransactionInput = Omit<Transaction, 'id' | 'createdAt'>;
export type CashInput = Omit<CashAccount, 'id' | 'createdAt'>;
export type CashEntryInput = Omit<CashEntry, 'id' | 'createdAt' | 'cashId'>;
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
          : [...d.accounts, { ...input, id: newId(), createdAt: now() }],
      })),
    [update],
  );

  /** Supprime la plateforme, ses titres et leur historique. */
  const deleteAccount = useCallback(
    (id: string) =>
      update((d) => {
        const gone = new Set(d.holdings.filter((h) => h.accountId === id).map((h) => h.id));
        const goneCash = new Set((d.cashAccounts ?? []).filter((c) => c.accountId === id).map((c) => c.id));
        return {
          ...d,
          accounts: d.accounts.filter((a) => a.id !== id),
          holdings: d.holdings.filter((h) => !gone.has(h.id)),
          transactions: d.transactions.filter((t) => !gone.has(t.holdingId)),
          cashAccounts: (d.cashAccounts ?? []).filter((c) => !goneCash.has(c.id)),
          cashEntries: (d.cashEntries ?? []).filter((e) => !goneCash.has(e.cashId)),
        };
      }),
    [update],
  );

  /** Nouveau titre et son premier achat. */
  const addHolding = useCallback(
    (input: HoldingInput, firstBuy: { quantity: number; price?: number; fees?: number; date: string }) =>
      update((d) => {
        const id = newId();
        const tx: Transaction = { id: newId(), holdingId: id, type: 'BUY', ...firstBuy, createdAt: now() };
        return {
          ...d,
          holdings: [...d.holdings, { ...input, id, createdAt: now() }],
          transactions: firstBuy.quantity > 0 ? [...d.transactions, tx] : d.transactions,
        };
      }),
    [update],
  );

  const updateHolding = useCallback(
    (id: string, input: HoldingInput) =>
      update((d) => ({ ...d, holdings: d.holdings.map((h) => (h.id === id ? { ...h, ...input } : h)) })),
    [update],
  );

  const deleteHolding = useCallback(
    (id: string) =>
      update((d) => ({
        ...d,
        holdings: d.holdings.filter((h) => h.id !== id),
        transactions: d.transactions.filter((t) => t.holdingId !== id),
      })),
    [update],
  );

  const upsertTransaction = useCallback(
    (input: TransactionInput, id?: string) =>
      update((d) => ({
        ...d,
        transactions: id
          ? d.transactions.map((t) => (t.id === id ? { ...t, ...input } : t))
          : [...d.transactions, { ...input, id: newId(), createdAt: now() }],
        // Un prix d'opération récent sert aussi de dernier prix connu pour le titre.
        holdings:
          input.price !== undefined && input.date >= today()
            ? d.holdings.map((h) =>
                h.id === input.holdingId ? { ...h, currentPrice: input.price!, priceUpdatedAt: now() } : h,
              )
            : d.holdings,
      })),
    [update],
  );

  const deleteTransaction = useCallback(
    (id: string) => update((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== id) })),
    [update],
  );

  /** Crée ou modifie un compte bancaire ; à la création, `entries` donne le premier solde. */
  const upsertCash = useCallback(
    (input: CashInput, id?: string, entries: CashEntryInput[] = []) =>
      update((d) => {
        const cashId = id ?? newId();
        const list = d.cashAccounts ?? [];
        return {
          ...d,
          cashAccounts: id ? list.map((c) => (c.id === id ? { ...c, ...input } : c)) : [...list, { ...input, id: cashId, createdAt: now() }],
          cashEntries: [...(d.cashEntries ?? []), ...entries.map((e) => ({ ...e, cashId, id: newId(), createdAt: now() }))],
        };
      }),
    [update],
  );

  const deleteCash = useCallback(
    (id: string) =>
      update((d) => ({
        ...d,
        cashAccounts: (d.cashAccounts ?? []).filter((c) => c.id !== id),
        cashEntries: (d.cashEntries ?? []).filter((e) => e.cashId !== id),
      })),
    [update],
  );

  const addCashEntries = useCallback(
    (cashId: string, entries: CashEntryInput[]) =>
      update((d) => ({
        ...d,
        cashEntries: [...(d.cashEntries ?? []), ...entries.map((e) => ({ ...e, cashId, id: newId(), createdAt: now() }))],
      })),
    [update],
  );

  const deleteCashEntry = useCallback(
    (id: string) => update((d) => ({ ...d, cashEntries: (d.cashEntries ?? []).filter((e) => e.id !== id) })),
    [update],
  );

  const replaceAll = useCallback((next: PortfolioData) => update(() => next), [update]);

  const holdings = useMemo(() => derivePositions(data), [data]);
  const accountsById = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const holdingsById = useMemo(() => new Map(holdings.map((h) => [h.id, h])), [holdings]);

  return {
    data,
    holdings,
    status,
    storageInfo: status === 'loading' ? '' : repo.describe(),
    accountsById,
    holdingsById,
    upsertAccount,
    deleteAccount,
    addHolding,
    updateHolding,
    deleteHolding,
    upsertTransaction,
    deleteTransaction,
    replaceAll,
    upsertCash,
    deleteCash,
    addCashEntries,
    deleteCashEntry,
  };
}

const defaultRepo = createRepository();
