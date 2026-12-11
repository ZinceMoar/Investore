import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { AccountCard } from './components/AccountCard';
import { AccountForm } from './components/AccountForm';
import { HoldingForm } from './components/HoldingForm';
import { ConfirmDialog, type ConfirmRequest } from './components/ConfirmDialog';
import { Summary } from './components/Summary';
import { matchesSearch } from './domain/portfolio';
import { ACCOUNT_TYPES, ASSET_CLASSES, type Account, type Holding } from './domain/types';
import { parsePortfolio } from './storage/repository';
import { usePortfolio } from './usePortfolio';
import { backupDue, lastBackupAt, markBackupDone } from './backupReminder';
import { formatDate } from './domain/format';

type Dialog =
  | { kind: 'account'; account?: Account }
  | { kind: 'holding'; holding?: Holding; accountId?: string }
  | null;

export default function App() {
  const { data, status, storageInfo, accountsById, upsertAccount, deleteAccount, upsertHolding, deleteHolding, replaceAll } =
    usePortfolio();
  const [ask, setAsk] = useState<ConfirmRequest | null>(null);
  const [reminderHidden, setReminderHidden] = useState(false);
  const showReminder = status !== 'loading' && !reminderHidden && data.accounts.length > 0 && backupDue();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const visibleHoldings = useMemo(
    () =>
      data.holdings.filter((h) => {
        const account = accountsById.get(h.accountId);
        return (
          (!classFilter || h.assetClass === classFilter) &&
          (!typeFilter || account?.type === typeFilter) &&
          matchesSearch(h, account, search)
        );
      }),
    [data.holdings, accountsById, classFilter, typeFilter, search],
  );
  const filtering = Boolean(search || typeFilter || classFilter);
  const visibleAccounts = data.accounts.filter(
    (a) =>
      (!typeFilter || a.type === typeFilter) &&
      (!filtering || visibleHoldings.some((h) => h.accountId === a.id) || (!search && !classFilter)),
  );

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
        markBackupDone();
        setReminderHidden(true);
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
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
        message: `Remplacer vos données actuelles par ${imported.accounts.length} plateforme(s) et ${imported.holdings.length} investissement(s) ?`,
        confirmLabel: 'Remplacer',
        danger: true,
        onConfirm: () => replaceAll(imported),
      });
    } catch (err) {
      setAsk({ title: 'Import impossible', message: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>Investor</h1>
          <p className="muted">Tous vos investissements, et où ils se trouvent.</p>
        </div>
        <div className="actions" hidden={status === 'loading'}>
          <button onClick={exportJson}>Exporter</button>
          <button onClick={() => fileInput.current?.click()}>Importer</button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={importJson} />
          <button onClick={() => setDialog({ kind: 'account' })}>+ Plateforme</button>
          <button
            className="primary"
            disabled={data.accounts.length === 0}
            title={data.accounts.length === 0 ? "Ajoutez d'abord une plateforme" : undefined}
            onClick={() => setDialog({ kind: 'holding' })}
          >
            + Investissement
          </button>
        </div>
      </header>

      {showReminder && (
        <div className="reminder" role="status">
          <div>
            <strong>Sauvegarde du jour</strong>
            <p className="muted small">
              {lastBackupAt()
                ? `Dernière sauvegarde le ${formatDate(lastBackupAt()!.toISOString())}.`
                : "Vous n'avez encore jamais sauvegardé."}{' '}
              Enregistrez une copie sur votre appareil : vous pourrez la réimporter avec « Importer ».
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

      <Summary accounts={data.accounts} holdings={visibleHoldings} />

      {status === 'loading' ? (
        <p className="muted loading">Chargement de vos investissements…</p>
      ) : data.accounts.length === 0 ? (
        <div className="empty">
          <h2>Commencez par ajouter une plateforme</h2>
          <p className="muted">
            Une plateforme, c'est là où se trouvent vos investissements : un courtier pour votre PEA, une assurance-vie,
            un compte sur une plateforme crypto, un livret…
          </p>
          <button className="primary" onClick={() => setDialog({ kind: 'account' })}>
            + Ajouter une plateforme
          </button>
        </div>
      ) : (
        <>
          <div className="filters">
            <input
              type="search"
              placeholder="Rechercher (nom, ticker, établissement…)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Type de compte">
              <option value="">Tous les types de compte</option>
              {Object.entries(ACCOUNT_TYPES).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} aria-label="Classe d'actif">
              <option value="">Toutes les classes d'actif</option>
              {Object.entries(ASSET_CLASSES).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {visibleAccounts.length === 0 && <p className="muted">Aucun résultat.</p>}
          {visibleAccounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              holdings={visibleHoldings.filter((h) => h.accountId === account.id)}
              onEditAccount={() => setDialog({ kind: 'account', account })}
              onDeleteAccount={() => {
                const n = data.holdings.filter((h) => h.accountId === account.id).length;
                setAsk({
                  title: 'Supprimer la plateforme',
                  message: `Supprimer « ${account.name} »${n ? ` et ses ${n} investissement(s)` : ''} ?`,
                  confirmLabel: 'Supprimer',
                  danger: true,
                  onConfirm: () => deleteAccount(account.id),
                });
              }}
              onAddHolding={() => setDialog({ kind: 'holding', accountId: account.id })}
              onEditHolding={(holding) => setDialog({ kind: 'holding', holding })}
              onDeleteHolding={(h) =>
                setAsk({
                  title: "Supprimer l'investissement",
                  message: `Supprimer « ${h.name} » ?`,
                  confirmLabel: 'Supprimer',
                  danger: true,
                  onConfirm: () => deleteHolding(h.id),
                })
              }
            />
          ))}
        </>
      )}

      <footer className="footer muted small">
        {storageInfo}
        {status === 'saving' && ' Enregistrement…'}
        {status === 'error' && <span className="error"> L'enregistrement a échoué : exportez une sauvegarde.</span>}
      </footer>

      {ask && <ConfirmDialog request={ask} onClose={() => setAsk(null)} />}

      {dialog?.kind === 'account' && (
        <AccountForm
          account={dialog.account}
          onSubmit={(input) => upsertAccount(input, dialog.account?.id)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'holding' && (
        <HoldingForm
          accounts={data.accounts}
          holding={dialog.holding}
          defaultAccountId={dialog.accountId}
          onSubmit={(input) => upsertHolding(input, dialog.holding?.id)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
