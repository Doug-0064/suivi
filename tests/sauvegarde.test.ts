import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { Base, horodater } from '../src/data/db';
import type { PeseeEnr, Seance } from '../src/data/modele';
import { exporter, lireSauvegarde, restaurer } from '../src/data/sauvegarde';

const bases: Base[] = [];
function base(nom: string) {
  const b = new Base(nom);
  bases.push(b);
  return b;
}
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});

async function remplir(db: Base) {
  // Données fictives uniquement.
  await db.profil.put(horodater({ id: 'profil', sexe: 'H', tailleCm: 180, naissance: '1976-01-01', objectifs: [{ date: '2026-05-21', poidsKg: 80 }], maintiens: [] }));
  await db.pesees.bulkPut([
    horodater<PeseeEnr>({ dateHeure: '2026-03-01T07:00', poidsKg: 88.4 }),
    horodater<PeseeEnr>({ dateHeure: '2026-03-02T07:05', poidsKg: 88.1 }),
  ]);
  await db.seances.put(horodater<Seance>({ jour: '2026-03-02', type: 'renfo', statut: 'faite', prevu: { dureeMin: 45 }, reel: { dureeMin: 50 }, ressenti: 6 }));
  await db.entrees.put(horodater({ jour: '2026-03-02', repas: 'dejeuner', alimentId: 'ciqual:22000', quantite: 2, type: 'u', origine: 'ajoute' }));
}

describe('Sauvegarde et restauration', () => {
  it('une sauvegarde restaurée sur un téléphone vierge redonne exactement les mêmes données', async () => {
    const a = base('a');
    await remplir(a);
    const fichier = JSON.stringify(await exporter(a));
    const b = base('b');
    await restaurer(b, lireSauvegarde(fichier));
    const ea = await exporter(a);
    const eb = await exporter(b);
    expect(eb.tables).toEqual(ea.tables);
  });

  it('fusion : la version la plus récente de chaque enregistrement gagne', async () => {
    const a = base('a');
    const id = 'pesee-1';
    await a.pesees.put({ id, creeLe: '2026-03-01T06:00:00.000Z', modifieLe: '2026-03-01T06:00:00.000Z', dateHeure: '2026-03-01T07:00', poidsKg: 88 });
    const s = await exporter(a);
    // localement, une version plus récente
    const b = base('b');
    await b.pesees.put({ id, creeLe: '2026-03-01T06:00:00.000Z', modifieLe: '2026-03-02T06:00:00.000Z', dateHeure: '2026-03-01T07:00', poidsKg: 87.5 });
    const bilan = await restaurer(b, s);
    expect(bilan.conserves).toBe(1);
    expect((await b.pesees.get(id))!.poidsKg).toBe(87.5);
    // dans l'autre sens, la version plus récente remplace l'ancienne
    await restaurer(a, await exporter(b));
    expect((await a.pesees.get(id))!.poidsKg).toBe(87.5);
  });

  it('les suppressions sont transmises par la fusion', async () => {
    const a = base('a');
    await a.pesees.put({ id: 'x', creeLe: '2026-03-01T00:00:00Z', modifieLe: '2026-03-01T00:00:00Z', dateHeure: '2026-03-01T07:00', poidsKg: 88 });
    const b = base('b');
    await restaurer(b, await exporter(a));
    await a.pesees.put({ ...(await a.pesees.get('x'))!, supprime: true, modifieLe: '2026-03-03T00:00:00Z' });
    await restaurer(b, await exporter(a));
    expect((await b.pesees.get('x'))!.supprime).toBe(true);
  });

  it('refuse un fichier qui n\'est pas une sauvegarde', () => {
    expect(() => lireSauvegarde('{"a":1}')).toThrow();
  });
});
