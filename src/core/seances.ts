import type { Coefficients } from './reglages';

export type TypeSeance = 'rando' | 'velo' | 'ski' | 'renfo' | 'cardio' | 'hometrainer';

export const LIBELLES_SEANCE: Record<TypeSeance, string> = {
  rando: 'Randonnée',
  velo: 'Gravel, vélo',
  ski: 'Ski de randonnée',
  renfo: 'Renforcement musculaire',
  cardio: 'Cardio-training',
  hometrainer: 'Home trainer',
};

/** Valeurs d'une séance (prévues ou réelles). Durée en minutes, distance en km, D+ en m. */
export interface ValeursSeance {
  dureeMin?: number;
  distanceKm?: number;
  denivelePositifM?: number;
  poidsSacKg?: number;
  vitesseKmh?: number;
  fcMoyenne?: number;
  puissanceW?: number;
  intervalles?: boolean; // cardio : intensité reprise de la séance prévue
}

/** Profil utile au calcul : poids de tendance, âge, dépense d'une journée sans sport. */
export interface ContexteSeance {
  poidsKg: number;
  ageAns: number;
  depenseSansSport: number;
}

export interface CoutSeance {
  kcal: number;
  /** Vélo uniquement : contrôle par le modèle physique. */
  controle?: { modelePhysiqueKcal: number; ecart: number; alerte: boolean };
}

const G = 9.81;

const n = (v: number | undefined) => v ?? 0;

/** Home trainer : P (W) × durée (s) / 1 000 = kJ, compté 1 kJ = 1 kcal. */
export function coutHomeTrainer(v: ValeursSeance): number {
  return (n(v.puissanceW) * n(v.dureeMin) * 60) / 1000;
}

/** Randonnée : 0,5 kcal/kg/km + montée M × D+ × 9,81 / 1 046 majorée de 15 % pour la descente. */
export function coutRando(v: ValeursSeance, ctx: ContexteSeance, c: Coefficients): number {
  const m = ctx.poidsKg + n(v.poidsSacKg);
  const plat = c.randoKcalParKgKm * m * n(v.distanceKm);
  const montee = (m * n(v.denivelePositifM) * G) / c.randoRendementMontee;
  return plat + montee * (1 + c.randoMajorationDescente);
}

/** Ski de randonnée : montée M × D+ × 9,81 / 837 + 2 kcal par minute. */
export function coutSki(v: ValeursSeance, ctx: ContexteSeance, c: Coefficients): number {
  const m = ctx.poidsKg + n(v.poidsSacKg);
  return (m * n(v.denivelePositifM) * G) / c.skiRendementMontee + c.skiKcalParMinute * n(v.dureeMin);
}

/** (MET − 1) × 1,05 × poids × heures. */
export function coutMet(met: number, v: ValeursSeance, ctx: ContexteSeance, c: Coefficients): number {
  return (met - 1) * c.facteurMet * ctx.poidsKg * (n(v.dureeMin) / 60);
}

/** Keytel (homme), dépense brute en kcal par minute. */
export function keytelKcalParMinute(fc: number, poidsKg: number, ageAns: number): number {
  return (-55.0969 + 0.6309 * fc + 0.1988 * poidsKg + 0.2017 * ageAns) / 4.184;
}

/** Part de la dépense d'une journée sans sport sur la durée de la séance. */
function partRepos(ctx: ContexteSeance, dureeMin: number): number {
  return (ctx.depenseSansSport / 1440) * dureeMin;
}

/**
 * Modèle physique de contrôle du vélo (coût net) : travail contre la pente, le roulement
 * et l'air à vitesse moyenne constante, divisé par le rendement, moins la part de repos.
 */
export function coutVeloPhysique(v: ValeursSeance, ctx: ContexteSeance, c: Coefficients): number {
  const duree = n(v.dureeMin);
  const vitesse = n(v.vitesseKmh) / 3.6; // m/s
  const distance = vitesse * duree * 60; // m
  const m = ctx.poidsKg + c.veloMasseKg;
  const travail =
    m * G * n(v.denivelePositifM) +
    c.veloCrr * m * G * distance +
    0.5 * c.veloDensiteAir * c.veloCdA * vitesse * vitesse * distance; // J
  const brut = travail / c.veloRendement / 4184;
  return brut - partRepos(ctx, duree);
}

/** Vélo : Keytel à partir de la FC moyenne, moins la part de repos ; contrôle par le modèle physique. */
export function coutVelo(v: ValeursSeance, ctx: ContexteSeance, c: Coefficients): CoutSeance {
  const duree = n(v.dureeMin);
  const physique = coutVeloPhysique(v, ctx, c);
  if (!v.fcMoyenne) return { kcal: physique };
  const keytel = keytelKcalParMinute(v.fcMoyenne, ctx.poidsKg, ctx.ageAns) * duree - partRepos(ctx, duree);
  const ecart = physique > 0 ? Math.abs(keytel - physique) / physique : 0;
  return {
    kcal: keytel,
    controle: { modelePhysiqueKcal: physique, ecart, alerte: ecart > c.veloEcartAlerte },
  };
}

export function coutSeance(
  type: TypeSeance,
  v: ValeursSeance,
  ctx: ContexteSeance,
  c: Coefficients,
): CoutSeance {
  let r: CoutSeance;
  switch (type) {
    case 'hometrainer':
      r = { kcal: coutHomeTrainer(v) };
      break;
    case 'rando':
      r = { kcal: coutRando(v, ctx, c) };
      break;
    case 'ski':
      r = { kcal: coutSki(v, ctx, c) };
      break;
    case 'renfo':
      r = { kcal: coutMet(c.metRenforcement, v, ctx, c) };
      break;
    case 'cardio':
      r = { kcal: coutMet(v.intervalles ? c.metCardioIntervalles : c.metCardioEndurance, v, ctx, c) };
      break;
    case 'velo':
      r = coutVelo(v, ctx, c);
      break;
  }
  return { ...r, kcal: Math.max(0, r.kcal) };
}
