import type { TypeUnite } from '../core/aliments';
import type { Jour, Periode } from '../core/dates';
import type { StatutSeance } from '../core/journee';
import type { ObjectifPoids } from '../core/objectif';
import type { Coefficients } from '../core/reglages';
import type { TypeSeance, ValeursSeance } from '../core/seances';

/** Champs communs : identifiant unique, dates de création et de modification, suppression douce. */
export interface Enregistrement {
  id: string;
  creeLe: string;
  modifieLe: string;
  supprime?: boolean;
}

export interface Profil extends Enregistrement {
  sexe: 'H';
  tailleCm: number;
  naissance: Jour;
  objectifs: ObjectifPoids[];
  maintiens: (Periode & { motif?: string })[];
}

export interface Reglages extends Enregistrement {
  coefficients: Coefficients;
}

export type SourceAliment = 'ciqual' | 'manuel' | 'codebarre';

/** Aliment ajouté par l'utilisateur, ou préférences sur un aliment Ciqual (même id « ciqual:<code> »). */
export interface AlimentPerso extends Enregistrement {
  source: SourceAliment;
  nom?: string;
  kcal?: number | null;
  proteines?: number | null;
  lipides?: number | null;
  glucides?: number | null;
  fibres?: number | null;
  uniteDefaut?: TypeUnite;
  poidsUnitaireG?: number;
  libelleUnite?: string;
  favori?: boolean;
}

export interface LignePlat {
  alimentId: string;
  quantite: number;
  type: TypeUnite;
}

export type Repas = 'petit-dejeuner' | 'dejeuner' | 'diner' | 'collation';

export const REPAS: { id: Repas; libelle: string }[] = [
  { id: 'petit-dejeuner', libelle: 'Petit-déjeuner' },
  { id: 'dejeuner', libelle: 'Déjeuner' },
  { id: 'diner', libelle: 'Dîner' },
  { id: 'collation', libelle: 'Collation' },
];

export interface Plat extends Enregistrement {
  nom: string;
  lignes: LignePlat[];
  repasHabituel?: Repas;
}

export interface EntreeRepas extends Enregistrement {
  jour: Jour;
  repas: Repas;
  alimentId?: string;
  platId?: string;
  quantite: number; // pour un plat : échelle (1 = recette telle quelle)
  type: TypeUnite;
  origine: 'prevu' | 'modifie' | 'ajoute';
}

export interface Seance extends Enregistrement {
  jour: Jour;
  type: TypeSeance;
  statut: StatutSeance;
  prevu: ValeursSeance;
  reel?: ValeursSeance;
  ressenti?: number;
  coutKcal?: number;
}

export interface PeseeEnr extends Enregistrement {
  dateHeure: string;
  poidsKg: number;
}

export const TABLES = ['profil', 'reglages', 'aliments', 'plats', 'entrees', 'seances', 'pesees'] as const;
export type NomTable = (typeof TABLES)[number];
