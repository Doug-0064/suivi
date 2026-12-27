import { useState } from 'preact/hooks';
import { jourLocal } from '../core/dates';
import * as depot from '../data/depot';
import type { BilanJourEnr } from '../data/modele';
import { Champ } from './commun';
import { donneesDuJour } from './donnees';
import { dateLongue, kcal, nombre } from './format';
import { useLive } from './hooks';
import { BarresJour, CartesRepas, CarteSeances } from './jour';

export function Aujourdhui(props: {
  ouvrirPoids: () => void;
  rappelSauvegarde: boolean;
  ouvrirSauvegarde: () => void;
  /** Dimanche : la semaine suivante n'est pas encore préparée. */
  rappelSemaine?: boolean;
  preparerSemaine?: () => void;
  carteRecalage?: preact.ComponentChildren;
}) {
  const jour = jourLocal();
  const d = useLive(() => donneesDuJour(jour), [jour]);
  if (!d) return null;
  const b = d.bilan;
  if (!b || !d.profil) {
    return (
      <div class="carte">
        <h2>Première pesée</h2>
        <p>L'objectif du jour se calcule à partir du poids de tendance. Note une pesée pour commencer.</p>
        <button onClick={props.ouvrirPoids}>Noter une pesée</button>
      </div>
    );
  }
  const reste = b.restant.kcal;

  return (
    <>
      <h1 class="majuscule">{dateLongue(jour)}</h1>
      <div class="carte restant">
        <div class="doux">{reste >= 0 ? 'Il reste' : 'Dépassement'}</div>
        <div class={`grand ${reste < 0 ? 'depasse' : ''}`}>{Math.abs(Math.round(reste)).toLocaleString('fr-FR')}</div>
        <div class="doux">kcal{d.prevu.kcal > 0 ? `, dont ${kcal(d.prevu.kcal)} de repas prévus` : ''}</div>
        <BarresJour objectif={b.objectif} consomme={b.consomme} />
      </div>

      {props.rappelSemaine && props.preparerSemaine && (
        <div class="alerte entre">
          <span>Dimanche : les séances et les menus de la semaine prochaine peuvent être proposés.</span>
          <button class="discret" onClick={props.preparerSemaine}>Voir</button>
        </div>
      )}
      {props.rappelSauvegarde && (
        <div class="alerte entre">
          <span>Dimanche : pense à faire une sauvegarde.</span>
          <button class="discret" onClick={props.ouvrirSauvegarde}>Sauvegarder</button>
        </div>
      )}
      {props.carteRecalage}
      {b.deficit.serre && !d.alertes.some((a) => a.code === 'objectif-ambitieux') && (
        <div class="alerte">Objectif serré : le déficit est plafonné à {d.c.plafondDeficit} kcal par jour.</div>
      )}
      {d.alertes.map((a) => (
        <div class="alerte">{a.message}</div>
      ))}

      <CarteSeances d={d} modifiable titre="Activité du jour" />
      <CartesRepas d={d} modifiable />
      <p class="doux">En grisé : prévu, pas encore compté. Appuie sur le rond quand un aliment est mangé, ou sur « Mangé » pour tout le repas. Appuie sur un aliment pour changer sa quantité ou le remplacer.</p>

      <BilanDuJour jour={jour} b={d.bilanJour} />
    </>
  );
}

function Notes(props: { valeur?: number; changer: (v: number) => void; libelle: string }) {
  return (
    <div style={{ marginBottom: '10px' }}>
      <span class="doux">{props.libelle}</span>
      <div class="notes">
        {[1, 2, 3, 4, 5].map((n) => (
          <button class={props.valeur === n ? 'actif' : ''} onClick={() => props.changer(n)} aria-label={`${props.libelle} ${n} sur 5`}>{n}</button>
        ))}
      </div>
    </div>
  );
}

/** Bilan du jour, facultatif : il alimente les signes de fatigue du dimanche. */
function BilanDuJour(props: { jour: string; b?: BilanJourEnr }) {
  const [ouvert, setOuvert] = useState(false);
  const [fc, setFc] = useState('');
  const [lieu, setLieu] = useState('');
  const b = props.b;
  const maj = (champs: Partial<BilanJourEnr>) => depot.enregistrerBilanJour(props.jour, champs);
  const rempli = b && (b.sommeil || b.forme || b.douleur !== undefined || b.fcReveil);
  return (
    <div class="carte">
      <button class="choix entre" onClick={() => { setOuvert(!ouvert); setFc(b?.fcReveil ? String(b.fcReveil) : ''); setLieu(b?.localisation ?? ''); }}>
        <strong>Bilan du jour</strong>
        <span class="doux">
          {rempli ? [b!.sommeil && `sommeil ${b!.sommeil}/5`, b!.forme && `forme ${b!.forme}/5`, b!.fcReveil && `FC ${b!.fcReveil}`, b!.douleur && 'douleur'].filter(Boolean).join(' · ') : 'facultatif'} {ouvert ? '▴' : '▾'}
        </span>
      </button>
      {ouvert && (
        <div style={{ marginTop: '8px' }}>
          <Notes libelle="Sommeil" valeur={b?.sommeil} changer={(v) => maj({ sommeil: v })} />
          <Notes libelle="Forme" valeur={b?.forme} changer={(v) => maj({ forme: v })} />
          <Champ libelle="FC au réveil (bpm)">
            <input inputMode="numeric" value={fc} onInput={(e) => setFc((e.target as HTMLInputElement).value)} onBlur={() => maj({ fcReveil: nombre(fc) })} />
          </Champ>
          <div class="entre" style={{ marginBottom: '10px' }}>
            <span>Douleur articulaire</span>
            <div class="bascule">
              <button class={b?.douleur === false ? 'actif' : ''} onClick={() => maj({ douleur: false, localisation: undefined })}>Non</button>
              <button class={b?.douleur ? 'actif' : ''} onClick={() => maj({ douleur: true })}>Oui</button>
            </div>
          </div>
          {b?.douleur && (
            <Champ libelle="Où ?">
              <input value={lieu} placeholder="genou, cheville…" onInput={(e) => setLieu((e.target as HTMLInputElement).value)} onBlur={() => maj({ localisation: lieu || undefined })} />
            </Champ>
          )}
        </div>
      )}
    </div>
  );
}
