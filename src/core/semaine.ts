import { ajouterJours, ecartJours, type Jour } from './dates';
import { type ChargeSemaine, type DisciplineRegulee, type SeancePlan, type SemainePlan, type TypeTravail } from './plan';
import type { StatutSeance } from './journee';
import { ajusterPaliers, dureePaliers, plafonnerPaliers } from './paliers';
import type { TypeSeance, ValeursSeance } from './seances';

/**
 * Préparation de la semaine suivante (section 7, adaptée en V2) :
 * - seuls les signes de fatigue et la douleur freinent (le nombre de séances faites ne compte pas) ;
 * - seules les sorties d'endurance à vélo, home trainer et randonnée sont régulées, à partir de ce que
 *   l'utilisateur sait déjà faire, vers ses objectifs sportifs ;
 * - tout le reste est repris du plan tel quel.
 */

export interface SeanceHistorique {
  jour: Jour;
  type: TypeSeance;
  statut: StatutSeance;
  prevu: ValeursSeance;
  reel?: ValeursSeance;
  ressenti?: number;
  ressentiPrevu?: number;
  travail?: TypeTravail;
  dure?: boolean;
}

export interface BilanHistorique {
  jour: Jour;
  sommeil?: number;
  forme?: number;
  douleur?: boolean;
  localisation?: string;
  fcReveil?: number;
}

export interface ObjectifSportif {
  nom: string;
  debut: Jour;
  discipline: DisciplineRegulee;
  cible: ValeursSeance;
}

export interface EntreeSemaine {
  lundi: Jour;
  /** Les séances antérieures à ce jour sont ignorées (préparation d'une semaine en cours). */
  aPartirDe?: Jour;
  planSeances: SeancePlan[];
  planSemaines: SemainePlan[];
  /** Charges retenues des semaines déjà préparées, par lundi. */
  chargesPreparees: Record<Jour, ChargeSemaine>;
  historique: SeanceHistorique[];
  bilans: BilanHistorique[];
  objectifs: ObjectifSportif[];
  niveauxSaisis: Partial<Record<DisciplineRegulee, ValeursSeance>>;
  /** Hausse maximale d'une semaine de montée (0,10 = 10 %). */
  hausseMax?: number;
}

export type Mode = 'progression' | 'maintien' | 'allegee';

export interface SeanceProposee extends SeancePlan {
  /** Valeurs du plan, avant ajustement. */
  valeursPlan: ValeursSeance;
  raison?: string;
}

export interface Proposition {
  lundi: Jour;
  mode: Mode;
  charge: ChargeSemaine;
  signaux: string[];
  douleur?: string;
  raisons: string[];
  avertissements: string[];
  seances: SeanceProposee[];
  retirees: { seance: SeancePlan; raison: string }[];
}

export const REDUCTION_ALLEGEE = 0.6;
export const PCT_FTP_ENDURANCE = 65;
export const REGULEES: TypeSeance[] = ['velo', 'hometrainer', 'rando'];

const valeurRetenue = (s: SeanceHistorique): ValeursSeance => ({ ...s.prevu, ...s.reel });
const estEndurance = (t?: TypeTravail) => t === undefined || t === 'endurance';
/** Sortie bien passée : ressenti pas plus d'un point au-dessus du prévu (ou inconnu). */
const bienPassee = (s: SeanceHistorique) => s.ressenti === undefined || s.ressentiPrevu === undefined || s.ressenti <= s.ressentiPrevu + 1;
const fr = (j: Jour) => j.split('-').reverse().slice(0, 2).join('/');

// ---- Signes de fatigue ----------------------------------------------------------------------

export function signesDeFatigue(lundi: Jour, bilans: BilanHistorique[], historique: SeanceHistorique[]): { signaux: string[]; douleur?: string } {
  const debut = ajouterJours(lundi, -7);
  const fin = ajouterJours(lundi, -1);
  const semaine = (j: Jour) => j >= debut && j <= fin;
  const parJour = new Map(bilans.map((b) => [b.jour, b]));
  const signaux: string[] = [];

  // FC au réveil supérieure de 7 à sa moyenne des 14 jours précédents, deux matins de suite.
  const fcHaute = (j: Jour) => {
    const fc = parJour.get(j)?.fcReveil;
    if (!fc) return false;
    const avant = Array.from({ length: 14 }, (_, i) => parJour.get(ajouterJours(j, -1 - i))?.fcReveil).filter((x): x is number => !!x);
    if (avant.length < 5) return false;
    return fc > avant.reduce((a, b) => a + b, 0) / avant.length + 7;
  };
  for (let j = ajouterJours(debut, 1); j <= fin; j = ajouterJours(j, 1)) {
    if (fcHaute(j) && fcHaute(ajouterJours(j, -1))) {
      signaux.push(`FC au réveil haute deux matins de suite (${fr(ajouterJours(j, -1))} et ${fr(j)})`);
      break;
    }
  }
  const semaineBilans = bilans.filter((b) => semaine(b.jour));
  const sommeil = semaineBilans.filter((b) => b.sommeil !== undefined && b.sommeil <= 2).length;
  if (sommeil >= 3) signaux.push(`sommeil à 2 sur 5 ou moins ${sommeil} nuits`);
  const forme = semaineBilans.filter((b) => b.forme !== undefined && b.forme <= 2).length;
  if (forme >= 3) signaux.push(`forme à 2 sur 5 ou moins ${forme} jours`);
  const ecarts = historique
    .filter((s) => semaine(s.jour) && s.statut === 'faite' && s.ressenti !== undefined && s.ressentiPrevu !== undefined)
    .map((s) => s.ressenti! - s.ressentiPrevu!);
  if (ecarts.length && ecarts.reduce((a, b) => a + b, 0) / ecarts.length >= 2) signaux.push('séances ressenties en moyenne 2 points plus dures que prévu');

  // Douleur articulaire deux jours de suite (jusqu'à la veille du lundi).
  let douleur: string | undefined;
  for (let j = ajouterJours(debut, 1); j <= fin; j = ajouterJours(j, 1)) {
    const a = parJour.get(ajouterJours(j, -1));
    const b = parJour.get(j);
    if (a?.douleur && b?.douleur) douleur = b.localisation ?? a.localisation ?? 'articulation';
  }
  return { signaux, douleur };
}

// ---- Niveau : ce que l'utilisateur sait déjà faire ------------------------------------------

/** Effort d'une sortie, pour comparer des randonnées : km + D+/100 (règle de Munter simplifiée). */
export function effort(type: TypeSeance, v: ValeursSeance): number {
  if (type === 'rando') return (v.distanceKm ?? 0) + (v.denivelePositifM ?? 0) / 100 + (v.poidsSacKg ?? 0) / 10;
  return v.dureeMin ?? 0;
}

/** Plus longue sortie d'endurance bien passée des 4 dernières semaines ; à défaut, le niveau saisi. */
export function niveau(
  discipline: DisciplineRegulee,
  lundi: Jour,
  historique: SeanceHistorique[],
  saisi?: ValeursSeance,
): { valeurs: ValeursSeance; source: 'realise' | 'saisi'; jour?: Jour } | undefined {
  const depuis = ajouterJours(lundi, -28);
  const sorties = historique.filter((s) => s.type === discipline && s.statut === 'faite' && estEndurance(s.travail) && s.jour >= depuis && s.jour < lundi && bienPassee(s));
  if (sorties.length) {
    const meilleure = sorties.reduce((m, s) => (effort(discipline, valeurRetenue(s)) > effort(discipline, valeurRetenue(m)) ? s : m));
    return { valeurs: valeurRetenue(meilleure), source: 'realise', jour: meilleure.jour };
  }
  return saisi && Object.keys(saisi).length ? { valeurs: saisi, source: 'saisi' } : undefined;
}

// ---- Proposition ----------------------------------------------------------------------------

const PARAMS_RANDO = ['denivelePositifM', 'poidsSacKg', 'distanceKm'] as const; // ordre de priorité
export type Param = 'dureeMin' | (typeof PARAMS_RANDO)[number];
const LIBELLE_PARAM: Record<Param, string> = { dureeMin: 'durée', denivelePositifM: 'D+', poidsSacKg: 'sac', distanceKm: 'distance' };
export const arrondi = (p: Param, v: number) => (p === 'dureeMin' ? Math.round(v / 5) * 5 : p === 'denivelePositifM' ? Math.round(v / 10) * 10 : p === 'distanceKm' ? Math.round(v * 2) / 2 : Math.round(v));
const unite = (p: Param, v: number) => (p === 'dureeMin' ? `${Math.floor(v / 60) ? `${Math.floor(v / 60)} h ${String(v % 60).padStart(2, '0')}` : `${v} min`}` : p === 'denivelePositifM' ? `${v} m` : p === 'distanceKm' ? `${String(v).replace('.', ',')} km` : `${v} kg`);

export function reduire(v: ValeursSeance, f: number): ValeursSeance {
  const r = { ...v };
  for (const p of ['dureeMin', 'distanceKm', 'denivelePositifM'] as const) if (r[p]) r[p] = arrondi(p, r[p]! * f);
  return r;
}

function sansIntensite(s: SeanceProposee): SeanceProposee {
  const r = { ...s, dure: false, valeurs: { ...s.valeurs, intervalles: undefined } };
  if (r.pctFtp && r.pctFtp > PCT_FTP_ENDURANCE) r.pctFtp = PCT_FTP_ENDURANCE;
  if (r.paliers) r.paliers = plafonnerPaliers(r.paliers, PCT_FTP_ENDURANCE);
  if (r.travail !== 'recuperation' && r.travail !== 'endurance') r.travail = 'endurance';
  return r;
}

/** Objectif sportif à venir dans cette discipline (le plus proche après le lundi). */
function objectifAVenir(objectifs: ObjectifSportif[], discipline: DisciplineRegulee, lundi: Jour) {
  return objectifs.filter((o) => o.discipline === discipline && o.debut >= lundi).sort((a, b) => a.debut.localeCompare(b.debut))[0];
}

export function proposerSemaine(e: EntreeSemaine): Proposition {
  const hausse = e.hausseMax ?? 0.1;
  const fin = ajouterJours(e.lundi, 6);
  const depuis = e.aPartirDe && e.aPartirDe > e.lundi ? e.aPartirDe : e.lundi;
  const planSemaine = e.planSemaines.find((s) => s.debut === e.lundi);
  const raisons: string[] = [];
  const avertissements: string[] = [];
  const retirees: Proposition['retirees'] = [];

  const { signaux, douleur } = signesDeFatigue(e.lundi, e.bilans, e.historique);
  let charge: ChargeSemaine = planSemaine?.charge ?? 'normale';
  let mode: Mode = signaux.length >= 2 ? 'allegee' : signaux.length === 1 ? 'maintien' : 'progression';
  if (signaux.length) raisons.push(`Signe${signaux.length > 1 ? 's' : ''} de fatigue : ${signaux.join(' ; ')}.`);
  if (mode === 'allegee') raisons.push('Semaine allégée anticipée : volumes réduits de 40 %, plus d\'intensité.');
  else if (mode === 'maintien') raisons.push('Même niveau que la semaine écoulée, pas de hausse.');
  if (charge === 'allegee') raisons.push('Semaine allégée prévue par le plan : conservée.');

  // Jamais trois semaines dures d'affilée.
  const chargeDe = (lundi: Jour) => e.chargesPreparees[lundi] ?? e.planSemaines.find((s) => s.debut === lundi)?.charge;
  let maxDures = 2;
  if (charge === 'dure' && chargeDe(ajouterJours(e.lundi, -7)) === 'dure' && chargeDe(ajouterJours(e.lundi, -14)) === 'dure') {
    charge = 'normale';
    maxDures = 1;
    raisons.push('Deux semaines dures viennent de passer : une seule séance dure cette semaine.');
  }
  if (mode === 'allegee' && charge === 'dure') charge = 'allegee';

  let seances: SeanceProposee[] = e.planSeances
    .filter((s) => s.date >= depuis && s.date <= fin)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => {
      // Des paliers sans durée totale : la durée se déduit des paliers.
      const valeurs = { ...s.valeurs, ...(s.paliers?.length && s.valeurs.dureeMin === undefined ? { dureeMin: dureePaliers(s.paliers) } : {}) };
      return { ...s, valeurs, valeursPlan: { ...valeurs } };
    });

  // Douleur articulaire deux jours de suite : ni force ni intensité.
  if (douleur) {
    raisons.push(`Douleur (${douleur}) deux jours de suite : ni renforcement ni séance dure. Si ça dure, consulte.`);
    seances = seances.filter((s) => {
      if (!s.fixe && (s.type === 'renfo' || s.travail === 'force')) {
        retirees.push({ seance: s, raison: 'douleur articulaire : pas de force' });
        return false;
      }
      return true;
    });
    seances = seances.map((s) => (s.dure && !s.fixe ? { ...sansIntensite(s), raison: 'douleur : sans intensité' } : s));
  }

  // Allégée anticipée (fatigue) : volume − 40 %, sans intensité. Les séances fixes ne bougent pas.
  if (mode === 'allegee') {
    seances = seances.map((s) => (s.fixe ? s : { ...sansIntensite(s), valeurs: reduire(s.valeurs, REDUCTION_ALLEGEE), raison: 'semaine allégée : −40 %, sans intensité' }));
  }

  // Régulation des sorties d'endurance (vélo, home trainer, rando).
  if (mode !== 'allegee' && charge !== 'allegee') {
    for (const discipline of REGULEES as DisciplineRegulee[]) {
      const candidates = seances.filter((s) => s.type === discipline && s.travail === 'endurance' && !s.fixe);
      if (!candidates.length) continue;
      const n = niveau(discipline, e.lundi, e.historique, e.niveauxSaisis[discipline]);
      const cle = candidates.reduce((m, s) => (effort(discipline, s.valeurs) > effort(discipline, m.valeurs) ? s : m));
      const obj = objectifAVenir(e.objectifs, discipline, e.lundi);
      const params: Param[] = discipline === 'rando' ? [...PARAMS_RANDO] : ['dureeMin'];

      // Dernière semaine avant l'objectif : affûtage.
      if (obj && ecartJours(e.lundi, obj.debut) <= 7) {
        cle.valeurs = reduire(cle.valeurs, REDUCTION_ALLEGEE);
        cle.raison = `dernière semaine avant « ${obj.nom} » : sortie allégée`;
        continue;
      }

      if (mode === 'maintien') {
        // Même niveau que la semaine écoulée : la meilleure sortie de cette semaine-là, sans hausse.
        const ecoulee = e.historique.filter((s) => s.type === discipline && s.statut === 'faite' && estEndurance(s.travail) && s.jour >= ajouterJours(e.lundi, -7) && s.jour < e.lundi);
        if (ecoulee.length) {
          const best = valeurRetenue(ecoulee.reduce((m, s) => (effort(discipline, valeurRetenue(s)) > effort(discipline, valeurRetenue(m)) ? s : m)));
          for (const p of params) if (best[p] !== undefined) cle.valeurs[p] = arrondi(p, best[p]!);
          cle.raison = 'même niveau que ta meilleure sortie de la semaine écoulée (signe de fatigue)';
        }
        continue;
      }

      if (!n) continue;
      const montee = charge === 'dure';
      const vers: Partial<Record<Param, number>> = {};
      for (const p of params) {
        const niv = n.valeurs[p];
        const planV = cle.valeurs[p];
        if (niv === undefined) continue;
        let v = Math.max(planV ?? 0, niv); // jamais plus facile que ce que tu sais faire
        if (montee && obj?.cible[p] !== undefined) v = Math.max(v, Math.min(niv * (1 + hausse), obj.cible[p]!)); // montée vers l'objectif
        v = Math.min(v, niv * (1 + hausse)); // au plus + 10 %
        if (obj?.cible[p] !== undefined) v = Math.min(v, obj.cible[p]!); // inutile d'aller au-delà de l'objectif
        vers[p] = arrondi(p, v);
      }

      // Randonnée : au plus D+ et distance ensemble ; sinon un seul paramètre, dans l'ordre D+, sac, distance.
      if (discipline === 'rando') {
        const montent = PARAMS_RANDO.filter((p) => vers[p] !== undefined && vers[p]! > (n.valeurs[p] ?? 0));
        let gardes: Param[] = montent;
        if (montent.length > 1 && !(montent.length === 2 && montent.includes('denivelePositifM') && montent.includes('distanceKm'))) {
          gardes = montent.includes('denivelePositifM') ? montent.filter((p) => p !== 'poidsSacKg') : [montent[0]];
        }
        for (const p of montent) if (!gardes.includes(p)) vers[p] = n.valeurs[p];
      }

      const changes: string[] = [];
      for (const p of params) {
        if (vers[p] === undefined || vers[p] === cle.valeurs[p]) continue;
        changes.push(`${LIBELLE_PARAM[p]} ${unite(p, vers[p]!)} au lieu de ${cle.valeurs[p] !== undefined ? unite(p, cle.valeurs[p]!) : '—'}`);
        cle.valeurs[p] = vers[p];
      }
      // Rando : la durée suit l'effort (même allure).
      if (discipline === 'rando' && cle.valeursPlan.dureeMin && effort('rando', cle.valeursPlan) > 0) {
        cle.valeurs.dureeMin = arrondi('dureeMin', (cle.valeursPlan.dureeMin * effort('rando', cle.valeurs)) / effort('rando', cle.valeursPlan));
      }
      if (changes.length) {
        const ref = n.source === 'realise' ? `ta meilleure sortie récente (${fr(n.jour!)} : ${params.filter((p) => n.valeurs[p] !== undefined).map((p) => unite(p, arrondi(p, n.valeurs[p]!))).join(', ')})` : 'ton niveau de départ saisi';
        cle.raison = `${changes.join(', ')} : d'après ${ref}${montee && obj ? `, en montée vers « ${obj.nom} »` : ''}`;
      }

      // Objectif en retard : la hausse reste plafonnée, on prévient.
      if (obj) {
        const semainesMontee = e.planSemaines.filter((s) => s.debut > e.lundi && s.debut <= ajouterJours(obj.debut, -14) && s.charge === 'dure').length + (montee ? 1 : 0);
        for (const p of params) {
          const c = obj.cible[p];
          const niv = n.valeurs[p];
          if (c === undefined || niv === undefined) continue;
          const atteint = niv * (1 + hausse) ** semainesMontee;
          if (atteint < c * 0.98) {
            avertissements.push(`« ${obj.nom} » : à ce rythme (+${Math.round(hausse * 100)} % par semaine de montée), tu atteindras environ ${unite(p, arrondi(p, atteint))} de ${LIBELLE_PARAM[p]} sur les ${unite(p, c)} visés.`);
          }
        }
      }

      // Les autres sorties d'endurance : au moins la plus courte des deux dernières, si elles ont dépassé le prévu.
      for (const s of candidates) {
        if (s === cle || discipline === 'rando') continue;
        const dernieres = e.historique
          .filter((h) => h.type === discipline && h.statut === 'faite' && estEndurance(h.travail) && h.jour < e.lundi)
          .sort((a, b) => b.jour.localeCompare(a.jour))
          .slice(0, 2);
        if (dernieres.length < 2 || !dernieres.every((h) => bienPassee(h) && (h.reel?.dureeMin ?? 0) > (h.prevu.dureeMin ?? Infinity))) continue;
        const plancher = arrondi('dureeMin', Math.min(...dernieres.map((h) => h.reel!.dureeMin!)));
        const plafond = obj?.cible.dureeMin;
        const v = Math.min(plancher, plafond ?? Infinity, cle.valeurs.dureeMin ?? Infinity);
        if (v > (s.valeurs.dureeMin ?? 0)) {
          s.raison = `durée ${unite('dureeMin', v)} au lieu de ${unite('dureeMin', s.valeurs.dureeMin ?? 0)} : tes deux dernières sorties ont duré ${dernieres.map((h) => unite('dureeMin', h.reel!.dureeMin!)).reverse().join(' et ')}`;
          s.valeurs.dureeMin = v;
        }
      }
    }
  }

  // Deux séances dures au plus (une seule après deux semaines dures).
  let dures = 0;
  const ordre = [...seances].sort((a, b) => Number(b.fixe) - Number(a.fixe) || a.date.localeCompare(b.date));
  for (const s of ordre) {
    if (!s.dure) continue;
    dures++;
    if (dures > maxDures && !s.fixe) {
      const i = seances.indexOf(s);
      seances[i] = { ...sansIntensite(s), raison: `séance dure passée en endurance : ${maxDures} au plus cette semaine` };
    }
  }

  // Les paliers suivent la durée retenue.
  seances = seances.map((s) => (s.paliers?.length && s.valeurs.dureeMin && s.valeurs.dureeMin !== s.valeursPlan.dureeMin ? { ...s, paliers: ajusterPaliers(s.paliers, s.valeurs.dureeMin) } : s));

  return { lundi: e.lundi, mode, charge, signaux, douleur, raisons, avertissements, seances, retirees };
}
