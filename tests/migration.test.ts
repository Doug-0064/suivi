import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Base } from '../src/data/db';
import { TABLES, TABLES_V1 } from '../src/data/modele';
import { exporter, lireSauvegarde, restaurer, VERSION } from '../src/data/sauvegarde';
import { BaseV1, exporterV1 } from './fixtures/base-v1';

// Données fictives uniquement (profil de la section 4).
const FICHIER_V1 = readFileSync(new URL('./fixtures/sauvegarde-v1.json', import.meta.url), 'utf8');

const ouvertes: { close(): void; delete(): Promise<void> }[] = [];
afterEach(async () => {
  for (const b of ouvertes.splice(0)) {
    b.close();
    await b.delete();
  }
});

describe('Migration depuis la V1 : aucune donnée perdue', () => {
  it('une base créée par la V1 est ouverte par la version actuelle avec exactement les mêmes enregistrements', async () => {
    const v1 = new BaseV1('migration');
    const s = lireSauvegarde(FICHIER_V1);
    for (const t of TABLES_V1) await v1.table(t).bulkPut(s.tables[t]);
    const avant = await exporterV1(v1);
    v1.close();

    const v2 = new Base('migration');
    ouvertes.push(v2);
    await v2.open();
    expect(v2.verno).toBe(3);
    const apres = await exporter(v2);
    for (const t of TABLES_V1) expect(apres.tables[t]).toEqual(avant.tables[t]);
    for (const t of TABLES.filter((x) => !(TABLES_V1 as readonly string[]).includes(x))) expect(apres.tables[t]).toEqual([]);
    // Les index V1 fonctionnent toujours après la mise à niveau.
    expect(await v2.entrees.where('jour').equals('2026-03-02').count()).toBe(2);
    expect(await v2.pesees.orderBy('dateHeure').first()).toMatchObject({ poidsKg: 88.4 });
  });

  it('une sauvegarde V1 restaurée dans une base vierge redonne exactement les mêmes données', async () => {
    const v2 = new Base('vierge');
    ouvertes.push(v2);
    const s = lireSauvegarde(FICHIER_V1);
    expect(s.version).toBe(1);
    const bilan = await restaurer(v2, s);
    expect(bilan.ajoutes).toBe(12);
    const e = await exporter(v2);
    const tri = (l: { id: string }[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
    for (const t of TABLES_V1) expect(e.tables[t]).toEqual(tri(JSON.parse(FICHIER_V1).tables[t]));
  });

  it('aller-retour base → fichier → base vierge, nouvelles tables comprises', async () => {
    const a = new Base('a');
    ouvertes.push(a);
    await restaurer(a, lireSauvegarde(FICHIER_V1));
    await a.bilans.put({ id: 'b1', creeLe: '2026-03-02T07:00:00.000Z', modifieLe: '2026-03-02T07:00:00.000Z', jour: '2026-03-02', sommeil: 4, forme: 3, douleur: false, fcReveil: 55 });
    await a.niveaux.put({ id: 'velo', creeLe: '2026-03-02T07:00:00.000Z', modifieLe: '2026-03-02T07:00:00.000Z', discipline: 'velo', valeurs: { dureeMin: 120 } });
    const fichier = JSON.stringify(await exporter(a));
    expect(JSON.parse(fichier).version).toBe(VERSION);
    const b = new Base('b');
    ouvertes.push(b);
    await restaurer(b, lireSauvegarde(fichier));
    expect((await exporter(b)).tables).toEqual((await exporter(a)).tables);
  });
});
