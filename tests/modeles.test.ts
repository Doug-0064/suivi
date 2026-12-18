import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ONGLET_ALIMENTS } from '../src/core/import-aliments';
import { ONGLETS_PLAN } from '../src/core/import-plan';
import type { DefOnglet } from '../src/core/tableur';
import { ecrireClasseur, feuillesModele, lireClasseur } from '../src/data/excel';

/**
 * Modèles vides placés dans le dépôt (section 9). `npm run modeles` les régénère.
 * Le test vérifie qu'ils suivent le format lu par l'application et qu'ils ne contiennent aucune donnée.
 */
const MODELES: { fichier: string; titre: string; onglets: DefOnglet[] }[] = [
  { fichier: 'modeles/modele-plan.xlsx', titre: "Suivi — fichier personnel d'import du plan", onglets: ONGLETS_PLAN },
  { fichier: 'modeles/modele-aliments.xlsx', titre: "Suivi — import d'aliments", onglets: [ONGLET_ALIMENTS] },
];

describe('Modèles vides', () => {
  if (process.env.ECRIRE_MODELES) {
    it('régénère les modèles', async () => {
      mkdirSync('modeles', { recursive: true });
      for (const m of MODELES) writeFileSync(m.fichier, new Uint8Array(await (await ecrireClasseur(feuillesModele(m.titre, m.onglets))).arrayBuffer()));
    });
  }

  for (const m of MODELES) {
    it(`${m.fichier} suit le format de l'import et ne contient que les en-têtes`, async () => {
      expect(existsSync(m.fichier)).toBe(true);
      const c = await lireClasseur(new Uint8Array(readFileSync(m.fichier)).buffer);
      expect([...c.keys()]).toEqual(['Lisez-moi', ...m.onglets.map((o) => o.nom)]);
      for (const o of m.onglets) expect(c.get(o.nom)).toEqual([o.colonnes.map((x) => x.nom)]);
    });
  }
});
