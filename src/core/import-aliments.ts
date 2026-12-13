import { kcalCalculees, normaliser, type TypeUnite } from './aliments';
import { ErreurValeur, lireLignes, lireOnglet, type DefOnglet, type ErreurLigne, type Lignes } from './tableur';

/** Onglet « Aliments » : format du fichier d'import et d'export des aliments (valeurs pour 100 g). */
export const ONGLET_ALIMENTS: DefOnglet = {
  nom: 'Aliments',
  colonnes: [
    { nom: 'nom', obligatoire: true, aide: "Nom de l'aliment, unique dans le fichier" },
    { nom: 'kcal', obligatoire: false, aide: 'kcal pour 100 g ; vide = calculées (4 P + 9 L + 4 G + 2 fibres)' },
    { nom: 'proteines', obligatoire: true, aide: 'g pour 100 g' },
    { nom: 'lipides', obligatoire: true, aide: 'g pour 100 g' },
    { nom: 'glucides_nets', obligatoire: true, aide: 'g pour 100 g, fibres non comprises' },
    { nom: 'fibres', obligatoire: false, aide: 'g pour 100 g' },
    { nom: 'unite_defaut', obligatoire: false, aide: 'g ou u ; vide = g', liste: ['g', 'u'] },
    { nom: 'poids_unitaire_g', obligatoire: false, aide: 'obligatoire si unite_defaut = u' },
    { nom: 'libelle_unite', obligatoire: false, aide: 'pièce, c. à s., tranche…' },
    { nom: 'favori', obligatoire: false, aide: 'oui ou non', liste: ['oui', 'non'] },
  ],
};

export interface AlimentImporte {
  nom: string;
  kcal: number;
  proteines: number;
  lipides: number;
  glucides: number;
  fibres: number | null;
  uniteDefaut: TypeUnite;
  poidsUnitaireG?: number;
  libelleUnite?: string;
  favori: boolean;
}

export interface ResultatLecture<T> {
  valides: T[];
  erreurs: ErreurLigne[];
}

/** Lit l'onglet des aliments ; chaque ligne en erreur est signalée et n'empêche pas les autres. */
export function lireAliments(lignes: Lignes, nomOnglet = ONGLET_ALIMENTS.nom): ResultatLecture<AlimentImporte> & { lignes: number[] } {
  const erreurs: ErreurLigne[] = [];
  const vus = new Map<string, number>();
  const lus = lireLignes(lireOnglet(lignes, ONGLET_ALIMENTS), nomOnglet, erreurs, (l) => {
    const nom = l.texteRequis('nom');
    const cle = normaliser(nom);
    const deja = vus.get(cle);
    if (deja !== undefined) throw new ErreurValeur(`« ${nom} » figure déjà ligne ${deja}`);
    vus.set(cle, l.numero);
    const proteines = l.nombreRequis('proteines', { ciqual: true });
    const lipides = l.nombreRequis('lipides', { ciqual: true });
    const glucides = l.nombreRequis('glucides_nets', { ciqual: true });
    const fibres = l.nombre('fibres', { ciqual: true }) ?? null;
    const total = proteines + lipides + glucides + (fibres ?? 0);
    if (total > 100) throw new ErreurValeur(`protéines + lipides + glucides + fibres = ${Math.round(total * 10) / 10} g, plus de 100 g`);
    const kcal = l.nombre('kcal', { ciqual: true }) ?? kcalCalculees({ kcal: null, proteines, lipides, glucides, fibres });
    if (kcal > 900) throw new ErreurValeur(`${Math.round(kcal)} kcal pour 100 g, plus que l'huile pure (900)`);
    const uniteDefaut = l.choix('unite_defaut', ['g', 'u'] as const) ?? 'g';
    const poidsUnitaireG = l.nombre('poids_unitaire_g');
    if (uniteDefaut === 'u' && !poidsUnitaireG) throw new ErreurValeur('unité « u » sans poids unitaire');
    return {
      nom,
      kcal,
      proteines,
      lipides,
      glucides,
      fibres,
      uniteDefaut,
      poidsUnitaireG: poidsUnitaireG || undefined,
      libelleUnite: l.texte('libelle_unite'),
      favori: l.ouiNon('favori'),
    };
  });
  return { valides: lus.map((x) => x.valeur), lignes: lus.map((x) => x.ligne), erreurs };
}

/** Lignes d'export, dans l'ordre des colonnes de l'onglet : un fichier exporté se réimporte tel quel. */
export function lignesExportAliments(
  aliments: { nom?: string; kcal?: number | null; proteines?: number | null; lipides?: number | null; glucides?: number | null; fibres?: number | null; uniteDefaut?: TypeUnite; poidsUnitaireG?: number; libelleUnite?: string; favori?: boolean }[],
): (string | number | null)[][] {
  return [...aliments]
    .sort((a, b) => (a.nom ?? '').localeCompare(b.nom ?? '', 'fr'))
    .map((a) => [
      a.nom ?? '',
      a.kcal ?? null,
      a.proteines ?? 0,
      a.lipides ?? 0,
      a.glucides ?? 0,
      a.fibres ?? null,
      a.uniteDefaut ?? 'g',
      a.poidsUnitaireG ?? null,
      a.libelleUnite ?? null,
      a.favori ? 'oui' : 'non',
    ]);
}
