import { additionner } from '../core/aliments';
import { ajouterJours, type Jour } from '../core/dates';
import { bilanDuJour } from '../core/journee';
import { palierGlucides } from '../core/plan';
import { tendance, tendanceAu } from '../core/poids';
import { calculerRecalage, FENETRE_JOURS, recalageDu, type JourRecalage } from '../core/recalage';
import { horodater } from './db';
import * as depot from './depot';
import { db } from './depot';
import type { RecalageEnr } from './modele';
import { lirePlanEnr } from './plan';

export async function recalages(): Promise<RecalageEnr[]> {
  return (await db.recalages.orderBy('date').reverse().toArray()).filter((r) => !r.supprime);
}

/** Vérifie si un recalage est dû et, si oui, l'enregistre (avec une proposition éventuelle). */
export async function verifierRecalage(aujourdhui: Jour): Promise<RecalageEnr | undefined> {
  const [profil, c, pesees, faits, premiere] = await Promise.all([depot.lireProfil(), depot.lireCoefficients(), depot.pesees(), recalages(), db.entrees.orderBy('jour').first()]);
  if (!profil) return undefined;
  const premiereDonnee = [pesees[0]?.dateHeure.slice(0, 10), premiere?.jour].filter(Boolean).sort()[0];
  if (!recalageDu(aujourdhui, faits[0]?.date, premiereDonnee)) return undefined;

  const [cat, plats, plan] = await Promise.all([depot.catalogue(), depot.plats(), lirePlanEnr(db)]);
  const platsParId = new Map(plats.map((p) => [p.id, p]));
  const debut = ajouterJours(aujourdhui, -FENETRE_JOURS);
  const fin = ajouterJours(aujourdhui, -1);
  const jours: JourRecalage[] = [];
  for (let j = debut; j <= fin; j = ajouterJours(j, 1)) {
    const [entrees, seances] = await Promise.all([depot.entreesDuJour(j), depot.seancesDuJour(j)]);
    const confirmees = entrees.filter(depot.estConfirmee);
    const consomme = additionner(confirmees.map((e) => depot.apportEntree(e, cat, platsParId)));
    const b = bilanDuJour(j, profil, pesees, seances, consomme, palierGlucides(c, plan?.blocs, j));
    if (!b) continue;
    jours.push({ jour: j, apportsKcal: confirmees.length ? consomme.kcal : undefined, objectifKcal: b.objectif.kcal, mbKcal: b.mb, seancesKcal: b.coutSeances });
  }
  const points = tendance(pesees, c);
  const r = calculerRecalage(jours, tendanceAu(points, debut), tendanceAu(points, fin), c);
  const enr = horodater<RecalageEnr>({
    date: aujourdhui,
    debut,
    fin,
    joursSaisis: r.joursSaisis,
    variationPrevueKg: r.statut === 'insuffisant' ? undefined : r.variationPrevueKg,
    variationReelleKg: r.statut === 'insuffisant' ? undefined : r.variationReelleKg,
    facteurAvant: c.facteurActivite,
    facteurPropose: r.statut === 'proposition' ? r.facteurPropose : undefined,
    decision: r.statut === 'proposition' ? 'en-attente' : 'sans-objet',
    message: r.message,
  });
  await db.recalages.put(enr);
  return enr;
}

export async function deciderRecalage(r: RecalageEnr, accepte: boolean) {
  if (accepte && r.facteurPropose) {
    const c = await depot.lireCoefficients();
    await depot.enregistrerCoefficients({ ...c, facteurActivite: r.facteurPropose });
  }
  await db.recalages.put(horodater<RecalageEnr>({ ...r, decision: accepte ? 'accepte' : 'ignore' }));
}
