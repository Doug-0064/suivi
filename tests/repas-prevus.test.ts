import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { horodater } from '../src/data/db';
import * as depot from '../src/data/depot';
import type { EntreeRepas, PeseeEnr } from '../src/data/modele';
import { donneesDuJour } from '../src/ui/donnees';

const JOUR = '2026-03-02';
beforeAll(() => {
  const json = readFileSync('public/ciqual-2025.json', 'utf8');
  vi.stubGlobal('fetch', async () => ({ json: async () => JSON.parse(json) }));
});
beforeEach(async () => {
  await Promise.all(depot.db.tables.map((t) => t.clear()));
  // Profil fictif de la section 4.
  await depot.enregistrerProfil({ sexe: 'H', tailleCm: 180, naissance: '1976-01-01', objectifs: [], maintiens: [] });
  await depot.db.pesees.put(horodater<PeseeEnr>({ dateHeure: `${JOUR}T07:00`, poidsKg: 90 }));
});

const oeufs = (champs: Partial<EntreeRepas>) =>
  horodater<EntreeRepas>({ jour: JOUR, repas: 'petit-dejeuner', alimentId: 'ciqual:22000', quantite: 2, type: 'u', origine: 'ajoute', ...champs });

describe('Repas prévus en grisé', () => {
  it('une entrée V1 (sans le champ « confirme ») compte dans le consommé, une ligne prévue non', async () => {
    await depot.db.entrees.bulkPut([oeufs({}), oeufs({ repas: 'diner', origine: 'prevu', confirme: false })]);
    const d = await donneesDuJour(JOUR);
    const deuxOeufs = depot.apportEntree(oeufs({}), d.cat, d.plats).kcal;
    expect(deuxOeufs).toBeGreaterThan(0);
    expect(d.bilan!.consomme.kcal).toBeCloseTo(deuxOeufs);
  });

  it('« Mangé » confirme les lignes prévues du repas, qui comptent alors', async () => {
    await depot.db.entrees.bulkPut([oeufs({ origine: 'prevu', confirme: false }), oeufs({ origine: 'prevu', confirme: false, quantite: 1 }), oeufs({ repas: 'diner', origine: 'prevu', confirme: false })]);
    expect((await donneesDuJour(JOUR)).bilan!.consomme.kcal).toBe(0);
    await depot.confirmerRepas(JOUR, 'petit-dejeuner');
    const d = await donneesDuJour(JOUR);
    expect(d.bilan!.consomme.kcal).toBeCloseTo(depot.apportEntree(oeufs({ quantite: 3 }), d.cat, d.plats).kcal);
    expect(d.entrees.filter((e) => e.confirme === false)).toHaveLength(1);
  });

  it('les lignes prévues non mangées ne remontent pas dans les récents', async () => {
    await depot.db.entrees.put(oeufs({ origine: 'prevu', confirme: false }));
    expect(await depot.recents()).toEqual([]);
  });

  it('la FTP saisie est conservée quand on modifie le profil sans elle', async () => {
    const p = (await depot.lireProfil())!;
    await depot.enregistrerProfil({ ...p, ftpW: 200 });
    await depot.enregistrerProfil({ sexe: 'H', tailleCm: 181, naissance: '1976-01-01', objectifs: [], maintiens: [] });
    expect(await depot.lireProfil()).toMatchObject({ tailleCm: 181, ftpW: 200 });
  });
});
