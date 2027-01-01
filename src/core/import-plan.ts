import { normaliser, type TypeUnite } from './aliments';
import { ecartJours } from './dates';
import { lireAliments, ONGLET_ALIMENTS, type AlimentImporte } from './import-aliments';
import { JOURS_SEMAINE, TRAVAUX, type BlocPlan, type ChargeSemaine, type JourSemaine, type MenuType, type SeancePlan, type SeanceType, type SemainePlan } from './plan';
import { lirePaliers, type Palier } from './paliers';
import type { TypeSeance, ValeursSeance } from './seances';
import { ErreurValeur, lireLignes, lireOnglet, trouverOnglet, type DefOnglet, type ErreurLigne, type Ligne, type Lignes } from './tableur';

/** Fichier personnel d'import du plan (section 9), 8 onglets tous facultatifs. */

const TYPES: TypeSeance[] = ['rando', 'velo', 'ski', 'renfo', 'cardio', 'hometrainer'];
const CHARGES: ChargeSemaine[] = ['normale', 'dure', 'allegee'];
const REPAS = ['petit-dejeuner', 'dejeuner', 'diner', 'collation'] as const;
const TYPES_RANDO = ['rando', 'ski'] as const;
const NATURES = ['plat', 'menu'] as const;
const UNITES: TypeUnite[] = ['g', 'u'];

const COLONNES_SEANCE: DefOnglet['colonnes'] = [
  { nom: 'discipline', obligatoire: true, aide: 'type de séance', liste: TYPES },
  { nom: 'travail', obligatoire: true, aide: 'type de travail', liste: TRAVAUX },
  { nom: 'nom', obligatoire: true, aide: 'libellé affiché' },
  { nom: 'objectif', obligatoire: false, aide: 'à quoi sert la séance ; mentionner FTP si elle sert à la mesurer ou la mettre à jour' },
  { nom: 'duree_min', obligatoire: false, aide: 'durée en minutes' },
  { nom: 'distance_km', obligatoire: false, aide: 'distance en km' },
  { nom: 'denivele_m', obligatoire: false, aide: 'dénivelé positif en m' },
  { nom: 'sac_kg', obligatoire: false, aide: 'poids du sac en kg' },
  { nom: 'vitesse_kmh', obligatoire: false, aide: 'vitesse moyenne prévue (vélo)' },
  { nom: 'pct_ftp', obligatoire: false, aide: 'home trainer : puissance visée en % de la FTP' },
  { nom: 'paliers', obligatoire: false, aide: 'home trainer, durées et % de la FTP séparés par des points-virgules : 10 min 55 % ; 3 x (8 min 95 % + 4 min 55 %) ; 10 min 50 %' },
  { nom: 'ressenti_prevu', obligatoire: false, aide: 'difficulté prévue de 1 à 10' },
  { nom: 'dure', obligatoire: false, aide: 'oui si séance dure ; vide = non', liste: ['oui', 'non'] },
  { nom: 'fixe', obligatoire: false, aide: 'oui = garde sa date et n\'est jamais allégée ; vide = non', liste: ['oui', 'non'] },
  { nom: 'detail', obligatoire: false, aide: 'déroulé : échauffement, corps de séance, retour au calme' },
];

export const ONGLETS_PLAN: DefOnglet[] = [
  {
    nom: 'Blocs',
    colonnes: [
      { nom: 'bloc', obligatoire: true, aide: 'nom court du bloc, unique' },
      { nom: 'debut', obligatoire: true, aide: 'premier jour (JJ/MM/AAAA)' },
      { nom: 'fin', obligatoire: true, aide: 'dernier jour, inclus' },
      { nom: 'glucides_g', obligatoire: true, aide: 'palier de glucides nets par jour, en g' },
      { nom: 'objectif', obligatoire: false, aide: 'texte libre' },
      { nom: 'velo_duree_min', obligatoire: false, aide: 'vélo : durée de la sortie longue visée à la fin du bloc' },
      { nom: 'velo_distance_km', obligatoire: false, aide: 'vélo : distance visée' },
      { nom: 'velo_denivele_m', obligatoire: false, aide: 'vélo : dénivelé positif visé' },
      { nom: 'rando_type', obligatoire: false, aide: 'rando (à pied) ou ski ; vide = comme dans la semaine type', liste: TYPES_RANDO },
      { nom: 'rando_duree_min', obligatoire: false, aide: 'randonnée : durée visée à la fin du bloc' },
      { nom: 'rando_distance_km', obligatoire: false, aide: 'randonnée : distance visée' },
      { nom: 'rando_denivele_m', obligatoire: false, aide: 'randonnée : dénivelé positif visé' },
      { nom: 'rando_sac_kg', obligatoire: false, aide: 'randonnée : poids du sac visé' },
    ],
  },
  {
    nom: 'Semaines',
    colonnes: [
      { nom: 'debut', obligatoire: true, aide: 'lundi de la semaine' },
      { nom: 'charge', obligatoire: true, aide: 'normale, dure (montée en charge) ou allegee', liste: CHARGES },
      { nom: 'note', obligatoire: false, aide: 'texte libre' },
    ],
  },
  {
    nom: 'Seances',
    colonnes: [
      { nom: 'date', obligatoire: true, aide: 'jour de la séance (approximatif pour le ski)' },
      ...COLONNES_SEANCE,
    ],
  },
  {
    nom: 'Semaine type',
    colonnes: [
      { nom: 'jour', obligatoire: true, aide: "lun à dim ; la semaine type remplit les semaines des blocs qui n'ont aucune ligne dans l'onglet Seances", liste: JOURS_SEMAINE },
      { nom: 'suit_bloc', obligatoire: false, aide: "oui = sortie longue qui monte vers l'objectif du bloc ; vide = non, séance stable", liste: ['oui', 'non'] },
      ...COLONNES_SEANCE,
    ],
  },
  {
    nom: 'Plafonds',
    colonnes: [
      { nom: 'aliment', obligatoire: true, aide: "nom exact de l'aliment (Ciqual, onglet Aliments ou application)" },
      { nom: 'code_ciqual', obligatoire: false, aide: "prioritaire sur le nom s'il est rempli" },
      { nom: 'quantite_semaine', obligatoire: true, aide: 'plafond par semaine' },
      { nom: 'unite', obligatoire: true, aide: 'g ou u', liste: UNITES },
    ],
  },
  {
    nom: 'Plats',
    colonnes: [
      { nom: 'plat', obligatoire: true, aide: 'nom du plat ; une ligne par ingrédient' },
      { nom: 'nature', obligatoire: false, aide: "plat = recette cuisinée, comptée comme un aliment (vinaigrette, bourguignon) ; menu = aliments mangés ensemble, affichés un par un ; vide = menu si un repas est indiqué, sinon plat", liste: NATURES },
      { nom: 'repas', obligatoire: false, aide: 'repas habituel', liste: REPAS },
      { nom: 'aliment', obligatoire: true, aide: "nom exact de l'aliment, ou d'une recette de nature « plat »" },
      { nom: 'code_ciqual', obligatoire: false, aide: "prioritaire sur le nom s'il est rempli" },
      { nom: 'quantite', obligatoire: true, aide: 'quantité' },
      { nom: 'unite', obligatoire: true, aide: 'g ou u', liste: UNITES },
    ],
  },
  {
    nom: 'Menus type',
    colonnes: [
      { nom: 'jour', obligatoire: true, aide: 'lun à dim', liste: JOURS_SEMAINE },
      { nom: 'repas', obligatoire: true, aide: 'repas', liste: REPAS },
      { nom: 'plat', obligatoire: true, aide: "nom d'un plat de l'onglet Plats ou de l'application" },
      { nom: 'echelle', obligatoire: false, aide: '1 = recette telle quelle ; vide = 1' },
    ],
  },
  ONGLET_ALIMENTS,
];

/** Aliment connu, pour résoudre les noms cités dans les onglets Plafonds et Plats. */
export interface AlimentConnu {
  id: string;
  nom: string;
  source: 'ciqual' | 'manuel' | 'codebarre' | 'plat';
  poidsUnitaireG?: number;
}

export interface PlatImporte {
  nom: string;
  repas?: (typeof REPAS)[number];
  nature?: (typeof NATURES)[number];
  lignes: { alimentId: string; quantite: number; type: TypeUnite }[];
}

export interface PlanLu {
  /** Onglets présents dans le fichier : seuls ceux-là remplacent l'existant. */
  presents: Set<string>;
  blocs: BlocPlan[];
  semaines: SemainePlan[];
  seances: SeancePlan[];
  semaineType: SeanceType[];
  plafonds: { alimentId: string; quantite: number; type: TypeUnite }[];
  plats: PlatImporte[];
  /** platId provisoire « plat:<nom normalisé> » quand le plat vient du fichier. */
  menus: (Omit<MenuType, 'platId'> & { plat: string; platId?: string })[];
  aliments: AlimentImporte[];
  erreurs: ErreurLigne[];
  avertissements: string[];
  /** Lignes valides par onglet, pour l'aperçu. */
  comptes: Record<string, number>;
}

/** Préfixe des identifiants provisoires des aliments de l'onglet Aliments, remplacés à l'import. */
export const NOUVEL_ALIMENT = 'nouveau:';
/** Idem pour les recettes de l'onglet Plats citées par un autre plat ou menu du fichier. */
export const NOUVEAU_PLAT = 'nouveau-plat:';

/**
 * Index des aliments par nom : ceux du fichier puis ceux ajoutés dans l'application passent avant Ciqual.
 */
export function indexAliments(connus: Iterable<AlimentConnu>, duFichier: AlimentImporte[]) {
  const parNom = new Map<string, AlimentConnu[]>();
  const parId = new Map<string, AlimentConnu>();
  const ajouter = (a: AlimentConnu) => {
    const k = normaliser(a.nom).trim();
    parNom.set(k, [...(parNom.get(k) ?? []), a]);
    parId.set(a.id, a);
  };
  for (const a of duFichier) ajouter({ id: NOUVEL_ALIMENT + normaliser(a.nom), nom: a.nom, source: 'manuel', poidsUnitaireG: a.poidsUnitaireG });
  for (const a of connus) if (!parNom.get(normaliser(a.nom).trim())?.some((x) => x.id.startsWith(NOUVEL_ALIMENT))) ajouter(a);
  return { parNom, parId, tous: [...parId.values()] };
}

type Index = ReturnType<typeof indexAliments>;

function proches(index: Index, nom: string): string[] {
  // Racines des mots (pluriel retiré) ; le premier mot, souvent le nom de l'aliment, compte triple.
  const racine = (m: string) => m.replace(/(s|x)$/, '');
  const mots = normaliser(nom).split(/[\s,()]+/).filter((m) => m.length > 2).map(racine);
  return index.tous
    .map((a) => {
      const n = normaliser(a.nom);
      return { a, score: mots.reduce((t, m, i) => t + (n.includes(m) ? (i === 0 ? 3 : 1) : 0), 0) };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || x.a.nom.length - y.a.nom.length)
    .slice(0, 3)
    .map((x) => `« ${x.a.nom} »`);
}

function resoudre(l: Ligne, index: Index): AlimentConnu {
  const code = l.texte('code_ciqual');
  if (code) {
    const a = index.parId.get(`ciqual:${code.replace(/\.0+$/, '')}`);
    if (!a) throw new ErreurValeur(`code Ciqual ${code} inconnu`);
    return a;
  }
  const nom = l.texteRequis('aliment');
  const trouves = index.parNom.get(normaliser(nom).trim()) ?? [];
  const prioritaires = trouves.filter((a) => a.source !== 'ciqual');
  const choix = prioritaires.length ? prioritaires : trouves;
  if (choix.length === 1) return choix[0];
  if (choix.length > 1) throw new ErreurValeur(`« ${nom} » désigne plusieurs aliments : préciser code_ciqual`);
  const p = proches(index, nom);
  throw new ErreurValeur(`aliment « ${nom} » introuvable${p.length ? ` ; voulais-tu dire ${p.join(', ')} ?` : ''}`);
}

function valeurs(l: Ligne, prefixe = ''): ValeursSeance {
  const v: ValeursSeance = {};
  const n = (c: string) => l.nombre(prefixe + c);
  if (n('duree_min') !== undefined) v.dureeMin = n('duree_min');
  if (n('distance_km') !== undefined) v.distanceKm = n('distance_km');
  if (n('denivele_m') !== undefined) v.denivelePositifM = n('denivele_m');
  if (n('sac_kg') !== undefined) v.poidsSacKg = n('sac_kg');
  if (n('vitesse_kmh') !== undefined) v.vitesseKmh = n('vitesse_kmh');
  return v;
}

/** Lit le fichier du plan. `connus` : catalogue Ciqual et aliments de l'application ; `platsConnus` : noms des plats existants. */
export function lirePlan(classeur: Map<string, Lignes>, connus: Iterable<AlimentConnu>, platsConnus: string[] = []): PlanLu {
  const erreurs: ErreurLigne[] = [];
  const avertissements: string[] = [];
  const presents = new Set<string>();
  const comptes: Record<string, number> = {};
  const onglet = (def: DefOnglet) => {
    const l = trouverOnglet(classeur, def.nom);
    if (l === undefined) return undefined;
    presents.add(def.nom);
    return lireOnglet(l, def);
  };
  const def = (nom: string) => ONGLETS_PLAN.find((d) => d.nom === nom)!;
  const lire = <T,>(nom: string, f: (l: Ligne) => T): T[] => {
    const o = onglet(def(nom));
    if (!o) return [];
    const r = lireLignes(o, nom, erreurs, f).map((x) => x.valeur);
    comptes[nom] = r.length;
    return r;
  };

  // Aliments d'abord : les autres onglets peuvent les citer.
  let aliments: AlimentImporte[] = [];
  const brutsAliments = trouverOnglet(classeur, 'Aliments');
  if (brutsAliments) {
    presents.add('Aliments');
    const lu = lireAliments(brutsAliments);
    aliments = lu.valides;
    erreurs.push(...lu.erreurs);
    comptes.Aliments = aliments.length;
  }
  // Recettes du fichier (nature « plat ») : un menu peut les citer comme un aliment.
  const recettes: AlimentConnu[] = [];
  const brutsPlats = trouverOnglet(classeur, 'Plats');
  if (brutsPlats) {
    for (const l of lireOnglet(brutsPlats, def('Plats')).lignes) {
      const nom = l.texte('plat');
      if (nom && l.texte('nature')?.toLowerCase() === 'plat' && !recettes.some((r) => normaliser(r.nom) === normaliser(nom))) {
        recettes.push({ id: NOUVEAU_PLAT + normaliser(nom), nom, source: 'plat', poidsUnitaireG: 1 });
      }
    }
  }
  const nomsRecettes = new Set(recettes.map((r) => normaliser(r.nom)));
  const index = indexAliments([...recettes, ...[...connus].filter((a) => a.source !== 'plat' || !nomsRecettes.has(normaliser(a.nom)))], aliments);

  // Blocs : dates cohérentes, sans chevauchement.
  const blocs: BlocPlan[] = [];
  lire('Blocs', (l) => {
    const b: BlocPlan = { nom: l.texteRequis('bloc'), debut: l.dateRequise('debut'), fin: l.dateRequise('fin'), glucidesG: l.nombreRequis('glucides_g'), objectif: l.texte('objectif') };
    const velo = valeurs(l, 'velo_'), rando = valeurs(l, 'rando_'), typeRando = l.choix('rando_type', TYPES_RANDO);
    if (Object.keys(velo).length) b.velo = velo;
    if (Object.keys(rando).length) b.rando = rando;
    if (typeRando) b.typeRando = typeRando;
    if (b.fin < b.debut) throw new ErreurValeur('la fin est avant le début');
    const chevauche = blocs.find((x) => b.debut <= x.fin && b.fin >= x.debut);
    if (chevauche) throw new ErreurValeur(`chevauche le bloc « ${chevauche.nom} »`);
    blocs.push(b);
    return b;
  });
  blocs.sort((a, b) => a.debut.localeCompare(b.debut));

  // Semaines : un lundi, une seule ligne par semaine.
  const semaines: SemainePlan[] = [];
  lire('Semaines', (l) => {
    const debut = l.dateRequise('debut');
    if (new Date(`${debut}T12:00:00Z`).getUTCDay() !== 1) throw new ErreurValeur(`le ${debut.split('-').reverse().join('/')} n'est pas un lundi`);
    if (semaines.some((s) => s.debut === debut)) throw new ErreurValeur('semaine déjà décrite plus haut');
    const s: SemainePlan = { debut, charge: l.choixRequis('charge', CHARGES), note: l.texte('note') };
    semaines.push(s);
    return s;
  });
  semaines.sort((a, b) => a.debut.localeCompare(b.debut));
  for (let i = 2; i < semaines.length; i++) {
    const [a, b, c] = semaines.slice(i - 2, i + 1);
    if (a.charge === 'dure' && b.charge === 'dure' && c.charge === 'dure' && ecartJours(a.debut, c.debut) === 14) {
      avertissements.push(`Trois semaines dures d'affilée à partir du ${a.debut.split('-').reverse().join('/')} : l'application n'en gardera que deux.`);
    }
  }

  const seance = (l: Ligne): Omit<SeancePlan, 'date'> => {
    const ressenti = l.nombre('ressenti_prevu');
    if (ressenti !== undefined && (ressenti < 1 || ressenti > 10)) throw new ErreurValeur('« ressenti_prevu » doit être entre 1 et 10');
    const type = l.choixRequis('discipline', TYPES);
    const pctFtp = l.nombre('pct_ftp');
    if (pctFtp !== undefined && type !== 'hometrainer') throw new ErreurValeur('« pct_ftp » ne sert qu\'au home trainer');
    let paliers: Palier[] | undefined;
    const texte = l.texte('paliers');
    if (texte) {
      if (type !== 'hometrainer') throw new ErreurValeur('« paliers » ne sert qu\'au home trainer');
      const lu = lirePaliers(texte);
      if ('erreur' in lu) throw new ErreurValeur(`palier non compris : « ${lu.erreur} » (attendu : 10 min 55 % ou 3 x (8 min 95 % + 4 min 55 %))`);
      paliers = lu.paliers;
    }
    return {
      type,
      travail: l.choixRequis('travail', TRAVAUX),
      nom: l.texteRequis('nom'),
      objectif: l.texte('objectif'),
      valeurs: valeurs(l),
      pctFtp,
      paliers,
      ressentiPrevu: ressenti,
      dure: l.ouiNon('dure'),
      fixe: l.ouiNon('fixe'),
      detail: l.texte('detail'),
    };
  };
  const seances = lire('Seances', (l): SeancePlan => ({ date: l.dateRequise('date'), ...seance(l) })).sort((a, b) => a.date.localeCompare(b.date));
  const semaineType = lire('Semaine type', (l): SeanceType => ({ jour: JOURS_SEMAINE.indexOf(l.choixRequis('jour', JOURS_SEMAINE)) as JourSemaine, suitBloc: l.ouiNon('suit_bloc'), ...seance(l) })).sort((a, b) => a.jour - b.jour);

  const plafonds = lire('Plafonds', (l) => {
    const a = resoudre(l, index);
    const type = l.choixRequis('unite', UNITES);
    if (type === 'u' && !a.poidsUnitaireG) throw new ErreurValeur(`« ${a.nom} » n'a pas de poids unitaire : plafond en g`);
    return { alimentId: a.id, quantite: l.nombreRequis('quantite_semaine'), type };
  });

  // Plats : un plat dont une ligne est en erreur est ignoré en entier (sinon ses valeurs seraient fausses).
  const plats = new Map<string, PlatImporte & { enErreur?: number }>();
  const oPlats = onglet(def('Plats'));
  if (oPlats) {
    const erreursPlats: ErreurLigne[] = [];
    const lus = lireLignes(oPlats, 'Plats', erreursPlats, (l) => ({ plat: l.texteRequis('plat'), l }));
    const nomsEnErreur = new Map<string, number>();
    for (const e of erreursPlats) {
      const brut = oPlats.lignes.find((x) => x.numero === e.ligne)?.texte('plat');
      if (brut) nomsEnErreur.set(normaliser(brut), e.ligne);
      erreurs.push(e);
    }
    for (const { valeur } of lus) {
      const { plat, l } = valeur;
      const k = normaliser(plat);
      if (!plats.has(k)) plats.set(k, { nom: plat, lignes: [] });
      const p = plats.get(k)!;
      try {
        const repas = l.choix('repas', REPAS);
        if (repas) p.repas = repas;
        const nature = l.choix('nature', NATURES);
        if (nature) p.nature = nature;
        const a = resoudre(l, index);
        const type = l.choixRequis('unite', UNITES);
        if (type === 'u' && !a.poidsUnitaireG) throw new ErreurValeur(`« ${a.nom} » n'a pas de poids unitaire : quantité en g`);
        if (a.id === NOUVEAU_PLAT + k) throw new ErreurValeur('un plat ne peut pas se contenir lui-même');
        const quantite = l.nombreRequis('quantite');
        if (quantite <= 0) throw new ErreurValeur('« quantite » doit être positive');
        p.lignes.push({ alimentId: a.id, quantite, type });
      } catch (e) {
        if (!(e instanceof ErreurValeur)) throw e;
        erreurs.push({ onglet: 'Plats', ligne: l.numero, message: e.message });
        p.enErreur ??= l.numero;
      }
    }
    for (const [k, ligne] of nomsEnErreur) {
      const p = plats.get(k);
      if (p) p.enErreur ??= ligne;
    }
    for (const [k, p] of plats) {
      if (p.enErreur !== undefined) {
        avertissements.push(`Plat « ${p.nom} » ignoré : sa ligne ${p.enErreur} est en erreur.`);
        plats.delete(k);
      }
    }
    // Un plat qui cite une recette ignorée l'est aussi.
    for (let change = true; change; ) {
      change = false;
      for (const [k, p] of plats) {
        const perdu = p.lignes.find((l) => l.alimentId.startsWith(NOUVEAU_PLAT) && !plats.has(l.alimentId.slice(NOUVEAU_PLAT.length)));
        if (!perdu) continue;
        avertissements.push(`Plat « ${p.nom} » ignoré : la recette « ${perdu.alimentId.slice(NOUVEAU_PLAT.length)} » qu'il utilise est en erreur.`);
        plats.delete(k);
        change = true;
      }
    }
    comptes.Plats = plats.size;
  }

  const nomsPlats = new Set([...plats.keys(), ...platsConnus.map(normaliser)]);
  const menus = lire('Menus type', (l) => {
    const plat = l.texteRequis('plat');
    if (!nomsPlats.has(normaliser(plat))) throw new ErreurValeur(`plat « ${plat} » introuvable dans l'onglet Plats ni dans l'application`);
    const echelle = l.nombre('echelle') ?? 1;
    if (echelle <= 0) throw new ErreurValeur('« echelle » doit être positive');
    return { jour: JOURS_SEMAINE.indexOf(l.choixRequis('jour', JOURS_SEMAINE)) as JourSemaine, repas: l.choixRequis('repas', REPAS), plat, echelle };
  });

  return {
    presents,
    blocs,
    semaines,
    seances,
    semaineType,
    plafonds,
    plats: [...plats.values()].map(({ enErreur: _, ...p }) => p),
    menus,
    aliments,
    erreurs,
    avertissements,
    comptes,
  };
}
