import { useState } from 'preact/hooks';
import { additionner } from '../core/aliments';
import { ajouterJours, jourLocal, type Jour } from '../core/dates';
import * as depot from '../data/depot';
import { REPAS, type EntreeRepas, type Repas } from '../data/modele';
import { Feuille, LigneGlissante } from './commun';
import { donneesDuJour } from './donnees';
import { dateLongue, kcal, nombre } from './format';
import { useLive } from './hooks';
import { Selecteur } from './selecteur';

export function Journal() {
  const [jour, setJour] = useState<Jour>(jourLocal());
  const d = useLive(() => donneesDuJour(jour), [jour]);
  const [ajout, setAjout] = useState<Repas | null>(null);
  const [edition, setEdition] = useState<EntreeRepas | null>(null);
  const [copie, setCopie] = useState<Repas | null>(null);
  if (!d) return null;

  const nomEntree = (e: EntreeRepas) =>
    e.alimentId ? d.cat.get(e.alimentId)?.nom ?? 'Aliment inconnu' : `🍽 ${d.plats.get(e.platId!)?.nom ?? 'Plat supprimé'}`;
  const qteEntree = (e: EntreeRepas) => {
    if (e.platId) return `× ${String(e.quantite).replace('.', ',')}`;
    const a = d.cat.get(e.alimentId!);
    return e.type === 'u' ? `${String(e.quantite).replace('.', ',')} ${a?.libelleUnite ?? 'u'}` : `${e.quantite} g`;
  };

  return (
    <>
      <div class="entre">
        <button class="discret" onClick={() => setJour(ajouterJours(jour, -1))} aria-label="Jour précédent">‹</button>
        <h1 class="majuscule" style={{ margin: 0 }}>{jour === jourLocal() ? "Aujourd'hui" : dateLongue(jour)}</h1>
        <button class="discret" onClick={() => setJour(ajouterJours(jour, 1))} aria-label="Jour suivant">›</button>
      </div>
      {d.bilan && (
        <p class="doux" style={{ textAlign: 'center' }}>
          {kcal(d.bilan.consomme.kcal)} sur {kcal(d.bilan.objectif.kcal)} · P {Math.round(d.bilan.consomme.proteinesG)} · L {Math.round(d.bilan.consomme.lipidesG)} · G {Math.round(d.bilan.consomme.glucidesG)}
        </p>
      )}
      {REPAS.map((r) => {
        const lignes = d.entrees.filter((e) => e.repas === r.id);
        const total = additionner(lignes.filter(depot.estConfirmee).map((e) => depot.apportEntree(e, d.cat, d.plats)));
        const prevues = lignes.some((e) => e.confirme === false);
        return (
          <div class="carte">
            <div class="entre">
              <h2>{r.libelle} <span class="doux">{lignes.length ? kcal(total.kcal) : ''}</span></h2>
              <div class="ligne">
                {prevues && <button class="second" onClick={() => depot.confirmerRepas(jour, r.id)}>Mangé</button>}
                <button class="discret" onClick={() => setCopie(r.id)} aria-label="Copier d'un autre jour">⧉</button>
                <button onClick={() => setAjout(r.id)} aria-label={`Ajouter au ${r.libelle}`}>+</button>
              </div>
            </div>
            <ul class="liste">
              {lignes.map((e) => (
                <LigneGlissante supprimer={() => depot.supprimer('entrees', e.id)}>
                  <button class={`choix entre ${e.confirme === false ? 'prevu' : ''}`} onClick={() => setEdition(e)}>
                    <span class="etire">{nomEntree(e)}</span>
                    <span class="doux">{qteEntree(e)} · {Math.round(depot.apportEntree(e, d.cat, d.plats).kcal)}</span>
                  </button>
                </LigneGlissante>
              ))}
            </ul>
          </div>
        );
      })}
      <p class="doux">Fais glisser une ligne vers la gauche pour la supprimer.</p>

      {ajout && (
        <Selecteur titre={`Ajouter au ${REPAS.find((r) => r.id === ajout)!.libelle.toLowerCase()}`} avecPlats fermer={() => setAjout(null)}
          valider={async (c) => {
            await depot.ajouterEntree(c.genre === 'aliment'
              ? { jour, repas: ajout, alimentId: c.aliment.id, quantite: c.quantite, type: c.type, origine: 'ajoute' }
              : { jour, repas: ajout, platId: c.plat.id, quantite: c.quantite, type: 'u', origine: 'ajoute' });
            setAjout(null);
          }} />
      )}
      {edition && <EditionEntree e={edition} nom={nomEntree(edition)} fermer={() => setEdition(null)} />}
      {copie && <CopieRepas jour={jour} repas={copie} fermer={() => setCopie(null)} />}
    </>
  );
}

export function EditionEntree(props: { e: EntreeRepas; nom: string; fermer: () => void }) {
  const [qte, setQte] = useState(String(props.e.quantite).replace('.', ','));
  const q = nombre(qte);
  return (
    <Feuille titre={props.nom} fermer={props.fermer}>
      <label>
        <span>{props.e.platId ? 'Échelle (1 = recette)' : props.e.type === 'u' ? 'Quantité (unités)' : 'Quantité (g)'}</span>
        <input inputMode="decimal" autoFocus value={qte} onInput={(ev) => setQte((ev.target as HTMLInputElement).value)} />
      </label>
      <div class="grille2">
        <button class="danger" onClick={async () => { await depot.supprimer('entrees', props.e.id); props.fermer(); }}>Supprimer</button>
        <button disabled={q === undefined || q <= 0} onClick={async () => {
          await depot.mettreAJour('entrees', { ...props.e, quantite: q!, origine: props.e.origine === 'prevu' ? 'modifie' : props.e.origine });
          props.fermer();
        }}>Enregistrer</button>
      </div>
    </Feuille>
  );
}

function CopieRepas(props: { jour: Jour; repas: Repas; fermer: () => void }) {
  const [source, setSource] = useState(ajouterJours(props.jour, -1));
  const [repasSource, setRepasSource] = useState<Repas>(props.repas);
  const lignes = useLive(async () => (await depot.entreesDuJour(source)).filter((e) => e.repas === repasSource && depot.estConfirmee(e)), [source, repasSource]);
  return (
    <Feuille titre="Copier un repas" fermer={props.fermer}>
      <div class="grille2">
        <label><span>Jour</span><input type="date" value={source} onInput={(e) => setSource((e.target as HTMLInputElement).value)} /></label>
        <label><span>Repas</span>
          <select value={repasSource} onChange={(e) => setRepasSource((e.target as HTMLSelectElement).value as Repas)}>
            {REPAS.map((r) => <option value={r.id}>{r.libelle}</option>)}
          </select>
        </label>
      </div>
      <p class="doux">{lignes?.length ?? 0} ligne(s) à copier.</p>
      <button style={{ width: '100%' }} disabled={!lignes?.length} onClick={async () => {
        for (const e of lignes!) {
          await depot.ajouterEntree({ jour: props.jour, repas: props.repas, alimentId: e.alimentId, platId: e.platId, quantite: e.quantite, type: e.type, origine: 'ajoute' });
        }
        props.fermer();
      }}>Copier</button>
    </Feuille>
  );
}
