import { describe, expect, it } from 'vitest';
import { feuillesResultats } from '../src/core/export-resultats';
import { ecrireClasseur, lireClasseur } from '../src/data/excel';
import { C } from './profil-fictif';

describe('Export des résultats', () => {
  it('prévu, plan et réel côte à côte ; le fichier se relit', async () => {
    const f = feuillesResultats({
      seances: [
        { jour: '2026-03-07', type: 'velo', statut: 'faite', travail: 'endurance', nom: 'Gravel', prevu: { dureeMin: 90 }, reel: { dureeMin: 150, fcMoyenne: 128 }, ressenti: 4, ressentiPrevu: 4, raison: 'test' },
        { jour: '2026-03-05', type: 'renfo', statut: 'annulee', prevu: { dureeMin: 45 } },
      ],
      planParJour: new Map([['2026-03-07|velo', { dureeMin: 75 }]]),
      bilans: [{ jour: '2026-03-06', sommeil: 3, douleur: false }],
      pesees: [{ dateHeure: '2026-03-02T07:00', poidsKg: 90 }, { dateHeure: '2026-03-09T07:00', poidsKg: 89 }],
      semaines: [{ debut: '2026-03-02', charge: 'dure', signaux: [], raisons: ['r'] }],
      objectifs: [],
      c: C,
    });
    const s = f.find((x) => x.nom === 'Seances')!;
    expect(s.lignes[0].slice(0, 6)).toEqual(['05/03/2026', 'renfo', null, null, null, 'annulée']);
    const gravel = Object.fromEntries(s.entete.map((h, i) => [h, s.lignes[1][i]]));
    expect(gravel).toMatchObject({ duree_plan_min: 75, duree_prevue_min: 90, duree_reelle_min: 150, fc_moyenne: 128, raison_ajustement: 'test' });
    expect(f.find((x) => x.nom === 'Poids')!.lignes).toHaveLength(2);
    const c = await lireClasseur(await (await ecrireClasseur(f)).arrayBuffer());
    expect([...c.keys()]).toEqual(['Seances', 'Semaines', 'Bilans', 'Poids', 'Objectifs sportifs']);
  });
});
