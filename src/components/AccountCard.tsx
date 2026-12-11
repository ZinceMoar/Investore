import { computeTotals, gainPercent, holdingGain, holdingValue } from '../domain/portfolio';
import { formatAmounts, formatDate, formatMoney, formatNumber, formatPercent } from '../domain/format';
import { ACCOUNT_TYPES, ASSET_CLASSES, type Account, type Holding } from '../domain/types';

interface Props {
  account: Account;
  holdings: Holding[];
  onEditAccount: () => void;
  onDeleteAccount: () => void;
  onAddHolding: () => void;
  onEditHolding: (h: Holding) => void;
  onDeleteHolding: (h: Holding) => void;
}

export function AccountCard(p: Props) {
  const { account, holdings } = p;
  const totals = computeTotals(holdings);
  return (
    <section className="account">
      <header className="account-header">
        <div>
          <h2>{account.name}</h2>
          <div className="muted">
            <span className="badge">{ACCOUNT_TYPES[account.type]}</span>
            {account.institution && <> · {account.institution}</>}
          </div>
          {account.notes && <p className="muted small">{account.notes}</p>}
        </div>
        <div className="account-side">
          <div className="account-total">{formatAmounts(totals.value).join(' + ') || '—'}</div>
          <div className="actions">
            <button onClick={p.onAddHolding}>+ Investissement</button>
            <button onClick={p.onEditAccount}>Modifier</button>
            <button className="danger" onClick={p.onDeleteAccount}>
              Supprimer
            </button>
          </div>
        </div>
      </header>
      {holdings.length === 0 ? (
        <p className="muted empty-account">Aucun investissement sur cette plateforme.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Investissement</th>
                <th>Classe</th>
                <th className="num">Quantité</th>
                <th className="num">PRU</th>
                <th className="num">Prix actuel</th>
                <th className="num">Valeur</th>
                <th className="num">+/- value</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {holdings.map((h) => {
                const gain = holdingGain(h);
                const pct = gain === undefined || h.unitCost === undefined ? undefined : gainPercent(gain, h.quantity * h.unitCost);
                const tone = gain === undefined ? '' : gain > 0 ? 'pos' : gain < 0 ? 'neg' : '';
                return (
                  <tr key={h.id}>
                    <td>
                      <div className="strong">{h.name}</div>
                      {h.symbol && <div className="muted small">{h.symbol}</div>}
                      {h.notes && <div className="muted small">{h.notes}</div>}
                    </td>
                    <td>{ASSET_CLASSES[h.assetClass]}</td>
                    <td className="num">{formatNumber(h.quantity)}</td>
                    <td className="num">{h.unitCost === undefined ? '—' : formatMoney(h.unitCost, h.currency)}</td>
                    <td className="num">
                      {formatMoney(h.currentPrice, h.currency)}
                      <div className="muted small">au {formatDate(h.priceUpdatedAt)}</div>
                    </td>
                    <td className="num strong">{formatMoney(holdingValue(h), h.currency)}</td>
                    <td className={`num ${tone}`}>
                      {gain === undefined ? '—' : formatMoney(gain, h.currency)}
                      {pct !== undefined && <div className="small">{formatPercent(pct)}</div>}
                    </td>
                    <td className="row-actions">
                      <button className="icon-btn" onClick={() => p.onEditHolding(h)} title="Modifier">
                        ✎
                      </button>
                      <button className="icon-btn danger" onClick={() => p.onDeleteHolding(h)} title="Supprimer">
                        🗑
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
