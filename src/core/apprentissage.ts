import { ajouterJours, lundiDe, type Jour } from './dates';
import type { NomRepas } from './frigo';

/**
 * Apprentissage par score (section 7). Le score n'est pas stocké : il se recalcule à partir des menus
 * proposés et de ce qui a été réellement noté, donc une correction dans le journal corrige aussi le score.
 */
export interface LigneMangee {
  alimentId: string;
  grammes: number;
}

export interface MenuProposeVue {
  id: string;
  jour: Jour;
  repas: NomRepas;
  cle: string;
  lignes: LigneMangee[];
  /** Remplacé par une autre idée avant d'être mangé : compte comme un refus. */
  refuse?: boolean;
  /** Remplacé par une nouvelle génération : ne compte pas. */
  annule?: boolean;
}

export interface RepasNote {
  jour: Jour;
  repas: NomRepas;
  /** Lignes confirmées (mangées). */
  lignes: LigneMangee[];
  /** Lignes prévues encore présentes et non confirmées. */
  enAttente: number;
}

export type Issue = 'tel-quel' | 'modifie' | 'refuse';
export const POINTS: Record<Issue, number> = { 'tel-quel': 1, modifie: 0, refuse: -1 };
export const POINTS_SPONTANE = 2;
export const SCORE_MAX = 10;
export const REFUS_AVANT_MISE_DE_COTE = 3;

/** Clé d'un repas composé : ses aliments, sans les quantités. */
export function cleComposition(ids: string[]): string {
  return `compo:${[...new Set(ids)].sort().join('+')}`;
}

/** Issue d'une proposition, ou undefined tant que rien n'est noté. */
export function issueDe(p: MenuProposeVue, note: RepasNote | undefined): Issue | undefined {
  if (p.annule) return undefined;
  if (p.refuse) return 'refuse';
  const mange = note?.lignes ?? [];
  if (!mange.length) return note && note.enAttente === 0 ? 'refuse' : undefined;
  const prevu = new Map<string, number>();
  for (const l of p.lignes) prevu.set(l.alimentId, (prevu.get(l.alimentId) ?? 0) + l.grammes);
  const reel = new Map<string, number>();
  for (const l of mange) reel.set(l.alimentId, (reel.get(l.alimentId) ?? 0) + l.grammes);
  const communs = [...prevu.keys()].filter((id) => reel.has(id));
  if (!communs.length) return 'refuse';
  if (note!.enAttente === 0 && communs.length === prevu.size && reel.size === prevu.size && communs.every((id) => Math.abs(prevu.get(id)! - reel.get(id)!) <= 0.02 * prevu.get(id)! + 0.5)) return 'tel-quel';
  return 'modifie';
}

export interface ScoreMenu {
  cle: string;
  score: number;
  refusSuite: number;
  misDeCote: boolean;
  proposes: number;
  spontanes: number;
}

export interface EntreeScores {
  proposes: MenuProposeVue[];
  notes: RepasNote[];
  /** Clé d'un menu enregistré à partir de ses aliments, pour reconnaître un menu saisi à la main. */
  cleConnue?: (ids: string[]) => string | undefined;
  /** Choix de l'utilisateur : menu récupéré ou mis de côté à la main, à une date. */
  preferences?: { cle: string; ecarte: boolean; le: Jour }[];
}

const k = (j: Jour, r: string) => `${j}|${r}`;

export function scores(e: EntreeScores): Map<string, ScoreMenu> {
  const notes = new Map(e.notes.map((n) => [k(n.jour, n.repas), n]));
  const pref = new Map((e.preferences ?? []).map((p) => [p.cle, p]));
  const res = new Map<string, ScoreMenu>();
  const de = (cle: string) => {
    if (!res.has(cle)) res.set(cle, { cle, score: 0, refusSuite: 0, misDeCote: false, proposes: 0, spontanes: 0 });
    return res.get(cle)!;
  };
  const avecProposition = new Set(e.proposes.filter((p) => !p.annule).map((p) => k(p.jour, p.repas)));
  for (const p of [...e.proposes].sort((a, b) => a.jour.localeCompare(b.jour))) {
    // Une autre proposition a pu remplacer celle-ci le même jour : seule la dernière se compare aux notes.
    const i = issueDe(p, notes.get(k(p.jour, p.repas)));
    if (!i) continue;
    const s = de(p.cle);
    s.proposes++;
    s.score += POINTS[i];
    if (i === 'refuse' && !(pref.get(p.cle) && p.jour <= pref.get(p.cle)!.le)) s.refusSuite++;
    else if (i !== 'refuse') s.refusSuite = 0;
  }
  for (const n of e.notes) {
    const ids = [...new Set(n.lignes.map((l) => l.alimentId))];
    if (ids.length < 2 || avecProposition.has(k(n.jour, n.repas))) continue;
    const s = de(e.cleConnue?.(ids) ?? cleComposition(ids));
    s.score += POINTS_SPONTANE;
    s.spontanes++;
  }
  for (const p of pref.values()) de(p.cle);
  for (const s of res.values()) {
    s.score = Math.min(SCORE_MAX, s.score);
    s.misDeCote = pref.get(s.cle)?.ecarte ? true : s.refusSuite >= REFUS_AVANT_MISE_DE_COTE;
  }
  return res;
}

/** Part des repas mangés tels que proposés, par semaine (seules les propositions tranchées comptent). */
export function partTelQuel(proposes: MenuProposeVue[], notes: RepasNote[], lundi: Jour, semaines = 8): { lundi: Jour; total: number; telsQuels: number }[] {
  const parRepas = new Map(notes.map((n) => [k(n.jour, n.repas), n]));
  const res = Array.from({ length: semaines }, (_, i) => ({ lundi: ajouterJours(lundi, -7 * (semaines - 1 - i)), total: 0, telsQuels: 0 }));
  for (const p of proposes) {
    const i = issueDe(p, parRepas.get(k(p.jour, p.repas)));
    const s = res.find((x) => x.lundi === lundiDe(p.jour));
    if (!i || !s) continue;
    s.total++;
    if (i === 'tel-quel') s.telsQuels++;
  }
  return res.filter((s) => s.total > 0);
}
