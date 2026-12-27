import { normaliser } from './aliments';
import { categorieDe, type AlimentClasse, type Categorie } from './categories';
import { ajouterJours, ecartJours, type Jour } from './dates';

/** Liste de courses : une grande course pour ce qui se garde, puis le frais par tranches de 3 jours. */
export interface BesoinJour {
  jour: Jour;
  alimentId: string;
  grammes: number;
}

export interface ArticleCourse {
  alimentId: string;
  nom: string;
  rayon: string;
  /** Quantité à acheter, une fois déduit le frigo. */
  grammes: number;
  texte: string;
  /** Déjà au frigo sans quantité connue : à vérifier plutôt qu'à acheter. */
  aVerifier: boolean;
}

export interface ListeCourses {
  grande: ArticleCourse[];
  frais: { debut: Jour; fin: Jour; articles: ArticleCourse[] }[];
}

const FRAIS: Categorie[] = ['viande', 'poisson'];
const LEGUMES_DE_GARDE = /carotte|pomme de terre|oignon|\bail\b|courge|potiron|potimarron|butternut|betterave|navet|panais|celeri|chou|surgel|appertis|conserve|bocal/;
const SE_GARDE = /surgel|appertis|conserve|fume|sous vide|sec\b|seche/;
const FRUITS_FRAGILES = /fraise|framboise|myrtille|mure|cerise|peche|abricot|figue|raisin/;

/** Vrai si l'aliment s'achète au dernier moment (poissonnerie, boucherie, légumes et fruits fragiles). */
export function estFrais(a: AlimentClasse): boolean {
  const n = normaliser(a.nom);
  const c = categorieDe(a);
  if (FRAIS.includes(c)) return !SE_GARDE.test(n) && !/jambon|saucisson|bacon/.test(n);
  if (c === 'legume') return !LEGUMES_DE_GARDE.test(n);
  if (c === 'fruit') return FRUITS_FRAGILES.test(n) && !SE_GARDE.test(n);
  return false;
}

const RAYONS: Record<Categorie, string> = {
  viande: 'Boucherie', poisson: 'Poissonnerie', oeuf: 'Crèmerie', laitier: 'Crèmerie', fromage: 'Crèmerie',
  legume: 'Fruits et légumes', fruit: 'Fruits et légumes', feculent: 'Épicerie', legumineuse: 'Épicerie', pain: 'Pain et céréales',
  oleagineux: 'Épicerie', 'matiere-grasse': 'Épicerie', sucre: 'Épicerie', plat: 'Plats', boisson: 'Boissons', autre: 'Divers',
};

const kg = (g: number) => (g >= 1000 ? `${String(Math.round(g / 100) / 10).replace('.', ',')} kg` : `${Math.round(g)} g`);
const sup = (v: number, pas: number) => Math.ceil(v / pas - 1e-6) * pas;

/** Quantité dans un format du commerce. Les poids cuits sont ramenés au poids cru à acheter. */
export function formatCommerce(a: AlimentClasse & { libelleUnite?: string }, grammes: number): string {
  const c = categorieDe(a);
  const cuit = /\bcuit|cuite|cuits|bouilli|poele|grille|roti/.test(normaliser(a.nom)) && !/pomme de terre|appertis/.test(normaliser(a.nom));
  if (c === 'oeuf' && a.poidsUnitaireG) {
    const n = Math.ceil(grammes / a.poidsUnitaireG - 1e-6);
    return `${n} œuf${n > 1 ? 's' : ''} : ${sup(n, 6) / 6} boîte${n > 6 ? 's' : ''} de 6`;
  }
  if (c === 'matiere-grasse') return `${kg(grammes)}, soit 1 bouteille ou 1 plaquette`;
  if (c === 'feculent' || c === 'legumineuse') {
    if (/pomme de terre|patate/.test(normaliser(a.nom))) return kg(sup(grammes, 500));
    const cru = cuit && (a.kcal ?? 0) < 250 ? grammes / 2.5 : grammes;
    const paquets = Math.ceil(cru / 500 - 1e-6);
    return `${cru !== grammes ? `${kg(sup(cru, 10))} cru` : kg(cru)} : ${paquets} paquet${paquets > 1 ? 's' : ''} de 500 g`;
  }
  if (a.poidsUnitaireG && a.uniteDefaut === 'u') {
    const n = Math.ceil(grammes / a.poidsUnitaireG - 1e-6);
    return `${n} ${a.libelleUnite ?? 'pièce'}${n > 1 && !/[sx.]$/.test(a.libelleUnite ?? 'pièce') ? 's' : ''}`;
  }
  if ((c === 'viande' || c === 'poisson') && cuit) return `${kg(sup(grammes / 0.75, 50))} cru`;
  return kg(sup(grammes, c === 'legume' || c === 'fruit' ? 100 : 50));
}

export function listeCourses(besoins: BesoinJour[], debut: Jour, fin: Jour, cat: Map<string, AlimentClasse>, frigo: Map<string, number | undefined>): ListeCourses {
  const reste = new Map(frigo);
  const nbTranches = Math.floor(ecartJours(debut, fin) / 3) + 1;
  const tranches = Array.from({ length: nbTranches }, (_, i) => {
    const d = ajouterJours(debut, i * 3);
    const f = ajouterJours(d, 2);
    return { debut: d, fin: f < fin ? f : fin, besoins: new Map<string, number>() };
  });
  const grande = new Map<string, number>();
  const aVerifier = new Set<string>();
  for (const b of [...besoins].sort((x, y) => x.jour.localeCompare(y.jour))) {
    const a = cat.get(b.alimentId);
    if (!a || b.jour < debut || b.jour > fin) continue;
    let g = b.grammes;
    if (reste.has(b.alimentId)) {
      const r = reste.get(b.alimentId);
      if (r === undefined) aVerifier.add(b.alimentId);
      else {
        const pris = Math.min(r, g);
        reste.set(b.alimentId, r - pris);
        g -= pris;
      }
    }
    if (g <= 0) continue;
    const cible = estFrais(a) ? tranches[Math.floor(ecartJours(debut, b.jour) / 3)].besoins : grande;
    cible.set(b.alimentId, (cible.get(b.alimentId) ?? 0) + g);
  }
  const articles = (m: Map<string, number>): ArticleCourse[] =>
    [...m]
      .map(([alimentId, grammes]) => {
        const a = cat.get(alimentId)!;
        return { alimentId, nom: a.nom, rayon: RAYONS[categorieDe(a)], grammes, texte: formatCommerce(a, grammes), aVerifier: aVerifier.has(alimentId) };
      })
      .sort((x, y) => x.rayon.localeCompare(y.rayon, 'fr') || x.nom.localeCompare(y.nom, 'fr'));
  return { grande: articles(grande), frais: tranches.map((t) => ({ debut: t.debut, fin: t.fin, articles: articles(t.besoins) })).filter((t) => t.articles.length) };
}
