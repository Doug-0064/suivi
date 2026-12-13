import { useState } from 'preact/hooks';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { lirePlan as lireFichierPlan, ONGLETS_PLAN, type PlanLu } from '../core/import-plan';
import { blocAu, DISCIPLINES_REGULEES, LIBELLES_TRAVAIL, type DisciplineRegulee } from '../core/plan';
import { LIBELLES_SEANCE, type ValeursSeance } from '../core/seances';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import { ecrireClasseur, feuillesModele, lireClasseur, telecharger } from '../data/excel';
import type { ObjectifSportifEnr, Seance } from '../data/modele';
import { alimentsConnus, appliquerPlan } from '../data/plan';
import { RapportErreurs } from './aliments';
import { Champ, Feuille } from './commun';
import { donneesSemaine } from './donnees';
import { dateCourte, kcal, nombre } from './format';
import { useLive } from './hooks';
import { FormulaireSeance } from './seance';
import { contexteSeance, resumeValeurs } from './resume';

const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const LIBELLE_CHARGE = { normale: 'semaine normale', dure: 'montée en charge', allegee: 'semaine allégée' } as const;

export function Plan(props: { preparer?: (lundi: Jour) => void; exporter?: () => void }) {
  const [lundi, setLundi] = useState(lundiDe(jourLocal()));
  const d = useLive(() => donneesSemaine(lundi), [lundi]);
  const [edition, setEdition] = useState<Seance | null>(null);
  const [ajout, setAjout] = useState<Jour | null>(null);
  const [importer, setImporter] = useState(false);
  if (!d) return null;
  const bloc = d.plan ? blocAu(d.plan.blocs, lundi) ?? blocAu(d.plan.blocs, ajouterJours(lundi, 6)) : undefined;
  const ctx = (jour: Jour) => contexteSeance(d.profil, d.pesees, d.c, jour);

  return (
    <>
      <div class="entre">
        <button class="discret" onClick={() => setLundi(ajouterJours(lundi, -7))} aria-label="Semaine précédente">‹</button>
        <h1 style={{ margin: 0 }}>Semaine du {dateCourte(lundi).replace(/ \d{4}$/, '')}</h1>
        <button class="discret" onClick={() => setLundi(ajouterJours(lundi, 7))} aria-label="Semaine suivante">›</button>
      </div>
      <p class="doux" style={{ textAlign: 'center' }}>
        {bloc ? `Bloc ${bloc.nom} · glucides ${bloc.glucidesG} g` : d.plan ? 'Hors des blocs du plan' : 'Aucun plan importé'}
        {d.semainePlan ? ` · ${LIBELLE_CHARGE[d.semainePlan.charge]}` : ''}
        {d.semaine ? ' · préparée' : ''}
      </p>

      <ul class="liste carte">
        {d.jours.map((j, i) => (
          <li>
            <div class="entre">
              <strong class={j.jour === jourLocal() ? 'puce' : ''}>{JOURS[i]} {Number(j.jour.slice(8))}</strong>
              <span class="doux">{j.objectifKcal !== undefined ? kcal(j.objectifKcal) : ''}</span>
            </div>
            {j.seances.map((s) => (
              <button class="choix" onClick={() => setEdition(s)}>
                <span class="etire">
                  <span style={{ textDecoration: s.statut === 'annulee' ? 'line-through' : 'none' }}>{s.nom ?? LIBELLES_SEANCE[s.type]}</span>
                  {s.statut === 'faite' && ' ✓'}
                  <br />
                  <span class="doux">{resumeValeurs(s.statut === 'faite' ? { ...s.prevu, ...s.reel } : s.prevu)}{s.raison ? ` · ${s.raison}` : ''}</span>
                </span>
              </button>
            ))}
            {j.duPlan.map((s) => (
              <div class="doux" style={{ padding: '6px 4px', opacity: 0.7 }}>
                {s.nom} · {LIBELLES_TRAVAIL[s.travail].toLowerCase()} · {resumeValeurs(s.valeurs)} <span class="puce">plan</span>
              </div>
            ))}
            {j.seances.length === 0 && j.duPlan.length === 0 && <div class="doux">Repos</div>}
            <div style={{ textAlign: 'right' }}>
              <button class="discret" onClick={() => setAjout(j.jour)}>+ séance</button>
            </div>
          </li>
        ))}
      </ul>

      {d.plan && !d.semaine && d.jours.some((j) => j.duPlan.length) && props.preparer && (
        <button style={{ width: '100%', marginBottom: 12 }} onClick={() => props.preparer!(lundi)}>Préparer cette semaine</button>
      )}
      {props.preparer && (
        <button class={d.semaine ? '' : 'second'} style={{ width: '100%', marginBottom: 12 }} onClick={() => props.preparer!(ajouterJours(lundiDe(jourLocal()), 7))}>
          Préparer la semaine suivante
        </button>
      )}

      <ObjectifsSportifs />
      <Niveaux />

      <div class="carte">
        <h2>Plan importé</h2>
        {d.plan ? (
          <p class="doux">
            Importé le {dateCourte(d.plan.importeLe.slice(0, 10))} : {d.plan.blocs.length} bloc(s), {d.plan.semaines.length} semaine(s), {d.plan.seances.length} séance(s), {d.plan.menus.length} repas types.
          </p>
        ) : (
          <p class="doux">Aucun plan. Remplis le modèle vide, enregistre-le sous un nom en -prive.xlsx, puis importe-le.</p>
        )}
        <div class="grille2">
          <button onClick={() => setImporter(true)}>Importer le plan</button>
          <button class="second" onClick={async () => telecharger(await ecrireClasseur(feuillesModele("Suivi — fichier personnel d'import du plan", ONGLETS_PLAN)), 'modele-plan.xlsx')}>
            Modèle vide
          </button>
        </div>
        {props.exporter && (
          <button class="second" style={{ width: '100%', marginTop: 10 }} onClick={props.exporter}>Exporter mes résultats</button>
        )}
      </div>

      {edition && <FormulaireSeance jour={edition.jour} seance={edition} mode="prevue" ctx={ctx(edition.jour)} c={d.c} fermer={() => setEdition(null)} />}
      {ajout && <FormulaireSeance jour={ajout} mode="prevue" ctx={ctx(ajout)} c={d.c} fermer={() => setAjout(null)} />}
      {importer && <ImportPlan fermer={() => setImporter(false)} />}
    </>
  );
}

function ImportPlan(props: { fermer: () => void }) {
  const [lu, setLu] = useState<PlanLu | null>(null);
  const [message, setMessage] = useState('');
  async function lire(f: File) {
    try {
      const [classeur, cat, plats] = await Promise.all([lireClasseur(f), depot.catalogue(), depot.plats()]);
      setLu(lireFichierPlan(classeur, alimentsConnus(cat), plats.map((p) => p.nom)));
      setMessage('');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Fichier illisible.');
    }
  }
  async function appliquer() {
    const b = await appliquerPlan(db, lu!, jourLocal());
    setMessage(
      `Plan importé. Aliments : ${b.alimentsAjoutes} ajouté(s), ${b.alimentsMisAJour} mis à jour. Plats : ${b.platsAjoutes} ajouté(s), ${b.platsMisAJour} mis à jour.` +
        (b.seancesRetirees ? ` ${b.seancesRetirees} séance(s) à venir remplacée(s) par le nouveau plan.` : ''),
    );
    setLu(null);
  }
  return (
    <Feuille titre="Importer le plan" fermer={props.fermer}>
      <p class="doux">Le fichier reste sur le téléphone. Seuls les onglets présents remplacent l'existant ; les séances passées ou faites ne sont jamais modifiées.</p>
      <label class="bouton" style={{ width: '100%', marginBottom: 10 }}>
        Choisir le fichier
        <input type="file" accept=".xlsx" style={{ display: 'none' }} onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) lire(f); }} />
      </label>
      {lu && (
        <>
          <h2>Aperçu</h2>
          <ul class="liste">
            {ONGLETS_PLAN.filter((o) => lu.presents.has(o.nom)).map((o) => (
              <li class="entre"><span>{o.nom}</span><span class="doux">{lu.comptes[o.nom] ?? 0} ligne(s) valide(s)</span></li>
            ))}
          </ul>
          {lu.avertissements.map((a) => <div class="alerte">{a}</div>)}
          <RapportErreurs erreurs={lu.erreurs} />
          <button style={{ width: '100%' }} onClick={appliquer}>Importer{lu.erreurs.length ? ' les lignes valides' : ''}</button>
        </>
      )}
      {message && <div class="alerte">{message}</div>}
    </Feuille>
  );
}

const LIBELLE_DISCIPLINE: Record<DisciplineRegulee, string> = { velo: 'Vélo (gravel, route)', hometrainer: 'Home trainer', rando: 'Randonnée' };
const CHAMPS_CIBLE: { cle: keyof ValeursSeance; libelle: string; pour: DisciplineRegulee[] }[] = [
  { cle: 'dureeMin', libelle: 'Durée (min)', pour: ['velo', 'hometrainer', 'rando'] },
  { cle: 'distanceKm', libelle: 'Distance (km)', pour: ['velo', 'rando'] },
  { cle: 'denivelePositifM', libelle: 'D+ (m)', pour: ['velo', 'rando'] },
  { cle: 'poidsSacKg', libelle: 'Sac (kg)', pour: ['rando'] },
];

function ChampsValeurs(props: { discipline: DisciplineRegulee; valeurs: Record<string, string>; changer: (v: Record<string, string>) => void }) {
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

function versValeurs(discipline: DisciplineRegulee, t: Record<string, string>): ValeursSeance {
  const v: ValeursSeance = {};
  for (const c of CHAMPS_CIBLE) {
    const n = nombre(t[c.cle] ?? '');
    if (c.pour.includes(discipline) && n !== undefined) (v as Record<string, number>)[c.cle] = n;
  }
  return v;
}
const versTexte = (v: ValeursSeance) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x).replace('.', ',')]));

function ObjectifsSportifs() {
  const liste = useLive(() => depot.objectifsSportifs(), []);
  const [edition, setEdition] = useState<Partial<ObjectifSportifEnr> | null>(null);
  return (
    <div class="carte">
      <div class="entre">
        <h2>Objectifs sportifs</h2>
        <button class="discret" onClick={() => setEdition({ discipline: 'rando', cible: {} })}>+ Ajouter</button>
      </div>
      <p class="doux">Ce que tu dois tenir chaque jour de l'objectif. Les sorties longues de vélo et de rando montent vers ces valeurs.</p>
      <ul class="liste">
        {liste?.map((o) => (
          <li><button class="choix" onClick={() => setEdition(o)}>
            <span class="etire">{o.nom}<br /><span class="doux">{dateCourte(o.debut)} · {LIBELLE_DISCIPLINE[o.discipline]} · {resumeValeurs(o.cible)} par jour</span></span>
          </button></li>
        ))}
      </ul>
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
    <Feuille titre={props.o.id ? "Modifier l'objectif" : 'Nouvel objectif sportif'} fermer={props.fermer}>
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
      <p class="doux">Ce que tu sais déjà faire. Les sorties d'endurance ne sont jamais proposées en dessous. Ensuite, tes sorties réelles prennent le relais.</p>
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
