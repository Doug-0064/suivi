import { quantiteEnGrammes, type TypeUnite } from '../core/aliments';
import { jourLocal } from '../core/dates';
import type { Aliment } from './catalogue';
import { horodater, maintenant } from './db';
import { db } from './depot';
import { lignesVue } from './lignes';
import type { EntreeRepas, FrigoEnr, Plat } from './modele';

/** Contenu du frigo : ce qui a été compté, moins ce qui a été mangé depuis. */
export interface ArticleFrigo {
  enr: FrigoEnr;
  aliment: Aliment;
  /** Grammes restants ; undefined = quantité non précisée. */
  resteG?: number;
}

function grammes(q: number, type: TypeUnite, a: Aliment): number {
  try {
    return quantiteEnGrammes(q, type, a);
  } catch {
    return 0;
  }
}

/** Calcul pur : le reste se déduit des repas notés, donc corriger le journal corrige aussi le frigo. */
export function resteFrigo(enrs: FrigoEnr[], entrees: EntreeRepas[], cat: Map<string, Aliment>, plats: Map<string, Plat>, menusType?: Set<string>): ArticleFrigo[] {
  const comptes = enrs.filter((f) => !f.supprime && cat.has(f.id));
  const debut = comptes.filter((f) => f.quantite !== undefined).map((f) => f.compteLe).sort()[0];
  const mangees = debut ? lignesVue(entrees.filter((e) => !e.supprime && e.confirme !== false && !!e.confirmeLe && e.confirmeLe >= debut), cat, plats, menusType) : [];
  return comptes.flatMap((enr): ArticleFrigo[] => {
    const aliment = cat.get(enr.id)!;
    if (enr.quantite === undefined) return [{ enr, aliment }];
    const pris = mangees
      // Un repas d'un jour passé, rattrapé après coup, a été mangé avant le comptage.
      .filter((l) => l.alimentId === enr.id && l.entree.confirmeLe! >= enr.compteLe && l.entree.jour >= jourLocal(new Date(enr.compteLe)))
      .reduce((s, l) => s + grammes(l.quantite, l.type, aliment), 0);
    const resteG = grammes(enr.quantite, enr.type, aliment) - pris;
    return resteG > 1 ? [{ enr, aliment, resteG }] : [];
  });
}

export const versMapFrigo = (l: ArticleFrigo[]) => new Map(l.map((x) => [x.aliment.id, x.resteG]));

/** Ajoute un ingrédient, ou refait son comptage. */
export async function mettreAuFrigo(alimentId: string, quantite?: number, type: TypeUnite = 'g') {
  const ancien = await db.frigo.get(alimentId);
  await db.frigo.put(horodater<FrigoEnr>({ id: alimentId, creeLe: ancien?.creeLe, quantite, type, compteLe: maintenant() }));
}

export async function retirerDuFrigo(alimentId: string) {
  const e = await db.frigo.get(alimentId);
  if (e) await db.frigo.put({ ...e, supprime: true, modifieLe: maintenant() });
}

export async function viderFrigo() {
  const t = maintenant();
  await db.frigo.bulkPut((await db.frigo.toArray()).filter((e) => !e.supprime).map((e) => ({ ...e, supprime: true, modifieLe: t })));
}
