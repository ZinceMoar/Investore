import { useState, type FormEvent } from 'react';
import { formatMoney } from '../domain/format';
import { findQuote, fromDirectory, type MarketData } from '../domain/market';
import { asIsin, placeOf, searchSecurities, type SecurityHit } from '../domain/search';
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
  /** Bascule vers la saisie d'un compte bancaire (solde + intérêts). */
  onCash?: (accountId: string) => void;
  onClose: () => void;
}

export function HoldingForm({ accounts, market, holding, defaultAccountId, onCreate, onUpdate, onCash, onClose }: Props) {
  const [accountId, setAccountId] = useState(holding?.accountId ?? defaultAccountId ?? accounts[0]?.id ?? '');
  const [name, setName] = useState(holding?.name ?? '');
  const [symbol, setSymbol] = useState(holding?.symbol ?? '');
  const [isin, setIsin] = useState(holding?.isin ?? '');
  const [place, setPlace] = useState('');
  const [assetClass, setAssetClass] = useState<AssetClass>(holding?.assetClass ?? 'ETF');
  const [currency, setCurrency] = useState(holding?.currency ?? 'EUR');
  const [quantity, setQuantity] = useState('');
  const [buyPrice, setBuyPrice] = useState('');
  const [date, setDate] = useState(today());
  const [currentPrice, setCurrentPrice] = useState(toField(holding?.currentPrice));
  const [notes, setNotes] = useState(holding?.notes ?? '');
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(false);
  const [showDetails, setShowDetails] = useState(!!holding);

  // Cours suivi en détail (ticker) ou, à défaut, dernier cours de l'annuaire trouvé par l'ISIN.
  const quote = findQuote(market, symbol) ?? fromDirectory(market, isin || undefined);
  const suggestions = picked ? [] : searchSecurities(name, market, 8);
  const typedIsin = asIsin(name);

  const pick = (e: SecurityHit) => {
    setName(e.name);
    setSymbol(e.symbol);
    setIsin(e.isin ?? '');
    setPlace(e.place);
    setAssetClass(e.assetClass);
    // Achats en euros par défaut : un cours en dollars est converti à l'affichage.
    setCurrency('EUR');
    setPicked(true);
    setShowDetails(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cur = currency.trim().toUpperCase() || 'EUR';
    let price = currentPrice.trim() === '' ? undefined : parseNum(currentPrice);
    if (price !== undefined && (!Number.isFinite(price) || price < 0)) return setError('Prix actuel invalide.');
    const base = {
      accountId,
      name: name.trim(),
      symbol: symbol.trim() || undefined,
      // Un ISIN tapé dans le champ « Titre » est gardé : le cours viendra dès que l'annuaire connaîtra le titre.
      isin: isin || typedIsin || undefined,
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
        {!holding && onCash && (
          <p className="hint cash-switch">
            Un compte épargne ou un livret ?{' '}
            <button type="button" className="link" onClick={() => onCash(accountId)}>
              Saisir un compte bancaire (solde et intérêts)
            </button>
          </p>
        )}
        <div className="combo">
          <label>
            Titre *
            <input
              required
              value={name}
              onChange={(e) => {
                const typed = asIsin(e.target.value);
                setName(e.target.value);
                // Un ISIN tapé reste gardé quand on le remplace par le nom du fonds ; celui d'un titre choisi
                // dans la liste est oublié dès qu'on modifie le nom.
                if (typed) setIsin(typed);
                else if (picked) setIsin('');
                setPicked(false);
              }}
              placeholder="Nom, ticker ou code ISIN : Amundi MSCI World, Apple, LU1681043599…"
              autoComplete="off"
              role="combobox"
              aria-expanded={suggestions.length > 0}
              aria-controls="catalog-list"
            />
          </label>
          {suggestions.length > 0 && (
            <ul className="suggestions" id="catalog-list" role="listbox">
              {suggestions.map((e) => {
                const q = market?.quotes[e.symbol];
                // Cours en euros d'abord (cotation suivie ou annuaire), sinon dans la devise de la cotation.
                const shown: [number, string] | undefined =
                  q?.price != null && q.currency === 'EUR'
                    ? [q.price, 'EUR']
                    : e.price != null
                      ? [e.price, 'EUR']
                      : q?.price != null && q.currency
                        ? [q.price, q.currency]
                        : undefined;
                return (
                  <li key={e.isin ?? e.symbol} role="option" aria-selected="false">
                    <button type="button" onClick={() => pick(e)}>
                      <span className="line-name">
                        <span className="strong">{e.name}</span>
                        <span className="muted small">
                          {[e.symbol.replace(/\.[A-Z]+$/, ''), e.place, ASSET_CLASSES[e.assetClass]].filter(Boolean).join(' · ')}
                          {e.isin ? ` · ${e.isin}` : ''}
                        </span>
                      </span>
                      {shown && <span className="num small">{formatMoney(shown[0], shown[1])}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {!picked && name.trim().length >= 2 && suggestions.length === 0 && !holding && (
            <p className="hint">
              {typedIsin
                ? !market?.directory
                  ? 'Liste des titres en cours de chargement… Réessayez dans un instant.'
                  : "Ce code n'est coté sur aucune des places suivies (Euronext, Xetra, Francfort). C'est souvent un fonds non coté en bourse : épargne salariale (FCPE), support d'assurance-vie ou OPCVM. Remplacez le code par le nom du fonds : l'ISIN est gardé. Indiquez son prix (la valeur liquidative de votre relevé) ; il faudra le mettre à jour à la main."
                : 'Pas dans la liste : essayez le code ISIN (12 caractères, ex. FR0000120271), ou gardez ce nom et complétez le ticker ci-dessous.'}
            </p>
          )}
        </div>
        {!picked && isin && !typedIsin && (
          <p className="hint">
            Code ISIN gardé : {isin}.{' '}
            <button type="button" className="link" onClick={() => setIsin('')}>
              Retirer
            </button>
          </p>
        )}
        {picked && (
          <p className="hint ok">
            Titre reconnu : {[symbol.replace(/\.[A-Z]+$/, ''), place || placeOf(symbol)].filter(Boolean).join(' · ')}
            {isin ? ` · ${isin}` : ''}
            {quote?.price != null && quote.currency ? `, cours ${formatMoney(quote.price, quote.currency)}` : ''}. Le prix se
            mettra à jour tout seul.{' '}
            <button type="button" className="link" onClick={() => setShowDetails((v) => !v)}>
              {showDetails ? 'Masquer les détails' : 'Voir les détails'}
            </button>
          </p>
        )}
        {(!picked || showDetails) && (
          <label>
            Ticker
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="ex. CW8.PA, AAPL, BTC-EUR"
              autoCapitalize="characters"
            />
            {!picked && quote && <span className="hint ok">Cours reconnu : {quote.name}.</span>}
          </label>
        )}
        {(!picked || showDetails) && (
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
        )}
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
