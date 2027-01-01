import { dureePaliers, pctMoyen, type Palier } from './paliers';
import type { TypeTravail } from './plan';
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
  ftpW?: number;
}

/** Ce que l'on sait de l'intensité d'une séance, pour estimer une valeur absente. */
export interface IndicesSeance {
  nom?: string;
  objectif?: string;
  travail?: TypeTravail;
  dure?: boolean;
  pctFtp?: number;
  paliers?: Palier[];
}

export interface CoutSeance {
  kcal: number;
  /** Le coût repose sur une valeur supposée : ce qu'il faut saisir pour être précis. */
  estime?: string;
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

/** Intensité moyenne supposée d'une séance de home trainer, échauffement et récupération compris, en % de la FTP. */
function pctSuppose(s: IndicesSeance): number {
  if (s.travail === 'recuperation') return 50;
  const ftp = /\bftp\b/i.test(`${s.nom ?? ''} ${s.objectif ?? ''}`);
  return s.dure || ftp || s.travail === 'seuil' || s.travail === 'intervalles' ? 75 : 65;
}

/**
 * Une séance dont il manque la puissance, la vitesse ou le parcours compterait zéro : la valeur absente est supposée
 * à partir de la durée, avec une allure modérée. Rien n'est enregistré, et une valeur saisie est toujours prioritaire.
 */
export function completerValeurs(type: TypeSeance, v: ValeursSeance, ctx: ContexteSeance, c: Coefficients, s: IndicesSeance = {}): { valeurs: ValeursSeance; estime?: string } {
  const r = { ...v };
  let estime: string | undefined;
  if (type === 'hometrainer') {
    if (s.paliers?.length) r.dureeMin ??= dureePaliers(s.paliers);
    if (r.puissanceW === undefined && r.dureeMin) {
      const pct = s.paliers?.length ? pctMoyen(s.paliers) : s.pctFtp;
      r.puissanceW = ((pct ?? pctSuppose(s)) / 100) * (ctx.ftpW ?? c.ftpEstimeeWKg * ctx.poidsKg);
      if (!pct || !ctx.ftpW) estime = ctx.ftpW ? 'la puissance moyenne' : 'la puissance moyenne, ou ta FTP dans les réglages';
    }
  } else if (type === 'velo') {
    if (r.vitesseKmh === undefined && r.distanceKm && r.dureeMin) r.vitesseKmh = r.distanceKm / (r.dureeMin / 60);
    else if (r.vitesseKmh && r.distanceKm && r.dureeMin === undefined) r.dureeMin = (r.distanceKm / r.vitesseKmh) * 60;
    else if (r.vitesseKmh === undefined && !r.fcMoyenne && (r.dureeMin || r.distanceKm)) {
      r.vitesseKmh = 20;
      r.dureeMin ??= (r.distanceKm! / 20) * 60;
      estime = 'la vitesse moyenne';
    }
  } else if (type === 'rando' && r.dureeMin && r.distanceKm === undefined && r.denivelePositifM === undefined) {
    r.distanceKm = (3 * r.dureeMin) / 60;
    r.denivelePositifM = (150 * r.dureeMin) / 60;
    estime = 'la distance et le dénivelé';
  } else if (type === 'ski' && r.dureeMin && r.denivelePositifM === undefined) {
    r.denivelePositifM = (250 * r.dureeMin) / 60;
    estime = 'le dénivelé';
  }
  return { valeurs: r, estime };
}

/** Vrai si rien ne permet d'estimer la dépense : la séance compterait zéro. */
export const sansDuree = (type: TypeSeance, v: ValeursSeance, s: IndicesSeance = {}) => !v.dureeMin && !v.distanceKm && !v.denivelePositifM && !(type === 'hometrainer' && s.paliers?.length);

export function coutSeance(
  type: TypeSeance,
  saisies: ValeursSeance,
  ctx: ContexteSeance,
  c: Coefficients,
  indices?: IndicesSeance,
): CoutSeance {
  const { valeurs: v, estime } = completerValeurs(type, saisies, ctx, c, indices);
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
  return { ...r, kcal: Math.max(0, r.kcal), ...(estime ? { estime } : {}) };
}
