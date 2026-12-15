import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { AccountForm } from './components/AccountForm';
import { BottomNav, type Tab } from './components/BottomNav';
import { CashEntryForm } from './components/CashEntryForm';
import { CashForm } from './components/CashForm';
import { CashImport } from './components/CashImport';
import { Modal } from './components/Modal';
import { ConfirmDialog, type ConfirmRequest } from './components/ConfirmDialog';
import { HistoryView } from './components/HistoryView';
import { HoldingForm } from './components/HoldingForm';
import { ImportDialog } from './components/ImportDialog';
import { PortfolioView } from './components/PortfolioView';
import { RecommendationsView } from './components/RecommendationsView';
import { TransactionForm } from './components/TransactionForm';
import { backupDue, lastBackupAt, markBackupDone } from './backupReminder';
import { areAmountsHidden, formatDate, setAmountsHidden } from './domain/format';
import { applyImport, type ImportTarget, type ParsedImport } from './domain/importer';
import { valueCash, type CashRow } from './domain/cash';
import { valueHolding } from './domain/market';
import type { Account, Holding, Transaction, TransactionType } from './domain/types';
import { parsePortfolio } from './storage/repository';
import { useMarket } from './useMarket';
import { usePortfolio } from './usePortfolio';

type Dialog =
  | { kind: 'account'; account?: Account }
  | { kind: 'holding'; holding?: Holding; accountId?: string }
  | { kind: 'tx'; transaction?: Transaction; holdingId?: string; type?: TransactionType }
  | { kind: 'import' }
  | { kind: 'cash'; cash?: CashRow; accountId?: string }
  | { kind: 'cashEntry'; cash: CashRow; entry: 'BALANCE' | 'INTEREST' }
  | { kind: 'cashImport'; cash: CashRow }
  | { kind: 'deleteAccount' }
  | null;

const TABS: Tab[] = ['portefeuille', 'recommandations', 'historique'];
const tabFromHash = (): Tab => (TABS.find((t) => `#${t}` === location.hash) ?? 'portefeuille');

export default function App() {
  const p = usePortfolio();
  const { data, holdings, status } = p;
  const { market, marketState } = useMarket();
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [ask, setAsk] = useState<ConfirmRequest | null>(null);
  const [reminderHidden, setReminderHidden] = useState(false);
  const [amountsHidden, setHidden] = useState(areAmountsHidden);
  const toggleAmounts = () => {
    setAmountsHidden(!amountsHidden);
    setHidden(!amountsHidden);
  };
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    const onPop = () => setTab(tabFromHash());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  // Retour depuis Recommandations ou Historique : revient au Portefeuille avant de quitter l'appli.
  const go = (t: Tab) => {
    if (t === tab) return window.scrollTo(0, 0);
    if (tab === 'portefeuille') history.pushState({ fromHome: true }, '', `#${t}`);
    else if (t === 'portefeuille' && history.state?.fromHome) history.back();
    else history.replaceState(history.state, '', `#${t}`);
    setTab(t);
    window.scrollTo(0, 0);
  };

  const rows = useMemo(
    () => [
      ...holdings.map((h) => valueHolding(h, market)),
      // Comptes bancaires : solde converti en euros (l'utilisateur suit tout en euros).
      ...(data.cashAccounts ?? []).map((c) => valueCash(c, data.cashEntries ?? [], market)),
    ],
    [holdings, market, data.cashAccounts, data.cashEntries],
  );
  const currency = useMemo(() => {
    const totals = new Map<string, number>();
    for (const r of rows) totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.value);
    return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'EUR';
  }, [rows]);
  const showReminder = status !== 'loading' && !reminderHidden && data.accounts.length > 0 && backupDue();

  const exportJson = async () => {
    const json = JSON.stringify(data, null, 2);
    const filename = `investissements-${new Date().toLocaleDateString('sv-SE')}.json`;
    try {
      // Dans un artefact Claude, les téléchargements passent par la capacité « downloads ».
      const downloads = (await window.claude?.use('downloads')) as
        | { save(f: { filename: string; data: string }): Promise<unknown> }
        | null
        | undefined;
      if (downloads) {
        await downloads.save({ filename, data: json });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        a.download = filename;
        a.click();
        URL.revokeObjectURL(a.href);
      }
      markBackupDone();
      setReminderHidden(true);
    } catch (err) {
      setAsk({ title: 'Export impossible', message: err instanceof Error ? err.message : String(err) });
    }
  };

  const importJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imported = parsePortfolio(JSON.parse(await file.text()));
      setAsk({
        title: 'Importer une sauvegarde',
        message: `Remplacer vos données actuelles par ${imported.accounts.length} plateforme(s), ${imported.holdings.length} titre(s), ${imported.cashAccounts?.length ?? 0} compte(s) bancaire(s) et ${imported.transactions.length} opération(s) ?`,
        confirmLabel: 'Remplacer',
        danger: true,
        onConfirm: () => p.replaceAll(imported),
      });
    } catch (err) {
      setAsk({ title: 'Import impossible', message: err instanceof Error ? err.message : String(err) });
    }
  };

  const importFrom = (groups: { target: ImportTarget; rows: ParsedImport['rows'] }[]) => {
    let next = data;
    const summary = { newHoldings: 0, newTransactions: 0, duplicates: 0 };
    for (const { target, rows } of groups) {
      let accountId: string;
      if ('create' in target) {
        accountId = crypto.randomUUID();
        next = { ...next, accounts: [...next.accounts, { ...target.create, id: accountId, createdAt: new Date().toISOString() }] };
      } else accountId = target.accountId;
      const r = applyImport(next, accountId, rows);
      next = r.data;
      summary.newHoldings += r.summary.newHoldings;
      summary.newTransactions += r.summary.newTransactions;
      summary.duplicates += r.summary.duplicates;
    }
    p.replaceAll(next);
    setDialog(null);
    go('portefeuille');
    const parts = [
      `${summary.newTransactions} opération(s) ajoutée(s)`,
      summary.newHoldings ? `${summary.newHoldings} nouveau(x) titre(s)` : '',
      summary.duplicates ? `${summary.duplicates} déjà présente(s), ignorée(s)` : '',
    ].filter(Boolean);
    setAsk({
      title: 'Import terminé',
      message: `${parts.join(', ')}. Les titres reconnus suivent le cours du marché ; pour les autres, ajoutez le ticker en modifiant la ligne.`,
    });
  };

  const confirmDelete = (title: string, message: string, onConfirm: () => void) =>
    setAsk({ title, message, confirmLabel: 'Supprimer', danger: true, onConfirm });

  return (
    <div className="app">
      <header className="topbar">
        <h1>Investore</h1>
        <div className="actions" hidden={status === 'loading'}>
          <button
            className={`eye-btn${amountsHidden ? ' on' : ''}`}
            onClick={toggleAmounts}
            aria-pressed={amountsHidden}
            aria-label={amountsHidden ? 'Afficher les montants' : 'Masquer les montants'}
            title={amountsHidden ? 'Afficher les montants' : 'Masquer les montants'}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
              <circle cx="12" cy="12" r="3" />
              {amountsHidden && <line x1="3" y1="3" x2="21" y2="21" />}
            </svg>
          </button>
          <button onClick={exportJson}>Exporter</button>
          <button onClick={() => fileInput.current?.click()} title="Recharger une sauvegarde de l'application">
            Restaurer
          </button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={importJson} />
        </div>
      </header>

      {showReminder && (
        <div className="reminder" role="status">
          <div>
            <strong>Sauvegarde du jour</strong>
            <p className="muted small">
              {lastBackupAt() ? `Dernière sauvegarde le ${formatDate(lastBackupAt()!.toISOString())}.` : "Vous n'avez encore jamais sauvegardé."}{' '}
              Enregistrez une copie sur votre appareil : vous pourrez la recharger avec « Restaurer ».
            </p>
          </div>
          <div className="actions">
            <button onClick={() => setReminderHidden(true)}>Plus tard</button>
            <button className="primary" onClick={exportJson}>
              Sauvegarder maintenant
            </button>
          </div>
        </div>
      )}

      <main>
        {status === 'loading' ? (
          <p className="muted loading">Chargement de vos investissements…</p>
        ) : tab === 'portefeuille' ? (
          <PortfolioView
            accounts={data.accounts}
            rows={rows}
            currency={currency}
            marketTime={market?.generatedAt}
            onAddAccount={() => setDialog({ kind: 'account' })}
            onImport={() => setDialog({ kind: 'import' })}
            onDeleteAccount={() => setDialog({ kind: 'deleteAccount' })}
            onEditAccount={(account) => setDialog({ kind: 'account', account })}
            onAddHolding={(accountId) => setDialog({ kind: 'holding', accountId })}
            onEditHolding={(holding) => setDialog({ kind: 'holding', holding })}
            onDeleteHolding={(h) =>
              confirmDelete("Supprimer l'investissement", `Supprimer « ${h.name} » et tout son historique ?`, () => p.deleteHolding(h.id))
            }
            onTrade={(h, type) => setDialog({ kind: 'tx', holdingId: h.id, type })}
            onAddCash={(accountId) => setDialog({ kind: 'cash', accountId })}
            onCashEntry={(cash, entry) => setDialog({ kind: 'cashEntry', cash, entry })}
            onCashImport={(cash) => setDialog({ kind: 'cashImport', cash })}
            onEditCash={(cash) => setDialog({ kind: 'cash', cash })}
            onDeleteCash={(r) =>
              confirmDelete('Supprimer le compte bancaire', `Supprimer « ${r.name} », son solde et l'historique de ses intérêts ?`, () =>
                p.deleteCash(r.id),
              )
            }
            onDeleteCashEntry={(e) =>
              confirmDelete('Supprimer la saisie', e.kind === 'BALANCE' ? 'Supprimer ce relevé de solde ?' : 'Supprimer ces intérêts ?', () =>
                p.deleteCashEntry(e.id),
              )
            }
          />
        ) : tab === 'recommandations' ? (
          <RecommendationsView market={market} marketState={marketState} rows={rows} currency={currency} />
        ) : (
          <HistoryView
            transactions={data.transactions}
            holdingsById={p.holdingsById}
            accountsById={p.accountsById}
            onAdd={() => setDialog({ kind: 'tx' })}
            onEdit={(transaction) => setDialog({ kind: 'tx', transaction })}
          />
        )}
      </main>

      <footer className="footer muted small">
        {p.storageInfo}
        {status === 'saving' && ' Enregistrement…'}
        {status === 'error' && <span className="error"> L'enregistrement a échoué : exportez une sauvegarde.</span>}
      </footer>

      <BottomNav tab={tab} onChange={go} />

      {dialog?.kind === 'account' && (
        <AccountForm
          account={dialog.account}
          onSubmit={(input) => p.upsertAccount(input, dialog.account?.id)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'holding' && (
        <HoldingForm
          accounts={data.accounts}
          market={market}
          holding={dialog.holding ? data.holdings.find((h) => h.id === dialog.holding!.id) : undefined}
          defaultAccountId={dialog.accountId}
          onCreate={p.addHolding}
          onUpdate={(input) => p.updateHolding(dialog.holding!.id, input)}
          onCash={(accountId) => setDialog({ kind: 'cash', accountId })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'cash' && (
        <CashForm
          accounts={data.accounts}
          cash={dialog.cash?.cash.account}
          defaultAccountId={dialog.accountId}
          onSubmit={(input, entries) => p.upsertCash(input, dialog.cash?.id, entries)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'cashEntry' && (
        <CashEntryForm
          kind={dialog.entry}
          name={dialog.cash.name}
          currency={dialog.cash.cash.account.currency}
          current={dialog.cash.cash.balance}
          onSubmit={(entry) => p.addCashEntries(dialog.cash.id, [entry])}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'cashImport' && (
        <CashImport
          name={dialog.cash.name}
          currency={dialog.cash.cash.account.currency}
          entries={dialog.cash.cash.entries}
          onImport={(entries) => p.addCashEntries(dialog.cash.id, entries)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'tx' && (
        <TransactionForm
          holdings={holdings}
          accountsById={p.accountsById}
          transactions={data.transactions}
          transaction={dialog.transaction}
          defaults={{ holdingId: dialog.holdingId, type: dialog.type }}
          onSubmit={(input) => p.upsertTransaction(input, dialog.transaction?.id)}
          onDelete={
            dialog.transaction
              ? () => {
                  const t = dialog.transaction!;
                  setDialog(null);
                  confirmDelete("Supprimer l'opération", 'Supprimer cette opération de l’historique ? Les quantités seront recalculées.', () =>
                    p.deleteTransaction(t.id),
                  );
                }
              : undefined
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'deleteAccount' && (
        <Modal title="Supprimer une plateforme" onClose={() => setDialog(null)}>
          <p className="muted small">Choisissez la plateforme à supprimer.</p>
          <ul className="pick-list">
            {data.accounts.map((a) => {
              const n = holdings.filter((h) => h.accountId === a.id).length + (data.cashAccounts ?? []).filter((c) => c.accountId === a.id).length;
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setDialog(null);
                      confirmDelete('Supprimer la plateforme', `Supprimer « ${a.name} »${n ? `, ses ${n} ligne(s) et leur historique` : ''} ?`, () =>
                        p.deleteAccount(a.id),
                      );
                    }}
                  >
                    <span className="strong">{a.name}</span>
                    <span className="muted small">
                      {n} titre{n > 1 ? 's' : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Modal>
      )}
      {dialog?.kind === 'import' && (
        <ImportDialog data={data} onImport={importFrom} onClose={() => setDialog(null)} />
      )}
      {ask && <ConfirmDialog request={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}
