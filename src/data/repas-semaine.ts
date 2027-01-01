import { listeCourses, type ArticleCourse } from '../core/courses';
import { additionner, MACROS_ZERO } from '../core/aliments';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import type { NomRepas } from '../core/frigo';
import type { Macros } from '../core/objectif';
import { idCourse } from './courses';
import { manqueObjectif, type JourGenere } from '../core/menus';
import { maintenant, horodater } from './db';
import { db } from './depot';
import { lignesVue, type LigneVue } from './lignes';
import { appliquerMenus, besoinsCourses, bilanDe, contexteMenus, proposerMenus, type ContexteMenus } from './menus';
import type { CalculRepas, CourseEnr, SemaineEnr } from './modele';
import { preparerSemaine, validerSemaine } from './semaine';

/**
 * Repas de la semaine : calculés quand les activités de la semaine sont validées, à partir de ce qu'il reste au frigo.
 * La liste de courses se déduit des repas prévus et du frigo au moment du calcul : elle suit les changements de menus
 * et reste consultable ensuite.
 */

const joursDe = (lundi: Jour) => Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));

/** Ce qu'il restera au frigo à `debut`, une fois mangés les repas prévus d'ici là. */
export function frigoPour(x: ContexteMenus, debut: Jour, aujourdhui: Jour): ContexteMenus['frigo'] {
  const reste = new Map(x.frigo);
  if (debut <= aujourdhui) return reste;
  for (const b of besoinsCourses(x, aujourdhui, ajouterJours(debut, -1))) {
    const g = reste.get(b.alimentId);
    if (g === undefined) continue;
    if (g - b.grammes > 1) reste.set(b.alimentId, g - b.grammes);
    else reste.delete(b.alimentId);
  }
  return reste;
}

/** Calcule les repas des jours qui restent dans la semaine. Renvoie le nombre de jours calculés. */
export async function calculerRepas(lundi: Jour, aujourdhui: Jour = jourLocal(), graine = 0): Promise<number> {
  const x0 = await contexteMenus();
  const debut = aujourdhui > lundi ? aujourdhui : lundi;
  const x = { ...x0, frigo: frigoPour(x0, debut, aujourdhui) };
  const jours = joursDe(lundi).filter((j) => j >= debut);
  const menus = proposerMenus(x, { jours, graine });
  if (!menus.length) return 0;
  await appliquerMenus(menus);
  const repas: CalculRepas = {
    debut,
    frigo: Object.fromEntries([...x.frigo].map(([id, g]) => [id, g ?? null])),
    activites: Object.fromEntries(jours.map((j) => [j, activiteDe(x, j)])),
  };
  await db.transaction('rw', db.semaines, db.courses, async () => {
    const s = await db.semaines.get(lundi);
    if (s) await db.semaines.put(horodater<SemaineEnr>({ ...s, repas }));
    // Ce qui était rangé fait maintenant partie du frigo de référence : ces articles repartent de zéro.
    const t = maintenant();
    const ranges = (await db.courses.where('semaine').equals(lundi).toArray()).filter((c) => c.rangeG);
    await db.courses.bulkPut(ranges.map(({ rangeG: _, ...c }): CourseEnr => ({ ...c, coche: false, modifieLe: t })));
  });
  return menus.length;
}

/** « Valider la semaine » : enregistre les activités, puis calcule les repas. */
export async function validerActivites(lundi: Jour, aujourdhui: Jour = jourLocal()): Promise<number> {
  await validerSemaine(db, await preparerSemaine(db, lundi, aujourdhui), aujourdhui, false);
  return calculerRepas(lundi, aujourdhui);
}

const activiteDe = (x: ContexteMenus, jour: Jour) => {
  const b = bilanDe(x, jour);
  return { kcal: Math.round(b?.coutSeances ?? 0), intense: !!b?.intense };
};

export interface JourRepas {
  jour: Jour;
  lignes: LigneVue[];
  objectif?: Macros;
  /** Mangé et prévu. */
  total: Macros;
  activite: { kcal: number; intense: boolean };
  /** L'activité n'est plus celle qui a servi au calcul des repas. */
  change: boolean;
  /** Il reste au moins un repas prévu à ajuster. */
  ajustable: boolean;
  /** Ce qui sort de l'objectif du jour ; vide = tout va bien. */
  ecarts: string[];
}

export interface SemaineRepas {
  validee: boolean;
  /** Repas affichés : semaine validée, ou menus déjà en place (semaine passée, en cours, ou préparée avant la 3.2). */
  visible: boolean;
  calcul?: CalculRepas;
  jours: JourRepas[];
}

export function semaineRepas(x: ContexteMenus, lundi: Jour, aujourdhui: Jour, enr?: SemaineEnr): SemaineRepas {
  const validee = !!enr && !enr.supprime && enr.statut === 'validee';
  const calcul = enr?.repas;
  const jours = joursDe(lundi).map((jour): JourRepas => {
    const lignes = lignesVue(x.entrees.filter((e) => !e.supprime && e.jour === jour).sort((a, b) => a.creeLe.localeCompare(b.creeLe)), x.cat, x.plats, x.menusType);
    const objectif = bilanDe(x, jour)?.objectif;
    const total = lignes.length ? additionner(lignes.map((l) => l.apport)) : MACROS_ZERO;
    const activite = activiteDe(x, jour);
    const ref = calcul?.activites[jour];
    const ajustable = jour >= aujourdhui && lignes.some((l) => !l.confirme);
    const ecarts: string[] = [];
    if (objectif && ajustable) {
      const dk = total.kcal - objectif.kcal;
      if (Math.abs(dk) > 0.05 * objectif.kcal + 1) ecarts.push(`${Math.round(Math.abs(dk))} kcal ${dk > 0 ? 'de trop' : 'en moins'}`);
      if (total.proteinesG < objectif.proteinesG - 5) ecarts.push(`${Math.round(objectif.proteinesG - total.proteinesG)} g de protéines en moins`);
    }
    return { jour, lignes, objectif, total, activite, ajustable, ecarts, change: ajustable && !!ref && (Math.abs(ref.kcal - activite.kcal) > 50 || ref.intense !== activite.intense) };
  });
  const avecMenus = jours.filter((j) => j.lignes.length).length;
  return { validee, calcul, jours, visible: validee || (lundi <= lundiDe(aujourdhui) ? avecMenus > 0 : avecMenus >= 3) };
}

/** Garde les plats prévus et ajuste les quantités à l'objectif de chaque jour. */
export async function ajusterJours(jours: Jour[]): Promise<void> {
  if (!jours.length) return;
  const x = await contexteMenus();
  const memesPlats = proposerMenus(x, { jours, garderPlats: true });
  await appliquerMenus(memesPlats);
  // L'objectif passe avant les plats : si aucune quantité ne convient, les repas de ce jour sont refaits.
  const rates = memesPlats.filter((j) => manqueObjectif(j.totaux, j.cible) > 0);
  if (rates.length) {
    const y = await contexteMenus();
    await appliquerMenus(proposerMenus(y, { jours: rates.map((j) => j.jour) }).filter((n) => {
      const avant = rates.find((j) => j.jour === n.jour)!;
      return manqueObjectif(n.totaux, n.cible) < manqueObjectif(avant.totaux, avant.cible);
    }));
  }
  const lundi = lundiDe(jours[0]);
  const s = await db.semaines.get(lundi);
  if (s?.repas) await db.semaines.put(horodater<SemaineEnr>({ ...s, repas: { ...s.repas, activites: { ...s.repas.activites, ...Object.fromEntries(jours.map((j) => [j, activiteDe(x, j)])) } } }));
}

/** « Autre idée » : remplace un repas, puis rééquilibre les autres repas pas encore mangés du jour. Faux s'il n'y a plus d'idée. */
export async function autreIdee(jour: Jour, repas: NomRepas): Promise<boolean> {
  const x = await contexteMenus();
  const vus = x.proposes.filter((p) => p.jour === jour && p.repas === repas && !p.annule).map((p) => p.cle);
  const [j] = proposerMenus(x, { jours: [jour], repas: [repas], eviter: vus, graine: vus.length });
  if (!j?.repas.length) return false;
  await choisirIdee(j);
  return true;
}

/** Met en place un repas choisi ; les autres repas pas encore mangés du jour se rééquilibrent si l'objectif ne tient plus. */
export async function choisirIdee(j: JourGenere): Promise<void> {
  await appliquerMenus([j], true);
  if (ecartsDuJour(await contexteMenus(), j.jour).length) await ajusterJours([j.jour]);
}

const ecartsDuJour = (x: ContexteMenus, jour: Jour) => semaineRepas(x, lundiDe(jour), jour).jours.find((d) => d.jour === jour)!.ecarts;

// ---- Liste de courses de la semaine ------------------------------------------------------------

export interface ArticleSemaine extends ArticleCourse {
  debut: Jour;
  coche: boolean;
  /** Déjà rangé au frigo. */
  range: boolean;
}
export interface GroupeCourses {
  debut: Jour;
  fin?: Jour;
  articles: ArticleSemaine[];
}

export function coursesSemaine(x: ContexteMenus, lundi: Jour, aujourdhui: Jour, calcul: CalculRepas | undefined, coches: CourseEnr[]): GroupeCourses[] {
  const fin = ajouterJours(lundi, 6);
  const passee = fin < aujourdhui;
  // Semaine préparée avant la 3.2 : on ne connaît pas le frigo de départ, la liste montre ce qui reste à acheter.
  const debut = calcul?.debut ?? (passee || aujourdhui < lundi ? lundi : aujourdhui);
  const frigo = calcul ? new Map(Object.entries(calcul.frigo).map(([id, g]) => [id, g ?? undefined])) : passee ? new Map<string, undefined>() : x.frigo;
  const besoins = besoinsCourses({ ...x, frigo }, debut, fin, !!calcul || passee);
  const liste = listeCourses(besoins, debut, fin, x.cat, frigo);
  const parId = new Map(coches.filter((c) => !c.supprime).map((c) => [c.id, c]));
  const vue = (groupe: Jour, f: Jour | undefined, articles: ArticleCourse[]): GroupeCourses => ({
    debut: groupe,
    fin: f,
    articles: articles.flatMap((a): ArticleSemaine[] => {
      const c = parId.get(idCourse(groupe, a.alimentId));
      const range = c?.rangeG ?? 0;
      if (!range) return [{ ...a, debut: groupe, coche: !!c?.coche, range: false }];
      // Un menu changé peut demander plus que ce qui a été rangé : seul le complément reste à acheter.
      const aVenir = besoins.filter((b) => !b.mange && b.alimentId === a.alimentId && (!f || (b.jour >= groupe && b.jour <= f))).reduce((s, b) => s + b.grammes, 0);
      const manque = Math.min(a.grammes - range, aVenir);
      const rangee = { ...a, debut: groupe, coche: true, range: true };
      if (manque <= 10) return [rangee];
      const reste = listeCourses([{ jour: debut, alimentId: a.alimentId, grammes: manque }], debut, fin, x.cat, new Map());
      const plus = [...reste.grande, ...reste.frais.flatMap((t) => t.articles)][0];
      return [{ ...rangee, grammes: manque, texte: `${plus.texte} en plus`, coche: !!c?.coche, range: false }];
    }),
  });
  return [...(liste.grande.length ? [vue(lundi, undefined, liste.grande)] : []), ...liste.frais.map((t) => vue(t.debut, t.fin, t.articles))];
}
