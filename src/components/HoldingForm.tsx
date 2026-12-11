import { useState, type FormEvent } from 'react';
import { formatMoney } from '../domain/format';
import { findQuote, type MarketData } from '../domain/market';
import { ASSET_CLASSES, CURRENCIES, today, type Account, type AssetClass, type StoredHolding } from '../domain/types';
import type { HoldingInput } from '../usePortfolio';
import { parseNum, toField } from './fields';
import { Modal } from './Modal';

interface FirstBuy {
  quantity: number;
  price?: number;
  fees?: number;
  date: string;
}

interface Props {
  accounts: Account[];
  market: MarketData | null;
  /** Absent : création d'un titre avec son premier achat. */
  holding?: StoredHolding;
  defaultAccountId?: string;
  onCreate: (input: HoldingInput, firstBuy: FirstBuy) => void;
  onUpdate: (input: HoldingInput) => void;
  onClose: () => void;
}

export function HoldingForm({ accounts, market, holding, defaultAccountId, onCreate, onUpdate, onClose }: Props) {
  const [accountId, setAccountId] = useState(holding?.accountId ?? defaultAccountId ?? accounts[0]?.id ?? '');
  const [name, setName] = useState(holding?.name ?? '');
  const [symbol, setSymbol] = useState(holding?.symbol ?? '');
  const [assetClass, setAssetClass] = useState<AssetClass>(holding?.assetClass ?? 'ETF');
  const [currency, setCurrency] = useState(holding?.currency ?? 'EUR');
  const [quantity, setQuantity] = useState('');
  const [buyPrice, setBuyPrice] = useState('');
  const [date, setDate] = useState(today());
  const [currentPrice, setCurrentPrice] = useState(toField(holding?.currentPrice));
  const [notes, setNotes] = useState(holding?.notes ?? '');
  const [error, setError] = useState('');

  const quote = findQuote(market, symbol);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cur = currency.trim().toUpperCase() || 'EUR';
    let price = currentPrice.trim() === '' ? undefined : parseNum(currentPrice);
    if (price !== undefined && (!Number.isFinite(price) || price < 0)) return setError('Prix actuel invalide.');
    const base = {
      accountId,
      name: name.trim(),
      symbol: symbol.trim() || undefined,
      assetClass,
      currency: cur,
      notes: notes.trim() || undefined,
    };
    if (holding) {
      if (price === undefined) return setError('Indiquez le prix actuel.');
      onUpdate({
        ...base,
        currentPrice: price,
        priceUpdatedAt: price !== holding.currentPrice ? new Date().toISOString() : holding.priceUpdatedAt,
      });
    } else {
      const q = parseNum(quantity);
      const bp = buyPrice.trim() === '' ? undefined : parseNum(buyPrice);
      if (!Number.isFinite(q) || q <= 0) return setError('Quantité invalide.');
      if (bp !== undefined && (!Number.isFinite(bp) || bp < 0)) return setError("Prix d'achat invalide.");
      price ??= bp ?? (quote && quote.currency === cur ? (quote.price ?? undefined) : undefined);
      if (price === undefined) return setError("Indiquez au moins le prix d'achat ou le prix actuel.");
      onCreate({ ...base, currentPrice: price, priceUpdatedAt: new Date().toISOString() }, { quantity: q, price: bp, date });
    }
    onClose();
  };

  return (
    <Modal title={holding ? 'Modifier le titre' : 'Nouvel investissement'} onClose={onClose}>
      <form onSubmit={submit} className="form">
        <label>
          Plateforme *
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
            Ticker
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="ex. CW8.PA"
              autoCapitalize="characters"
            />
          </label>
        </div>
        {quote ? (
          <p className="hint ok">
            Cours reconnu : {quote.name}
            {quote.price !== null && quote.currency ? `, ${formatMoney(quote.price, quote.currency)}` : ''}. Le prix se
            mettra à jour tout seul.
          </p>
        ) : (
          <p className="hint">
            Avec le ticker (ex. CW8.PA, AAPL, BTC-EUR), le cours se met à jour tout seul pour les titres suivis.
          </p>
        )}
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
        {!holding && (
          <>
            <div className="row">
              <label>
                Quantité achetée *
                <input required inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </label>
              <label>
                Prix d'achat unitaire
                <input inputMode="decimal" value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} />
              </label>
              <label>
                Date d'achat
                <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
              </label>
            </div>
            <p className="hint">
              Vous avez acheté en plusieurs fois ? Indiquez la quantité totale et le prix moyen, ou ajoutez ensuite chaque
              achat dans l'historique.
            </p>
          </>
        )}
        <label>
          Prix actuel unitaire {holding ? '*' : '(facultatif)'}
          <input
            inputMode="decimal"
            value={currentPrice}
            onChange={(e) => setCurrentPrice(e.target.value)}
            placeholder={quote ? 'mis à jour automatiquement' : ''}
          />
        </label>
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
