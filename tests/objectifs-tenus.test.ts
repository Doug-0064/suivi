import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ajouterJours } from '../src/core/dates';
import { COEFFICIENTS_DEFAUT } from '../src/core/reglages';
import { activerWhey } from '../src/data/complement';
import { horodater } from '../src/data/db';
import * as depot from '../src/data/depot';
import { db } from '../src/data/depot';
import { mettreAuFrigo } from '../src/data/frigo';
import { contexteMenus } from '../src/data/menus';
import type { PeseeEnr, Plat } from '../src/data/modele';
import { ajusterJours, autreIdee, semaineRepas, validerActivites } from '../src/data/repas-semaine';
import { coutSeance, sansDuree } from '../src/core/seances';
import { C, CTX } from './profil-fictif';
import { garderSeance } from '../src/data/seances-plan';
import type { NomRepas } from '../src/core/frigo';

/** Les menus proposés tiennent l'objectif, même avec un objectif bas et des menus copieux. Profil et menus fictifs. */
const LUNDI = '2026-03-02';
const jour = (i: number) => ajouterJours(LUNDI, i);
beforeAll(() => {
  const json = readFileSync('public/ciqual-2025.json', 'utf8');
  vi.stubGlobal('fetch', async () => ({ json: async () => JSON.parse(json) }));
});
const menu = (nom: string, repasHabituel: NomRepas, lignes: [number, number][]) =>
  db.plats.put(horodater<Plat>({ nom, nature: 'menu', repasHabituel, lignes: lignes.map(([c, g]) => ({ alimentId: `ciqual:${c}`, quantite: g, type: 'g' as const })) }));
async function preparer(kg: number, proteinesG: number, glucidesPalierG: number) {
  await Promise.all(db.tables.map((t) => t.clear()));
  await depot.enregistrerProfil({ sexe: 'H', tailleCm: 180, naissance: '1976-01-01', objectifs: [{ date: '2026-04-15', poidsKg: kg - 8 }], maintiens: [] });
  await depot.enregistrerCoefficients({ ...COEFFICIENTS_DEFAUT, proteinesG, glucidesPalierG });
  await db.pesees.put(horodater<PeseeEnr>({ dateHeure: '2026-03-01T07:00', poidsKg: kg }));
}
/** Menus copieux : beaucoup de lignes, chacune avec sa portion minimale. */
async function copieux() {
  await menu('M1', 'petit-dejeuner', [[7110, 80], [12115, 40], [19593, 200], [15000, 30], [13005, 150], [32140, 50]]);
  await menu('M2', 'dejeuner', [[36018, 200], [20071, 200], [20352, 200], [9104, 200], [17270, 20], [12115, 40], [13039, 150], [7110, 60]]);
  await menu('M3', 'diner', [[26038, 200], [20102, 300], [9811, 200], [17270, 20], [19593, 200], [13034, 150], [7110, 60]]);
  await menu('M4', 'collation', [[15000, 40], [13005, 150], [19593, 200], [7110, 60]]);
}
const semaine = async () => semaineRepas(await contexteMenus(), LUNDI, LUNDI, await db.semaines.get(LUNDI));
const ecarts = async () => (await semaine()).jours.flatMap((j) => j.ecarts.map((e) => `${j.jour} ${Math.round(j.total.kcal)}/${Math.round(j.objectif!.kcal)} ${e}`));

describe('Coût d’une séance incomplète', () => {
  const ctx = { ...CTX, poidsKg: 90 };
  it('un test FTP sans puissance ni FTP ne compte plus zéro', () => {
    const r = coutSeance('hometrainer', { dureeMin: 60 }, ctx, C, { nom: 'Test FTP', dure: true });
    expect(r.kcal).toBeCloseTo(0.75 * 180 * 3.6);
    expect(r.estime).toContain('FTP');
    expect(coutSeance('hometrainer', { dureeMin: 60 }, { ...ctx, ftpW: 200 }, C, { paliers: [{ dureeMin: 60, pctFtp: 80 }] })).toEqual({ kcal: 576 });
    expect(coutSeance('hometrainer', { dureeMin: 60, puissanceW: 130 }, ctx, C)).toEqual({ kcal: 468 });
  });
  it('vélo, randonnée et ski avec la seule durée, et vitesse déduite de la distance', () => {
    for (const t of ['velo', 'rando', 'ski'] as const) {
      const r = coutSeance(t, { dureeMin: 120 }, ctx, C);
      expect(r.kcal, t).toBeGreaterThan(200);
      expect(r.estime, t).toBeTruthy();
    }
    expect(coutSeance('velo', { dureeMin: 120, distanceKm: 44 }, ctx, C)).toEqual(coutSeance('velo', { dureeMin: 120, vitesseKmh: 22 }, ctx, C));
  });
  it('sans durée, la séance est signalée', () => {
    expect(sansDuree('hometrainer', {})).toBe(true);
    expect(sansDuree('hometrainer', {}, { paliers: [{ dureeMin: 20, pctFtp: 90 }] })).toBe(false);
  });
});

describe('Objectifs tenus', () => {
  for (const [kg, p, g] of [[90, 150, 150], [72, 150, 120], [72, 170, 60], [110, 180, 200]] as const) {
    it(`semaine validée, ajustée et « Autre idée », ${kg} kg, P ${p}, G ${g}`, async () => {
      for (const avecMenus of [false, true]) {
        await preparer(kg, p, g);
        if (avecMenus) await copieux();
        await activerWhey();
        await mettreAuFrigo('ciqual:12115', 400);
        await mettreAuFrigo('ciqual:15000', 300);
        await garderSeance({ jour: jour(3), type: 'hometrainer', statut: 'prevue', prevu: { dureeMin: 60 }, nom: 'Test FTP', ressentiPrevu: 9, dure: true });
        await validerActivites(LUNDI, LUNDI);
        expect(await ecarts(), `validée ${avecMenus}`).toEqual([]);
        // Activité annulée puis ajoutée : mêmes plats, autres quantités.
        for (const s of await db.seances.toArray()) await garderSeance({ ...s, statut: 'annulee' });
        await garderSeance({ jour: jour(1), type: 'renfo', statut: 'prevue', prevu: { dureeMin: 120 } });
        await ajusterJours(Array.from({ length: 7 }, (_, i) => jour(i)));
        expect(await ecarts(), `ajustée ${avecMenus}`).toEqual([]);
        for (const r of ['dejeuner', 'diner', 'petit-dejeuner', 'collation'] as const) await autreIdee(jour(3), r);
        expect(await ecarts(), `autre idée ${avecMenus}`).toEqual([]);
      }
    }, 60000);
  }
});
