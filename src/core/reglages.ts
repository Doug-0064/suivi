/** Coefficients des sections 4 et 5 : valeurs par défaut génériques, toutes modifiables. */
export interface Coefficients {
  facteurActivite: number; // dépense d'une journée sans sport = MB × facteur
  kcalParKg: number; // 7 700 kcal par kg
  plafondDeficit: number; // kcal par jour
  /** FTP supposée, en watts par kg, tant qu'elle n'est pas saisie dans le profil. */
  ftpEstimeeWKg: number;
  // Randonnée
  randoKcalParKgKm: number;
  randoRendementMontee: number; // 1 046
  randoMajorationDescente: number; // 0,15, appliquée à la montée
  // Ski de randonnée
  skiRendementMontee: number; // 837
  skiKcalParMinute: number; // 2
  // Renforcement et cardio
  metRenforcement: number;
  metCardioEndurance: number;
  metCardioIntervalles: number;
  facteurMet: number; // 1,05
  // Vélo : modèle physique de contrôle
  veloMasseKg: number;
  veloCrr: number;
  veloCdA: number;
  veloDensiteAir: number;
  veloRendement: number;
  veloEcartAlerte: number; // 0,25
  // Macros
  proteinesG: number;
  /** Protéines en plus les jours d'activité intense. */
  proteinesBonusIntenseG: number;
  /** Une séance qui dépense au moins autant est comptée comme intense. */
  seuilSeanceIntenseKcal: number;
  glucidesPalierG: number;
  glucidesBonusSeanceLongueG: number;
  seanceLongueMin: number;
  lipidesMinG: number;
  legumesMinG: number; // par jour, dans les menus proposés
  legumesMaxG: number;
  // Poids
  constanteTendanceJours: number; // 7
  seuilPerteRapideKgSem: number; // 0,9
  seuilStagnationKgSem: number; // 0,3
  seuilRepriseKg: number; // 2
  joursSansPesee: number; // 10
}

export const COEFFICIENTS_DEFAUT: Coefficients = {
  facteurActivite: 1.3,
  kcalParKg: 7700,
  plafondDeficit: 750,
  ftpEstimeeWKg: 2,
  randoKcalParKgKm: 0.5,
  randoRendementMontee: 1046,
  randoMajorationDescente: 0.15,
  skiRendementMontee: 837,
  skiKcalParMinute: 2,
  metRenforcement: 5,
  metCardioEndurance: 7,
  metCardioIntervalles: 8.5,
  facteurMet: 1.05,
  veloMasseKg: 10,
  veloCrr: 0.008,
  veloCdA: 0.4,
  veloDensiteAir: 1.2,
  veloRendement: 0.24,
  veloEcartAlerte: 0.25,
  proteinesG: 0, // à saisir dans l'application
  proteinesBonusIntenseG: 20,
  seuilSeanceIntenseKcal: 600,
  glucidesPalierG: 0, // à saisir dans l'application
  glucidesBonusSeanceLongueG: 30,
  seanceLongueMin: 120,
  lipidesMinG: 60,
  legumesMinG: 600,
  legumesMaxG: 800,
  constanteTendanceJours: 7,
  seuilPerteRapideKgSem: 0.9,
  seuilStagnationKgSem: 0.3,
  seuilRepriseKg: 2,
  joursSansPesee: 10,
};
