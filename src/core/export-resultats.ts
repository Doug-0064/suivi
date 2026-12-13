import { ajouterJours, lundiDe, type Jour } from './dates';
import type { StatutSeance } from './journee';
import { LIBELLES_TRAVAIL, type TypeTravail } from './plan';
import { tendance, tendanceAu, type Pesee } from './poids';
import type { Coefficients } from './reglages';
import type { TypeSeance, ValeursSeance } from './seances';

/**
 * Export des résultats, pour faire réviser le plan (par exemple par Claude) puis le réimporter.
 * Le fichier reste sur le téléphone : c'est l'utilisateur qui choisit de le partager.
 */

type Cellule = string | number | null;
export interface FeuilleResultats {
  nom: string;
  entete: string[];
  lignes: Cellule[][];
}

export interface SeanceExport {
  jour: Jour;
  type: TypeSeance;
  statut: StatutSeance;
  nom?: string;
  travail?: TypeTravail;
  objectif?: string;
  prevu: ValeursSeance;
  reel?: ValeursSeance;
  ressenti?: number;
  ressentiPrevu?: number;
  raison?: string;
  coutKcal?: number;
}

const STATUTS: Record<StatutSeance, string> = { prevue: 'prévue', faite: 'faite', annulee: 'annulée' };
const v = (x: number | undefined) => (x === undefined ? null : Math.round(x * 10) / 10);
const date = (j: Jour) => j.split('-').reverse().join('/');

export function feuillesResultats(d: {
  seances: SeanceExport[];
  planParJour?: Map<string, ValeursSeance>;
  bilans: { jour: Jour; sommeil?: number; forme?: number; douleur?: boolean; localisation?: string; fcReveil?: number }[];
  pesees: Pesee[];
  semaines: { debut: Jour; charge: string; signaux: string[]; raisons: string[] }[];
  objectifs: { nom: string; debut: Jour; fin: Jour; discipline: string; cible: ValeursSeance }[];
  c: Coefficients;
}): FeuilleResultats[] {
  const seances = [...d.seances].sort((a, b) => a.jour.localeCompare(b.jour));
  const points = tendance(d.pesees, d.c);
  const semainesPoids: Cellule[][] = [];
  if (points.length) {
    for (let l = lundiDe(points[0].jour); l <= points[points.length - 1].jour; l = ajouterJours(l, 7)) {
      const t = tendanceAu(points, ajouterJours(l, 6));
      const n = points.filter((p) => p.jour >= l && p.jour <= ajouterJours(l, 6)).length;
      semainesPoids.push([date(l), v(t), n]);
    }
  }
  return [
    {
      nom: 'Seances',
      entete: ['date', 'discipline', 'travail', 'nom', 'objectif', 'statut', 'duree_plan_min', 'duree_prevue_min', 'duree_reelle_min', 'distance_plan_km', 'distance_prevue_km', 'distance_reelle_km', 'denivele_plan_m', 'denivele_prevu_m', 'denivele_reel_m', 'sac_prevu_kg', 'sac_reel_kg', 'vitesse_reelle_kmh', 'fc_moyenne', 'puissance_w', 'ressenti_prevu', 'ressenti', 'cout_kcal', 'raison_ajustement'],
      lignes: seances.map((s) => {
        const plan = d.planParJour?.get(`${s.jour}|${s.type}`);
        const r = s.statut === 'faite' ? { ...s.prevu, ...s.reel } : undefined;
        return [
          date(s.jour), s.type, s.travail ? LIBELLES_TRAVAIL[s.travail].toLowerCase() : null, s.nom ?? null, s.objectif ?? null, STATUTS[s.statut],
          v(plan?.dureeMin), v(s.prevu.dureeMin), v(r?.dureeMin),
          v(plan?.distanceKm), v(s.prevu.distanceKm), v(r?.distanceKm),
          v(plan?.denivelePositifM), v(s.prevu.denivelePositifM), v(r?.denivelePositifM),
          v(s.prevu.poidsSacKg), v(r?.poidsSacKg), v(r?.vitesseKmh), v(r?.fcMoyenne), v(r?.puissanceW),
          s.ressentiPrevu ?? null, s.ressenti ?? null, v(s.coutKcal), s.raison ?? null,
        ];
      }),
    },
    {
      nom: 'Semaines',
      entete: ['debut', 'charge', 'signes_de_fatigue', 'raisons'],
      lignes: [...d.semaines].sort((a, b) => a.debut.localeCompare(b.debut)).map((s) => [date(s.debut), s.charge, s.signaux.join(' ; ') || null, s.raisons.join(' ') || null]),
    },
    {
      nom: 'Bilans',
      entete: ['date', 'sommeil', 'forme', 'fc_reveil', 'douleur', 'localisation'],
      lignes: [...d.bilans].sort((a, b) => a.jour.localeCompare(b.jour)).map((b) => [date(b.jour), b.sommeil ?? null, b.forme ?? null, b.fcReveil ?? null, b.douleur === undefined ? null : b.douleur ? 'oui' : 'non', b.localisation ?? null]),
    },
    { nom: 'Poids', entete: ['semaine', 'tendance_fin_de_semaine_kg', 'pesees'], lignes: semainesPoids },
    {
      nom: 'Objectifs sportifs',
      entete: ['nom', 'debut', 'fin', 'discipline', 'duree_min', 'distance_km', 'denivele_m', 'sac_kg'],
      lignes: d.objectifs.map((o) => [o.nom, date(o.debut), date(o.fin), o.discipline, v(o.cible.dureeMin), v(o.cible.distanceKm), v(o.cible.denivelePositifM), v(o.cible.poidsSacKg)]),
    },
  ];
}
