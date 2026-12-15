import { useState } from 'react';
import { formatDateTime, formatMoney, formatPercent, toneOf } from '../domain/format';
import type { MarketData, NewsItem, Quote, Valued } from '../domain/market';
import { marketLabel, portfolioAdvice, portfolioLabel, technicalSignal, toneOfScore, type Signal, type Tone } from '../domain/signals';

interface Props {
  market: MarketData | null;
  marketState: 'loading' | 'ready' | 'unavailable';
  rows: Valued[];
  currency: string;
}

const safeLink = (url: string) => (/^https:\/\//.test(url) ? url : undefined);

function News({ items }: { items: NewsItem[] }) {
  return (
    <ul className="news">
      {items.map((n) => (
        <li key={n.link}>
          <a href={safeLink(n.link)} target="_blank" rel="noopener noreferrer">
            {n.title}
          </a>
          <div className="muted small">
            {n.source}
            {n.source && n.publishedAt && ' · '}
            {n.publishedAt && formatDateTime(n.publishedAt)}
          </div>
        </li>
      ))}
    </ul>
  );
}

function SignalCard({ q, s, label, tone }: { q: Quote; s: Signal; label: string; tone?: Tone }) {
  return (
    <li className="signal">
      <div className="signal-head">
        <div>
          <div className="strong">{q.name}</div>
          <div className="muted small">
            {q.symbol} · {q.price !== null && q.currency ? formatMoney(q.price, q.currency) : '—'}{' '}
            {q.changePct !== null && <span className={toneOf(q.changePct)}>{formatPercent(q.changePct)}</span>}
          </div>
        </div>
        <span className={`pill ${tone ?? s.tone}`}>{label}</span>
      </div>
      <ul className="reasons">
        {s.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {q.news && q.news.length > 0 && (
        <details>
          <summary className="small">Actualités ({q.news.length})</summary>
          <News items={q.news} />
        </details>
      )}
    </li>
  );
}

export function RecommendationsView({ market, marketState, rows, currency }: Props) {
  const [tab, setTab] = useState<'market' | 'mine'>('market');

  if (marketState === 'loading') return <p className="muted loading">Chargement des données de marché…</p>;
  if (!market) {
    return (
      <div className="empty">
        <h2>Données de marché indisponibles</h2>
        <p className="muted">Vérifiez votre connexion internet, puis rouvrez l'application.</p>
      </div>
    );
  }

  const scored = Object.values(market.quotes)
    .map((q) => ({ q, s: technicalSignal(q) }))
    .filter((x): x is { q: Quote; s: Signal } => x.s !== null && x.q.kind !== 'Change' && x.q.kind !== 'Indice' && x.q.kind !== 'Devise');
  const buys = scored.filter((x) => x.s.score > 0).sort((a, b) => b.s.score - a.s.score || (b.q.perf1mPct ?? 0) - (a.q.perf1mPct ?? 0));
  const sells = scored.filter((x) => x.s.score < 0).sort((a, b) => a.s.score - b.s.score || (a.q.perf1mPct ?? 0) - (b.q.perf1mPct ?? 0));
  const indices = Object.values(market.quotes).filter((q) => q.kind === 'Indice' || q.kind === 'Change');

  const mine = rows.filter((r) => r.quantity > 0);
  const tracked = mine.filter((r) => r.quote).map((r) => ({ r, s: technicalSignal(r.quote!) }));
  const untracked = mine.filter((r) => !r.quote && r.assetClass !== 'FONDS_EUROS' && r.assetClass !== 'LIQUIDITES');
  const advice = portfolioAdvice(rows, currency);

  return (
    <>
      <div className="segmented" role="radiogroup" aria-label="Recommandations">
        <button type="button" role="radio" aria-checked={tab === 'market'} className={tab === 'market' ? 'on' : ''} onClick={() => setTab('market')}>
          Marché
        </button>
        <button type="button" role="radio" aria-checked={tab === 'mine'} className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>
          Mon portefeuille
        </button>
      </div>

      {tab === 'market' ? (
        <>
          <section className="platform">
            <header className="platform-head">
              <h3>Les marchés</h3>
            </header>
            <ul className="tickers">
              {indices.map((q) => (
                <li key={q.symbol}>
                  <span>{q.name}</span>
                  <span className="num">
                    {q.price !== null ? q.price.toLocaleString('fr-FR', { maximumFractionDigits: q.price < 10 ? 4 : 0 }) : '—'}{' '}
                    {q.changePct !== null && <span className={toneOf(q.changePct)}>{formatPercent(q.changePct)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {market.news.length > 0 && (
            <section className="platform">
              <header className="platform-head">
                <h3>Actualité des marchés</h3>
              </header>
              <News items={market.news.slice(0, 8)} />
            </section>
          )}
          <h2 className="sub">À l'achat</h2>
          {buys.length === 0 ? (
            <p className="muted small">Aucun titre suivi n'est en tendance favorable en ce moment.</p>
          ) : (
            <ul className="signals">{buys.slice(0, 6).map(({ q, s }) => <SignalCard key={q.symbol} q={q} s={s} label={marketLabel(s)} tone={toneOfScore(s.score)} />)}</ul>
          )}
          <h2 className="sub">À éviter ou à alléger</h2>
          {sells.length === 0 ? (
            <p className="muted small">Aucun titre suivi n'est en tendance défavorable en ce moment.</p>
          ) : (
            <ul className="signals">{sells.slice(0, 6).map(({ q, s }) => <SignalCard key={q.symbol} q={q} s={s} label={marketLabel(s)} tone={toneOfScore(s.score)} />)}</ul>
          )}
        </>
      ) : (
        <>
          {mine.length === 0 && <p className="muted">Ajoutez des investissements pour recevoir des recommandations.</p>}
          {advice.length > 0 && (
            <>
              <h2 className="sub">Équilibre du portefeuille</h2>
              <ul className="signals">
                {advice.map((a) => (
                  <li key={a.title} className="signal">
                    <div className="signal-head">
                      <div className="strong">{a.title}</div>
                      <span className={`pill ${a.tone}`}>{a.tone === 'sell' ? 'À surveiller' : 'Conseil'}</span>
                    </div>
                    <p className="small">{a.detail}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          {tracked.length > 0 && (
            <>
              <h2 className="sub">Vos titres</h2>
              <ul className="signals">
                {tracked.map(({ r, s }) =>
                  s ? <SignalCard key={r.id} q={{ ...r.quote!, name: r.name }} s={s} label={portfolioLabel(s.tone)} /> : null,
                )}
              </ul>
            </>
          )}
          {untracked.length > 0 && (
            <p className="hint">
              Sans cours suivi, pas de recommandation pour : {untracked.map((r) => r.name).join(', ')}. Ajoutez leur ticker
              (Modifier) s'il fait partie des titres suivis.
            </p>
          )}
        </>
      )}
      <p className="disclaimer">
        Signaux calculés automatiquement à partir des cours (tendance, moyennes mobiles, RSI) et de règles de
        diversification. Ce ne sont pas des conseils en investissement : vérifiez avant d'agir. Données au{' '}
        {formatDateTime(market.generatedAt)}.
      </p>
    </>
  );
}
