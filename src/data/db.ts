import Dexie, { type Table } from 'dexie';
import type { AlimentPerso, EntreeRepas, Enregistrement, PeseeEnr, Plat, Profil, Reglages, Seance } from './modele';

export class Base extends Dexie {
  profil!: Table<Profil, string>;
  reglages!: Table<Reglages, string>;
  aliments!: Table<AlimentPerso, string>;
  plats!: Table<Plat, string>;
  entrees!: Table<EntreeRepas, string>;
  seances!: Table<Seance, string>;
  pesees!: Table<PeseeEnr, string>;

  constructor(nom = 'suivi') {
    super(nom);
    this.version(1).stores({
      profil: 'id',
      reglages: 'id',
      aliments: 'id, modifieLe',
      plats: 'id, nom',
      entrees: 'id, jour, [jour+repas], modifieLe',
      seances: 'id, jour',
      pesees: 'id, dateHeure',
    });
  }
}

export function nouvelId(): string {
  return crypto.randomUUID();
}

export function maintenant(): string {
  return new Date().toISOString();
}

/** Crée ou met à jour un enregistrement en tenant à jour les dates. */
export function horodater<T extends Enregistrement>(e: Omit<T, 'id' | 'creeLe' | 'modifieLe'> & Partial<Enregistrement>): T {
  const t = maintenant();
  return { ...e, id: e.id ?? nouvelId(), creeLe: e.creeLe ?? t, modifieLe: t } as T;
}

export async function demanderStockagePersistant(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}

export async function etatStockage(): Promise<{ persistant: boolean; utiliseMo?: number; quotaMo?: number }> {
  const persistant = (await navigator.storage?.persisted?.()) ?? false;
  const est = await navigator.storage?.estimate?.();
  return {
    persistant,
    utiliseMo: est?.usage !== undefined ? est.usage / 1e6 : undefined,
    quotaMo: est?.quota !== undefined ? est.quota / 1e6 : undefined,
  };
}
