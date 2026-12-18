import type { TypeUnite } from '../core/aliments';
import type { Jour, Periode } from '../core/dates';
import type { StatutSeance } from '../core/journee';
import type { ObjectifPoids } from '../core/objectif';
import type { Coefficients } from '../core/reglages';
import type { BlocPlan, ChargeSemaine, DisciplineRegulee, MenuType, SeancePlan, SemainePlan, TypeTravail } from '../core/plan';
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
  /** V2 : puissance seuil fonctionnelle, en watts. */
  ftpW?: number;
}

/** Plafond hebdomadaire d'un aliment (V2, importé depuis le fichier du plan). */
export interface PlafondHebdo {
  alimentId: string;
  quantite: number;
  type: TypeUnite;
}

export interface Reglages extends Enregistrement {
  coefficients: Coefficients;
  plafondsHebdo?: PlafondHebdo[];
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
  /** V2 : `false` = repas prévu, affiché en grisé et non compté. Absent (entrées V1) = confirmé. */
  confirme?: boolean;
}

export interface Seance extends Enregistrement {
  jour: Jour;
  type: TypeSeance;
  statut: StatutSeance;
  prevu: ValeursSeance;
  reel?: ValeursSeance;
  ressenti?: number;
  coutKcal?: number;
  // Champs V2, tous facultatifs : les séances V1 restent valides telles quelles.
  travail?: TypeTravail;
  nom?: string;
  objectif?: string;
  detail?: string;
  dure?: boolean;
  fixe?: boolean;
  ressentiPrevu?: number;
  pctFtp?: number;
  /** Raison de la valeur proposée (génération de la semaine). */
  raison?: string;
  /** Lundi de la semaine générée à laquelle la séance appartient. */
  semaine?: Jour;
}

export interface PeseeEnr extends Enregistrement {
  dateHeure: string;
  poidsKg: number;
}

// ---- V2 ------------------------------------------------------------------------------------

/** Bilan du jour, facultatif. */
export interface BilanJourEnr extends Enregistrement {
  jour: Jour;
  sommeil?: number; // 1 à 5
  forme?: number; // 1 à 5
  douleur?: boolean;
  localisation?: string;
  fcReveil?: number;
}

/** Plan importé : un seul enregistrement, id « plan ». */
export interface PlanEnr extends Enregistrement {
  importeLe: string;
  blocs: BlocPlan[];
  semaines: SemainePlan[];
  seances: SeancePlan[];
  menus: MenuType[];
}

/** Semaine préparée par l'application (id = lundi). */
export interface SemaineEnr extends Enregistrement {
  debut: Jour;
  statut: 'proposee' | 'validee';
  charge: ChargeSemaine;
  signaux: string[];
  raisons: string[];
}

/** Recalage du facteur d'activité (section 5). */
export interface RecalageEnr extends Enregistrement {
  date: Jour;
  debut: Jour;
  fin: Jour;
  joursSaisis: number;
  variationPrevueKg?: number;
  variationReelleKg?: number;
  facteurAvant: number;
  facteurPropose?: number;
  /** « sans-objet » : vérification faite, pas de proposition (écart faible ou saisies insuffisantes). */
  decision: 'en-attente' | 'accepte' | 'ignore' | 'sans-objet';
  message: string;
}

/** Objectif sportif saisi dans l'application. */
export interface ObjectifSportifEnr extends Enregistrement {
  nom: string;
  debut: Jour;
  fin: Jour;
  discipline: DisciplineRegulee;
  cible: ValeursSeance;
}

/** Niveau de départ saisi à la main par discipline, remplacé ensuite par ce qui est fait. */
export interface NiveauEnr extends Enregistrement {
  discipline: DisciplineRegulee;
  valeurs: ValeursSeance;
}

export const TABLES_V1 = ['profil', 'reglages', 'aliments', 'plats', 'entrees', 'seances', 'pesees'] as const;
export const TABLES = [...TABLES_V1, 'bilans', 'plan', 'semaines', 'recalages', 'objectifsSportifs', 'niveaux'] as const;
export type NomTable = (typeof TABLES)[number];
