import { describe, expect, it } from 'vitest';
import { completerPlan, progression, resumeBloc, SEMAINE_TYPE_DEFAUT, type PlanBrut } from '../src/core/entrainement';
import { feuillesPlan } from '../src/core/export-plan';
import { lirePlan } from '../src/core/import-plan';
import { ecrirePaliers, lirePaliers } from '../src/core/paliers';
import { proposerSemaine } from '../src/core/semaine';
import { ecrireClasseur, lireClasseur } from '../src/data/excel';
import { classeurFictif } from './plan-fictif';

// Plan FICTIF : deux blocs de six et trois semaines à partir du lundi 2 mars 2026.
const PLAN: PlanBrut = {
  blocs: [
    { nom: 'B1', debut: '2026-03-02', fin: '2026-04-12', glucidesG: 150, velo: { dureeMin: 180 }, rando: { distanceKm: 14, denivelePositifM: 900 } },
    { nom: 'B2', debut: '2026-04-13', fin: '2026-05-03', glucidesG: 170, velo: { dureeMin: 240 }, rando: { denivelePositifM: 1000, dureeMin: 300 }, typeRando: 'ski' },
  ],
  semaines: [],
  seances: [],
  semaineType: SEMAINE_TYPE_DEFAUT,
};

describe('Plan général par blocs', () => {
  it('monte vers l’objectif et allège les mêmes semaines', () => {
    const v = progression({ dureeMin: 180 }, { dureeMin: 100 }, ['dure', 'dure', 'allegee', 'dure', 'dure', 'allegee']).map((x) => x.dureeMin);
    expect(v).toEqual([120, 140, 85, 160, 180, 110]);
  });

  it('remplit toutes les semaines des blocs ; renforcement et cardio restent stables', () => {
    const p = completerPlan(PLAN, { velo: { dureeMin: 100 } });
    expect(p.seances).toHaveLength(9 * 5);
    expect(p.semaines.map((s) => s.charge)).toEqual(Array(3).fill(['dure', 'dure', 'allegee']).flat());
    expect(new Set(p.seances.filter((s) => s.type === 'renfo').map((s) => s.valeurs.dureeMin))).toEqual(new Set([45]));
    expect(new Set(p.seances.filter((s) => s.type === 'cardio').map((s) => s.valeurs.dureeMin))).toEqual(new Set([30]));
    const [b1, b2] = p.blocs.map((b) => resumeBloc(p, b));
    expect(b1[4].velo!.valeurs.dureeMin).toBe(180);
    expect(b1[4].rando!.valeurs).toMatchObject({ distanceKm: 14, denivelePositifM: 900 });
    // Le deuxième bloc repart de l'objectif du premier, et la randonnée passe à ski.
    expect(b2.map((s) => s.velo!.valeurs.dureeMin)).toEqual([210, 240, 145]);
    expect(b2.every((s) => s.rando!.type === 'ski')).toBe(true);
    expect([...b1, ...b2].flatMap((s) => s.pasAllegees)).toEqual([]);
  });

  it('les séances importées sont prioritaires ; une semaine allégée à la main les réduit toutes', () => {
    const lu = lirePlan(classeurFictif(), []);
    const plan: PlanBrut = { ...lu, semaineType: SEMAINE_TYPE_DEFAUT };
    expect(completerPlan(plan).seances).toEqual(lu.seances);
    const semaines = lu.semaines.map((s) => (s.debut === '2026-03-09' ? { ...s, charge: 'allegee' as const, reduite: true } : s));
    const s = completerPlan({ ...plan, semaines }).seances.filter((x) => x.date >= '2026-03-09' && x.date <= '2026-03-15');
    expect(s.find((x) => x.type === 'velo')!.valeurs.dureeMin).toBe(55);
    expect(s.find((x) => x.type === 'rando')!.valeurs.denivelePositifM).toBe(360);
    expect(s.find((x) => x.type === 'renfo')!.valeurs.dureeMin).toBe(45);
  });

  it('signale une semaine allégée où une activité ne baisse pas', () => {
    const lu = lirePlan(classeurFictif(), []);
    // Dans le plan fictif, la semaine allégée du 16 mars continue de monter.
    expect(resumeBloc(lu, lu.blocs[0]).flatMap((s) => s.pasAllegees)).toEqual([]);
    const tout = { ...lu.blocs[0], fin: '2026-03-29' };
    expect(resumeBloc(lu, tout)[2].pasAllegees).toEqual(['velo', 'rando']);
  });

  it('une semaine remplie par l’application se prépare comme une semaine importée', () => {
    const p = completerPlan(PLAN);
    const r = proposerSemaine({ lundi: '2026-03-09', planSeances: p.seances, planSemaines: p.semaines, chargesPreparees: {}, historique: [], bilans: [], objectifs: [], niveauxSaisis: {} });
    expect(r.charge).toBe('dure');
    expect(r.seances).toHaveLength(5);
  });
});

describe('Export et import Excel du plan', () => {
  it('le fichier exporté se réimporte à l’identique, sans toucher aux repas', async () => {
    const plan: PlanBrut = { ...PLAN, semaines: [{ debut: '2026-03-02', charge: 'dure', note: 'essai' }], semaineType: SEMAINE_TYPE_DEFAUT.map((s) => (s.type === 'hometrainer' ? { ...s, paliers: [{ nom: 'Échauffement', dureeMin: 10, pctFtp: 55 }, { fois: 3, dureeMin: 8, pctFtp: 95, recupMin: 4, recupPctFtp: 55 }] } : s)) };
    const c = await lireClasseur(await (await ecrireClasseur(feuillesPlan(plan))).arrayBuffer());
    const lu = lirePlan(c, []);
    expect(lu.erreurs).toEqual([]);
    expect([...lu.presents].sort()).toEqual(['Blocs', 'Seances', 'Semaine type', 'Semaines']);
    const net = (x: unknown) => JSON.parse(JSON.stringify(x));
    expect(net(lu.blocs)).toEqual(net(plan.blocs));
    expect(net(lu.semaines)).toEqual(net(plan.semaines));
    expect(net(lu.semaineType)).toEqual(net(plan.semaineType!.map((s) => ({ ...s, suitBloc: !!s.suitBloc }))));
    expect(c.get('Apercu')).toHaveLength(1 + 9);
  });

  it('une séance importée revient avec les mêmes valeurs', async () => {
    const lu = lirePlan(classeurFictif(), []);
    const relu = lirePlan(await lireClasseur(await (await ecrireClasseur(feuillesPlan({ ...lu, semaineType: [] }))).arrayBuffer()), []);
    expect(relu.erreurs).toEqual([]);
    expect(relu.seances).toEqual(lu.seances);
  });

  it('les paliers s’écrivent comme ils se lisent', () => {
    const t = 'Échauffement : 10 min 55 % ; 3 x (8 min 95 % + 4 min 55 %) ; 5 x (1,5 min 110 %) ; (6 min 90 % + 2 min 50 %)';
    const lu = lirePaliers(t);
    if ('erreur' in lu) throw new Error(lu.erreur);
    expect(ecrirePaliers(lu.paliers)).toBe(t);
  });

  it('une ligne fausse de la semaine type est signalée sans bloquer les autres', () => {
    const lu = lirePlan(new Map([['Semaine type', [['jour', 'discipline', 'travail', 'nom', 'duree_min', 'suit_bloc'], ['lun', 'renfo', 'force', 'Renfo', 45, null], ['lundredi', 'velo', 'endurance', 'Vélo', 60, 'oui'], ['sam', 'velo', 'endurance', 'Vélo', 60, 'oui']]]]), []);
    expect(lu.semaineType.map((s) => s.jour)).toEqual([0, 5]);
    expect(lu.erreurs).toMatchObject([{ onglet: 'Semaine type', ligne: 3 }]);
  });
});
