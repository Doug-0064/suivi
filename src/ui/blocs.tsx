import { useState } from 'preact/hooks';
import type { BlocPlan, DisciplineRegulee } from '../core/plan';
import type { ValeursSeance } from '../core/seances';
import { db } from '../data/depot';
import { modifierPlan } from '../data/plan';
import { Bascule, Champ, Feuille } from './commun';
import { nombre } from './format';

export const LIBELLE_DISCIPLINE: Record<DisciplineRegulee, string> = { velo: 'Vélo (gravel, route)', hometrainer: 'Home trainer', rando: 'Randonnée' };
const CHAMPS_CIBLE: { cle: keyof ValeursSeance; libelle: string; pour: (DisciplineRegulee | 'ski')[] }[] = [
  { cle: 'dureeMin', libelle: 'Durée (min)', pour: ['velo', 'hometrainer', 'rando', 'ski'] },
  { cle: 'distanceKm', libelle: 'Distance (km)', pour: ['velo', 'rando'] },
  { cle: 'denivelePositifM', libelle: 'D+ (m)', pour: ['velo', 'rando', 'ski'] },
  { cle: 'poidsSacKg', libelle: 'Sac (kg)', pour: ['rando', 'ski'] },
];

export function ChampsValeurs(props: { discipline: DisciplineRegulee | 'ski'; valeurs: Record<string, string>; changer: (v: Record<string, string>) => void }) {
  return (
    <div class="grille2">
      {CHAMPS_CIBLE.filter((c) => c.pour.includes(props.discipline)).map((c) => (
        <Champ libelle={c.libelle}>
          <input inputMode="decimal" value={props.valeurs[c.cle] ?? ''} onInput={(e) => props.changer({ ...props.valeurs, [c.cle]: (e.target as HTMLInputElement).value })} />
        </Champ>
      ))}
    </div>
  );
}

export function versValeurs(discipline: DisciplineRegulee | 'ski', t: Record<string, string>): ValeursSeance {
  const v: ValeursSeance = {};
  for (const c of CHAMPS_CIBLE) {
    const n = nombre(t[c.cle] ?? '');
    if (c.pour.includes(discipline) && n !== undefined) (v as Record<string, number>)[c.cle] = n;
  }
  return v;
}
export const versTexte = (v: ValeursSeance) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x).replace('.', ',')]));

/** Dates, glucides et objectifs d'un bloc. `bloc` absent : nouveau bloc. */
export function EditionBloc(props: { bloc?: BlocPlan; debut?: string; fermer: () => void }) {
  const b = props.bloc;
  const [nom, setNom] = useState(b?.nom ?? '');
  const [debut, setDebut] = useState(b?.debut ?? props.debut ?? '');
  const [fin, setFin] = useState(b?.fin ?? '');
  const [glucides, setGlucides] = useState(b ? String(b.glucidesG) : '');
  const [objectif, setObjectif] = useState(b?.objectif ?? '');
  const [velo, setVelo] = useState(versTexte(b?.velo ?? {}));
  const [typeRando, setTypeRando] = useState<'rando' | 'ski'>(b?.typeRando ?? 'rando');
  const [rando, setRando] = useState(versTexte(b?.rando ?? {}));
  const [erreur, setErreur] = useState('');
  const texte = (f: (v: string) => void) => (e: Event) => f((e.target as HTMLInputElement).value);
  const meme = (x: BlocPlan) => !!b && x.nom === b.nom && x.debut === b.debut;

  async function enregistrer() {
    const g = nombre(glucides);
    if (!nom.trim() || !debut || !fin || g === undefined || g < 0) return setErreur('Nom, dates et glucides nécessaires.');
    if (fin < debut) return setErreur('La fin est avant le début.');
    const v = versValeurs('velo', velo), r = versValeurs(typeRando, rando);
    const neuf: BlocPlan = {
      nom: nom.trim(), debut, fin, glucidesG: g, objectif: objectif.trim() || undefined,
      ...(Object.keys(v).length ? { velo: v } : {}), ...(Object.keys(r).length ? { rando: r, typeRando } : typeRando === 'ski' || b?.typeRando ? { typeRando } : {}),
    };
    let conflit: BlocPlan | undefined;
    await modifierPlan(db, (p) => {
      const autres = p.blocs.filter((x) => !meme(x));
      conflit = autres.find((x) => debut <= x.fin && fin >= x.debut);
      return conflit ? {} : { blocs: [...autres, neuf].sort((x, y) => x.debut.localeCompare(y.debut)) };
    });
    if (conflit) return setErreur(`Ces dates chevauchent le bloc « ${conflit.nom} ».`);
    props.fermer();
  }
  return (
    <Feuille titre={b ? `Bloc ${b.nom}` : 'Nouveau bloc'} fermer={props.fermer}>
      <Champ libelle="Nom"><input value={nom} placeholder="Foncier, Montée, Affûtage…" onInput={texte(setNom)} /></Champ>
      <div class="grille2">
        <Champ libelle="Début"><input type="date" value={debut} onInput={texte(setDebut)} /></Champ>
        <Champ libelle="Fin"><input type="date" value={fin} onInput={texte(setFin)} /></Champ>
      </div>
      <Champ libelle="Glucides par jour (g)"><input inputMode="numeric" value={glucides} onInput={texte(setGlucides)} /></Champ>
      <p class="groupe">Vélo : sortie longue à la fin du bloc</p>
      <ChampsValeurs discipline="velo" valeurs={velo} changer={setVelo} />
      <div class="entre" style={{ margin: '12px 0 8px' }}>
        <span class="groupe" style={{ margin: 0 }}>Randonnée</span>
        <Bascule valeur={typeRando} changer={setTypeRando} options={[{ v: 'rando', l: 'À pied' }, { v: 'ski', l: 'À ski' }]} />
      </div>
      <ChampsValeurs discipline={typeRando} valeurs={rando} changer={setRando} />
      <p class="doux">Laisse vide ce que tu ne vises pas. Les séances venues d’un fichier Excel gardent leurs valeurs ; les autres semaines montent vers ces objectifs.</p>
      <Champ libelle="Note (facultatif)"><input value={objectif} onInput={texte(setObjectif)} /></Champ>
      {erreur && <div class="alerte">{erreur}</div>}
      <div class="grille2">
        {b ? <button class="danger" onClick={async () => { await modifierPlan(db, (p) => ({ blocs: p.blocs.filter((x) => !meme(x)) })); props.fermer(); }}>Supprimer</button> : <span />}
        <button onClick={enregistrer}>Enregistrer</button>
      </div>
    </Feuille>
  );
}
