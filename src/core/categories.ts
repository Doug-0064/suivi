import { normaliser, type Nutriments100g, type TypeUnite } from './aliments';

/** Rôle d'un aliment dans un repas : sert aux équivalences, au frigo, aux menus et aux courses. */
export type Categorie =
  | 'viande' | 'poisson' | 'oeuf' | 'legumineuse' | 'laitier' | 'fromage' | 'legume' | 'feculent' | 'pain'
  | 'fruit' | 'oleagineux' | 'matiere-grasse' | 'sucre' | 'plat' | 'boisson' | 'autre';

export const LIBELLES_CATEGORIE: Record<Categorie, string> = {
  viande: 'Viande',
  poisson: 'Poisson',
  oeuf: 'Œufs',
  legumineuse: 'Légumes secs',
  laitier: 'Laitages',
  fromage: 'Fromage',
  legume: 'Légumes',
  feculent: 'Féculents',
  pain: 'Pain et céréales',
  fruit: 'Fruits',
  oleagineux: 'Fruits à coque',
  'matiere-grasse': 'Huile, beurre, sauces grasses',
  sucre: 'Produits sucrés',
  plat: 'Plats cuisinés',
  boisson: 'Boissons',
  autre: 'Autres',
};
export const CATEGORIES = Object.keys(LIBELLES_CATEGORIE) as Categorie[];

export interface AlimentClasse extends Nutriments100g {
  id: string;
  nom: string;
  source: 'ciqual' | 'manuel' | 'codebarre' | 'plat';
  groupe?: string;
  sousGroupe?: string;
  uniteDefaut: TypeUnite;
  poidsUnitaireG?: number;
  /** Choix de l'utilisateur, prioritaires sur la classification automatique. */
  categorie?: Categorie;
  mois?: number[];
}

/** Classement d'après le groupe et le sous-groupe Ciqual. */
function depuisGroupe(a: AlimentClasse): Categorie | undefined {
  const g = normaliser(a.groupe ?? '');
  const s = normaliser(a.sousGroupe ?? '');
  const n = normaliser(a.nom);
  if (!g) return undefined;
  if (s.startsWith('oeufs')) return 'oeuf';
  if (s.includes('poisson') || s.startsWith('mollusques')) return g.startsWith('viandes') ? 'poisson' : 'plat';
  if (g.startsWith('viandes')) return 'viande';
  if (s.startsWith('fromages')) return 'fromage';
  if (s.startsWith('cremes et')) return 'matiere-grasse';
  if (g.startsWith('produits laitiers')) return /dessert/.test(s) ? 'sucre' : 'laitier';
  if (s.startsWith('fruits a coque')) return 'oleagineux';
  if (s.startsWith('fruits')) return 'fruit';
  if (s.startsWith('legumineuses')) return 'legumineuse';
  if (s.startsWith('pommes de terre')) return 'feculent';
  if (s.startsWith('legumes')) return n.startsWith('avocat') ? 'matiere-grasse' : 'legume';
  if (s.startsWith('pates, riz')) return 'feculent';
  if (s.startsWith('pains')) return 'pain';
  if (s.startsWith('cereales de petit')) return 'pain';
  if (g.startsWith('matieres grasses')) return 'matiere-grasse';
  if (g.startsWith('produits sucres') || g.startsWith('glaces')) return 'sucre';
  if (g.startsWith('eaux')) return 'boisson';
  if (s.startsWith('soupes') || s.startsWith('salades composees')) return (a.kcal ?? 99) < 60 ? 'legume' : 'plat';
  if (g.startsWith('entrees')) return 'plat';
  return 'autre';
}

const MOTS: [Categorie, RegExp][] = [
  ['matiere-grasse', /\b(huiles?|beurre|margarine|creme (fraiche|liquide|legere|epaisse)|mayonnaise|vinaigrette|avocats?)\b/],
  ['oleagineux', /\b(amandes?|noix|noisettes?|cacahuetes?|pistaches?|graines?|cajou)\b/],
  ['viande', /\b(poulet|dinde|boeuf|veau|porc|agneau|steaks?|jambon|lapin|canard|saucisses?|lardons?|bacon|viande|magret|roti|volaille|merguez|chipolatas?|bavette|entrecote|escalopes?)\b/],
  ['poisson', /\b(saumon|thon|cabillaud|colin|lieu|truite|sardines?|maquereaux?|crevettes?|poissons?|merlu|sole|dorade|daurade|bar|moules?|harengs?|surimi|calamars?|morue|eglefin|lotte|raie|noix de saint.jacques)\b/],
  ['oeuf', /\b(oeufs?|omelette)\b/],
  ['laitier', /\b(yaourts?|yogourts?|skyr|fromage blanc|petits?.suisses?|lait|faisselle|kefir)\b/],
  ['fromage', /\b(fromages?|comte|emmental|mozzarella|feta|chevre|camembert|brie|gruyere|parmesan|cottage|ricotta|roquefort|reblochon|cantal|gouda|raclette)\b/],
  ['legumineuse', /\b(lentilles?|pois chiches?|pois casses?|haricots? (rouges?|blancs?|noirs?|coco|secs?)|feves?|flageolets?|tofu)\b/],
  ['legume', /\b(haricots? (verts?|beurre|plats?)|brocolis?|courgettes?|carottes?|epinards?|tomates?|salade|laitue|champignons?|poireaux?|choux?|chou.fleur|aubergines?|poivrons?|concombres?|endives?|betteraves?|petits? pois|courges?|potiron|potimarron|butternut|navets?|radis|fenouil|asperges?|oignons?|legumes?|soupe|ratatouille|celeri|artichauts?|blettes?|panais|mache|roquette|cresson|crudites)\b/],
  ['feculent', /\b(riz|pates?|quinoa|semoule|boulgour|boulghour|pommes? de terre|patates? douces?|ble|polenta|gnocchis?|spaghettis?|tagliatelles?|coquillettes?|puree|manioc|sarrasin|epeautre)\b/],
  ['pain', /\b(pains?|biscottes?|flocons?|avoine|muesli|granola|cereales?|galettes?|tartines?|baguette|craquantes?|wraps?|tortillas?)\b/],
  ['fruit', /\b(pommes?|poires?|bananes?|oranges?|clementines?|mandarines?|kiwis?|fraises?|framboises?|myrtilles?|mures?|raisins?|peches?|nectarines?|abricots?|melon|pasteque|ananas|mangues?|prunes?|pruneaux?|cerises?|compote|fruits?|pamplemousse|figues?|dattes?|citrons?)\b/],
  ['sucre', /\b(miel|confiture|sucre|chocolat|biscuits?|gateaux?|sirop|bonbons?|nutella|barres?|glace|viennoiserie|croissant)\b/],
  ['boisson', /\b(eau|jus|the|cafe|vin|biere|soda|cola|tisane|boisson)\b/],
];

/** Aliment ajouté : le premier mot reconnu dans le nom, sinon les valeurs nutritionnelles. */
function depuisNom(a: AlimentClasse): Categorie {
  const n = normaliser(a.nom);
  let mieux: { c: Categorie; i: number } | undefined;
  for (const [c, r] of MOTS) {
    const i = n.search(r);
    if (i >= 0 && (!mieux || i < mieux.i)) mieux = { c, i };
  }
  if (mieux) return mieux.c;
  const p = a.proteines ?? 0, l = a.lipides ?? 0, g = a.glucides ?? 0;
  if (l >= 60) return 'matiere-grasse';
  if (g >= 40) return 'pain';
  if (p >= 15 && g < 5) return 'viande';
  if (p + l + g < 12) return 'legume';
  return 'autre';
}

export function categorieDe(a: AlimentClasse): Categorie {
  if (a.categorie) return a.categorie;
  if (a.source === 'plat') {
    // Une vinaigrette maison ou une sauce s'utilise comme une matière grasse, un bœuf bourguignon comme un plat.
    return (a.lipides ?? 0) >= 30 && (a.proteines ?? 0) < 10 ? 'matiere-grasse' : 'plat';
  }
  return depuisGroupe(a) ?? depuisNom(a);
}

/** Céréales du petit-déjeuner : jamais proposées au déjeuner ni au dîner, contrairement au pain. */
export function estCerealeMatin(a: AlimentClasse): boolean {
  return categorieDe(a) === 'pain' && !/\b(pains?|baguette|wraps?|tortillas?|galettes?)\b/.test(normaliser(a.nom));
}

// ---- Groupes d'équivalence ------------------------------------------------------------------

/**
 * Groupe d'équivalence : viandes, poissons et œufs selon leurs lipides ; légumes selon leurs glucides ;
 * les autres par catégorie.
 */
export function groupeEquivalence(a: AlimentClasse): string {
  const c = categorieDe(a);
  if (c === 'viande' || c === 'poisson' || c === 'oeuf') {
    const l = a.lipides ?? 0;
    return `proteine-${l < 5 ? 'maigre' : l < 12 ? 'moyenne' : 'grasse'}`;
  }
  if (c === 'legume') {
    const g = a.glucides ?? 0;
    return `legume-${g < 4 ? 'leger' : g < 8 ? 'moyen' : 'dense'}`;
  }
  return c;
}

const FAMILLES: Partial<Record<Categorie, string>> = { viande: 'proteine', poisson: 'proteine', oeuf: 'proteine', feculent: 'feculent', legumineuse: 'feculent', pain: 'feculent', fromage: 'laitage', laitier: 'laitage' };
/** Famille plus large que le groupe : remplacements possibles avec une correction d'huile. */
export function familleDe(a: AlimentClasse): string {
  const c = categorieDe(a);
  return FAMILLES[c] ?? c;
}

export const LIBELLES_GROUPE: Record<string, string> = {
  'proteine-maigre': 'viandes et poissons maigres, moins de 5 % de lipides',
  'proteine-moyenne': 'viandes, œufs et poissons à 5 à 12 % de lipides',
  'proteine-grasse': 'viandes et poissons gras, plus de 12 % de lipides',
  'legume-leger': 'légumes légers, moins de 4 % de glucides',
  'legume-moyen': 'légumes à 4 à 8 % de glucides',
  'legume-dense': 'légumes plus sucrés, plus de 8 % de glucides',
};

// ---- Portions réalistes ---------------------------------------------------------------------

export interface Portion {
  min: number;
  max: number;
  pas: number;
  usuel: number;
}

const PORTIONS: Record<Categorie, [min: number, max: number, usuel: number]> = {
  viande: [100, 250, 150],
  poisson: [100, 250, 150],
  oeuf: [55, 220, 110],
  legumineuse: [80, 250, 150],
  laitier: [100, 300, 150],
  fromage: [20, 60, 30],
  legume: [100, 400, 250],
  feculent: [50, 300, 150],
  pain: [20, 120, 50],
  fruit: [80, 300, 150],
  oleagineux: [10, 40, 20],
  'matiere-grasse': [5, 30, 10],
  sucre: [10, 40, 20],
  plat: [150, 450, 300],
  boisson: [100, 300, 200],
  autre: [20, 200, 80],
};

/** Portion réaliste en grammes. Le pas est de 10 g, ou d'une demi-pièce (une pièce entière pour les œufs). */
export function portionDe(a: AlimentClasse): Portion {
  const c = categorieDe(a);
  let [min, max, usuel] = PORTIONS[c];
  // Féculents et légumes secs crus : environ trois fois moins lourds que cuits.
  if ((c === 'feculent' || c === 'legumineuse') && (a.kcal ?? 0) > 250) [min, max, usuel] = [30, 120, 60];
  if (c === 'matiere-grasse' && (a.kcal ?? 0) < 400) [min, max, usuel] = [10, 60, 20];
  if (a.uniteDefaut === 'u' && a.poidsUnitaireG) {
    const pas = c === 'oeuf' ? a.poidsUnitaireG : a.poidsUnitaireG / 2;
    const sup = (v: number) => Math.max(1, Math.ceil(v / pas - 1e-9)) * pas;
    min = sup(min);
    max = Math.max(min, Math.floor(max / pas + 1e-9) * pas);
    return { min, max, pas, usuel: Math.min(max, Math.max(min, Math.round(usuel / pas) * pas)) };
  }
  return { min, max, pas: min < 10 ? 5 : 10, usuel };
}

/** Quantité affichée : à l'unité si c'est l'unité habituelle de l'aliment, sinon en grammes. */
export function versQuantite(g: number, a: Pick<AlimentClasse, 'uniteDefaut' | 'poidsUnitaireG'>): { quantite: number; type: TypeUnite } {
  if (a.uniteDefaut === 'u' && a.poidsUnitaireG) return { quantite: Math.round((g / a.poidsUnitaireG) * 100) / 100, type: 'u' };
  return { quantite: Math.round(g), type: 'g' };
}
