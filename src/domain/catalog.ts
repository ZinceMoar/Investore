import raw from '../data/catalog.json';
import type { AssetClass } from './types';

export interface CatalogEntry {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  currency: string;
  aliases?: string[];
  isin?: string;
}

export const CATALOG = raw as CatalogEntry[];

const BY_ISIN = new Map(CATALOG.filter((e) => e.isin).map((e) => [e.isin!, e]));
/** Titre du catalogue correspondant à un code ISIN (lu dans un import). */
export const findByIsin = (isin: string | undefined) => (isin ? BY_ISIN.get(isin) : undefined);
