/**
 * Copie figée du stockage de la V1 (src/data/db.ts au commit de la V1), pour vérifier la migration.
 * Ne pas modifier.
 */
import Dexie from 'dexie';

export class BaseV1 extends Dexie {
  constructor(nom: string) {
    super(nom);
    this.version(1).stores({
      profil: 'id',
      reglages: 'id',
      aliments: 'id, modifieLe',
      plats: 'id, nom',
      entrees: 'id, jour, [jour+repas], modifieLe',
      seances: 'id, jour',
      pesees: 'id, dateHeure',
    });
  }
}

/** Export au format de sauvegarde V1 (format « suivi-sauvegarde », version 1). */
export async function exporterV1(db: BaseV1) {
  const tables: Record<string, unknown[]> = {};
  for (const t of ['profil', 'reglages', 'aliments', 'plats', 'entrees', 'seances', 'pesees']) {
    tables[t] = (await db.table(t).toArray()).sort((a, b) => a.id.localeCompare(b.id));
  }
  return { format: 'suivi-sauvegarde', version: 1, exporteLe: '2026-03-08T20:00:00.000Z', tables };
}
