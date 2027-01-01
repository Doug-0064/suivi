import { useMemo, useState } from 'preact/hooks';
import { additionner, apportPour, texteUnites } from '../core/aliments';
import { versQuantite } from '../core/categories';
import type { Jour } from '../core/dates';
import { cibleRepas, composerRepas, ORDRE_REPAS, type Ingredient, type LigneRepas, type NomRepas, type RepasPropose } from '../core/frigo';
import { nomDeMenu, type JourGenere } from '../core/menus';
import type { Macros } from '../core/objectif';
import { cleComposition } from '../core/apprentissage';
import type { Aliment } from '../data/catalogue';
import { confirmerRepas } from '../data/depot';
import { mettreAuFrigo } from '../data/frigo';
import { appliquerMenus, contexteMenus, ingredientsHabituels, menuActuel, proposerMenus, type ContexteMenus } from '../data/menus';
import { choisirIdee } from '../data/repas-semaine';
import { REPAS } from '../data/modele';
import { Bascule, Feuille } from './commun';
import type { DonneesJour } from './donnees';
import { kcal } from './format';
import { useLive } from './hooks';
import { Selecteur } from './selecteur';

const libelle = (r: NomRepas) => REPAS.find((x) => x.id === r)!.libelle;
const macros = (m: Macros) => `${kcal(m.kcal)} · P ${Math.round(m.proteinesG)} · L ${Math.round(m.lipidesG)} · G ${Math.round(m.glucidesG)} g`;

export function texteQuantite(g: number, a: Aliment | undefined): string {
  if (!a) return `${Math.round(g)} g`;
  const v = versQuantite(g, a);
  return v.type === 'u' ? texteUnites(v.quantite, a.libelleUnite) : `${v.quantite} g`;
}

export function ListeAliments(props: { lignes: LigneRepas[]; cat: Map<string, Aliment> }) {
  return (
    <ul class="liste compacte">
      {props.lignes.map((l) => {
        const a = props.cat.get(l.alimentId);
        return <li class="entre"><span class="etire">{a?.source === 'plat' ? '🍲 ' : ''}{a?.nom ?? 'Aliment inconnu'}</span><span class="doux droite">{texteQuantite(l.grammes, a)}</span></li>;
      })}
    </ul>
  );
}

/** Laisse l'écran afficher « Calcul… » avant de lancer le solveur. */
export const apresAffichage = () => new Promise<void>((ok) => setTimeout(ok, 30));

/** Changer un repas : avec ce qu'il y a au frigo, ou avec une autre idée de menu. */
export function ChangerRepas(props: { d: DonneesJour; repas: NomRepas; fermer: () => void }) {
  const x = useLive(contexteMenus, []);
  const [source, setSource] = useState<'frigo' | 'menus'>('frigo');
  return (
    <Feuille titre={`Changer le ${libelle(props.repas).toLowerCase()}`} fermer={props.fermer}>
      <Bascule valeur={source} changer={setSource} options={[{ v: 'frigo', l: 'Avec ce que j’ai' }, { v: 'menus', l: 'Autres menus' }]} />
      {!x ? <p class="doux">Chargement…</p> : source === 'frigo' ? <AvecCeQueJai {...props} x={x} /> : <AutresMenus {...props} x={x} />}
    </Feuille>
  );
}

function AvecCeQueJai(props: { d: DonneesJour; repas: NomRepas; x: ContexteMenus; fermer: () => void }) {
  const { d, repas, x } = props;
  const mange = (r: NomRepas) => d.lignes.some((l) => l.entree.repas === r && l.confirme);
  const [coches, setCoches] = useState<NomRepas[]>(ORDRE_REPAS.filter((r) => !mange(r) && (r !== 'collation' || r === repas || d.lignes.some((l) => l.entree.repas === r))));
  const [choix, setChoix] = useState<Record<string, boolean>>({});
  const [ajout, setAjout] = useState(false);
  const [res, setRes] = useState<ReturnType<typeof composerRepas> | 'calcul' | null>(null);

  const ingredients = useMemo(() => ingredientsHabituels(x), [x]);
  const auFrigo = ingredients.filter((i) => x.frigo.has(i.aliment.id));
  const autres = ingredients.filter((i) => !x.frigo.has(i.aliment.id) && (i.preference ?? 0) > 0).slice(0, 25);
  const estCoche = (i: Ingredient) => choix[i.aliment.id] ?? x.frigo.has(i.aliment.id);
  const basculer = (i: Ingredient) => { setChoix({ ...choix, [i.aliment.id]: !estCoche(i) }); setRes(null); };

  const prevu = Object.fromEntries(ORDRE_REPAS.map((r) => [r, additionner(d.lignes.filter((l) => l.entree.repas === r && !l.confirme).map((l) => l.apport)).kcal]));
  const restant = d.bilan!.restant;
  const cible = cibleRepas(restant, prevu, coches, repas);
  const retenus = [...auFrigo, ...autres].filter(estCoche);

  async function chercher() {
    setRes('calcul');
    await apresAffichage();
    const plafonds = new Map(x.plafonds.map((p) => [p.alimentId, p.grammes]));
    setRes(
      composerRepas(
        retenus.map((i) => ({ ...i, dispoG: x.frigo.get(i.aliment.id), maxG: plafonds.get(i.aliment.id) })),
        cible,
        repas,
        ingredients.map((i) => i.aliment),
      ),
    );
  }
  async function garder(p: RepasPropose, manger: boolean) {
    await appliquerMenus([{ jour: d.jour, repas: [{ repas, cle: cleComposition(p.lignes.map((l) => l.alimentId)), nom: nomDeMenu(p.lignes, x.cat), lignes: p.lignes, raisons: ['avec ce que tu avais'] }] }]);
    if (manger) await confirmerRepas(d.jour, repas);
    props.fermer();
  }

  const Case = (p: { i: Ingredient }) => (
    <label class="case">
      <input type="checkbox" checked={estCoche(p.i)} onChange={() => basculer(p.i)} />
      <span class="etire">{p.i.aliment.nom}</span>
      <span class="doux droite">{x.frigo.has(p.i.aliment.id) ? (x.frigo.get(p.i.aliment.id) !== undefined ? texteQuantite(x.frigo.get(p.i.aliment.id)!, x.cat.get(p.i.aliment.id)) : 'au frigo') : ''}</span>
    </label>
  );
  return (
    <>
      <p style={{ marginBottom: '4px' }}>Il te reste <strong>{kcal(Math.max(0, restant.kcal))}</strong> aujourd’hui. Repas à venir :</p>
      <div class="puces">
        {ORDRE_REPAS.filter((r) => !mange(r)).map((r) => (
          <button class={coches.includes(r) || r === repas ? 'actif' : ''} disabled={r === repas} aria-pressed={coches.includes(r)}
            onClick={() => { setCoches(coches.includes(r) ? coches.filter((c) => c !== r) : [...coches, r]); setRes(null); }}>{libelle(r)}</button>
        ))}
      </div>
      <p>Ce repas vise <strong>{macros(cible)}</strong>.</p>

      {res && res !== 'calcul' && (
        <>
          {res.manque && <div class="alerte">{res.manque}</div>}
          {res.propositions.map((p, i) => (
            <div class="carte proposition" key={i}>
              <h2>{i === 0 ? 'Proposition' : `Variante ${i}`} : {nomDeMenu(p.lignes, x.cat)}</h2>
              <ListeAliments lignes={p.lignes} cat={x.cat} />
              <p class="doux">{macros(p.totaux)}{p.ok ? '' : ' · hors objectif'}</p>
              <div class="grille2">
                <button class="second" onClick={() => garder(p, false)}>Prévoir</button>
                {!d.futur && <button onClick={() => garder(p, true)}>Je mange ça</button>}
              </div>
            </div>
          ))}
        </>
      )}
      <button class="large" disabled={!retenus.length || res === 'calcul'} onClick={chercher}>{res === 'calcul' ? 'Calcul…' : res ? 'Chercher à nouveau' : `Proposer un repas (${retenus.length} ingrédients)`}</button>

      <p class="doux groupe">Dans mon frigo</p>
      {auFrigo.length === 0 && <p class="doux">Ton frigo est vide dans l’application. Coche plus bas, ou ajoute ce que tu as : l’application s’en souviendra.</p>}
      {auFrigo.map((i) => <Case i={i} key={i.aliment.id} />)}
      <button class="second large" onClick={() => setAjout(true)}>+ Ajouter au frigo</button>
      {autres.length > 0 && <p class="doux groupe">Mes aliments habituels</p>}
      {autres.map((i) => <Case i={i} key={i.aliment.id} />)}
      {ajout && (
        <Selecteur titre="Ajouter au frigo" quantiteFacultative fermer={() => setAjout(false)} valider={async (c) => {
          if (c.genre === 'aliment') await mettreAuFrigo(c.aliment.id, c.sansQuantite ? undefined : c.quantite, c.type);
          setAjout(false);
          setRes(null);
        }} />
      )}
    </>
  );
}

function AutresMenus(props: { d: DonneesJour; repas: NomRepas; x: ContexteMenus; fermer: () => void }) {
  const { d, repas, x } = props;
  const [idees, setIdees] = useState<JourGenere[] | null>(null);
  const [vus, setVus] = useState<string[]>(() => { const m = menuActuel(x, d.jour, repas); return m ? [m.cle] : []; });
  const [graine, setGraine] = useState(1);
  const [calcul, setCalcul] = useState(false);
  async function chercher() {
    setCalcul(true);
    await apresAffichage();
    const liste: JourGenere[] = [];
    const evites = [...vus];
    for (let i = 0; i < 8 && liste.length < 3; i++) {
      const [j] = proposerMenus(x, { jours: [d.jour], repas: [repas], eviter: evites, graine: graine + i });
      if (!j?.repas[0]) break;
      evites.push(j.repas[0].cle);
      // Deux menus de même nom ne diffèrent que par l'accompagnement : un seul suffit.
      if (!liste.some((x2) => x2.repas[0].nom === j.repas[0].nom)) liste.push(j);
    }
    setVus(liste.length ? evites : []);
    setGraine(graine + 8);
    setIdees(liste);
    setCalcul(false);
  }
  return (
    <>
      <p class="doux">Des menus qui tiennent l’objectif du jour, à partir de ce que tu manges le plus, de la saison et du frigo. Le menu écarté reviendra moins souvent.</p>
      {idees?.length === 0 && <div class="alerte">Pas d’autre idée pour ce repas : l’objectif du jour est atteint, ou toutes les idées ont été vues.</div>}
      {idees?.map((j) => {
        const r = j.repas[0];
        return (
          <div class="carte proposition" key={r.cle}>
            <h2>{r.nom}</h2>
            <ListeAliments lignes={r.lignes} cat={x.cat} />
            <p class="doux">{macros(totalLignes(r.lignes, x.cat))}{r.raisons.length ? ` · ${r.raisons.join(', ')}` : ''}</p>
            <button class="large" onClick={async () => { await choisirIdee(j); props.fermer(); }}>Choisir ce menu</button>
          </div>
        );
      })}
      <button class={idees ? 'second large' : 'large'} disabled={calcul} onClick={chercher}>{calcul ? 'Calcul…' : idees ? 'Trois autres idées' : 'Proposer trois menus'}</button>
    </>
  );
}

export function totalLignes(lignes: LigneRepas[], cat: Map<string, Aliment>): Macros {
  return additionner(lignes.flatMap((l) => (cat.has(l.alimentId) ? [apportPour(l.grammes, 'g', cat.get(l.alimentId)!)] : [])));
}

/** Une journée proposée : chaque repas avec ses aliments, et le total face à l'objectif. */
export function ApercuJour(props: { j: JourGenere; cat: Map<string, Aliment>; titre?: string; autre?: (r: NomRepas) => void; occupe?: boolean }) {
  const { j } = props;
  return (
    <div class="carte proposition">
      {props.titre && <h2 class="majuscule">{props.titre}</h2>}
      <p class="doux">{macros(j.totaux)}, pour {kcal(j.cible.kcal)} visées{j.legumesG ? ` · ${Math.round(j.legumesG)} g de légumes` : ''}</p>
      {j.ecarts.length > 0 && <div class="alerte">Hors tolérance : {j.ecarts.join(', ')}.</div>}
      {j.repas.map((r) => (
        <section key={r.repas}>
          <div class="entre">
            <strong>{libelle(r.repas)}</strong>
            {props.autre && <button class="discret" disabled={props.occupe} onClick={() => props.autre!(r.repas)}>Autre idée</button>}
          </div>
          <ListeAliments lignes={r.lignes} cat={props.cat} />
          {r.raisons.length > 0 && <p class="doux" style={{ margin: '4px 0 10px' }}>Pourquoi : {r.raisons.join(', ')}.</p>}
        </section>
      ))}
    </div>
  );
}

/** Refait les repas de la journée qui n'ont pas encore été mangés. */
export function ChangerJournee(props: { d: DonneesJour; fermer: () => void }) {
  const x = useLive(contexteMenus, []);
  const [seul, setSeul] = useState<'priorite' | 'seulement'>('priorite');
  const [j, setJ] = useState<JourGenere | null | undefined>(undefined);
  const [graine, setGraine] = useState(1);
  const [calcul, setCalcul] = useState(false);
  async function chercher() {
    setCalcul(true);
    await apresAffichage();
    setJ(proposerMenus(x!, { jours: [props.d.jour as Jour], seulementFrigo: seul === 'seulement', graine })[0] ?? null);
    setGraine(graine + 1);
    setCalcul(false);
  }
  return (
    <Feuille titre="Menus de la journée" fermer={props.fermer}>
      <p class="doux">Les repas déjà mangés ne bougent pas. Les autres sont refaits pour tomber sur l’objectif du jour.</p>
      <Bascule valeur={seul} changer={(v) => { setSeul(v); setJ(undefined); }} options={[{ v: 'priorite', l: 'Frigo en priorité' }, { v: 'seulement', l: 'Frigo seulement' }]} />
      {x && x.frigo.size === 0 && <p class="doux">Ton frigo est vide dans l’application : remplis-le dans Plus › Mon frigo pour que les menus en tiennent compte.</p>}
      {j === null && <div class="alerte">Rien à proposer : l’objectif est déjà atteint, ou le frigo ne contient pas de quoi faire un repas.</div>}
      {j && x && <ApercuJour j={j} cat={x.cat} />}
      <div class={j ? 'grille2' : ''} style={{ marginTop: '10px' }}>
        <button class={j ? 'second' : 'large'} disabled={!x || calcul} onClick={chercher}>{calcul ? 'Calcul…' : j ? 'Autre proposition' : 'Proposer'}</button>
        {j && <button onClick={async () => { await appliquerMenus([j]); props.fermer(); }}>Garder</button>}
      </div>
    </Feuille>
  );
}
