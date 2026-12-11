import { useState, type FormEvent } from 'react';
import { ACCOUNT_TYPES, type Account, type AccountType } from '../domain/types';
import type { AccountInput } from '../usePortfolio';
import { Modal } from './Modal';

interface Props {
  account?: Account;
  onSubmit: (input: AccountInput) => void;
  /** Présent en modification : bouton « Supprimer la plateforme ». */
  onDelete?: () => void;
  onClose: () => void;
}

export function AccountForm({ account, onSubmit, onDelete, onClose }: Props) {
  const [name, setName] = useState(account?.name ?? '');
  const [institution, setInstitution] = useState(account?.institution ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'PEA');
  const [notes, setNotes] = useState(account?.notes ?? '');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ name: name.trim(), institution: institution.trim(), type, notes: notes.trim() || undefined });
    onClose();
  };

  return (
    <Modal title={account ? 'Modifier la plateforme' : 'Nouvelle plateforme'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>
          Type de compte
          <select value={type} onChange={(e) => setType(e.target.value as AccountType)}>
            {Object.entries(ACCOUNT_TYPES).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Établissement
          <input
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            placeholder="Courtier, banque, assureur, plateforme…"
          />
        </label>
        <label>
          Nom *
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. PEA Boursorama" />
        </label>
        <label>
          Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </label>
        <footer className="form-actions">
          {onDelete && (
            <button type="button" className="link danger push-left" onClick={onDelete}>
              Supprimer la plateforme
            </button>
          )}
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
