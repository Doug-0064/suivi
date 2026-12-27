import { normaliser } from './aliments';
import { categorieDe, type AlimentClasse } from './categories';

/**
 * Saisons des fruits et légumes frais en France métropolitaine : une proposition, corrigeable sur la fiche
 * de chaque aliment. Surgelés, conserves, compotes et fruits secs se mangent toute l'année.
 */
const CALENDRIER: [RegExp, number[]][] = [
  [/\babricots?\b/, [6, 7, 8]],
  [/\bartichauts?\b/, [5, 6, 7, 8, 9]],
  [/\basperges?\b/, [4, 5, 6]],
  [/\baubergines?\b/, [6, 7, 8, 9]],
  [/\bbetteraves?\b/, [1, 2, 3, 6, 7, 8, 9, 10, 11, 12]],
  [/\bblettes?\b/, [5, 6, 7, 8, 9, 10, 11]],
  [/\bbrocolis?\b/, [6, 7, 8, 9, 10, 11]],
  [/\bcerises?\b/, [5, 6, 7]],
  [/\bceleri/, [1, 2, 3, 7, 8, 9, 10, 11, 12]],
  [/\bchoux? de bruxelles\b/, [1, 2, 3, 10, 11, 12]],
  [/\bchoux?.fleurs?\b/, [1, 2, 3, 4, 5, 9, 10, 11, 12]],
  [/\bchoux?\b/, [1, 2, 3, 4, 9, 10, 11, 12]],
  [/\b(clementines?|mandarines?)\b/, [1, 2, 11, 12]],
  [/\bconcombres?\b/, [5, 6, 7, 8, 9]],
  [/\b(courge|potiron|potimarron|butternut)s?\b/, [1, 2, 9, 10, 11, 12]],
  [/\bcourgettes?\b/, [5, 6, 7, 8, 9]],
  [/\bendives?\b/, [1, 2, 3, 4, 10, 11, 12]],
  [/\bepinards?\b/, [3, 4, 5, 6, 9, 10, 11]],
  [/\bfenouils?\b/, [5, 6, 7, 8, 9, 10, 11]],
  [/\bfigues?\b/, [7, 8, 9, 10]],
  [/\bfraises?\b/, [4, 5, 6, 7]],
  [/\bframboises?\b/, [6, 7, 8, 9]],
  [/\bharicots? (verts?|beurre|plats?)\b/, [6, 7, 8, 9]],
  [/\bkiwis?\b/, [1, 2, 3, 4, 11, 12]],
  [/\bmache\b/, [1, 2, 3, 10, 11, 12]],
  [/\bmelons?\b/, [6, 7, 8, 9]],
  [/\bmyrtilles?\b/, [7, 8, 9]],
  [/\bnavets?\b/, [1, 2, 3, 4, 5, 10, 11, 12]],
  [/\boranges?\b/, [1, 2, 3, 4, 12]],
  [/\bpamplemousses?\b/, [1, 2, 3, 4, 5, 6, 12]],
  [/\bpanais\b/, [1, 2, 3, 10, 11, 12]],
  [/\bpasteques?\b/, [6, 7, 8]],
  [/\b(peches?|nectarines?|brugnons?)\b/, [6, 7, 8, 9]],
  [/\bpetits? pois\b/, [5, 6, 7]],
  [/\bpoireaux?\b/, [1, 2, 3, 4, 9, 10, 11, 12]],
  [/\bpoires?\b/, [1, 2, 3, 8, 9, 10, 11, 12]],
  [/\bpoivrons?\b/, [6, 7, 8, 9]],
  [/\bpommes?\b/, [1, 2, 3, 4, 8, 9, 10, 11, 12]],
  [/\bprunes?\b/, [7, 8, 9]],
  [/\bradis\b/, [3, 4, 5, 6, 7, 8, 9]],
  [/\braisins?\b/, [8, 9, 10]],
  [/\btomates?\b/, [5, 6, 7, 8, 9]],
];

const TOUTE_ANNEE = /surgel|appertis|conserve|bocal|compote|confiture|sech|concentr|jus\b|coulis|sirop|puree/;

/** Mois de saison (1 à 12), ou `undefined` si l'aliment se mange toute l'année. */
export function moisDeSaison(a: AlimentClasse): number[] | undefined {
  if (a.mois) return a.mois.length && a.mois.length < 12 ? a.mois : undefined;
  const c = categorieDe(a);
  if (c !== 'legume' && c !== 'fruit') return undefined;
  const n = normaliser(a.nom);
  if (TOUTE_ANNEE.test(n)) return undefined;
  return CALENDRIER.find(([r]) => r.test(n))?.[1];
}

export function deSaison(a: AlimentClasse, mois: number): boolean {
  return moisDeSaison(a)?.includes(mois) ?? true;
}
