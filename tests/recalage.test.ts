import { describe, expect, it } from 'vitest';
import { ajouterJours } from '../src/core/dates';
import { calculerRecalage, recalageDu, type JourRecalage } from '../src/core/recalage';
import { C } from './profil-fictif';

// Profil fictif : MB de 1 780 kcal (90 kg, 180 cm, 50 ans), sans séance.
const jours = (apports: (number | undefined)[]): JourRecalage[] =>
  apports.map((a, i) => ({ jour: ajouterJours('2026-03-02', i), apportsKcal: a, objectifKcal: 2100, mbKcal: 1780, seancesKcal: 0 }));
const vingtEtUn = (a: number | undefined) => jours(Array(21).fill(a));

describe('Recalage du facteur d\'activité (section 5)', () => {
  it('écart de plus d\'1 kg : propose le facteur qui colle à la réalité', () => {
    // Facteur 1,5 : prévu (21 × 2 100 − 1,5 × 21 × 1 780) / 7 700 = −1,55 kg ; réel −0,34 kg.
    const r = calculerRecalage(vingtEtUn(2100), 88, 88 - 0.341, { ...C, facteurActivite: 1.5 });
    expect(r.statut).toBe('proposition');
    if (r.statut !== 'proposition') return;
    expect(r.variationPrevueKg).toBeCloseTo((21 * 2100 - 1.5 * 21 * 1780) / 7700);
    expect(r.facteurPropose).toBe(1.25);
    expect(r.borne).toBe(false);
    expect(r.message).toMatch(/tu dépenses moins qu'estimé/);
  });

  it('avec le facteur proposé, la prévision retombe sur la variation réelle', () => {
    const r = calculerRecalage(vingtEtUn(2100), 88, 88 - 0.341, { ...C, facteurActivite: 1.5 });
    if (r.statut !== 'proposition') throw new Error();
    const apres = calculerRecalage(vingtEtUn(2100), 88, 88 - 0.341, { ...C, facteurActivite: r.facteurPropose });
    expect(apres.statut).toBe('conforme');
    if (apres.statut === 'conforme') expect(Math.abs(apres.variationPrevueKg - apres.variationReelleKg)).toBeLessThan(0.05);
  });

  it('écart d\'1 kg ou moins : pas de proposition', () => {
    expect(calculerRecalage(vingtEtUn(2100), 88, 88 - 0.6, C).statut).toBe('conforme');
  });

  it('le facteur proposé reste entre 1,2 et 1,5', () => {
    const haut = calculerRecalage(vingtEtUn(2100), 88, 86, C);
    const bas = calculerRecalage(vingtEtUn(2100), 88, 89, C);
    expect(haut).toMatchObject({ statut: 'proposition', facteurPropose: 1.5, borne: true });
    expect(bas).toMatchObject({ statut: 'proposition', facteurPropose: 1.2, borne: true });
  });

  it('moins de 18 jours saisis sur 21 : pas de recalage, le dernier facteur est conservé', () => {
    const r = calculerRecalage(jours([...Array(17).fill(2100), ...Array(4).fill(undefined)]), 88, 86, C);
    expect(r).toMatchObject({ statut: 'insuffisant', joursSaisis: 17 });
    expect(r.message).toMatch(/reste celui du dernier recalage/);
  });

  it('les jours non saisis (3 au plus) sont comptés à leur objectif, et c\'est dit', () => {
    const r = calculerRecalage(jours([...Array(18).fill(2100), ...Array(3).fill(undefined)]), 88, 88 - 0.6, C);
    expect(r).toMatchObject({ statut: 'conforme', joursSaisis: 18 });
    expect(r.message).toMatch(/3 jour\(s\) sans saisie compté\(s\) à leur objectif/);
  });

  it('toutes les trois semaines, et pas avant 21 jours de données', () => {
    expect(recalageDu('2026-03-23', undefined, '2026-03-02')).toBe(true);
    expect(recalageDu('2026-03-20', undefined, '2026-03-02')).toBe(false);
    expect(recalageDu('2026-04-10', '2026-03-23', '2026-03-02')).toBe(false);
    expect(recalageDu('2026-04-13', '2026-03-23', '2026-03-02')).toBe(true);
  });
});
