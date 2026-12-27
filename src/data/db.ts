import Dexie, { type Table } from 'dexie';
import type {
  AlimentPerso,
  BilanJourEnr,
  CourseEnr,
  EntreeRepas,
  Enregistrement,
  FrigoEnr,
  MenuProposeEnr,
  NiveauEnr,
  ObjectifSportifEnr,
  PeseeEnr,
  PlanEnr,
  Plat,
  PreferenceMenuEnr,
  Profil,
  RecalageEnr,
  Reglages,
  Seance,
  SemaineEnr,
} from './modele';

/** Schéma de la V1 : ne jamais le modifier, Dexie s'en sert pour mettre à niveau les bases existantes. */
export const SCHEMA_V1 = {
  profil: 'id',
  reglages: 'id',
  aliments: 'id, modifieLe',
  plats: 'id, nom',
  entrees: 'id, jour, [jour+repas], modifieLe',
  seances: 'id, jour',
  pesees: 'id, dateHeure',
};

/**
 * V2 : uniquement des tables nouvelles. Les tables V1 et leurs index sont inchangés, aucun
 * enregistrement existant n'est réécrit (les nouveaux champs sont facultatifs).
 */
export const SCHEMA_V2 = {
  bilans: 'id, jour',
  plan: 'id',
  semaines: 'id, debut',
  recalages: 'id, date',
  objectifsSportifs: 'id, debut',
  niveaux: 'id',
};

/** V3 : là encore, uniquement des tables nouvelles et des champs facultatifs. */
export const SCHEMA_V3 = {
  frigo: 'id',
  menusProposes: 'id, jour',
  preferencesMenus: 'id',
  courses: 'id, semaine',
};

export class Base extends Dexie {
  profil!: Table<Profil, string>;
  reglages!: Table<Reglages, string>;
  aliments!: Table<AlimentPerso, string>;
  plats!: Table<Plat, string>;
  entrees!: Table<EntreeRepas, string>;
  seances!: Table<Seance, string>;
  pesees!: Table<PeseeEnr, string>;
  bilans!: Table<BilanJourEnr, string>;
  plan!: Table<PlanEnr, string>;
  semaines!: Table<SemaineEnr, string>;
  recalages!: Table<RecalageEnr, string>;
  objectifsSportifs!: Table<ObjectifSportifEnr, string>;
  niveaux!: Table<NiveauEnr, string>;
  frigo!: Table<FrigoEnr, string>;
  menusProposes!: Table<MenuProposeEnr, string>;
  preferencesMenus!: Table<PreferenceMenuEnr, string>;
  courses!: Table<CourseEnr, string>;

  constructor(nom = 'suivi') {
    super(nom);
    this.version(1).stores(SCHEMA_V1);
    this.version(2).stores(SCHEMA_V2);
    this.version(3).stores(SCHEMA_V3);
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
