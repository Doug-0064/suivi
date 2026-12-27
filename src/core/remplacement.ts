import { categorieDe, familleDe, groupeEquivalence, portionDe, type AlimentClasse } from './categories';
import { parGramme } from './solveur';

/** Bouton « Remplacer » : aliments du même groupe d'équivalence, à la bonne quantité, avec correction d'huile. */
export interface Remplacant {
  aliment: AlimentClasse;
  grammes: number;
  /** Même groupe d'équivalence ; sinon même famille, avec une correction d'huile. */
  memeGroupe: boolean;
  /** Huile à ajouter (+) ou à retirer (−) dans le repas, en grammes, par demi-cuillère (5 g). */
  huileG: number;
  auFrigo: boolean;
  /** Quantité réduite à une portion réaliste ou à ce qui reste au frigo : moins que l'équivalent. */
  reduite: boolean;
}

/** Quantité équivalente : mêmes protéines, mêmes glucides ou mêmes calories selon le rôle de l'aliment. */
export function quantiteEquivalente(ancien: AlimentClasse, grammes: number, nouveau: AlimentClasse): number {
  const a = parGramme(ancien);
  const b = parGramme(nouveau);
  const f = familleDe(ancien);
  let g = grammes;
  if (f === 'proteine' && b.proteinesG > 0) g = (grammes * a.proteinesG) / b.proteinesG;
  else if (f === 'feculent' && b.glucidesG > 0) g = (grammes * a.glucidesG) / b.glucidesG;
  else if (f === 'legume') g = grammes;
  else if (b.kcal > 0) g = (grammes * a.kcal) / b.kcal;
  const { pas, min } = portionDe(nouveau);
  return Math.max(Math.min(min, pas * 2), Math.min(600, Math.round(g / pas) * pas));
}

export function correctionHuile(ancien: AlimentClasse, gAncien: number, nouveau: AlimentClasse, gNouveau: number): number {
  const ecart = parGramme(ancien).lipidesG * gAncien - parGramme(nouveau).lipidesG * gNouveau;
  return Math.max(-30, Math.min(30, Math.round(ecart / 5) * 5));
}

export function remplacants(
  ancien: AlimentClasse,
  grammes: number,
  candidats: Iterable<AlimentClasse>,
  frigo: Map<string, number | undefined>,
  usages: Map<string, number>,
  max = 30,
): Remplacant[] {
  const groupe = groupeEquivalence(ancien);
  const famille = familleDe(ancien);
  const res: Remplacant[] = [];
  for (const a of candidats) {
    if (a.id === ancien.id || familleDe(a) !== famille) continue;
    if (a.kcal === null && a.proteines === null) continue;
    const memeGroupe = groupeEquivalence(a) === groupe;
    const equivalent = quantiteEquivalente(ancien, grammes, a);
    const { max: portion, pas } = portionDe(a);
    const dispo = frigo.get(a.id);
    // Pas de portion irréaliste (sept œufs), ni plus que ce qui reste au frigo.
    const plafond = Math.min(portion, dispo !== undefined && dispo >= pas ? Math.floor(dispo / pas + 1e-6) * pas : Infinity);
    const g = Math.min(equivalent, plafond);
    const proteine = ['viande', 'poisson', 'oeuf'].includes(categorieDe(a));
    res.push({ aliment: a, grammes: g, memeGroupe, huileG: !memeGroupe && proteine ? correctionHuile(ancien, grammes, a, g) : 0, auFrigo: frigo.has(a.id), reduite: g < equivalent });
  }
  const u = (r: Remplacant) => usages.get(r.aliment.id) ?? 0;
  return res
    .sort((x, y) => Number(y.auFrigo) - Number(x.auFrigo) || Number(y.memeGroupe) - Number(x.memeGroupe) || u(y) - u(x) || x.aliment.nom.localeCompare(y.aliment.nom, 'fr'))
    .slice(0, max);
}
