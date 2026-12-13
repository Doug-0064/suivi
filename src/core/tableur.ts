import { normaliser } from './aliments';
import type { Jour } from './dates';

/** Lecture tolérante des tableaux Excel importés : en-têtes libres d'ordre, virgule décimale, dates françaises. */

export type Cellule = string | number | boolean | Date | null | undefined;
export type Lignes = Cellule[][];

export interface Colonne {
  nom: string;
  obligatoire: boolean;
  aide: string;
  liste?: readonly string[];
}

export interface DefOnglet {
  nom: string;
  colonnes: Colonne[];
}

export interface ErreurLigne {
  onglet: string;
  /** Numéro de ligne tel qu'affiché dans Excel (l'en-tête est la ligne 1). */
  ligne: number;
  message: string;
}

/** Nom de colonne ou d'onglet comparable : sans accents, sans casse, espaces et tirets en « _ ». */
export function cleColonne(s: unknown): string {
  return normaliser(String(s ?? '')).trim().replace(/[\s-]+/g, '_');
}

export class ErreurValeur extends Error {}

/** Accès aux cellules d'une ligne par nom de colonne. */
export class Ligne {
  constructor(
    private readonly index: Map<string, number>,
    private readonly cellules: Cellule[],
    readonly numero: number,
  ) {}

  brut(col: string): Cellule {
    const i = this.index.get(col);
    return i === undefined ? undefined : this.cellules[i];
  }

  vide(col: string): boolean {
    const v = this.brut(col);
    return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  }

  texte(col: string): string | undefined {
    if (this.vide(col)) return undefined;
    const v = this.brut(col);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return String(v).trim();
  }

  texteRequis(col: string): string {
    const t = this.texte(col);
    if (t === undefined) throw new ErreurValeur(`« ${col} » est vide`);
    return t;
  }

  /**
   * Nombre : virgule ou point décimal ; « traces » = 0, « < x » = x/2 (règles de Ciqual) si `ciqual`.
   * Refuse le texte non numérique et les valeurs négatives.
   */
  nombre(col: string, opts: { ciqual?: boolean } = {}): number | undefined {
    if (this.vide(col)) return undefined;
    const v = this.brut(col);
    let n: number;
    if (typeof v === 'number') n = v;
    else {
      const s = String(v).trim().replace(/\s/g, '').replace(',', '.');
      const inf = opts.ciqual ? s.match(/^<([\d.]+)$/) : null;
      if (opts.ciqual && s.toLowerCase() === 'traces') n = 0;
      else if (inf) n = Number(inf[1]) / 2;
      else n = Number(s);
    }
    if (!Number.isFinite(n)) throw new ErreurValeur(`« ${col} » n'est pas un nombre (${String(v)})`);
    if (n < 0) throw new ErreurValeur(`« ${col} » est négatif`);
    return n;
  }

  nombreRequis(col: string, opts: { ciqual?: boolean } = {}): number {
    const n = this.nombre(col, opts);
    if (n === undefined) throw new ErreurValeur(`« ${col} » est vide`);
    return n;
  }

  /** Date : vraie date Excel, JJ/MM/AAAA, JJ/MM/AA ou AAAA-MM-JJ. */
  date(col: string): Jour | undefined {
    if (this.vide(col)) return undefined;
    const v = this.brut(col);
    if (v instanceof Date) {
      // Les dates Excel sont lues à minuit UTC.
      return v.toISOString().slice(0, 10);
    }
    if (typeof v === 'number') {
      // Numéro de série Excel (jours depuis le 30/12/1899).
      return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000).toISOString().slice(0, 10);
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (m) {
      const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      return verifierDate(a, Number(m[2]), Number(m[1]), col, s);
    }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return verifierDate(Number(m[1]), Number(m[2]), Number(m[3]), col, s);
    throw new ErreurValeur(`« ${col} » n'est pas une date (${s})`);
  }

  dateRequise(col: string): Jour {
    const d = this.date(col);
    if (d === undefined) throw new ErreurValeur(`« ${col} » est vide`);
    return d;
  }

  /** oui / non (vide = défaut). */
  ouiNon(col: string, defaut = false): boolean {
    if (this.vide(col)) return defaut;
    const v = this.brut(col);
    if (typeof v === 'boolean') return v;
    const s = cleColonne(v);
    if (['oui', 'o', 'x', '1', 'vrai', 'yes'].includes(s)) return true;
    if (['non', 'n', '0', 'faux', 'no'].includes(s)) return false;
    throw new ErreurValeur(`« ${col} » doit valoir oui ou non (${String(v)})`);
  }

  /** Valeur d'une liste fermée, comparée sans accents ni casse. */
  choix<T extends string>(col: string, liste: readonly T[]): T | undefined {
    if (this.vide(col)) return undefined;
    const s = cleColonne(this.brut(col));
    const t = liste.find((x) => cleColonne(x) === s);
    if (!t) throw new ErreurValeur(`« ${col} » doit valoir ${liste.join(', ')} (${String(this.brut(col))})`);
    return t;
  }

  choixRequis<T extends string>(col: string, liste: readonly T[]): T {
    const t = this.choix(col, liste);
    if (t === undefined) throw new ErreurValeur(`« ${col} » est vide`);
    return t;
  }
}

function verifierDate(a: number, m: number, j: number, col: string, brut: string): Jour {
  const d = new Date(Date.UTC(a, m - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) {
    throw new ErreurValeur(`« ${col} » n'est pas une date valide (${brut})`);
  }
  return d.toISOString().slice(0, 10);
}

export interface Onglet {
  /** Lignes de données non vides, avec leur numéro Excel. */
  lignes: Ligne[];
  /** Colonnes obligatoires absentes de l'en-tête. */
  colonnesManquantes: string[];
}

/** Lit un onglet : la première ligne non vide est l'en-tête ; les lignes entièrement vides sont ignorées. */
export function lireOnglet(lignes: Lignes, def: DefOnglet): Onglet {
  const estVide = (l: Cellule[]) => l.every((c) => c === null || c === undefined || (typeof c === 'string' && c.trim() === ''));
  const iEntete = lignes.findIndex((l) => !estVide(l));
  if (iEntete < 0) return { lignes: [], colonnesManquantes: [] };
  const index = new Map<string, number>();
  lignes[iEntete].forEach((c, i) => {
    const k = cleColonne(c);
    if (k && !index.has(k)) index.set(k, i);
  });
  const colonnesManquantes = def.colonnes.filter((c) => c.obligatoire && !index.has(c.nom)).map((c) => c.nom);
  const res: Ligne[] = [];
  for (let i = iEntete + 1; i < lignes.length; i++) {
    if (!estVide(lignes[i])) res.push(new Ligne(index, lignes[i], i + 1));
  }
  return { lignes: res, colonnesManquantes };
}

/** Cherche un onglet par son nom, sans accents ni casse. */
export function trouverOnglet(classeur: Map<string, Lignes>, nom: string): Lignes | undefined {
  const k = cleColonne(nom);
  for (const [n, l] of classeur) if (cleColonne(n) === k) return l;
  return undefined;
}

/**
 * Applique `lire` à chaque ligne : une ligne en erreur est notée et ignorée, le reste continue.
 */
export function lireLignes<T>(
  onglet: Onglet,
  nomOnglet: string,
  erreurs: ErreurLigne[],
  lire: (l: Ligne) => T,
): { valeur: T; ligne: number }[] {
  if (onglet.colonnesManquantes.length) {
    erreurs.push({
      onglet: nomOnglet,
      ligne: 1,
      message: `colonne(s) obligatoire(s) absente(s) : ${onglet.colonnesManquantes.join(', ')} ; onglet ignoré`,
    });
    return [];
  }
  const res: { valeur: T; ligne: number }[] = [];
  for (const l of onglet.lignes) {
    try {
      res.push({ valeur: lire(l), ligne: l.numero });
    } catch (e) {
      if (!(e instanceof ErreurValeur)) throw e;
      erreurs.push({ onglet: nomOnglet, ligne: l.numero, message: e.message });
    }
  }
  return res;
}
