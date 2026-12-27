import { ajouterJours, ecartJours, type Jour } from './dates';

/** Durées de zoom proposées sur le graphique du poids (en jours) ; 0 = toute la période. */
export const DUREES_ZOOM = [
  { jours: 14, libelle: '2 sem.' },
  { jours: 30, libelle: '1 mois' },
  { jours: 90, libelle: '3 mois' },
  { jours: 0, libelle: 'Tout' },
] as const;

export interface Fenetre { de: Jour; a: Jour }

/**
 * Fenêtre de `jours` jours centrée sur `centre`, recalée pour rester dans [debut, fin].
 * Si la période entière est plus courte que la fenêtre, renvoie toute la période.
 */
export function fenetreAutour(debut: Jour, fin: Jour, centre: Jour, jours: number): Fenetre {
  const total = ecartJours(debut, fin);
  if (jours <= 0 || jours >= total) return { de: debut, a: fin };
  let de = ajouterJours(centre, -Math.floor(jours / 2));
  if (ecartJours(debut, de) < 0) de = debut;
  if (ecartJours(ajouterJours(de, jours), fin) < 0) de = ajouterJours(fin, -jours);
  return { de, a: ajouterJours(de, jours) };
}

/** Déplace la fenêtre d'une demi-largeur vers le passé (sens −1) ou l'avenir (+1). */
export function decaler(f: Fenetre, sens: -1 | 1, debut: Jour, fin: Jour): Fenetre {
  const jours = ecartJours(f.de, f.a);
  const centre = ajouterJours(f.de, Math.floor(jours / 2) + sens * Math.max(1, Math.floor(jours / 2)));
  return fenetreAutour(debut, fin, centre, jours);
}

/** Fenêtre glissée au doigt : même largeur, décalée de `jours`, sans sortir de la période. */
export function glisser(f: Fenetre, jours: number, debut: Jour, fin: Jour): Fenetre {
  const min = ecartJours(f.de, debut);
  const max = ecartJours(f.a, fin);
  const d = Math.max(min, Math.min(max, Math.round(jours)));
  return { de: ajouterJours(f.de, d), a: ajouterJours(f.a, d) };
}

/** Valeur d'une courbe (jours croissants) à une date, par interpolation linéaire ; undefined hors de la courbe. */
export function valeurA(courbe: { jour: Jour; v: number }[], j: Jour): number | undefined {
  for (let i = 0; i < courbe.length; i++) {
    const p = courbe[i];
    const e = ecartJours(p.jour, j);
    if (e === 0) return p.v;
    if (e < 0) {
      if (i === 0) return undefined;
      const q = courbe[i - 1];
      const t = ecartJours(q.jour, j) / ecartJours(q.jour, p.jour);
      return q.v + t * (p.v - q.v);
    }
  }
  return undefined;
}

/** Graduations de dates lisibles : au plus 5 étiquettes, espacées d'une semaine, deux semaines, un mois… */
export function graduationsDates(f: Fenetre): Jour[] {
  const jours = ecartJours(f.de, f.a);
  const pas = [7, 14, 30, 60, 91, 182, 365].find((p) => jours / p <= 4) ?? Math.ceil(jours / 4);
  const res: Jour[] = [];
  for (let j = f.de; ecartJours(j, f.a) >= 0; j = ajouterJours(j, pas)) res.push(j);
  return res;
}
