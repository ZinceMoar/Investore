import { useState, type FormEvent } from 'react';
import { ASSET_CLASSES, CURRENCIES, type Account, type AssetClass, type Holding } from '../domain/types';
import type { HoldingInput } from '../usePortfolio';
import { Modal } from './Modal';

interface Props {
  accounts: Account[];
  holding?: Holding;
  defaultAccountId?: string;
  onSubmit: (input: HoldingInput) => void;
  onClose: () => void;
}

const parseNum = (s: string) => Number(s.replace(',', '.').replace(/\s/g, ''));
const toField = (n: number | undefined) => (n === undefined ? '' : String(n));

export function HoldingForm({ accounts, holding, defaultAccountId, onSubmit, onClose }: Props) {
  const [accountId, setAccountId] = useState(holding?.accountId ?? defaultAccountId ?? accounts[0]?.id ?? '');
  const [name, setName] = useState(holding?.name ?? '');
  const [symbol, setSymbol] = useState(holding?.symbol ?? '');
  const [assetClass, setAssetClass] = useState<AssetClass>(holding?.assetClass ?? 'ETF');
  const [quantity, setQuantity] = useState(toField(holding?.quantity ?? 1));
  const [unitCost, setUnitCost] = useState(toField(holding?.unitCost));
  const [currentPrice, setCurrentPrice] = useState(toField(holding?.currentPrice));
  const [currency, setCurrency] = useState(holding?.currency ?? 'EUR');
  const [notes, setNotes] = useState(holding?.notes ?? '');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = parseNum(quantity);
    const p = parseNum(currentPrice);
    const c = unitCost.trim() === '' ? undefined : parseNum(unitCost);
    if (!Number.isFinite(q) || q < 0) return setError('Quantité invalide.');
    if (!Number.isFinite(p) || p < 0) return setError('Prix actuel invalide.');
    if (c !== undefined && (!Number.isFinite(c) || c < 0)) return setError('Prix de revient invalide.');
    const priceChanged = !holding || holding.currentPrice !== p;
    onSubmit({
      accountId,
      name: name.trim(),
      symbol: symbol.trim() || undefined,
      assetClass,
      quantity: q,
      unitCost: c,
      currentPrice: p,
      currency: currency.trim().toUpperCase() || 'EUR',
      priceUpdatedAt: priceChanged ? new Date().toISOString() : holding.priceUpdatedAt,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <Modal title={holding ? "Modifier l'investissement" : 'Nouvel investissement'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>
          Lieu de détention *
          <select required value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.institution ? ` — ${a.institution}` : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <label className="grow">
            Nom *
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Amundi MSCI World" />
          </label>
          <label>
            Ticker / ISIN
            <input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="ex. CW8" />
          </label>
        </div>
        <div className="row">
          <label className="grow">
            Classe d'actif
            <select value={assetClass} onChange={(e) => setAssetClass(e.target.value as AssetClass)}>
              {Object.entries(ASSET_CLASSES).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Devise
            <input list="currencies" value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={5} />
            <datalist id="currencies">
              {CURRENCIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="row">
          <label>
            Quantité *
            <input required inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <label>
            Prix de revient unitaire
            <input inputMode="decimal" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="PRU" />
          </label>
          <label>
            Prix actuel unitaire *
            <input
              required
              inputMode="decimal"
              value={currentPrice}
              onChange={(e) => setCurrentPrice(e.target.value)}
            />
          </label>
        </div>
        <p className="hint">
          Pour un livret, un fonds euros ou des liquidités, mettez une quantité de 1 et le solde comme prix.
        </p>
        <label>
          Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </label>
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
