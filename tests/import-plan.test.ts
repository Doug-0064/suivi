import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { lirePlan, ONGLETS_PLAN } from '../src/core/import-plan';
import type { Lignes } from '../src/core/tableur';
import { depuisCiqual, fusionnerCatalogue, type FichierCiqual } from '../src/data/catalogue';
import { Base, horodater } from '../src/data/db';
import { ecrireClasseur, feuillesModele, lireClasseur } from '../src/data/excel';
import type { Seance } from '../src/data/modele';
import { alimentsConnus, appliquerPlan, lirePlanEnr } from '../src/data/plan';
import { classeurFictif, PLATS, SEANCES, SEMAINES } from './plan-fictif';

const ciqual = (JSON.parse(readFileSync('public/ciqual-2025.json', 'utf8')) as FichierCiqual).aliments.map(depuisCiqual);
const CONNUS = alimentsConnus(fusionnerCatalogue(ciqual, []));

const bases: Base[] = [];
function base() {
  const b = new Base(`plan-${bases.length}`);
  bases.push(b);
  return b;
}
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});

function avec(nom: string, lignes: Lignes) {
  const c = classeurFictif();
  c.set(nom, lignes);
  return c;
}

describe('Import du plan fictif', () => {
  it('le plan fictif complet se lit sans erreur', () => {
    const lu = lirePlan(classeurFictif(), CONNUS);
    expect(lu.erreurs).toEqual([]);
    expect(lu.comptes).toEqual({ Aliments: 1, Blocs: 2, Semaines: 4, Seances: 20, Plafonds: 1, Plats: 2, 'Menus type': 2 });
    expect(lu.seances[0]).toMatchObject({ date: '2026-03-02', type: 'renfo', travail: 'force', valeurs: { dureeMin: 45 }, dure: false, fixe: false, ressentiPrevu: 5 });
    expect(lu.seances.find((s) => s.type === 'hometrainer')).toMatchObject({ pctFtp: 65, valeurs: { dureeMin: 60 } });
    expect(lu.seances.find((s) => s.type === 'rando')).toMatchObject({ date: '2026-03-08', objectif: 'foncier', valeurs: { distanceKm: 10, denivelePositifM: 500, poidsSacKg: 6, dureeMin: 180 } });
    expect(lu.plats.find((p) => p.nom === 'Tartines fictives')!.lignes.map((l) => l.alimentId)).toEqual(['nouveau:pain de seigle fictif', 'ciqual:16400']);
    expect(lu.menus).toEqual([
      { jour: 0, repas: 'petit-dejeuner', plat: 'Tartines fictives', echelle: 1 },
      { jour: 0, repas: 'diner', plat: 'Omelette fictive', echelle: 1.5 },
    ]);
    expect(lu.plafonds).toEqual([{ alimentId: 'ciqual:22000', quantite: 10, type: 'u' }]);
  });

  it('lit aussi un vrai fichier .xlsx, avec des dates Excel', async () => {
    const c = classeurFictif();
    const feuilles = [...c].map(([nom, [entete, ...lignes]]) => ({
      nom,
      entete: entete.map(String),
      lignes: lignes.map((l) => l.map((v) => (typeof v === 'string' && /^\d\d\/\d\d\/\d{4}$/.test(v) ? new Date(Date.UTC(+v.slice(6), +v.slice(3, 5) - 1, +v.slice(0, 2))) : v))),
    }));
    const relu = await lireClasseur(await (await ecrireClasseur(feuilles)).arrayBuffer());
    const lu = lirePlan(relu, CONNUS);
    expect(lu.erreurs).toEqual([]);
    expect(lu.seances).toEqual(lirePlan(c, CONNUS).seances);
  });

  it('chaque ligne en erreur est signalée, le reste s\'importe', () => {
    const c = classeurFictif();
    c.set('Semaines', [...SEMAINES, ['31/03/2026', 'dure', null], ['06/04/2026', 'intense', null]]);
    c.set('Seances', [...SEANCES, ['30/03/2026', 'natation', 'endurance', 'Piscine', null, 45], ['31/03/2026', 'velo', 'endurance', 'Vélo', null, 60, null, null, null, null, null, 11]]);
    c.set('Blocs', [['bloc', 'debut', 'fin', 'glucides_g'], ['B1', '02/03/2026', '15/03/2026', 150], ['B2', '10/03/2026', '29/03/2026', 170], ['B3', '30/03/2026', '29/03/2026', 170]]);
    const lu = lirePlan(c, CONNUS);
    const msg = (onglet: string) => lu.erreurs.filter((e) => e.onglet === onglet).map((e) => `${e.ligne} ${e.message}`);
    expect(msg('Semaines')).toEqual([expect.stringMatching(/^6 .*31\/03\/2026 n'est pas un lundi/), expect.stringMatching(/^7 .*charge/)]);
    expect(msg('Seances')).toEqual([expect.stringMatching(/^22 .*discipline/), expect.stringMatching(/^23 .*entre 1 et 10/)]);
    expect(msg('Blocs')).toEqual([expect.stringMatching(/^3 chevauche le bloc « B1 »/), expect.stringMatching(/^4 la fin est avant le début/)]);
    expect(lu.comptes).toMatchObject({ Semaines: 4, Seances: 20, Blocs: 1 });
  });

  it('un aliment introuvable est signalé avec des noms proches, et son plat est ignoré en entier', () => {
    const lu = lirePlan(avec('Plats', [...PLATS, ['Salade fictive', 'dejeuner', 'Lentilles cuites zz', null, 200, 'g'], ['Salade fictive', null, 'Oeuf dur', null, 1, 'u']]), CONNUS);
    expect(lu.erreurs).toEqual([{ onglet: 'Plats', ligne: 5, message: expect.stringMatching(/« Lentilles cuites zz » introuvable ; voulais-tu dire « Lentille/) }]);
    expect(lu.plats.map((p) => p.nom)).toEqual(['Tartines fictives', 'Omelette fictive']);
    expect(lu.avertissements).toContain('Plat « Salade fictive » ignoré : sa ligne 5 est en erreur.');
  });

  it('un menu qui cite un plat inconnu est en erreur ; un plat déjà dans l\'application est accepté', () => {
    const menus: Lignes = [['jour', 'repas', 'plat', 'echelle'], ['mar', 'dejeuner', 'Plat inconnu', 1], ['mer', 'diner', 'Soupe existante', null]];
    const lu = lirePlan(avec('Menus type', menus), CONNUS, ['Soupe existante']);
    expect(lu.erreurs).toEqual([{ onglet: 'Menus type', ligne: 2, message: expect.stringContaining('« Plat inconnu » introuvable') }]);
    expect(lu.menus).toEqual([{ jour: 2, repas: 'diner', plat: 'Soupe existante', echelle: 1 }]);
  });

  it('avertit si le plan prévoit trois semaines dures d\'affilée', () => {
    const lu = lirePlan(avec('Semaines', [['debut', 'charge'], ['02/03/2026', 'dure'], ['09/03/2026', 'dure'], ['16/03/2026', 'dure']]), CONNUS);
    expect(lu.avertissements[0]).toMatch(/Trois semaines dures/);
  });

  it('les onglets absents ne changent rien ; une colonne obligatoire absente ignore l\'onglet avec un message', () => {
    const lu = lirePlan(new Map([['Blocs', [['bloc', 'debut', 'glucides_g'], ['B1', '02/03/2026', 150]]]]), CONNUS);
    expect([...lu.presents]).toEqual(['Blocs']);
    expect(lu.erreurs).toEqual([{ onglet: 'Blocs', ligne: 1, message: expect.stringContaining('fin') }]);
  });
});

describe('Application du plan importé', () => {
  it('crée aliments, plats, plafonds et plan, avec les identifiants résolus', async () => {
    const db = base();
    const bilan = await appliquerPlan(db, lirePlan(classeurFictif(), CONNUS), '2026-03-01');
    expect(bilan).toMatchObject({ alimentsAjoutes: 1, platsAjoutes: 2 });
    const pain = (await db.aliments.toArray()).find((a) => a.nom === 'Pain de seigle fictif')!;
    const plats = await db.plats.toArray();
    expect(plats.find((p) => p.nom === 'Tartines fictives')!.lignes[0]).toEqual({ alimentId: pain.id, quantite: 2, type: 'u' });
    const plan = (await lirePlanEnr(db))!;
    expect(plan.seances).toHaveLength(20);
    expect(plan.blocs.map((b) => b.nom)).toEqual(['B1', 'B2']);
    expect(plan.menus[1]).toEqual({ jour: 0, repas: 'diner', echelle: 1.5, platId: plats.find((p) => p.nom === 'Omelette fictive')!.id });
    expect((await db.reglages.get('reglages'))!.plafondsHebdo).toEqual([{ alimentId: 'ciqual:22000', quantite: 10, type: 'u' }]);
  });

  it('réimporter met les plats à jour par nom et ne touche ni aux séances passées ni aux séances faites', async () => {
    const db = base();
    await appliquerPlan(db, lirePlan(classeurFictif(), CONNUS), '2026-03-01');
    const s = (jour: string, statut: Seance['statut']) => horodater<Seance>({ jour, type: 'velo', statut, prevu: { dureeMin: 60 }, semaine: '2026-03-09' });
    const passee = s('2026-03-09', 'prevue');
    const faite = s('2026-03-12', 'faite');
    const future = s('2026-03-13', 'prevue');
    const manuelle = horodater<Seance>({ jour: '2026-03-13', type: 'renfo', statut: 'prevue', prevu: { dureeMin: 30 } });
    await db.seances.bulkPut([passee, faite, future, manuelle]);
    await db.semaines.put(horodater({ id: '2026-03-09', debut: '2026-03-09', statut: 'validee', charge: 'dure', signaux: [], raisons: [] }));

    const bilan = await appliquerPlan(db, lirePlan(classeurFictif(), CONNUS), '2026-03-12');
    expect(bilan).toMatchObject({ platsAjoutes: 0, platsMisAJour: 2, alimentsMisAJour: 1, seancesRetirees: 1 });
    expect((await db.plats.toArray()).filter((p) => !p.supprime)).toHaveLength(2);
    expect((await db.seances.get(passee.id))!.supprime).toBeUndefined();
    expect((await db.seances.get(faite.id))!.supprime).toBeUndefined();
    expect((await db.seances.get(manuelle.id))!.supprime).toBeUndefined();
    expect((await db.seances.get(future.id))!.supprime).toBe(true);
    expect((await db.semaines.get('2026-03-09'))!.supprime).toBe(true);
  });

  it('le modèle vide du plan contient les 8 onglets, avec les seuls en-têtes', async () => {
    const c = await lireClasseur(await (await ecrireClasseur(feuillesModele('Plan', ONGLETS_PLAN))).arrayBuffer());
    expect([...c.keys()]).toEqual(['Lisez-moi', 'Blocs', 'Semaines', 'Seances', 'Semaine type', 'Plafonds', 'Plats', 'Menus type', 'Aliments']);
    for (const o of ONGLETS_PLAN) expect(c.get(o.nom)).toEqual([o.colonnes.map((x) => x.nom)]);
    const lu = lirePlan(c, CONNUS);
    expect(lu.erreurs).toEqual([]);
    expect(Object.values(lu.comptes).every((n) => n === 0)).toBe(true);
  });
});
