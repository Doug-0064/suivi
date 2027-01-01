import type { ValeursSeance } from './seances';

/**
 * Paliers d'une séance de home trainer : « 3 × 8 min à 95 %, récupération 4 min à 55 % ».
 * Les intensités sont en % de la FTP, pour rester justes quand la FTP change.
 */
export interface Palier {
  nom?: string;
  dureeMin: number;
  pctFtp: number;
  /** Nombre de répétitions (1 si absent). */
  fois?: number;
  recupMin?: number;
  recupPctFtp?: number;
}

const nb = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

/** Étapes à plat, dans l'ordre : chaque répétition et chaque récupération. */
export function etapes(paliers: Palier[]): { dureeMin: number; pctFtp: number }[] {
  return paliers.flatMap((p) =>
    Array.from({ length: Math.max(1, p.fois ?? 1) }, () => [
      { dureeMin: p.dureeMin, pctFtp: p.pctFtp },
      ...(p.recupMin ? [{ dureeMin: p.recupMin, pctFtp: p.recupPctFtp ?? 50 }] : []),
    ]).flat(),
  );
}

export function dureePaliers(paliers: Palier[]): number {
  return etapes(paliers).reduce((t, e) => t + e.dureeMin, 0);
}

/** Intensité moyenne en % de la FTP, pondérée par la durée. */
export function pctMoyen(paliers: Palier[]): number {
  const d = dureePaliers(paliers);
  return d ? etapes(paliers).reduce((t, e) => t + e.dureeMin * e.pctFtp, 0) / d : 0;
}

/** Durée et puissance moyenne prévues, déduites des paliers (ou du % de FTP) quand elles manquent. */
export function valeursPrevues(v: ValeursSeance, s: { paliers?: Palier[]; pctFtp?: number }, ftpW?: number): ValeursSeance {
  const r = { ...v };
  if (s.paliers?.length) r.dureeMin ??= dureePaliers(s.paliers);
  const pct = s.paliers?.length ? pctMoyen(s.paliers) : s.pctFtp;
  if (pct && ftpW) r.puissanceW ??= Math.round((pct / 100) * ftpW);
  return r;
}

/** « 3 × 8 min à 95 % (190 W), récup 4 min à 55 % (110 W) » ; les watts seulement si la FTP est connue. */
export function decrirePalier(p: Palier, ftpW?: number): string {
  const i = (pct: number) => `${nb(pct)} %${ftpW ? ` (${Math.round((pct / 100) * ftpW)} W)` : ''}`;
  return (
    `${(p.fois ?? 1) > 1 ? `${p.fois} × ` : ''}${nb(p.dureeMin)} min à ${i(p.pctFtp)}` +
    (p.recupMin ? `, récup ${nb(p.recupMin)} min à ${i(p.recupPctFtp ?? 50)}` : '')
  );
}

/** Écriture relue à l'identique par `lirePaliers`, pour l'export Excel. */
export function ecrirePaliers(paliers: Palier[]): string {
  return paliers
    .map((p) => {
      const corps = `${nb(p.dureeMin)} min ${nb(p.pctFtp)} %${p.recupMin ? ` + ${nb(p.recupMin)} min ${nb(p.recupPctFtp ?? 50)} %` : ''}`;
      return `${p.nom ? `${p.nom} : ` : ''}${(p.fois ?? 1) > 1 ? `${p.fois} x ` : ''}${(p.fois ?? 1) > 1 || p.recupMin ? `(${corps})` : corps}`;
    })
    .join(' ; ');
}

const NB = '(\\d+(?:[.,]\\d+)?)';
const ETAPE = `${NB}\\s*(?:min|mn|')?\\s*(?:à|a|@)?\\s*${NB}\\s*%(?:\\s*(?:de\\s+)?ftp)?`;
const PALIER = new RegExp(`^(?:([^:]+?)\\s*:\\s*)?(?:(\\d+)\\s*[x×*]\\s*)?\\(?\\s*${ETAPE}\\s*(?:(?:\\+|/|,|et)?\\s*(?:r[ée]cup\\S*\\s*)?${ETAPE})?\\s*\\)?$`, 'i');

/**
 * Lit la colonne « paliers » du fichier : « Échauffement : 10 min 55 % ; 3 x (8 min 95 % + 4 min 55 %) ; 10 min 50 % ».
 * Renvoie le texte fautif si un palier n'est pas compris.
 */
export function lirePaliers(texte: string): { paliers: Palier[] } | { erreur: string } {
  const paliers: Palier[] = [];
  for (const brut of texte.split(/[;\n]/).map((x) => x.trim()).filter(Boolean)) {
    const m = brut.match(PALIER);
    if (!m) return { erreur: brut };
    const n = (s: string | undefined) => (s === undefined ? undefined : Number(s.replace(',', '.')));
    const p: Palier = { dureeMin: n(m[3])!, pctFtp: n(m[4])! };
    if (m[1]) p.nom = m[1].trim();
    if (m[2] && Number(m[2]) > 1) p.fois = Number(m[2]);
    if (m[5]) {
      p.recupMin = n(m[5]);
      p.recupPctFtp = n(m[6]);
    }
    if (!(p.dureeMin > 0) || !(p.pctFtp > 0) || p.pctFtp > 250 || (p.fois ?? 1) > 60) return { erreur: brut };
    paliers.push(p);
  }
  return { paliers };
}

/** Adapte les paliers à une nouvelle durée totale : le palier continu le plus long absorbe l'écart, sinon tout est réduit ou allongé. */
export function ajusterPaliers(paliers: Palier[], dureeMin: number): Palier[] {
  const total = dureePaliers(paliers);
  const ecart = dureeMin - total;
  if (!paliers.length || Math.abs(ecart) < 0.5) return paliers;
  const continus = paliers.filter((p) => (p.fois ?? 1) === 1 && !p.recupMin);
  const long = continus.reduce<Palier | undefined>((m, p) => (!m || p.dureeMin > m.dureeMin ? p : m), undefined);
  if (long && long.dureeMin >= total * 0.4 && long.dureeMin + ecart >= 5) return paliers.map((p) => (p === long ? { ...p, dureeMin: p.dureeMin + ecart } : p));
  const f = dureeMin / total;
  const demi = (v: number) => Math.max(0.5, Math.round(v * f * 2) / 2);
  return paliers.map((p) => ({ ...p, dureeMin: demi(p.dureeMin), ...(p.recupMin ? { recupMin: demi(p.recupMin) } : {}) }));
}

/** Plafonne l'intensité (semaine allégée, douleur). */
export function plafonnerPaliers(paliers: Palier[], pctMax: number): Palier[] {
  return paliers.map((p) => ({ ...p, pctFtp: Math.min(p.pctFtp, pctMax) }));
}
