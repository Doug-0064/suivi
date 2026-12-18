/** Dates au format AAAA-MM-JJ (jour local), sans fuseau horaire. */
export type Jour = string;

const MS_JOUR = 86_400_000;

function versUtc(j: Jour): number {
  const [a, m, d] = j.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

export function ecartJours(de: Jour, a: Jour): number {
  return Math.round((versUtc(a) - versUtc(de)) / MS_JOUR);
}

export function ajouterJours(j: Jour, n: number): Jour {
  return new Date(versUtc(j) + n * MS_JOUR).toISOString().slice(0, 10);
}

export function jourLocal(d: Date = new Date()): Jour {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Âge en années révolues au jour donné. */
export function age(naissance: Jour, jour: Jour): number {
  const [an, mn, dn] = naissance.split('-').map(Number);
  const [a, m, d] = jour.split('-').map(Number);
  let ans = a - an;
  if (m < mn || (m === mn && d < dn)) ans--;
  return ans;
}

export interface Periode {
  debut: Jour;
  fin: Jour; // incluse
}

export function dansPeriodes(j: Jour, periodes: Periode[]): boolean {
  return periodes.some((p) => j >= p.debut && j <= p.fin);
}

/** Lundi de la semaine d'un jour. */
export function lundiDe(j: Jour): Jour {
  const d = new Date(versUtc(j)).getUTCDay(); // 0 = dimanche
  return ajouterJours(j, -((d + 6) % 7));
}
