import { horodater } from './db';
import * as depot from './depot';
import { db } from './depot';
import type { ComplementProteine, Reglages } from './modele';

/** Whey protéine vanille de Decathlon : valeurs pour 100 g et dose de 30 g de la fiche produit (decathlon.fr). */
export const WHEY = { nom: 'Whey protéine vanille (Decathlon)', kcal: 366, proteines: 70, lipides: 3.6, glucides: 15, uniteDefaut: 'u' as const, poidsUnitaireG: 30, libelleUnite: 'dose' };

export async function changerComplement(champs: Partial<ComplementProteine>) {
  await db.transaction('rw', db.reglages, async () => {
    const r = await db.reglages.get('reglages');
    const complement: ComplementProteine = { actif: true, alimentId: '', doseG: WHEY.poidsUnitaireG, ...r?.complement, ...champs };
    await db.reglages.put(horodater<Reglages>({ ...r, id: 'reglages', coefficients: r?.coefficients ?? ({} as Reglages['coefficients']), complement }));
  });
}

/** Active le complément. Au premier usage, la whey rejoint « Mes aliments » ; un produit déjà choisi est gardé. */
export async function activerWhey() {
  const id = (await db.reglages.get('reglages'))?.complement?.alimentId;
  const a = id ? (await depot.catalogue()).get(id) : undefined;
  if (a && !a.masque) return changerComplement({ actif: true });
  const existe = (await depot.alimentsManuels()).find((x) => x.nom === WHEY.nom);
  const alimentId = existe?.id ?? (await depot.enregistrerAliments([WHEY])).ids[0];
  // « Autre » : elle ne sert pas de viande ou de laitage quand l'application compose un repas.
  if (!existe) await depot.modifierAliment(alimentId, { categorie: 'autre' });
  await changerComplement({ actif: true, alimentId });
}
