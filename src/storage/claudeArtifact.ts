import { type PortfolioData } from '../domain/types';
import { LocalStorageRepository, parsePortfolio, type PortfolioRepository } from './repository';

/**
 * Stockage utilisé quand l'application est publiée comme artefact Claude.
 *
 * Les données restent uniquement sur l'appareil (stockage du navigateur).
 * Une version précédente les enregistrait dans l'espace privé Claude de
 * l'utilisateur : au chargement, on rapatrie ces données sur l'appareil puis on
 * les efface de l'espace Claude. Cette migration pourra être retirée plus tard.
 */

interface Snapshot {
  exists: boolean;
  data(): unknown;
}
interface DocRef {
  get(): Promise<Snapshot>;
  delete(): Promise<void>;
}
interface Db {
  doc(path: string): DocRef;
}
interface User {
  id(): Promise<string>;
}
declare global {
  interface Window {
    claude?: { use(name: string): Promise<unknown> };
  }
}

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Délai dépassé')), ms))]);

export class DeviceArtifactRepository implements PortfolioRepository {
  private local = new LocalStorageRepository();
  private available = true;

  async load(): Promise<PortfolioData> {
    try {
      localStorage.setItem('investor.probe', '1');
      localStorage.removeItem('investor.probe');
    } catch {
      this.available = false;
    }
    const data = await this.local.load();
    const migrated = await this.migrateFromClaudeSpace(data);
    return migrated ?? data;
  }

  /** Rapatrie puis efface les données laissées par l'ancienne version dans l'espace Claude. */
  private async migrateFromClaudeSpace(current: PortfolioData): Promise<PortfolioData | null> {
    try {
      for (let i = 0; !window.claude && i < 10; i++) await new Promise((r) => setTimeout(r, 100));
      if (!window.claude) return null;
      const [db, user] = (await withTimeout(
        Promise.all([window.claude.use('db'), window.claude.use('user')]),
        8000,
      )) as [Db | null, User | null];
      if (!db || !user) return null;
      const doc = db.doc(`data/users/${await withTimeout(user.id(), 10000)}/portfolio`);
      const snap = await withTimeout(doc.get(), 10000);
      if (!snap.exists) return null;
      const remote = parsePortfolio(snap.data());
      const isEmpty = current.accounts.length === 0 && current.holdings.length === 0;
      if (isEmpty) await this.local.save(remote);
      await doc.delete();
      return isEmpty ? remote : null;
    } catch (e) {
      console.warn('Migration depuis l’espace Claude impossible.', e);
      return null;
    }
  }

  save(data: PortfolioData): Promise<void> {
    return this.local.save(data);
  }

  describe() {
    return this.available
      ? 'Vos données restent uniquement sur cet appareil, dans ce navigateur. Exportez régulièrement une sauvegarde.'
      : "Ce navigateur n'autorise pas l'enregistrement : vos données seront perdues à la fermeture. Exportez une sauvegarde.";
  }
}
