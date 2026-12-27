import { lireProduit, urlProduit, type ProduitLu } from '../core/codebarre';

/**
 * Seule connexion de l'application : le numéro du produit part vers Open Food Facts, sans cookie
 * ni donnée personnelle.
 */
export async function chercherProduit(code: string): Promise<ProduitLu | undefined> {
  let r: Response;
  try {
    r = await fetch(urlProduit(code), { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch {
    throw new Error('Pas de connexion : le scan d’un produit nouveau a besoin d’Internet.');
  }
  if (r.status === 404) return undefined;
  if (!r.ok) throw new Error('Open Food Facts ne répond pas pour le moment. Réessaie plus tard, ou saisis l’aliment à la main.');
  return lireProduit(await r.json(), code);
}
