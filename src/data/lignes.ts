import { apportPour, MACROS_ZERO } from '../core/aliments';
import type { Macros } from '../core/objectif';
import { estMenu, idAlimentPlat, type Aliment } from './catalogue';
import { horodater, maintenant } from './db';
import { apportEntree, db, estConfirmee } from './depot';
import type { Jour } from '../core/dates';
import type { EntreeRepas, Plat, Repas } from './modele';

/**
 * Lignes affichées d'un repas : chaque aliment séparément. Un menu enregistré (V2) est déplié en ses aliments
 * à l'affichage ; il n'est réécrit en lignes séparées que si on modifie l'une d'elles, sans changer les totaux.
 */
export interface LigneVue {
  cle: string;
  entree: EntreeRepas;
  /** Position dans le menu quand la ligne vient d'un menu déplié. */
  index?: number;
  alimentId?: string;
  nom: string;
  quantite: number;
  type: 'g' | 'u';
  confirme: boolean;
  apport: Macros;
}

const nomDe = (id: string, cat: Map<string, Aliment>) => {
  const a = cat.get(id);
  return a ? (a.source === 'plat' ? `🍲 ${a.nom}` : a.nom) : 'Aliment inconnu';
};

function apport(alimentId: string, quantite: number, type: 'g' | 'u', cat: Map<string, Aliment>): Macros {
  const a = cat.get(alimentId);
  try {
    return a ? apportPour(quantite, type, a) : MACROS_ZERO;
  } catch {
    return MACROS_ZERO;
  }
}

export function lignesVue(entrees: EntreeRepas[], cat: Map<string, Aliment>, plats: Map<string, Plat>, menusType?: Set<string>): LigneVue[] {
  return entrees.flatMap((e): LigneVue[] => {
    const confirme = estConfirmee(e);
    if (e.alimentId) {
      return [{ cle: e.id, entree: e, alimentId: e.alimentId, nom: nomDe(e.alimentId, cat), quantite: e.quantite, type: e.type, confirme, apport: apport(e.alimentId, e.quantite, e.type, cat) }];
    }
    const p = e.platId ? plats.get(e.platId) : undefined;
    if (!p) return [{ cle: e.id, entree: e, nom: 'Plat introuvable', quantite: e.quantite, type: e.type, confirme, apport: MACROS_ZERO }];
    if (!estMenu(p, menusType)) {
      const id = idAlimentPlat(p.id);
      return [{ cle: e.id, entree: e, alimentId: id, nom: nomDe(id, cat), quantite: e.quantite, type: 'u', confirme, apport: apportEntree(e, cat, plats) }];
    }
    return p.lignes.map((l, index) => {
      const quantite = l.quantite * e.quantite;
      return { cle: `${e.id}#${index}`, entree: e, index, alimentId: l.alimentId, nom: nomDe(l.alimentId, cat), quantite, type: l.type, confirme, apport: apport(l.alimentId, quantite, l.type, cat) };
    });
  });
}

/** Lignes séparées équivalentes à un menu, dans le même ordre. */
export function eclater(e: EntreeRepas, p: Plat): EntreeRepas[] {
  const t0 = Date.parse(e.creeLe);
  return p.lignes.map((l, i) => {
    const { platId: _plat, id: _id, ...reste } = e;
    return horodater<EntreeRepas>({ ...reste, creeLe: new Date(t0 + i).toISOString(), alimentId: l.alimentId, quantite: l.quantite * e.quantite, type: l.type });
  });
}

/** L'entrée qui correspond à une seule ligne ; déplie le menu dans la base si besoin. */
async function isoler(v: LigneVue): Promise<EntreeRepas | undefined> {
  const e = await db.entrees.get(v.entree.id);
  if (!e || e.supprime) return undefined;
  if (v.index !== undefined && e.platId) {
    const p = await db.plats.get(e.platId);
    if (!p) return undefined;
    const lignes = eclater(e, p);
    await db.entrees.put({ ...e, supprime: true, modifieLe: maintenant() });
    await db.entrees.bulkPut(lignes);
    return lignes[v.index];
  }
  return e;
}

const transaction = <T>(f: () => Promise<T>) => db.transaction('rw', db.entrees, db.plats, f);

/** Change la quantité, l'aliment ou l'état d'une seule ligne. */
export function modifierLigne(v: LigneVue, champs: Partial<Pick<EntreeRepas, 'alimentId' | 'quantite' | 'type' | 'confirme'>>): Promise<void> {
  return transaction(async () => {
    const e = await isoler(v);
    if (!e) return;
    const t = maintenant();
    const change = champs.quantite !== undefined || champs.alimentId !== undefined || champs.type !== undefined;
    const r: EntreeRepas = { ...e, ...champs, modifieLe: t };
    if (change && e.origine === 'prevu') r.origine = 'modifie';
    // Une recette notée à l'échelle (V2) devient une ligne d'aliment dès qu'on la modifie.
    if (change && r.platId) {
      r.alimentId = champs.alimentId ?? idAlimentPlat(r.platId);
      delete r.platId;
    }
    if (champs.confirme === true && e.confirme === false) r.confirmeLe = t;
    if (champs.confirme === false) delete r.confirmeLe;
    await db.entrees.put(r);
  });
}

export function supprimerLigne(v: LigneVue): Promise<void> {
  return transaction(async () => {
    const e = await isoler(v);
    if (e) await db.entrees.put({ ...e, supprime: true, modifieLe: maintenant() });
  });
}

/** Ajoute un menu enregistré à un repas, un aliment par ligne. */
export async function ajouterMenu(jour: Jour, repas: Repas, p: Plat, echelle: number, confirme: boolean) {
  const t = maintenant();
  const modele = horodater<EntreeRepas>({ jour, repas, platId: p.id, quantite: echelle, type: 'u', origine: 'ajoute', ...(confirme ? { confirmeLe: t } : { confirme: false }) });
  await db.entrees.bulkPut(eclater(modele, p));
}
