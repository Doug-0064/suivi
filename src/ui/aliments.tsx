import { useMemo, useState } from 'preact/hooks';
import { kcalCalculees } from '../core/aliments';
import { categorieDe, CATEGORIES, LIBELLES_CATEGORIE, type Categorie } from '../core/categories';
import { moisDeSaison } from '../core/saisons';
import { lignesExportAliments, lireAliments, ONGLET_ALIMENTS } from '../core/import-aliments';
import type { ErreurLigne } from '../core/tableur';
import { ecrireClasseur, feuillesModele, lireClasseur, telecharger } from '../data/excel';
import { CITATION_CIQUAL, LIBELLES_RANG, type Aliment } from '../data/catalogue';
import { ListeClassee, resultatsClasses } from './selecteur';
import * as depot from '../data/depot';
import { Bascule, Champ, Feuille } from './commun';
import { nombre } from './format';
import { useLive } from './hooks';
import { Scan } from './scan';

const NOMS = { kcal: 'Énergie (kcal)', proteines: 'Protéines (g)', lipides: 'Lipides (g)', glucides: 'Glucides nets (g)', fibres: 'Fibres (g)' } as const;

/** Scanner, créer ou importer : en haut de la liste, et sur la page « Ajout aliment ». */
function ActionsAjout(props: { ajoute: (id: string) => void }) {
  const [action, setAction] = useState<'scan' | 'nouveau' | 'import' | null>(null);
  const fini = (id?: string) => {
    setAction(null);
    if (id) props.ajoute(id);
  };
  return (
    <>
      <div class="grille3 actions">
        <button onClick={() => setAction('nouveau')}>Nouvel aliment</button>
        <button onClick={() => setAction('scan')}>Scanner un produit</button>
        <button class="second" onClick={() => setAction('import')}>Import / export Excel</button>
      </div>
      {action === 'nouveau' && <FormulaireAliment titre="Nouvel aliment" fermer={fini} />}
      {action === 'scan' && <Scan choisir={fini} fermer={() => fini()} />}
      {action === 'import' && <ImportAliments fermer={() => fini()} />}
    </>
  );
}

/** Page « Ajout aliment » : les trois façons d'ajouter, et les derniers ajouts. */
export function AjoutAliment() {
  const [fiche, setFiche] = useState<string | null>(null);
  const d = useLive(async () => {
    const [cat, miens] = await Promise.all([depot.catalogue(), depot.alimentsManuels()]);
    return { cat, miens: miens.sort((a, b) => b.creeLe.localeCompare(a.creeLe)) };
  }, []);
  return (
    <>
      <ActionsAjout ajoute={setFiche} />
      <div class="carte">
        <h2>Derniers aliments ajoutés</h2>
        <ul class="liste">
          {d?.miens.length === 0 && <li class="doux">Aucun pour l’instant.</li>}
          {d?.miens.slice(0, 15).map((a) => <li key={a.id}><button class="choix" onClick={() => setFiche(a.id)}>{a.nom}</button></li>)}
        </ul>
      </div>
      {fiche && d?.cat.get(fiche) && <Fiche key={fiche} a={d.cat.get(fiche)!} fermer={() => setFiche(null)} />}
    </>
  );
}

export function Aliments() {
  const [texte, setTexte] = useState('');
  const [fiche, setFiche] = useState<string | null>(null);
  const cat = useLive(() => depot.catalogue(), []);
  const usages = useLive(() => depot.usages(), []);
  const res = useMemo(() => (cat && usages ? resultatsClasses(cat, texte, usages) : []), [cat, usages, texte]);
  const nbAnses = useMemo(() => (cat ? [...cat.values()].filter((a) => a.source === 'ciqual').length : 0), [cat]);
  return (
    <>
      <ActionsAjout ajoute={setFiche} />
      <input type="search" placeholder="Rechercher un aliment" value={texte} onInput={(e) => setTexte((e.target as HTMLInputElement).value)} />
      <div class="groupes">
        <ListeClassee resultats={res} usages={usages} choisir={(a) => setFiche(a.id)} />
        {cat && !texte.trim() && (
          <section>
            <p class="doux groupe">{LIBELLES_RANG.anses}</p>
            <p>{nbAnses.toLocaleString('fr-FR')} aliments. Tape un nom dans la recherche pour les afficher.</p>
          </section>
        )}
      </div>
      {cat && texte && res.length === 0 && <p class="doux">Aucun aliment trouvé.</p>}
      <p class="doux">Source : {CITATION_CIQUAL}.</p>
      {fiche && cat?.get(fiche) && <Fiche key={fiche} a={cat.get(fiche)!} fermer={() => setFiche(null)} />}
    </>
  );
}

const MOIS = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];

function ValeursPour100({ a }: { a: Aliment }) {
  return (
    <>
      <h2 style={{ marginTop: '14px' }}>Pour 100 g</h2>
      <ul class="liste">
        {(Object.keys(NOMS) as (keyof typeof NOMS)[]).map((k) => (
          <li class="entre">
            <span>{NOMS[k]}</span>
            <span>{a[k] === null ? <span class="depasse">valeur absente{k === 'kcal' ? ` (calculée : ${Math.round(kcalCalculees(a))})` : ''}</span> : String(Math.round(a[k]! * 100) / 100).replace('.', ',')}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Fiche(props: { a: Aliment; fermer: () => void }) {
  const a = props.a;
  const [poidsU, setPoidsU] = useState(a.poidsUnitaireG ? String(a.poidsUnitaireG) : '');
  const [libelle, setLibelle] = useState(a.libelleUnite ?? '');
  const [corriger, setCorriger] = useState(false);
  if (a.source === 'plat') {
    return (
      <Feuille titre={a.nom} fermer={props.fermer}>
        <ValeursPour100 a={a} />
        <p class="doux">Valeurs calculées à partir de la recette : elle se modifie dans Plus › Plats.</p>
      </Feuille>
    );
  }
  if (corriger) {
    const t = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
    return <FormulaireAliment titre="Modifier l’aliment" id={a.id} initial={{ nom: a.nom, kcal: t(a.kcal), proteines: t(a.proteines), lipides: t(a.lipides), glucides_nets: t(a.glucides), fibres: t(a.fibres), unite_defaut: a.uniteDefaut, poids_unitaire_g: t(a.poidsUnitaireG), libelle_unite: a.libelleUnite ?? '' }} fermer={() => setCorriger(false)} />;
  }
  const mois = moisDeSaison(a);
  const saisonnier = ['legume', 'fruit'].includes(categorieDe(a));
  return (
    <Feuille titre={a.nom} fermer={props.fermer}>
      <button class="second" style={{ width: '100%' }} onClick={() => depot.modifierAliment(a.id, { favori: !a.favori })}>
        <span class="etoile">{a.favori ? '★' : '☆'}</span>&nbsp;{a.favori ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      </button>
      <ValeursPour100 a={a} />
      {a.source !== 'ciqual' && <button class="discret" onClick={() => setCorriger(true)}>Corriger le nom ou les valeurs</button>}
      <h2 style={{ marginTop: '14px' }}>Rôle dans les menus</h2>
      <Champ libelle="Catégorie (sert aux équivalences, aux menus et aux courses)">
        <select value={categorieDe(a)} onChange={(e) => depot.modifierAliment(a.id, { categorie: (e.target as HTMLSelectElement).value as Categorie })}>
          {CATEGORIES.map((c) => <option value={c}>{LIBELLES_CATEGORIE[c]}</option>)}
        </select>
      </Champ>
      {saisonnier && (
        <>
          <span class="doux">Mois où il est proposé dans les menus</span>
          <div class="puces mois">
            {MOIS.map((m, i) => {
              const actif = !mois || mois.includes(i + 1);
              return <button class={actif ? 'actif' : ''} aria-pressed={actif} onClick={() => {
                const tous = mois ?? MOIS.map((_, j) => j + 1);
                depot.modifierAliment(a.id, { mois: actif ? tous.filter((x) => x !== i + 1) : [...tous, i + 1].sort((x, y) => x - y) });
              }}>{m}</button>;
            })}
          </div>
        </>
      )}
      <h2 style={{ marginTop: '14px' }}>Unité</h2>
      <div class="grille2">
        <Champ libelle="Poids d'une unité (g)"><input inputMode="decimal" value={poidsU} onInput={(e) => setPoidsU((e.target as HTMLInputElement).value)} /></Champ>
        <Champ libelle="Libellé"><input value={libelle} placeholder="pièce, c. à s." onInput={(e) => setLibelle((e.target as HTMLInputElement).value)} /></Champ>
      </div>
      <div class="entre" style={{ marginBottom: '12px' }}>
        <span>Type par défaut</span>
        <Bascule valeur={a.uniteDefaut} changer={(v) => depot.modifierAliment(a.id, { uniteDefaut: v })}
          options={[{ v: 'g', l: 'g' }, { v: 'u', l: 'u', desactive: !a.poidsUnitaireG }]} />
      </div>
      <button style={{ width: '100%' }} onClick={() => {
        const p = nombre(poidsU);
        depot.modifierAliment(a.id, { poidsUnitaireG: p, libelleUnite: libelle || undefined, uniteDefaut: p ? a.uniteDefaut : 'g' });
        props.fermer();
      }}>Enregistrer l'unité</button>
      <p class="doux">Source : {a.source === 'ciqual' ? CITATION_CIQUAL : a.source === 'codebarre' ? `Open Food Facts (ODbL), code ${a.codeBarre}` : 'ajout manuel'}</p>
    </Feuille>
  );
}

/** Ajout par formulaire : les mêmes contrôles que l'import Excel. */
export function FormulaireAliment(props: { titre: string; note?: string; initial?: Record<string, string>; /** Aliment à corriger. */ id?: string; codeBarre?: string; fermer: (id?: string) => void }) {
  const [f, setF] = useState<Record<string, string>>({ unite_defaut: 'g', ...props.initial });
  const [erreur, setErreur] = useState('');
  const maj = (k: string) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const champ = (k: string, libelle: string, numerique = true) => (
    <Champ libelle={libelle}><input inputMode={numerique ? 'decimal' : 'text'} value={f[k] ?? ''} onInput={maj(k)} /></Champ>
  );
  async function enregistrer() {
    const colonnes = ONGLET_ALIMENTS.colonnes.map((c) => c.nom);
    const lu = lireAliments([colonnes, colonnes.map((c) => f[c] ?? null)], 'Formulaire');
    if (lu.erreurs.length) return setErreur(lu.erreurs[0].message.replace('glucides_nets', 'glucides').replace('poids_unitaire_g', 'poids unitaire'));
    const v = lu.valides[0];
    if (props.id) {
      await depot.modifierAliment(props.id, { ...v, kcal: v.kcal });
      return props.fermer(props.id);
    }
    if (props.codeBarre) {
      return props.fermer(await depot.enregistrerCodeBarre({ codeBarre: props.codeBarre, nom: v.nom, kcal: v.kcal, proteines: v.proteines, lipides: v.lipides, glucides: v.glucides, fibres: v.fibres, poidsUnitaireG: v.poidsUnitaireG, libelleUnite: v.libelleUnite }));
    }
    props.fermer((await depot.enregistrerAliments(lu.valides)).ids[0]);
  }
  return (
    <Feuille titre={props.titre} fermer={() => props.fermer()}>
      {props.note && <div class="alerte">{props.note}</div>}
      {champ('nom', 'Nom', false)}
      <p class="doux">Pour 100 g. Les calories sont calculées si on les laisse vides.</p>
      <div class="grille2">
        {champ('proteines', 'Protéines (g)')}
        {champ('lipides', 'Lipides (g)')}
        {champ('glucides_nets', 'Glucides nets (g)')}
        {champ('fibres', 'Fibres (g)')}
        {champ('kcal', 'Énergie (kcal)')}
        {champ('poids_unitaire_g', "Poids d'une unité (g)")}
      </div>
      {champ('libelle_unite', 'Libellé de l\'unité (pièce, c. à s.…)', false)}
      <div class="entre" style={{ marginBottom: '12px' }}>
        <span>Type par défaut</span>
        <Bascule valeur={(f.unite_defaut ?? 'g') as 'g' | 'u'} changer={(v) => setF({ ...f, unite_defaut: v })}
          options={[{ v: 'g', l: 'g' }, { v: 'u', l: 'u', desactive: !nombre(f.poids_unitaire_g ?? '') }]} />
      </div>
      {erreur && <div class="alerte">{erreur}</div>}
      <button style={{ width: '100%' }} onClick={enregistrer}>Enregistrer</button>
    </Feuille>
  );
}

export function RapportErreurs(props: { erreurs: ErreurLigne[] }) {
  if (!props.erreurs.length) return null;
  return (
    <div class="alerte">
      <strong>{props.erreurs.length} ligne(s) ignorée(s)</strong>
      <ul style={{ margin: '6px 0 0', paddingLeft: '18px' }}>
        {props.erreurs.map((e) => <li>{e.onglet}, ligne {e.ligne} : {e.message}</li>)}
      </ul>
    </div>
  );
}

function ImportAliments(props: { fermer: () => void }) {
  const [etat, setEtat] = useState<{ message?: string; erreurs: ErreurLigne[] }>({ erreurs: [] });
  async function importer(fichier: File) {
    try {
      const c = await lireClasseur(fichier);
      const onglet = [...c.keys()].find((n) => n.toLowerCase() === 'aliments') ?? [...c.keys()].find((n) => n !== 'Lisez-moi');
      if (!onglet) return setEtat({ message: 'Aucun onglet « Aliments » dans ce fichier.', erreurs: [] });
      const lu = lireAliments(c.get(onglet)!, onglet);
      const r = await depot.enregistrerAliments(lu.valides);
      setEtat({ message: `${r.ajoutes} aliment(s) ajouté(s), ${r.misAJour} mis à jour.`, erreurs: lu.erreurs });
    } catch (e) {
      setEtat({ message: e instanceof Error ? e.message : 'Fichier illisible.', erreurs: [] });
    }
  }
  async function exporter() {
    const lignes = lignesExportAliments(await depot.alimentsManuels());
    telecharger(await ecrireClasseur([{ nom: 'Aliments', entete: ONGLET_ALIMENTS.colonnes.map((c) => c.nom), lignes }]), 'mes-aliments.xlsx');
  }
  async function modele() {
    telecharger(await ecrireClasseur(feuillesModele("Suivi — import d'aliments", [ONGLET_ALIMENTS])), 'modele-aliments.xlsx');
  }
  return (
    <Feuille titre="Aliments et Excel" fermer={props.fermer}>
      <p class="doux">Un onglet « Aliments », valeurs pour 100 g. Un aliment déjà ajouté portant le même nom est mis à jour.</p>
      <label class="bouton" style={{ width: '100%', marginBottom: '10px' }}>
        Importer un fichier Excel
        <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style={{ display: 'none' }}
          onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) importer(f); }} />
      </label>
      {etat.message && <p><strong>{etat.message}</strong></p>}
      <RapportErreurs erreurs={etat.erreurs} />
      <div class="grille2">
        <button class="second" onClick={exporter}>Exporter mes aliments</button>
        <button class="second" onClick={modele}>Modèle vide</button>
      </div>
    </Feuille>
  );
}
