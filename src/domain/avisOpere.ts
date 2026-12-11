/**
 * Lecture d'un avis d'opéré (confirmation d'achat ou de vente envoyée par le
 * courtier), à partir du texte extrait du PDF. Une opération par document.
 * Pensé pour Boursorama, mais repose surtout sur le contenu (ISIN, quantité ×
 * cours = montant brut), donc tolérant aux autres courtiers.
 */
import { guessAssetClass, parseDate, parseNumber, type ImportedRow } from './importer';

const ISIN_RE = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/;
const NUM_RE = /[-+]?\d{1,3}(?:[   .]\d{3})*(?:,\d+)?|[-+]?\d+(?:[.,]\d+)?/g;

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();

/** Nombres présents dans un bout de texte, dans l'ordre. */
function numbers(s: string): number[] {
  return (s.match(NUM_RE) ?? []).map((x) => parseNumber(x)).filter((n): n is number => n !== undefined);
}

/** Premier nombre qui suit une étiquette (sur la même ligne ou la suivante). */
function afterLabel(lines: string[], label: RegExp, exclude?: RegExp): number | undefined {
  for (let i = 0; i < lines.length; i++) {
    const f = fold(lines[i]);
    const m = label.exec(f);
    if (!m || (exclude && exclude.test(f))) continue;
    const rest = lines[i].slice(m.index + m[0].length).replace(/\d{1,2}\/\d{1,2}\/\d{2,4}/g, ' ');
    const n = numbers(rest)[0] ?? numbers(lines[i + 1] ?? '')[0];
    if (n !== undefined) return Math.abs(n);
  }
  return undefined;
}

export interface AvisResult {
  row?: ImportedRow;
  /** Courtier et type de compte devinés, pour choisir la plateforme. */
  broker?: string;
  accountType?: 'PEA' | 'CTO';
  /** Raison si le document n'a pas pu être lu comme un achat ou une vente. */
  reason?: string;
}

export function parseAvisOpere(text: string): AvisResult {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const all = fold(lines.join('\n'));

  const broker = /BOURSO(RAMA|BANK)/.test(all) ? 'Boursorama' : /TRADE REPUBLIC/.test(all) ? 'Trade Republic' : undefined;
  const accountType = /\bPEA\b|PLAN D.EPARGNE EN ACTIONS/.test(all) ? 'PEA' : /COMPTE[- ]TITRES|\bCTO\b|ORDINAIRE/.test(all) ? 'CTO' : undefined;

  if (/COUPON|DIVIDENDE|DROITS DE GARDE|RELEVE/.test(all) && !/ACHAT|VENTE/.test(all)) {
    return { broker, accountType, reason: "pas un achat ni une vente (dividende, relevé…)" };
  }
  const sell = /\bVENTE\b|\bRACHAT\b|\bCESSION\b/.exec(all);
  const buy = /\bACHAT\b|\bSOUSCRIPTION\b/.exec(all);
  if (!sell && !buy) return { broker, accountType, reason: "ni « Achat » ni « Vente » dans le document" };
  const type = sell && (!buy || sell.index < buy.index) ? 'SELL' : 'BUY';

  // Titre : la ligne de l'ISIN, sinon la ligne au-dessus.
  const isinLine = lines.findIndex((l) => ISIN_RE.test(l));
  if (isinLine < 0) return { broker, accountType, reason: 'aucun code ISIN trouvé' };
  const isin = ISIN_RE.exec(lines[isinLine])![1];
  const clean = (l: string) =>
    l
      .replace(ISIN_RE, '')
      .replace(/\b(code )?isin\b\s*:?/i, '')
      .replace(/\b(valeur|libell[ée]|titre|instrument)\s*:?/gi, '')
      .replace(/\(\s*\)/g, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s\-–:/]+|[\s\-–:/]+$/g, '');
  let name = clean(lines[isinLine]);
  if (name.length < 2 || /^[\d\s.,]+$/.test(name)) name = clean(lines[isinLine - 1] ?? '');
  // Boursorama : « 14/03/2026 20 ISHS ESTXX BNKS.30-15 AC. Référence : … » (date, quantité, valeur).
  let tableQty: number | undefined;
  for (const l of lines) {
    const m = /^\d{1,2}\/\d{1,2}\/\d{4}\s+(\d[\d\s.,]*?)\s+(\S.*?)(?:\s+R[ée]f[ée]rence\b.*)?$/i.exec(l);
    if (m && /[A-Za-z]/.test(m[2]) && !/[:]/.test(m[2])) {
      tableQty = parseNumber(m[1]);
      name = m[2].trim();
      break;
    }
  }
  if (/:/.test(name)) name = isin;
  // Retire les mots d'opération éventuellement sur la même ligne.
  name = name.replace(/\b(ACHAT|VENTE|COMPTANT|AU MARCHE|A CRS LIMITE|SRD)\b/gi, '').replace(/\s{2,}/g, ' ').trim() || isin;

  // Date d'exécution de préférence.
  let date: string | undefined;
  for (const l of lines) {
    if (/EXECUT|OPERATION|NEGOCIATION|\bLE\b/.test(fold(l))) {
      const d = l.match(/\d{1,2}\/\d{1,2}\/\d{2,4}/);
      if (d && (date = parseDate(d[0]))) break;
    }
  }
  date ??= parseDate(lines.join(' ').match(/\d{1,2}\/\d{1,2}\/\d{4}/)?.[0]);
  if (!date) return { broker, accountType, reason: "date introuvable" };

  let quantity = tableQty ?? afterLabel(lines, /QUANTITE|QTE|NOMBRE DE (TITRES|PARTS)/, /INFORMATIONS/);
  let price = afterLabel(lines, /COURS( D.EXECUTION| EXECUTE| NET)?|PRIX( UNITAIRE)?/, /CHANGE/);
  let gross: number | undefined;
  let net: number | undefined;
  // Tableau : une ligne d'en-têtes « Montant brut … Montant net », les montants sur la ligne suivante.
  const head = lines.findIndex((l) => /MONTANT BRUT/.test(fold(l)) && /MONTANT NET/.test(fold(l)));
  if (head >= 0) {
    const vals = numbers(lines[head + 1] ?? '').map(Math.abs);
    if (vals.length >= 2) [gross, net] = [vals[0], vals[vals.length - 1]];
  }
  gross ??= afterLabel(lines, /MONTANT BRUT|BRUT/);
  net ??= afterLabel(lines, /MONTANT NET|NET A (DEBITER|CREDITER|VOTRE)|NET/);
  // Frais : différence entre net et brut quand les deux sont connus, sinon une fois par ligne.
  let fees = gross !== undefined && net !== undefined ? Math.abs(net - gross) : 0;
  const FEE_RE = /COURTAGE|COMMISSION|FRAIS|TAXE SUR LES TRANSACTIONS|\bTTF\b|\bTFF\b/;
  for (let i = 0; i < lines.length && !(gross !== undefined && net !== undefined); i++) {
    const f = fold(lines[i]);
    const m = FEE_RE.exec(f);
    if (!m || /TOTAL|DONT|TVA/.test(f)) continue;
    const n = numbers(lines[i].slice(m.index + m[0].length))[0] ?? numbers(lines[i + 1] ?? '')[0];
    if (n) fees += Math.abs(n);
  }

  // Sans étiquettes claires : trouver q × p ≈ brut parmi les nombres du document.
  if (quantity === undefined || price === undefined || (gross && Math.abs(quantity * price - gross) > Math.max(0.05, gross * 0.002))) {
    const nums = [...new Set(numbers(lines.join(' ')).map(Math.abs))].filter((n) => n > 0 && n < 1e9);
    const target = gross ?? (net !== undefined ? net - (type === 'BUY' ? fees : -fees) : undefined);
    let best: [number, number] | undefined;
    if (target) {
      for (const q of nums) for (const p of nums) if (q !== target && p !== target && Math.abs(q * p - target) <= Math.max(0.02, target * 0.0005)) best ??= [q, p];
    }
    if (best) [quantity, price] = best[0] <= best[1] || Number.isInteger(best[0]) ? best : [best[1], best[0]];
  }
  if (!quantity || price === undefined) return { broker, accountType, reason: 'quantité ou cours introuvable' };

  const currency = /\bUSD\b/.test(all) && !/\bEUR\b/.test(all) ? 'USD' : 'EUR';
  return {
    broker,
    accountType,
    row: {
      date,
      type,
      name,
      isin,
      quantity,
      price,
      fees: fees ? Number(fees.toFixed(4)) : undefined,
      currency,
      assetClass: guessAssetClass(name),
    },
  };
}
