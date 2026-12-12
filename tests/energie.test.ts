import { describe, expect, it } from 'vitest';
import { age } from '../src/core/dates';
import { depenseSansSport, metabolismeBase } from '../src/core/energie';
import { AGE, C, JOUR, NAISSANCE, POIDS, TAILLE } from './profil-fictif';

describe('Section 4 — dépense d\'une journée sans sport', () => {
  it('âge calculé depuis la date de naissance', () => {
    expect(age(NAISSANCE, JOUR)).toBe(AGE);
    expect(age('1976-03-03', JOUR)).toBe(49); // anniversaire pas encore passé
  });

  it('MB Mifflin-St Jeor (homme) : 1 780 kcal', () => {
    expect(metabolismeBase(POIDS, TAILLE, AGE)).toBe(1780);
  });

  it('dépense sans sport = MB × 1,3 : 2 314 kcal', () => {
    expect(depenseSansSport(1780, C)).toBeCloseTo(2314, 6);
  });

  it('le facteur d\'activité est un réglage', () => {
    expect(depenseSansSport(1780, { facteurActivite: 1.5 })).toBeCloseTo(2670, 6);
  });
});
