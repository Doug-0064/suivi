import { additionner, MACROS_ZERO } from '../core/aliments';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { bilanDuJour, type BilanJour } from '../core/journee';
import type { Macros } from '../core/objectif';
import { palierGlucides, type BlocPlan } from '../core/plan';
import { alertesPoids, tendance, type Alerte } from '../core/poids';
import type { Coefficients } from '../core/reglages';
import type { Aliment } from '../data/catalogue';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import { lignesVue, type LigneVue } from '../data/lignes';
import type { BilanJourEnr, EntreeRepas, MenuProposeEnr, PlanEnr, Plat, Profil, Seance } from '../data/modele';
import { ID_PLAN } from '../data/plan';
import { clesReglees, seancesAffichees } from '../data/seances-plan';

export interface DonneesJour {
  jour: Jour;
  passe: boolean;
  futur: boolean;
  profil?: Profil;
  c: Coefficients;
  cat: Map<string, Aliment>;
  plats: Map<string, Plat>;
  entrees: EntreeRepas[];
  /** Une ligne par aliment, menus dépliés. */
  lignes: LigneVue[];
  /** Séances enregistrées, et séances du plan tant que la semaine n'est pas préparée. */
  seances: Seance[];
  bilan?: BilanJour;
  /** Total des lignes prévues et pas encore mangées. */
  prevu: Macros;
  alertes: Alerte[];
  plan?: PlanEnr;
  bloc?: BlocPlan;
  bilanJour?: BilanJourEnr;
  menus: MenuProposeEnr[];
}

/** Tout ce qu'il faut pour un jour : recalculé dès qu'une donnée change. */
export async function donneesDuJour(jour: Jour, aujourdhui: Jour = jourLocal()): Promise<DonneesJour> {
  const [profil, c0, cat, plats, entrees, enregistrees, pesees, plan, bilanJour, semaine, cles, menus] = await Promise.all([
    depot.lireProfil(),
    depot.lireCoefficients(),
    depot.catalogue(),
    depot.platsParId(),
    depot.entreesDuJour(jour),
    depot.seancesDuJour(jour),
    depot.pesees(),
    lirePlan(),
    depot.bilanDuJourEnr(jour),
    db.semaines.get(lundiDe(jour)),
    clesReglees(),
    db.menusProposes.where('jour').equals(jour).toArray(),
  ]);
  const passe = jour < aujourdhui;
  const c = palierGlucides(c0, plan?.blocs, jour);
  const menusType = depot.idsMenusType(plan);
  const seances = seancesAffichees(jour, enregistrees, plan, !!semaine && !semaine.supprime, cles, profil?.ftpW);
  const consomme = additionner(entrees.filter(depot.estConfirmee).map((e) => depot.apportEntree(e, cat, plats)));
  // Jour passé : une séance restée « prévue » n'a pas été faite, elle ne compte pas dans l'objectif.
  const pourCalcul = passe ? seances.map((s) => (s.statut === 'prevue' ? { ...s, statut: 'annulee' as const } : s)) : seances;
  const bilan = profil ? bilanDuJour(jour, profil, pesees, pourCalcul, consomme, c) : undefined;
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
  const lignes = lignesVue(entrees, cat, plats, menusType);
  return {
    jour, passe, futur: jour > aujourdhui, profil, c, cat, plats, entrees, lignes, seances, bilan, alertes, plan, bloc, bilanJour,
    prevu: additionner(lignes.filter((l) => !l.confirme).map((l) => l.apport)),
    menus: menus.filter((m) => !m.supprime && !m.annule && !m.refuse),
  };
}

export async function lirePlan(): Promise<PlanEnr | undefined> {
  const p = await db.plan.get(ID_PLAN);
  return p && !p.supprime ? p : undefined;
}

export interface JourSemaineVue {
  jour: string;
  seances: Seance[];
  objectifKcal?: number;
  /** Repas qui ont au moins une ligne prévue ou mangée. */
  repas: number;
}

/** Les sept jours d'une semaine, avec l'objectif calorique de chaque jour. */
export async function donneesSemaine(lundi: string, aujourdhui: Jour = jourLocal()) {
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));
  const fin = jours[6];
  const [profil, c0, pesees, plan, seances, semaine, cles, entrees] = await Promise.all([
    depot.lireProfil(),
    depot.lireCoefficients(),
    depot.pesees(),
    lirePlan(),
    db.seances.where('jour').between(lundi, fin, true, true).toArray(),
    db.semaines.get(lundi),
    clesReglees(),
    db.entrees.where('jour').between(lundi, fin, true, true).toArray(),
  ]);
  const prepa = semaine && !semaine.supprime ? semaine : undefined;
  const vue: JourSemaineVue[] = jours.map((jour) => {
    const s = seancesAffichees(jour, seances, plan, !!prepa, cles, profil?.ftpW);
    const c = palierGlucides(c0, plan?.blocs, jour);
    const b = profil ? bilanDuJour(jour, profil, pesees, jour < aujourdhui ? s.filter((x) => x.statut === 'faite') : s, MACROS_ZERO, c) : undefined;
    return { jour, seances: s, objectifKcal: b?.objectif.kcal, repas: new Set(entrees.filter((e) => e.jour === jour && !e.supprime).map((e) => e.repas)).size };
  });
  return { profil, c: c0, pesees, plan, semaine: prepa, jours: vue, semainePlan: plan?.semaines.find((x) => x.debut === lundi) };
}
