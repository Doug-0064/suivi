import { useMemo, useState } from 'preact/hooks';
import { kcalCalculees } from '../core/aliments';
import { CITATION_CIQUAL, rechercher, type Aliment } from '../data/catalogue';
import * as depot from '../data/depot';
import { Bascule, Champ, Feuille } from './commun';
import { nombre } from './format';
import { useLive } from './hooks';

const NOMS = { kcal: 'Énergie (kcal)', proteines: 'Protéines (g)', lipides: 'Lipides (g)', glucides: 'Glucides nets (g)', fibres: 'Fibres (g)' } as const;

export function Aliments() {
  const [texte, setTexte] = useState('');
  const [fiche, setFiche] = useState<string | null>(null);
  const cat = useLive(() => depot.catalogue(), []);
  const res = useMemo(() => {
    if (!cat) return [];
    return texte.trim() ? rechercher(cat.values(), texte) : [...cat.values()].filter((a) => a.favori);
  }, [cat, texte]);
  return (
    <>
      <input type="search" placeholder="Rechercher un aliment" value={texte} onInput={(e) => setTexte((e.target as HTMLInputElement).value)} />
      {!texte && <p class="doux">Favoris</p>}
      <ul class="liste">
        {res.map((a) => (
          <li><button class="choix" onClick={() => setFiche(a.id)}>{a.favori ? '★ ' : ''}{a.nom}</button></li>
        ))}
      </ul>
      <p class="doux">Source : {CITATION_CIQUAL}. L'ajout d'aliments par formulaire arrive en V2.</p>
      {fiche && cat?.get(fiche) && <Fiche a={cat.get(fiche)!} fermer={() => setFiche(null)} />}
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
