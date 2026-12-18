export const kcal = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} kcal`;
export const g = (v: number) => `${Math.round(v)} g`;
export const kg = (v: number, d = 1) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })} kg`;
export function dateLongue(j: string): string {
  const [a, m, d] = j.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}
export function dateCourte(j: string): string {
  const [a, m, d] = j.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
/** Jour et mois seuls (« 20 sept. »), pour les axes de graphique. */
export function jourMois(j: string): string {
  const [a, m, d] = j.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}
/** Lecture d'un nombre saisi au clavier français (virgule acceptée). */
export function nombre(s: string): number | undefined {
  const v = Number(String(s).replace(',', '.').trim());
  return s.trim() !== '' && Number.isFinite(v) ? v : undefined;
}
export function maintenantLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
