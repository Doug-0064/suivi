import { age, type Jour, type Periode } from './dates';
import { depenseSansSport, metabolismeBase } from './energie';
import { calculerDeficit, objectifDuJour, repartirMacros, restant, type CalculDeficit, type Macros, type ObjectifPoids } from './objectif';
import { tendance, tendanceAu, type Pesee } from './poids';
import type { Coefficients } from './reglages';
import { completerValeurs, coutSeance, type CoutSeance, type IndicesSeance, type TypeSeance, type ValeursSeance } from './seances';

export type StatutSeance = 'prevue' | 'faite' | 'annulee';

export interface SeanceDuJour extends IndicesSeance {
  type: TypeSeance;
  statut: StatutSeance;
  prevu: ValeursSeance;
  reel?: ValeursSeance;
}

/** Séance intense : marquée dure, en intervalles ou au seuil, ou qui dépense beaucoup. Une séance annulée ne compte pas. */
export function estIntense(s: Pick<SeanceDuJour, 'statut' | 'travail' | 'dure'>, coutKcal: number, c: Pick<Coefficients, 'seuilSeanceIntenseKcal'>): boolean {
  return s.statut !== 'annulee' && (!!s.dure || s.travail === 'intervalles' || s.travail === 'seuil' || coutKcal >= c.seuilSeanceIntenseKcal);
}

export interface ProfilCalcul {
  tailleCm: number;
  naissance: Jour;
  objectifs: ObjectifPoids[];
  maintiens: Periode[];
  ftpW?: number;
}

export interface BilanJour {
  tendanceKg: number;
  mb: number;
  depenseSansSport: number;
  coutsSeances: CoutSeance[];
  coutSeances: number;
  dureeSeancesMin: number;
  /** Au moins une activité intense ce jour-là : plus de protéines. */
  intense: boolean;
  deficit: CalculDeficit;
  objectif: Macros;
  consomme: Macros;
  restant: Macros;
}

/** Valeurs retenues : une séance faite remplace son coût prévu par son coût réel ; annulée = 0. */
export function valeursRetenues(s: SeanceDuJour): ValeursSeance | undefined {
  if (s.statut === 'annulee') return undefined;
  if (s.statut === 'faite') return { ...s.prevu, ...s.reel };
  return s.prevu;
}

export function bilanDuJour(
  jour: Jour,
  profil: ProfilCalcul,
  pesees: Pesee[],
  seances: SeanceDuJour[],
  consomme: Macros,
  c: Coefficients,
): BilanJour | undefined {
  const points = tendance(pesees, c);
  const tendanceKg = tendanceAu(points, jour) ?? points[0]?.tendance;
  if (tendanceKg === undefined) return undefined;
  const ageAns = age(profil.naissance, jour);
  const mb = metabolismeBase(tendanceKg, profil.tailleCm, ageAns);
  const dss = depenseSansSport(mb, c);
  const ctx = { poidsKg: tendanceKg, ageAns, depenseSansSport: dss, ftpW: profil.ftpW };
  const coutsSeances: CoutSeance[] = [];
  let dureeSeancesMin = 0;
  for (const s of seances) {
    const v = valeursRetenues(s);
    if (!v) {
      coutsSeances.push({ kcal: 0 });
      continue;
    }
    coutsSeances.push(coutSeance(s.type, v, ctx, c, s));
    dureeSeancesMin += completerValeurs(s.type, v, ctx, c, s).valeurs.dureeMin ?? 0;
  }
  const intense = seances.some((s, i) => estIntense(s, coutsSeances[i].kcal, c));
  const coutTotal = coutsSeances.reduce((t, x) => t + x.kcal, 0);
  const deficit = calculerDeficit(jour, tendanceKg, profil.objectifs, profil.maintiens, c);
  const kcal = objectifDuJour(mb, dss, coutTotal, deficit.applique);
  const objectif = repartirMacros(kcal, dureeSeancesMin, c, intense);
  return {
    tendanceKg,
    mb,
    depenseSansSport: dss,
    coutsSeances,
    coutSeances: coutTotal,
    dureeSeancesMin,
    intense,
    deficit,
    objectif,
    consomme,
    restant: restant(objectif, consomme),
  };
}
