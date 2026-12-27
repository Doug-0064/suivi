import { useMemo, useState } from 'preact/hooks';
import { kcalCalculees, normaliser } from '../core/aliments';
import { categorieDe, CATEGORIES, LIBELLES_CATEGORIE, type Categorie } from '../core/categories';
import { moisDeSaison } from '../core/saisons';
import { lignesExportAliments, lireAliments, ONGLET_ALIMENTS } from '../core/import-aliments';
import type { ErreurLigne } from '../core/tableur';
import { ecrireClasseur, feuillesModele, lireClasseur, telecharger } from '../data/excel';
import { CITATION_CIQUAL, estPlusUtilise, JOURS_RECENTS, SEUIL_PLUS_UTILISE, type Aliment } from '../data/catalogue';
import * as depot from '../data/depot';
import { Bascule, Champ, Feuille } from './commun';
import { nombre } from './format';
import { useLive } from './hooks';
import { Scan } from './scan';

const NOMS = { kcal: 'Énergie (kcal)', proteines: 'Protéines (g)', lipides: 'Lipides (g)', glucides: 'Glucides nets (g)', fibres: 'Fibres (g)' } as const;

/** Page « Ajout aliment » : créer, scanner ou importer, puis la liste des aliments ajoutés, supprimables un par un. */
export function AjoutAliment() {
  const [action, setAction] = useState<'scan' | 'nouveau' | 'import' | null>(null);
  const [fiche, setFiche] = useState<string | null>(null);
  const [texte, setTexte] = useState('');
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const [annuler, setAnnuler] = useState<{ nom: string; faire: () => Promise<void> } | null>(null);
  const d = useLive(async () => {
    const [cat, miens] = await Promise.all([depot.catalogue(), depot.alimentsManuels()]);
    return { cat, miens: miens.sort((a, b) => b.creeLe.localeCompare(a.creeLe) || a.nom!.localeCompare(b.nom!, 'fr')) };
  }, []);
  const fini = (id?: string) => {
    setAction(null);
    if (id) setFiche(id);
  };
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  const visibles = (d?.miens ?? []).filter((a) => mots.every((m) => normaliser(a.nom ?? '').includes(m)));
  return (
    <>
      <div class="grille3 actions">
        <button onClick={() => setAction('nouveau')}>Nouvel aliment</button>
        <button onClick={() => setAction('scan')}>Scanner un produit</button>
        <button class="second" onClick={() => setAction('import')}>Import / export Excel</button>
      </div>
      {annuler && (
        <div class="alerte entre">
          <span>« {annuler.nom} » est supprimé.</span>
          <button class="discret" onClick={async () => { await annuler.faire(); setAnnuler(null); }}>Annuler</button>
        </div>
      )}
      <div class="carte">
        <h2>Mes aliments ajoutés{d?.miens.length ? ` (${d.miens.length})` : ''}</h2>
        {(d?.miens.length ?? 0) > 10 && <input type="search" placeholder="Chercher dans mes aliments" value={texte} onInput={(e) => setTexte((e.target as HTMLInputElement).value)} />}
        <ul class="liste">
          {d && visibles.length === 0 && <li class="doux">{texte ? 'Aucun aliment trouvé.' : 'Aucun pour l’instant.'}</li>}
          {visibles.map((a) => (
            <li key={a.id}>
              <div class="ligne">
                <button class="choix etire" onClick={() => setFiche(a.id)}>{a.nom}</button>
                <button class="danger icone" aria-label={`Supprimer ${a.nom}`} onClick={() => setASupprimer(aSupprimer === a.id ? null : a.id)}>✕</button>
              </div>
              {aSupprimer === a.id && (
                <div class="alerte">
                  <p style={{ marginTop: 0 }}>Supprimer « {a.nom} » ? Il ne sera plus proposé. Les journées, les plats et les menus qui l’utilisent ne changent pas.</p>
                  <div class="grille2">
                    <button class="second" onClick={() => setASupprimer(null)}>Non</button>
                    <button class="danger" onClick={async () => { const faire = await depot.supprimerAliment(a.id); setASupprimer(null); setAnnuler({ nom: a.nom!, faire }); }}>Supprimer</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
      {action === 'nouveau' && <FormulaireAliment titre="Nouvel aliment" fermer={fini} />}
      {action === 'scan' && <Scan choisir={fini} fermer={() => fini()} />}
      {action === 'import' && <ImportAliments fermer={() => fini()} />}
      {fiche && d?.cat.get(fiche) && <Fiche key={fiche} a={d.cat.get(fiche)!} fermer={() => setFiche(null)} />}
    </>
  );
}

type Vue = 'utilises' | 'miens' | 'plats' | 'anses';
const VUES: { id: Vue; libelle: string; vide: string }[] = [
  { id: 'utilises', libelle: 'Les plus utilisés', vide: `Aucun aliment utilisé plus de ${SEUIL_PLUS_UTILISE} fois sur les ${JOURS_RECENTS} derniers jours.` },
  { id: 'miens', libelle: 'Mes aliments', vide: 'Aucun aliment ajouté. Cela se fait dans Plus › Ajout aliment.' },
  { id: 'plats', libelle: 'Mes plats', vide: 'Aucun plat. Cela se fait dans Plus › Plats.' },
  { id: 'anses', libelle: 'Anses', vide: 'Aucun aliment.' },
];
const PAR_PAGE = 60;

/** Consultation des aliments par catégorie. La recherche indique aussi ce que contiennent les autres catégories. */
export function Aliments() {
  const [vue, setVue] = useState<Vue>('utilises');
  const [texte, setTexte] = useState('');
  const [max, setMax] = useState(PAR_PAGE);
  const [fiche, setFiche] = useState<string | null>(null);
  const d = useLive(async () => {
    const [cat, recents] = await Promise.all([depot.catalogue(), depot.usagesRecents()]);
    return { cat, recents };
  }, []);
  const listes = useMemo(() => (d ? listesAliments(d.cat, d.recents, texte) : undefined), [d, texte]);
  if (!d || !listes) return null;
  const liste = listes[vue];
  const choisie = VUES.find((v) => v.id === vue)!;
  const ailleurs = texte.trim() && !liste.length ? VUES.filter((v) => listes[v.id].length) : [];
  const aller = (v: Vue) => {
    setVue(v);
    setMax(PAR_PAGE);
  };
  return (
    <>
      <div class="grille2 categories">
        {VUES.map((v) => (
          <button class={v.id === vue ? '' : 'second'} aria-pressed={v.id === vue} onClick={() => aller(v.id)}>{v.libelle} ({listes[v.id].length.toLocaleString('fr-FR')})</button>
        ))}
      </div>
      <input type="search" placeholder={`Rechercher dans « ${choisie.libelle} »`} value={texte} onInput={(e) => { setTexte((e.target as HTMLInputElement).value); setMax(PAR_PAGE); }} />
      <ul class="liste carte" style={{ marginTop: '12px' }}>
        {liste.length === 0 && (
          <li class="doux">
            {texte.trim() ? 'Aucun aliment trouvé dans cette catégorie.' : choisie.vide}
            {ailleurs.map((v) => <><br /><button class="discret" onClick={() => aller(v.id)}>Voir dans « {v.libelle} » ({listes[v.id].length})</button></>)}
          </li>
        )}
        {liste.slice(0, max).map((a) => (
          <li key={a.id}>
            <button class="choix entre" onClick={() => setFiche(a.id)}>
              <span class="etire">{a.favori ? '★ ' : ''}{a.source === 'plat' ? '🍲 ' : ''}{a.nom}<br />
                <span class="doux">{a.kcal !== null ? `${Math.round(a.kcal)} kcal / 100 g` : 'kcal inconnues'}{vue === 'utilises' ? ` · ${d.recents.get(a.id)} fois en ${JOURS_RECENTS} jours` : ''}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {liste.length > max && <button class="second large" onClick={() => setMax(max + PAR_PAGE)}>Afficher la suite ({(liste.length - max).toLocaleString('fr-FR')})</button>}
      {vue === 'anses' && <p class="doux">Source : {CITATION_CIQUAL}.</p>}
      {fiche && d.cat.get(fiche) && <Fiche key={fiche} a={d.cat.get(fiche)!} fermer={() => setFiche(null)} />}
    </>
  );
}

/** Contenu de chaque catégorie. Un de mes aliments très utilisé figure dans les deux. */
export function listesAliments(cat: Map<string, Aliment>, recents: Map<string, number>, texte: string): Record<Vue, Aliment[]> {
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  const l = [...cat.values()].filter((a) => !a.masque && mots.every((m) => a.nomNorm.includes(m))).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  return {
    utilises: l.filter((a) => estPlusUtilise(a.id, recents)).sort((a, b) => recents.get(b.id)! - recents.get(a.id)!),
    miens: l.filter((a) => a.source === 'manuel' || a.source === 'codebarre'),
    plats: l.filter((a) => a.source === 'plat'),
    anses: l.filter((a) => a.source === 'ciqual'),
  };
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
