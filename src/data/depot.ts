import { apportPour, additionner, kcalCalculees, MACROS_ZERO, normaliser, type TypeUnite } from '../core/aliments';
import { ajouterJours, jourLocal, type Jour } from '../core/dates';
import type { Macros } from '../core/objectif';
import { COEFFICIENTS_DEFAUT, type Coefficients } from '../core/reglages';
import { ajouterPlats, estMenu, fusionnerCatalogue, idAlimentPlat, JOURS_RECENTS, lireCiqual, type Aliment, type FichierCiqual } from './catalogue';
import { Base, horodater, maintenant } from './db';
import type { AlimentPerso, BilanJourEnr, EntreeRepas, Enregistrement, NiveauEnr, ObjectifSportifEnr, PeseeEnr, PlanEnr, Plat, Profil, Reglages, Seance } from './modele';

export const db = new Base();

const actifs = <T extends Enregistrement>(l: T[]) => l.filter((e) => !e.supprime);

// ---- Profil et réglages ------------------------------------------------------------------

export async function lireProfil(): Promise<Profil | undefined> {
  const p = await db.profil.get('profil');
  return p && !p.supprime ? p : undefined;
}

export async function enregistrerProfil(p: Omit<Profil, 'id' | 'creeLe' | 'modifieLe'>) {
  const ancien = await db.profil.get('profil');
  // Les champs absents de `p` (par exemple la FTP) sont conservés.
  await db.profil.put(horodater<Profil>({ ...ancien, ...p, id: 'profil', creeLe: ancien?.creeLe }));
}

export async function lireCoefficients(): Promise<Coefficients> {
  const r = await db.reglages.get('reglages');
  return { ...COEFFICIENTS_DEFAUT, ...r?.coefficients };
}

export async function enregistrerCoefficients(coefficients: Coefficients) {
  const ancien = await db.reglages.get('reglages');
  await db.reglages.put(horodater<Reglages>({ ...ancien, id: 'reglages', creeLe: ancien?.creeLe, coefficients }));
}

// ---- Suppression douce et mise à jour -----------------------------------------------------

type NomTableEnr = 'aliments' | 'plats' | 'entrees' | 'seances' | 'pesees' | 'bilans' | 'objectifsSportifs' | 'niveaux';

/** Une entrée compte dans le consommé si elle est confirmée (les entrées V1 n'ont pas le champ). */
export const estConfirmee = (e: EntreeRepas) => e.confirme !== false;

export async function supprimer(table: NomTableEnr, id: string) {
  const t = db.table<Enregistrement, string>(table);
  const e = await t.get(id);
  // Une séance supprimée à la main ne revient pas avec une nouvelle préparation de la semaine.
  if (e) await t.put({ ...e, ...(table === 'seances' ? { modifieMain: true } : {}), supprime: true, modifieLe: maintenant() });
}

export async function mettreAJour<T extends Enregistrement>(table: NomTableEnr, e: T) {
  await db.table<T, string>(table).put({ ...e, modifieLe: maintenant() });
}

// ---- Catalogue d'aliments -----------------------------------------------------------------

let ciqual: Promise<{ aliments: Aliment[]; version: string }> | undefined;

export function chargerCiqual() {
  ciqual ??= fetch(`${import.meta.env.BASE_URL}ciqual-2025.json`)
    .then((r) => r.json() as Promise<FichierCiqual>)
    .then((f) => ({ aliments: lireCiqual(f), version: f.version }));
  return ciqual;
}

export async function catalogue(): Promise<Map<string, Aliment>> {
  const [{ aliments }, perso, recettes, plan] = await Promise.all([chargerCiqual(), db.aliments.toArray(), db.plats.toArray(), db.plan.get('plan')]);
  return ajouterPlats(fusionnerCatalogue(aliments, perso), recettes, idsMenusType(plan));
}

/** Plats cités par les menus type du plan : ce sont des menus. */
export const idsMenusType = (plan: PlanEnr | undefined) => new Set((plan && !plan.supprime ? plan.menus : []).map((m) => m.platId));

export async function modifierAliment(id: string, champs: Partial<AlimentPerso>) {
  const ancien = await db.aliments.get(id);
  await db.aliments.put(
    horodater<AlimentPerso>({ source: id.startsWith('ciqual:') ? 'ciqual' : 'manuel', ...ancien, ...champs, id }),
  );
}

// ---- Repas --------------------------------------------------------------------------------

export async function entreesDuJour(jour: Jour): Promise<EntreeRepas[]> {
  return actifs(await db.entrees.where('jour').equals(jour).toArray()).sort((a, b) => a.creeLe.localeCompare(b.creeLe));
}

export async function ajouterEntree(e: Omit<EntreeRepas, 'id' | 'creeLe' | 'modifieLe'>) {
  await db.entrees.put(horodater<EntreeRepas>({ ...e, confirmeLe: e.confirme === false ? undefined : (e.confirmeLe ?? maintenant()) }));
}

/** Identifiants des aliments et plats les plus récemment utilisés. */
export async function recents(max = 30): Promise<string[]> {
  const res: string[] = [];
  await db.entrees
    .orderBy('modifieLe')
    .reverse()
    .until(() => res.length >= max)
    .each((e) => {
      const id = e.alimentId ?? e.platId;
      if (!e.supprime && e.confirme !== false && id && !res.includes(id)) res.push(id);
    });
  return res;
}

export async function plats(): Promise<Plat[]> {
  return actifs(await db.plats.toArray()).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

/** Tous les plats par identifiant, y compris supprimés : l'historique garde ses valeurs. */
export async function platsParId(): Promise<Map<string, Plat>> {
  return new Map((await db.plats.toArray()).map((p) => [p.id, p]));
}

export async function enregistrerPlat(p: Omit<Plat, 'id' | 'creeLe' | 'modifieLe'> & { id?: string; creeLe?: string }) {
  await db.plats.put(horodater<Plat>(p));
}

/** Apport d'une entrée (aliment ou plat mis à l'échelle). */
export function apportEntree(e: EntreeRepas, cat: Map<string, Aliment>, platsParId: Map<string, Plat>): Macros {
  if (e.alimentId) {
    const a = cat.get(e.alimentId);
    if (!a) return MACROS_ZERO;
    try {
      return apportPour(e.quantite, e.type, a);
    } catch {
      return MACROS_ZERO;
    }
  }
  const p = e.platId ? platsParId.get(e.platId) : undefined;
  if (!p) return MACROS_ZERO;
  const total = additionner(
    p.lignes.map((l) => {
      const a = cat.get(l.alimentId);
      try {
        return a ? apportPour(l.quantite, l.type, a) : MACROS_ZERO;
      } catch {
        return MACROS_ZERO;
      }
    }),
  );
  return {
    kcal: total.kcal * e.quantite,
    proteinesG: total.proteinesG * e.quantite,
    lipidesG: total.lipidesG * e.quantite,
    glucidesG: total.glucidesG * e.quantite,
  };
}

// ---- Séances et pesées --------------------------------------------------------------------

export async function seancesDuJour(jour: Jour): Promise<Seance[]> {
  return actifs(await db.seances.where('jour').equals(jour).toArray()).sort((a, b) => a.creeLe.localeCompare(b.creeLe));
}

export async function enregistrerSeance(s: Omit<Seance, 'id' | 'creeLe' | 'modifieLe'> & { id?: string; creeLe?: string }) {
  await db.seances.put(horodater<Seance>(s));
}

export async function pesees(): Promise<PeseeEnr[]> {
  return actifs(await db.pesees.orderBy('dateHeure').toArray());
}

export async function ajouterPesee(dateHeure: string, poidsKg: number) {
  await db.pesees.put(horodater<PeseeEnr>({ dateHeure, poidsKg }));
}

// ---- Ajout et import d'aliments (V2) --------------------------------------------------------

export interface AlimentSaisi {
  nom: string;
  kcal?: number | null;
  proteines: number;
  lipides: number;
  glucides: number;
  fibres?: number | null;
  uniteDefaut?: TypeUnite;
  poidsUnitaireG?: number;
  libelleUnite?: string;
  favori?: boolean;
}

/** Aliments ajoutés par l'utilisateur (hors préférences sur Ciqual), non supprimés. */
export async function alimentsManuels(base: Base = db): Promise<AlimentPerso[]> {
  return (await base.aliments.toArray()).filter((a) => !a.supprime && a.source !== 'ciqual' && !a.id.startsWith('ciqual:'));
}

/**
 * Ajoute des aliments, ou met à jour un aliment déjà ajouté portant le même nom (sans accents ni casse).
 * Les kcal absentes sont calculées. Renvoie le nombre d'ajouts et de mises à jour.
 */
export async function enregistrerAliments(liste: AlimentSaisi[], base: Base = db): Promise<{ ajoutes: number; misAJour: number; ids: string[] }> {
  const existants = new Map((await alimentsManuels(base)).map((a) => [normaliser(a.nom ?? ''), a]));
  let ajoutes = 0;
  let misAJour = 0;
  const ids: string[] = [];
  const aEcrire: AlimentPerso[] = [];
  for (const s of liste) {
    const ancien = existants.get(normaliser(s.nom));
    if (ancien) misAJour++;
    else ajoutes++;
    const kcal = s.kcal ?? kcalCalculees({ kcal: null, proteines: s.proteines, lipides: s.lipides, glucides: s.glucides, fibres: s.fibres ?? null });
    const a = horodater<AlimentPerso>({
      ...ancien,
      source: 'manuel',
      nom: s.nom,
      kcal,
      proteines: s.proteines,
      lipides: s.lipides,
      glucides: s.glucides,
      fibres: s.fibres ?? null,
      uniteDefaut: s.uniteDefaut ?? 'g',
      poidsUnitaireG: s.poidsUnitaireG,
      libelleUnite: s.libelleUnite,
      favori: s.favori ?? ancien?.favori ?? false,
    });
    existants.set(normaliser(s.nom), a);
    aEcrire.push(a);
    ids.push(a.id);
  }
  await base.aliments.bulkPut(aEcrire);
  return { ajoutes, misAJour, ids };
}

// ---- Bilan du jour, objectifs sportifs, niveaux (V2) ----------------------------------------

export async function bilanDuJourEnr(jour: Jour): Promise<BilanJourEnr | undefined> {
  return (await db.bilans.where('jour').equals(jour).toArray()).find((b) => !b.supprime);
}

export async function enregistrerBilanJour(jour: Jour, champs: Partial<Omit<BilanJourEnr, 'id' | 'jour'>>) {
  const ancien = await bilanDuJourEnr(jour);
  await db.bilans.put(horodater<BilanJourEnr>({ ...ancien, jour, ...champs }));
}

export async function objectifsSportifs(): Promise<ObjectifSportifEnr[]> {
  return actifs(await db.objectifsSportifs.orderBy('debut').toArray());
}

export async function enregistrerObjectifSportif(o: Omit<ObjectifSportifEnr, 'id' | 'creeLe' | 'modifieLe'> & { id?: string; creeLe?: string }) {
  await db.objectifsSportifs.put(horodater<ObjectifSportifEnr>(o));
}

export async function niveaux(): Promise<NiveauEnr[]> {
  return actifs(await db.niveaux.toArray());
}

export async function enregistrerNiveau(discipline: NiveauEnr['discipline'], valeurs: NiveauEnr['valeurs']) {
  const ancien = await db.niveaux.get(discipline);
  await db.niveaux.put(horodater<NiveauEnr>({ id: discipline, creeLe: ancien?.creeLe, discipline, valeurs }));
}

/** « Mangé » : confirme les lignes prévues d'un repas, telles quelles. */
export async function confirmerRepas(jour: Jour, repas: EntreeRepas['repas']) {
  const t = maintenant();
  const lignes = (await db.entrees.where('[jour+repas]').equals([jour, repas]).toArray()).filter((e) => !e.supprime && e.confirme === false);
  await db.entrees.bulkPut(lignes.map((e) => ({ ...e, confirme: true, confirmeLe: t, modifieLe: t })));
}

/**
 * Nombre d'utilisations de chaque aliment dans les repas confirmés. Un menu compte pour chacun de ses aliments,
 * une recette pour elle-même (« plat:<id> »). Bornes facultatives, comprises.
 */
export async function usages(du?: Jour, au?: Jour): Promise<Map<string, number>> {
  const [entrees, recettes, plan] = await Promise.all([db.entrees.toArray(), db.plats.toArray(), db.plan.get('plan')]);
  const parId = new Map(recettes.map((p) => [p.id, p]));
  const types = idsMenusType(plan);
  const m = new Map<string, number>();
  const ajouter = (id: string) => m.set(id, (m.get(id) ?? 0) + 1);
  for (const e of entrees) {
    if (e.supprime || e.confirme === false || (du && e.jour < du) || (au && e.jour > au)) continue;
    if (e.alimentId) ajouter(e.alimentId);
    const p = e.platId ? parId.get(e.platId) : undefined;
    if (p && estMenu(p, types)) p.lignes.forEach((l) => ajouter(l.alimentId));
    else if (p) ajouter(idAlimentPlat(p.id));
  }
  return m;
}

/** Utilisations sur les 30 derniers jours glissants, aujourd'hui compris. */
export const usagesRecents = (aujourdhui: Jour = jourLocal()) => usages(ajouterJours(aujourdhui, 1 - JOURS_RECENTS), aujourdhui);

/**
 * Supprime un aliment ajouté : il n'est plus proposé et quitte le frigo. Ses valeurs restent dans la base,
 * pour que les journées passées, les plats et les menus qui l'utilisent ne changent pas.
 * Renvoie de quoi annuler.
 */
export async function supprimerAliment(id: string): Promise<() => Promise<void>> {
  return db.transaction('rw', db.aliments, db.frigo, async () => {
    const [a, f] = await Promise.all([db.aliments.get(id), db.frigo.get(id)]);
    if (!a || a.supprime || a.source === 'ciqual') return async () => {};
    const t = maintenant();
    await db.aliments.put({ ...a, supprime: true, modifieLe: t });
    const auFrigo = f && !f.supprime ? f : undefined;
    if (auFrigo) await db.frigo.put({ ...auFrigo, supprime: true, modifieLe: t });
    return async () => {
      await db.aliments.put({ ...a, modifieLe: maintenant() });
      if (auFrigo) await db.frigo.put({ ...auFrigo, modifieLe: maintenant() });
    };
  });
}

/** Aliment créé à partir d'un code-barres (Open Food Facts). */
export async function enregistrerCodeBarre(a: AlimentSaisiCode): Promise<string> {
  const ancien = (await db.aliments.toArray()).find((x) => !x.supprime && x.codeBarre === a.codeBarre);
  const e = horodater<AlimentPerso>({ ...ancien, ...a, source: 'codebarre', uniteDefaut: ancien?.uniteDefaut ?? 'g' });
  await db.aliments.put(e);
  return e.id;
}
export type AlimentSaisiCode = Pick<AlimentPerso, 'nom' | 'kcal' | 'proteines' | 'lipides' | 'glucides' | 'fibres' | 'poidsUnitaireG' | 'libelleUnite'> & { codeBarre: string };
