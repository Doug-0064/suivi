import { describe, expect, it } from 'vitest';
import { coutSeance, coutVeloPhysique, keytelKcalParMinute } from '../src/core/seances';
import { C, CTX } from './profil-fictif';

// Les exemples du cahier des charges sont arrondis. Les valeurs exactes des formules sont
// testées ici ; l'arrondi du cahier est indiqué en commentaire.
describe('Section 4 — coût des séances (net)', () => {
  it('home trainer : 130 W pendant 50 min → 390 kcal', () => {
    expect(coutSeance('hometrainer', { puissanceW: 130, dureeMin: 50 }, CTX, C).kcal).toBeCloseTo(390, 6);
  });

  it('randonnée : 93 kg avec le sac, 5 km, 350 m → 583,6 kcal (cahier : 585)', () => {
    const r = coutSeance('rando', { distanceKm: 5, denivelePositifM: 350, poidsSacKg: 3 }, CTX, C);
    // 0,5 × 93 × 5 + 93 × 350 × 9,81 / 1 046 × 1,15 ; majoration de 15 % sur la montée seule
    expect(r.kcal).toBeCloseTo(583.56, 2);
  });

  it('ski de randonnée : 105 kg, 1 200 m, 6 h → 2 196,8 kcal (cahier : 2 200)', () => {
    const r = coutSeance('ski', { denivelePositifM: 1200, dureeMin: 360, poidsSacKg: 15 }, CTX, C);
    expect(r.kcal).toBeCloseTo(2196.77, 2);
  });

  it('renforcement : 90 kg, 45 min → 283,5 kcal (cahier : 285)', () => {
    expect(coutSeance('renfo', { dureeMin: 45 }, CTX, C).kcal).toBeCloseTo(283.5, 6);
  });

  it('cardio endurance (MET 7) : 90 kg, 30 min → 283,5 kcal (cahier : 285)', () => {
    expect(coutSeance('cardio', { dureeMin: 30 }, CTX, C).kcal).toBeCloseTo(283.5, 6);
  });

  it('cardio avec intervalles (MET 8,5) : 90 kg, 30 min → 354,4 kcal', () => {
    expect(coutSeance('cardio', { dureeMin: 30, intervalles: true }, CTX, C).kcal).toBeCloseTo(354.375, 6);
  });

  describe('vélo (exemple créé : 2 h, 22 km/h, 400 m D+)', () => {
    it('Keytel (homme), FC 130 : 13,12 kcal/min brut', () => {
      expect(keytelKcalParMinute(130, 90, 50)).toBeCloseTo(13.1207, 4);
    });

    it('modèle physique de contrôle : 934,6 kcal net', () => {
      // vélo 10 kg, Crr 0,008, CdA 0,4, air 1,2 kg/m³, rendement 24 %
      expect(coutVeloPhysique({ dureeMin: 120, vitesseKmh: 22, denivelePositifM: 400 }, CTX, C)).toBeCloseTo(934.56, 1);
    });

    it('FC 130 : Keytel net 1 381,7 kcal, écart de 48 % → alerte', () => {
      const r = coutSeance('velo', { dureeMin: 120, vitesseKmh: 22, denivelePositifM: 400, fcMoyenne: 130 }, CTX, C);
      expect(r.kcal).toBeCloseTo(1381.65, 1);
      expect(r.controle?.ecart).toBeCloseTo(0.478, 3);
      expect(r.controle?.alerte).toBe(true);
    });

    it('FC 110 : Keytel net 1 019,8 kcal, écart de 9 % → pas d\'alerte', () => {
      const r = coutSeance('velo', { dureeMin: 120, vitesseKmh: 22, denivelePositifM: 400, fcMoyenne: 110 }, CTX, C);
      expect(r.kcal).toBeCloseTo(1019.76, 1);
      expect(r.controle?.alerte).toBe(false);
    });

    it('sans FC, le modèle physique est retenu', () => {
      const r = coutSeance('velo', { dureeMin: 120, vitesseKmh: 22, denivelePositifM: 400 }, CTX, C);
      expect(r.kcal).toBeCloseTo(934.56, 1);
      expect(r.controle).toBeUndefined();
    });
  });

  it('un coût n\'est jamais négatif', () => {
    expect(coutSeance('velo', { dureeMin: 60, vitesseKmh: 5 }, CTX, C).kcal).toBe(0);
  });
});
