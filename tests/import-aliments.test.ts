import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { apportPour } from '../src/core/aliments';
import { lignesExportAliments, lireAliments, ONGLET_ALIMENTS } from '../src/core/import-aliments';
import { depuisCiqual, fusionnerCatalogue, rechercher, type FichierCiqual } from '../src/data/catalogue';
import { Base } from '../src/data/db';
import { alimentsManuels, enregistrerAliments } from '../src/data/depot';
import { ecrireClasseur, feuillesModele, lireClasseur } from '../src/data/excel';

// 20 aliments FICTIFS (noms et valeurs inventés pour le test).
const VINGT: (string | number | null)[][] = [
  ['Galette de sarrasin maison test', null, 6, 2, 30, 3, 'u', 45, 'galette', 'oui'],
  ['Pain aux graines test', 260, 9, 6, 42, 7, 'g', null, null, 'non'],
  ['Houmous du marché test', 290, 7.5, 22, 12, 6, null, null, null, null],
  ['Yaourt brebis nature test', '95', '5,5', '6', '4,5', '0', 'u', 125, 'pot', ''],
  ['Compote sans sucre test', 50, 0.3, 0.2, 11, 1.8, 'u', 100, 'gourde', 'non'],
  ['Barre protéinée test', 360, 30, 12, 30, 8, 'u', 45, 'barre', 'oui'],
  ['Soupe de légumes test', 35, 1.2, 1.5, 4, 1.5, 'g', null, null, 'non'],
  ['Chili sin carne test', 110, 6, 3, 12, 5, 'g', null, null, 'non'],
  ['Muesli croustillant test', 430, 9, 16, 60, 7, 'g', null, null, 'non'],
  ['Fromage blanc 3 % test', 75, 7.5, 3, 4, 0, 'g', null, null, 'non'],
  ['Saucisse de volaille test', 180, 15, 13, 1, 0, 'u', 60, 'saucisse', 'non'],
  ['Tofu fumé test', 160, 16, 9, 2, 1, 'g', null, null, 'non'],
  ['Crackers seigle test', 370, 10, 4, 66, 15, 'u', 10, 'cracker', 'non'],
  ['Purée de cacahuète test', 620, 26, 50, 10, 7, 'g', null, null, 'non'],
  ['Gaspacho test', 'traces', 0.8, 2, 3.5, 1, 'g', null, null, 'non'],
  ['Pâtes complètes cuites test', 150, 5.5, 1, 27, 4, 'g', null, null, 'non'],
  ['Œuf mollet test', 140, 12.5, 9.5, 0.5, 0, 'u', 55, 'œuf', 'non'],
  ['Thé glacé maison test', 12, 0, 0, 3, 0, 'g', null, null, 'non'],
  ['Banane séchée test', 340, 3.5, 1.5, 78, '< 2', 'g', null, null, 'non'],
  ['Skyr vanille test', 70, 10, 0.2, 7, 0, 'u', 150, 'pot', 'non'],
];

const ENTETE = ONGLET_ALIMENTS.colonnes.map((c) => c.nom);

async function fichier(lignes: (string | number | null)[][], entete = ENTETE) {
  return (await ecrireClasseur([{ nom: 'Aliments', entete, lignes }])).arrayBuffer();
}

const ciqual = (JSON.parse(readFileSync('public/ciqual-2025.json', 'utf8')) as FichierCiqual).aliments.map(depuisCiqual);

const bases: Base[] = [];
function base() {
  const b = new Base(`aliments-${bases.length}`);
  bases.push(b);
  return b;
}
afterEach(async () => {
  for (const b of bases.splice(0)) await b.delete();
});

describe("Import d'aliments par Excel", () => {
  it('un fichier de 20 aliments s\'importe sans erreur et chacun se retrouve par la recherche', async () => {
    const classeur = await lireClasseur(await fichier(VINGT));
    const lu = lireAliments(classeur.get('Aliments')!);
    expect(lu.erreurs).toEqual([]);
    expect(lu.valides).toHaveLength(20);

    const db = base();
    const r = await enregistrerAliments(lu.valides, db);
    expect(r).toMatchObject({ ajoutes: 20, misAJour: 0 });

    const cat = fusionnerCatalogue(ciqual, await db.aliments.toArray());
    for (const [nom] of VINGT) {
      const trouves = rechercher(cat.values(), String(nom));
      expect(trouves.map((a) => a.nom), String(nom)).toContain(nom);
      // aussi sans accents ni majuscules, sur un mot du nom
      const mot = String(nom).split(' ')[0].normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
      expect(rechercher(cat.values(), `${mot} test`, [], 500).map((a) => a.nom)).toContain(nom);
    }
  });

  it('les valeurs sont lues comme dans Ciqual : virgule, « traces », « < x », kcal calculées si vides', async () => {
    const lu = lireAliments((await lireClasseur(await fichier(VINGT))).get('Aliments')!);
    const par = new Map(lu.valides.map((a) => [a.nom, a]));
    expect(par.get('Galette de sarrasin maison test')!.kcal).toBe(4 * 6 + 9 * 2 + 4 * 30 + 2 * 3);
    expect(par.get('Yaourt brebis nature test')).toMatchObject({ kcal: 95, proteines: 5.5, glucides: 4.5, uniteDefaut: 'u', poidsUnitaireG: 125, favori: false });
    expect(par.get('Gaspacho test')!.kcal).toBe(0);
    expect(par.get('Banane séchée test')!.fibres).toBe(1);
    expect(par.get('Houmous du marché test')!.uniteDefaut).toBe('g');
    // une unité vaut son poids unitaire dans les calculs
    expect(apportPour(1, 'u', par.get('Œuf mollet test')!).kcal).toBeCloseTo(140 * 0.55);
  });

  it('les lignes en erreur sont signalées et n\'empêchent pas le reste de l\'import', async () => {
    const lignes = [
      ...VINGT.slice(0, 3),
      ['', 100, 1, 1, 1, 0, 'g', null, null, 'non'], // ligne 5 : nom vide
      ['Pain aux graines test', 260, 9, 6, 42, 7, 'g', null, null, 'non'], // ligne 6 : doublon
      ['Sauce test', 100, 'beaucoup', 5, 5, 0, 'g', null, null, 'non'], // ligne 7 : non numérique
      ['Huile test', 900, 0, 100, 5, 0, 'g', null, null, 'non'], // ligne 8 : plus de 100 g
      ['Biscuit test', 450, 6, 20, 60, 2, 'u', null, 'biscuit', 'non'], // ligne 9 : u sans poids
      ['Jus test', 45, -1, 0, 10, 0, 'g', null, null, 'non'], // ligne 10 : négatif
      ['Riz test', 130, 2.5, 0.3, 28, 0.4, 'kg', null, null, 'non'], // ligne 11 : unité inconnue
      ['Pomme test', 52, 0.3, 0.2, 12, 2, 'u', 150, 'pomme', 'peut-être'], // ligne 12 : favori illisible
      ...VINGT.slice(3, 5), // lignes 13 et 14 : valides
    ];
    const lu = lireAliments((await lireClasseur(await fichier(lignes))).get('Aliments')!);
    expect(lu.valides.map((a) => a.nom)).toEqual([...VINGT.slice(0, 3), ...VINGT.slice(3, 5)].map((l) => l[0]));
    expect(lu.erreurs.map((e) => e.ligne)).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
    expect(lu.erreurs[0].message).toContain('nom');
    expect(lu.erreurs[1].message).toContain('ligne 3');
    expect(lu.erreurs[2].message).toContain('proteines');
    expect(lu.erreurs[3].message).toContain('100 g');
    expect(lu.erreurs[4].message).toContain('poids unitaire');
    expect(lu.erreurs[5].message).toContain('négatif');
    expect(lu.erreurs.every((e) => e.onglet === 'Aliments')).toBe(true);

    const db = base();
    await enregistrerAliments(lu.valides, db);
    expect(await alimentsManuels(db)).toHaveLength(5);
  });

  it('une colonne obligatoire absente est signalée une fois, sans planter', async () => {
    const lu = lireAliments((await lireClasseur(await fichier([['X test', 1, 1, 1]], ['nom', 'kcal', 'proteines', 'lipides']))).get('Aliments')!);
    expect(lu.valides).toEqual([]);
    expect(lu.erreurs).toEqual([{ onglet: 'Aliments', ligne: 1, message: expect.stringContaining('glucides_nets') }]);
  });

  it('les colonnes se reconnaissent dans le désordre, avec accents et majuscules', async () => {
    const lu = lireAliments((await lireClasseur(await fichier([[10, 'Lentilles test', 20, 1, 2]], ['Protéines', 'Nom', 'Glucides nets', 'Lipides', 'Fibres']))).get('Aliments')!);
    expect(lu.erreurs).toEqual([]);
    expect(lu.valides[0]).toMatchObject({ nom: 'Lentilles test', proteines: 10, glucides: 20, lipides: 1, fibres: 2 });
  });

  it('réimporter met à jour par nom au lieu de créer un doublon ; l\'export se réimporte tel quel', async () => {
    const db = base();
    await enregistrerAliments(lireAliments((await lireClasseur(await fichier(VINGT))).get('Aliments')!).valides, db);
    const modifie = VINGT.map((l) => (l[0] === 'Tofu fumé test' ? ['TOFU FUME TEST', 170, 17, 9, 2, 1, 'g', null, null, 'oui'] : l));
    const r = await enregistrerAliments(lireAliments((await lireClasseur(await fichier(modifie))).get('Aliments')!).valides, db);
    expect(r).toMatchObject({ ajoutes: 0, misAJour: 20 });
    const manuels = await alimentsManuels(db);
    expect(manuels).toHaveLength(20);
    expect(manuels.find((a) => a.nom === 'TOFU FUME TEST')).toMatchObject({ kcal: 170, favori: true });

    const export1 = await fichier(lignesExportAliments(manuels));
    const relu = lireAliments((await lireClasseur(export1)).get('Aliments')!);
    expect(relu.erreurs).toEqual([]);
    expect(relu.valides).toHaveLength(20);
  });

  it('le modèle vide ne contient que les en-têtes', async () => {
    const blob = await ecrireClasseur(feuillesModele('Import d\'aliments', [ONGLET_ALIMENTS]));
    const c = await lireClasseur(await blob.arrayBuffer());
    expect(c.get('Aliments')).toEqual([ENTETE]);
    expect(lireAliments(c.get('Aliments')!)).toMatchObject({ valides: [], erreurs: [] });
  });
});
