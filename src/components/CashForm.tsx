import { useState, type FormEvent } from 'react';
import { CURRENCIES, today, type Account, type CashAccount } from '../domain/types';
import type { CashEntryInput, CashInput } from '../usePortfolio';
import { parseNum, toField } from './fields';
import { Modal } from './Modal';

interface Props {
  accounts: Account[];
  /** Absent : création d'un compte avec son solde de départ. */
  cash?: CashAccount;
  defaultAccountId?: string;
  onSubmit: (input: CashInput, firstEntries: CashEntryInput[]) => void;
  onClose: () => void;
}

/** Saisie d'un compte bancaire rémunéré : solde, devise, taux. */
export function CashForm({ accounts, cash, defaultAccountId, onSubmit, onClose }: Props) {
  const [accountId, setAccountId] = useState(cash?.accountId ?? defaultAccountId ?? accounts[0]?.id ?? '');
  const [name, setName] = useState(cash?.name ?? '');
  const [currency, setCurrency] = useState(cash?.currency ?? 'EUR');
  const [balance, setBalance] = useState('');
  const [date, setDate] = useState(today());
  const [rate, setRate] = useState(toField(cash?.rate));
  const [notes, setNotes] = useState(cash?.notes ?? '');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = rate.trim() === '' ? undefined : parseNum(rate.replace('%', ''));
    if (r !== undefined && (!Number.isFinite(r) || r < 0 || r > 100)) return setError('Taux invalide (en %, ex. 4,75).');
    const entries: CashEntryInput[] = [];
    if (!cash) {
      const b = parseNum(balance);
      if (!Number.isFinite(b)) return setError('Solde invalide.');
      entries.push({ kind: 'BALANCE', date, amount: b });
    }
    onSubmit({ accountId, name: name.trim(), currency: currency.trim().toUpperCase() || 'EUR', rate: r, notes: notes.trim() || undefined }, entries);
    onClose();
  };

  return (
    <Modal title={cash ? 'Modifier le compte bancaire' : 'Nouveau compte bancaire'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>
          Banque (plateforme) *
          <select required value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.institution ? ` — ${a.institution}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nom du compte *
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Compte épargne, Livret A…" />
        </label>
        <div className="row">
          {!cash && (
            <label className="grow">
              Solde actuel *
              <input required inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} />
            </label>
          )}
          <label>
            Devise du compte
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {[...new Set([...CURRENCIES, currency])].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!cash && (
          <label>
            Date du solde
            <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}
        {currency !== 'EUR' && (
          <p className="hint">Le solde reste en {currency} sur la fiche du compte ; il est converti en euros au cours du jour pour les totaux.</p>
        )}
        <label>
          Taux d'intérêt annuel (facultatif)
          <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="ex. 4,75 (en %)" />
        </label>
        <label>
          Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </label>
        {!cash && (
          <p className="hint">
            Ensuite, chaque mois : « Mettre à jour le solde » et « + Intérêts », ou importez le relevé CSV de la banque pour retrouver
            les intérêts tout seuls.
          </p>
        )}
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
