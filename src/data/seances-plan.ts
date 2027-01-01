import type { Jour } from '../core/dates';
import { valeursPrevues } from '../core/paliers';
import { clePlan, type SeancePlan } from '../core/plan';
import { db, enregistrerSeance } from './depot';
import type { PlanEnr, Seance } from './modele';

const PREFIXE = 'plan:';
/** Séance affichée d'après le plan importé, pas encore enregistrée dans la base. */
export const estVirtuelle = (s: Pick<Seance, 'id'>) => s.id.startsWith(PREFIXE);

function depuisPlan(s: SeancePlan): Seance {
  return {
    id: PREFIXE + clePlan(s),
    creeLe: '',
    modifieLe: '',
    jour: s.date,
    type: s.type,
    statut: 'prevue',
    prevu: s.valeurs,
    travail: s.travail,
    nom: s.nom,
    objectif: s.objectif,
    detail: s.detail,
    dure: s.dure,
    fixe: s.fixe,
    ressentiPrevu: s.ressentiPrevu,
    pctFtp: s.pctFtp,
    paliers: s.paliers,
    planCle: clePlan(s),
  };
}

/** Séance « a priori » d'une semaine pas encore validée, avec ses valeurs ajustées et leur raison. */
export const depuisProposition = (s: SeancePlan & { raison?: string }, ftpW?: number): Seance => ({ ...depuisPlan(s), prevu: valeursPrevues(s.valeurs, s, ftpW), raison: s.raison });

/**
 * Séances d'un jour : celles de la base, et celles du plan importé tant que la semaine n'est pas préparée.
 * Une séance du plan déjà faite, déplacée ou supprimée ne réapparaît pas. La puissance manquante du home trainer
 * est déduite des paliers et de la FTP.
 */
export function seancesAffichees(jour: Jour, enregistrees: Seance[], plan: PlanEnr | undefined, semainePreparee: boolean, clesReglees: Set<string>, ftpW?: number): Seance[] {
  const duJour = enregistrees.filter((s) => s.jour === jour && !s.supprime).sort((a, b) => a.creeLe.localeCompare(b.creeLe));
  const duPlan = semainePreparee ? [] : (plan?.seances ?? []).filter((s) => s.date === jour && !clesReglees.has(clePlan(s))).map(depuisPlan);
  return [...duJour, ...duPlan].map((s) => ({ ...s, prevu: valeursPrevues(s.prevu, s, ftpW) }));
}

/** Clés des séances du plan qui ont déjà un enregistrement, même supprimé. */
export async function clesReglees(): Promise<Set<string>> {
  return new Set((await db.seances.toArray()).flatMap((s) => (s.planCle ? [s.planCle] : [])));
}

/** Enregistre une séance modifiée à la main ; une séance encore virtuelle est créée. */
export async function garderSeance(s: Omit<Seance, 'id' | 'creeLe' | 'modifieLe'> & { id?: string; creeLe?: string }) {
  const { id, creeLe, ...reste } = s;
  const nouvelle = !id || id.startsWith(PREFIXE);
  await enregistrerSeance({ ...reste, ...(nouvelle ? {} : { id, creeLe }), modifieMain: true });
}

export async function supprimerSeance(s: Seance) {
  await garderSeance({ ...s, supprime: true } as Seance);
}
