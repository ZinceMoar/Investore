import { useState } from 'react';
import { formatDate, formatDateTime, formatDay, formatMoney, formatNumber, formatPercent, formatSignedMoney, toneOf } from '../domain/format';
import { interestByMonth, isCashRow, type CashRow } from '../domain/cash';
import { priceFreshness, sum, type Valued } from '../domain/market';
import { ACCOUNT_TYPES, ASSET_CLASSES, type Account, type AssetClass, type CashEntry, type Holding } from '../domain/types';
import { Sparkline } from './Sparkline';

type Mode = 'day' | 'total';

interface Props {
  accounts: Account[];
  rows: Valued[];
  currency: string;
  marketTime?: string;
  onAddAccount: () => void;
  onImport: () => void;
  onDeleteAccount: () => void;
  onEditAccount: (a: Account) => void;
  onAddHolding: (accountId?: string) => void;
  onEditHolding: (h: Holding) => void;
  onDeleteHolding: (h: Holding) => void;
  onTrade: (h: Holding, type: 'BUY' | 'SELL') => void;
  onAddCash: (accountId: string) => void;
  onCashEntry: (r: CashRow, kind: 'BALANCE' | 'INTEREST') => void;
  onCashImport: (r: CashRow) => void;
  onEditCash: (r: CashRow) => void;
  onDeleteCash: (r: CashRow) => void;
  onDeleteCashEntry: (e: CashEntry, r: CashRow) => void;
}

const formatMonth = (month: string) =>
  new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date(`${month}-15T12:00:00`));

const formatRate = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;

function Change({ amount, pct, currency }: { amount?: number; pct?: number; currency: string }) {
  if (amount === undefined) return <span className="muted">—</span>;
  return (
    <span className={toneOf(amount)}>
      {formatSignedMoney(amount, currency)}
      {pct !== undefined && Number.isFinite(pct) && <> ({formatPercent(pct)})</>}
    </span>
  );
}

const FOLD_KEY = 'investor.foldedPlatforms';

export function PortfolioView(p: Props) {
  const [mode, setMode] = useState<Mode>('total');
  const [open, setOpen] = useState<string | null>(null);
  const [allMonths, setAllMonths] = useState(false);
  const [showEntries, setShowEntries] = useState(false);
  // Plateformes repliées, mémorisées sur l'appareil.
  const [folded, setFolded] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]') as string[]);
    } catch {
      return new Set();
    }
  });
  const toggleFold = (id: string) =>
    setFolded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify([...next]));
      } catch {
        /* préférence non mémorisée */
      }
      return next;
    });
  const live = p.rows.filter((r) => r.quantity > 0);
  const total = sum(live, p.currency);
  const others = [...new Set(live.map((r) => r.currency))].filter((c) => c !== p.currency);

  const change = (s: { gain: number; cost: number; dayChange: number; dayBase: number; dayKnown: boolean }) =>
    mode === 'total'
      ? { amount: s.cost > 0 || s.gain !== 0 ? s.gain : undefined, pct: s.cost ? (s.gain / s.cost) * 100 : undefined }
      : { amount: s.dayKnown ? s.dayChange : undefined, pct: s.dayBase ? (s.dayChange / s.dayBase) * 100 : undefined };
  const rowChange = (r: Valued) =>
    mode === 'total' ? { amount: r.gain, pct: r.gainPct } : { amount: r.dayChange, pct: r.dayChangePct };

  const renderCash = (r: CashRow) => {
    const isOpen = open === r.id;
    const c = r.cash;
    const cur = c.account.currency;
    const converted = cur !== 'EUR';
    const months = interestByMonth(c.entries);
    const shown = allMonths ? months : months.slice(0, 12);
    return (
      <li key={r.id} className={isOpen ? 'open' : ''}>
        <button className="line" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
          <span className="line-name">
            <span className="strong">{r.name}</span>
            <span className="muted small">
              Compte bancaire{converted ? ` · ${formatMoney(c.balance, cur)}` : ''}
              {c.account.rate !== undefined && ` · ${formatRate(c.account.rate)}`}
            </span>
            {c.rate === undefined && cur !== 'EUR' && <span className="stale none">⚠ Taux de change {cur} indisponible</span>}
          </span>
          <span className="num">
            <span className="strong">{formatMoney(r.value, r.currency)}</span>
            <span className="small">
              {mode === 'total' ? (
                <Change amount={r.gain || undefined} currency={r.currency} />
              ) : (
                <span className="muted">—</span>
              )}
            </span>
          </span>
          <span className={`chev ${isOpen ? 'up' : ''}`} aria-hidden="true" />
        </button>
        {isOpen && (
          <div className="detail">
            <dl>
              <dt>Solde</dt>
              <dd>
                {formatMoney(c.balance, cur)}
                {c.balanceDate && <div className="muted small">au {formatDay(c.balanceDate)}</div>}
              </dd>
              {converted && (
                <>
                  <dt>En euros</dt>
                  <dd>
                    {c.rate !== undefined ? formatMoney(r.value, 'EUR') : '—'}
                    <div className="muted small">
                      {c.rate !== undefined
                        ? `1 € = ${(1 / c.rate).toLocaleString('fr-FR', { maximumFractionDigits: 4 })} ${cur}, cours du jour`
                        : 'taux de change indisponible pour le moment'}
                    </div>
                  </dd>
                </>
              )}
              {c.account.rate !== undefined && (
                <>
                  <dt>Taux annoncé</dt>
                  <dd>{formatRate(c.account.rate)} par an</dd>
                </>
              )}
              {c.stats.observedYield !== undefined && (
                <>
                  <dt>Rendement constaté</dt>
                  <dd>
                    ≈ {formatRate(c.stats.observedYield)} par an
                    <div className="muted small">d'après les intérêts reçus et le solde actuel</div>
                  </dd>
                </>
              )}
              <dt>Intérêts ce mois-ci</dt>
              <dd>
                <Change amount={c.stats.thisMonth || undefined} currency={cur} />
              </dd>
              <dt>Sur 12 mois</dt>
              <dd>
                <Change amount={c.stats.last12 || undefined} currency={cur} />
              </dd>
              <dt>Depuis le début</dt>
              <dd>
                <Change amount={c.stats.total || undefined} currency={cur} />
                {converted && c.rate !== undefined && c.stats.total > 0 && (
                  <div className="muted small">≈ {formatMoney(r.gain ?? 0, 'EUR')}</div>
                )}
              </dd>
            </dl>
            {months.length > 0 && (
              <div>
                <div className="muted small">Intérêts par mois</div>
                <ul className="cash-list">
                  {shown.map((m) => (
                    <li key={m.month}>
                      <span>{formatMonth(m.month)}</span>
                      <span className="pos">{formatSignedMoney(m.amount, cur)}</span>
                    </li>
                  ))}
                </ul>
                {months.length > 12 && (
                  <button type="button" className="link" onClick={() => setAllMonths((v) => !v)}>
                    {allMonths ? 'Afficher les 12 derniers mois' : `Afficher les ${months.length} mois`}
                  </button>
                )}
              </div>
            )}
            {r.notes && <p className="muted small">{r.notes}</p>}
            <div className="actions">
              <button className="primary" onClick={() => p.onCashEntry(r, 'BALANCE')}>
                Mettre à jour le solde
              </button>
              <button className="buy" onClick={() => p.onCashEntry(r, 'INTEREST')}>
                + Intérêts
              </button>
            </div>
            <div className="actions">
              <button onClick={() => p.onCashImport(r)}>Importer un relevé</button>
              <button onClick={() => p.onEditCash(r)}>Modifier</button>
              <button className="danger" onClick={() => p.onDeleteCash(r)}>
                Supprimer
              </button>
            </div>
            <button type="button" className="link" onClick={() => setShowEntries((v) => !v)}>
              {showEntries ? 'Masquer les saisies' : `Voir les saisies (${c.entries.length})`}
            </button>
            {showEntries && (
              <ul className="cash-list">
                {[...c.entries]
                  .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
                  .map((e) => (
                    <li key={e.id}>
                      <span>
                        {formatDay(e.date)} <span className="muted">· {e.kind === 'BALANCE' ? 'solde' : 'intérêts'}</span>
                      </span>
                      <span>
                        {e.kind === 'BALANCE' ? formatMoney(e.amount, cur) : <span className="pos">{formatSignedMoney(e.amount, cur)}</span>}
                        <button type="button" className="icon-btn" aria-label="Supprimer cette saisie" onClick={() => p.onDeleteCashEntry(e, r)}>
                          ×
                        </button>
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}
      </li>
    );
  };

  const renderRow = (r: Valued) => {
    if (isCashRow(r)) return renderCash(r);
    const isOpen = open === r.id;
    const c = rowChange(r);
    const fresh = priceFreshness(r);
    return (
      <li key={r.id} className={isOpen ? 'open' : ''}>
        <button className="line" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
          <span className="line-name">
            <span className="strong">{r.name}</span>
            <span className="muted small">
              {formatNumber(r.quantity)} × {formatMoney(r.currentPrice, r.currency)}
            </span>
            {fresh === 'none' && <span className="stale none">⚠ Sans cours du marché : prix d'achat</span>}
            {fresh === 'old' && (
              <span className="stale">{r.quote?.closeOnly ? 'Cours de clôture de la veille' : `Cours du ${formatDate(r.priceUpdatedAt)}`}</span>
            )}
          </span>
          <span className="num">
            <span className="strong">{formatMoney(r.value, r.currency)}</span>
            <span className="small">
              <Change amount={c.amount} pct={c.pct} currency={r.currency} />
            </span>
          </span>
          <span className={`chev ${isOpen ? 'up' : ''}`} aria-hidden="true" />
        </button>
        {isOpen && (
          <div className="detail">
            {r.quote?.spark && <Sparkline values={r.quote.spark} up={(r.quote.perf1yPct ?? 0) >= 0} />}
            <dl>
              <dt>Quantité</dt>
              <dd>{formatNumber(r.quantity)}</dd>
              <dt>Prix de revient moyen</dt>
              <dd>{r.unitCost === undefined ? '—' : formatMoney(r.unitCost, r.currency)}</dd>
              <dt>Cours</dt>
              <dd>
                {formatMoney(r.currentPrice, r.currency)}
                <div className="muted small">
                  {fresh === 'none'
                    ? `aucun cours du marché trouvé : dernier prix connu (${formatDate(r.priceUpdatedAt)})`
                    : r.quote?.closeOnly
                      ? 'cours de clôture de la dernière séance (Euronext)'
                      : `cours du marché au ${formatDateTime(r.priceUpdatedAt)}${r.quote?.currency && r.quote.currency !== r.currency ? ` (converti depuis ${r.quote.currency})` : ''}`}
                </div>
              </dd>
              <dt>Montant investi</dt>
              <dd>{r.cost === undefined ? '—' : formatMoney(r.cost, r.currency)}</dd>
              <dt>Depuis l'achat</dt>
              <dd>
                <Change amount={r.gain} pct={r.gainPct} currency={r.currency} />
              </dd>
              <dt>Aujourd'hui</dt>
              <dd>
                <Change amount={r.dayChange} pct={r.dayChangePct} currency={r.currency} />
              </dd>
              {r.realizedGain !== undefined && (
                <>
                  <dt>Plus-value encaissée</dt>
                  <dd>
                    <Change amount={r.realizedGain} currency={r.currency} />
                  </dd>
                </>
              )}
              <dt>Classe</dt>
              <dd>
                {ASSET_CLASSES[r.assetClass]}
                {r.symbol && <span className="muted"> · {r.symbol}</span>}
              </dd>
            </dl>
            {r.notes && <p className="muted small">{r.notes}</p>}
            <div className="actions">
              <button className="buy" onClick={() => p.onTrade(r, 'BUY')}>
                Acheter
              </button>
              <button className="sell" onClick={() => p.onTrade(r, 'SELL')}>
                Vendre
              </button>
              <button onClick={() => p.onEditHolding(r)}>Modifier</button>
              <button className="danger" onClick={() => p.onDeleteHolding(r)}>
                Supprimer
              </button>
            </div>
          </div>
        )}
      </li>
    );
  };

  if (p.accounts.length === 0) {
    return (
      <div className="empty">
        <h2>Commencez par ajouter une plateforme</h2>
        <p className="muted">
          Une plateforme, c'est là où se trouvent vos investissements : un courtier pour votre PEA, une assurance-vie, un
          compte sur une plateforme crypto, un livret…
        </p>
        <div className="actions center">
          <button className="primary" onClick={p.onImport}>
            Importer depuis mes applis
          </button>
          <button onClick={p.onAddAccount}>+ Ajouter une plateforme</button>
        </div>
        <p className="muted small">
          Trade Republic, Boursorama… : reprenez vos investissements à partir d'un fichier exporté ou d'un tableau copié, sans tout
          ressaisir.
        </p>
      </div>
    );
  }

  const byClass = new Map<string, number>();
  for (const r of live) if (r.currency === p.currency) byClass.set(r.assetClass, (byClass.get(r.assetClass) ?? 0) + r.value);

  return (
    <>
      <section className="hero">
        <div className="hero-label">Valeur du portefeuille</div>
        <div className="hero-value">{formatMoney(total.value, p.currency)}</div>
        <div className="hero-change">
          <Change {...change(total)} currency={p.currency} />{' '}
          <span className="muted">{mode === 'total' ? "depuis l'achat" : "aujourd'hui"}</span>
        </div>
        <div className="segmented small" role="radiogroup" aria-label="Variation affichée">
          <button type="button" role="radio" aria-checked={mode === 'day'} className={mode === 'day' ? 'on' : ''} onClick={() => setMode('day')}>
            Aujourd'hui
          </button>
          <button type="button" role="radio" aria-checked={mode === 'total'} className={mode === 'total' ? 'on' : ''} onClick={() => setMode('total')}>
            Depuis l'achat
          </button>
        </div>
        {others.length > 0 && (
          <p className="hint">Lignes dans d'autres devises ({others.join(', ')}) : non incluses dans ce total.</p>
        )}
        {mode === 'day' && !total.dayKnown && (
          <p className="hint">
            La variation du jour s'affiche pour les titres dont le cours est suivi : ajoutez leur ticker (ex. CW8.PA).
          </p>
        )}
      </section>

      <div className="section-head">
        <h2>Plateformes</h2>
        <div className="actions">
          <button onClick={p.onImport}>Importer transactions</button>
          <button onClick={p.onAddAccount}>+ Plateforme</button>
          <button className="icon-btn trash-btn" onClick={p.onDeleteAccount} aria-label="Supprimer une plateforme" title="Supprimer une plateforme">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      {p.accounts.map((a) => {
        const rows = live.filter((r) => r.accountId === a.id).sort((x, y) => y.value - x.value);
        const cur = rows[0]?.currency ?? p.currency;
        const s = sum(rows, cur);
        const isFolded = folded.has(a.id);
        // Second niveau : regroupement par classe d'actif quand la plateforme en contient plusieurs.
        const byCls = new Map<string, Valued[]>();
        for (const r of rows) byCls.set(r.assetClass, [...(byCls.get(r.assetClass) ?? []), r]);
        const groups = [...byCls.entries()]
          .map(([cls, list]) => ({ cls, rows: list, value: list.reduce((t, r) => t + r.value, 0) }))
          .sort((x, y) => y.value - x.value);
        return (
          <section key={a.id} className={`platform ${isFolded ? 'folded' : ''}`}>
            <div className="platform-bar">
            <button
              type="button"
              className="platform-head platform-toggle"
              aria-expanded={!isFolded}
              onClick={() => toggleFold(a.id)}
            >
              <svg className={`fold-icon ${isFolded ? '' : 'open'}`} viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div className="grow">
                <h3>{a.name}</h3>
                <div className="muted small">
                  {ACCOUNT_TYPES[a.type]}
                  {a.institution && ` · ${a.institution}`}
                  {isFolded && ` · ${rows.length} titre${rows.length > 1 ? 's' : ''}`}
                </div>
              </div>
              <div className="num">
                <div className="strong">{formatMoney(s.value, cur)}</div>
                <div className="small">
                  <Change {...change(s)} currency={cur} />
                </div>
              </div>
            </button>
            <button type="button" className="icon-btn platform-edit" onClick={() => p.onEditAccount(a)} aria-label={`Modifier ${a.name}`}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            </div>
            {!isFolded && (
            <>
            {rows.length === 0 && <p className="muted small pad">Aucun investissement sur cette plateforme.</p>}
            <ul className="lines">
              {groups.length > 1
                ? groups.map((g) => {
                    const gKey = `${a.id}:${g.cls}`;
                    const gFolded = folded.has(gKey);
                    const gs = sum(g.rows, cur);
                    return (
                      <li key={g.cls} className="group">
                        <button type="button" className="group-toggle" aria-expanded={!gFolded} onClick={() => toggleFold(gKey)}>
                          <svg className={`fold-icon small ${gFolded ? '' : 'open'}`} viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                          <span className="line-name">
                            <span className="strong">{ASSET_CLASSES[g.cls as AssetClass] ?? g.cls}</span>
                            <span className="muted small">
                              {g.rows.length} titre{g.rows.length > 1 ? 's' : ''}
                            </span>
                          </span>
                          <span className="num">
                            <span className="strong">{formatMoney(gs.value, cur)}</span>
                            <span className="small">
                              <Change {...change(gs)} currency={cur} />
                            </span>
                          </span>
                        </button>
                        {!gFolded && <ul className="lines sub-lines">{g.rows.map(renderRow)}</ul>}
                      </li>
                    );
                  })
                : rows.map(renderRow)}
            </ul>
            <footer className="platform-foot">
              <button className="link" onClick={() => p.onAddHolding(a.id)}>
                + Investissement
              </button>
              <button className="link" onClick={() => p.onAddCash(a.id)}>
                + Compte bancaire
              </button>
            </footer>
            </>
            )}
          </section>
        );
      })}

      {byClass.size > 0 && total.value > 0 && (
        <section className="platform">
          <header className="platform-head">
            <h3>Répartition par classe d'actif</h3>
          </header>
          <ul className="bars">
            {[...byClass.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => {
                const pct = (v / total.value) * 100;
                return (
                  <li key={k}>
                    <div className="bar-label">
                      <span>{ASSET_CLASSES[k as AssetClass] ?? k}</span>
                      <span className="muted">
                        {formatMoney(v, p.currency)} · {pct.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %
                      </span>
                    </div>
                    <div className="bar">
                      <div className="bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
          </ul>
        </section>
      )}
      {p.marketTime && <p className="muted small center">Cours du marché au {formatDate(p.marketTime)}, avec un décalage possible.</p>}
    </>
  );
}
