import { useEffect, useState } from 'preact/hooks';
import { ajouterJours, jourLocal } from '../core/dates';
import { FAMILLE, SEMAINE_TYPE_DEFAUT } from '../core/entrainement';
import { DISCIPLINES_REGULEES, LIBELLES_TRAVAIL, type BlocPlan, type DisciplineRegulee, type JourSemaine, type SeanceType, type TypeTravail } from '../core/plan';
import { LIBELLES_SEANCE, type TypeSeance, type ValeursSeance } from '../core/seances';
import { activerWhey, changerComplement } from '../data/complement';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import type { ObjectifSportifEnr } from '../data/modele';
import { lirePlanBrut, modifierPlan } from '../data/plan';
import { ChampsValeurs, EditionBloc, LIBELLE_DISCIPLINE, versTexte, versValeurs } from './blocs';
import { Champ, Feuille } from './commun';
import { dateCourte, jourMois, nombre } from './format';
import { useLive } from './hooks';
import { resumeValeurs } from './resume';
import { Selecteur } from './selecteur';

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

export function ReglageActivite() {
  return (
    <>
      <Objectifs />
      <Niveaux />
      <Blocs />
      <SemaineType />
      <JoursIntenses />
    </>
  );
}

/** Sorties et séjours à préparer. */
function Objectifs() {
  const liste = useLive(() => depot.objectifsSportifs(), []);
  const [edition, setEdition] = useState<Partial<ObjectifSportifEnr> | null>(null);
  return (
    <div class="carte">
      <h2>Mes objectifs</h2>
      <p class="doux">Une sortie ou un séjour à préparer, et ce qu’il faudra tenir chaque jour, par exemple 6 h de marche et 900 m de dénivelé. Les sorties longues montent vers cet objectif, de 10 % au plus par semaine de montée.</p>
      <ul class="liste">
            {liste?.map((o) => (
              <li><button class="choix" onClick={() => setEdition(o)}>
                <span class="etire">{o.nom}<br /><span class="doux">{dateCourte(o.debut)} · {LIBELLE_DISCIPLINE[o.discipline]} · {resumeValeurs(o.cible)} par jour</span></span>
              </button></li>
            ))}
          </ul>
          <button class="second large" onClick={() => setEdition({ discipline: 'rando', cible: {} })}>+ Ajouter un objectif</button>
      {edition && <EditionObjectif o={edition} fermer={() => setEdition(null)} />}
    </div>
  );
}

function EditionObjectif(props: { o: Partial<ObjectifSportifEnr>; fermer: () => void }) {
  const [nom, setNom] = useState(props.o.nom ?? '');
  const [debut, setDebut] = useState(props.o.debut ?? '');
  const [fin, setFin] = useState(props.o.fin ?? '');
  const [discipline, setDiscipline] = useState<DisciplineRegulee>(props.o.discipline ?? 'rando');
  const [cible, setCible] = useState<Record<string, string>>(versTexte(props.o.cible ?? {}));
  const [erreur, setErreur] = useState('');
  async function enregistrer() {
    if (!nom.trim() || !debut) return setErreur('Nom et date de début nécessaires.');
    const v = versValeurs(discipline, cible);
    if (!Object.keys(v).length) return setErreur('Indique au moins une valeur à tenir chaque jour.');
    await depot.enregistrerObjectifSportif({ id: props.o.id, creeLe: props.o.creeLe, nom: nom.trim(), debut, fin: fin && fin >= debut ? fin : debut, discipline, cible: v });
    props.fermer();
  }
  return (
    <Feuille titre={props.o.id ? "Modifier l'objectif" : 'Nouvel objectif'} fermer={props.fermer}>
      <Champ libelle="Nom"><input value={nom} placeholder="Semaine de ski de rando, séjour vélo…" onInput={(e) => setNom((e.target as HTMLInputElement).value)} /></Champ>
      <div class="grille2">
        <Champ libelle="Début"><input type="date" value={debut} onInput={(e) => setDebut((e.target as HTMLInputElement).value)} /></Champ>
        <Champ libelle="Fin"><input type="date" value={fin} onInput={(e) => setFin((e.target as HTMLInputElement).value)} /></Champ>
      </div>
      <Champ libelle="Discipline préparée">
        <select value={discipline} onChange={(e) => setDiscipline((e.target as HTMLSelectElement).value as DisciplineRegulee)}>
          {DISCIPLINES_REGULEES.map((x) => <option value={x}>{LIBELLE_DISCIPLINE[x]}</option>)}
        </select>
      </Champ>
      <p class="doux">À tenir chaque jour :</p>
      <ChampsValeurs discipline={discipline} valeurs={cible} changer={setCible} />
      {erreur && <div class="alerte">{erreur}</div>}
      <div class="grille2">
        {props.o.id ? <button class="danger" onClick={async () => { await depot.supprimer('objectifsSportifs', props.o.id!); props.fermer(); }}>Supprimer</button> : <span />}
        <button onClick={enregistrer}>Enregistrer</button>
      </div>
    </Feuille>
  );
}

function Niveaux() {
  const liste = useLive(() => depot.niveaux(), []);
  const [edition, setEdition] = useState<DisciplineRegulee | null>(null);
  return (
    <div class="carte">
      <h2>Mon niveau de départ</h2>
      <p class="doux">Ta plus longue sortie récente, pour savoir d'où partir. Dès que tu notes des sorties, ce sont elles qui comptent.</p>
      <ul class="liste">
        {DISCIPLINES_REGULEES.map((x) => {
          const n = liste?.find((l) => l.discipline === x);
          return (
            <li><button class="choix entre" onClick={() => setEdition(x)}>
              <span>{LIBELLE_DISCIPLINE[x]}</span><span class="doux">{n ? resumeValeurs(n.valeurs) : 'à saisir'}</span>
            </button></li>
          );
        })}
      </ul>
      {edition && <EditionNiveau discipline={edition} valeurs={liste?.find((l) => l.discipline === edition)?.valeurs ?? {}} fermer={() => setEdition(null)} />}
    </div>
  );
}

function EditionNiveau(props: { discipline: DisciplineRegulee; valeurs: ValeursSeance; fermer: () => void }) {
  const [v, setV] = useState<Record<string, string>>(versTexte(props.valeurs));
  return (
    <Feuille titre={`Niveau : ${LIBELLE_DISCIPLINE[props.discipline]}`} fermer={props.fermer}>
      <p class="doux">Ta plus longue sortie récente bien passée.</p>
      <ChampsValeurs discipline={props.discipline} valeurs={v} changer={setV} />
      <button style={{ width: '100%' }} onClick={async () => { await depot.enregistrerNiveau(props.discipline, versValeurs(props.discipline, v)); props.fermer(); }}>Enregistrer</button>
    </Feuille>
  );
}

function Blocs() {
  const d = useLive(async () => ({ blocs: (await lirePlanBrut(db))?.blocs ?? [] }), []);
  const [edition, setEdition] = useState<BlocPlan | 'nouveau' | null>(null);
  const dernier = d?.blocs.at(-1);
  return (
    <div class="carte">
      <h2>Mes blocs</h2>
      <p class="doux">Des périodes de plusieurs semaines. Les activités sont prévues a priori sur toutes leurs semaines.</p>
      <ul class="liste">
        {d?.blocs.map((b) => (
          <li key={b.nom + b.debut}><button class="choix" onClick={() => setEdition(b)}>
            <span class="etire">{b.nom}<br /><span class="doux">{jourMois(b.debut)} au {dateCourte(b.fin)} · glucides {b.glucidesG} g</span></span>
          </button></li>
        ))}
      </ul>
      <button class="second large" onClick={() => setEdition('nouveau')}>+ Ajouter un bloc</button>
      {edition && <EditionBloc bloc={edition === 'nouveau' ? undefined : edition} debut={dernier && ajouterJours(dernier.fin, 1)} fermer={() => setEdition(null)} />}
    </div>
  );
}

function SemaineType() {
  const d = useLive(async () => { const p = await lirePlanBrut(db); return { type: p?.semaineType ?? [], importees: p?.seances.length ?? 0 }; }, []);
  const [edition, setEdition] = useState<{ i?: number; s: Partial<SeanceType> } | null>(null);
  if (!d) return null;
  const garder = (l: SeanceType[]) => modifierPlan(db, () => ({ semaineType: l.sort((a, b) => a.jour - b.jour) }));
  return (
    <div class="carte">
      <h2>Ma semaine type</h2>
      <p class="doux">Elle remplit les semaines des blocs{d.importees ? ' qui n’ont pas de séances dans ton fichier importé' : ''}. La sortie longue de vélo et celle de randonnée suivent l’objectif du bloc ; le reste est stable.</p>
      <ul class="liste">
        {d.type.map((s, i) => (
          <li key={i}><button class="choix" onClick={() => setEdition({ i, s })}>
            <span class="etire">{JOURS[s.jour]} : {s.nom}<br /><span class="doux">{s.suitBloc ? 'suit l’objectif du bloc' : resumeValeurs(s.valeurs) || 'stable'}</span></span>
          </button></li>
        ))}
      </ul>
      {d.type.length === 0 && <button class="large" onClick={() => garder(SEMAINE_TYPE_DEFAUT)}>Partir d’un exemple</button>}
      <button class="second large" onClick={() => setEdition({ s: {} })}>+ Ajouter une activité</button>
      {edition && (
        <EditionType s={edition.s} fermer={() => setEdition(null)}
          enregistrer={async (s) => { await garder([...d.type.filter((_, j) => j !== edition.i), ...(s ? [s] : [])]); setEdition(null); }} />
      )}
    </div>
  );
}

function EditionType(props: { s: Partial<SeanceType>; fermer: () => void; enregistrer: (s?: SeanceType) => void }) {
  const { s } = props;
  const [jour, setJour] = useState<JourSemaine>(s.jour ?? 0);
  const [type, setType] = useState<TypeSeance>(s.type ?? 'renfo');
  const [nom, setNom] = useState(s.nom ?? '');
  const [travail, setTravail] = useState<TypeTravail>(s.travail ?? 'endurance');
  const [valeurs, setValeurs] = useState(versTexte(s.valeurs ?? {}));
  const [suit, setSuit] = useState(!!s.suitBloc);
  const [dure, setDure] = useState(!!s.dure);
  const longue = !!FAMILLE[type];
  const discipline = type === 'renfo' || type === 'cardio' ? 'hometrainer' : type;
  const valeur = (e: Event) => (e.target as HTMLSelectElement).value;
  function enregistrer() {
    // Les champs non affichés (vitesse, paliers…) restent, sauf si le type change.
    const lues = versValeurs(discipline, valeurs);
    const v: ValeursSeance = { ...(type !== s.type ? (type === 'velo' ? { vitesseKmh: 20 } : {}) : { vitesseKmh: s.valeurs?.vitesseKmh }), ...lues };
    for (const k of Object.keys(v) as (keyof ValeursSeance)[]) if (v[k] === undefined) delete v[k];
    const garde = type === s.type ? s : {};
    props.enregistrer({
      ...garde, jour, type, travail, nom: nom.trim() || LIBELLES_SEANCE[type], valeurs: v, fixe: !!s.fixe, dure, suitBloc: longue && suit,
      ...(garde.paliers && v.dureeMin !== s.valeurs?.dureeMin ? { paliers: undefined } : {}),
    });
  }
  return (
    <Feuille titre={s.type ? 'Modifier l’activité type' : 'Nouvelle activité type'} fermer={props.fermer}>
      <div class="grille2">
        <Champ libelle="Jour"><select value={jour} onChange={(e) => setJour(Number(valeur(e)) as JourSemaine)}>{JOURS.map((j, i) => <option value={i}>{j}</option>)}</select></Champ>
        <Champ libelle="Type"><select value={type} onChange={(e) => setType(valeur(e) as TypeSeance)}>{Object.entries(LIBELLES_SEANCE).map(([v, l]) => <option value={v}>{l}</option>)}</select></Champ>
      </div>
      <Champ libelle="Nom (facultatif)"><input value={nom} placeholder={LIBELLES_SEANCE[type]} onInput={(e) => setNom((e.target as HTMLInputElement).value)} /></Champ>
      <Champ libelle="Travail"><select value={travail} onChange={(e) => setTravail(valeur(e) as TypeTravail)}>{Object.entries(LIBELLES_TRAVAIL).map(([v, l]) => <option value={v}>{l}</option>)}</select></Champ>
      <ChampsValeurs discipline={discipline} valeurs={valeurs} changer={setValeurs} />
      {longue && <label class="case"><input type="checkbox" checked={suit} onChange={() => setSuit(!suit)} /><span class="etire">Sortie longue : suit l’objectif du bloc</span></label>}
      <label class="case"><input type="checkbox" checked={dure} onChange={() => setDure(!dure)} /><span class="etire">Activité intense</span></label>
      <div class="grille2" style={{ marginTop: '10px' }}>
        {s.type ? <button class="danger" onClick={() => props.enregistrer()}>Supprimer</button> : <span />}
        <button onClick={enregistrer}>Enregistrer</button>
      </div>
    </Feuille>
  );
}

/** Protéines en plus et complément, les jours d'activité intense. */
function JoursIntenses() {
  const d = useLive(async () => {
    const [c, r, cat] = await Promise.all([depot.lireCoefficients(), db.reglages.get('reglages'), depot.catalogue()]);
    return { c, complement: r?.complement, aliment: r?.complement && cat.get(r.complement.alimentId) };
  }, []);
  const [bonus, setBonus] = useState('');
  const [seuil, setSeuil] = useState('');
  const [dose, setDose] = useState('');
  const [choix, setChoix] = useState(false);
  useEffect(() => {
    if (!d) return;
    setBonus(String(d.c.proteinesBonusIntenseG));
    setSeuil(String(d.c.seuilSeanceIntenseKcal));
    setDose(d.complement ? String(d.complement.doseG) : '');
  }, [d]);
  if (!d) return null;
  const garder = async (cle: 'proteinesBonusIntenseG' | 'seuilSeanceIntenseKcal', t: string) => {
    const v = nombre(t);
    if (v !== undefined && v >= 0) await depot.enregistrerCoefficients({ ...(await depot.lireCoefficients()), [cle]: v });
  };
  const actif = !!d.complement?.actif;
  const val = (e: Event) => (e.target as HTMLInputElement).value;
  return (
    <div class="carte">
      <h2>Jours d’activité intense</h2>
      <p class="doux">Une activité marquée intense, en intervalles ou au seuil, ou qui dépense beaucoup. L’objectif de protéines monte ce jour-là.</p>
      <div class="grille2">
        <Champ libelle="Protéines en plus (g)"><input inputMode="numeric" value={bonus} onInput={(e) => setBonus(val(e))} onBlur={() => garder('proteinesBonusIntenseG', bonus)} /></Champ>
        <Champ libelle="Intense dès (kcal)"><input inputMode="numeric" value={seuil} onInput={(e) => setSeuil(val(e))} onBlur={() => garder('seuilSeanceIntenseKcal', seuil)} /></Champ>
      </div>
      <label class="case">
        <input type="checkbox" checked={actif} onChange={() => (actif ? changerComplement({ actif: false }) : activerWhey())} />
        <span class="etire">Prévoir une whey à la collation ces jours-là</span>
      </label>
      {actif && (
        <>
          <p style={{ margin: '4px 0 8px' }}>{d.aliment && !d.aliment.masque ? d.aliment.nom : 'Aliment supprimé : choisis-en un autre.'}</p>
          <div class="grille2">
            <Champ libelle="Dose (g)"><input inputMode="numeric" value={dose} onInput={(e) => setDose(val(e))} onBlur={() => { const v = nombre(dose); if (v) changerComplement({ doseG: v }); }} /></Champ>
            <div><span class="doux">Autre produit</span><button class="second large" style={{ marginTop: '4px' }} onClick={() => setChoix(true)}>Choisir</button></div>
          </div>
          <p class="doux" style={{ marginBottom: 0 }}>Valeurs pour 100 g relevées sur la fiche Decathlon de la whey vanille. Vérifie ton pot : elles changent selon le goût.</p>
        </>
      )}
      {choix && <Selecteur titre="Complément de protéines" quantiteFacultative fermer={() => setChoix(false)} valider={async (c) => { if (c.genre === 'aliment') await changerComplement({ alimentId: c.aliment.id }); setChoix(false); }} />}
    </div>
  );
}
