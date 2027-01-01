import { useState } from 'preact/hooks';
import type { Jour } from '../core/dates';
import { valeursRetenues, type StatutSeance } from '../core/journee';
import type { Coefficients } from '../core/reglages';
import { decrirePalier, dureePaliers, pctMoyen, valeursPrevues, type Palier } from '../core/paliers';
import { coutSeance, LIBELLES_SEANCE, sansDuree, type ContexteSeance, type TypeSeance, type ValeursSeance } from '../core/seances';
import type { Seance } from '../data/modele';
import { garderSeance } from '../data/seances-plan';
import { Champ, Feuille } from './commun';
import { kcal, nombre } from './format';
import { duree } from './resume';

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

/** Une ligne de l'éditeur de paliers, en texte tant qu'on saisit. */
type LignePalier = Record<'nom' | 'fois' | 'dureeMin' | 'pctFtp' | 'recupMin' | 'recupPctFtp', string>;
const versLigne = (p: Palier): LignePalier => {
  const t = (v?: number) => (v === undefined ? '' : String(v).replace('.', ','));
  return { nom: p.nom ?? '', fois: t(p.fois ?? 1), dureeMin: t(p.dureeMin), pctFtp: t(p.pctFtp), recupMin: t(p.recupMin), recupPctFtp: t(p.recupPctFtp) };
};
function lireLigne(l: LignePalier): Palier | undefined {
  const dureeMin = nombre(l.dureeMin), pctFtp = nombre(l.pctFtp);
  if (!dureeMin || dureeMin <= 0 || !pctFtp || pctFtp <= 0 || pctFtp > 250) return undefined;
  const fois = Math.min(60, Math.max(1, Math.round(nombre(l.fois) ?? 1)));
  const recupMin = nombre(l.recupMin);
  return {
    ...(l.nom.trim() ? { nom: l.nom.trim() } : {}), dureeMin, pctFtp, ...(fois > 1 ? { fois } : {}),
    ...(recupMin && recupMin > 0 ? { recupMin, recupPctFtp: nombre(l.recupPctFtp) ?? 50 } : {}),
  };
}

/** Paliers d'une séance de home trainer : durée, intensité, répétitions et récupération. */
function EditeurPaliers(props: { lignes: LignePalier[]; changer: (l: LignePalier[]) => void; ftpW?: number }) {
  const maj = (i: number, champ: keyof LignePalier) => (e: Event) => props.changer(props.lignes.map((l, j) => (j === i ? { ...l, [champ]: (e.target as HTMLInputElement).value } : l)));
  const champ = (i: number, c: keyof LignePalier, libelle: string) => (
    <label><span>{libelle}</span><input inputMode={c === 'nom' ? 'text' : 'decimal'} value={props.lignes[i][c]} onInput={maj(i, c)} /></label>
  );
  return (
    <div style={{ marginBottom: '10px' }}>
      <p class="doux groupe">Paliers</p>
      {props.lignes.map((l, i) => {
        const p = lireLigne(l);
        return (
          <div class="palier" key={i}>
            <div class="entre">
              <strong>Palier {i + 1}</strong>
              <button type="button" class="danger icone" aria-label={`Retirer le palier ${i + 1}`} onClick={() => props.changer(props.lignes.filter((_, j) => j !== i))}>✕</button>
            </div>
            {champ(i, 'nom', 'Nom (facultatif)')}
            <div class="grille3">
              {champ(i, 'fois', 'Répétitions')}
              {champ(i, 'dureeMin', 'Durée (min)')}
              {champ(i, 'pctFtp', '% FTP')}
            </div>
            <div class="grille2">
              {champ(i, 'recupMin', 'Récup (min)')}
              {champ(i, 'recupPctFtp', 'Récup (% FTP)')}
            </div>
            <div class={p ? 'doux' : 'depasse'}>{p ? decrirePalier(p, props.ftpW) : 'Indique une durée et un % de FTP.'}</div>
          </div>
        );
      })}
      <button type="button" class="second large" onClick={() => props.changer([...props.lignes, versLigne({ dureeMin: 10, pctFtp: props.lignes.length ? 90 : 55 })])}>+ Palier</button>
    </div>
  );
}

export function FormulaireSeance(props: {
  jour: Jour;
  seance?: Seance;
  /** « faite » ouvre la saisie des valeurs réelles, préremplie avec le prévu. */
  mode: 'prevue' | 'faite';
  ctx?: ContexteSeance;
  c: Coefficients;
  ftpW?: number;
  /** Affiche la case « Activité intense » (onglet Activité). */
  avecIntensite?: boolean;
  /** `enregistree` : vrai après un enregistrement, faux si on ferme sans rien changer. */
  fermer: (enregistree?: boolean) => void;
}) {
  const s = props.seance;
  const nouvelle = !s;
  const [type, setType] = useState<TypeSeance>(s?.type ?? 'renfo');
  const initiales = props.mode === 'faite' ? { ...s?.prevu, ...s?.reel } : { ...s?.prevu };
  const [texte, setTexte] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(initiales).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, String(v).replace('.', ',')])),
  );
  const [intervalles, setIntervalles] = useState(!!s?.prevu.intervalles);
  const [ressenti, setRessenti] = useState(s?.ressenti ? String(s.ressenti) : '');
  const [dure, setDure] = useState(!!s?.dure);
  const [jour, setJour] = useState(s?.jour ?? props.jour);
  const [nom, setNom] = useState(s?.nom ?? '');
  const [objectif, setObjectif] = useState(s?.objectif ?? '');
  const [detail, setDetail] = useState(s?.detail ?? '');
  const [lignes, setLignes] = useState<LignePalier[]>((s?.paliers ?? []).map(versLigne));
  const prevoir = props.mode === 'prevue';
  const paliers = prevoir && type === 'hometrainer' ? lignes.map(lireLigne) : [];
  const paliersLus = paliers.filter((p): p is Palier => !!p);
  const paliersFaux = paliers.length !== paliersLus.length;

  const valeurs: ValeursSeance = { intervalles };
  for (const ch of CHAMPS[type]) {
    const v = nombre(texte[ch.cle] ?? '');
    if (v !== undefined) (valeurs as Record<string, unknown>)[ch.cle] = v;
  }
  // Les paliers donnent la durée et la puissance moyenne ; la puissance suit la FTP, elle n'est donc pas figée.
  if (paliersLus.length) {
    valeurs.dureeMin = dureePaliers(paliersLus);
    delete valeurs.puissanceW;
  }
  const pourCout = prevoir ? valeursPrevues(valeurs, { paliers: paliersLus, pctFtp: s?.pctFtp }, props.ftpW) : valeurs;
  const indices = { nom, objectif, dure, travail: s?.travail, ...(type === 'hometrainer' ? { pctFtp: s?.pctFtp, paliers: prevoir ? paliersLus : s?.paliers } : {}) };
  const cout = props.ctx ? coutSeance(type, pourCout, props.ctx, props.c, indices) : undefined;

  async function enregistrer() {
    const statut: StatutSeance = props.mode === 'faite' ? 'faite' : (s?.statut ?? 'prevue');
    const prevu = props.mode === 'faite' && s ? s.prevu : valeurs;
    const reel = props.mode === 'faite' ? valeurs : s?.reel;
    const r = nombre(ressenti);
    const base = { jour, type, statut, prevu, reel, ressenti: r };
    const retenu = statut === 'faite' ? valeursRetenues(base) : pourCout;
    const coutKcal = retenu && props.ctx ? coutSeance(type, retenu, props.ctx, props.c, indices).kcal : undefined;
    const textes = prevoir || nouvelle ? { nom: nom.trim() || undefined, objectif: objectif.trim() || undefined, detail: detail.trim() || undefined } : {};
    const garde = type === 'hometrainer' ? { paliers: prevoir ? (paliersLus.length ? paliersLus : undefined) : s?.paliers } : { paliers: undefined, pctFtp: undefined };
    await garderSeance({ ...s, ...base, ...textes, ...garde, ...(props.avecIntensite ? { dure } : {}), coutKcal });
    props.fermer(true);
  }

  return (
    <Feuille titre={props.mode === 'faite' ? 'Séance faite' : s ? 'Modifier la séance' : 'Ajouter une séance'} fermer={() => props.fermer(false)}>
      {!prevoir && s?.nom && <p><strong>{s.nom}</strong>{s.objectif ? <span class="doux"> · {s.objectif}</span> : null}</p>}
      {props.mode !== 'faite' && s && (
        <Champ libelle="Date (pour déplacer la séance)">
          <input type="date" value={jour} onInput={(e) => setJour((e.target as HTMLInputElement).value || jour)} />
        </Champ>
      )}
      {(prevoir || nouvelle) && (
        <Champ libelle="Nom (facultatif)"><input value={nom} placeholder={LIBELLES_SEANCE[type]} onInput={(e) => setNom((e.target as HTMLInputElement).value)} /></Champ>
      )}
      {(prevoir || nouvelle) && (
        <Champ libelle="Type">
          <select value={type} onChange={(e) => setType((e.target as HTMLSelectElement).value as TypeSeance)}>
            {Object.entries(LIBELLES_SEANCE).map(([v, l]) => (
              <option value={v}>{l}</option>
            ))}
          </select>
        </Champ>
      )}
      {prevoir && type === 'hometrainer' && <EditeurPaliers lignes={lignes} changer={setLignes} ftpW={props.ftpW} />}
      {paliersLus.length > 0 && (
        <p>Durée totale : <strong>{duree(dureePaliers(paliersLus))}</strong> · intensité moyenne {Math.round(pctMoyen(paliersLus))} % FTP{pourCout.puissanceW ? ` (${pourCout.puissanceW} W)` : ''}</p>
      )}
      <div class="grille2">
        {(paliersLus.length ? [] : CHAMPS[type]).map((ch) => (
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
          <input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={intervalles} disabled={!prevoir && !nouvelle}
            onChange={(e) => setIntervalles((e.target as HTMLInputElement).checked)} />
          Avec intervalles
        </label>
      )}
      {prevoir && (
        <>
          <Champ libelle="Objectif de la séance (facultatif)"><input value={objectif} onInput={(e) => setObjectif((e.target as HTMLInputElement).value)} /></Champ>
          <Champ libelle="Détail (exercices, consignes, matériel…)"><textarea rows={3} value={detail} onInput={(e) => setDetail((e.target as HTMLTextAreaElement).value)} /></Champ>
        </>
      )}
      {props.mode === 'faite' && (
        <Champ libelle={`Ressenti (1 à 10)${s?.ressentiPrevu ? ` · prévu ${s.ressentiPrevu}` : ''}`}>
          <input inputMode="numeric" value={ressenti} onInput={(e) => setRessenti((e.target as HTMLInputElement).value)} />
        </Champ>
      )}
      {props.avecIntensite && (
        <label class="case"><input type="checkbox" checked={dure} onChange={() => setDure(!dure)} /><span class="etire">Activité intense : plus de protéines ce jour-là</span></label>
      )}
      {cout && (
        <p>
          Coût estimé : <strong>{kcal(cout.kcal)}</strong>
          {cout.estime && <span class="doux"> (valeur supposée : pour être précis, indique {cout.estime})</span>}
          {sansDuree(type, pourCout, indices) && <span class="depasse"><br />Indique au moins la durée, sinon la séance compte 0 kcal.</span>}
          {cout.controle?.alerte && (
            <span class="depasse">
              <br />
              Le contrôle physique donne {kcal(cout.controle.modelePhysiqueKcal)} : écart de {Math.round(cout.controle.ecart * 100)} %. Vérifie la FC et la vitesse.
            </span>
          )}
        </p>
      )}
      <button class="large" disabled={paliersFaux} onClick={enregistrer}>Enregistrer</button>
    </Feuille>
  );
}
