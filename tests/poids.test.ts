import { describe, expect, it } from 'vitest';
import { ajouterJours } from '../src/core/dates';
import { alertesPoids, dateProjetee, rythme, tendance, trajectoireCible, type Pesee } from '../src/core/poids';
import { C, JOUR } from './profil-fictif';

/** Série fictive : une pesée par jour, de `debut` kg, variant de `pente` kg par jour. */
function serie(jours: number, debut: number, pente: number, fin = JOUR): Pesee[] {
  return Array.from({ length: jours + 1 }, (_, i) => ({
    dateHeure: `${ajouterJours(fin, i - jours)}T07:00`,
    poidsKg: debut + pente * i,
  }));
}

describe('Section 5 — tendance lissée pondérée par le temps', () => {
  it('la première pesée initialise la tendance', () => {
    const t = tendance([{ dateHeure: `${JOUR}T07:00`, poidsKg: 90 }], C);
    expect(t[0].tendance).toBe(90);
  });

  it('T1 = T0 + (1 − e^(−1/7)) × (pesée − T0) pour une pesée le lendemain', () => {
    const t = tendance([
      { dateHeure: `${JOUR}T07:00`, poidsKg: 90 },
      { dateHeure: `${ajouterJours(JOUR, 1)}T07:00`, poidsKg: 89 },
    ], C);
    expect(t[1].tendance).toBeCloseTo(90 - (1 - Math.exp(-1 / 7)), 10); // 89,8669
  });

  it('une pesée isolée après 7 jours compte pour 1 − e^(−1) ≈ 63 %', () => {
    const t = tendance([
      { dateHeure: `${JOUR}T07:00`, poidsKg: 90 },
      { dateHeure: `${ajouterJours(JOUR, 7)}T07:00`, poidsKg: 88 },
    ], C);
    expect(t[1].tendance).toBeCloseTo(90 - 2 * (1 - Math.exp(-1)), 10); // 88,7358
  });

  it('quatre pesées rapprochées comptent plus qu\'une pesée isolée', () => {
    const isolee = tendance([
      { dateHeure: `${JOUR}T07:00`, poidsKg: 90 },
      { dateHeure: `${ajouterJours(JOUR, 7)}T07:00`, poidsKg: 88 },
    ], C).at(-1)!.tendance;
    const rapprochees = tendance([
      { dateHeure: `${JOUR}T07:00`, poidsKg: 90 },
      ...[4, 5, 6, 7].map((d) => ({ dateHeure: `${ajouterJours(JOUR, d)}T07:00`, poidsKg: 88 })),
    ], C).at(-1)!.tendance;
    // même écart total de 7 jours : poids identique (propriété du lissage exponentiel continu)
    expect(rapprochees).toBeCloseTo(isolee, 10);
    // mais quatre pesées en 4 jours pèsent plus qu'une seule pesée sur la même durée
    const uneSeule = tendance([
      { dateHeure: `${ajouterJours(JOUR, 3)}T07:00`, poidsKg: 90 },
      { dateHeure: `${ajouterJours(JOUR, 4)}T07:00`, poidsKg: 88 },
    ], C).at(-1)!.tendance;
    expect(90 - rapprochees).toBeGreaterThan(90 - uneSeule);
  });

  it('plusieurs pesées le même jour : seule la première compte', () => {
    const t = tendance([
      { dateHeure: `${JOUR}T07:00`, poidsKg: 90 },
      { dateHeure: `${ajouterJours(JOUR, 1)}T19:00`, poidsKg: 91 },
      { dateHeure: `${ajouterJours(JOUR, 1)}T07:00`, poidsKg: 89 },
    ], C);
    expect(t).toHaveLength(2);
    expect(t[1].pesee).toBe(89);
  });
});

describe('Section 5 — rythme observé et projection', () => {
  it('rythme sur 14 jours ≈ −0,7 kg/semaine pour −0,1 kg/jour', () => {
    const t = tendance(serie(80, 98, -0.1), C);
    expect(rythme(t, JOUR, 14)).toBeCloseTo(-0.7, 2);
  });

  it('rythme indéfini si l\'historique est trop court', () => {
    expect(rythme(tendance(serie(10, 90, -0.1), C), JOUR, 14)).toBeUndefined();
  });

  it('date projetée : 88 → 80 kg à −0,7 kg/semaine = 80 jours', () => {
    expect(dateProjetee(88, 80, -0.7, JOUR)).toBe(ajouterJours(JOUR, 80));
    expect(dateProjetee(88, 80, 0.1, JOUR)).toBeUndefined();
  });

  it('trajectoire cible : linéaire sur les jours de déficit, plate en maintien', () => {
    const maintien = { debut: ajouterJours(JOUR, 5), fin: ajouterJours(JOUR, 9) };
    const t = trajectoireCible({ jour: JOUR, poidsKg: 90 }, [{ date: ajouterJours(JOUR, 20), poidsKg: 86 }], [maintien]);
    const auJour = (d: number) => t.find((p) => p.jour === ajouterJours(JOUR, d))!.poidsKg;
    const pas = 4 / 15; // 20 jours dont 5 de maintien
    expect(auJour(5)).toBeCloseTo(90 - 5 * pas, 10);
    expect(auJour(10)).toBeCloseTo(auJour(5), 10); // plate pendant le maintien
    expect(auJour(20)).toBe(86);
  });
});

describe('Section 5 — alertes', () => {
  const codes = (p: Pesee[], extra: Partial<Parameters<typeof alertesPoids>[0]> = {}) =>
    alertesPoids({ jour: JOUR, points: tendance(p, C), maintiens: [], deficitRequis: 0, ...extra }, C).map((a) => a.code);

  it('objectif trop ambitieux : déficit requis > 750, avec la date atteignable', () => {
    const a = alertesPoids({ jour: JOUR, points: tendance(serie(30, 92, -0.08), C), maintiens: [], deficitRequis: 770, dateAtteignable: '2026-05-24' }, C);
    const amb = a.find((x) => x.code === 'objectif-ambitieux');
    expect(amb?.message).toContain('24/05/2026');
    expect(codes(serie(30, 92, -0.08), { deficitRequis: 750 })).not.toContain('objectif-ambitieux');
  });

  it('perte trop rapide : plus de 900 g par semaine sur 14 jours', () => {
    expect(codes(serie(40, 100, -0.15))).toContain('perte-rapide'); // −1,05 kg/sem
    expect(codes(serie(40, 100, -0.1))).not.toContain('perte-rapide'); // −0,7 kg/sem
  });

  it('stagnation : moins de 300 g par semaine sur 21 jours, en période de déficit', () => {
    expect(codes(serie(40, 90, -0.02))).toContain('stagnation'); // −0,14 kg/sem
    expect(codes(serie(40, 90, -0.06))).not.toContain('stagnation'); // −0,42 kg/sem
    const maintien = { debut: ajouterJours(JOUR, -10), fin: ajouterJours(JOUR, -3) };
    expect(codes(serie(40, 90, -0.02), { maintiens: [maintien] })).not.toContain('stagnation');
  });

  it('reprise : tendance remontée de 2 kg au-dessus du point le plus bas', () => {
    const baisse = serie(30, 92, -0.1, ajouterJours(JOUR, -31)); // jusqu'à 89 kg
    const hausse = Array.from({ length: 31 }, (_, i) => ({ dateHeure: `${ajouterJours(JOUR, i - 30)}T07:00`, poidsKg: 89 + 0.15 * i }));
    expect(codes([...baisse, ...hausse])).toContain('reprise');
    expect(codes(serie(40, 90, -0.05))).not.toContain('reprise');
  });

  it('pesées absentes : aucune depuis 10 jours, hors maintien', () => {
    const anciennes = serie(20, 90, -0.05, ajouterJours(JOUR, -10));
    expect(codes(anciennes)).toContain('pesees-absentes');
    expect(codes(serie(20, 90, -0.05, ajouterJours(JOUR, -9)))).not.toContain('pesees-absentes');
    expect(codes(anciennes, { maintiens: [{ debut: ajouterJours(JOUR, -2), fin: JOUR }] })).not.toContain('pesees-absentes');
  });
});
