import { useState, type ChangeEvent } from 'react';
import { newInterests, parseBankStatement, type BankStatement } from '../domain/cash';
import { formatDay, formatMoney } from '../domain/format';
import type { CashEntry } from '../domain/types';
import type { CashEntryInput } from '../usePortfolio';
import { Modal } from './Modal';

interface Props {
  name: string;
  currency: string;
  entries: CashEntry[];
  onImport: (entries: CashEntryInput[]) => void;
  onClose: () => void;
}

/**
 * Import d'un relevé CSV de la banque (ex. Westpac : Exporter > CSV). Le fichier est lu
 * sur l'appareil ; seuls la date et le montant des intérêts (et le dernier solde) sont gardés.
 */
export function CashImport({ name, currency, entries, onImport, onClose }: Props) {
  const [parsed, setParsed] = useState<BankStatement | null>(null);
  const [error, setError] = useState('');
  const [withBalance, setWithBalance] = useState(true);

  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setParsed(null);
    try {
      setParsed(parseBankStatement(await file.text()));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const fresh = parsed ? newInterests(entries, parsed.interests) : [];
  const total = fresh.reduce((t, i) => t + i.amount, 0);
  const balanceKnown =
    parsed?.lastBalance && entries.some((x) => x.kind === 'BALANCE' && x.date === parsed.lastBalance!.date && x.amount === parsed.lastBalance!.amount);

  const confirm = () => {
    if (!parsed) return;
    const list: CashEntryInput[] = fresh.map((i) => ({ kind: 'INTEREST', date: i.date, amount: i.amount }));
    if (withBalance && parsed.lastBalance && !balanceKnown) list.push({ kind: 'BALANCE', ...parsed.lastBalance });
    onImport(list);
    onClose();
  };

  return (
    <Modal title="Importer un relevé" onClose={onClose}>
      <div className="form">
        <p className="muted small">
          {name} : choisissez le relevé exporté depuis votre banque (fichier CSV). Sur le site Westpac : compte › Transactions ›
          Export › CSV. Le fichier est lu sur ce téléphone et n'est envoyé nulle part ; seuls la date et le montant des intérêts
          sont gardés.
        </p>
        <label>
          Relevé (CSV)
          {/* Pas de filtre « accept » : sur Android, Google Drive grise les CSV dont il annonce un autre type. */}
          <input type="file" onChange={read} />
        </label>
        {error && <p className="error">{error}</p>}
        {parsed && (
          <>
            <p>
              {parsed.lines} opération(s) lue(s).{' '}
              {parsed.interests.length === 0
                ? 'Aucun versement d’intérêts trouvé.'
                : `${parsed.interests.length} versement(s) d’intérêts trouvé(s)${fresh.length < parsed.interests.length ? `, dont ${parsed.interests.length - fresh.length} déjà enregistré(s)` : ''}.`}
            </p>
            {fresh.length > 0 && (
              <ul className="cash-list">
                {fresh.map((i) => (
                  <li key={`${i.date}${i.amount}`}>
                    <span>{formatDay(i.date)}</span>
                    <span className="pos">+{formatMoney(i.amount, currency)}</span>
                  </li>
                ))}
                <li className="strong">
                  <span>Total</span>
                  <span className="pos">+{formatMoney(total, currency)}</span>
                </li>
              </ul>
            )}
            {parsed.lastBalance && !balanceKnown && (
              <label className="check">
                <input type="checkbox" checked={withBalance} onChange={(e) => setWithBalance(e.target.checked)} />
                Mettre le solde à {formatMoney(parsed.lastBalance.amount, currency)} (au {formatDay(parsed.lastBalance.date)})
              </label>
            )}
          </>
        )}
        <footer className="form-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="primary"
            disabled={!parsed || (fresh.length === 0 && !(withBalance && parsed.lastBalance && !balanceKnown))}
            onClick={confirm}
          >
            Importer
          </button>
        </footer>
      </div>
    </Modal>
  );
}
