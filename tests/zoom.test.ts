import { describe, expect, it } from 'vitest';
import { decaler, fenetreAutour, graduationsDates, valeurA } from '../src/core/zoom';

describe('zoom du graphique du poids', () => {
  const debut = '2026-01-01', fin = '2026-06-30';
  it('centre la fenêtre sur la date touchée', () => {
    expect(fenetreAutour(debut, fin, '2026-03-15', 14)).toEqual({ de: '2026-03-08', a: '2026-03-22' });
  });
  it('reste dans la période aux deux bouts', () => {
    expect(fenetreAutour(debut, fin, '2026-01-03', 30)).toEqual({ de: '2026-01-01', a: '2026-01-31' });
    expect(fenetreAutour(debut, fin, '2026-06-29', 30)).toEqual({ de: '2026-05-31', a: '2026-06-30' });
  });
  it('« Tout » ou une période trop courte donne toute la période', () => {
    expect(fenetreAutour(debut, fin, '2026-03-15', 0)).toEqual({ de: debut, a: fin });
    expect(fenetreAutour('2026-01-01', '2026-01-10', '2026-01-05', 30)).toEqual({ de: '2026-01-01', a: '2026-01-10' });
  });
  it('les flèches déplacent d’une demi-fenêtre sans sortir de la période', () => {
    const f = fenetreAutour(debut, fin, '2026-03-15', 14);
    expect(decaler(f, 1, debut, fin)).toEqual({ de: '2026-03-15', a: '2026-03-29' });
    expect(decaler(f, -1, debut, fin)).toEqual({ de: '2026-03-01', a: '2026-03-15' });
    expect(decaler({ de: debut, a: '2026-01-15' }, -1, debut, fin)).toEqual({ de: debut, a: '2026-01-15' });
  });
  it('interpole une courbe à une date', () => {
    const c = [{ jour: '2026-01-01', v: 80 }, { jour: '2026-01-11', v: 78 }];
    expect(valeurA(c, '2026-01-06')).toBeCloseTo(79);
    expect(valeurA(c, '2025-12-31')).toBeUndefined();
    expect(valeurA(c, '2026-01-12')).toBeUndefined();
  });
  it('gradue les dates selon la largeur', () => {
    expect(graduationsDates({ de: '2026-03-01', a: '2026-03-15' })).toEqual(['2026-03-01', '2026-03-08', '2026-03-15']);
    expect(graduationsDates({ de: debut, a: fin }).length).toBeLessThanOrEqual(5);
  });
});
