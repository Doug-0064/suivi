import { ajouterJours, type Jour } from './dates';
import type { Coefficients } from './reglages';

/**
 * Recalage du facteur d'activité (section 5) : toutes les 3 semaines, la variation de poids prévue
 * par les calculs (apports − dépenses estimées, / 7 700) est comparée à la variation de la tendance.
 * Au-delà d'1 kg d'écart, un facteur entre 1,2 et 1,5 est proposé ; rien ne change sans accord.
 */

export const FENETRE_JOURS = 21;
export const JOURS_SAISIS_MIN = 18;
export const ECART_MAX_KG = 1;
export const FACTEUR_MIN = 1.2;
export const FACTEUR_MAX = 1.5;

export interface JourRecalage {
  jour: Jour;
  /** Apports confirmés du jour ; indéfini si rien n'a été saisi. */
  apportsKcal?: number;
  /** Objectif du jour, utilisé pour un jour non saisi. */
  objectifKcal: number;
  mbKcal: number;
  seancesKcal: number;
}

export type ResultatRecalage =
  | { statut: 'insuffisant'; joursSaisis: number; message: string }
  | { statut: 'conforme'; joursSaisis: number; variationPrevueKg: number; variationReelleKg: number; message: string }
  | { statut: 'proposition'; joursSaisis: number; variationPrevueKg: number; variationReelleKg: number; facteurPropose: number; borne: boolean; message: string };

const kg = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')} kg`;

export function calculerRecalage(jours: JourRecalage[], tendanceDebut: number | undefined, tendanceFin: number | undefined, c: Pick<Coefficients, 'facteurActivite' | 'kcalParKg'>): ResultatRecalage {
  const joursSaisis = jours.filter((j) => j.apportsKcal !== undefined).length;
  if (joursSaisis < JOURS_SAISIS_MIN || tendanceDebut === undefined || tendanceFin === undefined) {
    return {
      statut: 'insuffisant',
      joursSaisis,
      message:
        tendanceDebut === undefined || tendanceFin === undefined
          ? 'Pas assez de pesées sur les 3 dernières semaines : le facteur d\'activité reste celui du dernier recalage.'
          : `Repas saisis ${joursSaisis} jours sur ${jours.length} (il en faut ${JOURS_SAISIS_MIN}) : le facteur d'activité reste celui du dernier recalage.`,
    };
  }
  const apports = jours.reduce((t, j) => t + (j.apportsKcal ?? j.objectifKcal), 0);
  const mb = jours.reduce((t, j) => t + j.mbKcal, 0);
  const seances = jours.reduce((t, j) => t + j.seancesKcal, 0);
  const variationPrevueKg = (apports - (c.facteurActivite * mb + seances)) / c.kcalParKg;
  const variationReelleKg = tendanceFin - tendanceDebut;
  const ecart = variationReelleKg - variationPrevueKg;
  const nonSaisis = jours.length - joursSaisis;
  const note = nonSaisis ? ` ${nonSaisis} jour(s) sans saisie compté(s) à leur objectif.` : '';
  if (Math.abs(ecart) <= ECART_MAX_KG) {
    return { statut: 'conforme', joursSaisis, variationPrevueKg, variationReelleKg, message: `Les calculs prévoyaient ${kg(variationPrevueKg)}, la tendance a varié de ${kg(variationReelleKg)} : les prévisions collent.${note}` };
  }
  // Facteur qui annule l'écart : Σ(apports − f × MB − séances) / 7 700 = variation réelle.
  const brut = (apports - seances - c.kcalParKg * variationReelleKg) / mb;
  const facteurPropose = Math.round(Math.min(FACTEUR_MAX, Math.max(FACTEUR_MIN, brut)) * 100) / 100;
  const borne = brut < FACTEUR_MIN || brut > FACTEUR_MAX;
  const sens = ecart > 0 ? 'moins' : 'plus';
  return {
    statut: 'proposition',
    joursSaisis,
    variationPrevueKg,
    variationReelleKg,
    facteurPropose,
    borne,
    message:
      `Sur 3 semaines, les calculs prévoyaient ${kg(variationPrevueKg)}, la tendance a varié de ${kg(variationReelleKg)} : tu dépenses ${sens} qu'estimé. ` +
      `Facteur d'activité proposé : ${facteurPropose.toFixed(2).replace('.', ',')} au lieu de ${c.facteurActivite.toFixed(2).replace('.', ',')}.` +
      (borne ? ` (limité à la plage ${FACTEUR_MIN.toFixed(1).replace('.', ',')} – ${FACTEUR_MAX.toFixed(1).replace('.', ',')})` : '') +
      note,
  };
}

/** Un recalage est dû si aucun n'a été fait depuis 21 jours. */
export function recalageDu(jour: Jour, dernier: Jour | undefined, premiereDonnee: Jour | undefined): boolean {
  if (!premiereDonnee || premiereDonnee > ajouterJours(jour, -FENETRE_JOURS)) return false;
  return !dernier || dernier <= ajouterJours(jour, -FENETRE_JOURS);
}
