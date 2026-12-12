import { describe, expect, it } from 'vitest';
import { ajouterJours } from '../src/core/dates';
import { calculerDeficit, deficitRequis, joursDeficitRestants, objectifDuJour, repartirMacros, restant } from '../src/core/objectif';
import { C, JOUR } from './profil-fictif';

describe('Section 4 — seuil nominal et objectif du jour', () => {
  const echeance = ajouterJours(JOUR, 80);

  it('jours de déficit restants : 80, moins les jours de maintien', () => {
    expect(joursDeficitRestants(JOUR, echeance, [])).toBe(80);
    const maintien = { debut: ajouterJours(JOUR, 10), fin: ajouterJours(JOUR, 19) };
    expect(joursDeficitRestants(JOUR, echeance, [maintien])).toBe(70);
  });

  it('déficit requis : (88 − 80) × 7 700 / 80 = 770 kcal', () => {
    expect(deficitRequis(88, 80, 80, C)).toBeCloseTo(770, 6);
  });

  it('exemple du cahier : 770 ramené au plafond de 750 et alerte « objectif serré »', () => {
    const d = calculerDeficit(JOUR, 88, [{ date: echeance, poidsKg: 80 }], [], C);
    expect(d.joursRestants).toBe(80);
    expect(d.requis).toBeCloseTo(770, 6);
    expect(d.applique).toBe(750);
    expect(d.serre).toBe(true);
    // 8 × 7 700 / 750 = 82,13 → 83 jours de déficit
    expect(d.dateAtteignable).toBe(ajouterJours(JOUR, 83));
  });

  it('sous le plafond, le déficit requis est appliqué tel quel, sans alerte', () => {
    const d = calculerDeficit(JOUR, 86, [{ date: echeance, poidsKg: 80 }], [], C);
    expect(d.applique).toBeCloseTo(577.5, 6); // 6 × 7 700 / 80
    expect(d.serre).toBe(false);
  });

  it('déficit nul pendant une période de maintien', () => {
    const d = calculerDeficit(JOUR, 88, [{ date: echeance, poidsKg: 80 }], [{ debut: JOUR, fin: ajouterJours(JOUR, 4) }], C);
    expect(d.joursRestants).toBe(75);
    expect(d.applique).toBe(0);
  });

  it('la prochaine échéance est le premier objectif à venir', () => {
    const d = calculerDeficit(JOUR, 88, [
      { date: ajouterJours(JOUR, -10), poidsKg: 90 },
      { date: ajouterJours(JOUR, 160), poidsKg: 76 },
      { date: echeance, poidsKg: 84 },
    ], [], C);
    expect(d.echeance?.poidsKg).toBe(84);
    expect(d.requis).toBeCloseTo(385, 6);
  });

  it('objectif déjà atteint : aucun déficit', () => {
    expect(calculerDeficit(JOUR, 79, [{ date: echeance, poidsKg: 80 }], [], C).applique).toBe(0);
  });

  it('objectif du jour = dépense sans sport + séances − déficit', () => {
    // tendance 88 kg : MB 1 760, dépense sans sport 2 288 ; renforcement 283,5 ; déficit 750
    expect(objectifDuJour(1760, 2288, 283.5, 750)).toBeCloseTo(1821.5, 6);
  });

  it('plancher au MB un jour sans sport', () => {
    expect(objectifDuJour(1760, 2288, 0, 750)).toBe(1760);
  });
});

describe('Section 4 — répartition protéines, glucides, lipides', () => {
  it('protéines fixes, glucides au palier, lipides = reste / 9', () => {
    const m = repartirMacros(2400, 60, C);
    expect(m.proteinesG).toBe(150);
    expect(m.glucidesG).toBe(150);
    expect(m.lipidesG).toBeCloseTo((2400 - 600 - 600) / 9, 6); // 133,3 g
  });

  it('+30 g de glucides quand les séances dépassent 2 heures', () => {
    expect(repartirMacros(2400, 121, C).glucidesG).toBe(180);
    expect(repartirMacros(2400, 120, C).glucidesG).toBe(150);
  });

  it('lipides au minimum de 60 g : ce sont les glucides qui baissent', () => {
    const m = repartirMacros(1600, 0, C);
    // reste (1 600 − 600 − 600) / 9 = 44 g < 60 → lipides 60 g, glucides (1 600 − 600 − 540) / 4 = 115 g
    expect(m.lipidesG).toBe(60);
    expect(m.glucidesG).toBeCloseTo(115, 6);
  });

  it('restant = objectif − consommé ; négatif en cas de dépassement', () => {
    const r = restant(
      { kcal: 2000, proteinesG: 150, lipidesG: 70, glucidesG: 190 },
      { kcal: 2100, proteinesG: 100, lipidesG: 80, glucidesG: 150 },
    );
    expect(r).toEqual({ kcal: -100, proteinesG: 50, lipidesG: -10, glucidesG: 40 });
  });
});
