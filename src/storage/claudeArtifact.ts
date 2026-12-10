import { emptyPortfolio, type PortfolioData } from '../domain/types';
import { LocalStorageRepository, parsePortfolio, type PortfolioRepository } from './repository';

/**
 * Stockage utilisé quand l'application est publiée comme artefact Claude :
 * les données sont enregistrées dans la base privée de l'utilisateur
 * (data/users/<id>/portfolio), visible de lui seul, et le suivent d'un appareil à l'autre.
 * Si la base n'est pas disponible, on se replie sur le stockage du navigateur.
 */

interface Snapshot {
  exists: boolean;
  data(): unknown;
}
interface DocRef {
  get(): Promise<Snapshot>;
  set(value: unknown): Promise<void>;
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

export class ClaudeArtifactRepository implements PortfolioRepository {
  private doc: DocRef | null = null;
  private fallback: LocalStorageRepository | null = null;

  private localFallback() {
    try {
      this.fallback ??= new LocalStorageRepository();
    } catch {
      this.fallback = null;
    }
    return this.fallback;
  }

  async load(): Promise<PortfolioData> {
    try {
      // Laisse un court délai à l'hôte pour exposer window.claude.
      for (let i = 0; !window.claude && i < 30; i++) await new Promise((r) => setTimeout(r, 100));
      const claude = window.claude;
      if (!claude) throw new Error('Pas dans un artefact Claude');
      const [db, user] = (await withTimeout(Promise.all([claude.use('db'), claude.use('user')]), 15000)) as [
        Db | null,
        User | null,
      ];
      if (!db || !user) throw new Error('Base indisponible');
      const id = await withTimeout(user.id(), 10000);
      this.doc = db.doc(`data/users/${id}/portfolio`);
      const snap = await withTimeout(this.doc.get(), 10000);
      return snap.exists ? parsePortfolio(snap.data()) : emptyPortfolio();
    } catch (e) {
      console.warn('Stockage Claude indisponible, utilisation du navigateur.', e);
      this.doc = null;
      return (await this.localFallback()?.load()) ?? emptyPortfolio();
    }
  }

  async save(data: PortfolioData): Promise<void> {
    if (this.doc) {
      // JSON aller-retour : retire les champs undefined, refusés par certaines bases.
      await this.doc.set(JSON.parse(JSON.stringify(data)));
    } else {
      await this.localFallback()?.save(data);
    }
  }

  describe() {
    return this.doc
      ? 'Données enregistrées dans votre espace privé Claude : vous seul y avez accès, depuis tous vos appareils.'
      : "Données enregistrées uniquement dans ce navigateur (l'espace Claude n'est pas disponible). Pensez à exporter une sauvegarde.";
  }
}
