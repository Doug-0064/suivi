import type { Base } from './db';
import { TABLES, type Enregistrement, type NomTable } from './modele';

export const FORMAT = 'suivi-sauvegarde';
/** 2 : tables V2 ; 3 : tables V3. Une sauvegarde de version 1 ou 2 reste lisible (tables absentes = vides). */
export const VERSION = 3;

export interface Sauvegarde {
  format: typeof FORMAT;
  version: number;
  exporteLe: string;
  tables: Record<NomTable, Enregistrement[]>;
}

/** Export complet : tous les enregistrements, y compris les suppressions (pour la fusion). */
export async function exporter(db: Base): Promise<Sauvegarde> {
  const tables = {} as Record<NomTable, Enregistrement[]>;
  for (const t of TABLES) {
    tables[t] = (await db.table(t).toArray()).sort((a, b) => a.id.localeCompare(b.id));
  }
  return { format: FORMAT, version: VERSION, exporteLe: new Date().toISOString(), tables };
}

export function nomFichier(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `suivi-sauvegarde-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

export function lireSauvegarde(texte: string): Sauvegarde {
  const s = JSON.parse(texte);
  if (s?.format !== FORMAT || typeof s.version !== 'number' || typeof s.tables !== 'object') {
    throw new Error("Ce fichier n'est pas une sauvegarde de l'application.");
  }
  if (s.version > VERSION) throw new Error('Sauvegarde créée par une version plus récente de l\'application.');
  return s as Sauvegarde;
}

export interface BilanFusion {
  ajoutes: number;
  remplaces: number;
  conserves: number;
}

/** Fusion par identifiant : la version la plus récente (modifieLe) de chaque enregistrement gagne. */
export async function restaurer(db: Base, s: Sauvegarde): Promise<BilanFusion> {
  const bilan: BilanFusion = { ajoutes: 0, remplaces: 0, conserves: 0 };
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      const entrants = s.tables[t] ?? [];
      const table = db.table<Enregistrement, string>(t);
      const existants = new Map((await table.bulkGet(entrants.map((e) => e.id))).filter(Boolean).map((e) => [e!.id, e!]));
      const aEcrire: Enregistrement[] = [];
      for (const e of entrants) {
        const local = existants.get(e.id);
        if (!local) {
          bilan.ajoutes++;
          aEcrire.push(e);
        } else if (e.modifieLe > local.modifieLe) {
          bilan.remplaces++;
          aEcrire.push(e);
        } else bilan.conserves++;
      }
      await table.bulkPut(aEcrire);
    }
  });
  return bilan;
}
