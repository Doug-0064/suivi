import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleComposition, scores, type MenuProposeVue, type RepasNote } from '../src/core/apprentissage';
import { texteUnites } from '../src/core/aliments';
import { categorieDe, groupeEquivalence, portionDe } from '../src/core/categories';
import { codeValide, lireProduit, urlProduit } from '../src/core/codebarre';
import { listeCourses } from '../src/core/courses';
import { cibleRepas, composerRepas, dansTolerance } from '../src/core/frigo';
import { ajusterPaliers, decrirePalier, dureePaliers, lirePaliers, pctMoyen, valeursPrevues, type Palier } from '../src/core/paliers';
import { remplacants } from '../src/core/remplacement';
import { deSaison } from '../src/core/saisons';
import { glisser } from '../src/core/zoom';
import { fusionnerCatalogue, lireCiqual, type FichierCiqual } from '../src/data/catalogue';

const cat = fusionnerCatalogue(lireCiqual(JSON.parse(readFileSync('public/ciqual-2025.json', 'utf8')) as FichierCiqual), []);
const a = (code: number) => cat.get(`ciqual:${code}`)!;
const POULET = 36018, CABILLAUD = 26023, SAUMON = 26038, OEUF = 22000, RIZ = 9104, HARICOTS = 20071, BROCOLI = 20304, HUILE = 17270;

describe('Paliers du home trainer', () => {
  const texte = 'Échauffement : 10 min 55 % ; 3 x (8 min 95 % + 4 min 55 %) ; 10 min 50 %';
  const lu = lirePaliers(texte) as { paliers: Palier[] };
  it('lit la colonne du fichier et décrit chaque palier avec ses watts', () => {
    expect(lu.paliers).toEqual([
      { nom: 'Échauffement', dureeMin: 10, pctFtp: 55 },
      { dureeMin: 8, pctFtp: 95, fois: 3, recupMin: 4, recupPctFtp: 55 },
      { dureeMin: 10, pctFtp: 50 },
    ]);
    expect(decrirePalier(lu.paliers[1], 200)).toBe('3 × 8 min à 95 % (190 W), récup 4 min à 55 % (110 W)');
  });
  it('déduit la durée et la puissance moyenne', () => {
    expect(dureePaliers(lu.paliers)).toBe(56);
    expect(pctMoyen(lu.paliers)).toBeCloseTo((10 * 55 + 24 * 95 + 12 * 55 + 10 * 50) / 56);
    expect(valeursPrevues({}, lu, 200)).toEqual({ dureeMin: 56, puissanceW: Math.round(pctMoyen(lu.paliers) * 2) });
    expect(dureePaliers(ajusterPaliers([{ dureeMin: 10, pctFtp: 55 }, { dureeMin: 50, pctFtp: 65 }], 80))).toBe(80);
  });
  it('signale le palier incompris', () => {
    expect(lirePaliers('10 min 55 % ; vite')).toEqual({ erreur: 'vite' });
  });
});

describe('Classement, saisons, unités', () => {
  it('range les aliments par rôle', () => {
    expect([POULET, CABILLAUD, OEUF, RIZ, HARICOTS, HUILE].map((c) => categorieDe(a(c)))).toEqual(['viande', 'poisson', 'oeuf', 'feculent', 'legume', 'matiere-grasse']);
    expect(groupeEquivalence(a(POULET))).toBe(groupeEquivalence(a(CABILLAUD)));
    expect(groupeEquivalence(a(POULET))).not.toBe(groupeEquivalence(a(SAUMON)));
  });
  it('propose les légumes frais à leur saison, corrigeable à la main', () => {
    const tomate = { ...a(HARICOTS), nom: 'Tomate, crue' };
    expect(deSaison(tomate, 8)).toBe(true);
    expect(deSaison(tomate, 1)).toBe(false);
    expect(deSaison({ ...tomate, mois: [1] }, 1)).toBe(true);
    expect(deSaison({ ...tomate, nom: 'Tomate, pelée, appertisée' }, 1)).toBe(true);
  });
  it('accorde les unités', () => {
    expect([texteUnites(2, 'œuf'), texteUnites(1.5, 'kiwi'), texteUnites(2, 'c. à s.'), texteUnites(2, 'noix')]).toEqual(['2 œufs', '1,5 kiwi', '2 c. à s.', '2 noix']);
  });
});

describe('Repas avec le frigo (section 7)', () => {
  it('répartit le restant entre les repas cochés : 1 500 kcal donnent environ 690 au dîner, 600 avec une collation prévue', () => {
    const r = { kcal: 1500, proteinesG: 100, lipidesG: 60, glucidesG: 100 };
    const deux = cibleRepas(r, { dejeuner: 700, diner: 600 }, ['dejeuner', 'diner'], 'diner');
    expect(Math.round(deux.kcal)).toBe(692);
    expect(Math.round(cibleRepas(r, { dejeuner: 700, diner: 600, collation: 200 }, ['dejeuner', 'diner', 'collation'], 'diner').kcal)).toBe(600);
    expect(cibleRepas(r, { diner: 600 }, ['diner'], 'diner')).toEqual(r);
  });
  it('compose un repas dans les tolérances en moins de 2 secondes avec 5 ingrédients', () => {
    const cible = { kcal: 650, proteinesG: 50, lipidesG: 22, glucidesG: 55 };
    const t0 = Date.now();
    const r = composerRepas([POULET, RIZ, HARICOTS, HUILE, OEUF].map((c) => ({ aliment: a(c) })), cible, 'diner');
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(r.propositions.length).toBeGreaterThan(0);
    expect(dansTolerance(r.propositions[0].totaux, cible)).toBe(true);
    for (const p of r.propositions) for (const l of p.lignes) expect(l.grammes).toBeLessThanOrEqual(portionDe(cat.get(l.alimentId)!).max);
  });
  it('ne dépasse jamais ce qui reste au frigo', () => {
    const r = composerRepas([{ aliment: a(POULET), dispoG: 120 }, { aliment: a(RIZ), dispoG: 100 }, { aliment: a(BROCOLI) }, { aliment: a(HUILE) }], { kcal: 600, proteinesG: 45, lipidesG: 20, glucidesG: 50 }, 'dejeuner');
    for (const p of r.propositions) {
      expect(p.lignes.find((l) => l.alimentId === `ciqual:${POULET}`)?.grammes ?? 0).toBeLessThanOrEqual(120);
      expect(p.lignes.find((l) => l.alimentId === `ciqual:${RIZ}`)?.grammes ?? 0).toBeLessThanOrEqual(100);
    }
  });
  it('dit ce qui manque quand c’est impossible', () => {
    const r = composerRepas([{ aliment: a(HARICOTS) }], { kcal: 700, proteinesG: 50, lipidesG: 25, glucidesG: 60 }, 'diner', [a(POULET), a(RIZ)]);
    expect(r.manque).toBeTruthy();
  });
});

describe('Remplacer un aliment', () => {
  const tous = [CABILLAUD, SAUMON, OEUF, RIZ, HARICOTS].map(a);
  it('propose le même rôle, frigo d’abord, à protéines égales', () => {
    const r = remplacants(a(POULET), 150, tous, new Map([[`ciqual:${SAUMON}`, undefined]]), new Map());
    expect(r.map((x) => x.aliment.id)).toEqual([SAUMON, CABILLAUD, OEUF].map((c) => `ciqual:${c}`));
    const cab = r[1];
    expect(cab.memeGroupe).toBe(true);
    expect(Math.abs((cab.grammes * a(CABILLAUD).proteines!) / 100 - (150 * a(POULET).proteines!) / 100)).toBeLessThan(3);
    // Saumon plus gras : huile à retirer.
    expect(r[0].huileG).toBeLessThan(0);
  });
  it('s’arrête à une portion raisonnable et à ce qui reste au frigo', () => {
    const [oeuf] = remplacants(a(POULET), 200, [a(OEUF)], new Map(), new Map());
    expect(oeuf).toMatchObject({ reduite: true });
    expect(oeuf.grammes).toBeLessThanOrEqual(220);
    const [cab] = remplacants(a(POULET), 150, [a(CABILLAUD)], new Map([[`ciqual:${CABILLAUD}`, 100]]), new Map());
    expect(cab.grammes).toBe(100);
  });
});

describe('Apprentissage', () => {
  const l = [{ alimentId: 'a', grammes: 100 }, { alimentId: 'b', grammes: 100 }];
  const prop = (jour: string, x: Partial<MenuProposeVue> = {}): MenuProposeVue => ({ id: jour, jour, repas: 'diner', cle: 'm', lignes: l, ...x });
  const note = (jour: string, lignes = l, enAttente = 0): RepasNote => ({ jour, repas: 'diner', lignes, enAttente });
  it('+1 tel quel, 0 modifié, −1 refusé, +2 composé soi-même', () => {
    const s = scores({
      proposes: [prop('2026-03-02'), prop('2026-03-03'), prop('2026-03-04', { refuse: true }), prop('2026-03-05', { annule: true })],
      notes: [note('2026-03-02'), note('2026-03-03', [l[0], { alimentId: 'c', grammes: 50 }]), note('2026-03-06', [{ alimentId: 'x', grammes: 1 }, { alimentId: 'y', grammes: 1 }])],
    });
    expect(s.get('m')).toMatchObject({ score: 0, proposes: 3 });
    expect(s.get(cleComposition(['y', 'x']))).toMatchObject({ score: 2, spontanes: 1 });
  });
  it('trois refus de suite mettent de côté, récupérable à la main', () => {
    const proposes = ['2026-03-02', '2026-03-03', '2026-03-04'].map((j) => prop(j, { refuse: true }));
    expect(scores({ proposes, notes: [] }).get('m')!.misDeCote).toBe(true);
    expect(scores({ proposes: proposes.slice(1), notes: [] }).get('m')!.misDeCote).toBe(false);
    expect(scores({ proposes, notes: [], preferences: [{ cle: 'm', ecarte: false, le: '2026-03-05' }] }).get('m')!.misDeCote).toBe(false);
  });
});

describe('Courses', () => {
  it('sépare la grande course et le frais par 3 jours, déduit le frigo', () => {
    const b = (jour: string, c: number, grammes: number) => ({ jour, alimentId: `ciqual:${c}`, grammes });
    const r = listeCourses([b('2026-03-02', CABILLAUD, 150), b('2026-03-06', CABILLAUD, 150), b('2026-03-03', RIZ, 250), b('2026-03-04', OEUF, 165)], '2026-03-02', '2026-03-08', cat, new Map([[`ciqual:${RIZ}`, 250]]));
    expect(r.frais.map((f) => [f.debut, f.fin, f.articles[0].texte])).toEqual([['2026-03-02', '2026-03-04', '200 g cru'], ['2026-03-05', '2026-03-07', '200 g cru']]);
    expect(r.grande.map((x) => x.texte)).toEqual(['3 œufs : 1 boîte de 6']);
  });
});

describe('Code-barres', () => {
  it('vérifie le chiffre de contrôle et n’envoie que le numéro', () => {
    expect(codeValide('3017620422003')).toBe(true);
    expect(codeValide('3017620422004')).toBe(false);
    expect(urlProduit('3017620422003')).toBe('https://world.openfoodfacts.org/api/v2/product/3017620422003.json?fields=product_name,product_name_fr,brands,nutriments,serving_quantity');
  });
  it('lit un produit, convertit les kJ et signale ce qui manque', () => {
    const p = lireProduit({ status: 1, product: { product_name: 'Biscuit fictif', brands: 'Marque fictive', nutriments: { energy_100g: 1883, proteins_100g: 7, fat_100g: '18' } } }, '1');
    expect(p).toMatchObject({ nom: 'Biscuit fictif (Marque fictive)', kcal: 450, proteines: 7, lipides: 18, glucides: null, manquantes: ['glucides'] });
    expect(lireProduit({ status: 0 }, '1')).toBeUndefined();
  });
});

it('Poids : glisser la fenêtre la déplace sans la déformer ni sortir de la période', () => {
  const f = { de: '2026-03-08', a: '2026-03-22' };
  expect(glisser(f, 5, '2026-01-01', '2026-06-30')).toEqual({ de: '2026-03-13', a: '2026-03-27' });
  expect(glisser(f, 500, '2026-01-01', '2026-06-30')).toEqual({ de: '2026-06-16', a: '2026-06-30' });
  expect(glisser(f, -500, '2026-01-01', '2026-06-30')).toEqual({ de: '2026-01-01', a: '2026-01-15' });
});
