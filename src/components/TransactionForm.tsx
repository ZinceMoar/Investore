import { useMemo, useState, type FormEvent } from 'react';
import { formatNumber } from '../domain/format';
import { quantityAt } from '../domain/positions';
import { today, type Account, type Holding, type Transaction, type TransactionType } from '../domain/types';
import type { TransactionInput } from '../usePortfolio';
import { parseNum, toField } from './fields';
import { Modal } from './Modal';

interface Props {
  holdings: Holding[];
  accountsById: Map<string, Account>;
  transactions: Transaction[];
  transaction?: Transaction;
  defaults?: { holdingId?: string; type?: TransactionType };
  onSubmit: (input: TransactionInput) => void;
  onDelete?: () => void;
  onClose: () => void;
}

export function TransactionForm(p: Props) {
  const t = p.transaction;
  const [type, setType] = useState<TransactionType>(t?.type ?? p.defaults?.type ?? 'BUY');
  const [holdingId, setHoldingId] = useState(t?.holdingId ?? p.defaults?.holdingId ?? p.holdings[0]?.id ?? '');
  const [date, setDate] = useState(t?.date ?? today());
  const [quantity, setQuantity] = useState(toField(t?.quantity));
  const [price, setPrice] = useState(toField(t?.price));
  const [fees, setFees] = useState(toField(t?.fees));
  const [note, setNote] = useState(t?.note ?? '');
  const [error, setError] = useState('');

  const holding = p.holdings.find((h) => h.id === holdingId);
  const available = useMemo(() => quantityAt(p.transactions, holdingId, t?.id), [p.transactions, holdingId, t?.id]);
  const sorted = [...p.holdings].sort((a, b) => a.name.localeCompare(b.name));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = parseNum(quantity);
    const pr = price.trim() === '' ? undefined : parseNum(price);
    const f = fees.trim() === '' ? undefined : parseNum(fees);
    if (!holding) return setError('Choisissez un titre.');
    if (!Number.isFinite(q) || q <= 0) return setError('Quantité invalide.');
    if (pr === undefined && !t?.initial) return setError('Indiquez le prix unitaire.');
    if (pr !== undefined && (!Number.isFinite(pr) || pr < 0)) return setError('Prix invalide.');
    if (f !== undefined && (!Number.isFinite(f) || f < 0)) return setError('Frais invalides.');
    if (type === 'SELL' && q > available + 1e-9) {
      return setError(`Vous ne détenez que ${formatNumber(available)} ${holding.name}.`);
    }
    p.onSubmit({ holdingId, type, date, quantity: q, price: pr, fees: f, note: note.trim() || undefined, initial: t?.initial });
    p.onClose();
  };

  return (
    <Modal title={t ? "Modifier l'opération" : type === 'BUY' ? 'Nouvel achat' : 'Nouvelle vente'} onClose={p.onClose}>
      <form onSubmit={submit} className="form">
        <div className="segmented" role="radiogroup" aria-label="Type d'opération">
          {(['BUY', 'SELL'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={type === k}
              className={type === k ? `on ${k === 'BUY' ? 'buy' : 'sell'}` : ''}
              onClick={() => setType(k)}
            >
              {k === 'BUY' ? 'Achat' : 'Vente'}
            </button>
          ))}
        </div>
        <label>
          Titre *
          <select value={holdingId} onChange={(e) => setHoldingId(e.target.value)}>
            {sorted.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} — {p.accountsById.get(h.accountId)?.name ?? ''}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <label>
            Date *
            <input type="date" required value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            Quantité *
            <input required inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </label>
        </div>
        {type === 'SELL' && holding && (
          <p className="hint">
            Quantité détenue : {formatNumber(available)}{' '}
            <button type="button" className="link" onClick={() => setQuantity(String(available))}>
              Tout vendre
            </button>
          </p>
        )}
        <div className="row">
          <label>
            Prix unitaire {holding ? `(${holding.currency})` : ''} *
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          <label>
            Frais
            <input inputMode="decimal" value={fees} onChange={(e) => setFees(e.target.value)} placeholder="0" />
          </label>
        </div>
        <label>
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <footer className="form-actions">
          {p.onDelete && (
            <button type="button" className="danger push-left" onClick={p.onDelete}>
              Supprimer
            </button>
          )}
          <button type="button" onClick={p.onClose}>
            Annuler
          </button>
          <button type="submit" className="primary">
            Enregistrer
          </button>
        </footer>
      </form>
    </Modal>
  );
}
