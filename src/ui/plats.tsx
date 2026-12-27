import { useState } from 'preact/hooks';
import { additionner, apportPour, quantiteEnGrammes } from '../core/aliments';
import type { Macros } from '../core/objectif';
import { estMenu, idAlimentPlat, type Aliment } from '../data/catalogue';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import { REPAS, type LignePlat, type Plat, type Repas } from '../data/modele';
import { Bascule, Champ, Feuille } from './commun';
import { kcal, nombre } from './format';
import { useLive } from './hooks';
import { Selecteur } from './selecteur';

/** Recettes : on donne les ingrédients, l'application calcule les valeurs pour 100 g. */
export function Plats() {
  const d = useLive(async () => {
    const [plats, cat, plan] = await Promise.all([depot.plats(), depot.catalogue(), db.plan.get('plan')]);
    const types = depot.idsMenusType(plan);
    return { cat, plats: plats.filter((p) => !estMenu(p, types)), nbMenus: plats.filter((p) => estMenu(p, types)).length };
  }, []);
  const [edition, setEdition] = useState<Partial<Plat> | null>(null);
  if (!d) return null;
  return (
    <>
      <p class="doux">Un plat est une recette maison, par exemple une vinaigrette ou un bœuf bourguignon. Donne ses ingrédients : l’application calcule ses valeurs pour 100 g, puis le plat s’utilise comme n’importe quel aliment.</p>
      <button class="large" style={{ marginBottom: '12px' }} onClick={() => setEdition({ nom: '', lignes: [], nature: 'plat' })}>+ Nouveau plat</button>
      <ul class="liste carte">
        {d.plats.length === 0 && <li class="doux">Aucun plat enregistré.</li>}
        {d.plats.map((p) => {
          const a = d.cat.get(idAlimentPlat(p.id));
          return (
            <li key={p.id}><button class="choix" onClick={() => setEdition({ ...p, nature: 'plat' })}>
              <span class="etire">{p.nom}<br />{a && <span class="doux">100 g : {kcal(a.kcal ?? 0)} · P {n1(a.proteines)} · L {n1(a.lipides)} · G {n1(a.glucides)}</span>}</span>
            </button></li>
          );
        })}
      </ul>
      {d.nbMenus > 0 && <p class="doux">Tes {d.nbMenus} menu(s), des repas composés de plusieurs aliments, sont dans Plus › Menus.</p>}
      {edition && <EditionPlat plat={edition} cat={d.cat} fermer={() => setEdition(null)} />}
    </>
  );
}

const n1 = (v: number | null) => String(Math.round((v ?? 0) * 10) / 10).replace('.', ',');

export function EditionPlat(props: { plat: Partial<Plat>; cat: Map<string, Aliment>; fermer: () => void }) {
  const [nom, setNom] = useState(props.plat.nom ?? '');
  const [nature, setNature] = useState<'plat' | 'menu'>(props.plat.nature ?? 'plat');
  const [lignes, setLignes] = useState<(LignePlat & { texte: string })[]>((props.plat.lignes ?? []).map((l) => ({ ...l, texte: String(l.quantite).replace('.', ',') })));
  const [repas, setRepas] = useState<Repas | ''>(props.plat.repasHabituel ?? '');
  const [fini, setFini] = useState(props.plat.poidsFiniG ? String(props.plat.poidsFiniG).replace('.', ',') : '');
  const [choix, setChoix] = useState(false);
  const [supprimer, setSupprimer] = useState(false);
  let poids = 0;
  const total: Macros = additionner(lignes.flatMap((l) => {
    const a = props.cat.get(l.alimentId);
    try {
      if (!a) return [];
      poids += quantiteEnGrammes(l.quantite, l.type, a);
      return [apportPour(l.quantite, l.type, a)];
    } catch {
      return [];
    }
  }));
  const poidsFini = nombre(fini) ?? 0;
  const base = poidsFini > 0 ? poidsFini : poids;
  const p100 = (v: number) => (base > 0 ? (v * 100) / base : 0);
  const valide = nom.trim() && lignes.length > 0 && lignes.every((l) => (nombre(l.texte) ?? 0) > 0);
  const mot = nature === 'menu' ? 'menu' : 'plat';
  return (
    <Feuille titre={props.plat.id ? `Modifier le ${mot}` : `Nouveau ${mot}`} fermer={props.fermer}>
      <Bascule valeur={nature} changer={setNature} options={[{ v: 'plat', l: 'Plat cuisiné' }, { v: 'menu', l: 'Menu' }]} />
      <p class="doux">{nature === 'plat' ? 'Une recette comptée comme un seul aliment.' : 'Un repas : chaque aliment apparaît séparément dans la journée.'}</p>
      <Champ libelle="Nom"><input value={nom} placeholder={nature === 'plat' ? 'Vinaigrette maison' : ''} onInput={(e) => setNom((e.target as HTMLInputElement).value)} /></Champ>
      {nature === 'menu' && (
        <Champ libelle="Repas habituel">
          <select value={repas} onChange={(e) => setRepas((e.target as HTMLSelectElement).value as Repas)}>
            <option value="">—</option>
            {REPAS.map((r) => <option value={r.id}>{r.libelle}</option>)}
          </select>
        </Champ>
      )}
      <ul class="liste">
        {lignes.map((l, i) => (
          <li class="ligne" key={i}>
            <span class="etire">{props.cat.get(l.alimentId)?.nom ?? '?'}</span>
            <input class="petit" inputMode="decimal" aria-label="Quantité" value={l.texte} onInput={(e) => {
              const texte = (e.target as HTMLInputElement).value;
              setLignes(lignes.map((x, j) => (j === i ? { ...x, texte, quantite: nombre(texte) ?? 0 } : x)));
            }} />
            <span class="doux">{l.type === 'u' ? props.cat.get(l.alimentId)?.libelleUnite ?? 'u' : 'g'}</span>
            <button class="danger icone" onClick={() => setLignes(lignes.filter((_, j) => j !== i))} aria-label="Retirer">✕</button>
          </li>
        ))}
      </ul>
      <button class="second large" style={{ margin: '10px 0' }} onClick={() => setChoix(true)}>+ {nature === 'plat' ? 'Ingrédient' : 'Aliment'}</button>
      {nature === 'plat' && (
        <Champ libelle="Poids du plat fini en g (facultatif, si la cuisson fait perdre de l’eau)">
          <input inputMode="decimal" value={fini} placeholder={poids ? String(Math.round(poids)) : ''} onInput={(e) => setFini((e.target as HTMLInputElement).value)} />
        </Champ>
      )}
      {lignes.length > 0 && nature === 'plat' && <p><strong>Pour 100 g : {kcal(p100(total.kcal))}</strong> · P {n1(p100(total.proteinesG))} g · L {n1(p100(total.lipidesG))} g · G {n1(p100(total.glucidesG))} g</p>}
      <p class="doux">Total{base ? ` (${Math.round(base)} g)` : ''} : {kcal(total.kcal)} · P {Math.round(total.proteinesG)} g · L {Math.round(total.lipidesG)} g · G {Math.round(total.glucidesG)} g</p>
      {supprimer ? (
        <div class="alerte">
          <p style={{ marginTop: 0 }}>Supprimer ? Les repas déjà notés gardent leurs valeurs.</p>
          <div class="grille2"><button class="second" onClick={() => setSupprimer(false)}>Non</button><button class="danger" onClick={async () => { await depot.supprimer('plats', props.plat.id!); props.fermer(); }}>Supprimer</button></div>
        </div>
      ) : (
        <div class="grille2">
          {props.plat.id ? <button class="danger" onClick={() => setSupprimer(true)}>Supprimer</button> : <span />}
          <button disabled={!valide} onClick={async () => {
            await depot.enregistrerPlat({ ...(props.plat as Plat), nom: nom.trim(), nature, lignes: lignes.map(({ texte: _t, ...l }) => l), repasHabituel: repas || undefined, poidsFiniG: nature === 'plat' && poidsFini > 0 ? poidsFini : undefined });
            props.fermer();
          }}>Enregistrer</button>
        </div>
      )}
      {choix && (
        <Selecteur titre={nature === 'plat' ? 'Ingrédient' : 'Aliment'} exclure={props.plat.id ? idAlimentPlat(props.plat.id) : undefined} fermer={() => setChoix(false)} valider={(c) => {
          if (c.genre === 'aliment') setLignes([...lignes, { alimentId: c.aliment.id, quantite: c.quantite, type: c.type, texte: String(c.quantite).replace('.', ',') }]);
          setChoix(false);
        }} />
      )}
    </Feuille>
  );
}
