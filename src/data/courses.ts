import type { Jour } from '../core/dates';
import { maintenant, horodater } from './db';
import { db } from './depot';
import type { CourseEnr } from './modele';

/** Une même denrée fraîche peut revenir dans deux tranches : la case dépend du début de la tranche. */
export const idCourse = (debut: Jour, alimentId: string) => `${debut}|${alimentId}`;

export async function cocherCourse(semaine: Jour, debut: Jour, alimentId: string, coche: boolean) {
  const id = idCourse(debut, alimentId);
  const ancien = await db.courses.get(id);
  await db.courses.put(horodater<CourseEnr>({ ...ancien, id, creeLe: ancien?.creeLe, semaine, alimentId, coche }));
}

/** Range les articles achetés au frigo. Ils restent cochés dans la liste, marqués comme rangés. */
export async function rangerCourses(articles: { debut: Jour; alimentId: string; grammes: number }[], frigo: Map<string, number | undefined>) {
  const t = maintenant();
  const ajouts = new Map<string, number>();
  for (const a of articles) ajouts.set(a.alimentId, (ajouts.get(a.alimentId) ?? 0) + a.grammes);
  await db.transaction('rw', db.frigo, db.courses, async () => {
    for (const [id, g] of ajouts) {
      const ancien = await db.frigo.get(id);
      const reste = frigo.get(id);
      await db.frigo.put(horodater({ id, creeLe: ancien?.creeLe, quantite: Math.round((reste ?? 0) + g), type: 'g' as const, compteLe: t }));
    }
    for (const a of articles) {
      const c = await db.courses.get(idCourse(a.debut, a.alimentId));
      if (c) await db.courses.put({ ...c, coche: false, rangeG: (c.rangeG ?? 0) + a.grammes, modifieLe: t });
    }
  });
}
