import { describe, expect, it } from 'vitest';
import { additionner, apportPour, convertirQuantite, kcalCalculees, lireValeurCiqual, normaliser, quantiteEnGrammes, type AlimentNutrition } from '../src/core/aliments';

// Aliment fictif type « œuf », poids unitaire standard de 55 g.
const oeuf: AlimentNutrition = { kcal: 140, proteines: 12.5, lipides: 9.8, glucides: 0.3, fibres: 0, uniteDefaut: 'u', poidsUnitaireG: 55 };

describe('Quantités g ou u', () => {
  it('2 u d\'œuf = 110 g', () => expect(quantiteEnGrammes(2, 'u', oeuf)).toBe(110));
  it('bascule u → g → u sans perte', () => {
    expect(convertirQuantite(2, 'u', 'g', oeuf)).toBe(110);
    expect(convertirQuantite(110, 'g', 'u', oeuf)).toBe(2);
  });
  it('u impossible sans poids unitaire', () => {
    expect(() => quantiteEnGrammes(1, 'u', {})).toThrow();
  });
  it('apport de 2 œufs', () => {
    const a = apportPour(2, 'u', oeuf);
    expect(a.kcal).toBeCloseTo(154, 6);
    expect(a.proteinesG).toBeCloseTo(13.75, 6);
  });
  it('somme de plusieurs lignes', () => {
    expect(additionner([apportPour(1, 'u', oeuf), apportPour(1, 'u', oeuf)]).kcal).toBeCloseTo(154, 6);
  });
});

describe('Valeurs Ciqual', () => {
  it('« traces » compté 0', () => expect(lireValeurCiqual('traces')).toBe(0));
  it('« < 0,5 » compté 0,25', () => expect(lireValeurCiqual('< 0,5')).toBe(0.25));
  it('« - » = valeur absente', () => expect(lireValeurCiqual('-')).toBeNull());
  it('virgule décimale', () => expect(lireValeurCiqual('12,5')).toBe(12.5));
  it('calories calculées si absentes : 4 P + 9 L + 4 G + 2 fibres', () => {
    expect(kcalCalculees({ kcal: null, proteines: 10, lipides: 5, glucides: 20, fibres: 3 })).toBe(171);
  });
});

describe('Recherche', () => {
  it('insensible aux accents et à la casse', () => {
    expect(normaliser('Œuf de poule, cuit dur')).toBe('oeuf de poule, cuit dur');
    expect(normaliser('Pâtes')).toBe(normaliser('pates'));
  });
});

import { depuisCiqual, fusionnerCatalogue, rechercher } from '../src/data/catalogue';

describe('Catalogue', () => {
  const lignes = [
    [22000, 'Oeuf cru', 'viandes, oeufs, poissons', '140', '12,8', '9,83', '0,06', '0', 55, 'œuf'],
    [17270, "Huile d'olive vierge extra", 'matières grasses', '899', '0,25', '99,9', 'traces', '0', 10, 'c. à s.'],
    [13034, 'Orange, chair sans peau, sans pépins, crue', 'fruits', '42', '0,75', '< 0,5', '8,03', '2,7', 150, 'orange'],
    [9999, 'Pâtes sèches, cuites', 'féculents', '-', '5', '1', '30', '-'],
  ];
  const ciqual = lignes.map(depuisCiqual);

  it('lecture d\'une ligne Ciqual avec unité par défaut et valeurs manquantes', () => {
    expect(ciqual[0]).toMatchObject({ id: 'ciqual:22000', uniteDefaut: 'u', poidsUnitaireG: 55, kcal: 140 });
    expect(ciqual[1].glucides).toBe(0);
    expect(ciqual[2].lipides).toBe(0.25);
    expect(ciqual[3]).toMatchObject({ uniteDefaut: 'g', kcal: null, manquantes: ['kcal', 'fibres'] });
  });

  it('les préférences de l\'utilisateur s\'appliquent (poids unitaire corrigé, favori)', () => {
    const m = fusionnerCatalogue(ciqual, [{ id: 'ciqual:22000', source: 'ciqual', creeLe: '', modifieLe: '', poidsUnitaireG: 60, favori: true }]);
    expect(m.get('ciqual:22000')).toMatchObject({ poidsUnitaireG: 60, favori: true, nom: 'Oeuf cru' });
  });

  it('recherche sans accents, favoris puis récents en tête', () => {
    expect(rechercher(ciqual, 'pates')[0].id).toBe('ciqual:9999');
    expect(rechercher(ciqual, 'œuf')[0].id).toBe('ciqual:22000');
    const m = fusionnerCatalogue(ciqual, [{ id: 'ciqual:13034', source: 'ciqual', creeLe: '', modifieLe: '', favori: true }]);
    expect(rechercher(m.values(), '', ['ciqual:17270'])[0].id).toBe('ciqual:13034');
    expect(rechercher(m.values(), '', ['ciqual:17270'])[1].id).toBe('ciqual:17270');
  });
});
