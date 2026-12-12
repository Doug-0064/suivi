import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Garde-fou de la section 2 : aucun fichier personnel dans le projet.
const IGNORES = new Set(['node_modules', 'dist', '.git']);
function fichiers(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    if (IGNORES.has(n)) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? fichiers(p) : [p];
  });
}
const tous = fichiers('.');

describe('Confidentialité du dépôt', () => {
  it('aucun fichier « -prive » dans le projet', () => {
    expect(tous.filter((f) => /-prive\./i.test(f))).toEqual([]);
  });

  it('aucun fichier Excel hors des modèles vides', () => {
    expect(tous.filter((f) => f.endsWith('.xlsx') && !f.startsWith('modeles/'))).toEqual([]);
  });

  it('.gitignore exclut les fichiers « -prive »', () => {
    expect(readFileSync('.gitignore', 'utf8')).toContain('*-prive.*');
  });
});
