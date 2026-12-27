import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Base } from '../src/data/db';
import { db } from '../src/data/depot';
import { eclater, lignesVue, modifierLigne } from '../src/data/lignes';
import { TABLES, TABLES_V2 } from '../src/data/modele';
import { exporter, lireSauvegarde, restaurer } from '../src/data/sauvegarde';
import { donneesDuJour } from '../src/ui/donnees';
import { additionner } from '../src/core/aliments';
import type { Macros } from '../src/core/objectif';
import * as depot from '../src/data/depot';
import { BaseV2 } from './fixtures/base-v2';

// Sauvegarde et résultats produits par le code de la V2 (commit df6bd3e) avec le profil et le plan fictifs.
const FICHIER = readFileSync(new URL('./fixtures/sauvegarde-v2.json', import.meta.url), 'utf8');
const RESULTATS = JSON.parse(readFileSync(new URL('./fixtures/resultats-v2.json', import.meta.url), 'utf8')) as Record<string, { consomme: Macros; objectif: Macros; repas: number; seances: number }>;
const BRUT = JSON.parse(FICHIER) as { version: number; tables: Record<string, { id: string }[]> };
const tri = <T extends { id: string }>(l: T[]) => [...l].sort((a, b) => a.id.localeCompare(b.id));

const ouvertes: { close(): void; delete(): Promise<void> }[] = [];
beforeAll(() => {
  const json = readFileSync('public/ciqual-2025.json', 'utf8');
  vi.stubGlobal('fetch', async () => ({ json: async () => JSON.parse(json) }));
});
afterEach(async () => {
  for (const b of ouvertes.splice(0)) {
    b.close();
    await b.delete();
  }
});

describe('Passage de la V2 à la V3 : aucune donnée perdue', () => {
  it('la sauvegarde V2 de référence remplit les 13 tables', () => {
    expect(BRUT.version).toBe(2);
    for (const t of TABLES_V2) expect(BRUT.tables[t].length, t).toBeGreaterThan(0);
  });

  it('une sauvegarde V2 restaurée dans la V3 redonne exactement les mêmes données', async () => {
    const v3 = new Base('v3-vierge');
    ouvertes.push(v3);
    const bilan = await restaurer(v3, lireSauvegarde(FICHIER));
    expect(bilan.ajoutes).toBe(TABLES_V2.reduce((n, t) => n + BRUT.tables[t].length, 0));
    const e = await exporter(v3);
    for (const t of TABLES_V2) expect(e.tables[t], t).toEqual(tri(BRUT.tables[t]));
    for (const t of TABLES.filter((x) => !(TABLES_V2 as readonly string[]).includes(x))) expect(e.tables[t], t).toEqual([]);
  });

  it('une base installée par la V2 s’ouvre en V3 sans qu’un seul enregistrement change', async () => {
    const v2 = new BaseV2('installee');
    for (const t of TABLES_V2) await v2.table(t).bulkPut(BRUT.tables[t]);
    expect(v2.verno).toBe(2);
    v2.close();
    const v3 = new Base('installee');
    ouvertes.push(v3);
    await v3.open();
    expect(v3.verno).toBe(3);
    for (const t of TABLES_V2) expect(tri(await v3.table(t).toArray()), t).toEqual(tri(BRUT.tables[t]));
  });

  it('restaurer deux fois la même sauvegarde ne change rien', async () => {
    const v3 = new Base('v3-deux-fois');
    ouvertes.push(v3);
    await restaurer(v3, lireSauvegarde(FICHIER));
    const avant = (await exporter(v3)).tables;
    expect(await restaurer(v3, lireSauvegarde(FICHIER))).toMatchObject({ ajoutes: 0, remplaces: 0 });
    expect((await exporter(v3)).tables).toEqual(avant);
  });

  it('l’écran affiche les mêmes totaux et les mêmes objectifs qu’en V2, jour par jour', async () => {
    await restaurer(db, lireSauvegarde(FICHIER));
    for (const [jour, r] of Object.entries(RESULTATS)) {
      const d = await donneesDuJour(jour, jour);
      for (const k of ['kcal', 'proteinesG', 'lipidesG', 'glucidesG'] as const) {
        expect(d.bilan!.consomme[k], `${jour} ${k}`).toBeCloseTo(r.consomme[k], 6);
        expect(d.bilan!.objectif[k], `${jour} objectif ${k}`).toBeCloseTo(r.objectif[k], 6);
        // Le détail par aliment donne le même total que le menu compté en bloc.
        expect(additionner(d.lignes.filter((l) => l.confirme).map((l) => l.apport))[k]).toBeCloseTo(r.consomme[k], 6);
      }
      expect(d.entrees).toHaveLength(r.repas);
    }
  });

  it('modifier un seul aliment d’un menu V2 ne touche pas aux autres', async () => {
    const jour = '2026-03-03';
    const avant = await donneesDuJour(jour, jour);
    const menu = avant.lignes.filter((l) => l.entree.repas === 'dejeuner');
    expect(menu).toHaveLength(4);
    await modifierLigne(menu[1], { quantite: 200, type: 'g' });
    const apres = (await donneesDuJour(jour, jour)).lignes.filter((l) => l.entree.repas === 'dejeuner');
    expect(apres.map((l) => l.alimentId)).toEqual(menu.map((l) => l.alimentId));
    expect(apres[1].quantite).toBe(200);
    for (const i of [0, 2, 3]) expect(apres[i].apport).toEqual(menu[i].apport);
    expect(apres.every((l) => l.confirme)).toBe(true);
  });

  it('déplier un menu garde ses totaux, et un plat supprimé garde ses valeurs dans l’historique', async () => {
    const jour = '2026-03-04';
    const [cat, plats, entrees] = await Promise.all([depot.catalogue(), depot.platsParId(), depot.entreesDuJour(jour)]);
    const e = entrees.find((x) => x.repas === 'dejeuner')!;
    const p = plats.get(e.platId!)!;
    const total = additionner(eclater(e, p).map((l) => depot.apportEntree(l, cat, plats)));
    expect(total.kcal).toBeCloseTo(depot.apportEntree(e, cat, plats).kcal, 6);
    const avant = (await donneesDuJour(jour, jour)).bilan!.consomme;
    await depot.supprimer('plats', p.id);
    expect((await donneesDuJour(jour, jour)).bilan!.consomme).toEqual(avant);
    expect(lignesVue([e], await depot.catalogue(), await depot.platsParId())).toHaveLength(4);
  });
});
