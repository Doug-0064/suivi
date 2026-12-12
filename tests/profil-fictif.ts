/**
 * Profil FICTIF de la section 4 du cahier des charges : homme, 90 kg, 180 cm, 50 ans.
 * Aucune valeur réelle de l'utilisateur ne doit apparaître dans les tests.
 */
import { COEFFICIENTS_DEFAUT, type Coefficients } from '../src/core/reglages';

export const JOUR = '2026-03-02';
export const NAISSANCE = '1976-01-01'; // 50 ans au JOUR
export const TAILLE = 180;
export const POIDS = 90;
export const AGE = 50;

/** Réglages fictifs : protéines et palier de glucides choisis pour l'exemple. */
export const C: Coefficients = { ...COEFFICIENTS_DEFAUT, proteinesG: 150, glucidesPalierG: 150 };

export const CTX = { poidsKg: POIDS, ageAns: AGE, depenseSansSport: 2314 };
