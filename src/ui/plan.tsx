import { useState } from 'preact/hooks';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { lirePlan as lireFichierPlan, ONGLETS_PLAN, type PlanLu } from '../core/import-plan';
import { blocAu, DISCIPLINES_REGULEES, type DisciplineRegulee } from '../core/plan';
import { LIBELLES_SEANCE, type ValeursSeance } from '../core/seances';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import { ecrireClasseur, feuillesModele, lireClasseur, telecharger } from '../data/excel';
import type { ObjectifSportifEnr, Seance } from '../data/modele';
import { alimentsConnus, appliquerPlan } from '../data/plan';
import { supprimerSeance } from '../data/seances-plan';
import { RapportErreurs } from './aliments';
import { Champ, Feuille } from './commun';
import { DetailSeance } from './jour';
import { Navigation } from './journal';
import { donneesSemaine } from './donnees';
import { dateCourte, jourMois, kcal, nombre } from './format';
import { useLive } from './hooks';
import { FormulaireSeance } from './seance';
import { contexteSeance, resumeValeurs } from './resume';

const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const LIBELLE_CHARGE = { normale: 'semaine normale', dure: 'montée en charge', allegee: 'semaine allégée' } as const;

export function Plan(props: { proposer: (lundi: Jour) => void; courses: (lundi: Jour) => void; exporter: () => void }) {
  const cetteSemaine = lundiDe(jourLocal());
  const [lundi, setLundi] = useState(cetteSemaine);
  const d = useLive(() => donneesSemaine(lundi), [lundi]);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [edition, setEdition] = useState<Seance | null>(null);
  const [ajout, setAjout] = useState<Jour | null>(null);
  const [importer, setImporter] = useState(false);
  if (!d) return null;
  const bloc = d.plan ? blocAu(d.plan.blocs, lundi) ?? blocAu(d.plan.blocs, ajouterJours(lundi, 6)) : undefined;
  const ctx = (jour: Jour) => contexteSeance(d.profil, d.pesees, d.c, jour);
  const aujourdhui = jourLocal();
  const nbSeances = d.jours.reduce((n, j) => n + j.seances.filter((s) => s.statut !== 'annulee').length, 0);
  const joursAvecMenus = d.jours.filter((j) => j.repas >= 3).length;

  // Sans plan importé, la semaine est prête dès qu'elle a des menus.
  const prete = !!d.semaine || (!d.plan && joursAvecMenus > 0);

  return (
    <>
      <Navigation quoi="Semaine" titre={`Semaine du ${jourMois(lundi)}`} precedent={() => setLundi(ajouterJours(lundi, -7))} suivant={() => setLundi(ajouterJours(lundi, 7))} />
      <p class="doux" style={{ textAlign: 'center' }}>
        {bloc ? `Bloc ${bloc.nom} · glucides ${bloc.glucidesG} g` : d.plan ? 'Hors des blocs du plan' : 'Aucun plan importé'}
        {d.semainePlan ? ` · ${LIBELLE_CHARGE[d.semainePlan.charge]}` : ''}
      </p>

      {lundi >= cetteSemaine && (
        <div class="carte">
          {prete ? (
            <>
              <h2>Semaine prête</h2>
              <p class="doux">{nbSeances} séance(s) et {joursAvecMenus} jour(s) de menus sont en place. Tout reste modifiable jour par jour.</p>
              <button class="large" onClick={() => props.courses(lundi)}>Voir la liste de courses</button>
              <button class="discret large" onClick={() => props.proposer(lundi)}>Refaire une proposition</button>
            </>
          ) : (
            <>
              <h2>Proposer la semaine</h2>
              <p class="doux">L’application te propose les séances {d.plan ? 'de ton plan, ajustées à ta fatigue et à ce que tu as déjà fait,' : ''} et des menus qui tiennent tes objectifs avec ce que tu as au frigo. Tu regardes, tu changes ce que tu veux, et rien n’est enregistré avant ton accord.</p>
              <button class="large" onClick={() => props.proposer(lundi)}>{lundi === cetteSemaine ? 'Proposer cette semaine' : 'Proposer la semaine affichée'}</button>
              {lundi === cetteSemaine && <p class="doux" style={{ marginBottom: 0 }}>Pour une autre semaine, déplace-toi avec les flèches.</p>}
            </>
          )}
        </div>
      )}

      <ul class="liste carte">
        {d.jours.map((j, i) => (
          <li key={j.jour}>
            <div class="entre">
              <strong class={j.jour === aujourdhui ? 'puce' : ''}>{JOURS[i]} {Number(j.jour.slice(8))}</strong>
              <span class="doux">{j.objectifKcal !== undefined ? kcal(j.objectifKcal) : ''}{j.repas ? ` · ${j.repas} repas` : ''}</span>
            </div>
            {j.seances.map((s) => (
              <div key={s.id}>
                <button class="choix entre" aria-expanded={ouverte === s.id} onClick={() => setOuverte(ouverte === s.id ? null : s.id)}>
                  <span class="etire">
                    <span style={{ textDecoration: s.statut === 'annulee' ? 'line-through' : 'none' }}>{s.nom ?? LIBELLES_SEANCE[s.type]}</span>
                    {s.statut === 'faite' && ' ✓'}
                    <br />
                    <span class="doux">{resumeValeurs(s.statut === 'faite' ? { ...s.prevu, ...s.reel } : s.prevu)}</span>
                  </span>
                  <span class="doux">{ouverte === s.id ? '▴' : '▾'}</span>
                </button>
                {ouverte === s.id && (
                  <>
                    <DetailSeance s={s} ftpW={d.profil?.ftpW} />
                    <div class="ligne" style={{ justifyContent: 'flex-end' }}>
                      <button class="danger" onClick={() => supprimerSeance(s)}>Supprimer</button>
                      <button class="second" onClick={() => setEdition(s)}>Modifier</button>
                    </div>
                  </>
                )}
              </div>
            ))}
            {j.seances.length === 0 && <div class="doux">Repos</div>}
            <div style={{ textAlign: 'right' }}>
              <button class="discret" onClick={() => setAjout(j.jour)}>+ séance</button>
            </div>
          </li>
        ))}
      </ul>

      <EvenementsAPreparer />

      <div class="carte">
        <h2>Plan importé</h2>
        {d.plan ? (
          <p class="doux">
            Importé le {dateCourte(jourLocal(new Date(d.plan.importeLe)))} : {d.plan.blocs.length} bloc(s), {d.plan.semaines.length} semaine(s), {d.plan.seances.length} séance(s), {d.plan.menus.length} repas types.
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
        <button class="second large" style={{ marginTop: '10px' }} onClick={props.exporter}>Exporter mes résultats</button>
      </div>

      {edition && <FormulaireSeance jour={edition.jour} seance={edition} mode={edition.statut === 'faite' ? 'faite' : 'prevue'} ctx={ctx(edition.jour)} c={d.c} ftpW={d.profil?.ftpW} fermer={() => setEdition(null)} />}
      {ajout && <FormulaireSeance jour={ajout} mode="prevue" ctx={ctx(ajout)} c={d.c} ftpW={d.profil?.ftpW} fermer={() => setAjout(null)} />}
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
      <label class="bouton" style={{ width: '100%', marginBottom: '10px' }}>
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

/** Anciennement « Objectifs sportifs » : replié tant qu'il n'y a rien, avec un exemple. */
function EvenementsAPreparer() {
  const liste = useLive(() => depot.objectifsSportifs(), []);
  const [edition, setEdition] = useState<Partial<ObjectifSportifEnr> | null>(null);
  const [ouvert, setOuvert] = useState(false);
  return (
    <div class="carte">
      <button class="choix entre" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        <span><strong>Événements à préparer</strong><br /><span class="doux">{liste?.length ? liste.map((o) => o.nom).join(', ') : 'Facultatif : un trek, un séjour vélo…'}</span></span>
        <span class="doux">{ouvert ? '▴' : '▾'}</span>
      </button>
      {ouvert && (
        <>
          <p class="doux">Note ici une sortie ou un séjour qui demande de la préparation, et ce qu’il faudra tenir chaque jour. L’application allonge alors peu à peu tes sorties longues, de 10 % au plus par semaine de montée, pour y arriver à temps.</p>
          <p class="doux">Exemple : un trek de 3 jours en juin, avec 6 h de marche et 900 m de dénivelé par jour. Si tu marches 3 h aujourd’hui, les randonnées proposées monteront vers 6 h d’ici juin. Sans événement, les séances restent celles de ton plan.</p>
          <ul class="liste">
            {liste?.map((o) => (
              <li><button class="choix" onClick={() => setEdition(o)}>
                <span class="etire">{o.nom}<br /><span class="doux">{dateCourte(o.debut)} · {LIBELLE_DISCIPLINE[o.discipline]} · {resumeValeurs(o.cible)} par jour</span></span>
              </button></li>
            ))}
          </ul>
          <button class="second large" onClick={() => setEdition({ discipline: 'rando', cible: {} })}>+ Ajouter un événement</button>
          <Niveaux />
        </>
      )}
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
    <Feuille titre={props.o.id ? "Modifier l'événement" : 'Nouvel événement'} fermer={props.fermer}>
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
    <div style={{ marginTop: '16px' }}>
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
