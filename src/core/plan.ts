import type { Jour } from './dates';
import type { Palier } from './paliers';
import type { TypeSeance, ValeursSeance } from './seances';

/** Structure du plan importé (section 9). Le code connaît la structure, jamais le contenu. */

export type TypeTravail = 'endurance' | 'force' | 'velocite' | 'intervalles' | 'seuil' | 'recuperation' | 'autre';
export const TRAVAUX: TypeTravail[] = ['endurance', 'force', 'velocite', 'intervalles', 'seuil', 'recuperation', 'autre'];
export const LIBELLES_TRAVAIL: Record<TypeTravail, string> = {
  endurance: 'Endurance',
  force: 'Force',
  velocite: 'Vélocité',
  intervalles: 'Intervalles',
  seuil: 'Seuil',
  recuperation: 'Récupération',
  autre: 'Autre',
};

export type ChargeSemaine = 'normale' | 'dure' | 'allegee';

/** Disciplines dont les sorties d'endurance sont régulées (section 3 de la proposition V2). */
export type DisciplineRegulee = 'velo' | 'hometrainer' | 'rando';
export const DISCIPLINES_REGULEES: DisciplineRegulee[] = ['velo', 'hometrainer', 'rando'];

export interface BlocPlan {
  nom: string;
  debut: Jour;
  fin: Jour; // inclus
  glucidesG: number;
  objectif?: string;
}

export interface SemainePlan {
  debut: Jour; // lundi
  charge: ChargeSemaine;
  note?: string;
}

export interface SeancePlan {
  date: Jour;
  type: TypeSeance;
  travail: TypeTravail;
  nom: string;
  objectif?: string;
  valeurs: ValeursSeance;
  pctFtp?: number;
  /** V3 : paliers détaillés (home trainer). */
  paliers?: Palier[];
  ressentiPrevu?: number;
  dure: boolean;
  fixe: boolean;
  detail?: string;
}

export type JourSemaine = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = lundi
export const JOURS_SEMAINE = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'] as const;

export interface MenuType {
  jour: JourSemaine;
  repas: 'petit-dejeuner' | 'dejeuner' | 'diner' | 'collation';
  platId: string;
  echelle: number;
}

/** L'objectif de la séance mentionne-t-il la FTP ? (test ou mise à jour) */
export function concerneFtp(s: { objectif?: string; nom?: string }): boolean {
  return /\bftp\b/i.test(s.objectif ?? '');
}

/** Identité d'une séance du plan, pour savoir si elle a déjà été notée, déplacée ou supprimée. */
export const clePlan = (s: Pick<SeancePlan, 'date' | 'type' | 'nom'>) => `${s.date}|${s.type}|${s.nom}`;

/** Bloc en cours à une date. */
export function blocAu(blocs: BlocPlan[], jour: Jour): BlocPlan | undefined {
  return blocs.find((b) => jour >= b.debut && jour <= b.fin);
}

/** Le palier de glucides vient du bloc en cours quand un plan est importé (section 4). */
export function palierGlucides<C extends { glucidesPalierG: number }>(c: C, blocs: BlocPlan[] | undefined, jour: Jour): C {
  const b = blocs ? blocAu(blocs, jour) : undefined;
  return b ? { ...c, glucidesPalierG: b.glucidesG } : c;
}
