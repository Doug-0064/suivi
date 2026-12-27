import { categorieDe, estCerealeMatin, LIBELLES_CATEGORIE, portionDe, type AlimentClasse, type Categorie } from './categories';
import type { Macros } from './objectif';
import { parGramme, resoudre, type CibleSolveur, type Variable } from './solveur';

export type NomRepas = 'petit-dejeuner' | 'dejeuner' | 'diner' | 'collation';
export const ORDRE_REPAS: NomRepas[] = ['petit-dejeuner', 'dejeuner', 'diner', 'collation'];
/** Part habituelle de chaque repas quand rien n'est prévu. */
export const PART_REPAS: Record<NomRepas, number> = { 'petit-dejeuner': 0.25, dejeuner: 0.35, diner: 0.3, collation: 0.1 };

/** Vrai pour le déjeuner et le dîner, où l'on attend une source de protéines et un légume. */
export const estPrincipal = (r: NomRepas) => r === 'dejeuner' || r === 'diner';

/**
 * Cible d'un repas : le restant du jour, réparti entre les repas cochés au prorata des calories
 * que le plan leur prévoit. Dernier repas coché : tout le restant.
 */
export function cibleRepas(restant: Macros, prevuKcal: Partial<Record<NomRepas, number>>, coches: NomRepas[], repas: NomRepas): Macros {
  const liste = coches.includes(repas) ? coches : [...coches, repas];
  const poids = (r: NomRepas) => prevuKcal[r] || PART_REPAS[r] * 2000;
  const part = poids(repas) / liste.reduce((s, r) => s + poids(r), 0);
  const f = (v: number) => Math.max(0, v * part);
  return { kcal: f(restant.kcal), proteinesG: f(restant.proteinesG), lipidesG: f(restant.lipidesG), glucidesG: f(restant.glucidesG) };
}

/** Ingrédient disponible : `dispoG` = quantité restante si on la connaît ; `maxG` = plafond de la semaine. */
export interface Ingredient {
  aliment: AlimentClasse;
  dispoG?: number;
  maxG?: number;
  /** Plus c'est haut, plus il est essayé tôt (utilisations, favori). */
  preference?: number;
}

export interface LigneRepas {
  alimentId: string;
  grammes: number;
}

export interface RepasPropose {
  lignes: LigneRepas[];
  totaux: Macros;
  /** Dans les tolérances : ± 10 % des calories et ± 5 g de protéines. */
  ok: boolean;
  cout: number;
}

export interface ResultatFrigo {
  propositions: RepasPropose[];
  /** Ce qui manque quand aucune combinaison ne suffit. */
  manque?: string;
}

const TOLERANCE_KCAL = 0.1;
const TOLERANCE_PROTEINES = 5;

/** Variable du solveur pour un ingrédient, bornée par ce qui est disponible ; undefined s'il n'en reste pas assez. */
export function variableDe(i: Ingredient, extra: Partial<Variable> = {}): Variable | undefined {
  const p = portionDe(i.aliment);
  const limite = Math.min(p.max, i.dispoG ?? Infinity, i.maxG ?? Infinity);
  const max = Math.floor(limite / p.pas + 1e-9) * p.pas;
  if (max < p.pas) return undefined;
  return {
    parG: parGramme(i.aliment),
    min: Math.min(p.min, max),
    max,
    pas: p.pas,
    usuel: Math.min(p.usuel, max),
    legume: categorieDe(i.aliment) === 'legume',
    ...extra,
  };
}

type Role = { categories: Categorie[]; max: number; nombre: number[] };
const PRINCIPAUX: Categorie[] = ['viande', 'poisson', 'oeuf', 'plat'];
const ROLES_REPAS: Role[] = [
  { categories: PRINCIPAUX, max: 5, nombre: [1] },
  { categories: ['legume'], max: 3, nombre: [1, 2] },
  { categories: ['feculent', 'legumineuse', 'pain'], max: 3, nombre: [1, 0] },
  { categories: ['matiere-grasse'], max: 2, nombre: [1, 0] },
  { categories: ['laitier', 'fromage', 'fruit', 'oleagineux'], max: 3, nombre: [0, 1] },
];
const ROLES_LEGERS: Role[] = [
  { categories: ['laitier', 'oeuf', 'fromage'], max: 4, nombre: [1, 2, 0] },
  { categories: ['pain'], max: 3, nombre: [1, 0] },
  { categories: ['fruit'], max: 3, nombre: [1, 0] },
  { categories: ['oleagineux', 'matiere-grasse', 'sucre'], max: 3, nombre: [0, 1] },
];

function combiner<T>(l: T[], n: number): T[][] {
  if (n === 0) return [[]];
  return l.flatMap((x, i) => combiner(l.slice(i + 1), n - 1).map((r) => [x, ...r]));
}

/** Combinaisons d'ingrédients plausibles pour un repas, les plus simples et les plus utilisés d'abord. */
export function combinaisons(ingredients: Ingredient[], repas: NomRepas, limite = 400): Ingredient[][] {
  const tri = ingredients.filter((i) => !estPrincipal(repas) || !estCerealeMatin(i.aliment)).sort((a, b) => (b.preference ?? 0) - (a.preference ?? 0));
  const parCat = (cs: Categorie[]) => tri.filter((i) => cs.includes(categorieDe(i.aliment)));
  let roles = estPrincipal(repas) ? ROLES_REPAS : ROLES_LEGERS;
  if (estPrincipal(repas) && !parCat(PRINCIPAUX).length) {
    // Sans viande, poisson ni œuf : légumes secs, fromage ou laitage portent les protéines.
    roles = [{ categories: ['legumineuse', 'fromage', 'laitier'], max: 5, nombre: [1, 0] }, ROLES_REPAS[1], { ...ROLES_REPAS[2], categories: ['feculent', 'pain'] }, ...ROLES_REPAS.slice(3)];
  }
  let res: { l: Ingredient[]; rang: number }[] = [{ l: [], rang: 0 }];
  for (const r of roles) {
    const dispo = parCat(r.categories).slice(0, r.max);
    const choix = r.nombre.flatMap((n, k) => (n > dispo.length ? [] : combiner(dispo, n).map((l, i) => ({ l, rang: i + k * 2 }))));
    if (!choix.length) continue; // rôle absent : le repas se fait sans, et le message le dira
    res = res.flatMap((a) => choix.filter((c) => !c.l.some((x) => a.l.includes(x))).map((c) => ({ l: [...a.l, ...c.l], rang: a.rang + c.rang })));
  }
  return res.filter((x) => x.l.length > 0).sort((a, b) => a.rang - b.rang).slice(0, limite).map((x) => x.l);
}

export function dansTolerance(t: Macros, cible: Macros): boolean {
  return Math.abs(t.kcal - cible.kcal) <= TOLERANCE_KCAL * cible.kcal && Math.abs(t.proteinesG - cible.proteinesG) <= TOLERANCE_PROTEINES;
}

const cle = (l: LigneRepas[]) => l.map((x) => x.alimentId).sort().join('+');

/**
 * Compose un repas avec les ingrédients cochés : la meilleure proposition et deux variantes.
 * `reserve` : aliments habituels hors du frigo, pour dire comment combler un manque.
 */
export function composerRepas(ingredients: Ingredient[], cible: Macros, repas: NomRepas, reserve: AlimentClasse[] = [], delaiMs = 1500): ResultatFrigo {
  if (cible.kcal < 30) return { propositions: [], manque: "L'objectif du jour est déjà atteint : il ne reste rien à prévoir pour ce repas." };
  if (!ingredients.length) return { propositions: [], manque: 'Coche au moins un ingrédient.' };
  const c: CibleSolveur = { kcal: cible.kcal, proteinesG: cible.proteinesG, glucidesG: cible.glucidesG, lipidesG: cible.lipidesG };
  const debut = Date.now();
  const essais: RepasPropose[] = [];
  for (const combi of combinaisons(ingredients, repas)) {
    const vars = combi.map((i) => variableDe(i));
    if (vars.some((v) => !v)) continue;
    const s = resoudre(vars as Variable[], c);
    essais.push({
      lignes: combi.map((i, k) => ({ alimentId: i.aliment.id, grammes: s.grammes[k] })),
      totaux: s.totaux,
      ok: dansTolerance(s.totaux, cible),
      cout: s.cout + combi.length * 0.15,
    });
    if (Date.now() - debut > delaiMs) break;
  }
  essais.sort((a, b) => Number(b.ok) - Number(a.ok) || a.cout - b.cout);
  // Deux variantes vraiment différentes : au moins un ingrédient sur trois change.
  const retenues: RepasPropose[] = [];
  for (const e of essais) {
    if (retenues.length === 3) break;
    if (retenues.length && !e.ok && retenues[0].ok) break;
    const distinct = retenues.every((r) => {
      const ids = new Set(r.lignes.map((l) => l.alimentId));
      const communs = e.lignes.filter((l) => ids.has(l.alimentId)).length;
      return cle(r.lignes) !== cle(e.lignes) && communs <= Math.max(r.lignes.length, e.lignes.length) * 0.75;
    });
    if (distinct) retenues.push(e);
  }
  if (!retenues.length) return { propositions: [], manque: "Les quantités disponibles sont trop faibles pour composer un repas." };
  return { propositions: retenues, manque: retenues[0].ok ? undefined : messageManque(retenues[0].totaux, cible, ingredients, reserve, repas) };
}

const fr = (g: number) => `${Math.round(g / 10) * 10} g`;

function messageManque(t: Macros, cible: Macros, ingredients: Ingredient[], reserve: AlimentClasse[], repas: NomRepas): string {
  const p = cible.proteinesG - t.proteinesG;
  const k = cible.kcal - t.kcal;
  const dejaLa = new Set(ingredients.map((i) => i.aliment.id));
  const proposer = (cats: Categorie[], besoin: number, valeur: (a: AlimentClasse) => number) => {
    const vus = new Set<Categorie>();
    const res: string[] = [];
    for (const a of reserve) {
      const c = categorieDe(a);
      const v = valeur(a);
      if (dejaLa.has(a.id) || !cats.includes(c) || vus.has(c) || v <= 0) continue;
      const g = (besoin / v) * 100;
      if (g < 10 || g > 300) continue;
      vus.add(c);
      res.push(`${fr(g)} de « ${a.nom} »`);
      if (res.length === 2) break;
    }
    return res.length ? ` ; ${res.join(' ou ')} ${res.length > 1 ? 'compléteraient' : 'compléterait'}` : '';
  };
  const absent = estPrincipal(repas) && !ingredients.some((i) => categorieDe(i.aliment) === 'legume') ? ' Aucun légume n’est coché.' : '';
  if (p > TOLERANCE_PROTEINES) return `Il manque ${Math.round(p)} g de protéines${proposer(['poisson', 'viande', 'laitier', 'oeuf', 'fromage'], p, (a) => a.proteines ?? 0)}.${absent}`;
  if (k > TOLERANCE_KCAL * cible.kcal) return `Il manque ${Math.round(k)} kcal${proposer(['feculent', 'pain', 'fruit', 'legumineuse'], k, (a) => a.kcal ?? 0)}.${absent}`;
  const trop: string[] = [];
  if (-k > TOLERANCE_KCAL * cible.kcal) trop.push(`${Math.round(-k)} kcal de trop`);
  if (-p > TOLERANCE_PROTEINES) trop.push(`${Math.round(-p)} g de protéines de trop`);
  return `Le plus proche possible : ${trop.join(' et ')}. Des ingrédients plus légers (${LIBELLES_CATEGORIE.legume.toLowerCase()}, féculents) permettraient de viser plus juste.${absent}`;
}
