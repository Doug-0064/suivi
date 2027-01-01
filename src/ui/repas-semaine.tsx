import { useMemo, useState } from 'preact/hooks';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { cocherCourse, idCourse, rangerCourses } from '../data/courses';
import { db } from '../data/depot';
import { contexteMenus, type ContexteMenus } from '../data/menus';
import { REPAS, type CourseEnr, type Repas } from '../data/modele';
import { ajusterJours, autreIdee, calculerRepas, coursesSemaine, semaineRepas, type ArticleSemaine, type JourRepas, type SemaineRepas } from '../data/repas-semaine';
import { AlerteChangement } from './activite';
import { apresAffichage } from './changer';
import { Bascule, Feuille } from './commun';
import { donneesDuJour } from './donnees';
import { dateLongue, jourMois, kcal } from './format';
import { useLive } from './hooks';
import { CartesRepas, quantiteLigne } from './jour';
import { Navigation } from './journal';

/** Les repas prévus d'une semaine validée et sa liste de courses, consultables aussi après coup. */
export function RepasSemaine(props: { lundi?: Jour; ouvrirActivite: (lundi: Jour) => void; ouvrirReglage: () => void }) {
  const aujourdhui = jourLocal();
  const cetteSemaine = lundiDe(aujourdhui);
  const [lundi, setLundi] = useState(props.lundi ?? cetteSemaine);
  const [vue, setVue] = useState<'repas' | 'courses'>('repas');
  const [edition, setEdition] = useState<Jour | null>(null);
  const [calcul, setCalcul] = useState(false);
  const [message, setMessage] = useState('');
  const d = useLive(async () => {
    const [x, enr, courses] = await Promise.all([contexteMenus(), db.semaines.get(lundi), db.courses.where('semaine').equals(lundi).toArray()]);
    return { lundi, x, courses, s: semaineRepas(x, lundi, aujourdhui, enr) };
  }, [lundi, aujourdhui]);
  const aller = (l: Jour) => { setLundi(l); setMessage(''); window.scrollTo(0, 0); };
  async function lancer(f: () => Promise<string | void>) {
    setCalcul(true);
    setMessage('');
    await apresAffichage();
    try {
      setMessage((await f()) ?? '');
    } catch (e) {
      console.error(e);
      setMessage('Le calcul n’a pas abouti, réessaie.');
    }
    setCalcul(false);
  }
  const pret = d?.lundi === lundi ? d : undefined;
  const changes = pret?.s.jours.filter((j) => j.change).map((j) => j.jour) ?? [];
  const intenses = pret?.s.jours.some((j) => j.activite.intense && j.ajustable);
  return (
    <>
      <Navigation quoi="Semaine" titre={`Semaine du ${jourMois(lundi)}`} precedent={() => aller(ajouterJours(lundi, -7))} suivant={() => aller(ajouterJours(lundi, 7))} />
      {lundi !== cetteSemaine && <p style={{ textAlign: 'center', margin: 0 }}><button class="discret" onClick={() => aller(cetteSemaine)}>Revenir à cette semaine</button></p>}
      {pret && !pret.s.visible && (
        <div class="carte">
          {lundi < cetteSemaine ? <p class="doux" style={{ margin: 0 }}>Aucun repas enregistré cette semaine-là.</p> : (
            <>
              <h2>Activités à valider d’abord</h2>
              <p class="doux">Les repas dépendent des activités de la semaine. Valide-les, et les repas et la liste de courses apparaîtront ici.</p>
              <button class="large" onClick={() => props.ouvrirActivite(lundi)}>Voir les activités de la semaine</button>
            </>
          )}
        </div>
      )}
      {pret?.s.visible && (
        <>
          <div class="centre"><Bascule valeur={vue} changer={setVue} options={[{ v: 'repas', l: 'Repas' }, { v: 'courses', l: 'Liste de courses' }]} /></div>
          {!pret.s.validee && lundi >= cetteSemaine && (
            <div class="alerte entre"><span>Les activités de cette semaine ne sont pas validées : ces repas ont été prévus avant.</span><button class="discret" onClick={() => props.ouvrirActivite(lundi)}>Valider</button></div>
          )}
          {changes.length > 0 && <AlerteChangement jours={changes} occupe={calcul} ajuster={(j) => lancer(() => ajusterJours(j))} />}
          {message && <div class="alerte">{message}</div>}
          {vue === 'courses' ? <Courses {...pret} aujourdhui={aujourdhui} /> : (
            <>
              {intenses && !pret.x.complement && (
                <div class="alerte entre"><span>Il y a des jours d’activité intense : tu peux y prévoir une whey.</span><button class="discret" onClick={props.ouvrirReglage}>Régler</button></div>
              )}
              {pret.s.jours.map((j) => (
                <CarteJour key={j.jour} j={j} x={pret.x} occupe={calcul} passe={j.jour < aujourdhui} modifier={() => setEdition(j.jour)}
                  ajuster={() => lancer(() => ajusterJours([j.jour]))}
                  autre={(r) => lancer(async () => ((await autreIdee(j.jour, r)) ? undefined : 'Plus d’autre idée pour ce repas.'))} />
              ))}
              {pret.s.validee && pret.s.jours.some((j) => j.ajustable) && (
                <button class="second large" disabled={calcul} onClick={() => lancer(async () => { await calculerRepas(lundi, aujourdhui, 1 + Math.floor(Math.random() * 1000)); })}>{calcul ? 'Calcul…' : 'Refaire tous les repas'}</button>
              )}
            </>
          )}
        </>
      )}
      {edition && <EditionJour jour={edition} fermer={() => setEdition(null)} />}
    </>
  );
}

function CarteJour(props: { j: JourRepas; x: ContexteMenus; passe: boolean; occupe: boolean; modifier: () => void; ajuster: () => void; autre: (r: Repas) => void }) {
  const { j } = props;
  return (
    <div class="carte">
      <div class="entre">
        <h2 class="majuscule" style={{ margin: 0 }}>{dateLongue(j.jour)}</h2>
        {!props.passe && <button class="discret" onClick={props.modifier}>Modifier</button>}
      </div>
      <p class="doux" style={{ margin: '2px 0 6px' }}>
        {j.lignes.length ? `${kcal(j.total.kcal)}${j.objectif && !props.passe ? ` pour ${kcal(j.objectif.kcal)} visées` : ''} · P ${Math.round(j.total.proteinesG)} · L ${Math.round(j.total.lipidesG)} · G ${Math.round(j.total.glucidesG)} g` : 'Aucun repas'}
        {j.activite.kcal > 0 && <><br />Dont {kcal(j.activite.kcal)} pour l’activité{j.activite.intense ? ' · jour intense, plus de protéines' : ''}</>}
      </p>
      {!j.change && j.ecarts.length > 0 && (
        <div class="alerte entre"><span>{j.ecarts.join(', ')}</span><button class="discret" disabled={props.occupe} onClick={props.ajuster}>Ajuster</button></div>
      )}
      {REPAS.map((r) => {
        const l = j.lignes.filter((y) => y.entree.repas === r.id);
        if (!l.length) return null;
        const mange = l.some((y) => y.confirme);
        return (
          <section key={r.id}>
            <div class="entre">
              <strong>{r.libelle}{mange && ' ✓'}</strong>
              {!props.passe && !mange && <button class="discret" disabled={props.occupe} onClick={() => props.autre(r.id)}>Autre idée</button>}
            </div>
            <ul class="liste compacte">{l.map((y) => <li class="entre" key={y.cle}><span class="etire">{y.nom}</span><span class="doux droite">{quantiteLigne(y, props.x)}</span></li>)}</ul>
          </section>
        );
      })}
    </div>
  );
}

function EditionJour(props: { jour: Jour; fermer: () => void }) {
  const d = useLive(() => donneesDuJour(props.jour), [props.jour]);
  return (
    <Feuille titre={`Repas du ${dateLongue(props.jour)}`} fermer={props.fermer}>
      <p class="doux">Chaque changement est enregistré tout de suite, et la liste de courses suit.</p>
      {d && <CartesRepas d={d} modifiable />}
      <button class="large" onClick={props.fermer}>Terminé</button>
    </Feuille>
  );
}

function Courses(props: { lundi: Jour; x: ContexteMenus; s: SemaineRepas; courses: CourseEnr[]; aujourdhui: Jour }) {
  const { lundi, x } = props;
  const [message, setMessage] = useState('');
  const groupes = useMemo(() => coursesSemaine(x, lundi, props.aujourdhui, props.s.calcul, props.courses), [props.x, props.courses, lundi]);
  const tous = groupes.flatMap((g) => g.articles);
  const achetes = tous.filter((a) => a.coche && !a.range);
  const titre = (g: (typeof groupes)[number]) => (g.fin ? `Frais du ${jourMois(g.debut)}${g.fin !== g.debut ? ` au ${jourMois(g.fin)}` : ''}` : 'Grande course');

  async function copier() {
    const texte = groupes.map((g) => `${titre(g)}\n${g.articles.filter((a) => !a.range).map((a) => `- ${a.nom} : ${a.texte}`).join('\n')}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(texte);
      setMessage('Liste copiée.');
    } catch {
      setMessage('La copie n’a pas été autorisée par le téléphone.');
    }
  }
  const Article = ({ a }: { a: ArticleSemaine }) => (
    <li>
      <label class="case">
        <input type="checkbox" checked={a.coche} disabled={a.range} onChange={() => cocherCourse(lundi, a.debut, a.alimentId, !a.coche)} />
        <span class={`etire ${a.coche ? 'barre-texte' : ''}`}>{a.nom}<br /><span class="doux">{a.texte}{a.range ? ' · rangé au frigo' : a.aVerifier ? ' · tu en as déjà, à vérifier' : ''}</span></span>
      </label>
    </li>
  );
  return (
    <>
      <p class="doux">Ce qu’il faut pour les repas de la semaine, moins ce que tu avais au frigo. Si un repas change, la liste s’adapte.</p>
      {tous.length === 0 && <div class="carte">Rien à acheter pour cette semaine.</div>}
      {groupes.map((g) => (
        <div class="carte" key={g.debut + (g.fin ?? '')}>
          <h2>{titre(g)}</h2>
          <p class="doux" style={{ margin: 0 }}>{g.fin ? 'À acheter juste avant.' : 'Se garde toute la semaine.'}</p>
          {[...new Set(g.articles.map((a) => a.rayon))].map((r) => (
            <section key={r}>
              <p class="doux groupe">{r}</p>
              <ul class="liste">{g.articles.filter((a) => a.rayon === r).map((a) => <Article key={idCourse(a.debut, a.alimentId)} a={a} />)}</ul>
            </section>
          ))}
        </div>
      ))}
      {message && <div class="alerte">{message}</div>}
      {tous.length > 0 && (
        <div class="grille2">
          <button class="second" onClick={copier}>Copier la liste</button>
          <button disabled={!achetes.length} onClick={async () => { await rangerCourses(achetes, x.frigo); setMessage(`${achetes.length} article(s) ajouté(s) à ton frigo.`); }}>Mettre au frigo</button>
        </div>
      )}
    </>
  );
}
