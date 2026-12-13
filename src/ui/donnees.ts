import { additionner } from '../core/aliments';
import type { Jour } from '../core/dates';
import { bilanDuJour, type BilanJour } from '../core/journee';
import { alertesPoids, tendance, type Alerte } from '../core/poids';
import type { Coefficients } from '../core/reglages';
import type { Aliment } from '../data/catalogue';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import type { EntreeRepas, Plat, Profil, Seance } from '../data/modele';

export interface DonneesJour {
  profil?: Profil;
  c: Coefficients;
  cat: Map<string, Aliment>;
  plats: Map<string, Plat>;
  entrees: EntreeRepas[];
  seances: Seance[];
  bilan?: BilanJour;
  alertes: Alerte[];
}

/** Tout ce qu'il faut pour un jour : recalculé dès qu'une donnée change. */
export async function donneesDuJour(jour: Jour): Promise<DonneesJour> {
  const [profil, c, cat, plats, entrees, seances, pesees] = await Promise.all([
    depot.lireProfil(),
    depot.lireCoefficients(),
    depot.catalogue(),
    depot.plats(),
    depot.entreesDuJour(jour),
    depot.seancesDuJour(jour),
    depot.pesees(),
    db.aliments.count(), // abonne la requête aux modifications d'aliments
  ]);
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
  return { profil, c, cat, plats: platsParId, entrees, seances, bilan, alertes };
}
