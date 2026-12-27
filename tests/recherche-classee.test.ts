import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { normaliser } from '../src/core/aliments';
import { listesAliments } from '../src/ui/aliments';
import { estPlusUtilise, mesIngredients, rechercher, rechercherClasse, type Aliment } from '../src/data/catalogue';
import { ajouterEntree, db, usages, usagesRecents } from '../src/data/depot';

// Aliments fictifs.
const al = (id: string, nom: string, source: Aliment['source'] = 'ciqual', favori = false): Aliment =>
  ({ id, nom, nomNorm: normaliser(nom), source, favori, kcal: 100, proteines: 1, lipides: 1, glucides: 1, fibres: 0, uniteDefaut: 'g', manquantes: [] });
const anses1 = al('ciqual:1', 'Pâtes sèches, crues');
const anses2 = al('ciqual:2', 'Pâtes fraîches, crues');
const anses3 = al('ciqual:3', 'Salade de pâtes');
const perso = al('manuel:a', 'Pâtes complètes (import)', 'manuel');
const perso2 = al('manuel:b', 'Riz basmati (import)', 'manuel');
const cat = [anses1, anses2, anses3, perso, perso2];

describe('Recherche : plus utilisés, déjà utilisés, mes aliments, puis Anses', () => {
  it('classe les groupes dans cet ordre', () => {
    const u = new Map([['ciqual:3', 9], ['ciqual:2', 20]]);
    const r = rechercherClasse(cat, 'pates', u, 50, new Map([['ciqual:3', 6], ['ciqual:2', 5]]));
    expect(r.map((x) => [x.aliment.id, x.rang])).toEqual([
      ['ciqual:3', 'utilise'],
      ['ciqual:2', 'connu'],
      ['manuel:a', 'mes-ingredients'],
      ['ciqual:1', 'anses'],
    ]);
  });
  it('les plus utilisés sont triés par nombre d’utilisations, favoris en tête', () => {
    const fav = al('ciqual:4', 'Pâtes au blé complet', 'ciqual', true);
    const u = new Map([['ciqual:1', 2], ['ciqual:2', 9]]);
    expect(rechercher([...cat, fav], 'pates', u).slice(0, 3).map((a) => a.id)).toEqual(['ciqual:4', 'ciqual:2', 'ciqual:1']);
  });
  it('un ingrédient importé passe avant la base Anses même si son nom est plus long', () => {
    expect(rechercher(cat, 'pates', new Map())[0].id).toBe('manuel:a');
  });
  it('accepte encore une liste de récents', () => {
    expect(rechercher(cat, 'pates', ['ciqual:1'])[0].id).toBe('ciqual:1');
  });
});

describe('Nombre d’utilisations et mes ingrédients', () => {
  it('compte les lignes mangées, pas les lignes prévues ni supprimées', async () => {
    await db.entrees.clear();
    const jour = '2026-03-02';
    await ajouterEntree({ jour, repas: 'dejeuner', alimentId: 'ciqual:1', quantite: 100, type: 'g', origine: 'ajoute', supprime: false });
    await ajouterEntree({ jour, repas: 'diner', alimentId: 'ciqual:1', quantite: 100, type: 'g', origine: 'ajoute', supprime: false });
    await ajouterEntree({ jour, repas: 'diner', alimentId: 'ciqual:2', quantite: 100, type: 'g', origine: 'ajoute', supprime: false, confirme: false });
    await ajouterEntree({ jour, repas: 'diner', alimentId: 'ciqual:3', quantite: 100, type: 'g', origine: 'ajoute', supprime: true });
    const u = await usages();
    expect(u.get('ciqual:1')).toBe(2);
    expect(u.has('ciqual:2')).toBe(false);
    expect(u.has('ciqual:3')).toBe(false);
  });
  it('« les plus utilisés » : plus de 5 fois sur les 30 derniers jours glissants', async () => {
    await db.entrees.clear();
    const noter = (jour: string, alimentId: string) => ajouterEntree({ jour, repas: 'dejeuner', alimentId, quantite: 100, type: 'g', origine: 'ajoute' });
    // Aujourd'hui = 31 mars : la période va du 2 au 31 mars.
    for (let i = 0; i < 6; i++) await noter('2026-03-02', 'ciqual:1');
    for (let i = 0; i < 5; i++) await noter('2026-03-20', 'ciqual:2');
    for (let i = 0; i < 6; i++) await noter(i ? '2026-03-31' : '2026-03-01', 'ciqual:3');
    const r = await usagesRecents('2026-03-31');
    expect(['ciqual:1', 'ciqual:2', 'ciqual:3'].map((id) => estPlusUtilise(id, r))).toEqual([true, false, false]);
    expect(estPlusUtilise('ciqual:1', await usagesRecents('2026-04-01'))).toBe(false);
    const l = listesAliments(new Map(cat.map((a) => [a.id, a])), r, 'pates');
    expect(l.utilises.map((a) => a.id)).toEqual(['ciqual:1']);
    expect(l.miens.map((a) => a.id)).toEqual(['manuel:a']);
    expect(l.anses).toHaveLength(3);
  });
  it('mes ingrédients = ajoutés ou importés, favoris, et aliments déjà utilisés ou dans un plat', () => {
    const fav = al('ciqual:9', 'Yaourt nature', 'ciqual', true);
    const m = new Map([...cat, fav].map((a) => [a.id, a]));
    const ids = mesIngredients(m, new Map([['ciqual:1', 2]]), [{ alimentId: 'ciqual:2' }]).map((a) => a.id).sort();
    expect(ids).toEqual(['ciqual:1', 'ciqual:2', 'ciqual:9', 'manuel:a', 'manuel:b']);
  });
});
