import { useState } from 'preact/hooks';
import { demanderStockagePersistant, etatStockage } from '../data/db';
import { db } from '../data/depot';
import { exporter, lireSauvegarde, nomFichier, restaurer } from '../data/sauvegarde';
import { usePromesse } from './hooks';

export const CLE_DERNIERE_SAUVEGARDE = 'derniere-sauvegarde';

export function Sauvegarde() {
  const [n, setN] = useState(0);
  const etat = usePromesse(etatStockage, [n]);
  const [message, setMessage] = useState('');

  async function exporterFichier() {
    const s = await exporter(db);
    const blob = new Blob([JSON.stringify(s)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nomFichier();
    a.click();
    URL.revokeObjectURL(a.href);
    localStorage.setItem(CLE_DERNIERE_SAUVEGARDE, new Date().toISOString().slice(0, 10));
    setMessage('Sauvegarde exportée dans les téléchargements.');
  }

  async function importerFichier(f: File) {
    try {
      const bilan = await restaurer(db, lireSauvegarde(await f.text()));
      setMessage(`Restauration terminée : ${bilan.ajoutes} ajout(s), ${bilan.remplaces} mise(s) à jour, ${bilan.conserves} conservé(s).`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Fichier illisible.');
    }
  }

  return (
    <>
      <div class="carte">
        <h2>Sauvegarde</h2>
        <p class="doux">Un fichier daté qui contient tout. Garde-le en dehors du téléphone, par exemple sur ton ordinateur.</p>
        <button style={{ width: '100%' }} onClick={exporterFichier}>Exporter une sauvegarde</button>
      </div>
      <div class="carte">
        <h2>Restauration</h2>
        <p class="doux">Fusion : pour chaque enregistrement, la version la plus récente gagne. Rien n'est effacé.</p>
        <input type="file" accept="application/json,.json" onChange={(e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          if (f) importerFichier(f);
        }} />
      </div>
      {message && <div class="alerte">{message}</div>}
      <div class="carte">
        <h2>Stockage</h2>
        {etat && (
          <p>
            Stockage persistant : <strong>{etat.persistant ? 'activé' : 'non activé'}</strong>
            {etat.utiliseMo !== undefined && <><br /><span class="doux">{etat.utiliseMo.toFixed(1)} Mo utilisés</span></>}
          </p>
        )}
        {etat && !etat.persistant && (
          <button class="second" onClick={async () => { await demanderStockagePersistant(); setN(n + 1); }}>Demander le stockage persistant</button>
        )}
      </div>
    </>
  );
}
