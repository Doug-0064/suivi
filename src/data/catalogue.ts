import { additionner, apportPour, lireValeurCiqual, normaliser, quantiteEnGrammes, type AlimentNutrition } from '../core/aliments';
import type { Categorie } from '../core/categories';
import type { AlimentPerso, Plat } from './modele';

export interface Aliment extends AlimentNutrition {
  id: string;
  nom: string;
  nomNorm: string;
  source: 'ciqual' | 'manuel' | 'codebarre' | 'plat';
  groupe?: string;
  sousGroupe?: string;
  categorie?: Categorie;
  mois?: number[];
  codeBarre?: string;
  /** Gardé pour relire l'historique, mais plus proposé (plat supprimé, menu). */
  masque?: boolean;
  favori?: boolean;
  /** Valeurs absentes dans Ciqual, signalées sur la fiche. */
  manquantes: string[];
}

export interface FichierCiqual {
  source: string;
  licence: string;
  version: string;
  aliments: (string | number)[][];
  sousGroupes?: Record<string, number[]>;
}

/** Catalogue Ciqual complet, avec le sous-groupe de chaque aliment. */
export function lireCiqual(f: FichierCiqual): Aliment[] {
  const sous = new Map<string, string>(Object.entries(f.sousGroupes ?? {}).flatMap(([nom, codes]) => codes.map((c) => [`ciqual:${c}`, nom] as const)));
  return f.aliments.map((l) => {
    const a = depuisCiqual(l);
    return { ...a, sousGroupe: sous.get(a.id) };
  });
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
      sousGroupe: base?.sousGroupe,
      categorie: p.categorie,
      mois: p.mois,
      codeBarre: p.codeBarre,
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

export const PREFIXE_PLAT = 'plat:';
export const idAlimentPlat = (platId: string) => PREFIXE_PLAT + platId;

/**
 * Un plat enregistré est-il un menu (aliments mangés ensemble) ou une recette comptée comme un aliment ?
 * Pour les plats de la V1 et de la V2, sans `nature` : un plat avec un repas habituel ou cité par les menus type
 * du plan est un menu ; les autres sont des recettes. Le choix se corrige sur la fiche du plat.
 */
export function estMenu(p: Pick<Plat, 'id' | 'nature' | 'repasHabituel'>, idsMenusType?: Set<string>): boolean {
  if (p.nature) return p.nature === 'menu';
  return !!p.repasHabituel || !!idsMenusType?.has(p.id);
}

/**
 * Ajoute les plats au catalogue, avec leurs valeurs pour 100 g (poids du plat fini s'il est saisi).
 * Un plat peut en utiliser un autre ; une boucle est ignorée. Une unité = la recette entière.
 */
export function ajouterPlats(cat: Map<string, Aliment>, plats: Plat[], idsMenusType?: Set<string>): Map<string, Aliment> {
  const parId = new Map(plats.map((p) => [idAlimentPlat(p.id), p]));
  const enCours = new Set<string>();
  const calculer = (id: string): Aliment | undefined => {
    const deja = cat.get(id);
    if (deja) return deja;
    const p = parId.get(id);
    if (!p || enCours.has(id)) return undefined;
    enCours.add(id);
    let poids = 0;
    let fibres = 0;
    const total = additionner(
      p.lignes.flatMap((l) => {
        const a = l.alimentId.startsWith(PREFIXE_PLAT) ? calculer(l.alimentId) : cat.get(l.alimentId);
        if (!a) return [];
        try {
          const g = quantiteEnGrammes(l.quantite, l.type, a);
          poids += g;
          fibres += ((a.fibres ?? 0) * g) / 100;
          return [apportPour(l.quantite, l.type, a)];
        } catch {
          return [];
        }
      }),
    );
    enCours.delete(id);
    const fini = p.poidsFiniG || poids;
    const pour100 = (v: number) => (fini > 0 ? (v / fini) * 100 : 0);
    const a: Aliment = {
      id,
      nom: p.nom,
      nomNorm: normaliser(p.nom),
      source: 'plat',
      kcal: pour100(total.kcal),
      proteines: pour100(total.proteinesG),
      lipides: pour100(total.lipidesG),
      glucides: pour100(total.glucidesG),
      fibres: pour100(fibres),
      uniteDefaut: 'g',
      poidsUnitaireG: fini || undefined,
      libelleUnite: 'recette',
      manquantes: [],
      masque: !!p.supprime || estMenu(p, idsMenusType),
    };
    cat.set(id, a);
    return a;
  };
  for (const id of parId.keys()) calculer(id);
  return cat;
}

/** Rang d'un aliment dans la recherche : ceux que tu utilises, puis tes ingrédients, puis la base Anses. */
export type Rang = 'utilise' | 'mes-ingredients' | 'anses';
export const LIBELLES_RANG: Record<Rang, string> = { utilise: 'Les plus utilisés', 'mes-ingredients': 'Mes aliments ajoutés et mes plats', anses: 'Base Anses (Ciqual)' };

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
    if (a.masque) continue;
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
  return [...cat.values()].filter((a) => !a.masque && (a.source !== 'ciqual' || a.favori || ids.has(a.id))).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}
