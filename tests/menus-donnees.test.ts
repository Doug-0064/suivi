import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ajouterJours, jourLocal } from '../src/core/dates';
import { lirePlan } from '../src/core/import-plan';
import { COEFFICIENTS_DEFAUT } from '../src/core/reglages';
import { rechercher } from '../src/data/catalogue';
import { horodater } from '../src/data/db';
import * as depot from '../src/data/depot';
import { db } from '../src/data/depot';
import { mettreAuFrigo } from '../src/data/frigo';
import { appliquerMenus, besoinsCourses, bibliotheque, choisirMenu, contexteMenus, menuActuel, progression, proposerMenus, scoresMenus } from '../src/data/menus';
import type { EntreeRepas, PeseeEnr, Plat } from '../src/data/modele';
import { alimentsConnus, appliquerPlan } from '../src/data/plan';
import { estVirtuelle, garderSeance, supprimerSeance } from '../src/data/seances-plan';
import { proposer, validerSemaine } from '../src/data/semaine';
import { donneesDuJour } from '../src/ui/donnees';
import { classeurFictif } from './plan-fictif';

// Profil fictif de la section 4, réglages et repas fictifs.
const LUNDI = '2026-03-02';
const SEMAINE = Array.from({ length: 7 }, (_, i) => ajouterJours(LUNDI, i));
beforeAll(() => {
  const json = readFileSync('public/ciqual-2025.json', 'utf8');
  vi.stubGlobal('fetch', async () => ({ json: async () => JSON.parse(json) }));
});
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await depot.enregistrerProfil({ sexe: 'H', tailleCm: 180, naissance: '1976-01-01', objectifs: [{ date: '2026-08-01', poidsKg: 82 }], maintiens: [] });
  await depot.enregistrerCoefficients({ ...COEFFICIENTS_DEFAUT, proteinesG: 150, glucidesPalierG: 150 });
  await db.pesees.put(horodater<PeseeEnr>({ dateHeure: '2026-03-01T07:00', poidsKg: 90 }));
});

const menu = (id: string, nom: string, repasHabituel: Plat['repasHabituel'], lignes: [number, number, 'g' | 'u'][]) =>
  horodater<Plat>({ id, nom, repasHabituel, lignes: lignes.map(([c, quantite, type]) => ({ alimentId: `ciqual:${c}`, quantite, type })) });
const MENUS = [
  menu('m1', 'Poulet, riz et haricots verts', 'dejeuner', [[36018, 150, 'g'], [9104, 150, 'g'], [20071, 250, 'g'], [17270, 1, 'u']]),
  menu('m2', 'Cabillaud, pommes de terre et brocoli', 'diner', [[26023, 180, 'g'], [4003, 250, 'g'], [20304, 250, 'g'], [17270, 1, 'u']]),
  menu('m3', 'Fromage blanc, flocons et kiwi', 'petit-dejeuner', [[19646, 2, 'u'], [32140, 50, 'g'], [13021, 1, 'u']]),
];

describe('Menus de la semaine (V4)', () => {
  it('chaque jour tient son objectif : ± 5 % de calories, protéines, glucides ± 10 g, 600 à 800 g de légumes', async () => {
    await db.plats.bulkPut(MENUS);
    const x = await contexteMenus();
    const t0 = Date.now();
    const jours = proposerMenus(x, { jours: SEMAINE });
    const duree = Date.now() - t0;
    expect(jours).toHaveLength(7);
    for (const j of jours) {
      expect(j.ecarts).toEqual([]);
      expect(Math.abs(j.totaux.kcal - j.cible.kcal)).toBeLessThanOrEqual(j.cible.kcal * 0.05 + 1);
      expect(j.totaux.proteinesG).toBeGreaterThanOrEqual(149.5);
      expect(Math.abs(j.totaux.glucidesG - j.cible.glucidesG)).toBeLessThanOrEqual(10.5);
      expect(j.legumesG).toBeGreaterThanOrEqual(599);
      expect(j.legumesG).toBeLessThanOrEqual(801);
    }
    expect(duree).toBeLessThan(8000);
  });

  it('varie les plats, respecte les plafonds de la semaine et la saison', async () => {
    await db.plats.bulkPut(MENUS);
    const r = await db.reglages.get('reglages');
    await db.reglages.put({ ...r!, plafondsHebdo: [{ alimentId: 'ciqual:36018', quantite: 300, type: 'g' }] });
    const jours = proposerMenus(await contexteMenus(), { jours: SEMAINE });
    const poulet = jours.flatMap((j) => j.repas.flatMap((x) => x.lignes)).filter((l) => l.alimentId === 'ciqual:36018').reduce((s, l) => s + l.grammes, 0);
    expect(poulet).toBeLessThanOrEqual(300);
    const cles = jours.flatMap((j) => j.repas.filter((x) => x.repas === 'dejeuner' || x.repas === 'diner').map((x) => x.cle));
    expect(new Set(cles).size).toBeGreaterThanOrEqual(5);
  });

  it('préfère les aliments utilisés et ajoutés, et ce qu’il y a au frigo', async () => {
    await db.plats.bulkPut(MENUS);
    await depot.enregistrerAliments([{ nom: 'Escalope végétale fictive', kcal: 180, proteines: 25, lipides: 6, glucides: 5 }]);
    const id = (await depot.alimentsManuels())[0].id;
    await depot.modifierAliment(id, { categorie: 'viande' });
    await mettreAuFrigo(id, 400);
    const x = await contexteMenus();
    const jours = proposerMenus(x, { jours: SEMAINE });
    expect(jours.some((j) => j.repas.some((r) => r.lignes.some((l) => l.alimentId === id)))).toBe(true);
    const seul = proposerMenus(x, { jours: [LUNDI], seulementFrigo: true });
    for (const l of seul.flatMap((j) => j.repas.flatMap((r) => r.lignes))) expect(l.alimentId).toBe(id);
  });

  it('appliquer un menu crée des lignes prévues ; ce qui est mangé n’est jamais touché', async () => {
    await db.plats.bulkPut(MENUS);
    await depot.ajouterEntree({ jour: LUNDI, repas: 'dejeuner', alimentId: 'ciqual:36018', quantite: 150, type: 'g', origine: 'ajoute' });
    const [j] = proposerMenus(await contexteMenus(), { jours: [LUNDI] });
    expect(j.repas.map((r) => r.repas)).not.toContain('dejeuner');
    await appliquerMenus([j]);
    const d = await donneesDuJour(LUNDI, LUNDI);
    expect(d.lignes.filter((l) => l.confirme)).toHaveLength(1);
    expect(Math.abs(d.prevu.kcal + d.bilan!.consomme.kcal - d.bilan!.objectif.kcal)).toBeLessThan(d.bilan!.objectif.kcal * 0.06);
    // Une nouvelle proposition remplace les lignes prévues, sans doublon.
    const [k] = proposerMenus(await contexteMenus(), { jours: [LUNDI], graine: 2 });
    await appliquerMenus([k]);
    expect((await donneesDuJour(LUNDI, LUNDI)).lignes.filter((l) => !l.confirme)).toHaveLength(k.repas.flatMap((r) => r.lignes).length);
  });

  it('apprend : le menu mangé tel quel remonte, celui qu’on écarte descend', async () => {
    await db.plats.bulkPut(MENUS);
    const [j] = proposerMenus(await contexteMenus(), { jours: [LUNDI], repas: ['diner'] });
    await appliquerMenus([j]);
    const actuel = menuActuel(await contexteMenus(), LUNDI, 'diner')!;
    expect(actuel.cle).toBe(j.repas[0].cle);
    const [autre] = proposerMenus(await contexteMenus(), { jours: [LUNDI], repas: ['diner'], eviter: [actuel.cle], graine: 1 });
    await appliquerMenus([autre], true);
    await depot.confirmerRepas(LUNDI, 'diner');
    const x = await contexteMenus();
    const s = scoresMenus(x);
    expect(s.get(actuel.cle)!.score).toBe(-1);
    expect(s.get(autre.repas[0].cle)!.score).toBe(1);
    expect(progression(x, LUNDI).at(-1)).toMatchObject({ total: 2, telsQuels: 1 });
    await choisirMenu(actuel.cle, true);
    expect(bibliotheque(await contexteMenus()).filter((m) => m.misDeCote).map((m) => m.cle)).toEqual(actuel.cle.startsWith('menu:') ? [actuel.cle] : []);
  });

  it('la liste de courses additionne les repas prévus, une recette compte ses ingrédients', async () => {
    await db.plats.put(horodater<Plat>({ id: 'v', nom: 'Vinaigrette fictive', nature: 'plat', lignes: [{ alimentId: 'ciqual:17270', quantite: 30, type: 'g' }, { alimentId: 'ciqual:11018', quantite: 10, type: 'g' }] }));
    await depot.ajouterEntree({ jour: LUNDI, repas: 'diner', alimentId: 'plat:v', quantite: 20, type: 'g', origine: 'prevu', confirme: false });
    expect(besoinsCourses(await contexteMenus(), LUNDI, SEMAINE[6])).toEqual([
      { jour: LUNDI, alimentId: 'ciqual:17270', grammes: 15, mange: false },
      { jour: LUNDI, alimentId: 'ciqual:11018', grammes: 5, mange: false },
    ]);
  });
});

describe('Plats, frigo et séances', () => {
  it('un plat donne ses valeurs pour 100 g, poids fini compris, et se retrouve par la recherche', async () => {
    const lignes = [{ alimentId: 'ciqual:17270', quantite: 30, type: 'g' as const }, { alimentId: 'ciqual:11018', quantite: 70, type: 'g' as const }];
    await db.plats.bulkPut([horodater<Plat>({ id: 'a', nom: 'Sauce fictive', nature: 'plat', lignes }), horodater<Plat>({ id: 'b', nom: 'Sauce réduite fictive', nature: 'plat', lignes, poidsFiniG: 50 })]);
    const cat = await depot.catalogue();
    const huile = cat.get('ciqual:17270')!, vinaigre = cat.get('ciqual:11018')!;
    expect(cat.get('plat:a')!.lipides).toBeCloseTo(0.3 * huile.lipides! + 0.7 * (vinaigre.lipides ?? 0), 6);
    expect(cat.get('plat:b')!.kcal).toBeCloseTo(cat.get('plat:a')!.kcal! * 2, 6);
    expect(rechercher(cat.values(), 'sauce reduite')[0].id).toBe('plat:b');
  });

  it('supprimer un aliment ne change ni les journées, ni les plats, ni les menus ; il n’est plus proposé', async () => {
    const saisi = { nom: 'Escalope fictive', kcal: 180, proteines: 25, lipides: 6, glucides: 5 };
    const { ids: [id] } = await depot.enregistrerAliments([saisi]);
    await mettreAuFrigo(id, 300);
    await db.plats.bulkPut([
      horodater<Plat>({ id: 'r', nom: 'Recette fictive', nature: 'plat', lignes: [{ alimentId: id, quantite: 200, type: 'g' }] }),
      horodater<Plat>({ id: 'n', nom: 'Menu fictif', nature: 'menu', repasHabituel: 'diner', lignes: [{ alimentId: id, quantite: 150, type: 'g' }, { alimentId: 'ciqual:20071', quantite: 200, type: 'g' }] }),
    ]);
    await depot.ajouterEntree({ jour: LUNDI, repas: 'dejeuner', alimentId: id, quantite: 150, type: 'g', origine: 'ajoute' });
    await depot.ajouterEntree({ jour: LUNDI, repas: 'diner', platId: 'n', quantite: 1, type: 'u', origine: 'ajoute' });
    const avant = await donneesDuJour(LUNDI, LUNDI);
    const annuler = await depot.supprimerAliment(id);
    const apres = await donneesDuJour(LUNDI, LUNDI);
    expect(apres.lignes).toEqual(avant.lignes);
    expect(apres.bilan!.consomme).toEqual(avant.bilan!.consomme);
    const cat = await depot.catalogue();
    expect(cat.get('plat:r')!.kcal).toBeCloseTo(180);
    expect(rechercher(cat.values(), 'escalope fictive')).toEqual([]);
    const x = await contexteMenus();
    expect(x.frigo.has(id)).toBe(false);
    expect(bibliotheque(x).some((m) => m.nom === 'Menu fictif')).toBe(true);
    expect(proposerMenus(x, { jours: SEMAINE.slice(1) }).flatMap((j) => j.repas.flatMap((r) => r.lignes)).some((l) => l.alimentId === id)).toBe(false);
    await annuler();
    expect(rechercher((await depot.catalogue()).values(), 'escalope fictive')).toHaveLength(1);
    expect((await contexteMenus()).frigo.get(id)).toBe(300);
    // Supprimé puis réimporté : un nouvel aliment, sans toucher à l'ancien.
    await depot.supprimerAliment(id);
    expect(await depot.enregistrerAliments([{ ...saisi, kcal: 90 }])).toMatchObject({ ajoutes: 1 });
    expect((await donneesDuJour(LUNDI, LUNDI)).bilan!.consomme).toEqual(avant.bilan!.consomme);
  });

  it('un plat est un seul aliment dans la journée, un menu est détaillé', async () => {
    await db.plats.bulkPut([MENUS[0], horodater<Plat>({ id: 's', nom: 'Sauce fictive', nature: 'plat', lignes: MENUS[0].lignes })]);
    const base = { jour: LUNDI, repas: 'dejeuner' as const, type: 'u' as const, origine: 'ajoute' as const, quantite: 1 };
    await depot.ajouterEntree({ ...base, platId: 'm1' });
    await depot.ajouterEntree({ ...base, alimentId: 'plat:s' });
    const { lignes } = await donneesDuJour(LUNDI, LUNDI);
    expect(lignes).toHaveLength(5);
    const plat = lignes.find((l) => l.alimentId === 'plat:s')!;
    expect(plat.nom).toContain('Sauce fictive');
    expect(plat.apport.kcal).toBeCloseTo(lignes.filter((l) => l !== plat).reduce((s, l) => s + l.apport.kcal, 0), 3);
  });

  it('ce qui est mangé est déduit du frigo, et revient si on corrige', async () => {
    await mettreAuFrigo('ciqual:36018', 300);
    const jour = jourLocal();
    const e = horodater<EntreeRepas>({ jour, repas: 'diner', alimentId: 'ciqual:36018', quantite: 120, type: 'g', origine: 'ajoute', confirmeLe: new Date(Date.now() + 1000).toISOString() });
    await db.entrees.put(e);
    expect((await contexteMenus()).frigo.get('ciqual:36018')).toBeCloseTo(180);
    await depot.supprimer('entrees', e.id);
    expect((await contexteMenus()).frigo.get('ciqual:36018')).toBeCloseTo(300);
  });

  it('un jour passé, seule une séance faite compte ; à venir, la séance prévue compte', async () => {
    await garderSeance({ jour: LUNDI, type: 'renfo', statut: 'prevue', prevu: { dureeMin: 60 } });
    const avant = await donneesDuJour(LUNDI, LUNDI);
    const apres = await donneesDuJour(LUNDI, SEMAINE[3]);
    expect(avant.bilan!.objectif.kcal).toBeGreaterThan(apres.bilan!.objectif.kcal);
    await garderSeance({ ...apres.seances[0], statut: 'faite', reel: { dureeMin: 60 } });
    expect((await donneesDuJour(LUNDI, SEMAINE[3])).bilan!.objectif.kcal).toBeCloseTo(avant.bilan!.objectif.kcal);
  });

  it('une séance du plan importé s’affiche, se modifie et se supprime sans revenir', async () => {
    const lu = lirePlan(classeurFictif(), alimentsConnus(await depot.catalogue()));
    expect(lu.erreurs).toEqual([]);
    await appliquerPlan(db, lu, LUNDI);
    const mardi = SEMAINE[1];
    const [s] = (await donneesDuJour(mardi, LUNDI)).seances;
    expect(estVirtuelle(s)).toBe(true);
    await garderSeance({ ...s, paliers: [{ dureeMin: 10, pctFtp: 55 }, { dureeMin: 40, pctFtp: 70 }], prevu: { dureeMin: 50 } });
    const [m, ...reste] = (await donneesDuJour(mardi, LUNDI)).seances;
    expect(reste).toEqual([]);
    expect(m).toMatchObject({ prevu: { dureeMin: 50 }, paliers: [{ pctFtp: 55 }, { pctFtp: 70 }] });
    // Une nouvelle proposition de la semaine respecte la séance modifiée, puis sa suppression.
    await validerSemaine(db, (await proposer(db, LUNDI, LUNDI))!, LUNDI, false);
    expect((await donneesDuJour(mardi, LUNDI)).seances).toHaveLength(1);
    await supprimerSeance((await donneesDuJour(mardi, LUNDI)).seances[0]);
    await validerSemaine(db, (await proposer(db, LUNDI, LUNDI))!, LUNDI, false);
    expect((await donneesDuJour(mardi, LUNDI)).seances).toHaveLength(0);
  });
});
