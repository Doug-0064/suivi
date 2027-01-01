import { useState } from 'preact/hooks';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { resumeBloc, type ResumeSemaine } from '../core/entrainement';
import { feuillesPlan } from '../core/export-plan';
import { feuillesResultats } from '../core/export-resultats';
import { lirePlan as lireFichierPlan, ONGLETS_PLAN, type PlanLu } from '../core/import-plan';
import type { BlocPlan, ChargeSemaine } from '../core/plan';
import { LIBELLES_SEANCE, type ValeursSeance } from '../core/seances';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import { ecrireClasseur, feuillesModele, lireClasseur, telecharger } from '../data/excel';
import { alimentsConnus, appliquerPlan, changerCharge, lirePlanBrut, lirePlanEnr } from '../data/plan';
import { RapportErreurs } from './aliments';
import { EditionBloc } from './blocs';
import { Feuille } from './commun';
import { dateCourte, jourMois } from './format';
import { useLive } from './hooks';
import { resumeValeurs } from './resume';

const CHARGES: { v: ChargeSemaine; l: string }[] = [{ v: 'dure', l: 'Montée' }, { v: 'normale', l: 'Normale' }, { v: 'allegee', l: 'Allégée' }];
/** Durée, distance et dénivelé : l'essentiel d'une sortie longue. */
const court = (v: ValeursSeance) => resumeValeurs({ dureeMin: v.dureeMin, distanceKm: v.distanceKm, denivelePositifM: v.denivelePositifM, poidsSacKg: v.poidsSacKg });

async function exporterPlan() {
  const [brut, niveaux] = await Promise.all([lirePlanBrut(db), depot.niveaux()]);
  if (brut) telecharger(await ecrireClasseur(feuillesPlan(brut, Object.fromEntries(niveaux.map((n) => [n.discipline, n.valeurs])))), `suivi-plan-${jourLocal()}-prive.xlsx`);
}

/** Plan général sur plusieurs mois : la progression du vélo et de la randonnée, bloc par bloc. */
export function Entrainement(props: { ouvrirReglage: () => void }) {
  const d = useLive(async () => ({ plan: await lirePlanEnr(db) }), []);
  const [ouverts, setOuverts] = useState<Record<string, boolean>>({});
  const [bloc, setBloc] = useState<BlocPlan | null>(null);
  const [importer, setImporter] = useState(false);
  if (!d) return null;
  const { plan } = d;
  const aujourdhui = jourLocal();
  const blocs = [...(plan?.blocs ?? [])].sort((a, b) => a.debut.localeCompare(b.debut));
  const courant = blocs.find((b) => b.fin >= aujourdhui) ?? blocs.at(-1);
  const resumes = blocs.map((b) => ({ b, semaines: plan ? resumeBloc(plan, b) : [] }));
  // Même échelle pour tous les blocs, pour voir la montée sur plusieurs mois. À pied et à ski : mêmes unités d'effort.
  const max = (f: 'velo' | 'rando') => Math.max(1, ...resumes.flatMap((r) => r.semaines.map((s) => s[f]?.effort ?? 0)));
  const echelle = { velo: max('velo'), rando: max('rando') };
  return (
    <>
      <p class="doux">La sortie longue de chaque semaine, à vélo et en randonnée, monte vers l’objectif de son bloc. Les semaines allégées sont les mêmes pour toutes les activités.</p>
      {blocs.length === 0 && (
        <div class="carte">
          <h2>Pas encore de plan</h2>
          <p class="doux">Crée tes blocs et ta semaine type dans l’application, ou importe un fichier Excel.</p>
          <button class="large" onClick={props.ouvrirReglage}>Créer mes blocs</button>
        </div>
      )}
      {resumes.map(({ b, semaines }) => {
        const ouvert = ouverts[b.nom] ?? b === courant;
        const stables = [...new Map(semaines.flatMap((s) => s.stables).map((s) => [`${s.type}|${s.valeurs.dureeMin}`, s])).values()];
        return (
          <div class="carte" key={b.nom + b.debut}>
            <button class="choix entre" aria-expanded={ouvert} onClick={() => setOuverts({ ...ouverts, [b.nom]: !ouvert })}>
              <span class="etire"><strong>{b.nom}</strong><br /><span class="doux">{jourMois(b.debut)} au {dateCourte(b.fin)} · {semaines.length} semaine{semaines.length > 1 ? 's' : ''}</span></span>
              <span class="doux">{ouvert ? '▴' : '▾'}</span>
            </button>
            {ouvert && (
              <>
                {b.objectif && <p class="doux">{b.objectif}</p>}
                <div class="detail-seance">
                  <div class="entre"><span class="doux">Objectif vélo</span><span class="droite-souple">{b.velo ? court(b.velo) : 'non fixé'}</span></div>
                  <div class="entre"><span class="doux">Objectif {b.typeRando === 'ski' ? 'ski de rando' : 'randonnée'}</span><span class="droite-souple">{b.rando ? court(b.rando) : 'non fixé'}</span></div>
                </div>
                <p style={{ textAlign: 'right', margin: 0 }}><button class="discret" onClick={() => setBloc(b)}>Modifier les objectifs</button></p>
                {semaines.map((s) => <LigneSemaine key={s.lundi} s={s} echelle={echelle} courante={s.lundi === lundiDe(aujourdhui)} />)}
                {stables.length > 0 && <p class="doux" style={{ marginBottom: 0 }}>Stable : {stables.map((s) => `${LIBELLES_SEANCE[s.type].toLowerCase()}${s.valeurs.dureeMin ? ` ${s.valeurs.dureeMin} min` : ''}`).join(', ')}.</p>}
                {!semaines.some((s) => s.velo || s.rando || s.stables.length) && (
                  <div class="alerte entre"><span>Aucune activité dans ce bloc : il faut une semaine type, ou des séances importées.</span><button class="discret" onClick={props.ouvrirReglage}>Régler</button></div>
                )}
              </>
            )}
          </div>
        );
      })}
      <div class="carte">
        <h2>Fichier Excel</h2>
        <p class="doux">{plan?.importeLe ? `Dernier import le ${dateCourte(jourLocal(new Date(plan.importeLe)))}. ` : ''}Exporte le plan, modifie-le, puis réimporte-le : tes repas ne sont pas touchés. Le fichier reste sur ton téléphone.</p>
        <div class="grille2">
          <button onClick={() => setImporter(true)}>Importer</button>
          <button class="second" disabled={!plan} onClick={exporterPlan}>Exporter</button>
        </div>
        <button class="discret large" style={{ margin: '8px 0 0' }} onClick={async () => telecharger(await ecrireClasseur(feuillesModele("Suivi — fichier personnel d'import du plan", ONGLETS_PLAN)), 'modele-plan.xlsx')}>Modèle vide</button>
        <button class="discret large" style={{ margin: 0 }} onClick={exporterResultats}>Exporter mes résultats</button>
      </div>
      {bloc && <EditionBloc bloc={bloc} fermer={() => setBloc(null)} />}
      {importer && <ImportPlan fermer={() => setImporter(false)} />}
    </>
  );
}

function LigneSemaine(props: { s: ResumeSemaine; echelle: { velo: number; rando: number }; courante: boolean }) {
  const { s } = props;
  const barre = (f: 'velo' | 'rando', nom: string, couleur: string) => {
    const x = s[f];
    return x && (
      <div class="barre">
        <div class="entre"><span>{nom}</span><span class="doux droite-souple">{court(x.valeurs)}</span></div>
        <div class="piste"><div class="rempli" style={{ width: `${(100 * x.effort) / props.echelle[f]}%`, background: couleur }} /></div>
      </div>
    );
  };
  return (
    <div class={`semaine-plan ${s.charge === 'allegee' ? 'allegee' : ''}`}>
      <div class="entre">
        <strong>{jourMois(s.lundi)} au {jourMois(ajouterJours(s.lundi, 6))}{props.courante && <span class="puce" style={{ marginLeft: '6px' }}>en cours</span>}</strong>
        <select class="charge" aria-label={`Charge de la semaine du ${jourMois(s.lundi)}`} value={s.charge} onChange={(e) => changerCharge(db, s.lundi, (e.target as HTMLSelectElement).value as ChargeSemaine)}>
          {CHARGES.map((c) => <option value={c.v}>{c.l}</option>)}
        </select>
      </div>
      {barre('velo', s.velo?.type === 'hometrainer' ? 'Home trainer' : 'Vélo', 'var(--p)')}
      {barre('rando', s.rando?.type === 'ski' ? 'Ski de rando' : 'Randonnée', 'var(--g)')}
      {!s.velo && !s.rando && <p class="doux" style={{ margin: '4px 0 0' }}>Ni vélo ni randonnée.</p>}
      {s.pasAllegees.length > 0 && <p class="depasse" style={{ margin: '6px 0 0', fontSize: '.9rem' }}>Semaine allégée, mais {s.pasAllegees.map((f) => (f === 'velo' ? 'le vélo' : 'la randonnée')).join(' et ')} ne baisse{s.pasAllegees.length > 1 ? 'nt' : ''} pas.</p>}
    </div>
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

/** Export des résultats pour réviser le plan, par exemple avec Claude. */
async function exporterResultats() {
  const [seances, bilans, pesees, semaines, objectifs, plan, c] = await Promise.all([
    db.seances.toArray(), db.bilans.toArray(), depot.pesees(), db.semaines.toArray(), depot.objectifsSportifs(), lirePlanEnr(db), depot.lireCoefficients(),
  ]);
  const actifs = <T extends { supprime?: boolean }>(l: T[]) => l.filter((x) => !x.supprime);
  const feuilles = feuillesResultats({
    seances: actifs(seances),
    planParJour: new Map((plan?.seances ?? []).map((s) => [`${s.date}|${s.type}`, s.valeurs])),
    bilans: actifs(bilans),
    pesees,
    semaines: actifs(semaines),
    objectifs,
    c,
  });
  telecharger(await ecrireClasseur(feuilles), `suivi-resultats-${jourLocal()}.xlsx`);
}
