import { ajouterJours, type Jour } from './dates';
import { completerPlan, resumeBloc, type Niveaux, type PlanBrut } from './entrainement';
import { ONGLETS_PLAN } from './import-plan';
import { ecrirePaliers } from './paliers';
import { JOURS_SEMAINE, type SeancePlan } from './plan';
import type { ValeursSeance } from './seances';

/**
 * Export du plan d'entraînement, dans le format lu par l'import : on peut le modifier dans Excel puis le réimporter.
 * Les onglets des repas n'y sont pas, et l'import ne remplace que les onglets présents : les menus ne changent pas.
 * L'onglet « Apercu » montre toutes les semaines ; il n'est pas relu.
 */
type Cellule = string | number | null;
const date = (j: Jour) => j.split('-').reverse().join('/');
const ouiNon = (b?: boolean) => (b ? 'oui' : null);

const valeurs = (v: ValeursSeance | undefined, prefixe = ''): Record<string, Cellule | undefined> => ({
  [`${prefixe}duree_min`]: v?.dureeMin,
  [`${prefixe}distance_km`]: v?.distanceKm,
  [`${prefixe}denivele_m`]: v?.denivelePositifM,
  [`${prefixe}sac_kg`]: v?.poidsSacKg,
  [`${prefixe}vitesse_kmh`]: v?.vitesseKmh,
});
const seance = (s: Omit<SeancePlan, 'date'>): Record<string, Cellule | undefined> => ({
  discipline: s.type, travail: s.travail, nom: s.nom, objectif: s.objectif, ...valeurs(s.valeurs), pct_ftp: s.pctFtp,
  paliers: s.paliers?.length ? ecrirePaliers(s.paliers) : undefined, ressenti_prevu: s.ressentiPrevu, dure: ouiNon(s.dure), fixe: ouiNon(s.fixe), detail: s.detail,
});

export function feuillesPlan(plan: PlanBrut, niveaux: Niveaux = {}): { nom: string; entete: string[]; lignes: Cellule[][] }[] {
  const feuille = (nom: string, l: Record<string, Cellule | undefined>[]) => {
    const entete = ONGLETS_PLAN.find((o) => o.nom === nom)!.colonnes.map((c) => c.nom);
    return { nom, entete, lignes: l.map((x) => entete.map((c) => x[c] ?? null)) };
  };
  // Les semaines allégées à la main sont exportées avec leurs valeurs réduites.
  const importees = completerPlan({ ...plan, semaineType: undefined }).seances;
  const complet = completerPlan(plan, niveaux);
  const n = (v?: number): Cellule => v ?? null;
  return [
    feuille('Blocs', plan.blocs.map((b) => ({ bloc: b.nom, debut: date(b.debut), fin: date(b.fin), glucides_g: b.glucidesG, objectif: b.objectif, rando_type: b.typeRando, ...valeurs(b.velo, 'velo_'), ...valeurs(b.rando, 'rando_') }))),
    feuille('Semaines', plan.semaines.map((s) => ({ debut: date(s.debut), charge: s.charge, note: s.note }))),
    feuille('Semaine type', (plan.semaineType ?? []).map((s) => ({ jour: JOURS_SEMAINE[s.jour], suit_bloc: ouiNon(s.suitBloc), ...seance(s) }))),
    feuille('Seances', importees.map((s) => ({ date: date(s.date), ...seance(s) }))),
    {
      nom: 'Apercu',
      entete: ['bloc', 'semaine_du', 'au', 'charge', 'velo_duree_min', 'velo_distance_km', 'velo_denivele_m', 'rando_type', 'rando_duree_min', 'rando_distance_km', 'rando_denivele_m', 'rando_sac_kg'],
      lignes: complet.blocs.flatMap((b) =>
        resumeBloc(complet, b).map(({ lundi, charge, velo: v, rando: r }) => [
          b.nom, date(lundi), date(ajouterJours(lundi, 6)), charge, n(v?.valeurs.dureeMin), n(v?.valeurs.distanceKm), n(v?.valeurs.denivelePositifM),
          r?.type ?? null, n(r?.valeurs.dureeMin), n(r?.valeurs.distanceKm), n(r?.valeurs.denivelePositifM), n(r?.valeurs.poidsSacKg),
        ]),
      ),
    },
  ];
}
