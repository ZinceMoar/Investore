import { breakdown, byAccount, computeTotals, gainPercent, mainCurrency, type Slice } from '../domain/portfolio';
import { formatAmounts, formatMoney, formatPercent } from '../domain/format';
import { ASSET_CLASSES, type Account, type AssetClass, type Holding } from '../domain/types';

interface Props {
  accounts: Account[];
  holdings: Holding[];
}

export function Summary({ accounts, holdings }: Props) {
  const totals = computeTotals(holdings);
  const currency = mainCurrency(holdings);
  const cost = totals.costKnown[currency] ?? 0;
  const gain = (totals.valueWithCost[currency] ?? 0) - cost;
  const pct = gainPercent(gain, cost);
  const otherCurrencies = Object.keys(totals.value).filter((c) => c !== currency);

  return (
    <section className="summary">
      <div className="cards">
        <Card label="Valeur totale" value={formatAmounts(totals.value).join(' + ') || formatMoney(0, 'EUR')} />
        <Card label="Montant investi" value={formatMoney(cost, currency)} sub="lignes avec prix de revient" />
        <Card
          label="Plus / moins-value"
          value={formatMoney(gain, currency)}
          sub={pct === undefined ? undefined : formatPercent(pct)}
          tone={gain > 0 ? 'pos' : gain < 0 ? 'neg' : undefined}
        />
        <Card label="Plateformes / lignes" value={`${accounts.length} / ${holdings.length}`} />
      </div>
      {holdings.length > 0 && (
        <div className="breakdowns">
          <Breakdown
            title={`Répartition par plateforme (${currency})`}
            slices={breakdown(holdings, currency, (h) => h.accountId, byAccount(accounts))}
            currency={currency}
          />
          <Breakdown
            title={`Répartition par classe d'actif (${currency})`}
            slices={breakdown(holdings, currency, (h) => h.assetClass, (k) => ASSET_CLASSES[k as AssetClass] ?? k)}
            currency={currency}
          />
        </div>
      )}
      {otherCurrencies.length > 0 && (
        <p className="hint">
          Les répartitions et la plus-value portent sur les lignes en {currency}. Lignes dans d'autres devises :{' '}
          {otherCurrencies.join(', ')}.
        </p>
      )}
    </section>
  );
}

function Card({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'pos' | 'neg' }) {
  return (
    <div className="card">
      <div className="card-label">{label}</div>
      <div className={`card-value ${tone ?? ''}`}>{value}</div>
      {sub && <div className={`card-sub ${tone ?? ''}`}>{sub}</div>}
    </div>
  );
}

function Breakdown({ title, slices, currency }: { title: string; slices: Slice[]; currency: string }) {
  return (
    <div className="breakdown">
      <h3>{title}</h3>
      <ul>
        {slices.map((s) => (
          <li key={s.key}>
            <div className="bar-label">
              <span>{s.label}</span>
              <span className="muted">
                {formatMoney(s.value, currency)} · {s.percent.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %
              </span>
            </div>
            <div className="bar">
              <div className="bar-fill" style={{ width: `${s.percent}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
