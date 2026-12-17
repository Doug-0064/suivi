import { useMemo, useState } from 'preact/hooks';
import { kcalCalculees } from '../core/aliments';
import { lignesExportAliments, lireAliments, ONGLET_ALIMENTS } from '../core/import-aliments';
import type { ErreurLigne } from '../core/tableur';
import { ecrireClasseur, feuillesModele, lireClasseur, telecharger } from '../data/excel';
import { CITATION_CIQUAL, type Aliment } from '../data/catalogue';
import { ListeClassee, resultatsClasses } from './selecteur';
import * as depot from '../data/depot';
import { Bascule, Champ, Feuille } from './commun';
import { nombre } from './format';
import { useLive } from './hooks';

const NOMS = { kcal: 'Énergie (kcal)', proteines: 'Protéines (g)', lipides: 'Lipides (g)', glucides: 'Glucides nets (g)', fibres: 'Fibres (g)' } as const;

export function Aliments() {
  const [texte, setTexte] = useState('');
  const [fiche, setFiche] = useState<string | null>(null);
  const [nouveau, setNouveau] = useState(false);
  const [importer, setImport] = useState(false);
  const cat = useLive(() => depot.catalogue(), []);
  const usages = useLive(() => depot.usages(), []);
  const res = useMemo(() => (cat && usages ? resultatsClasses(cat, texte, usages) : []), [cat, usages, texte]);
  return (
    <>
      <input type="search" placeholder="Rechercher un aliment" value={texte} onInput={(e) => setTexte((e.target as HTMLInputElement).value)} />
      {!texte && <p class="doux">Tes aliments : les plus utilisés, puis tes ingrédients ajoutés ou importés. La base Anses apparaît quand tu cherches.</p>}
      <ListeClassee resultats={res} usages={usages} choisir={(a) => setFiche(a.id)} />
      {cat && texte && res.length === 0 && <p class="doux">Aucun aliment trouvé.</p>}
      <div class="grille2" style={{ marginTop: 12 }}>
        <button onClick={() => setNouveau(true)}>+ Nouvel aliment</button>
        <button class="second" onClick={() => setImport(true)}>Import / export Excel</button>
      </div>
      <p class="doux">Source : {CITATION_CIQUAL}.</p>
      {fiche && cat?.get(fiche) && <Fiche a={cat.get(fiche)!} fermer={() => setFiche(null)} />}
      {nouveau && <NouvelAliment fermer={(nom) => { setNouveau(false); if (nom) setTexte(nom); }} />}
      {importer && <ImportAliments fermer={() => setImport(false)} />}
    </>
  );
}

function Fiche(props: { a: Aliment; fermer: () => void }) {
  const a = props.a;
  const [poidsU, setPoidsU] = useState(a.poidsUnitaireG ? String(a.poidsUnitaireG) : '');
  const [libelle, setLibelle] = useState(a.libelleUnite ?? '');
  return (
    <Feuille titre={a.nom} fermer={props.fermer}>
      <button class="second" style={{ width: '100%' }} onClick={() => depot.modifierAliment(a.id, { favori: !a.favori })}>
        <span class="etoile">{a.favori ? '★' : '☆'}</span>&nbsp;{a.favori ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      </button>
      <h2 style={{ marginTop: 14 }}>Pour 100 g</h2>
      <ul class="liste">
        {(Object.keys(NOMS) as (keyof typeof NOMS)[]).map((k) => (
          <li class="entre">
            <span>{NOMS[k]}</span>
            <span>{a[k] === null ? <span class="depasse">valeur absente{k === 'kcal' ? ` (calculée : ${Math.round(kcalCalculees(a))})` : ''}</span> : String(Math.round(a[k]! * 100) / 100).replace('.', ',')}</span>
          </li>
        ))}
      </ul>
      <h2 style={{ marginTop: 14 }}>Unité</h2>
      <div class="grille2">
        <Champ libelle="Poids d'une unité (g)"><input inputMode="decimal" value={poidsU} onInput={(e) => setPoidsU((e.target as HTMLInputElement).value)} /></Champ>
        <Champ libelle="Libellé"><input value={libelle} placeholder="pièce, c. à s." onInput={(e) => setLibelle((e.target as HTMLInputElement).value)} /></Champ>
      </div>
      <div class="entre" style={{ marginBottom: 12 }}>
        <span>Type par défaut</span>
        <Bascule valeur={a.uniteDefaut} changer={(v) => depot.modifierAliment(a.id, { uniteDefaut: v })}
          options={[{ v: 'g', l: 'g' }, { v: 'u', l: 'u', desactive: !a.poidsUnitaireG }]} />
      </div>
      <button style={{ width: '100%' }} onClick={() => {
        const p = nombre(poidsU);
        depot.modifierAliment(a.id, { poidsUnitaireG: p, libelleUnite: libelle || undefined, uniteDefaut: p ? a.uniteDefaut : 'g' });
        props.fermer();
      }}>Enregistrer l'unité</button>
      <p class="doux">Source : {a.source === 'ciqual' ? CITATION_CIQUAL : 'ajout manuel'}</p>
    </Feuille>
  );
}

/** Ajout par formulaire : les mêmes contrôles que l'import Excel. */
function NouvelAliment(props: { fermer: (nom?: string) => void }) {
  const [f, setF] = useState<Record<string, string>>({ unite_defaut: 'g' });
  const [erreur, setErreur] = useState('');
  const maj = (k: string) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const champ = (k: string, libelle: string, numerique = true) => (
    <Champ libelle={libelle}><input inputMode={numerique ? 'decimal' : 'text'} value={f[k] ?? ''} onInput={maj(k)} /></Champ>
  );
  async function enregistrer() {
    const colonnes = ONGLET_ALIMENTS.colonnes.map((c) => c.nom);
    const lu = lireAliments([colonnes, colonnes.map((c) => f[c] ?? null)], 'Formulaire');
    if (lu.erreurs.length) return setErreur(lu.erreurs[0].message.replace('glucides_nets', 'glucides').replace('poids_unitaire_g', 'poids unitaire'));
    await depot.enregistrerAliments(lu.valides);
    props.fermer(lu.valides[0].nom);
  }
  return (
    <Feuille titre="Nouvel aliment" fermer={() => props.fermer()}>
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
      <div class="entre" style={{ marginBottom: 12 }}>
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
      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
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
      <label class="bouton" style={{ width: '100%', marginBottom: 10 }}>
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
