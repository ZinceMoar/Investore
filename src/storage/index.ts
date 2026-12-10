import { ClaudeArtifactRepository } from './claudeArtifact';
import { LocalStorageRepository, type PortfolioRepository } from './repository';

/** Choisit le stockage selon la cible de compilation (voir `npm run build:artifact`). */
export function createRepository(): PortfolioRepository {
  return import.meta.env.VITE_TARGET === 'artifact' ? new ClaudeArtifactRepository() : new LocalStorageRepository();
}
