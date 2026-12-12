import { describe, expect, it } from 'vitest';
import { MACROS_ZERO } from '../src/core/aliments';
import { ajouterJours } from '../src/core/dates';
import { bilanDuJour, type ProfilCalcul, type SeanceDuJour } from '../src/core/journee';
import { C, JOUR, NAISSANCE, TAILLE } from './profil-fictif';

const profil: ProfilCalcul = {
  tailleCm: TAILLE,
  naissance: NAISSANCE,
  objectifs: [{ date: ajouterJours(JOUR, 80), poidsKg: 80 }],
  maintiens: [],
};
const pesees = [{ dateHeure: `${JOUR}T07:00`, poidsKg: 88 }];
const renfo: SeanceDuJour = { type: 'renfo', statut: 'prevue', prevu: { dureeMin: 45 } };

describe('Section 4 — objectif du jour et restant en temps réel', () => {
  it('jour sans sport : plancher au MB calculé avec la tendance (88 kg → 1 760)', () => {
    const b = bilanDuJour(JOUR, profil, pesees, [], MACROS_ZERO, C)!;
    expect(b.mb).toBe(1760);
    expect(b.depenseSansSport).toBeCloseTo(2288, 6);
    expect(b.deficit.applique).toBe(750);
    expect(b.objectif.kcal).toBe(1760);
  });

  it('ajouter une séance change l\'objectif aussitôt, la supprimer le rétablit', () => {
    const sans = bilanDuJour(JOUR, profil, pesees, [], MACROS_ZERO, C)!;
    const avec = bilanDuJour(JOUR, profil, pesees, [renfo], MACROS_ZERO, C)!;
    // 2 288 + 4 × 1,05 × 88 × 0,75 − 750 = 1 815,2
    expect(avec.objectif.kcal).toBeCloseTo(2288 + 277.2 - 750, 6);
    expect(bilanDuJour(JOUR, profil, pesees, [], MACROS_ZERO, C)!.objectif.kcal).toBe(sans.objectif.kcal);
  });

  it('une séance faite remplace son coût prévu par son coût réel', () => {
    const faite: SeanceDuJour = { ...renfo, statut: 'faite', reel: { dureeMin: 60 } };
    const b = bilanDuJour(JOUR, profil, pesees, [faite], MACROS_ZERO, C)!;
    expect(b.coutSeances).toBeCloseTo(4 * 1.05 * 88 * 1, 6);
  });

  it('une séance annulée ne compte plus', () => {
    const b = bilanDuJour(JOUR, profil, pesees, [{ ...renfo, statut: 'annulee' }], MACROS_ZERO, C)!;
    expect(b.coutSeances).toBe(0);
  });

  it('le restant suit le consommé', () => {
    const consomme = { kcal: 900, proteinesG: 80, lipidesG: 30, glucidesG: 90 };
    const b = bilanDuJour(JOUR, profil, pesees, [renfo], consomme, C)!;
    expect(b.restant.kcal).toBeCloseTo(b.objectif.kcal - 900, 6);
    expect(b.restant.proteinesG).toBe(70);
  });

  it('sans pesée, pas de bilan', () => {
    expect(bilanDuJour(JOUR, profil, [], [], MACROS_ZERO, C)).toBeUndefined();
  });
});
