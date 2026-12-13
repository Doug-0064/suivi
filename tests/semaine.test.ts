import { describe, expect, it } from 'vitest';
import { ajouterJours } from '../src/core/dates';
import { lirePlan } from '../src/core/import-plan';
import type { SeancePlan } from '../src/core/plan';
import { niveau, proposerSemaine, signesDeFatigue, type BilanHistorique, type EntreeSemaine, type SeanceHistorique } from '../src/core/semaine';
import { classeurFictif } from './plan-fictif';

// Plan FICTIF (tests/plan-fictif.ts) : semaines du 2, 9 (dures), 16 (allégée) et 23 mars 2026 (dure).
const PLAN = lirePlan(classeurFictif(), []);
const S1 = '2026-03-02';
const S2 = '2026-03-09';
const S3 = '2026-03-16';
const S4 = '2026-03-23';

function entree(lundi: string, champs: Partial<EntreeSemaine> = {}): EntreeSemaine {
  return { lundi, planSeances: PLAN.seances, planSemaines: PLAN.semaines, chargesPreparees: {}, historique: [], bilans: [], objectifs: [], niveauxSaisis: {}, ...champs };
}
const faite = (jour: string, type: SeanceHistorique['type'], prevu: SeanceHistorique['prevu'], reel: SeanceHistorique['reel'], champs: Partial<SeanceHistorique> = {}): SeanceHistorique => ({
  jour, type, statut: 'faite', prevu, reel, travail: 'endurance', ressenti: 4, ressentiPrevu: 4, ...champs,
});
const de = (p: ReturnType<typeof proposerSemaine>, type: string, travail = 'endurance') => p.seances.filter((s) => s.type === type && s.travail === travail);
const bilans = (jours: string[], b: Partial<BilanHistorique>) => jours.map((jour) => ({ jour, ...b }));
const semaineEcoulee = (lundi: string) => Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, -7 + i));

describe('Semaine suivante : sans historique', () => {
  it('reprend le plan tel quel, sans raison', () => {
    const p = proposerSemaine(entree(S2));
    expect(p.mode).toBe('progression');
    expect(p.signaux).toEqual([]);
    expect(p.seances.map((s) => s.valeurs)).toEqual(PLAN.seances.filter((s) => s.date >= S2 && s.date < S3).map((s) => s.valeurs));
    expect(p.seances.every((s) => !s.raison)).toBe(true);
  });

  it('une séance manquée la semaine écoulée n\'est pas rattrapée', () => {
    const historique = [{ jour: '2026-03-07', type: 'velo' as const, statut: 'annulee' as const, prevu: { dureeMin: 75 }, travail: 'endurance' as const }];
    const p = proposerSemaine(entree(S2, { historique }));
    expect(p.seances).toHaveLength(5);
    expect(p.seances.every((s) => s.date >= S2)).toBe(true);
  });

  it('le nombre de séances faites ne compte pas : renfo et cardio sautés ne changent rien', () => {
    const historique: SeanceHistorique[] = [
      { jour: '2026-03-02', type: 'renfo', statut: 'annulee', prevu: { dureeMin: 45 } },
      { jour: '2026-03-05', type: 'cardio', statut: 'annulee', prevu: { dureeMin: 30 } },
    ];
    expect(proposerSemaine(entree(S2, { historique })).mode).toBe('progression');
  });
});

describe('Régulation des sorties d\'endurance : jamais plus facile que ce que tu sais faire', () => {
  it('ton exemple : gravel fait 2 h au lieu de 1 h 15, puis 2 h 30 au lieu de 1 h 30 → au moins 2 h ensuite', () => {
    // Plan fictif modifié : deux sorties gravel d'endurance dans la semaine du 23 mars, 1 h 45 et 1 h 30.
    const seances: SeancePlan[] = [
      ...PLAN.seances.filter((s) => !(s.type === 'velo' && s.date >= S4)),
      { date: '2026-03-25', type: 'velo', travail: 'endurance', nom: 'Gravel', valeurs: { dureeMin: 90 }, dure: false, fixe: false },
      { date: '2026-03-28', type: 'velo', travail: 'endurance', nom: 'Gravel long', valeurs: { dureeMin: 105 }, dure: false, fixe: false },
    ];
    const historique = [faite('2026-03-14', 'velo', { dureeMin: 75 }, { dureeMin: 120 }), faite('2026-03-21', 'velo', { dureeMin: 90 }, { dureeMin: 150 })];
    const p = proposerSemaine(entree(S4, { planSeances: seances, historique }));
    const [courte, longue] = de(p, 'velo');
    expect(longue.valeurs.dureeMin).toBe(150);
    expect(longue.raison).toMatch(/durée 2 h 30 au lieu de 1 h 45 : d'après ta meilleure sortie récente \(21\/03/);
    expect(courte.valeurs.dureeMin).toBe(120);
    expect(courte.raison).toMatch(/tes deux dernières sorties ont duré 2 h 00 et 2 h 30/);
  });

  it('une sortie mal passée (ressenti 2 points au-dessus du prévu) ne compte pas dans le niveau', () => {
    const historique = [faite('2026-03-07', 'velo', { dureeMin: 75 }, { dureeMin: 180 }, { ressenti: 7, ressentiPrevu: 4 }), faite('2026-03-01', 'velo', { dureeMin: 60 }, { dureeMin: 100 })];
    expect(niveau('velo', S2, historique)!.valeurs.dureeMin).toBe(100);
  });

  it('le niveau saisi sert au démarrage ; ensuite les sorties réelles le remplacent', () => {
    expect(niveau('rando', S2, [], { distanceKm: 12, denivelePositifM: 800 })).toMatchObject({ source: 'saisi' });
    const p = proposerSemaine(entree(S2, { niveauxSaisis: { velo: { dureeMin: 120 } } }));
    expect(de(p, 'velo')[0].valeurs.dureeMin).toBe(120);
    expect(de(p, 'velo')[0].raison).toMatch(/ton niveau de départ saisi/);
    const r = niveau('velo', S2, [faite('2026-03-07', 'velo', { dureeMin: 90 }, { dureeMin: 95 })], { dureeMin: 120 });
    expect(r).toMatchObject({ source: 'realise', valeurs: { dureeMin: 95 } });
  });

  it('les autres séances (renfo, cardio, ski, travail de qualité) sont reprises du plan telles quelles', () => {
    const seances: SeancePlan[] = [
      ...PLAN.seances,
      { date: '2026-03-14', type: 'ski', travail: 'endurance', nom: 'Ski de rando', valeurs: { denivelePositifM: 800, dureeMin: 300 }, dure: false, fixe: false },
      { date: '2026-03-12', type: 'velo', travail: 'velocite', nom: 'Vélocité', valeurs: { dureeMin: 60 }, dure: true, fixe: false },
    ];
    const p = proposerSemaine(entree(S2, { planSeances: seances, niveauxSaisis: { rando: { denivelePositifM: 1500 }, velo: { dureeMin: 200 } } }));
    expect(p.seances.find((s) => s.type === 'ski')!.valeurs).toEqual({ denivelePositifM: 800, dureeMin: 300 });
    expect(p.seances.find((s) => s.travail === 'velocite')!.valeurs).toEqual({ dureeMin: 60 });
    expect(p.seances.find((s) => s.type === 'renfo')!.valeurs).toEqual({ dureeMin: 45 });
  });
});

describe('Objectifs sportifs : montée de 10 % au plus, cycle de deux semaines de montée', () => {
  const objectif = { nom: 'Trek fictif', debut: '2026-05-04', discipline: 'rando' as const, cible: { denivelePositifM: 1200, distanceKm: 18 } };
  const niv = { rando: { denivelePositifM: 800, distanceKm: 12, poidsSacKg: 6 } };

  it('semaine de montée : D+ et distance montent ensemble, de 10 % au plus', () => {
    const p = proposerSemaine(entree(S4, { objectifs: [objectif], niveauxSaisis: niv }));
    const r = de(p, 'rando')[0];
    expect(r.valeurs).toMatchObject({ denivelePositifM: 880, distanceKm: 13, poidsSacKg: 6 });
    expect(r.raison).toMatch(/en montée vers « Trek fictif »/);
  });

  it('si le sac monte aussi, il attend : D+ et distance d\'abord', () => {
    const p = proposerSemaine(entree(S4, { objectifs: [{ ...objectif, cible: { ...objectif.cible, poidsSacKg: 10 } }], niveauxSaisis: niv }));
    expect(de(p, 'rando')[0].valeurs).toMatchObject({ denivelePositifM: 880, distanceKm: 13, poidsSacKg: 6 });
  });

  it('D+ déjà atteint : un seul paramètre monte, le sac avant la distance', () => {
    const p = proposerSemaine(entree(S4, { objectifs: [{ ...objectif, cible: { denivelePositifM: 800, distanceKm: 18, poidsSacKg: 10 } }], niveauxSaisis: niv }));
    expect(de(p, 'rando')[0].valeurs).toMatchObject({ denivelePositifM: 800, poidsSacKg: 7, distanceKm: 12 });
  });

  it('semaine normale (pas de montée) : pas de hausse forcée, mais jamais en dessous du niveau', () => {
    const planSemaines = PLAN.semaines.map((s) => (s.debut === S4 ? { ...s, charge: 'normale' as const } : s));
    const p = proposerSemaine(entree(S4, { planSemaines, objectifs: [objectif], niveauxSaisis: niv }));
    // Plan : 13 km, 800 m (k = 3) ; niveau : 12 km, 800 m → le plan l'emporte, sans dépasser + 10 %.
    expect(de(p, 'rando')[0].valeurs).toMatchObject({ denivelePositifM: 800, distanceKm: 13 });
  });

  it('en avance : la sortie plafonne au volume de l\'objectif', () => {
    const p = proposerSemaine(entree(S4, { objectifs: [objectif], niveauxSaisis: { rando: { denivelePositifM: 1300, distanceKm: 20 } } }));
    expect(de(p, 'rando')[0].valeurs).toMatchObject({ denivelePositifM: 1200, distanceKm: 18 });
  });

  it('en retard : la hausse reste plafonnée et l\'application prévient', () => {
    const p = proposerSemaine(entree(S4, { objectifs: [{ ...objectif, debut: '2026-04-13' }], niveauxSaisis: niv }));
    expect(de(p, 'rando')[0].valeurs.denivelePositifM).toBe(880);
    expect(p.avertissements.join(' ')).toMatch(/« Trek fictif » : à ce rythme \(\+10 % par semaine de montée\), tu atteindras environ 880 m de D\+ sur les 1200 m visés/);
  });

  it('dernière semaine avant l\'objectif : sortie allégée', () => {
    const p = proposerSemaine(entree(S4, { objectifs: [{ ...objectif, debut: '2026-03-30' }], niveauxSaisis: niv }));
    expect(de(p, 'rando')[0].valeurs).toMatchObject({ denivelePositifM: 480, distanceKm: 8 });
    expect(de(p, 'rando')[0].raison).toMatch(/dernière semaine avant/);
  });

  it('la semaine allégée du plan est conservée : pas de hausse', () => {
    const p = proposerSemaine(entree(S3, { objectifs: [objectif], niveauxSaisis: niv }));
    expect(p.charge).toBe('allegee');
    expect(de(p, 'rando')[0].valeurs).toEqual(PLAN.seances.find((s) => s.type === 'rando' && s.date >= S3)!.valeurs);
    expect(p.raisons).toContain('Semaine allégée prévue par le plan : conservée.');
  });
});

describe('Fatigue et douleur', () => {
  it('signes de fatigue : FC au réveil +7 deux matins de suite, sommeil, forme, ressenti', () => {
    const avant = Array.from({ length: 14 }, (_, i) => ({ jour: ajouterJours('2026-03-03', -14 + i), fcReveil: 50 }));
    const b: BilanHistorique[] = [...avant, { jour: '2026-03-03', fcReveil: 58 }, { jour: '2026-03-04', fcReveil: 59, sommeil: 2 }, { jour: '2026-03-05', sommeil: 1, forme: 2 }, { jour: '2026-03-06', sommeil: 2, forme: 2 }, { jour: '2026-03-07', forme: 1 }];
    const h = [faite('2026-03-07', 'velo', {}, {}, { ressenti: 7, ressentiPrevu: 4 }), faite('2026-03-05', 'cardio', {}, {}, { ressenti: 8, ressentiPrevu: 7 })];
    const { signaux } = signesDeFatigue(S2, b, h);
    expect(signaux).toHaveLength(4);
    expect(signaux[0]).toMatch(/FC au réveil haute deux matins de suite \(03\/03 et 04\/03\)/);
    // Une seule FC haute ne suffit pas.
    expect(signesDeFatigue(S2, [...avant, { jour: '2026-03-03', fcReveil: 58 }], []).signaux).toEqual([]);
  });

  it('un signe : même niveau que la semaine écoulée, pas de hausse', () => {
    const p = proposerSemaine(entree(S2, {
      bilans: bilans(semaineEcoulee(S2).slice(0, 3), { sommeil: 2 }),
      historique: [faite('2026-03-07', 'velo', { dureeMin: 75 }, { dureeMin: 80 })],
      niveauxSaisis: { velo: { dureeMin: 200 } },
    }));
    expect(p.mode).toBe('maintien');
    expect(de(p, 'velo')[0].valeurs.dureeMin).toBe(80);
  });

  it('deux signes : semaine allégée, volumes −40 %, plus d\'intensité ; les séances fixes ne bougent pas', () => {
    const seances: SeancePlan[] = [...PLAN.seances, { date: '2026-03-15', type: 'velo', travail: 'endurance', nom: 'Sortie club', valeurs: { dureeMin: 240 }, dure: true, fixe: true }];
    const p = proposerSemaine(entree(S2, { planSeances: seances, bilans: [...bilans(semaineEcoulee(S2).slice(0, 3), { sommeil: 2, forme: 2 })] }));
    expect(p.mode).toBe('allegee');
    const ht = p.seances.find((s) => s.type === 'hometrainer')!;
    expect(ht.valeurs.dureeMin).toBe(40); // 65 × 0,6 = 39 → 40
    expect(p.seances.find((s) => s.type === 'cardio')).toMatchObject({ dure: false, travail: 'endurance' });
    expect(p.seances.find((s) => s.fixe)).toMatchObject({ dure: true, valeurs: { dureeMin: 240 } });
  });

  it('douleur articulaire deux jours de suite : ni renforcement ni séance dure, et le conseil de consulter', () => {
    const p = proposerSemaine(entree(S2, { bilans: [{ jour: '2026-03-06', douleur: true, localisation: 'genou' }, { jour: '2026-03-07', douleur: true }] }));
    expect(p.douleur).toBe('genou');
    expect(p.seances.some((s) => s.type === 'renfo')).toBe(false);
    expect(p.seances.some((s) => s.dure)).toBe(false);
    expect(p.raisons.join(' ')).toMatch(/consulte/);
    expect(p.retirees[0].raison).toMatch(/douleur/);
  });
});

describe('Règles qui ne bougent jamais', () => {
  const troisDures: SeancePlan[] = [
    ...PLAN.seances.filter((s) => s.date < S2 || s.date >= S3),
    ...['2026-03-10', '2026-03-12', '2026-03-14'].map((date) => ({ date, type: 'hometrainer' as const, travail: 'intervalles' as const, nom: 'PMA', valeurs: { dureeMin: 60 }, pctFtp: 110, dure: true, fixe: false })),
  ];

  it('deux séances dures au plus par semaine', () => {
    const p = proposerSemaine(entree(S2, { planSeances: troisDures }));
    expect(p.seances.filter((s) => s.dure)).toHaveLength(2);
    const passee = p.seances.find((s) => s.date === '2026-03-14')!;
    expect(passee).toMatchObject({ dure: false, travail: 'endurance', pctFtp: 65 });
    expect(passee.raison).toMatch(/2 au plus/);
  });

  it('jamais trois semaines dures d\'affilée : une seule séance dure la troisième', () => {
    const planSemaines = [...PLAN.semaines.filter((s) => s.debut !== S2), { debut: S2, charge: 'dure' as const }, { debut: '2026-02-23', charge: 'dure' as const }];
    const p = proposerSemaine(entree(S2, { planSeances: troisDures, planSemaines, chargesPreparees: { [S1]: 'dure' } }));
    expect(p.charge).toBe('normale');
    expect(p.seances.filter((s) => s.dure)).toHaveLength(1);
    expect(p.raisons.join(' ')).toMatch(/Deux semaines dures/);
  });

  it('une semaine en cours ne se prépare qu\'à partir d\'aujourd\'hui', () => {
    const p = proposerSemaine(entree(S2, { aPartirDe: '2026-03-12' }));
    expect(p.seances.every((s) => s.date >= '2026-03-12')).toBe(true);
    expect(p.seances.map((s) => s.type)).toEqual(['cardio', 'velo', 'rando']);
  });
});
