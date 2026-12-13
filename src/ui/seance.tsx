import { useState } from 'preact/hooks';
import type { Jour } from '../core/dates';
import { valeursRetenues, type StatutSeance } from '../core/journee';
import type { Coefficients } from '../core/reglages';
import { coutSeance, LIBELLES_SEANCE, type ContexteSeance, type TypeSeance, type ValeursSeance } from '../core/seances';
import * as depot from '../data/depot';
import type { Seance } from '../data/modele';
import { Champ, Feuille } from './commun';
import { kcal, nombre } from './format';

type Cle = keyof ValeursSeance;

/** Champs saisis à la main pour chaque type (section 3). */
const CHAMPS: Record<TypeSeance, { cle: Cle; libelle: string }[]> = {
  rando: [
    { cle: 'distanceKm', libelle: 'Distance (km)' },
    { cle: 'denivelePositifM', libelle: 'Dénivelé positif (m)' },
    { cle: 'dureeMin', libelle: 'Durée (min)' },
    { cle: 'poidsSacKg', libelle: 'Poids du sac (kg)' },
  ],
  velo: [
    { cle: 'vitesseKmh', libelle: 'Vitesse moyenne (km/h)' },
    { cle: 'dureeMin', libelle: 'Durée (min)' },
    { cle: 'denivelePositifM', libelle: 'Dénivelé positif (m)' },
    { cle: 'fcMoyenne', libelle: 'FC moyenne (bpm)' },
  ],
  ski: [
    { cle: 'denivelePositifM', libelle: 'Dénivelé positif (m)' },
    { cle: 'dureeMin', libelle: 'Durée (min)' },
    { cle: 'poidsSacKg', libelle: 'Poids du sac et du matériel (kg)' },
  ],
  renfo: [{ cle: 'dureeMin', libelle: 'Durée (min)' }],
  cardio: [{ cle: 'dureeMin', libelle: 'Durée (min)' }],
  hometrainer: [
    { cle: 'dureeMin', libelle: 'Durée (min)' },
    { cle: 'puissanceW', libelle: 'Puissance moyenne (W)' },
  ],
};

export function FormulaireSeance(props: {
  jour: Jour;
  seance?: Seance;
  /** « faite » ouvre la saisie des valeurs réelles, préremplie avec le prévu. */
  mode: 'prevue' | 'faite';
  ctx?: ContexteSeance;
  c: Coefficients;
  fermer: () => void;
}) {
  const s = props.seance;
  const [type, setType] = useState<TypeSeance>(s?.type ?? 'renfo');
  const initiales = props.mode === 'faite' ? { ...s?.prevu, ...s?.reel } : { ...s?.prevu };
  const [texte, setTexte] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initiales).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, String(v).replace('.', ',')])),
  );
  const [intervalles, setIntervalles] = useState(!!s?.prevu.intervalles);
  const [ressenti, setRessenti] = useState(s?.ressenti ? String(s.ressenti) : '');
  const [jour, setJour] = useState(s?.jour ?? props.jour);

  const valeurs: ValeursSeance = { intervalles };
  for (const ch of CHAMPS[type]) {
    const v = nombre(texte[ch.cle] ?? '');
    if (v !== undefined) (valeurs as Record<string, unknown>)[ch.cle] = v;
  }
  const cout = props.ctx ? coutSeance(type, valeurs, props.ctx, props.c) : undefined;

  async function enregistrer() {
    const statut: StatutSeance = props.mode === 'faite' ? 'faite' : (s?.statut ?? 'prevue');
    const prevu = props.mode === 'faite' && s ? s.prevu : valeurs;
    const reel = props.mode === 'faite' ? valeurs : s?.reel;
    const r = nombre(ressenti);
    const base = { jour, type, statut, prevu, reel, ressenti: r };
    const retenu = valeursRetenues(base);
    const coutKcal = retenu && props.ctx ? coutSeance(type, retenu, props.ctx, props.c).kcal : undefined;
    await depot.enregistrerSeance({ ...s, ...base, coutKcal });
    props.fermer();
  }

  return (
    <Feuille titre={props.mode === 'faite' ? 'Séance faite' : s ? 'Modifier la séance' : 'Ajouter une séance'} fermer={props.fermer}>
      {s?.nom && <p><strong>{s.nom}</strong>{s.objectif ? <span class="doux"> · {s.objectif}</span> : null}</p>}
      {props.mode !== 'faite' && s && (
        <Champ libelle="Date (pour déplacer la séance)">
          <input type="date" value={jour} onInput={(e) => setJour((e.target as HTMLInputElement).value || jour)} />
        </Champ>
      )}
      {props.mode !== 'faite' && (
        <Champ libelle="Type">
          <select value={type} onChange={(e) => setType((e.target as HTMLSelectElement).value as TypeSeance)}>
            {Object.entries(LIBELLES_SEANCE).map(([v, l]) => (
              <option value={v}>{l}</option>
            ))}
          </select>
        </Champ>
      )}
      <div class="grille2">
        {CHAMPS[type].map((ch) => (
          <Champ libelle={ch.libelle}>
            <input
              inputMode="decimal"
              value={texte[ch.cle] ?? ''}
              onInput={(e) => setTexte({ ...texte, [ch.cle]: (e.target as HTMLInputElement).value })}
            />
          </Champ>
        ))}
      </div>
      {type === 'cardio' && (
        <label class="ligne">
          <input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={intervalles} disabled={props.mode === 'faite'}
            onChange={(e) => setIntervalles((e.target as HTMLInputElement).checked)} />
          Avec intervalles
        </label>
      )}
      {props.mode === 'faite' && (
        <Champ libelle={`Ressenti (1 à 10)${s?.ressentiPrevu ? ` · prévu ${s.ressentiPrevu}` : ''}`}>
          <input inputMode="numeric" value={ressenti} onInput={(e) => setRessenti((e.target as HTMLInputElement).value)} />
        </Champ>
      )}
      {cout && (
        <p>
          Coût estimé : <strong>{kcal(cout.kcal)}</strong>
          {cout.controle?.alerte && (
            <span class="depasse">
              <br />
              Le contrôle physique donne {kcal(cout.controle.modelePhysiqueKcal)} : écart de {Math.round(cout.controle.ecart * 100)} %. Vérifie la FC et la vitesse.
            </span>
          )}
        </p>
      )}
      <button style={{ width: '100%' }} onClick={enregistrer}>Enregistrer</button>
    </Feuille>
  );
}
