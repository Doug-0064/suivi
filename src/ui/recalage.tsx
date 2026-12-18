import { deciderRecalage, recalages } from '../data/recalage';
import { dateCourte } from './format';
import { useLive } from './hooks';

/** Carte de l'écran Aujourd'hui quand un recalage attend une décision. */
export function CarteRecalage() {
  const r = useLive(async () => (await recalages()).find((x) => x.decision === 'en-attente'), []);
  if (!r) return null;
  return (
    <div class="carte">
      <h2>Recalage du facteur d'activité</h2>
      <p>{r.message}</p>
      <div class="grille2">
        <button class="second" onClick={() => deciderRecalage(r, false)}>Ignorer</button>
        <button onClick={() => deciderRecalage(r, true)}>Accepter</button>
      </div>
    </div>
  );
}

const DECISIONS = { 'en-attente': 'en attente', accepte: 'accepté', ignore: 'ignoré', 'sans-objet': 'sans changement' } as const;

export function HistoriqueRecalages() {
  const liste = useLive(() => recalages(), []);
  return (
    <div class="carte">
      <h2>Recalages du facteur d'activité</h2>
      {!liste?.length && <p class="doux">Le premier recalage a lieu après 3 semaines de pesées et de repas saisis, puis toutes les 3 semaines.</p>}
      <ul class="liste">
        {liste?.map((r) => (
          <li>
            <div class="entre"><strong>{dateCourte(r.date)}</strong><span class="puce">{DECISIONS[r.decision]}</span></div>
            <div class="doux">{r.message}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
