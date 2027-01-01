import { cleComposition } from './apprentissage';
import { categorieDe, estCerealeMatin, type AlimentClasse, type Categorie } from './categories';
import type { Jour } from './dates';
import { combinaisons, estPrincipal, ORDRE_REPAS, PART_REPAS, variableDe, type Ingredient, type LigneRepas, type NomRepas } from './frigo';
import type { Macros } from './objectif';
import { deSaison } from './saisons';
import { resoudre, type Variable } from './solveur';

/**
 * Menus d'une journée ou d'une semaine (section 7) : choix des menus selon le score, la saison, le frigo et les
 * plafonds, puis quantités ajustées pour que chaque journée tombe sur son objectif.
 */
export interface MenuCandidat {
  cle: string;
  nom: string;
  /** Repas habituels ; vide = déjeuner et dîner. */
  repas: NomRepas[];
  lignes: LigneRepas[];
  score: number;
  /** Menu enregistré par l'utilisateur (sinon : habitude relevée dans le journal ou composition). */
  enregistre?: boolean;
  /** Composé par l'application à partir des aliments habituels. */
  compose?: boolean;
}

export interface JourAFaire {
  jour: Jour;
  /** Ce qu'il reste à couvrir : objectif du jour moins ce qui est déjà mangé ou gardé. */
  cible: Macros;
  repas: NomRepas[];
  /** Légumes déjà mangés ce jour-là, en grammes. */
  legumesDejaG?: number;
  /** Clé du menu type prévu par le plan pour un repas. */
  menusType?: Partial<Record<NomRepas, string>>;
}

export interface EntreeMenus {
  jours: JourAFaire[];
  bibliotheque: MenuCandidat[];
  /** Mes ingrédients, les plus utilisés d'abord. */
  ingredients: Ingredient[];
  aliments: Map<string, AlimentClasse>;
  /** Frigo : grammes restants, ou undefined si la quantité n'est pas connue. */
  frigo: Map<string, number | undefined>;
  /** Plafond restant de la semaine par aliment, en grammes. */
  plafonds?: Map<string, number>;
  /** Menus déjà servis cette semaine : pas deux fois le même au déjeuner ou au dîner. */
  dejaServis?: string[];
  /** Menus à éviter (l'utilisateur vient de demander autre chose). */
  eviter?: string[];
  proteines?: 'min' | 'autour';
  /** Palier de glucides connu : la journée le vise à ± 10 g. */
  viserGlucides?: boolean;
  legumes?: { min: number; max: number };
  /** Garder exactement les menus de la bibliothèque et n'ajuster que les quantités. */
  garder?: boolean;
  /** Sources de protéines maigres, ajoutées seulement si l'objectif ne tient pas autrement. */
  maigres?: Ingredient[];
  /** Change l'ordre à égalité, pour « Autre idée ». */
  graine?: number;
}

export interface RepasGenere {
  repas: NomRepas;
  cle: string;
  nom: string;
  lignes: LigneRepas[];
  /** Pourquoi ce menu. */
  raisons: string[];
}

export interface JourGenere {
  jour: Jour;
  repas: RepasGenere[];
  totaux: Macros;
  cible: Macros;
  legumesG: number;
  /** Ce qui sort des tolérances ; vide = journée dans l'objectif. */
  ecarts: string[];
}

const TOL_KCAL = 0.05;
/** Au-delà, d'autres quantités sont cherchées : des lignes peuvent sortir du menu et une protéine maigre y entrer. */
const REPRISE = { kcal: 0.03, proteinesG: 2 };
export const manqueObjectif = (t: Macros, cible: Macros) =>
  Math.max(0, Math.abs(t.kcal - cible.kcal) / Math.max(1, cible.kcal) - REPRISE.kcal) * 100 + Math.max(0, cible.proteinesG - t.proteinesG - REPRISE.proteinesG);
const TOL_GLUCIDES = 10;
export const LEGUMES_JOUR = { min: 600, max: 800 };

function hasard(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

const NOMS_COURTS = (a: AlimentClasse) => a.nom.split(',')[0].split('(')[0].split(' ou ')[0].trim();
/** « Poulet, riz blanc et brocoli » : les principaux aliments du repas. */
export function nomDeMenu(lignes: LigneRepas[], aliments: Map<string, AlimentClasse>): string {
  const secondaires: Categorie[] = ['matiere-grasse', 'sucre', 'autre', 'boisson'];
  const l = lignes.map((x) => aliments.get(x.alimentId)).filter((a): a is AlimentClasse => !!a);
  const utiles = l.filter((a) => !secondaires.includes(categorieDe(a)));
  const noms = [...new Set((utiles.length ? utiles : l).map(NOMS_COURTS))].slice(0, 3).map((n, i) => (i ? n.charAt(0).toLowerCase() + n.slice(1) : n));
  return noms.length < 2 ? (noms[0] ?? 'Repas') : `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`;
}

const convient = (m: MenuCandidat, r: NomRepas) => (m.repas.length ? m.repas.includes(r) : estPrincipal(r));

function couvertureFrigo(lignes: LigneRepas[], frigo: Map<string, number | undefined>): number {
  if (!lignes.length || !frigo.size) return 0;
  const pris = lignes.filter((l) => frigo.has(l.alimentId) && (frigo.get(l.alimentId) ?? Infinity) >= l.grammes * 0.5).length;
  return pris / lignes.length;
}

const principalDe = (lignes: LigneRepas[], al: Map<string, AlimentClasse>) =>
  lignes.map((l) => al.get(l.alimentId)).find((a) => a && ['viande', 'poisson', 'oeuf', 'plat', 'legumineuse'].includes(categorieDe(a)))?.id;

/** Compositions simples à partir des ingrédients habituels, variées en protéines et en légumes. */
function composer(e: EntreeMenus, repas: NomRepas, mois: number, frigo: Map<string, number | undefined>, graine: string, dejaVus: Map<string, number>): MenuCandidat[] {
  const dispo = e.ingredients
    .filter((i) => deSaison(i.aliment, mois) || frigo.has(i.aliment.id))
    .filter((i) => (e.plafonds?.get(i.aliment.id) ?? Infinity) > 0)
    .map((i) => ({ ...i, preference: Math.min(6, i.preference ?? 0) + (frigo.has(i.aliment.id) ? 8 : 0) + 5 * hasard(graine + i.aliment.id) - 2 * (dejaVus.get(i.aliment.id) ?? 0) }));
  return combinaisons(dispo, repas, 14).map((l) => {
    const lignes = l.map((i) => ({ alimentId: i.aliment.id, grammes: variableDe({ aliment: i.aliment })!.usuel }));
    return { cle: cleComposition(lignes.map((x) => x.alimentId)), nom: nomDeMenu(lignes, e.aliments), repas: [repas], lignes, score: 0, compose: true };
  });
}

export function genererMenus(e: EntreeMenus): JourGenere[] {
  const frigo = new Map(e.frigo);
  const plafonds = new Map(e.plafonds ?? []);
  const servis = new Set(e.dejaServis ?? []);
  const eviter = new Set(e.eviter ?? []);
  const proteinesRecentes: string[] = [];
  /** Nombre de repas principaux où chaque aliment est déjà servi, pour varier. */
  const dejaVus = new Map<string, number>();
  const res: JourGenere[] = [];

  for (const j of e.jours) {
    const mois = Number(j.jour.slice(5, 7));
    const repas = ORDRE_REPAS.filter((r) => j.repas.includes(r));
    if (!repas.length) continue;
    const partTotale = repas.reduce((s, r) => s + PART_REPAS[r], 0);
    const kcalGroupes = repas.map((r) => (j.cible.kcal * PART_REPAS[r]) / partTotale);

    // 1. Pour chaque repas, les meilleurs menus candidats.
    const choix = repas.map((r) => {
      const utilisable = (m: MenuCandidat) => m.lignes.length > 0 && m.lignes.every((l) => e.aliments.has(l.alimentId) && (e.garder || (plafonds.get(l.alimentId) ?? Infinity) > 0));
      const candidats = [
        ...e.bibliotheque.filter((m) => convient(m, r) && utilisable(m)),
        ...(e.garder ? [] : composer({ ...e, plafonds }, r, mois, frigo, `${j.jour}${r}${e.graine ?? 0}`, dejaVus)),
      ].filter((m) => e.garder || !eviter.has(m.cle) && !(estPrincipal(r) && servis.has(m.cle)));
      const vus = new Set<string>();
      return candidats
        .filter((m) => !vus.has(m.cle) && vus.add(m.cle))
        .map((m) => {
          const raisons: string[] = [];
          let v = 0.6 * Math.min(6, m.score);
          if (m.enregistre) v += 2;
          else if (!m.compose) v += 1.5;
          if (m.score > 0) raisons.push('tu l’apprécies');
          if (j.menusType?.[r] === m.cle) {
            v += 3;
            raisons.push('menu type du plan');
          }
          const c = couvertureFrigo(m.lignes, frigo);
          v += 4 * c;
          if (c > 0) raisons.push(c === 1 ? 'tout est au frigo' : 'utilise le frigo');
          const hors = m.lignes.filter((l) => !frigo.has(l.alimentId) && !deSaison(e.aliments.get(l.alimentId)!, mois)).length;
          if (hors) v -= 3;
          const p = principalDe(m.lignes, e.aliments);
          if (estPrincipal(r) && p && proteinesRecentes.slice(-2).includes(p)) v -= 4;
          // Varier les légumes et les féculents, sauf si le menu est enregistré.
          if (estPrincipal(r) && m.compose) v -= 0.6 * Math.max(0, ...m.lignes.filter((l) => categorieDe(e.aliments.get(l.alimentId)!) !== 'matiere-grasse').map((l) => dejaVus.get(l.alimentId) ?? 0));
          if (!estPrincipal(r) && servis.has(m.cle)) v -= 1;
          if (m.compose && !raisons.length) raisons.push('composé avec tes aliments habituels');
          return { m, v: v + 0.8 * hasard(`${j.jour}${r}${m.cle}${e.graine ?? 0}`), raisons, principal: p };
        })
        .sort((a, b) => b.v - a.v)
        // Des sources de protéines différentes, pour pouvoir varier entre le déjeuner et le dîner.
        .filter((c, i, l) => !estPrincipal(r) || l.slice(0, i).filter((x) => x.principal === c.principal).length < 1 || i === 1)
        .slice(0, estPrincipal(r) ? 3 : 2);
    });

    // 2. Combinaisons de la journée ; les quantités de toute la journée sont ajustées ensemble.
    type Choix = (typeof choix)[number][number];
    let combis: (Choix | undefined)[][] = [[]];
    choix.forEach((c, k) => {
      const l: (Choix | undefined)[] = c.length ? c : [undefined];
      combis = combis.flatMap((x) =>
        l
          // Pas deux fois le même menu dans la journée ; si on peut, pas deux fois la même source de protéines.
          .filter((y) => e.garder || !y || !x.some((z, i) => z && z.m.cle === y.m.cle && estPrincipal(repas[i]) && estPrincipal(repas[k])))
          .map((y) => [...x, y]),
      );
      if (!combis.length) combis = [[]];
    });
    let meilleur: { manque: number; valeur: number; repas: RepasGenere[]; totaux: Macros; legumesG: number; ecarts: string[] } | undefined;
    const essayer = (combi: (Choix | undefined)[], souple: boolean) => {
      const lignes: { alimentId: string; repas: number }[] = [];
      const vars: Variable[] = [];
      const nb = new Map<string, number>();
      combi.forEach((c) => c?.m.lignes.forEach((l) => nb.set(l.alimentId, (nb.get(l.alimentId) ?? 0) + 1)));
      const plafond = (id: string) => (plafonds.has(id) ? plafonds.get(id)! / Math.max(1, nb.get(id) ?? 1) : undefined);
      combi.forEach((c, k) =>
        c?.m.lignes.forEach((l) => {
          const v = variableDe({ aliment: e.aliments.get(l.alimentId)!, maxG: plafond(l.alimentId) });
          if (!v) return;
          // La quantité de la recette sert de référence.
          vars.push({ ...v, usuel: Math.min(v.max, Math.max(v.min, l.grammes || v.usuel)), groupe: k, ...(souple && l.alimentId !== c.principal ? { retirable: true } : {}) });
          lignes.push({ alimentId: l.alimentId, repas: k });
        }),
      );
      // Compléments facultatifs, un par rôle manquant : ils n'entrent que s'ils rapprochent de l'objectif.
      combi.forEach((_, k) => {
        const r = repas[k];
        const cats = new Set(lignes.filter((l) => l.repas === k).map((l) => categorieDe(e.aliments.get(l.alimentId)!)));
        const roles: Categorie[][] = estPrincipal(r)
          ? [['legume'], ['feculent', 'pain', 'legumineuse'], ['matiere-grasse'], ['laitier', 'fromage']]
          : [['fruit'], ['laitier'], ['oleagineux'], ['pain']];
        for (const role of roles) {
          if (role.some((c) => cats.has(c)) && role[0] !== 'legume') continue;
          // Le moins servi de la semaine d'abord.
          const i = [...e.ingredients].sort((a, b) => (dejaVus.get(a.aliment.id) ?? 0) - (dejaVus.get(b.aliment.id) ?? 0)).find(
            (x) => role.includes(categorieDe(x.aliment)) && !(estPrincipal(r) && estCerealeMatin(x.aliment)) && !lignes.some((l) => l.alimentId === x.aliment.id && l.repas === k) && (deSaison(x.aliment, mois) || frigo.has(x.aliment.id)),
          );
          const v = i && variableDe({ aliment: i.aliment, maxG: nb.has(i.aliment.id) && plafonds.has(i.aliment.id) ? 0 : plafonds.get(i.aliment.id) }, { facultatif: true, groupe: k });
          if (!i || !v) continue;
          vars.push(v);
          lignes.push({ alimentId: i.aliment.id, repas: k });
          if (plafonds.has(i.aliment.id)) nb.set(i.aliment.id, 1);
        }
      });
      if (souple) combi.forEach((_, k) => {
        const i = [...(e.maigres ?? [])]
          .filter((x) => (estPrincipal(repas[k]) || categorieDe(x.aliment) === 'laitier') && !lignes.some((l) => l.alimentId === x.aliment.id) && (deSaison(x.aliment, mois) || frigo.has(x.aliment.id)))
          .sort((a, b) => Number(frigo.has(b.aliment.id)) - Number(frigo.has(a.aliment.id)) || (dejaVus.get(a.aliment.id) ?? 0) - (dejaVus.get(b.aliment.id) ?? 0))[0];
        const v = i && variableDe({ aliment: i.aliment, maxG: plafonds.get(i.aliment.id) }, { facultatif: true, groupe: k });
        if (!v) return;
        vars.push(v);
        lignes.push({ alimentId: i.aliment.id, repas: k });
      });
      if (!vars.length) return;
      const besoinLegumes = e.legumes && repas.some(estPrincipal)
        ? { min: Math.max(0, e.legumes.min * (repas.filter(estPrincipal).length / 2) - (j.legumesDejaG ?? 0) * (repas.filter(estPrincipal).length === 2 ? 1 : 0)), max: e.legumes.max }
        : undefined;
      const s = resoudre(vars, {
        kcal: j.cible.kcal,
        proteinesG: j.cible.proteinesG > 0 ? j.cible.proteinesG : undefined,
        proteines: e.proteines ?? 'min',
        glucidesG: e.viserGlucides ? j.cible.glucidesG : undefined,
        lipidesG: j.cible.lipidesG,
        legumes: besoinLegumes,
        kcalGroupes,
        strict: souple,
      });
      const repasG = repas.flatMap((r, k): RepasGenere[] => {
        const l = lignes.map((x, i) => ({ ...x, grammes: s.grammes[i] })).filter((x) => x.repas === k && x.grammes > 0);
        if (!l.length) return [];
        const c = combi[k];
        const lignesR = l.map(({ alimentId, grammes }) => ({ alimentId, grammes }));
        const ajoute = c && lignesR.some((x) => !c.m.lignes.some((y) => y.alimentId === x.alimentId));
        return [{ repas: r, cle: c?.m.cle ?? cleComposition(lignesR.map((x) => x.alimentId)), nom: c?.m.nom ?? nomDeMenu(lignesR, e.aliments), lignes: lignesR, raisons: [...(c?.raisons ?? []), ...(ajoute ? ['complété pour atteindre l’objectif'] : [])] }];
      });
      const ecarts = ecartsDe(s.totaux, j.cible, e, s.legumesG, besoinLegumes);
      const principaux = combi.map((c, k) => (estPrincipal(repas[k]) ? c?.principal : undefined)).filter(Boolean);
      const doublon = principaux.length === 2 && principaux[0] === principaux[1] ? 8 : 0;
      const valeur = combi.reduce((t, c) => t + (c?.v ?? -2), 0) - Math.min(30, s.cout) - 6 * ecarts.length - doublon;
      // L'objectif passe avant les préférences : un menu qui le tient l'emporte toujours.
      const manque = manqueObjectif(s.totaux, j.cible);
      if (!meilleur || manque < meilleur.manque - 1e-9 || (manque <= meilleur.manque + 1e-9 && valeur > meilleur.valeur)) meilleur = { manque, valeur, repas: repasG, totaux: s.totaux, legumesG: s.legumesG, ecarts };
    };
    for (const combi of combis) essayer(combi, false);
    if (!meilleur || (meilleur as { manque: number }).manque > 0) for (const combi of combis) essayer(combi, true);
    const retenu = meilleur as { manque: number; valeur: number; repas: RepasGenere[]; totaux: Macros; legumesG: number; ecarts: string[] } | undefined;
    if (!retenu) continue;

    // 3. Ce que la journée consomme n'est plus disponible pour les suivantes.
    for (const r of retenu.repas) {
      servis.add(r.cle);
      const p = principalDe(r.lignes, e.aliments);
      if (p && estPrincipal(r.repas)) proteinesRecentes.push(p);
      for (const l of r.lignes) {
        if (estPrincipal(r.repas)) dejaVus.set(l.alimentId, (dejaVus.get(l.alimentId) ?? 0) + 1);
        const dispo = frigo.get(l.alimentId);
        if (dispo !== undefined) {
          if (dispo - l.grammes < 10) frigo.delete(l.alimentId);
          else frigo.set(l.alimentId, dispo - l.grammes);
        }
        if (plafonds.has(l.alimentId)) plafonds.set(l.alimentId, Math.max(0, plafonds.get(l.alimentId)! - l.grammes));
      }
    }
    res.push({ jour: j.jour, repas: retenu.repas, totaux: retenu.totaux, cible: j.cible, legumesG: retenu.legumesG, ecarts: retenu.ecarts });
  }
  return res;
}

function ecartsDe(t: Macros, cible: Macros, e: EntreeMenus, legumesG: number, legumes?: { min: number; max: number }): string[] {
  const r: string[] = [];
  const dk = t.kcal - cible.kcal;
  if (Math.abs(dk) > TOL_KCAL * cible.kcal + 1) r.push(`${Math.round(Math.abs(dk))} kcal ${dk > 0 ? 'de trop' : 'de moins que l’objectif'}`);
  if (cible.proteinesG > 0 && t.proteinesG < cible.proteinesG - 0.5) r.push(`${Math.ceil(cible.proteinesG - t.proteinesG)} g de protéines en moins`);
  if (e.viserGlucides && Math.abs(t.glucidesG - cible.glucidesG) > TOL_GLUCIDES + 0.5) r.push(`glucides à ${Math.round(t.glucidesG)} g pour ${Math.round(cible.glucidesG)} g`);
  if (legumes && (legumesG < legumes.min - 1 || legumesG > legumes.max + 1)) r.push(`${Math.round(legumesG)} g de légumes`);
  return r;
}
