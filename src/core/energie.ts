import type { Coefficients } from './reglages';

/** Métabolisme de base, Mifflin-St Jeor (homme). Le poids est le poids de tendance. */
export function metabolismeBase(poidsKg: number, tailleCm: number, ageAns: number): number {
  return 10 * poidsKg + 6.25 * tailleCm - 5 * ageAns + 5;
}

/** Dépense d'une journée sans sport = MB × facteur d'activité. */
export function depenseSansSport(mb: number, c: Pick<Coefficients, 'facteurActivite'>): number {
  return mb * c.facteurActivite;
}
