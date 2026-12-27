import { useMemo, useState } from 'preact/hooks';
import { apportPour, normaliser, type TypeUnite } from '../core/aliments';
import { estMenu, LIBELLES_RANG, rechercherClasse, type Aliment, type Rang } from '../data/catalogue';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import type { Plat } from '../data/modele';
import { Bascule, Feuille } from './commun';
import { kcal, nombre } from './format';
import { useLive } from './hooks';
import { Scan } from './scan';

export type Choix =
  | { genre: 'aliment'; aliment: Aliment; quantite: number; type: TypeUnite; sansQuantite?: boolean }
  | { genre: 'menu'; plat: Plat; quantite: number };

/** Dernière quantité utilisée pour un aliment, pour préremplir la saisie. */
async function derniereQuantite(id: string) {
  const e = await db.entrees.orderBy('modifieLe').reverse().filter((x) => !x.supprime && x.alimentId === id).first();
  return e ? { quantite: e.quantite, type: e.type } : undefined;
}

/**
 * Recherche d'un aliment, d'une recette ou d'un menu, puis quantité et type g ou u côte à côte.
 * Aliment déjà utilisé : appui sur la ligne, puis « Ajouter » (quantité préremplie).
 */
export function Selecteur(props: { titre: string; avecMenus?: boolean; quantiteFacultative?: boolean; exclure?: string; valider: (c: Choix) => void | Promise<void>; fermer: () => void }) {
  const [texte, setTexte] = useState('');
  const [choisi, setChoisi] = useState<{ aliment?: Aliment; plat?: Plat } | null>(null);
  const [qte, setQte] = useState('');
  const [type, setType] = useState<TypeUnite>('g');
  const [scan, setScan] = useState(false);
  const donnees = useLive(async () => {
    const [cat, usages, recents, plats, plan] = await Promise.all([depot.catalogue(), depot.usages(), depot.usagesRecents(), depot.plats(), db.plan.get('plan')]);
    const types = depot.idsMenusType(plan);
    return { cat, usages, recents, menus: plats.filter((p) => estMenu(p, types)) };
  }, []);

  const resultats = useMemo(() => (donnees ? resultatsClasses(donnees.cat, texte, donnees.usages, donnees.recents).filter((r) => r.aliment.id !== props.exclure) : []), [donnees, texte]);
  const menus = useMemo(() => {
    if (!props.avecMenus || !donnees) return [];
    const mots = normaliser(texte).split(/\s+/).filter(Boolean);
    return donnees.menus.filter((p) => mots.every((m) => normaliser(p.nom).includes(m)));
  }, [donnees, texte, props.avecMenus]);

  async function choisirAliment(a: Aliment) {
    const der = await derniereQuantite(a.id);
    const t = der?.type ?? a.uniteDefaut;
    setChoisi({ aliment: a });
    setType(t === 'u' && !a.poidsUnitaireG ? 'g' : t);
    setQte(der ? String(Math.round(der.quantite * 100) / 100).replace('.', ',') : t === 'u' ? '1' : '100');
  }

  function basculer(t: TypeUnite) {
    const a = choisi?.aliment;
    const q = nombre(qte);
    if (a?.poidsUnitaireG && q !== undefined && t !== type) {
      const v = t === 'g' ? q * a.poidsUnitaireG : q / a.poidsUnitaireG;
      setQte(String(t === 'g' ? Math.round(v) : Math.round(v * 2) / 2).replace('.', ','));
    }
    setType(t);
  }

  const q = nombre(qte);
  const apercu = choisi?.aliment && q !== undefined ? (() => { try { return apportPour(q, type, choisi.aliment!); } catch { return undefined; } })() : undefined;

  if (scan) {
    return <Scan fermer={() => setScan(false)} choisir={async (id) => {
      const a = (await depot.catalogue()).get(id);
      setScan(false);
      if (a) await choisirAliment(a);
    }} />;
  }
  return (
    <Feuille titre={props.titre} fermer={props.fermer}>
      {choisi ? (
        <>
          <p><strong>{choisi.aliment?.nom ?? choisi.plat?.nom}</strong></p>
          <div class="qte">
            <input inputMode="decimal" autoFocus value={qte} onInput={(e) => setQte((e.target as HTMLInputElement).value)}
              aria-label={choisi.plat ? 'Échelle (1 = menu enregistré)' : 'Quantité'} />
            {choisi.aliment ? (
              <Bascule valeur={type} changer={basculer}
                options={[{ v: 'g', l: 'g' }, { v: 'u', l: choisi.aliment.libelleUnite ?? 'u', desactive: !choisi.aliment.poidsUnitaireG }]} />
            ) : (
              <span class="doux">× le menu</span>
            )}
          </div>
          {apercu && <p class="doux">{kcal(apercu.kcal)} · P {Math.round(apercu.proteinesG)} g · L {Math.round(apercu.lipidesG)} g · G {Math.round(apercu.glucidesG)} g</p>}
          {choisi.plat && <p class="doux">Chaque aliment du menu est ajouté sur sa propre ligne.</p>}
          <div class="grille2">
            <button class="second" onClick={() => setChoisi(null)}>Retour</button>
            <button disabled={q === undefined || q <= 0} onClick={() =>
              props.valider(choisi.aliment ? { genre: 'aliment', aliment: choisi.aliment, quantite: q!, type } : { genre: 'menu', plat: choisi.plat!, quantite: q! })}>Ajouter</button>
          </div>
          {props.quantiteFacultative && choisi.aliment && (
            <button class="discret large" onClick={() => props.valider({ genre: 'aliment', aliment: choisi.aliment!, quantite: 0, type, sansQuantite: true })}>J’en ai, sans préciser la quantité</button>
          )}
        </>
      ) : (
        <>
          <div class="ligne">
            <input class="etire" type="search" placeholder="Rechercher un aliment" value={texte} onInput={(e) => setTexte((e.target as HTMLInputElement).value)} />
            <button class="second" onClick={() => setScan(true)}>Scanner</button>
          </div>
          {menus.length > 0 && (
            <section>
              <p class="doux groupe">Mes menus</p>
              <ul class="liste">
                {menus.map((p) => (
                  <li><button class="choix" onClick={() => { setChoisi({ plat: p }); setQte('1'); }}>🍽 {p.nom}</button></li>
                ))}
              </ul>
            </section>
          )}
          <ListeClassee resultats={resultats} usages={donnees?.usages} choisir={choisirAliment} avecKcal />
          {donnees && texte && resultats.length === 0 && menus.length === 0 && <p class="doux">Aucun aliment trouvé.</p>}
        </>
      )}
    </Feuille>
  );
}

/**
 * Résultats de recherche par groupe : les plus utilisés, déjà utilisés, mes aliments, mes plats, base Anses.
 * Sans texte, la base Anses n'est pas listée.
 */
export function resultatsClasses(cat: Map<string, Aliment>, texte: string, usages: Map<string, number>, recents: Map<string, number>) {
  const vide = !texte.trim();
  const r = rechercherClasse(cat.values(), texte, usages, vide ? 400 : 80, recents);
  return vide ? r.filter((x) => x.rang !== 'anses') : r;
}

export function ListeClassee(props: { resultats: { aliment: Aliment; rang: Rang }[]; usages?: Map<string, number>; choisir: (a: Aliment) => void; avecKcal?: boolean }) {
  const groupes = Object.keys(LIBELLES_RANG) as Rang[];
  return (
    <>
      {groupes.map((g) => {
        const liste = props.resultats.filter((r) => r.rang === g);
        if (!liste.length) return null;
        return (
          <section key={g}>
            <p class="doux groupe">{LIBELLES_RANG[g]}</p>
            <ul class="liste">
              {liste.map(({ aliment: a }) => {
                const n = props.usages?.get(a.id) ?? 0;
                return (
                  <li key={a.id}>
                    <button class="choix" onClick={() => props.choisir(a)}>
                      <span class="etire">{a.favori ? '★ ' : ''}{a.source === 'plat' ? '🍲 ' : ''}{a.nom}
                        {props.avecKcal && <><br /><span class="doux">{a.kcal !== null ? `${Math.round(a.kcal)} kcal / 100 g` : 'kcal inconnues'}{n > 0 ? ` · utilisé ${n} fois` : ''}</span></>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
