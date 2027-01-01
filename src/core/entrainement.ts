import { ajouterJours, lundiDe, type Jour } from './dates';
import { ajusterPaliers } from './paliers';
import { blocAu, type BlocPlan, type ChargeSemaine, type DisciplineRegulee, type SeancePlan, type SeanceType, type SemainePlan } from './plan';
import { arrondi, effort, reduire, REDUCTION_ALLEGEE, type Param } from './semaine';
import type { TypeSeance, ValeursSeance } from './seances';

/**
 * Plan général sur plusieurs mois : chaque bloc a un objectif de sortie longue à vélo et en randonnée (à pied ou à ski).
 * Les semaines des blocs qui n'ont pas de séances importées sont remplies d'après la semaine type. Les semaines
 * allégées sont communes à toutes les activités ; le renforcement et le cardio restent stables.
 */

export interface PlanBrut {
  blocs: BlocPlan[];
  semaines: SemainePlan[];
  seances: SeancePlan[];
  semaineType?: SeanceType[];
}
export type Niveaux = Partial<Record<DisciplineRegulee, ValeursSeance>>;

/** Deux semaines de montée puis une allégée, quand la charge n'est pas indiquée. */
export const CYCLE: ChargeSemaine[] = ['dure', 'dure', 'allegee'];
/** Sans niveau connu, un bloc part de 70 % de son objectif. */
const DEPART = 0.7;
const PARAMS: Param[] = ['dureeMin', 'distanceKm', 'denivelePositifM', 'poidsSacKg'];
export const FAMILLE: Record<TypeSeance, 'velo' | 'rando' | undefined> = { velo: 'velo', hometrainer: 'velo', rando: 'rando', ski: 'rando', renfo: undefined, cardio: undefined };

export function lundisDuBloc(b: BlocPlan): Jour[] {
  const l: Jour[] = [];
  for (let j = lundiDe(b.debut); j <= b.fin; j = ajouterJours(j, 7)) l.push(j);
  return l;
}

/** Valeurs de la sortie longue pour chaque semaine du bloc : montée régulière vers l'objectif, pause les semaines allégées. */
export function progression(cible: ValeursSeance, depart: ValeursSeance | undefined, charges: ChargeSemaine[]): ValeursSeance[] {
  const montees = charges.filter((c) => c !== 'allegee').length;
  const params = PARAMS.filter((p) => cible[p] !== undefined);
  const a = (i: number): ValeursSeance =>
    Object.fromEntries(
      params.map((p) => {
        const d = depart?.[p] ?? cible[p]! * DEPART;
        return [p, arrondi(p, d + ((cible[p]! - d) * i) / Math.max(1, montees))];
      }),
    );
  let i = 0;
  return charges.map((c) => (c === 'allegee' ? reduire(a(i), REDUCTION_ALLEGEE) : a(++i)));
}

/** Le plan avec toutes les semaines de ses blocs remplies. Les séances importées sont prioritaires. */
export function completerPlan<P extends PlanBrut>(plan: P, niveaux: Niveaux = {}): P {
  const semaines = new Map(plan.semaines.map((s) => [s.debut, s]));
  const importees = new Set(plan.seances.map((s) => lundiDe(s.date)));
  const seances = plan.seances.map((s): SeancePlan => {
    if (!semaines.get(lundiDe(s.date))?.reduite || s.fixe || !FAMILLE[s.type]) return s;
    const valeurs = reduire(s.valeurs, REDUCTION_ALLEGEE);
    return { ...s, valeurs, ...(s.paliers?.length && valeurs.dureeMin ? { paliers: ajusterPaliers(s.paliers, valeurs.dureeMin) } : {}) };
  });
  if (!plan.semaineType?.length) return { ...plan, seances };

  const blocs = [...plan.blocs].sort((a, b) => a.debut.localeCompare(b.debut));
  let velo = niveaux.velo;
  let rando: { type: TypeSeance; v: ValeursSeance } | undefined = niveaux.rando && { type: 'rando', v: niveaux.rando };
  for (const b of blocs) {
    const lundis = lundisDuBloc(b);
    const charges = lundis.map((l, i) => semaines.get(l)?.charge ?? (importees.has(l) ? 'normale' : CYCLE[i % CYCLE.length]));
    const typeRando = b.typeRando ?? (plan.semaineType.find((s) => s.suitBloc && FAMILLE[s.type] === 'rando')?.type as 'rando' | 'ski' | undefined) ?? 'rando';
    const parFamille = {
      velo: b.velo && progression(b.velo, velo, charges),
      // Un niveau à pied ne dit rien du niveau à ski, et inversement.
      rando: b.rando && progression(b.rando, rando?.type === typeRando ? rando.v : undefined, charges),
    };
    lundis.forEach((lundi, i) => {
      if (importees.has(lundi)) return;
      if (!semaines.has(lundi)) semaines.set(lundi, { debut: lundi, charge: charges[i] });
      for (const { jour, suitBloc, ...t } of plan.semaineType!) {
        const date = ajouterJours(lundi, jour);
        if (date < b.debut || date > b.fin) continue;
        const f = FAMILLE[t.type];
        const type = suitBloc && f === 'rando' ? typeRando : t.type;
        const suivi = suitBloc && f ? parFamille[f]?.[i] : undefined;
        // Sans objectif de bloc, une séance de vélo ou de rando est quand même allégée avec la semaine.
        const valeurs = suivi ? { ...t.valeurs, ...suivi } : charges[i] === 'allegee' && f ? reduire(t.valeurs, REDUCTION_ALLEGEE) : t.valeurs;
        seances.push({ ...t, type, date, valeurs, ...(t.paliers?.length && valeurs.dureeMin ? { paliers: ajusterPaliers(t.paliers, valeurs.dureeMin) } : {}) });
      }
    });
    if (b.velo) velo = { ...velo, ...b.velo };
    if (b.rando) rando = { type: typeRando, v: b.rando };
  }
  return { ...plan, semaines: [...semaines.values()].sort((a, b) => a.debut.localeCompare(b.debut)), seances: seances.sort((a, b) => a.date.localeCompare(b.date)) };
}

export interface ResumeSemaine {
  lundi: Jour;
  charge: ChargeSemaine;
  /** Plus longue sortie de la semaine. */
  velo?: { type: TypeSeance; valeurs: ValeursSeance; effort: number };
  rando?: { type: TypeSeance; valeurs: ValeursSeance; effort: number };
  stables: SeancePlan[];
  /** Activités qui ne baissent pas alors que la semaine est allégée. */
  pasAllegees: ('velo' | 'rando')[];
}

const poids = (s: Pick<SeancePlan, 'type' | 'valeurs'>) =>
  s.type === 'rando' || s.type === 'ski' ? effort('rando', s.valeurs) || (s.valeurs.dureeMin ?? 0) / 20 : effort(s.type, s.valeurs);

/** Progression semaine par semaine d'un bloc, à partir d'un plan déjà complété. */
export function resumeBloc(plan: PlanBrut, b: BlocPlan): ResumeSemaine[] {
  const charge = new Map(plan.semaines.map((s) => [s.debut, s.charge]));
  const res: ResumeSemaine[] = [];
  const dernier: Partial<Record<'velo' | 'rando', { type: TypeSeance; effort: number }>> = {};
  for (const lundi of lundisDuBloc(b)) {
    const fin = ajouterJours(lundi, 6);
    const duree = plan.seances.filter((s) => s.date >= lundi && s.date <= fin && blocAu([b], s.date));
    const longue = (f: 'velo' | 'rando') => {
      const l = duree.filter((s) => FAMILLE[s.type] === f);
      if (!l.length) return undefined;
      const s = l.reduce((m, x) => (poids(x) > poids(m) ? x : m));
      return { type: s.type, valeurs: s.valeurs, effort: poids(s) };
    };
    const r: ResumeSemaine = { lundi, charge: charge.get(lundi) ?? 'normale', velo: longue('velo'), rando: longue('rando'), stables: duree.filter((s) => !FAMILLE[s.type]), pasAllegees: [] };
    for (const f of ['velo', 'rando'] as const) {
      const x = r[f];
      if (!x) continue;
      const avant = dernier[f];
      if (r.charge === 'allegee') {
        if (avant && avant.type === x.type && x.effort > avant.effort * 0.95) r.pasAllegees.push(f);
      } else dernier[f] = x;
    }
    res.push(r);
  }
  return res;
}

const SEANCE = { dure: false, fixe: false, valeurs: {} };
/** Point de départ générique, à adapter dans l'application. */
export const SEMAINE_TYPE_DEFAUT: SeanceType[] = [
  { ...SEANCE, jour: 0, type: 'renfo', travail: 'force', nom: 'Renforcement musculaire', valeurs: { dureeMin: 45 } },
  { ...SEANCE, jour: 1, type: 'hometrainer', travail: 'endurance', nom: 'Home trainer', valeurs: { dureeMin: 60 }, pctFtp: 65 },
  { ...SEANCE, jour: 3, type: 'cardio', travail: 'endurance', nom: 'Cardio-training', valeurs: { dureeMin: 30 } },
  { ...SEANCE, jour: 5, type: 'velo', travail: 'endurance', nom: 'Sortie vélo', valeurs: { dureeMin: 90, vitesseKmh: 20 }, suitBloc: true },
  { ...SEANCE, jour: 6, type: 'rando', travail: 'endurance', nom: 'Randonnée', valeurs: { dureeMin: 180, distanceKm: 10, denivelePositifM: 500 }, suitBloc: true },
];
