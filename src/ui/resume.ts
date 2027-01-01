import { age, type Jour } from '../core/dates';
import { depenseSansSport, metabolismeBase } from '../core/energie';
import { tendance, tendanceAu, type Pesee } from '../core/poids';
import type { Coefficients } from '../core/reglages';
import type { ContexteSeance, ValeursSeance } from '../core/seances';
import type { Profil } from '../data/modele';

/** « 2 h 30 », « 45 min ». */
export function duree(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}` : `${m} min`;
}

const nb = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR');

/** Résumé lisible des valeurs d'une séance. */
export function resumeValeurs(v: ValeursSeance | undefined): string {
  if (!v) return '';
  const p: string[] = [];
  if (v.dureeMin) p.push(duree(v.dureeMin));
  if (v.distanceKm) p.push(`${nb(v.distanceKm)} km`);
  if (v.denivelePositifM) p.push(`${nb(v.denivelePositifM)} m D+`);
  if (v.poidsSacKg) p.push(`sac ${nb(v.poidsSacKg)} kg`);
  if (v.vitesseKmh) p.push(`${nb(v.vitesseKmh)} km/h`);
  if (v.puissanceW) p.push(`${Math.round(v.puissanceW)} W`);
  if (v.fcMoyenne) p.push(`FC ${Math.round(v.fcMoyenne)}`);
  if (v.intervalles) p.push('intervalles');
  return p.join(' · ');
}

/** Contexte de calcul du coût d'une séance à une date (poids de tendance). */
export function contexteSeance(profil: Profil | undefined, pesees: Pesee[], c: Coefficients, jour: Jour): ContexteSeance | undefined {
  if (!profil) return undefined;
  const points = tendance(pesees, c);
  const poids = tendanceAu(points, jour) ?? points[0]?.tendance;
  if (poids === undefined) return undefined;
  const ageAns = age(profil.naissance, jour);
  return { poidsKg: poids, ageAns, depenseSansSport: depenseSansSport(metabolismeBase(poids, profil.tailleCm, ageAns), c), ftpW: profil.ftpW };
}
