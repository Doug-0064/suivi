import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ajouterJours } from '../src/core/dates';
import { horodater } from '../src/data/db';
import * as depot from '../src/data/depot';
import type { AlimentPerso, EntreeRepas, PeseeEnr } from '../src/data/modele';
import { deciderRecalage, recalages, verifierRecalage } from '../src/data/recalage';
import { C } from './profil-fictif';

const DEBUT = '2026-03-02';
beforeAll(() => {
  const json = readFileSync('public/ciqual-2025.json', 'utf8');
  vi.stubGlobal('fetch', async () => ({ json: async () => JSON.parse(json) }));
});
beforeEach(async () => {
  await Promise.all(depot.db.tables.map((t) => t.clear()));
  await depot.enregistrerProfil({ sexe: 'H', tailleCm: 180, naissance: '1976-01-01', objectifs: [], maintiens: [] });
  await depot.enregistrerCoefficients({ ...C, facteurActivite: 1.5 });
  // Aliment fictif de 1 000 kcal pour 100 g : 210 g = 2 100 kcal par jour.
  await depot.db.aliments.put(horodater<AlimentPerso>({ id: 'test-1000', source: 'manuel', nom: 'Ration fictive', kcal: 1000, proteines: 10, lipides: 10, glucides: 10 }));
  for (let i = 0; i < 22; i++) {
    const jour = ajouterJours(DEBUT, i);
    await depot.db.entrees.put(horodater<EntreeRepas>({ jour, repas: 'dejeuner', alimentId: 'test-1000', quantite: 210, type: 'g', origine: 'ajoute' }));
  }
});

describe('Recalage dans l\'application', () => {
  it('stagnation malgré un déficit calculé : propose de baisser le facteur, appliqué seulement après « Accepter »', async () => {
    // Tendance stable à 90 kg : les calculs prévoyaient une perte.
    for (let i = 0; i < 22; i += 2) await depot.db.pesees.put(horodater<PeseeEnr>({ dateHeure: `${ajouterJours(DEBUT, i)}T07:00`, poidsKg: 90 }));
    const r = (await verifierRecalage(ajouterJours(DEBUT, 22)))!;
    expect(r.decision).toBe('en-attente');
    expect(r.facteurPropose).toBeLessThan(1.5);
    expect((await depot.lireCoefficients()).facteurActivite).toBe(1.5);
    // Pas de nouvelle vérification avant 3 semaines.
    expect(await verifierRecalage(ajouterJours(DEBUT, 23))).toBeUndefined();
    await deciderRecalage(r, true);
    expect((await depot.lireCoefficients()).facteurActivite).toBe(r.facteurPropose);
    expect((await recalages())[0].decision).toBe('accepte');
  });

  it('pas assez de jours saisis : aucune proposition, facteur inchangé', async () => {
    for (let i = 0; i < 22; i += 2) await depot.db.pesees.put(horodater<PeseeEnr>({ dateHeure: `${ajouterJours(DEBUT, i)}T07:00`, poidsKg: 90 }));
    const entrees = await depot.db.entrees.toArray();
    await depot.db.entrees.bulkPut(entrees.slice(0, 6).map((e) => ({ ...e, supprime: true })));
    const r = (await verifierRecalage(ajouterJours(DEBUT, 22)))!;
    expect(r.decision).toBe('sans-objet');
    expect(r.message).toMatch(/reste celui du dernier recalage/);
    expect((await depot.lireCoefficients()).facteurActivite).toBe(1.5);
  });
});
