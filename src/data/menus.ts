import { additionner, apportPour, MACROS_ZERO, quantiteEnGrammes } from '../core/aliments';
import { cleComposition, partTelQuel, scores, type MenuProposeVue, type RepasNote, type ScoreMenu } from '../core/apprentissage';
import { categorieDe, versQuantite, type AlimentClasse } from '../core/categories';
import { ajouterJours, ecartJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { estPrincipal, ORDRE_REPAS, type Ingredient, type LigneRepas, type NomRepas } from '../core/frigo';
import { bilanDuJour, type BilanJour } from '../core/journee';
import { genererMenus, nomDeMenu, type JourAFaire, type JourGenere, type MenuCandidat } from '../core/menus';
import type { Macros } from '../core/objectif';
import { palierGlucides, type JourSemaine } from '../core/plan';
import type { Coefficients } from '../core/reglages';
import { estMenu, idAlimentPlat, mesIngredients, type Aliment } from './catalogue';
import { horodater, maintenant } from './db';
import * as depot from './depot';
import { db } from './depot';
import { resteFrigo, versMapFrigo } from './frigo';
import { lignesVue, type LigneVue } from './lignes';
import { lirePlanEnr } from './plan';
import type { ComplementProteine, EntreeRepas, MenuProposeEnr, PlanEnr, Plat, PreferenceMenuEnr, Profil, Seance, SemaineEnr } from './modele';
import { seancesAffichees } from './seances-plan';
import { reglagesSemaine } from './semaine';

/**
 * Aliments courants de la table Ciqual, utilisés seulement quand il manque un rôle (légume, féculent…)
 * parmi les aliments habituels de l'utilisateur.
 */
export const ALIMENTS_DE_BASE = [
  36018, 36306, 26023, 26038, 26039, 6251, 22010, // volailles, poissons, bœuf 5 %, œuf
  20071, 20352, 20102, 20304, 20021, 20336, 20385, // légumes
  9104, 9811, 4003, 20360, 9341, // féculents et légumes secs
  7110, 32140, // pain complet, flocons d'avoine
  19646, 19593, 12115, // laitages, fromage
  13005, 13039, 13034, // fruits
  15000, 17270, // amandes, huile d'olive
].map((c) => `ciqual:${c}`);

export interface ContexteMenus {
  profil?: Profil;
  c: Coefficients;
  cat: Map<string, Aliment>;
  plats: Map<string, Plat>;
  plan?: PlanEnr;
  menusType: Set<string>;
  usages: Map<string, number>;
  entrees: EntreeRepas[];
  seances: Seance[];
  pesees: Awaited<ReturnType<typeof depot.pesees>>;
  semainesPreparees: Set<Jour>;
  semaines: Map<Jour, SemaineEnr>;
  frigo: Map<string, number | undefined>;
  plafonds: { alimentId: string; grammes: number }[];
  /** Complément de protéines des jours intenses, s'il est activé et toujours dans les aliments. */
  complement?: ComplementProteine;
  proposes: MenuProposeEnr[];
  preferences: PreferenceMenuEnr[];
}

const actifs = <T extends { supprime?: boolean }>(l: T[]) => l.filter((e) => !e.supprime);

/** Tout ce qui sert à proposer des menus. Les lectures partent ensemble, pour rester observables. */
export async function contexteMenus(): Promise<ContexteMenus> {
  const [profil, c, cat, plats, plan, usages, entrees, seances, pesees, semaines, frigo, reglages, proposes, preferences] = await Promise.all([
    depot.lireProfil(),
    depot.lireCoefficients(),
    depot.catalogue(),
    depot.platsParId(),
    lirePlanEnr(db),
    depot.usages(),
    db.entrees.toArray(),
    db.seances.toArray(),
    depot.pesees(),
    db.semaines.toArray(),
    db.frigo.toArray(),
    db.reglages.get('reglages'),
    db.menusProposes.toArray(),
    db.preferencesMenus.toArray(),
  ]);
  const p = plan;
  const menusType = depot.idsMenusType(p);
  const comp = reglages?.complement;
  return {
    profil,
    c,
    cat,
    plats,
    plan: p,
    menusType,
    usages,
    entrees,
    seances,
    pesees,
    semaines: new Map(semaines.map((s) => [s.debut, s])),
    semainesPreparees: new Set(actifs(semaines).map((s) => s.debut)),
    frigo: versMapFrigo(resteFrigo(frigo, entrees, cat, plats, menusType)),
    plafonds: (reglages?.plafondsHebdo ?? []).flatMap((x) => {
      const a = cat.get(x.alimentId);
      if (!a) return [];
      return [{ alimentId: x.alimentId, grammes: enGrammes(x.quantite, x.type, a) }];
    }),
    complement: comp?.actif && comp.doseG > 0 && cat.has(comp.alimentId) && !cat.get(comp.alimentId)!.masque ? comp : undefined,
    proposes: actifs(proposes),
    preferences: actifs(preferences),
  };
}

function enGrammes(q: number, type: 'g' | 'u', a: Aliment): number {
  try {
    return quantiteEnGrammes(q, type, a);
  } catch {
    return 0;
  }
}

export const enLigneRepas = (l: LigneVue, cat: Map<string, Aliment>): LigneRepas[] => {
  const a = l.alimentId ? cat.get(l.alimentId) : undefined;
  return a ? [{ alimentId: a.id, grammes: enGrammes(l.quantite, l.type, a) }] : [];
};

const lignesDe = (x: Pick<ContexteMenus, 'plats' | 'cat' | 'menusType'>, e: EntreeRepas[]) => lignesVue(e, x.cat, x.plats, x.menusType);
const CLE_PLAT = 'menu:';

/** Bilan d'un jour (objectif, coût et intensité des activités), avec les séances enregistrées ou, à défaut, celles du plan. */
export function bilanDe(x: ContexteMenus, jour: Jour): BilanJour | undefined {
  if (!x.profil) return undefined;
  const cles = new Set(x.seances.flatMap((s) => (s.planCle ? [s.planCle] : [])));
  const s = seancesAffichees(jour, x.seances, x.plan, x.semainesPreparees.has(lundiDe(jour)), cles, x.profil.ftpW);
  return bilanDuJour(jour, x.profil, x.pesees, s, { kcal: 0, proteinesG: 0, lipidesG: 0, glucidesG: 0 }, palierGlucides(reglagesSemaine(x.c, x.semaines.get(lundiDe(jour))), x.plan?.blocs, jour));
}

// ---- Apprentissage ---------------------------------------------------------------------------

/** Repas notés, un par jour et par repas, avec les emplacements proposés dont tout a été supprimé. */
export function repasNotes(x: ContexteMenus): RepasNote[] {
  const m = new Map<string, RepasNote>();
  const de = (jour: Jour, repas: NomRepas) => {
    const k = `${jour}|${repas}`;
    if (!m.has(k)) m.set(k, { jour, repas, lignes: [], enAttente: 0 });
    return m.get(k)!;
  };
  for (const p of x.proposes) if (!p.annule) de(p.jour, p.repas);
  for (const e of x.entrees) {
    if (e.supprime) continue;
    const n = de(e.jour, e.repas);
    if (e.confirme === false) n.enAttente++;
    else for (const l of lignesDe(x, [e])) n.lignes.push(...enLigneRepas(l, x.cat));
  }
  return [...m.values()];
}

const signature = (ids: string[]) => [...new Set(ids)].sort().join('+');

export function scoresMenus(x: ContexteMenus): Map<string, ScoreMenu> {
  const parSignature = new Map([...x.plats.values()].filter((p) => !p.supprime && estMenu(p, x.menusType)).map((p) => [signature(p.lignes.map((l) => l.alimentId)), CLE_PLAT + p.id]));
  return scores({
    proposes: x.proposes as MenuProposeVue[],
    notes: repasNotes(x),
    cleConnue: (ids) => parSignature.get(signature(ids)),
    preferences: x.preferences.map((p) => ({ cle: p.id, ecarte: p.ecarte, le: p.le })),
  });
}

export interface MenuBibliotheque extends MenuCandidat {
  misDeCote: boolean;
  infos?: ScoreMenu;
}

/** Bibliothèque : menus enregistrés ou importés, puis repas réellement mangés au moins une fois. */
export function bibliotheque(x: ContexteMenus): MenuBibliotheque[] {
  const s = scoresMenus(x);
  const res = new Map<string, MenuBibliotheque>();
  for (const p of x.plats.values()) {
    if (p.supprime || !estMenu(p, x.menusType)) continue;
    const cle = CLE_PLAT + p.id;
    const repasType = new Set((x.plan?.menus ?? []).filter((m) => m.platId === p.id).map((m) => m.repas));
    if (p.repasHabituel) repasType.add(p.repasHabituel);
    // Un plat du déjeuner peut servir au dîner, et inversement.
    if ([...repasType].some(estPrincipal)) repasType.add('dejeuner').add('diner');
    const lignes = p.lignes.flatMap((l) => (x.cat.has(l.alimentId) ? [{ alimentId: l.alimentId, grammes: enGrammes(l.quantite, l.type, x.cat.get(l.alimentId)!) }] : []));
    const i = s.get(cle);
    res.set(cle, { cle, nom: p.nom, repas: [...repasType], lignes, score: i?.score ?? 0, enregistre: true, misDeCote: i?.misDeCote ?? false, infos: i });
  }
  const signatures = new Set([...res.values()].map((m) => cleComposition(m.lignes.map((l) => l.alimentId))));
  for (const n of repasNotes(x).sort((a, b) => a.jour.localeCompare(b.jour))) {
    // Le complément des jours intenses est ajouté à part : il ne fait pas partie des menus appris.
    const lignesN = n.lignes.filter((l) => l.alimentId !== x.complement?.alimentId);
    const ids = [...new Set(lignesN.map((l) => l.alimentId))];
    if (ids.length < 2) continue;
    const cle = cleComposition(ids);
    if (signatures.has(cle)) continue;
    const i = s.get(cle);
    const somme = new Map<string, number>();
    for (const l of lignesN) somme.set(l.alimentId, (somme.get(l.alimentId) ?? 0) + l.grammes);
    const repas = new Set([...(res.get(cle)?.repas ?? []), n.repas]);
    if (estPrincipal(n.repas)) repas.add('dejeuner').add('diner');
    const lignes = [...somme].map(([alimentId, grammes]) => ({ alimentId, grammes }));
    res.set(cle, { cle, nom: nomDeMenu(lignes, x.cat), repas: [...repas], lignes, score: i?.score ?? 0, misDeCote: i?.misDeCote ?? false, infos: i });
  }
  return [...res.values()].sort((a, b) => b.score - a.score || a.nom.localeCompare(b.nom, 'fr'));
}

/** Mes ingrédients, les plus utilisés d'abord, complétés par des aliments courants pour les rôles absents. */
export function ingredientsHabituels(x: ContexteMenus): Ingredient[] {
  const lignesPlats = [...x.plats.values()].filter((p) => !p.supprime).flatMap((p) => p.lignes);
  const ids = new Set(x.frigo.keys());
  const miens = mesIngredients(x.cat, x.usages, lignesPlats);
  const l = [...miens, ...[...ids].flatMap((id) => (miens.some((a) => a.id === id) ? [] : [x.cat.get(id)!]))].filter((a) => !a.masque && a.id !== x.complement?.alimentId && (a.kcal !== null || a.proteines !== null));
  // Un aliment ajouté ou favori passe avant un aliment de la base Anses peu utilisé.
  const pref = (a: Aliment) => (x.usages.get(a.id) ?? 0) + (a.favori ? 5 : 0) + (a.source !== 'ciqual' ? 3 : 0);
  const res: Ingredient[] = l.map((a) => ({ aliment: a, preference: pref(a) })).sort((a, b) => b.preference! - a.preference!);
  const nb = new Map<string, number>();
  for (const i of res) nb.set(categorieDe(i.aliment), (nb.get(categorieDe(i.aliment)) ?? 0) + 1);
  const principaux = ['viande', 'poisson', 'oeuf'];
  const nbPrincipaux = () => principaux.reduce((s, c) => s + (nb.get(c) ?? 0), 0);
  for (const id of ALIMENTS_DE_BASE) {
    const a = x.cat.get(id);
    if (!a || res.some((i) => i.aliment.id === id)) continue;
    const cat = categorieDe(a);
    const assez = principaux.includes(cat) ? nbPrincipaux() >= 4 : (nb.get(cat) ?? 0) >= (cat === 'legume' ? 4 : 2);
    if (assez) continue;
    res.push({ aliment: a, preference: -5 });
    nb.set(cat, (nb.get(cat) ?? 0) + 1);
  }
  return res;
}

/** Protéines maigres (au moins 13 g pour 100 kcal) : celles de l'utilisateur, puis les aliments courants. */
function maigres(x: ContexteMenus): Ingredient[] {
  const base = ALIMENTS_DE_BASE.flatMap((id) => (x.cat.has(id) ? [{ aliment: x.cat.get(id)! }] : []));
  const l = new Map([...ingredientsHabituels(x), ...base].map((i) => [i.aliment.id, i]));
  return [...l.values()].filter(({ aliment: a }) => !x.cat.get(a.id)?.masque && ['viande', 'poisson', 'laitier'].includes(categorieDe(a)) && (a.proteines ?? 0) >= 6 && (a.proteines ?? 0) >= 0.13 * (a.kcal ?? Infinity));
}

// ---- Génération ------------------------------------------------------------------------------

export interface DemandeMenus {
  jours: Jour[];
  /** Repas à refaire ; par défaut, ceux qui n'ont rien de noté comme mangé. */
  repas?: NomRepas[];
  /** N'utiliser que ce qu'il y a au frigo. */
  seulementFrigo?: boolean;
  /** Ne pas reproposer ces menus. */
  eviter?: string[];
  graine?: number;
  /** Garder les plats prévus et n'ajuster que les quantités. */
  garderPlats?: boolean;
}

export function proposerMenus(x: ContexteMenus, d: DemandeMenus): JourGenere[] {
  if (!d.jours.length) return [];
  const lundi = lundiDe(d.jours[0]);
  const dimanche = ajouterJours(lundi, 6);
  // Un menu qui contient un aliment supprimé reste dans la bibliothèque, mais n'est plus proposé.
  const biblio = bibliotheque(x).filter((m) => !m.misDeCote && m.lignes.every((l) => !x.cat.get(l.alimentId)!.masque));
  const jours: JourAFaire[] = [];
  const mange = new Map<string, number>();
  const aRefaire = new Set<string>();
  /** Jours où le complément de protéines est prévu. */
  const avecDose = new Set<Jour>();

  const parJour = new Map<Jour, EntreeRepas[]>();
  for (const e of x.entrees) if (!e.supprime && e.jour >= lundi && e.jour <= dimanche) parJour.set(e.jour, [...(parJour.get(e.jour) ?? []), e]);

  for (const jour of d.jours) {
    const bilan = bilanDe(x, jour);
    if (!bilan) continue;
    const { objectif } = bilan;
    const entrees = parJour.get(jour) ?? [];
    const repas = ORDRE_REPAS.filter((r) => (d.repas ? d.repas.includes(r) : true) && !entrees.some((e) => e.repas === r && e.confirme !== false) && (!d.garderPlats || entrees.some((e) => e.repas === r)));
    repas.forEach((r) => aRefaire.add(`${jour}|${r}`));
    // Ce qui est mangé, et ce qui est prévu dans les repas qu'on ne refait pas, est déduit de la cible.
    const gardes = lignesDe(x, entrees.filter((e) => !repas.includes(e.repas)));
    const t = additionner(gardes.map((l) => l.apport));
    // Jour d'activité intense : le complément de protéines entre dans la collation, les repas couvrent le reste.
    const cp = x.complement;
    const collationLibre = !entrees.some((e) => e.repas === 'collation' && (e.confirme !== false || !aRefaire.has(`${jour}|collation`)));
    const dejaPris = gardes.some((l) => l.alimentId === cp?.alimentId);
    const avecComplement = !!cp && bilan.intense && !dejaPris && collationLibre && (!d.repas || d.repas.includes('collation')) && (!d.seulementFrigo || x.frigo.has(cp.alimentId));
    const dose = avecComplement ? apportPour(cp!.doseG, 'g', x.cat.get(cp!.alimentId)!) : MACROS_ZERO;
    if (avecComplement) avecDose.add(jour);
    const cible = {
      kcal: Math.max(0, objectif.kcal - t.kcal - dose.kcal),
      proteinesG: Math.max(0, objectif.proteinesG - t.proteinesG - dose.proteinesG),
      lipidesG: Math.max(0, objectif.lipidesG - t.lipidesG - dose.lipidesG),
      glucidesG: Math.max(0, objectif.glucidesG - t.glucidesG - dose.glucidesG),
    };
    if (!repas.length || cible.kcal < 50) continue;
    const legumesDejaG = gardes.flatMap((l) => enLigneRepas(l, x.cat)).filter((l) => categorieDe(x.cat.get(l.alimentId)!) === 'legume').reduce((s, l) => s + l.grammes, 0);
    const js = ecartJours(lundiDe(jour), jour) as JourSemaine;
    const menusType = Object.fromEntries((x.plan?.menus ?? []).filter((m) => m.jour === js).map((m) => [m.repas, CLE_PLAT + m.platId]));
    jours.push({ jour, cible, repas, legumesDejaG, menusType });
  }

  // Plafonds hebdomadaires : moins ce que la semaine contient déjà, hors repas à refaire.
  const dejaServis: string[] = [];
  for (const [jour, entrees] of parJour) {
    for (const e of entrees) {
      if (aRefaire.has(`${jour}|${e.repas}`)) continue;
      for (const l of lignesDe(x, [e]).flatMap((v) => enLigneRepas(v, x.cat))) mange.set(l.alimentId, (mange.get(l.alimentId) ?? 0) + l.grammes);
    }
  }
  for (const p of x.proposes) if (!p.annule && !p.refuse && p.jour >= lundi && p.jour <= dimanche && !aRefaire.has(`${p.jour}|${p.repas}`)) dejaServis.push(p.cle);
  const plafonds = new Map(x.plafonds.map((p) => [p.alimentId, Math.max(0, p.grammes - (mange.get(p.alimentId) ?? 0))]));

  const auFrigo = (id: string) => x.frigo.has(id);
  const commun = (graine?: number) => ({
    ingredients: ingredientsHabituels(x),
    aliments: x.cat as Map<string, AlimentClasse>,
    frigo: x.frigo,
    viserGlucides: x.c.glucidesPalierG > 0 || !!x.plan?.blocs.some((b) => d.jours[0] <= b.fin && d.jours[0] >= b.debut),
    legumes: { min: x.c.legumesMinG, max: x.c.legumesMaxG },
    graine,
    maigres: maigres(x).filter((i) => !d.seulementFrigo || auFrigo(i.aliment.id)),
  });
  const ajouterComplement = (j: JourGenere): JourGenere => {
    if (!avecDose.has(j.jour)) return j;
    const { alimentId, doseG } = x.complement!;
    const dose = apportPour(doseG, 'g', x.cat.get(alimentId)!);
    const ligne = { alimentId, grammes: doseG };
    const raison = 'protéines en plus : activité intense';
    const collation = j.repas.find((r) => r.repas === 'collation');
    return {
      ...j,
      totaux: additionner([j.totaux, dose]),
      cible: additionner([j.cible, dose]),
      repas: collation
        ? j.repas.map((r) => (r === collation ? { ...r, lignes: [...r.lignes, ligne], raisons: [...r.raisons, raison] } : r))
        : [...j.repas, { repas: 'collation', cle: cleComposition([alimentId]), nom: nomDeMenu([ligne], x.cat), lignes: [ligne], raisons: [raison] }],
    };
  };
  let ingredients = ingredientsHabituels(x);
  let menus: MenuCandidat[] = biblio;
  if (d.seulementFrigo) {
    ingredients = ingredients.filter((i) => auFrigo(i.aliment.id)).map((i) => ({ ...i, dispoG: x.frigo.get(i.aliment.id) }));
    menus = biblio.filter((m) => m.lignes.every((l) => auFrigo(l.alimentId)));
  }
  if (d.garderPlats) return d.jours.flatMap((jour) => {
    const j = jours.find((y) => y.jour === jour);
    if (!j) return [];
    const entrees = parJour.get(jour) ?? [];
    const gardes: MenuCandidat[] = j.repas.flatMap((r) => {
      const lignes = lignesDe(x, entrees.filter((e) => e.repas === r)).flatMap((v) => enLigneRepas(v, x.cat)).filter((l) => l.alimentId !== x.complement?.alimentId);
      const m = menuActuel(x, jour, r);
      return lignes.length ? [{ cle: m?.cle ?? cleComposition(lignes.map((l) => l.alimentId)), nom: m?.nom ?? nomDeMenu(lignes, x.cat), repas: [r], lignes, score: 0 }] : [];
    });
    const res = genererMenus({ ...commun(d.graine), jours: [{ ...j, repas: j.repas.filter((r) => gardes.some((m) => m.repas[0] === r)) }], bibliotheque: gardes, plafonds, garder: true });
    const ajuste = res[0] ?? { jour, repas: [], totaux: MACROS_ZERO, cible: j.cible, legumesG: 0, ecarts: [] };
    for (const r of ajuste.repas) r.raisons = ['quantités ajustées à tes activités'];
    // Une collation réduite au complément disparaît quand il n'a plus lieu d'être.
    if (j.repas.includes('collation') && !ajuste.repas.some((r) => r.repas === 'collation') && !avecDose.has(jour)) ajuste.repas.push({ repas: 'collation', cle: '', nom: '', lignes: [], raisons: [] });
    return [ajouterComplement(ajuste)];
  });
  return genererMenus({
    ...commun(d.graine),
    jours,
    bibliotheque: menus,
    ingredients,
    // Frigo seul : la quantité disponible est aussi un plafond.
    plafonds: d.seulementFrigo ? new Map([...plafonds, ...[...x.frigo].flatMap(([id, g]) => (g === undefined ? [] : [[id, Math.min(g, plafonds.get(id) ?? Infinity)] as [string, number]]))]) : plafonds,
    dejaServis,
    eviter: d.eviter,
  }).map(ajouterComplement);
}

/**
 * Enregistre des menus proposés comme repas prévus. Les lignes prévues des mêmes repas sont remplacées ;
 * ce qui est noté comme mangé n'est jamais touché. `refus` : l'utilisateur a écarté l'ancien menu.
 */
export async function appliquerMenus(jours: Pick<JourGenere, 'jour' | 'repas'>[], refus = false): Promise<void> {
  const cat = await depot.catalogue();
  const t = maintenant();
  await db.transaction('rw', db.entrees, db.menusProposes, async () => {
    for (const j of jours) {
      const entrees = actifs(await db.entrees.where('jour').equals(j.jour).toArray());
      const anciens = actifs(await db.menusProposes.where('jour').equals(j.jour).toArray());
      let rang = 0;
      for (const r of j.repas) {
        const duRepas = entrees.filter((e) => e.repas === r.repas);
        if (duRepas.some((e) => e.confirme !== false)) continue;
        await db.entrees.bulkPut(duRepas.map((e) => ({ ...e, supprime: true, modifieLe: t })));
        await db.menusProposes.bulkPut(
          anciens.filter((p) => p.repas === r.repas && !p.annule && !p.refuse).map((p) => ({ ...p, ...(refus && p.cle !== r.cle ? { refuse: true } : { annule: true }), modifieLe: t })),
        );
        if (!r.lignes.length) continue;
        const p = horodater<MenuProposeEnr>({ jour: j.jour, repas: r.repas, cle: r.cle, nom: r.nom, lignes: r.lignes, raisons: r.raisons });
        await db.menusProposes.put(p);
        await db.entrees.bulkPut(
          r.lignes.map((l) =>
            horodater<EntreeRepas>({
              creeLe: new Date(Date.parse(t) + rang++).toISOString(),
              jour: j.jour,
              repas: r.repas,
              alimentId: l.alimentId,
              ...versQuantite(l.grammes, cat.get(l.alimentId) ?? { uniteDefaut: 'g' }),
              origine: 'prevu',
              confirme: false,
              propositionId: p.id,
            }),
          ),
        );
      }
    }
  });
}

/** Le menu actuellement prévu pour un repas, pour en demander un autre. */
export function menuActuel(x: ContexteMenus, jour: Jour, repas: NomRepas): MenuProposeEnr | undefined {
  return x.proposes.filter((p) => p.jour === jour && p.repas === repas && !p.annule && !p.refuse).at(-1);
}

/** Récupère un menu mis de côté, ou en écarte un. */
export async function choisirMenu(cle: string, ecarte: boolean) {
  const ancien = await db.preferencesMenus.get(cle);
  await db.preferencesMenus.put(horodater<PreferenceMenuEnr>({ id: cle, creeLe: ancien?.creeLe, ecarte, le: jourLocal() }));
}

export function progression(x: ContexteMenus, aujourdhui: Jour) {
  return partTelQuel(x.proposes as MenuProposeVue[], repasNotes(x), lundiDe(aujourdhui));
}

// ---- Courses ----------------------------------------------------------------------------------

/**
 * Ce qu'il faut pour les repas prévus ; une recette absente du frigo compte ses ingrédients. `avecManges` garde aussi
 * les repas du menu déjà mangés, pour que la liste de la semaine reste complète et consultable.
 */
export function besoinsCourses(x: Pick<ContexteMenus, 'plats' | 'cat' | 'entrees' | 'menusType' | 'frigo'>, debut: Jour, fin: Jour, avecManges = false): { jour: Jour; alimentId: string; grammes: number; mange: boolean }[] {
  const plat = (id: string) => [...x.plats.values()].find((p) => idAlimentPlat(p.id) === id);
  const deplier = (alimentId: string, g: number, niveau = 0): LigneRepas[] => {
    const p = plat(alimentId);
    const a = x.cat.get(alimentId);
    if (!p || !a?.poidsUnitaireG || x.frigo.has(alimentId) || niveau > 4) return [{ alimentId, grammes: g }];
    const f = g / a.poidsUnitaireG;
    return p.lignes.flatMap((l) => (x.cat.has(l.alimentId) ? deplier(l.alimentId, enGrammes(l.quantite, l.type, x.cat.get(l.alimentId)!) * f, niveau + 1) : []));
  };
  return x.entrees
    .filter((e) => !e.supprime && (e.confirme === false || (avecManges && e.origine !== 'ajoute')) && e.jour >= debut && e.jour <= fin)
    .flatMap((e) => lignesDe(x, [e]).flatMap((v) => enLigneRepas(v, x.cat)).flatMap((l) => deplier(l.alimentId, l.grammes)).map((l) => ({ jour: e.jour, ...l, mange: e.confirme !== false })));
}
