import { lireValeurCiqual, normaliser, type AlimentNutrition } from '../core/aliments';
import type { AlimentPerso } from './modele';

export interface Aliment extends AlimentNutrition {
  id: string;
  nom: string;
  nomNorm: string;
  source: 'ciqual' | 'manuel' | 'codebarre';
  groupe?: string;
  favori?: boolean;
  /** Valeurs absentes dans Ciqual, signalées sur la fiche. */
  manquantes: string[];
}

export interface FichierCiqual {
  source: string;
  licence: string;
  version: string;
  aliments: (string | number)[][];
}

export const CITATION_CIQUAL = 'Anses. 2025. Table de composition nutritionnelle des aliments Ciqual';

const CHAMPS = ['kcal', 'proteines', 'lipides', 'glucides', 'fibres'] as const;

export function depuisCiqual(l: (string | number)[]): Aliment {
  const [code, nom, groupe, ...reste] = l;
  const v = reste.slice(0, 5).map(lireValeurCiqual);
  const [poidsUnitaireG, libelleUnite] = reste.slice(5) as [number | undefined, string | undefined];
  return {
    id: `ciqual:${code}`,
    nom: String(nom),
    nomNorm: normaliser(String(nom)),
    source: 'ciqual',
    groupe: String(groupe),
    kcal: v[0],
    proteines: v[1],
    lipides: v[2],
    glucides: v[3],
    fibres: v[4],
    uniteDefaut: poidsUnitaireG ? 'u' : 'g',
    poidsUnitaireG,
    libelleUnite,
    manquantes: CHAMPS.filter((_, i) => v[i] === null),
  };
}

/** Applique les préférences ou ajouts de l'utilisateur sur le catalogue Ciqual. */
export function fusionnerCatalogue(ciqual: Aliment[], perso: AlimentPerso[]): Map<string, Aliment> {
  const m = new Map(ciqual.map((a) => [a.id, a]));
  for (const p of perso) {
    if (p.supprime) continue;
    const base = m.get(p.id);
    const def = <T,>(v: T | undefined, d: T) => (v === undefined ? d : v);
    const nom = p.nom ?? base?.nom ?? 'Sans nom';
    const a: Aliment = {
      id: p.id,
      nom,
      nomNorm: normaliser(nom),
      source: base?.source ?? p.source,
      groupe: base?.groupe,
      kcal: def(p.kcal, base?.kcal ?? null),
      proteines: def(p.proteines, base?.proteines ?? null),
      lipides: def(p.lipides, base?.lipides ?? null),
      glucides: def(p.glucides, base?.glucides ?? null),
      fibres: def(p.fibres, base?.fibres ?? null),
      uniteDefaut: p.uniteDefaut ?? base?.uniteDefaut ?? 'g',
      poidsUnitaireG: p.poidsUnitaireG ?? base?.poidsUnitaireG,
      libelleUnite: p.libelleUnite ?? base?.libelleUnite,
      favori: p.favori ?? false,
      manquantes: base?.manquantes ?? [],
    };
    m.set(a.id, a);
  }
  return m;
}

/** Rang d'un aliment dans la recherche : ceux que tu utilises, puis tes ingrédients, puis la base Anses. */
export type Rang = 'utilise' | 'mes-ingredients' | 'anses';
export const LIBELLES_RANG: Record<Rang, string> = { utilise: 'Les plus utilisés', 'mes-ingredients': 'Mes ingrédients', anses: 'Base Anses (Ciqual)' };

/** Nombre d'utilisations par aliment ; une liste de récents vaut un classement décroissant. */
export type Usages = Map<string, number> | string[];
const versMap = (u: Usages | undefined) => (Array.isArray(u) ? new Map(u.map((id, i) => [id, u.length - i])) : (u ?? new Map<string, number>()));

export function rangDe(a: Aliment, usages: Map<string, number>): Rang {
  if (a.favori || (usages.get(a.id) ?? 0) > 0) return 'utilise';
  return a.source === 'ciqual' ? 'anses' : 'mes-ingredients';
}

/**
 * Recherche insensible aux accents : tous les mots doivent figurer. En tête les aliments utilisés
 * (favoris, puis du plus au moins utilisé), puis tes ingrédients ajoutés ou importés, puis la base Anses ;
 * dans chaque groupe, les noms qui commencent par la recherche, puis les plus courts.
 */
export function rechercherClasse(aliments: Iterable<Aliment>, texte: string, usages?: Usages, max = 50): { aliment: Aliment; rang: Rang }[] {
  const u = versMap(usages);
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  const debut = mots.join(' ');
  const ORDRE: Record<Rang, number> = { utilise: 0, 'mes-ingredients': 1, anses: 2 };
  const res: { aliment: Aliment; rang: Rang; cle: number[] }[] = [];
  for (const a of aliments) {
    if (!mots.every((m) => a.nomNorm.includes(m))) continue;
    const rang = rangDe(a, u);
    res.push({ aliment: a, rang, cle: [ORDRE[rang], a.favori ? 0 : 1, -(u.get(a.id) ?? 0), a.nomNorm.startsWith(debut) ? 0 : 1, a.nom.length] });
  }
  res.sort((x, y) => {
    for (let i = 0; i < x.cle.length; i++) if (x.cle[i] !== y.cle[i]) return x.cle[i] - y.cle[i];
    return x.aliment.nom.localeCompare(y.aliment.nom, 'fr');
  });
  return res.slice(0, max).map(({ aliment, rang }) => ({ aliment, rang }));
}

export function rechercher(aliments: Iterable<Aliment>, texte: string, usages?: Usages, max = 50): Aliment[] {
  return rechercherClasse(aliments, texte, usages, max).map((r) => r.aliment);
}

/**
 * Mes ingrédients : aliments ajoutés ou importés, favoris, et aliments déjà utilisés (repas ou plats).
 * C'est la base des propositions de repas et de menus (V3 et V4), au lieu de toute la table Anses.
 */
export function mesIngredients(cat: Map<string, Aliment>, usages: Map<string, number>, platsLignes: { alimentId: string }[] = []): Aliment[] {
  const ids = new Set<string>(platsLignes.map((l) => l.alimentId));
  for (const [id, n] of usages) if (n > 0) ids.add(id);
  return [...cat.values()].filter((a) => a.source !== 'ciqual' || a.favori || ids.has(a.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}
