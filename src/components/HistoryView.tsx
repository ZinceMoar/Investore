import { useState } from 'react';
import { formatDay, formatMoney, formatNumber, formatSignedMoney, toneOf } from '../domain/format';
import { sortTransactions } from '../domain/positions';
import type { Account, Holding, Transaction } from '../domain/types';

interface Props {
  transactions: Transaction[];
  holdingsById: Map<string, Holding>;
  accountsById: Map<string, Account>;
  onAdd: () => void;
  onEdit: (t: Transaction) => void;
}

export function HistoryView({ transactions, holdingsById, accountsById, onAdd, onEdit }: Props) {
  const [filter, setFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const list = sortTransactions(transactions)
    .reverse()
    .filter((t) => filter === 'ALL' || t.type === filter)
    .filter((t) => {
      if (!q) return true;
      const h = holdingsById.get(t.holdingId);
      return [h?.name, h?.symbol, accountsById.get(h?.accountId ?? '')?.name].some((s) => s?.toLowerCase().includes(q));
    });

  const months = new Map<string, Transaction[]>();
  for (const t of list) {
    const key = t.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), t]);
  }
  const monthLabel = (key: string) =>
    new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(`${key}-15T12:00:00`));

  return (
    <>
      <div className="section-head">
        <h2>Historique</h2>
        <button className="primary" onClick={onAdd} disabled={holdingsById.size === 0}>
          + Opération
        </button>
      </div>
      <div className="filters">
        <input type="search" placeholder="Rechercher un titre ou une plateforme" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="segmented small" role="radiogroup" aria-label="Type">
          {(
            [
              ['ALL', 'Tout'],
              ['BUY', 'Achats'],
              ['SELL', 'Ventes'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {transactions.length === 0 && (
        <div className="empty">
          <h2>Aucune opération</h2>
          <p className="muted">Vos achats et ventes apparaîtront ici, du plus récent au plus ancien.</p>
        </div>
      )}
      {transactions.length > 0 && list.length === 0 && <p className="muted">Aucun résultat.</p>}
      {[...months.entries()].map(([key, txs]) => (
        <section key={key} className="platform">
          <header className="platform-head">
            <h3 className="cap">{monthLabel(key)}</h3>
          </header>
          <ul className="lines">
            {txs.map((t) => {
              const h = holdingsById.get(t.holdingId);
              const cur = h?.currency ?? 'EUR';
              const amount = t.price === undefined ? undefined : t.quantity * t.price + (t.type === 'BUY' ? 1 : -1) * (t.fees ?? 0);
              const signed = amount === undefined ? undefined : t.type === 'BUY' ? -amount : amount;
              return (
                <li key={t.id}>
                  <button className="line" onClick={() => onEdit(t)}>
                    <span className={`tx-badge ${t.type === 'BUY' ? 'buy' : 'sell'}`}>{t.type === 'BUY' ? 'Achat' : 'Vente'}</span>
                    <span className="line-name">
                      <span className="strong">{h?.name ?? 'Titre supprimé'}</span>
                      <span className="muted small">
                        {formatDay(t.date)} · {accountsById.get(h?.accountId ?? '')?.name ?? ''}
                        {t.initial && ' · position reprise'}
                      </span>
                    </span>
                    <span className="num">
                      <span className={`strong ${toneOf(signed)}`}>{signed === undefined ? '—' : formatSignedMoney(signed, cur)}</span>
                      <span className="muted small">
                        {formatNumber(t.quantity)} × {t.price === undefined ? '?' : formatMoney(t.price, cur)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
