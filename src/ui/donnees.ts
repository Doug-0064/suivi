import { additionner } from '../core/aliments';
import type { Jour } from '../core/dates';
import { bilanDuJour, type BilanJour } from '../core/journee';
import { alertesPoids, tendance, type Alerte } from '../core/poids';
import type { Coefficients } from '../core/reglages';
import type { Aliment } from '../data/catalogue';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import type { BilanJourEnr, EntreeRepas, PlanEnr, Plat, Profil, Seance } from '../data/modele';
import { ajouterJours } from '../core/dates';
import { MACROS_ZERO } from '../core/aliments';
import { palierGlucides, type BlocPlan } from '../core/plan';
import { ID_PLAN } from '../data/plan';

export interface DonneesJour {
  profil?: Profil;
  c: Coefficients;
  cat: Map<string, Aliment>;
  plats: Map<string, Plat>;
  entrees: EntreeRepas[];
  seances: Seance[];
  bilan?: BilanJour;
  alertes: Alerte[];
  plan?: PlanEnr;
  bloc?: BlocPlan;
  bilanJour?: BilanJourEnr;
}

/** Tout ce qu'il faut pour un jour : recalculé dès qu'une donnée change. */
export async function donneesDuJour(jour: Jour): Promise<DonneesJour> {
  const [profil, c0, cat, plats, entrees, seances, pesees, plan, bilanJour] = await Promise.all([
    depot.lireProfil(),
    depot.lireCoefficients(),
    depot.catalogue(),
    depot.plats(),
    depot.entreesDuJour(jour),
    depot.seancesDuJour(jour),
    depot.pesees(),
    lirePlan(),
    depot.bilanDuJourEnr(jour),
    db.aliments.count(), // abonne la requête aux modifications d'aliments
  ]);
  const c = palierGlucides(c0, plan?.blocs, jour);
  const platsParId = new Map(plats.map((p) => [p.id, p]));
  const consomme = additionner(entrees.filter(depot.estConfirmee).map((e) => depot.apportEntree(e, cat, platsParId)));
  const bilan = profil ? bilanDuJour(jour, profil, pesees, seances, consomme, c) : undefined;
  const alertes =
    profil && bilan
      ? alertesPoids(
          {
            jour,
            points: tendance(pesees, c),
            maintiens: profil.maintiens,
            deficitRequis: bilan.deficit.requis,
            dateAtteignable: bilan.deficit.dateAtteignable,
          },
          c,
        )
      : [];
  const bloc = plan?.blocs.find((b) => jour >= b.debut && jour <= b.fin);
  return { profil, c, cat, plats: platsParId, entrees, seances, bilan, alertes, plan, bloc, bilanJour };
}

export async function lirePlan(): Promise<PlanEnr | undefined> {
  const p = await db.plan.get(ID_PLAN);
  return p && !p.supprime ? p : undefined;
}

export interface JourSemaineVue {
  jour: string;
  seances: Seance[];
  /** Séances du plan importé, tant que la semaine n'est pas préparée. */
  duPlan: PlanEnr['seances'];
  objectifKcal?: number;
}

/** Les sept jours d'une semaine, avec l'objectif calorique de chaque jour. */
export async function donneesSemaine(lundi: string) {
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));
  const fin = jours[6];
  const [profil, c0, pesees, plan, seances, semaine] = await Promise.all([
    depot.lireProfil(),
    depot.lireCoefficients(),
    depot.pesees(),
    lirePlan(),
    db.seances.where('jour').between(lundi, fin, true, true).toArray(),
    db.semaines.get(lundi),
  ]);
  const prepa = semaine && !semaine.supprime ? semaine : undefined;
  const vue: JourSemaineVue[] = jours.map((jour) => {
    const s = seances.filter((x) => x.jour === jour && !x.supprime).sort((a, b) => a.creeLe.localeCompare(b.creeLe));
    const duPlan = prepa ? [] : (plan?.seances ?? []).filter((x) => x.date === jour);
    const c = palierGlucides(c0, plan?.blocs, jour);
    const pourCalcul = [...s, ...duPlan.map((x) => ({ type: x.type, statut: 'prevue' as const, prevu: x.valeurs }))];
    const b = profil ? bilanDuJour(jour, profil, pesees, pourCalcul, MACROS_ZERO, c) : undefined;
    return { jour, seances: s, duPlan, objectifKcal: b?.objectif.kcal };
  });
  return { profil, c: c0, pesees, plan, semaine: prepa, jours: vue, semainePlan: plan?.semaines.find((x) => x.debut === lundi) };
}
