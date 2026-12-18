/**
 * Plan d'entraînement FICTIF pour les tests : aucune valeur réelle de l'utilisateur.
 * Semaines du 2 au 29 mars 2026 (le 2 mars 2026 est un lundi).
 */
import type { Lignes } from '../src/core/tableur';

export const BLOCS: Lignes = [
  ['bloc', 'debut', 'fin', 'glucides_g', 'objectif'],
  ['B1', '02/03/2026', '15/03/2026', 150, 'foncier'],
  ['B2', '16/03/2026', '29/03/2026', 170, 'montée'],
];

export const SEMAINES: Lignes = [
  ['debut', 'charge', 'note'],
  ['02/03/2026', 'dure', null],
  ['09/03/2026', 'dure', null],
  ['16/03/2026', 'allegee', 'récupération'],
  ['23/03/2026', 'dure', null],
];

const S = ['date', 'discipline', 'travail', 'nom', 'objectif', 'duree_min', 'distance_km', 'denivele_m', 'sac_kg', 'vitesse_kmh', 'pct_ftp', 'ressenti_prevu', 'dure', 'fixe', 'detail'];
/** Cinq séances par semaine : renfo, home trainer, cardio, vélo et rando le week-end. */
export function seancesSemaine(lundi: string, k: number): Lignes {
  const [j, m, a] = lundi.split('/').map(Number);
  const d = (n: number) => `${String(j + n).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`;
  return [
    [d(0), 'renfo', 'force', 'Renfo haut du corps', null, 45, null, null, null, null, null, 5, 'non', null, 'circuit'],
    [d(1), 'hometrainer', 'endurance', 'HT endurance', null, 60 + 5 * k, null, null, null, null, 65, 4, null, null, '10 min échauffement'],
    [d(3), 'cardio', 'intervalles', 'Cardio intervalles', null, 30, null, null, null, null, null, 7, 'oui', null, null],
    [d(5), 'velo', 'endurance', 'Gravel endurance', 'foncier', 75 + 15 * k, null, 400, null, 22, null, 4, null, null, 'zone 2'],
    [d(6), 'rando', 'endurance', 'Rando', 'foncier', 180, 10 + k, 500 + 100 * k, 6, null, null, 5, null, null, null],
  ];
}
export const SEANCES: Lignes = [S, ...seancesSemaine('02/03/2026', 0), ...seancesSemaine('09/03/2026', 1), ...seancesSemaine('16/03/2026', 2), ...seancesSemaine('23/03/2026', 3)];

export const ALIMENTS: Lignes = [
  ['nom', 'kcal', 'proteines', 'lipides', 'glucides_nets', 'fibres', 'unite_defaut', 'poids_unitaire_g', 'libelle_unite', 'favori'],
  ['Pain de seigle fictif', 220, 6, 1.5, 42, 6, 'u', 40, 'tranche', 'non'],
];

export const PLATS: Lignes = [
  ['plat', 'repas', 'aliment', 'code_ciqual', 'quantite', 'unite'],
  ['Tartines fictives', 'petit-dejeuner', 'Pain de seigle fictif', null, 2, 'u'],
  ['Tartines fictives', null, 'Beurre doux', 16400, 10, 'g'],
  ['Omelette fictive', 'diner', 'Oeuf cru', null, 3, 'u'],
];

export const MENUS: Lignes = [
  ['jour', 'repas', 'plat', 'echelle'],
  ['lun', 'petit-dejeuner', 'Tartines fictives', 1],
  ['lun', 'diner', 'Omelette fictive', 1.5],
];

export const PLAFONDS: Lignes = [
  ['aliment', 'code_ciqual', 'quantite_semaine', 'unite'],
  ['Oeuf cru', null, 10, 'u'],
];

export function classeurFictif(): Map<string, Lignes> {
  return new Map<string, Lignes>([
    ['Blocs', BLOCS],
    ['Semaines', SEMAINES],
    ['Seances', SEANCES],
    ['Plafonds', PLAFONDS],
    ['Plats', PLATS],
    ['Menus type', MENUS],
    ['Aliments', ALIMENTS],
  ]);
}
