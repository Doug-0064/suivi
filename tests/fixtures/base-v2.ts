/**
 * Copie figée du stockage de la V2 (src/data/db.ts au commit df6bd3e), pour vérifier la migration.
 * Ne pas modifier.
 */
import Dexie from 'dexie';

export class BaseV2 extends Dexie {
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
    this.version(2).stores({
      bilans: 'id, jour',
      plan: 'id',
      semaines: 'id, debut',
      recalages: 'id, date',
      objectifsSportifs: 'id, debut',
      niveaux: 'id',
    });
  }
}
