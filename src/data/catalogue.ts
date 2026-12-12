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

/**
 * Recherche insensible aux accents : tous les mots doivent figurer ; favoris puis récents en tête,
 * puis les noms qui commencent par la recherche, puis les plus courts.
 */
export function rechercher(aliments: Iterable<Aliment>, texte: string, recents: string[] = [], max = 50): Aliment[] {
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  const rangRecent = new Map(recents.map((id, i) => [id, i]));
  const res: Aliment[] = [];
  for (const a of aliments) if (mots.every((m) => a.nomNorm.includes(m))) res.push(a);
  const debut = mots.join(' ');
  const score = (a: Aliment) =>
    (a.favori ? 0 : 1e9) + (rangRecent.get(a.id) ?? 1e4) * 1e4 + (a.nomNorm.startsWith(debut) ? 0 : 5e4) + a.nom.length;
  return res.sort((x, y) => score(x) - score(y)).slice(0, max);
}
