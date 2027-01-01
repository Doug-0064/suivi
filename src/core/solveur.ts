import { MACROS_ZERO } from './aliments';
import type { Macros } from './objectif';

/**
 * Petit solveur de quantités : trouve, sur des portions réalistes et des pas simples (10 g, demi-pièce),
 * les quantités qui s'approchent le plus d'une cible. Le coût est convexe ; on descend par pas d'une ou
 * de deux quantités à la fois. Aucun appel réseau, quelques millisecondes.
 */
export interface Variable {
  /** Apport d'un gramme. */
  parG: Macros;
  min: number;
  max: number;
  pas: number;
  usuel: number;
  legume?: boolean;
  /** Peut rester à zéro (complément ajouté seulement s'il aide). */
  facultatif?: boolean;
  /** Ligne du menu qui peut être retirée si l'objectif ne tient pas autrement. */
  retirable?: boolean;
  /** Repas auquel appartient la ligne (indice dans `kcalGroupes`). */
  groupe?: number;
}

export interface CibleSolveur {
  kcal: number;
  proteinesG?: number;
  /** « min » : au moins ; « autour » : ± 5 g. */
  proteines?: 'min' | 'autour';
  glucidesG?: number;
  lipidesG?: number;
  legumes?: { min: number; max: number };
  /** Calories visées par repas, pour ne pas tout mettre dans un seul. */
  kcalGroupes?: number[];
  /** Calories et protéines d'abord ; glucides et répartition entre les repas ensuite. */
  strict?: boolean;
}

export interface Solution {
  grammes: number[];
  totaux: Macros;
  legumesG: number;
  cout: number;
}

export function parGramme(a: { kcal: number | null; proteines: number | null; lipides: number | null; glucides: number | null; fibres: number | null }): Macros {
  const p = a.proteines ?? 0, l = a.lipides ?? 0, g = a.glucides ?? 0;
  return { kcal: (a.kcal ?? 4 * p + 9 * l + 4 * g + 2 * (a.fibres ?? 0)) / 100, proteinesG: p / 100, lipidesG: l / 100, glucidesG: g / 100 };
}

const carre = (x: number) => x * x;

export function totauxDe(vars: Variable[], x: number[]): Macros {
  const t = { ...MACROS_ZERO };
  vars.forEach((v, i) => {
    t.kcal += v.parG.kcal * x[i];
    t.proteinesG += v.parG.proteinesG * x[i];
    t.lipidesG += v.parG.lipidesG * x[i];
    t.glucidesG += v.parG.glucidesG * x[i];
  });
  return t;
}

export function resoudre(vars: Variable[], c: CibleSolveur): Solution {
  const n = vars.length;
  // État courant tenu à jour à chaque pas : kcal, P, L, G, légumes, kcal par repas.
  const nbG = c.kcalGroupes?.length ?? 0;
  const etat = new Float64Array(5 + nbG);
  const x = vars.map((v) => (v.facultatif ? 0 : Math.min(v.max, Math.max(v.min, v.usuel))));
  const appliquer = (e: Float64Array, i: number, d: number) => {
    const v = vars[i];
    e[0] += v.parG.kcal * d;
    e[1] += v.parG.proteinesG * d;
    e[2] += v.parG.lipidesG * d;
    e[3] += v.parG.glucidesG * d;
    if (v.legume) e[4] += d;
    if (nbG && v.groupe !== undefined) e[5 + v.groupe] += v.parG.kcal * d;
  };
  x.forEach((q, i) => appliquer(etat, i, q));

  const coutEtat = (e: Float64Array) => {
    let s = (c.strict ? 16 : 4) * carre((e[0] - c.kcal) / Math.max(20, 0.05 * c.kcal));
    if (c.proteinesG !== undefined) {
      const d = e[1] - c.proteinesG;
      s += c.proteines === 'min' ? (d < 0 ? 4 * carre(d / 4) : 0.02 * carre(d / 10)) : 4 * carre(d / 5);
    }
    if (c.glucidesG !== undefined) s += (c.strict ? 0.5 : 2) * carre((e[3] - c.glucidesG) / 10);
    if (c.lipidesG !== undefined) s += 0.2 * carre((e[2] - c.lipidesG) / 10);
    if (c.legumes) s += 3 * carre(Math.max(0, c.legumes.min - e[4], e[4] - c.legumes.max) / 50);
    for (let k = 0; k < nbG; k++) s += (c.strict ? 0.15 : 0.4) * carre((e[5 + k] - c.kcalGroupes![k]) / Math.max(40, 0.25 * c.kcalGroupes![k]));
    return s;
  };
  // Préférence légère pour la portion habituelle ; un complément a un petit coût fixe.
  const coutLigne = (i: number, q: number) => (vars[i].facultatif ? (q > 0 ? 0.4 + 0.02 * carre((q - vars[i].usuel) / vars[i].usuel) : 0) : q === 0 && vars[i].retirable ? 1 : 0.1 * carre((q - vars[i].usuel) / vars[i].usuel));

  /** Quantité suivante autorisée, ou undefined si on sort des bornes. */
  const bouger = (i: number, pas: number): number | undefined => {
    const v = vars[i];
    if (v.max < v.min) return undefined;
    const retirable = v.facultatif || v.retirable;
    if (retirable && x[i] === 0) return pas > 0 ? Math.min(v.max, v.min + (pas - 1) * v.pas) : undefined;
    const q = x[i] + pas * v.pas;
    if (retirable && q < v.min - 1e-9) return 0;
    if (q < v.min - 1e-9 || q > v.max + 1e-9) return undefined;
    return q;
  };

  let courant = coutEtat(etat) + x.reduce((s, q, i) => s + coutLigne(i, q), 0);
  const essai = new Float64Array(etat.length);
  const PAS = [1, -1, 2, -2, 5, -5, 12, -12];
  for (let tour = 0; tour < 250; tour++) {
    let mieux: { i: number; qi: number; j?: number; qj?: number; cout: number } | undefined;
    const base = x.reduce((s, q, i) => s + coutLigne(i, q), 0);
    const tester = (i: number, qi: number, j?: number, qj?: number) => {
      essai.set(etat);
      appliquer(essai, i, qi - x[i]);
      let lignes = base - coutLigne(i, x[i]) + coutLigne(i, qi);
      if (j !== undefined) {
        appliquer(essai, j, qj! - x[j]);
        lignes += coutLigne(j, qj!) - coutLigne(j, x[j]);
      }
      const cout = coutEtat(essai) + lignes;
      if (cout < (mieux?.cout ?? courant) - 1e-9) mieux = { i, qi, j, qj, cout };
    };
    for (let i = 0; i < n; i++) for (const p of PAS) {
      const q = bouger(i, p);
      if (q !== undefined && q !== x[i]) tester(i, q);
    }
    if (!mieux) {
      for (let i = 0; i < n; i++) for (const p of [1, -1, 3, -3]) {
        const qi = bouger(i, p);
        if (qi === undefined || qi === x[i]) continue;
        for (let j = i + 1; j < n; j++) for (const r of [1, -1, 3, -3]) {
          const qj = bouger(j, r);
          if (qj !== undefined && qj !== x[j]) tester(i, qi, j, qj);
        }
      }
    }
    if (!mieux) break;
    const m: { i: number; qi: number; j?: number; qj?: number; cout: number } = mieux;
    appliquer(etat, m.i, m.qi - x[m.i]);
    x[m.i] = m.qi;
    if (m.j !== undefined) {
      appliquer(etat, m.j, m.qj! - x[m.j]);
      x[m.j] = m.qj!;
    }
    courant = m.cout;
  }
  const totaux = totauxDe(vars, x);
  return { grammes: x, totaux, legumesG: vars.reduce((s, v, i) => s + (v.legume ? x[i] : 0), 0), cout: courant };
}
