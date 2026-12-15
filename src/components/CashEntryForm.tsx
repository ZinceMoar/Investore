import { useState, type FormEvent } from 'react';
import { today } from '../domain/types';
import type { CashEntryInput } from '../usePortfolio';
import { parseNum } from './fields';
import { Modal } from './Modal';

interface Props {
  kind: 'BALANCE' | 'INTEREST';
  name: string;
  currency: string;
  /** Solde actuel, proposé par défaut pour une mise à jour. */
  current?: number;
  onSubmit: (entry: CashEntryInput) => void;
  onClose: () => void;
}

/** Mise à jour du solde ou ajout d'intérêts versés, en deux champs. */
export function CashEntryForm({ kind, name, currency, current, onSubmit, onClose }: Props) {
  const [amount, setAmount] = useState(kind === 'BALANCE' && current !== undefined ? String(Math.round(current * 100) / 100) : '');
  const [date, setDate] = useState(today());
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const a = parseNum(amount);
    if (!Number.isFinite(a) || (kind === 'INTEREST' && a <= 0)) return setError('Montant invalide.');
    onSubmit({ kind, date, amount: a });
    onClose();
  };

  return (
    <Modal title={kind === 'BALANCE' ? 'Mettre à jour le solde' : 'Intérêts reçus'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <p className="muted small">{name}</p>
        <div className="row">
          <label className="grow">
            {kind === 'BALANCE' ? `Solde du compte (${currency}) *` : `Montant des intérêts (${currency}) *`}
            <input required autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>
            {kind === 'BALANCE' ? 'À la date du' : 'Versés le'}
            <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        {kind === 'BALANCE' && <p className="hint">Le solde tel qu'affiché dans l'appli de la banque, intérêts déjà versés compris.</p>}
        {error && <p className="error">{error}</p>}
        <footer className="form-actions">
          <button type="button" onClick={onClose}>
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
