import { useMemo, useState, type ChangeEvent } from 'react';
import { formatMoney, formatNumber } from '../domain/format';
import { parseAvisOpere } from '../domain/avisOpere';
import {
  autoTargets,
  FIELDS,
  guessColumns,
  parseImport,
  previewPositions,
  sanitize,
  type ColumnMap,
  type Field,
  type ImportGroup,
  type ImportTarget,
  type ParsedImport,
} from '../domain/importer';
import { ACCOUNT_TYPES, type AccountType, type PortfolioData } from '../domain/types';
import { Modal } from './Modal';

export type { ImportGroup };

interface Preset {
  key: string;
  institution: string;
  type: AccountType;
  label: string;
}

const PRESETS: Preset[] = [
  { key: 'tr-cto', institution: 'Trade Republic', type: 'CTO', label: 'Trade Republic' },
  { key: 'tr-pea', institution: 'Trade Republic', type: 'PEA', label: 'Trade Republic · PEA' },
  { key: 'bourso-pea', institution: 'Boursorama', type: 'PEA', label: 'Boursorama · PEA' },
  { key: 'bourso-cto', institution: 'Boursorama', type: 'CTO', label: 'Boursorama · Compte-titres' },
];

function Help() {
  return (
    <div className="hint">
      <p>
        <strong>Trade Republic :</strong> dans l'appli, profil (en haut à droite) › <em>Relevés</em> › <em>Export des transactions</em>,
        « depuis le début », <em>Créer</em>, puis enregistrez le fichier et choisissez-le ici.
      </p>
      <p>
        <strong>Boursorama :</strong> sur le site, ouvrez votre PEA ou compte-titres, onglet <em>Positions</em> (ou <em>Mouvements</em>),
        copiez le tableau et collez-le ici. Pour l'historique plus ancien, choisissez vos <em>avis d'opéré</em> en PDF
        (Mes documents › Bourse), plusieurs d'un coup.
      </p>
      <p>
        <strong>Tableau Google Sheets :</strong> ouvrez-le, touchez le coin en haut à gauche pour tout sélectionner, copiez, puis
        collez dans la case ci-dessous.
      </p>
    </div>
  );
}

interface Props {
  data: PortfolioData;
  onImport: (groups: { target: ImportTarget; rows: ParsedImport['rows'] }[]) => void;
  onClose: () => void;
}

export function ImportDialog({ data, onImport, onClose }: Props) {
  const accounts = data.accounts;
  /** Plateformes changées à la main, par groupe : id de plateforme ou clé de modèle. */
  const [override, setOverride] = useState<Record<number, string>>({});
  const [changing, setChanging] = useState(false);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [cols, setCols] = useState<ColumnMap | null>(null);
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);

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

  const [reading, setReading] = useState('');

  /** Avis d'opéré PDF : une opération par document, tout est lu sur l'appareil. */
  const readPdfs = async (files: File[]) => {
    setError('');
    setRemoved([]);
    setParsed(null);
    const { pdfToText } = await import('../pdfText');
    const rows: ParsedImport['rows'] = [];
    const skipped: Record<string, number> = {};
    for (const [i, f] of files.entries()) {
      setReading(`Lecture des PDF… ${i + 1}/${files.length}`);
      try {
        const r = parseAvisOpere(await pdfToText(await f.arrayBuffer()));
        if (r.row) rows.push({ ...r.row, broker: r.broker, account: r.accountType });
        else skipped[`${f.name} : ${r.reason}`] = 1;
      } catch {
        skipped[`${f.name} : PDF illisible`] = 1;
      }
    }
    setReading('');
    setFileName(files.length === 1 ? files[0].name : `${files.length} PDF`);
    setText('');
    const p: ParsedImport = { format: 'pdf', kind: 'operations', headers: [], columns: guessColumns([]), rows, skipped };
    setParsed(p);
    setCols(p.columns);
    if (rows.length === 0) setError("Aucun achat ni vente n'a pu être lu dans ces PDF.");
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (files.length === 0) return;
    // Le type se lit au contenu : les fichiers venant de Drive n'ont pas toujours d'extension.
    const magic = async (f: File) => String.fromCharCode(...new Uint8Array(await f.slice(0, 4).arrayBuffer()));
    const kinds = await Promise.all(files.map(magic));
    const pdfs = files.filter((_, i) => kinds[i].startsWith('%PDF'));
    if (pdfs.length > 0) return readPdfs(pdfs);
    const f = files[0];
    if (kinds[0].startsWith('PK') || /\.(xlsx?|ods|numbers)$/i.test(f.name)) {
      setError(
        "Ce fichier est un tableur, que l'appli ne sait pas encore lire. Choisissez le fichier CSV d'origine, ou ouvrez le tableau, copiez toutes les cellules et collez-les dans la case ci-dessous.",
      );
      return;
    }
    let raw = await f.text();
    // Fichiers Windows (Excel, banques françaises) : réessayer en Latin-1 si les accents sont illisibles.
    if (raw.includes('\uFFFD')) raw = new TextDecoder('windows-1252').decode(await f.arrayBuffer());
    setFileName(f.name);
    analyse(raw);
  };

  // Correspondance des colonnes modifiée à la main : on recalcule les lignes.
  const result = useMemo(() => {
    if (!parsed || !cols) return null;
    if (parsed.format !== 'generic' || cols === parsed.columns) return parsed;
    return parseImport(text, cols);
  }, [parsed, cols, text]);

  const preview = useMemo(() => (result ? previewPositions(result.rows) : []), [result]);
  const held = preview.filter((p) => p.quantity > 0);

  const setCol = (f: Field, v: number) => setCols((c) => (c ? { ...c, [f]: v } : c));

  const groups = useMemo(() => (result ? autoTargets(data, result) : []), [data, result]);
  const targetOf = (g: ImportGroup, i: number): ImportTarget | undefined => {
    const v = override[i];
    if (!v) return g.target;
    const preset = PRESETS.find((p) => p.key === v);
    return preset ? { create: { name: preset.label, institution: preset.institution, type: preset.type } } : { accountId: v };
  };
  const valueOf = (t: ImportTarget | undefined) =>
    !t ? '' : 'accountId' in t ? t.accountId : (PRESETS.find((p) => p.institution === t.create.institution && p.type === t.create.type)?.key ?? '');
  const labelOf = (t: ImportTarget) => {
    if ('create' in t) return `${t.create.name} (nouvelle plateforme)`;
    const a = accounts.find((x) => x.id === t.accountId);
    return a ? `${a.name} (${ACCOUNT_TYPES[a.type]})` : '';
  };
  const ready = result && result.rows.length > 0 && groups.every((g, i) => targetOf(g, i));

  const submit = () => {
    if (!ready) return;
    onImport(groups.map((g, i) => ({ target: targetOf(g, i)!, rows: g.rows })));
  };

  const skipped = result ? Object.entries(result.skipped) : [];

  return (
    <Modal title="Importer depuis mes applis" onClose={onClose}>
      <div className="form">
        <p className="muted small">
          Le fichier est lu uniquement sur cet appareil : rien n'est envoyé sur Internet.
        </p>
        {!result && <Help />}

        <label>
          Fichier exporté (CSV) ou avis d'opéré (PDF, plusieurs à la fois)
          {/* Pas de filtre « accept » : sur Android, Google Drive grise les CSV dont il annonce un autre type. */}
          <input type="file" multiple onChange={onFile} />
          {reading && <span className="small">{reading}</span>}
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
              ) : result.format === 'pdf' ? (
                <strong>Avis d'opéré lus. </strong>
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

            {groups.map((g, i) => {
              const t = targetOf(g, i);
              const open = changing || !t;
              return (
                <div key={i} className="hint">
                  {t && !open && (
                    <p>
                      Sera importé dans : <strong>{labelOf(t)}</strong>{' '}
                      <button type="button" className="link" onClick={() => setChanging(true)}>
                        Changer
                      </button>
                    </p>
                  )}
                  {open && (
                    <label>
                      {t ? 'Importer dans' : 'Dans quelle plateforme importer ces lignes ?'}
                      <select value={valueOf(t)} onChange={(e) => setOverride((o) => ({ ...o, [i]: e.target.value }))}>
                        {!t && <option value="">Choisir…</option>}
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
                  )}
                </div>
              );
            })}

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
            <button type="button" className="primary" disabled={!ready} onClick={submit}>
              Importer
            </button>
          )}
        </footer>
      </div>
    </Modal>
  );
}
