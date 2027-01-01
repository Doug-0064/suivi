import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ajouterJours } from '../src/core/dates';
import { SEMAINE_TYPE_DEFAUT } from '../src/core/entrainement';
import { estIntense } from '../src/core/journee';
import { repartirMacros } from '../src/core/objectif';
import { COEFFICIENTS_DEFAUT } from '../src/core/reglages';
import { activerWhey, WHEY } from '../src/data/complement';
import { cocherCourse, rangerCourses } from '../src/data/courses';
import { horodater } from '../src/data/db';
import * as depot from '../src/data/depot';
import { db } from '../src/data/depot';
import { mettreAuFrigo } from '../src/data/frigo';
import { bilanDe, contexteMenus } from '../src/data/menus';
import type { PeseeEnr } from '../src/data/modele';
import { changerCharge, lirePlanEnr, modifierPlan } from '../src/data/plan';
import { ajusterJours, autreIdee, calculerRepas, coursesSemaine, frigoPour, semaineRepas, validerActivites } from '../src/data/repas-semaine';
import { garderSeance } from '../src/data/seances-plan';
import { preparerSemaine, rouvrirSemaine, semaineValidee } from '../src/data/semaine';
import { donneesDuJour } from '../src/ui/donnees';
import { C } from './profil-fictif';

// Profil fictif de la section 4, plan et réglages fictifs.
const LUNDI = '2026-03-02';
const DIMANCHE = '2026-03-08';
const SUIVANT = '2026-03-09';
beforeAll(() => {
  const json = readFileSync('public/ciqual-2025.json', 'utf8');
  vi.stubGlobal('fetch', async () => ({ json: async () => JSON.parse(json) }));
});
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await depot.enregistrerProfil({ sexe: 'H', tailleCm: 180, naissance: '1976-01-01', objectifs: [{ date: '2026-08-01', poidsKg: 82 }], maintiens: [], ftpW: 200 });
  await depot.enregistrerCoefficients({ ...COEFFICIENTS_DEFAUT, proteinesG: 150, glucidesPalierG: 150 });
  await db.pesees.put(horodater<PeseeEnr>({ dateHeure: '2026-03-01T07:00', poidsKg: 90 }));
  await modifierPlan(db, () => ({ blocs: [{ nom: 'B1', debut: LUNDI, fin: '2026-04-12', glucidesG: 160, velo: { dureeMin: 180 }, rando: { distanceKm: 14, denivelePositifM: 900, dureeMin: 300 } }], semaineType: SEMAINE_TYPE_DEFAUT }));
});
const semaine = async (lundi = LUNDI, aujourdhui = LUNDI) => semaineRepas(await contexteMenus(), lundi, aujourdhui, await db.semaines.get(lundi));
const courses = async (lundi = LUNDI, aujourdhui = LUNDI) =>
  coursesSemaine(await contexteMenus(), lundi, aujourdhui, (await db.semaines.get(lundi))?.repas, await db.courses.where('semaine').equals(lundi).toArray()).flatMap((g) => g.articles);

describe('Jours d’activité intense', () => {
  it('ajoute des protéines, sauf si l’objectif de protéines n’est pas saisi', () => {
    expect(repartirMacros(2600, 60, C, true).proteinesG).toBe(C.proteinesG + 20);
    expect(repartirMacros(2600, 60, C).proteinesG).toBe(C.proteinesG);
    expect(repartirMacros(2600, 60, { ...C, proteinesG: 0 }, true).proteinesG).toBe(0);
  });
  it('reconnaît une activité intense', () => {
    expect(estIntense({ statut: 'prevue', dure: true }, 100, C)).toBe(true);
    expect(estIntense({ statut: 'prevue', travail: 'intervalles' }, 100, C)).toBe(true);
    expect(estIntense({ statut: 'prevue', travail: 'endurance' }, 599, C)).toBe(false);
    expect(estIntense({ statut: 'prevue', travail: 'endurance' }, 600, C)).toBe(true);
    expect(estIntense({ statut: 'annulee', dure: true }, 900, C)).toBe(false);
  });
});

describe('Validation des activités puis repas', () => {
  it('aucun repas avant la validation ; ensuite chaque jour tient son objectif, activités comprises', async () => {
    expect((await semaine()).visible).toBe(false);
    expect(await validerActivites(LUNDI, LUNDI)).toBe(7);
    const s = await semaine();
    expect(s).toMatchObject({ visible: true, validee: true });
    expect(s.jours.flatMap((j) => j.ecarts)).toEqual([]);
    expect(s.jours.some((j) => j.change)).toBe(false);
    const repos = s.jours[2], rando = s.jours[6];
    expect(rando.activite.intense).toBe(true);
    expect(rando.total.kcal).toBeGreaterThan(repos.total.kcal + 500);
    expect(rando.total.proteinesG).toBeGreaterThanOrEqual(165);
    expect((await db.seances.toArray()).filter((x) => x.semaine === LUNDI)).toHaveLength(5);
    expect(await semaineValidee(db, LUNDI)).toBe(true);
    // « Aujourd'hui » et « Journal » montrent les mêmes repas.
    expect((await donneesDuJour(DIMANCHE, LUNDI)).prevu.kcal).toBeCloseTo(rando.total.kcal);
  }, 30000);

  it('une activité modifiée avant la validation est gardée, et les semaines lointaines suivent le plan', async () => {
    const p = await preparerSemaine(db, LUNDI, LUNDI);
    const velo = p.seances.find((s) => s.type === 'velo')!;
    await garderSeance({ jour: velo.date, type: 'velo', statut: 'prevue', prevu: { dureeMin: 50 }, nom: velo.nom, planCle: `${velo.date}|velo|${velo.nom}` });
    await validerActivites(LUNDI, LUNDI);
    const velos = (await db.seances.toArray()).filter((s) => s.type === 'velo' && !s.supprime);
    expect(velos.map((s) => s.prevu.dureeMin)).toEqual([50]);
    const loin = await preparerSemaine(db, '2026-03-30', LUNDI);
    expect(loin.seances.find((s) => s.type === 'velo')!.valeurs.dureeMin).toBe((await lirePlanEnr(db))!.seances.find((s) => s.type === 'velo' && s.date === '2026-04-04')!.valeurs.dureeMin);
  }, 30000);

  it('sans plan, une semaine se valide quand même', async () => {
    await db.plan.clear();
    expect((await preparerSemaine(db, LUNDI, LUNDI)).seances).toEqual([]);
    expect(await validerActivites(LUNDI, LUNDI)).toBe(7);
  }, 30000);

  it('une activité changée après coup est signalée ; ajuster garde les plats et retombe sur l’objectif', async () => {
    await validerActivites(LUNDI, LUNDI);
    const avant = (await semaine()).jours[2];
    await garderSeance({ jour: avant.jour, type: 'renfo', statut: 'prevue', prevu: { dureeMin: 75 } });
    const s = await semaine();
    expect(s.jours.filter((j) => j.change).map((j) => j.jour)).toEqual([avant.jour]);
    expect(s.jours[2].total.kcal).toBeCloseTo(avant.total.kcal);
    await ajusterJours([avant.jour]);
    const apres = (await semaine()).jours[2];
    expect(apres).toMatchObject({ change: false, ecarts: [] });
    expect(apres.total.kcal).toBeGreaterThan(avant.total.kcal + 200);
    const principaux = (j: typeof apres) => j.lignes.filter((l) => l.entree.repas === 'dejeuner').map((l) => l.alimentId);
    expect(principaux(apres)).toEqual(expect.arrayContaining(principaux(avant)));
  }, 30000);

  it('rouvrir puis revalider ne double ni les activités ni les repas', async () => {
    await validerActivites(LUNDI, LUNDI);
    await rouvrirSemaine(db, LUNDI);
    expect(await semaineValidee(db, LUNDI)).toBe(false);
    await validerActivites(LUNDI, LUNDI);
    expect((await db.seances.toArray()).filter((s) => !s.supprime)).toHaveLength(5);
    expect((await semaine()).jours.flatMap((j) => j.ecarts)).toEqual([]);
  }, 30000);

  it('alléger une semaine allège le vélo et la randonnée ensemble', async () => {
    const de = async () => Object.fromEntries((await preparerSemaine(db, '2026-03-30', LUNDI)).seances.map((s) => [s.type, s.valeurs.dureeMin!]));
    const avant = await de();
    await changerCharge(db, '2026-03-30', 'allegee');
    const apres = await de();
    expect(apres.velo).toBeLessThan(avant.velo);
    expect(apres.rando).toBeLessThan(avant.rando);
    expect(apres.hometrainer).toBeLessThan(avant.hometrainer);
    expect(apres).toMatchObject({ renfo: avant.renfo, cardio: avant.cardio });
  });
});

describe('Whey des jours intenses', () => {
  it('entre dans la collation des seuls jours intenses, et en sort si l’activité est annulée', async () => {
    await activerWhey();
    const id = (await depot.alimentsManuels()).find((a) => a.nom === WHEY.nom)!.id;
    await validerActivites(LUNDI, LUNDI);
    const s = await semaine();
    for (const j of s.jours) expect(j.lignes.filter((l) => l.alimentId === id).map((l) => l.entree.repas)).toEqual(j.activite.intense ? ['collation'] : []);
    expect(s.jours.flatMap((j) => j.ecarts)).toEqual([]);
    const rando = (await db.seances.toArray()).find((x) => x.type === 'rando' && !x.supprime)!;
    await garderSeance({ ...rando, statut: 'annulee' });
    await ajusterJours([DIMANCHE]);
    const apres = (await semaine()).jours[6];
    expect(apres.lignes.some((l) => l.alimentId === id)).toBe(false);
    expect(apres.ecarts).toEqual([]);
    // Ajuster deux fois de suite ne l'ajoute pas en double.
    await garderSeance({ ...rando, statut: 'prevue' });
    await ajusterJours([DIMANCHE]);
    await ajusterJours([DIMANCHE]);
    expect((await semaine()).jours[6].lignes.filter((l) => l.alimentId === id)).toHaveLength(1);
  }, 30000);

  it('activer deux fois ne crée qu’un aliment', async () => {
    await activerWhey();
    await activerWhey();
    expect(await depot.alimentsManuels()).toHaveLength(1);
  });
});

describe('Liste de courses de la semaine', () => {
  it('suit les menus, et reste consultable une fois les repas mangés', async () => {
    await validerActivites(LUNDI, LUNDI);
    const avant = await courses();
    expect(avant.length).toBeGreaterThan(5);
    await depot.confirmerRepas(LUNDI, 'dejeuner');
    expect(await courses()).toEqual(avant);
    expect(await courses(LUNDI, '2026-03-20')).toEqual(avant);
    expect((await semaine(LUNDI, '2026-03-20')).visible).toBe(true);
    const menu = async () => (await semaine()).jours[3].lignes.filter((l) => l.entree.repas === 'diner').map((l) => l.nom);
    const ancien = await menu();
    expect(await autreIdee('2026-03-05', 'diner')).toBe(true);
    expect(await menu()).not.toEqual(ancien);
    expect(await courses()).not.toEqual(avant);
    expect((await semaine()).jours[3].ecarts).toEqual([]);
  }, 30000);

  it('un article rangé au frigo reste dans la liste, sans être compté deux fois', async () => {
    await validerActivites(LUNDI, LUNDI);
    const a = (await courses())[0];
    await cocherCourse(LUNDI, a.debut, a.alimentId, true);
    await rangerCourses([a], (await contexteMenus()).frigo);
    const l = await courses();
    expect(l.find((y) => y.alimentId === a.alimentId && y.debut === a.debut)).toMatchObject({ range: true, coche: true });
    expect((await contexteMenus()).frigo.get(a.alimentId)).toBe(Math.round(a.grammes));
    // Après un nouveau calcul, ce stock fait partie du frigo de départ.
    await calculerRepas(LUNDI, LUNDI);
    expect((await courses()).some((y) => y.range)).toBe(false);
  }, 30000);

  it('pour la semaine suivante, le frigo est diminué des repas prévus d’ici là', async () => {
    await mettreAuFrigo('ciqual:36018', 500);
    await depot.ajouterEntree({ jour: DIMANCHE, repas: 'diner', alimentId: 'ciqual:36018', quantite: 200, type: 'g', origine: 'prevu', confirme: false });
    const x = await contexteMenus();
    expect(frigoPour(x, SUIVANT, LUNDI).get('ciqual:36018')).toBe(300);
    expect(frigoPour(x, LUNDI, LUNDI).get('ciqual:36018')).toBe(500);
    expect(bilanDe(x, ajouterJours(LUNDI, 2))!.intense).toBe(false);
  });
});
