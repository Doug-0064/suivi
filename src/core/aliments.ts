import type { Macros } from './objectif';

/** « 2 œufs », « 1,5 kiwi », « 2 c. à s. » : quantité et libellé d'unité accordés. */
export function texteUnites(n: number, libelle = 'u'): string {
  const v = Math.round(n * 100) / 100;
  const s = v >= 2 && /^[\p{L}]{2,}$/u.test(libelle) && !/[sxz]$/.test(libelle) ? 's' : '';
  return `${String(v).replace('.', ',')} ${libelle}${s}`;
}

export type TypeUnite = 'g' | 'u';

/** Valeurs pour 100 g. `null` = valeur absente dans la source, signalée sur la fiche. */
export interface Nutriments100g {
  kcal: number | null;
  proteines: number | null;
  lipides: number | null;
  glucides: number | null; // glucides nets : les fibres ne sont pas comptées dans les glucides de Ciqual
  fibres: number | null;
}

export interface AlimentNutrition extends Nutriments100g {
  uniteDefaut: TypeUnite;
  poidsUnitaireG?: number;
  libelleUnite?: string;
}

/**
 * Lecture d'une valeur Ciqual : « traces » compté 0, « < x » compté x/2,
 * « - » ou vide = absente (null). Virgule décimale française acceptée.
 */
export function lireValeurCiqual(brut: unknown): number | null {
  if (brut === null || brut === undefined) return null;
  if (typeof brut === 'number') return brut;
  const s = String(brut).trim().replace(',', '.');
  if (s === '' || s === '-') return null;
  if (s.toLowerCase() === 'traces') return 0;
  const inf = s.match(/^<\s*([\d.]+)$/);
  if (inf) return Number(inf[1]) / 2;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/** Calories calculées si absentes, avec les coefficients de Ciqual (4, 9, 4, fibres 2). */
export function kcalCalculees(n: Nutriments100g): number {
  return 4 * (n.proteines ?? 0) + 9 * (n.lipides ?? 0) + 4 * (n.glucides ?? 0) + 2 * (n.fibres ?? 0);
}

export function quantiteEnGrammes(quantite: number, type: TypeUnite, a: Pick<AlimentNutrition, 'poidsUnitaireG'>): number {
  if (type === 'g') return quantite;
  if (!a.poidsUnitaireG) throw new Error("Cet aliment n'a pas de poids unitaire : saisir en grammes.");
  return quantite * a.poidsUnitaireG;
}

/** Bascule g ↔ u en conservant la même masse. */
export function convertirQuantite(quantite: number, de: TypeUnite, vers: TypeUnite, a: Pick<AlimentNutrition, 'poidsUnitaireG'>): number {
  if (de === vers) return quantite;
  const g = quantiteEnGrammes(quantite, de, a);
  if (vers === 'g') return g;
  if (!a.poidsUnitaireG) throw new Error("Cet aliment n'a pas de poids unitaire.");
  return g / a.poidsUnitaireG;
}

export function apportPour(quantite: number, type: TypeUnite, a: AlimentNutrition): Macros {
  const f = quantiteEnGrammes(quantite, type, a) / 100;
  return {
    kcal: (a.kcal ?? kcalCalculees(a)) * f,
    proteinesG: (a.proteines ?? 0) * f,
    lipidesG: (a.lipides ?? 0) * f,
    glucidesG: (a.glucides ?? 0) * f,
  };
}

export const MACROS_ZERO: Macros = { kcal: 0, proteinesG: 0, lipidesG: 0, glucidesG: 0 };

export function additionner(liste: Macros[]): Macros {
  return liste.reduce(
    (s, m) => ({
      kcal: s.kcal + m.kcal,
      proteinesG: s.proteinesG + m.proteinesG,
      lipidesG: s.lipidesG + m.lipidesG,
      glucidesG: s.glucidesG + m.glucidesG,
    }),
    MACROS_ZERO,
  );
}

/** Recherche insensible aux accents et à la casse. */
export function normaliser(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
}
