import { ajouterJours, dansPeriodes, ecartJours, type Jour, type Periode } from './dates';
import type { ObjectifPoids } from './objectif';

const dateFr = (j: Jour) => j.split('-').reverse().join('/');
import type { Coefficients } from './reglages';

export interface Pesee {
  /** Date et heure ISO locales, par exemple 2026-01-05T07:12 */
  dateHeure: string;
  poidsKg: number;
}

export interface PointTendance {
  jour: Jour;
  pesee: number;
  tendance: number;
}

/** Une seule pesée par jour : la première. */
export function peseesRetenues(pesees: Pesee[]): { jour: Jour; poidsKg: number }[] {
  const tri = [...pesees].sort((a, b) => a.dateHeure.localeCompare(b.dateHeure));
  const vus = new Set<Jour>();
  const res: { jour: Jour; poidsKg: number }[] = [];
  for (const p of tri) {
    const jour = p.dateHeure.slice(0, 10);
    if (vus.has(jour)) continue;
    vus.add(jour);
    res.push({ jour, poidsKg: p.poidsKg });
  }
  return res;
}

/** T_n = T_{n−1} + (1 − e^(−Δt/7)) × (pesée_n − T_{n−1}) ; la première pesée initialise. */
export function tendance(pesees: Pesee[], c: Pick<Coefficients, 'constanteTendanceJours'>): PointTendance[] {
  const res: PointTendance[] = [];
  for (const p of peseesRetenues(pesees)) {
    const prec = res[res.length - 1];
    if (!prec) {
      res.push({ jour: p.jour, pesee: p.poidsKg, tendance: p.poidsKg });
      continue;
    }
    const dt = ecartJours(prec.jour, p.jour);
    const alpha = 1 - Math.exp(-dt / c.constanteTendanceJours);
    res.push({ jour: p.jour, pesee: p.poidsKg, tendance: prec.tendance + alpha * (p.poidsKg - prec.tendance) });
  }
  return res;
}

/** Valeur de la tendance à un jour donné : le dernier point connu à cette date. */
export function tendanceAu(points: PointTendance[], jour: Jour): number | undefined {
  let v: number | undefined;
  for (const p of points) {
    if (p.jour > jour) break;
    v = p.tendance;
  }
  return v;
}

/**
 * Rythme observé en kg par semaine : pente de la tendance sur les `fenetre` derniers jours.
 * Indéfini si l'historique couvre moins de la fenêtre.
 */
export function rythme(points: PointTendance[], jour: Jour, fenetre: number): number | undefined {
  if (points.length < 2) return undefined;
  const debut = ajouterJours(jour, -fenetre);
  if (points[0].jour > debut) return undefined;
  const a = tendanceAu(points, debut);
  const b = tendanceAu(points, jour);
  if (a === undefined || b === undefined) return undefined;
  return ((b - a) / fenetre) * 7;
}

/** Date à laquelle la cible serait atteinte au rythme actuel ; indéfinie si l'on ne perd pas. */
export function dateProjetee(tendanceKg: number, cibleKg: number, rythmeKgSem: number | undefined, jour: Jour): Jour | undefined {
  if (tendanceKg <= cibleKg) return jour;
  if (rythmeKgSem === undefined || rythmeKgSem >= 0) return undefined;
  const jours = Math.ceil((tendanceKg - cibleKg) / (-rythmeKgSem / 7));
  return ajouterJours(jour, jours);
}

/**
 * Trajectoire cible jour par jour : du point de départ vers chaque objectif, en ligne droite sur
 * les jours de déficit, plate pendant les périodes de maintien.
 */
export function trajectoireCible(
  depart: { jour: Jour; poidsKg: number },
  objectifs: ObjectifPoids[],
  maintiens: Periode[],
): { jour: Jour; poidsKg: number }[] {
  const res = [{ jour: depart.jour, poidsKg: depart.poidsKg }];
  let jour = depart.jour;
  let poids = depart.poidsKg;
  for (const o of [...objectifs].sort((a, b) => a.date.localeCompare(b.date))) {
    if (o.date <= jour) continue;
    let joursDeficit = 0;
    for (let j = jour; j < o.date; j = ajouterJours(j, 1)) if (!dansPeriodes(j, maintiens)) joursDeficit++;
    const pas = joursDeficit > 0 ? (poids - o.poidsKg) / joursDeficit : 0;
    for (let j = jour; j < o.date; j = ajouterJours(j, 1)) {
      if (!dansPeriodes(j, maintiens)) poids -= pas;
      res.push({ jour: ajouterJours(j, 1), poidsKg: poids });
    }
    poids = o.poidsKg;
    res[res.length - 1].poidsKg = poids;
    jour = o.date;
  }
  return res;
}

export type CodeAlerte = 'objectif-ambitieux' | 'perte-rapide' | 'stagnation' | 'reprise' | 'pesees-absentes';

export interface Alerte {
  code: CodeAlerte;
  message: string;
}

export interface EntreeAlertes {
  jour: Jour;
  points: PointTendance[];
  maintiens: Periode[];
  deficitRequis: number;
  dateAtteignable?: Jour;
}

export function alertesPoids(e: EntreeAlertes, c: Coefficients): Alerte[] {
  const res: Alerte[] = [];
  const enMaintien = dansPeriodes(e.jour, e.maintiens);

  if (e.deficitRequis > c.plafondDeficit) {
    res.push({
      code: 'objectif-ambitieux',
      message:
        'Effort trop important pour cette échéance.' +
        (e.dateAtteignable ? ` Au plafond de ${c.plafondDeficit} kcal par jour, l'objectif serait atteint le ${dateFr(e.dateAtteignable)}.` : ''),
    });
  }

  const r14 = rythme(e.points, e.jour, 14);
  if (r14 !== undefined && -r14 > c.seuilPerteRapideKgSem) {
    res.push({ code: 'perte-rapide', message: 'Perte rapide, risque de perte de muscle : ajouter 200 kcal par jour.' });
  }

  const r21 = rythme(e.points, e.jour, 21);
  let maintienDans21j = false;
  for (let j = ajouterJours(e.jour, -21); j <= e.jour; j = ajouterJours(j, 1)) {
    if (dansPeriodes(j, e.maintiens)) maintienDans21j = true;
  }
  if (r21 !== undefined && !maintienDans21j && -r21 < c.seuilStagnationKgSem) {
    res.push({ code: 'stagnation', message: 'Stagnation : vérifier les saisies, puis retirer 150 kcal par jour.' });
  }

  if (e.points.length > 0) {
    const passe = e.points.filter((p) => p.jour <= e.jour);
    if (passe.length > 0) {
      const plusBas = Math.min(...passe.map((p) => p.tendance));
      const actuelle = passe[passe.length - 1].tendance;
      if (actuelle - plusBas >= c.seuilRepriseKg) {
        res.push({ code: 'reprise', message: 'Reprise : deux semaines au palier de glucides le plus bas du plan.' });
      }
    }
  }

  const derniere = e.points.filter((p) => p.jour <= e.jour).at(-1);
  if (!enMaintien && (!derniere || ecartJours(derniere.jour, e.jour) >= c.joursSansPesee)) {
    res.push({ code: 'pesees-absentes', message: `Pas de pesée depuis ${c.joursSansPesee} jours : pense à te peser demain matin.` });
  }
  return res;
}
