/** Lecture d'un produit Open Food Facts (API v2). Fonctions pures : le seul appel réseau est dans data/codebarre.ts. */

export interface ProduitLu {
  codeBarre: string;
  nom: string;
  kcal: number | null;
  proteines: number | null;
  lipides: number | null;
  glucides: number | null;
  fibres: number | null;
  poidsUnitaireG?: number;
  libelleUnite?: string;
  /** Valeurs absentes de la fiche, à compléter à la main. */
  manquantes: string[];
}

/** Code EAN-13, EAN-8 ou UPC-A valide (chiffre de contrôle compris). */
export function codeValide(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const c = code.padStart(13, '0').split('').map(Number);
  const somme = c.slice(0, 12).reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0);
  return (10 - (somme % 10)) % 10 === c[12];
}

export function urlProduit(code: string): string {
  return `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_fr,brands,nutriments,serving_quantity`;
}

/** Produit lu, ou undefined s'il n'existe pas dans la base ou n'a pas de nom. */
export function lireProduit(json: unknown, code: string): ProduitLu | undefined {
  const j = json as { status?: number; product?: Record<string, unknown> } | null;
  const p = j?.product;
  if (!p || j?.status === 0) return undefined;
  const texte = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const nomProduit = texte(p.product_name_fr) ?? texte(p.product_name);
  if (!nomProduit) return undefined;
  const marque = texte(p.brands)?.split(',')[0].trim();
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const val = (k: string) => {
    const v = n[k];
    const x = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
    return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(x * 100) / 100 : null;
  };
  const borne = (v: number | null) => (v !== null && v <= 100 ? v : null);
  const kj = val('energy_100g');
  let kcal = val('energy-kcal_100g') ?? (kj === null ? null : Math.round(kj / 4.184));
  if (kcal !== null && kcal > 900) kcal = null;
  const v = { kcal, proteines: borne(val('proteins_100g')), lipides: borne(val('fat_100g')), glucides: borne(val('carbohydrates_100g')), fibres: borne(val('fiber_100g')) };
  const portion = Number(p.serving_quantity);
  const noms = { kcal: 'calories', proteines: 'protéines', lipides: 'lipides', glucides: 'glucides' } as const;
  return {
    codeBarre: code,
    nom: marque && !nomProduit.toLowerCase().includes(marque.toLowerCase()) ? `${nomProduit} (${marque})` : nomProduit,
    ...v,
    ...(portion > 0 && portion < 1000 ? { poidsUnitaireG: portion, libelleUnite: 'portion' } : {}),
    manquantes: (Object.keys(noms) as (keyof typeof noms)[]).filter((k) => v[k] === null).map((k) => noms[k]),
  };
}
