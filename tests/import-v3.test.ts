import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { lireAliments, ONGLET_ALIMENTS } from '../src/core/import-aliments';
import { lirePlan, ONGLETS_PLAN } from '../src/core/import-plan';
import type { Lignes } from '../src/core/tableur';
import { rechercher } from '../src/data/catalogue';
import * as depot from '../src/data/depot';
import { db } from '../src/data/depot';
import { ecrireClasseur, lireClasseur } from '../src/data/excel';
import { alimentsConnus, appliquerPlan, lirePlanEnr } from '../src/data/plan';
import { classeurFictif } from './plan-fictif';

beforeAll(() => {
  const json = readFileSync('public/ciqual-2025.json', 'utf8');
  vi.stubGlobal('fetch', async () => ({ json: async () => JSON.parse(json) }));
});
beforeEach(() => Promise.all(db.tables.map((t) => t.clear())));

const aller = async (feuilles: Map<string, Lignes>) =>
  lireClasseur(await (await ecrireClasseur([...feuilles].map(([nom, [entete, ...lignes]]) => ({ nom, entete: entete as string[], lignes })))).arrayBuffer());

it('fichier d’aliments : chaque ligne valide se retrouve par la recherche, les fautives sont signalées sans bloquer', async () => {
  const entete = ONGLET_ALIMENTS.colonnes.map((c) => c.nom);
  const ligne = (o: Record<string, string | number>) => entete.map((c) => o[c] ?? null);
  const bons = Array.from({ length: 40 }, (_, i) => ligne({ nom: `Aliment fictif numéro ${i + 1}`, proteines: 5 + (i % 10), lipides: i % 20, glucides_nets: 30, kcal: 150 + i }));
  const lignes: Lignes = [entete, ...bons.slice(0, 20), ligne({ nom: 'Sans protéines', lipides: 1, glucides_nets: 1 }), ligne({ nom: 'Trop lourd', proteines: 60, lipides: 60, glucides_nets: 1 }), ...bons.slice(20), ligne({ nom: 'Aliment fictif numéro 1', proteines: 1, lipides: 1, glucides_nets: 1 })];
  const c = await aller(new Map([['Aliments', lignes]]));
  const lu = lireAliments(c.get('Aliments')!, 'Aliments');
  expect(lu.valides).toHaveLength(40);
  expect(lu.erreurs.map((e) => e.ligne)).toEqual([22, 23, 44]);
  expect(await depot.enregistrerAliments(lu.valides)).toMatchObject({ ajoutes: 40, misAJour: 0 });
  const cat = await depot.catalogue();
  for (const b of bons) expect(rechercher(cat.values(), String(b[0])).some((a) => a.nom === b[0]), String(b[0])).toBe(true);
});

it('fichier du plan : paliers, plat ou menu, et lignes en erreur isolées', async () => {
  const c = classeurFictif();
  const [entS, ...seances] = c.get('Seances')!;
  const s2 = [...seances.map((l) => [...l, l[1] === 'hometrainer' ? '10 min 55 % ; 3 x (8 min 95 % + 4 min 55 %)' : null])];
  s2.push([...seances[1].map((v, i) => (i === 0 ? '04/03/2026' : v)), 'très vite']);
  c.set('Seances', [[...entS, 'paliers'], ...s2]);
  c.set('Plats', [
    ['plat', 'repas', 'aliment', 'code_ciqual', 'quantite', 'unite', 'nature'],
    ['Vinaigrette fictive', null, "Huile d'olive vierge extra", 17270, 30, 'g', 'plat'],
    ['Vinaigrette fictive', null, 'Vinaigre', 11018, 10, 'g', null],
    ['Tartines fictives', 'petit-dejeuner', 'Pain de seigle fictif', null, 2, 'u', 'menu'],
    ['Omelette fictive', 'diner', 'Oeuf cru', null, 3, 'u', 'menu'],
    ['Omelette fictive', null, 'Vinaigrette fictive', null, 20, 'g', null],
    ['Plat inconnu', 'diner', 'Aliment qui n’existe pas', null, 3, 'u', 'menu'],
  ]);
  const lu = lirePlan(await aller(c), alimentsConnus(await depot.catalogue()));
  expect(lu.erreurs.map((e) => e.onglet)).toEqual(expect.arrayContaining(['Seances', 'Plats']));
  expect(lu.erreurs).toHaveLength(2);
  await appliquerPlan(db, lu, '2026-03-01');
  const plan = (await lirePlanEnr(db))!;
  expect(plan.seances).toHaveLength(20);
  expect(plan.seances.filter((s) => s.type === 'hometrainer').every((s) => s.paliers?.length === 2)).toBe(true);
  const cat = await depot.catalogue();
  // Aliment et recette du fichier : trouvés par la recherche ; le menu cite la recette comme un aliment.
  expect(rechercher(cat.values(), 'pain de seigle fictif')).toHaveLength(1);
  const [v] = rechercher(cat.values(), 'vinaigrette fictive');
  expect(v.source).toBe('plat');
  expect((await depot.plats()).find((p) => p.nom === 'Omelette fictive')!.lignes.map((l) => l.alimentId)).toEqual(['ciqual:22000', v.id]);
});

it('les modèles contiennent les nouvelles colonnes', () => {
  expect(ONGLETS_PLAN.find((o) => o.nom === 'Seances')!.colonnes.map((c) => c.nom)).toContain('paliers');
  expect(ONGLETS_PLAN.find((o) => o.nom === 'Plats')!.colonnes.map((c) => c.nom)).toContain('nature');
});
