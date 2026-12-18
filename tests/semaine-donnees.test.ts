import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { lirePlan } from '../src/core/import-plan';
import { Base, horodater } from '../src/data/db';
import type { NiveauEnr } from '../src/data/modele';
import { appliquerPlan } from '../src/data/plan';
import { proposer, validerSemaine } from '../src/data/semaine';
import { classeurFictif } from './plan-fictif';

const CONNUS = [{ id: 'ciqual:16400', nom: 'Beurre doux', source: 'ciqual' as const }, { id: 'ciqual:22000', nom: 'Oeuf cru', source: 'ciqual' as const, poidsUnitaireG: 55 }];
const bases: Base[] = [];
async function base() {
  const b = new Base(`semaine-${bases.length}`);
  bases.push(b);
  await appliquerPlan(b, lirePlan(classeurFictif(), CONNUS), '2026-03-01');
  return b;
}
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});

describe('Validation de la semaine proposée', () => {
  it('crée les séances prévues, la semaine et les repas prévus en grisé', async () => {
    const db = await base();
    await db.profil.put(horodater({ id: 'profil', sexe: 'H' as const, tailleCm: 180, naissance: '1976-01-01', objectifs: [], maintiens: [], ftpW: 200 }));
    const p = (await proposer(db, '2026-03-02', '2026-03-01'))!;
    await validerSemaine(db, p, '2026-03-01');
    const seances = await db.seances.toArray();
    expect(seances).toHaveLength(5);
    expect(seances.every((s) => s.statut === 'prevue' && s.semaine === '2026-03-02')).toBe(true);
    expect(seances.find((s) => s.type === 'hometrainer')).toMatchObject({ pctFtp: 65, nom: 'HT endurance', detail: '10 min échauffement', prevu: { dureeMin: 60, puissanceW: 130 } });
    expect(await db.semaines.get('2026-03-02')).toMatchObject({ statut: 'validee', charge: 'dure' });
    const repas = await db.entrees.toArray();
    // Menus type fictifs : le lundi, petit-déjeuner et dîner.
    expect(repas.map((e) => [e.jour, e.repas, e.quantite, e.confirme, e.origine]).sort((a, b) => String(b[1]).localeCompare(String(a[1])))).toEqual([
      ['2026-03-02', 'petit-dejeuner', 1, false, 'prevu'],
      ['2026-03-02', 'diner', 1.5, false, 'prevu'],
    ]);
  });

  it('repréparer remplace les séances encore prévues, garde les faites, et ne recrée pas un repas prévu supprimé', async () => {
    const db = await base();
    await validerSemaine(db, (await proposer(db, '2026-03-02', '2026-03-01'))!, '2026-03-01');
    const renfo = (await db.seances.toArray()).find((s) => s.type === 'renfo')!;
    await db.seances.put({ ...renfo, statut: 'faite', reel: { dureeMin: 50 } });
    const dejeuner = (await db.entrees.toArray()).find((e) => e.repas === 'petit-dejeuner')!;
    await db.entrees.put({ ...dejeuner, supprime: true });

    await db.niveaux.put(horodater<NiveauEnr>({ id: 'velo', discipline: 'velo', valeurs: { dureeMin: 100 } }));
    await validerSemaine(db, (await proposer(db, '2026-03-02', '2026-03-02'))!, '2026-03-02');
    const actives = (await db.seances.toArray()).filter((s) => !s.supprime);
    expect(actives.filter((s) => s.type === 'renfo')).toHaveLength(1);
    expect(actives.find((s) => s.type === 'renfo')!.statut).toBe('faite');
    expect(actives.find((s) => s.type === 'velo')!.prevu.dureeMin).toBe(100);
    expect(actives).toHaveLength(5);
    expect((await db.entrees.toArray()).filter((e) => !e.supprime).map((e) => e.repas)).toEqual(['diner']);
  });

  it('sans plan importé, rien à proposer', async () => {
    const db = new Base('sans-plan');
    bases.push(db);
    expect(await proposer(db, '2026-03-02', '2026-03-01')).toBeUndefined();
  });
});
