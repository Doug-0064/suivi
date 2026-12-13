import readXlsxFile from 'read-excel-file/universal';
import writeXlsxFile, { type Row } from 'write-excel-file/universal';
import type { DefOnglet, Lignes } from '../core/tableur';

/** Lecture et écriture de fichiers .xlsx, entièrement dans le téléphone (aucun appel réseau). */

export type Classeur = Map<string, Lignes>;

export async function lireClasseur(fichier: Blob | ArrayBuffer): Promise<Classeur> {
  let feuilles;
  try {
    feuilles = await readXlsxFile(fichier);
  } catch {
    throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx) lisible.");
  }
  return new Map(feuilles.map((f) => [f.sheet, f.data as Lignes]));
}

export interface FeuilleSortie {
  nom: string;
  entete: string[];
  lignes: (string | number | boolean | Date | null | undefined)[][];
  largeurs?: number[];
}

export async function ecrireClasseur(feuilles: FeuilleSortie[]): Promise<Blob> {
  return writeXlsxFile(
    feuilles.map((f) => ({
      sheet: f.nom,
      data: [
        f.entete.map((h) => ({ value: h, fontWeight: 'bold' as const })),
        ...f.lignes.map((l) => l.map((v) => (v === null || v === undefined ? null : { value: v }))),
      ] as Row[],
      columns: f.entete.map((h, i) => ({ width: f.largeurs?.[i] ?? Math.max(12, h.length + 4) })),
      dateFormat: 'dd/mm/yyyy',
    })),
  ).toBlob();
}

/** Modèle vide : un onglet « Lisez-moi » qui décrit chaque colonne, puis les onglets avec leurs seuls en-têtes. */
export function feuillesModele(titre: string, onglets: DefOnglet[]): FeuilleSortie[] {
  const lisezMoi: FeuilleSortie = {
    nom: 'Lisez-moi',
    entete: [titre, '', ''],
    largeurs: [24, 14, 90],
    lignes: [
      ["Modèle vide. Une fois rempli, enregistre-le sous un nom finissant par -prive.xlsx, et garde-le hors du dépôt.", null, null],
      ['Dates au format JJ/MM/AAAA. Virgule ou point décimal. Une ligne en erreur est signalée et ignorée, le reste s\'importe.', null, null],
      [null, null, null],
      ...onglets.flatMap((o) => [
        [`Onglet ${o.nom}`, null, null],
        ...o.colonnes.map((c) => [c.nom, c.obligatoire ? 'obligatoire' : 'facultatif', c.aide + (c.liste ? ` (${c.liste.join(', ')})` : '')]),
        [null, null, null],
      ]),
    ],
  };
  return [lisezMoi, ...onglets.map((o) => ({ nom: o.nom, entete: o.colonnes.map((c) => c.nom), lignes: [] }))];
}

/** Proposer un fichier au téléchargement. */
export function telecharger(blob: Blob, nom: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
