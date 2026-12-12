import { useState } from 'preact/hooks';
import { additionner, apportPour } from '../core/aliments';
import * as depot from '../data/depot';
import { REPAS, type LignePlat, type Plat, type Repas } from '../data/modele';
import { Champ, Feuille } from './commun';
import { kcal } from './format';
import { useLive } from './hooks';
import { Selecteur } from './selecteur';

export function Plats() {
  const d = useLive(async () => ({ plats: await depot.plats(), cat: await depot.catalogue() }), []);
  const [edition, setEdition] = useState<Partial<Plat> | null>(null);
  if (!d) return null;
  return (
    <>
      <button style={{ width: '100%', marginBottom: 12 }} onClick={() => setEdition({ nom: '', lignes: [] })}>Nouveau plat</button>
      <ul class="liste carte">
        {d.plats.length === 0 && <li class="doux">Aucun plat enregistré.</li>}
        {d.plats.map((p) => (
          <li><button class="choix" onClick={() => setEdition(p)}>{p.nom}</button></li>
        ))}
      </ul>
      {edition && <EditionPlat plat={edition} cat={d.cat} fermer={() => setEdition(null)} />}
    </>
  );
}

function EditionPlat(props: { plat: Partial<Plat>; cat: Awaited<ReturnType<typeof depot.catalogue>>; fermer: () => void }) {
  const [nom, setNom] = useState(props.plat.nom ?? '');
  const [lignes, setLignes] = useState<LignePlat[]>(props.plat.lignes ?? []);
  const [repas, setRepas] = useState<Repas | ''>(props.plat.repasHabituel ?? '');
  const [choix, setChoix] = useState(false);
  const total = additionner(lignes.map((l) => { const a = props.cat.get(l.alimentId); try { return a ? apportPour(l.quantite, l.type, a) : { kcal: 0, proteinesG: 0, lipidesG: 0, glucidesG: 0 }; } catch { return { kcal: 0, proteinesG: 0, lipidesG: 0, glucidesG: 0 }; } }));
  return (
    <Feuille titre={props.plat.id ? 'Modifier le plat' : 'Nouveau plat'} fermer={props.fermer}>
      <Champ libelle="Nom"><input value={nom} onInput={(e) => setNom((e.target as HTMLInputElement).value)} /></Champ>
      <Champ libelle="Repas habituel">
        <select value={repas} onChange={(e) => setRepas((e.target as HTMLSelectElement).value as Repas)}>
          <option value="">—</option>
          {REPAS.map((r) => <option value={r.id}>{r.libelle}</option>)}
        </select>
      </Champ>
      <ul class="liste">
        {lignes.map((l, i) => (
          <li class="entre">
            <span class="etire">{props.cat.get(l.alimentId)?.nom ?? '?'}</span>
            <span class="doux">{String(l.quantite).replace('.', ',')} {l.type}</span>
            <button class="danger" onClick={() => setLignes(lignes.filter((_, j) => j !== i))} aria-label="Retirer">✕</button>
          </li>
        ))}
      </ul>
      <p class="doux">Total : {kcal(total.kcal)} · P {Math.round(total.proteinesG)} · L {Math.round(total.lipidesG)} · G {Math.round(total.glucidesG)}</p>
      <button class="second" style={{ width: '100%', marginBottom: 10 }} onClick={() => setChoix(true)}>+ Ingrédient</button>
      <div class="grille2">
        {props.plat.id ? <button class="danger" onClick={async () => { await depot.supprimer('plats', props.plat.id!); props.fermer(); }}>Supprimer</button> : <span />}
        <button disabled={!nom.trim() || lignes.length === 0} onClick={async () => {
          await depot.enregistrerPlat({ ...(props.plat as Plat), nom: nom.trim(), lignes, repasHabituel: repas || undefined });
          props.fermer();
        }}>Enregistrer</button>
      </div>
      {choix && (
        <Selecteur titre="Ingrédient" fermer={() => setChoix(false)} valider={(c) => {
          if (c.genre === 'aliment') setLignes([...lignes, { alimentId: c.aliment.id, quantite: c.quantite, type: c.type }]);
          setChoix(false);
        }} />
      )}
    </Feuille>
  );
}
