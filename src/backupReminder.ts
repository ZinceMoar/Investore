/** Rappel de sauvegarde quotidienne : mémorise la date du dernier export sur l'appareil. */
const KEY = 'investor.lastBackupAt';
const DAY_MS = 24 * 60 * 60 * 1000;

export function lastBackupAt(): Date | null {
  try {
    const v = localStorage.getItem(KEY);
    return v ? new Date(v) : null;
  } catch {
    return null;
  }
}

export function markBackupDone() {
  try {
    localStorage.setItem(KEY, new Date().toISOString());
  } catch {
    /* stockage indisponible : le rappel reviendra */
  }
}

export function backupDue(now = Date.now()): boolean {
  const last = lastBackupAt();
  return !last || now - last.getTime() >= DAY_MS;
}
