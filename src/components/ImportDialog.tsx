import { useMemo, useState, type ChangeEvent } from 'react';
import { formatMoney, formatNumber } from '../domain/format';
import { FIELDS, parseImport, sanitize, previewPositions, type ColumnMap, type Field, type ParsedImport } from '../domain/importer';
import { ACCOUNT_TYPES, type Account, type AccountType } from '../domain/types';
import type { AccountInput } from '../usePortfolio';
import { Modal } from './Modal';

export type ImportTarget = { accountId: string } | { create: AccountInput };

interface Preset {
  key: string;
  institution: string;
  type: AccountType;
  label: string;
}

const PRESETS: Preset[] = [
  { key: 'tr-cto', institution: 'Trade Republic', type: 'CTO', label: 'Trade Republic · Compte-titres' },
  { key: 'tr-pea', institution: 'Trade Republic', type: 'PEA', label: 'Trade Republic · PEA' },
  { key: 'bourso-pea', institution: 'Boursorama', type: 'PEA', label: 'Boursorama · PEA' },
  { key: 'bourso-cto', institution: 'Boursorama', type: 'CTO', label: 'Boursorama · Compte-titres' },
];

function Help({ institution }: { institution: string }) {
  const i = institution.toLowerCase();
  if (i.includes('trade republic')) {
    return (
      <div className="hint">
        <strong>Depuis l'appli Trade Republic :</strong> touchez votre profil (en haut à droite) › <em>Relevés</em> ›{' '}
        <em>Export des transactions</em>, choisissez « depuis le début », touchez <em>Créer</em> puis enregistrez le fichier.
        Choisissez-le ensuite ci-dessous. Si l'option n'apparaît pas, mettez l'appli à jour.
      </div>
    );
  }
  if (i.includes('bourso')) {
    return (
      <div className="hint">
        <strong>Depuis le site Boursorama</strong> (plus simple que l'appli) : ouvrez votre PEA ou compte-titres, onglet{' '}
        <em>Positions</em>. Sélectionnez le tableau avec la souris (du titre « Libellé » jusqu'à la dernière ligne), copiez-le, puis
        collez-le dans la case ci-dessous. Vous pouvez faire de même avec l'onglet <em>Mouvements</em> pour reprendre l'historique.
        Si un bouton « Exporter » ou « Télécharger » est proposé, vous pouvez aussi choisir ce fichier.
      </div>
    );
  }
  return (
    <div className="hint">
      Exportez l'historique ou la liste des positions depuis votre application (fichier CSV), ou copiez-collez le tableau depuis son
      site.
    </div>
  );
}

interface Props {
  accounts: Account[];
  onImport: (target: ImportTarget, parsed: ParsedImport) => void;
  onClose: () => void;
}

export function ImportDialog({ accounts, onImport, onClose }: Props) {
  const [target, setTarget] = useState(accounts[0]?.id ?? PRESETS[0].key);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [cols, setCols] = useState<ColumnMap | null>(null);
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);

  const preset = PRESETS.find((p) => p.key === target);
  const account = accounts.find((a) => a.id === target);
  const institution = preset?.institution ?? account?.institution ?? account?.name ?? '';

  const analyse = (input: string) => {
    setError('');
    // Les colonnes bancaires (IBAN, contreparties, références…) sont retirées avant tout : seul ce texte nettoyé est gardé.
    const clean = sanitize(input);
    const raw = clean.text;
    setText(raw);
    setRemoved(clean.removed);
    try {
      const p = parseImport(raw);
      setParsed(p);
      setCols(p.columns);
      if (p.rows.length === 0 && p.format === 'traderepublic') setError("Aucun achat ni vente trouvé dans ce fichier.");
    } catch (e) {
      setParsed(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (/\.(xlsx?|pdf)$/i.test(f.name)) {
      setError(
        'Ce type de fichier ne peut pas encore être lu. Ouvrez-le et copiez-collez le tableau ci-dessous, ou exportez-le en CSV.',
      );
      return;
    }
    let raw = await f.text();
    // Fichiers Windows (Excel, banques françaises) : réessayer en Latin-1 si les accents sont illisibles.
    if (raw.includes('�')) raw = new TextDecoder('windows-1252').decode(await f.arrayBuffer());
    setFileName(f.name);
    analyse(raw);
  };

  // Correspondance des colonnes modifiée à la main : on recalcule les lignes.
  const result = useMemo(() => {
    if (!parsed || !cols) return null;
    if (parsed.format === 'traderepublic' || cols === parsed.columns) return parsed;
    return parseImport(text, cols);
  }, [parsed, cols, text]);

  const preview = useMemo(() => (result ? previewPositions(result.rows) : []), [result]);
  const held = preview.filter((p) => p.quantity > 0);

  const setCol = (f: Field, v: number) => setCols((c) => (c ? { ...c, [f]: v } : c));

  const submit = () => {
    if (!result || result.rows.length === 0) return;
    const t: ImportTarget = preset
      ? { create: { name: preset.label, institution: preset.institution, type: preset.type } }
      : { accountId: target };
    onImport(t, result);
  };

  const skipped = result ? Object.entries(result.skipped) : [];

  return (
    <Modal title="Importer depuis mes applis" onClose={onClose}>
      <div className="form">
        <p className="muted small">
          Le fichier est lu uniquement sur cet appareil : rien n'est envoyé sur Internet.
        </p>
        <label>
          Vers quelle plateforme ?
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {accounts.length > 0 && (
              <optgroup label="Mes plateformes">
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({ACCOUNT_TYPES[a.type]})
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Créer une nouvelle plateforme">
              {PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        <Help institution={institution} />

        <label>
          Fichier exporté (CSV)
          <input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" onChange={onFile} />
          {fileName && <span className="small">Fichier choisi : {fileName}</span>}
        </label>
        <label>
          … ou tableau copié-collé
          <textarea
            rows={4}
            value={fileName ? '' : text}
            placeholder="Collez ici le tableau copié depuis le site de votre banque ou courtier"
            onChange={(e) => {
              setText(e.target.value);
              setFileName('');
              setParsed(null);
            }}
          />
        </label>
        {!parsed && (
          <button type="button" className="primary" disabled={!text.trim()} onClick={() => analyse(text)}>
            Analyser
          </button>
        )}

        {error && <p className="error small">{error}</p>}

        {result && (
          <>
            <p className="small">
              {result.format === 'traderepublic' ? (
                <strong>Export Trade Republic reconnu. </strong>
              ) : (
                <strong>Colonnes devinées : vérifiez l'aperçu. </strong>
              )}
              {result.kind === 'operations'
                ? `${result.rows.length} achat(s) ou vente(s) trouvé(s).`
                : `${result.rows.length} position(s) trouvée(s) (sans historique : elles seront enregistrées comme positions de départ).`}
              {skipped.length > 0 && (
                <span className="muted">
                  {' '}
                  Lignes ignorées : {skipped.map(([k, n]) => `${k} (${n})`).join(', ')}.
                </span>
              )}
            </p>

            {removed.length > 0 && (
              <p className="muted small">
                Informations bancaires écartées sans être enregistrées : {removed.join(', ')}.
              </p>
            )}

            {result.format === 'generic' && cols && (
              <details open={result.rows.length === 0}>
                <summary className="small">Corriger les colonnes</summary>
                <div className="row">
                  {(Object.keys(FIELDS) as Field[]).map((f) => (
                    <label key={f}>
                      {FIELDS[f]}
                      <select value={cols[f]} onChange={(e) => setCol(f, Number(e.target.value))}>
                        <option value={-1}>—</option>
                        {result.headers.map((h, i) => (
                          <option key={i} value={i}>
                            {h || `Colonne ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <p className="muted small">Sans colonne « Date », chaque ligne est considérée comme une position actuelle.</p>
              </details>
            )}

            {held.length > 0 && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Titre</th>
                      <th className="num">Quantité</th>
                      <th className="num">PRU</th>
                    </tr>
                  </thead>
                  <tbody>
                    {held.map((p) => (
                      <tr key={p.isin ?? p.name}>
                        <td>
                          {p.name}
                          {p.isin && <div className="muted small">{p.isin}</div>}
                        </td>
                        <td className="num">{formatNumber(p.quantity)}</td>
                        <td className="num">{p.unitCost === undefined ? '—' : formatMoney(p.unitCost, p.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {preview.length > held.length && (
              <p className="muted small">{preview.length - held.length} titre(s) entièrement vendu(s) : gardé(s) dans l'historique.</p>
            )}
          </>
        )}

        <footer className="form-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          {result && (
            <button type="button" className="primary" disabled={result.rows.length === 0} onClick={submit}>
              Importer
            </button>
          )}
        </footer>
      </div>
    </Modal>
  );
}
