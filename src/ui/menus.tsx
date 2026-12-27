import { useMemo, useState } from 'preact/hooks';
import { versQuantite } from '../core/categories';
import { jourLocal } from '../core/dates';
import * as depot from '../data/depot';
import { bibliotheque, choisirMenu, contexteMenus, progression, type MenuBibliotheque } from '../data/menus';
import { REPAS, type Plat } from '../data/modele';
import { ListeAliments, totalLignes } from './changer';
import { Feuille } from './commun';
import { jourMois, kcal } from './format';
import { useLive } from './hooks';
import { EditionPlat } from './plats';

/** Bibliothèque de menus : ce que l'application a appris de tes choix. */
export function Menus() {
  const x = useLive(contexteMenus, []);
  const [fiche, setFiche] = useState<string | null>(null);
  const [edition, setEdition] = useState<Partial<Plat> | null>(null);
  const d = useMemo(() => (x ? { liste: bibliotheque(x), semaines: progression(x, jourLocal()) } : undefined), [x]);
  if (!x || !d) return null;
  const actifs = d.liste.filter((m) => !m.misDeCote);
  const ecartes = d.liste.filter((m) => m.misDeCote);
  const m = d.liste.find((y) => y.cle === fiche);
  const Ligne = (p: { m: MenuBibliotheque }) => (
    <li><button class="choix entre" onClick={() => setFiche(p.m.cle)}>
      <span class="etire">{p.m.nom}<br /><span class="doux">{p.m.enregistre ? 'menu enregistré' : 'déjà mangé'} · {kcal(totalLignes(p.m.lignes, x.cat).kcal)}</span></span>
      <span class="puce">{p.m.score > 0 ? `+${p.m.score}` : p.m.score}</span>
    </button></li>
  );
  return (
    <>
      <p class="doux">L’application apprend de tes repas : un menu mangé tel quel remonte, un menu écarté descend, et un repas que tu composes toi-même compte double. Après trois refus de suite, un menu est mis de côté.</p>
      <button class="large" style={{ marginBottom: '12px' }} onClick={() => setEdition({ nom: '', lignes: [], nature: 'menu' })}>+ Nouveau menu</button>
      {d.semaines.length > 0 && (
        <div class="carte">
          <h2>Menus mangés comme proposés</h2>
          {d.semaines.map((s) => (
            <div class="barre" key={s.lundi}>
              <div class="entre"><span>{jourMois(s.lundi)}</span><span class="doux">{s.telsQuels} sur {s.total}</span></div>
              <div class="piste"><div class="rempli" style={{ width: `${(100 * s.telsQuels) / s.total}%`, background: 'var(--accent)' }} /></div>
            </div>
          ))}
        </div>
      )}
      <div class="carte">
        <h2>Mes menus</h2>
        <ul class="liste">{actifs.length ? actifs.map((y) => <Ligne key={y.cle} m={y} />) : <li class="doux">Aucun menu pour l’instant : ils apparaissent quand tu notes des repas.</li>}</ul>
      </div>
      {ecartes.length > 0 && <div class="carte"><h2>Mis de côté</h2><ul class="liste">{ecartes.map((y) => <Ligne key={y.cle} m={y} />)}</ul></div>}
      {m && (
        <Feuille titre={m.nom} fermer={() => setFiche(null)}>
          <p class="doux">{REPAS.filter((r) => m.repas.includes(r.id)).map((r) => r.libelle).join(', ')} · proposé {m.infos?.proposes ?? 0} fois, choisi par toi {m.infos?.spontanes ?? 0} fois · score {m.score}</p>
          <ListeAliments lignes={m.lignes} cat={x.cat} />
          <div class="grille2" style={{ marginTop: '10px' }}>
            <button class="second" onClick={async () => { await choisirMenu(m.cle, !m.misDeCote); setFiche(null); }}>{m.misDeCote ? 'Reproposer' : 'Mettre de côté'}</button>
            {m.enregistre ? (
              <button onClick={async () => { const p = (await depot.plats()).find((y) => `menu:${y.id}` === m.cle); setFiche(null); if (p) setEdition({ ...p, nature: 'menu' }); }}>Modifier</button>
            ) : (
              <button onClick={() => { setFiche(null); setEdition({ nom: m.nom, nature: 'menu', repasHabituel: m.repas[0], lignes: m.lignes.map((l) => ({ alimentId: l.alimentId, ...versQuantite(l.grammes, x.cat.get(l.alimentId)!) })) }); }}>Enregistrer ce menu</button>
            )}
          </div>
        </Feuille>
      )}
      {edition && <EditionPlat plat={edition} cat={x.cat} fermer={() => setEdition(null)} />}
    </>
  );
}
