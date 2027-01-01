import { ajouterJours, dansPeriodes, type Jour, type Periode } from './dates';
import type { Coefficients } from './reglages';

export interface ObjectifPoids {
  date: Jour;
  poidsKg: number;
}

/** Prochaine échéance : le premier objectif dont la date est postérieure au jour donné. */
export function prochaineEcheance(objectifs: ObjectifPoids[], jour: Jour): ObjectifPoids | undefined {
  return [...objectifs].sort((a, b) => a.date.localeCompare(b.date)).find((o) => o.date > jour);
}

/** Jours de déficit de `jour` (inclus) à `echeance` (exclue), hors périodes de maintien. */
export function joursDeficitRestants(jour: Jour, echeance: Jour, maintiens: Periode[]): number {
  let total = 0;
  for (let j = jour; j < echeance; j = ajouterJours(j, 1)) {
    if (!dansPeriodes(j, maintiens)) total++;
  }
  return total;
}

/** Déficit requis = (tendance − cible) × 7 700 / jours de déficit restants. */
export function deficitRequis(tendanceKg: number, cibleKg: number, jours: number, c: Pick<Coefficients, 'kcalParKg'>): number {
  const aPerdre = tendanceKg - cibleKg;
  if (aPerdre <= 0) return 0;
  if (jours <= 0) return Infinity;
  return (aPerdre * c.kcalParKg) / jours;
}

/** Date atteignable si l'on applique le plafond de déficit chaque jour hors maintien. */
export function dateAtteignableAuPlafond(
  jour: Jour,
  tendanceKg: number,
  cibleKg: number,
  maintiens: Periode[],
  c: Pick<Coefficients, 'kcalParKg' | 'plafondDeficit'>,
): Jour {
  let joursNecessaires = Math.ceil(((tendanceKg - cibleKg) * c.kcalParKg) / c.plafondDeficit);
  let j = jour;
  while (joursNecessaires > 0) {
    if (!dansPeriodes(j, maintiens)) joursNecessaires--;
    j = ajouterJours(j, 1);
  }
  return j;
}

export interface CalculDeficit {
  requis: number;
  applique: number;
  serre: boolean; // alerte « objectif serré »
  echeance?: ObjectifPoids;
  joursRestants: number;
  dateAtteignable?: Jour;
}

export function calculerDeficit(
  jour: Jour,
  tendanceKg: number,
  objectifs: ObjectifPoids[],
  maintiens: Periode[],
  c: Pick<Coefficients, 'kcalParKg' | 'plafondDeficit'>,
): CalculDeficit {
  const echeance = prochaineEcheance(objectifs, jour);
  if (!echeance) return { requis: 0, applique: 0, serre: false, joursRestants: 0 };
  const joursRestants = joursDeficitRestants(jour, echeance.date, maintiens);
  const requis = deficitRequis(tendanceKg, echeance.poidsKg, joursRestants, c);
  const serre = requis > c.plafondDeficit;
  const applique = dansPeriodes(jour, maintiens) ? 0 : Math.min(requis, c.plafondDeficit);
  return {
    requis,
    applique,
    serre,
    echeance,
    joursRestants,
    dateAtteignable: serre ? dateAtteignableAuPlafond(jour, tendanceKg, echeance.poidsKg, maintiens, c) : undefined,
  };
}

/** Objectif du jour = dépense sans sport + coût des séances − déficit appliqué, plancher au MB. */
export function objectifDuJour(mb: number, depenseSansSport: number, coutSeances: number, deficitApplique: number): number {
  return Math.max(mb, depenseSansSport + coutSeances - deficitApplique);
}

export interface Macros {
  kcal: number;
  proteinesG: number;
  lipidesG: number;
  glucidesG: number;
}

/**
 * Répartition : protéines fixes, augmentées les jours d'activité intense ; glucides = palier (+30 g si séances > 2 h) ;
 * lipides = reste / 9, minimum 60 g, en dessous ce sont les glucides qui baissent.
 */
export function repartirMacros(
  objectifKcal: number,
  dureeSeancesMin: number,
  c: Pick<Coefficients, 'proteinesG' | 'proteinesBonusIntenseG' | 'glucidesPalierG' | 'glucidesBonusSeanceLongueG' | 'seanceLongueMin' | 'lipidesMinG'>,
  intense = false,
): Macros {
  // Sans objectif de protéines saisi, pas de supplément isolé.
  const p = c.proteinesG + (intense && c.proteinesG > 0 ? c.proteinesBonusIntenseG : 0);
  let g = c.glucidesPalierG + (dureeSeancesMin > c.seanceLongueMin ? c.glucidesBonusSeanceLongueG : 0);
  let l = (objectifKcal - 4 * p - 4 * g) / 9;
  if (l < c.lipidesMinG) {
    l = c.lipidesMinG;
    g = Math.max(0, (objectifKcal - 4 * p - 9 * l) / 4);
  }
  return { kcal: objectifKcal, proteinesG: p, lipidesG: l, glucidesG: g };
}

/** Restant = objectif − consommé, pour les calories et chaque macronutriment. Négatif = dépassement. */
export function restant(objectif: Macros, consomme: Macros): Macros {
  return {
    kcal: objectif.kcal - consomme.kcal,
    proteinesG: objectif.proteinesG - consomme.proteinesG,
    lipidesG: objectif.lipidesG - consomme.lipidesG,
    glucidesG: objectif.glucidesG - consomme.glucidesG,
  };
}
