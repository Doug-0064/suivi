import type { TypeUnite } from '../core/aliments';
import type { Categorie } from '../core/categories';
import type { Jour, Periode } from '../core/dates';
import type { Palier } from '../core/paliers';
import type { StatutSeance } from '../core/journee';
import type { ObjectifPoids } from '../core/objectif';
import type { Coefficients } from '../core/reglages';
import type { BlocPlan, ChargeSemaine, DisciplineRegulee, MenuType, SeancePlan, SeanceType, SemainePlan, TypeTravail } from '../core/plan';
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
  /** Complément de protéines ajouté à la collation des jours d'activité intense. */
  complement?: ComplementProteine;
}

export interface ComplementProteine {
  actif: boolean;
  alimentId: string;
  doseG: number;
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
  // Champs V3, tous facultatifs.
  /** Rôle dans un repas, si le classement automatique ne convient pas. */
  categorie?: Categorie;
  /** Mois de saison (1 à 12) ; liste vide = toute l'année. */
  mois?: number[];
  /** Code-barres du produit scanné. */
  codeBarre?: string;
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
  /**
   * V3. « plat » : recette cuisinée (vinaigrette, bœuf bourguignon), comptée comme un aliment aux valeurs pour 100 g.
   * « menu » : aliments mangés ensemble, affichés un par un. Absent (V1, V2) : déduit, voir `estMenu`.
   */
  nature?: 'plat' | 'menu';
  /** V3 : poids du plat fini, après cuisson ; absent = somme des ingrédients. */
  poidsFiniG?: number;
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
  /** V3 : quand la ligne a été notée comme mangée, pour décompter le frigo. */
  confirmeLe?: string;
  /** V3 : proposition de menu d'où vient la ligne. */
  propositionId?: string;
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
  /** V3 : paliers du home trainer. */
  paliers?: Palier[];
  /** V3 : séance du plan importé dont vient celle-ci (`clePlan`). */
  planCle?: string;
  /** V3 : modifiée, déplacée ou supprimée à la main ; une nouvelle proposition n'y touche pas. */
  modifieMain?: boolean;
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
  /** Semaine type, pour remplir les semaines des blocs sans séances importées. */
  semaineType?: SeanceType[];
}

/** Semaine préparée par l'application (id = lundi). */
export interface SemaineEnr extends Enregistrement {
  debut: Jour;
  statut: 'proposee' | 'validee';
  charge: ChargeSemaine;
  signaux: string[];
  raisons: string[];
  /** Validée avec les protéines des jours intenses (3.2). Les semaines d'avant gardent leurs objectifs, le journal ne change pas. */
  proteinesIntenses?: boolean;
  /** Calcul des repas de la semaine, fait à la validation. */
  repas?: CalculRepas;
}

export interface CalculRepas {
  /** Premier jour calculé (plus tard que lundi si la semaine était commencée). */
  debut: Jour;
  /** Frigo au moment du calcul, en grammes (null = quantité inconnue) : la liste de courses s'y réfère et reste consultable. */
  frigo: Record<string, number | null>;
  /** Activité de chaque jour au moment du calcul, pour savoir si elle a changé depuis. */
  activites: Record<Jour, { kcal: number; intense: boolean }>;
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

// ---- V3 ------------------------------------------------------------------------------------

/** Ingrédient disponible au frigo ou au placard (id = identifiant de l'aliment). */
export interface FrigoEnr extends Enregistrement {
  /** Quantité au moment du comptage ; absente = « j'en ai », sans préciser. */
  quantite?: number;
  type: TypeUnite;
  /** Moment du comptage : ce qui est mangé ensuite est déduit. */
  compteLe: string;
}

/** Menu proposé pour un repas : sert au score et à la part de repas mangés tels que proposés. */
export interface MenuProposeEnr extends Enregistrement {
  jour: Jour;
  repas: Repas;
  cle: string;
  nom: string;
  lignes: { alimentId: string; grammes: number }[];
  raisons?: string[];
  refuse?: boolean;
  annule?: boolean;
}

/** Choix sur un menu de la bibliothèque (id = clé du menu). */
export interface PreferenceMenuEnr extends Enregistrement {
  ecarte: boolean;
  le: Jour;
}

/** Article coché sur la liste de courses (id = « lundi|aliment »). */
export interface CourseEnr extends Enregistrement {
  semaine: Jour;
  alimentId: string;
  coche: boolean;
  /** Quantité déjà rangée au frigo depuis la liste. */
  rangeG?: number;
}

export const TABLES_V1 = ['profil', 'reglages', 'aliments', 'plats', 'entrees', 'seances', 'pesees'] as const;
export const TABLES_V2 = [...TABLES_V1, 'bilans', 'plan', 'semaines', 'recalages', 'objectifsSportifs', 'niveaux'] as const;
export const TABLES = [...TABLES_V2, 'frigo', 'menusProposes', 'preferencesMenus', 'courses'] as const;
export type NomTable = (typeof TABLES)[number];
