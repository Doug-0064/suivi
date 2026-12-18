import { useMemo, useState } from 'preact/hooks';
import { apportPour, type TypeUnite } from '../core/aliments';
import { LIBELLES_RANG, rechercherClasse, type Aliment, type Rang } from '../data/catalogue';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import type { Plat } from '../data/modele';
import { Bascule, Feuille } from './commun';
import { kcal, nombre } from './format';
import { useLive } from './hooks';

export type Choix =
  | { genre: 'aliment'; aliment: Aliment; quantite: number; type: TypeUnite }
  | { genre: 'plat'; plat: Plat; quantite: number };

/** Dernière quantité utilisée pour un aliment ou un plat, pour préremplir la saisie. */
async function derniereQuantite(id: string) {
  const e = await db.entrees.orderBy('modifieLe').reverse().filter((x) => !x.supprime && (x.alimentId === id || x.platId === id)).first();
  return e ? { quantite: e.quantite, type: e.type } : undefined;
}

/**
 * Recherche d'un aliment ou d'un plat, puis quantité et type g ou u côte à côte.
 * Aliment déjà utilisé : appui sur la ligne, puis « Ajouter » (quantité préremplie).
 */
export function Selecteur(props: { titre: string; avecPlats?: boolean; valider: (c: Choix) => void | Promise<void>; fermer: () => void }) {
  const [texte, setTexte] = useState('');
  const [choisi, setChoisi] = useState<{ aliment?: Aliment; plat?: Plat } | null>(null);
  const [qte, setQte] = useState('');
  const [type, setType] = useState<TypeUnite>('g');
  const donnees = useLive(async () => {
    const [cat, usages, plats] = await Promise.all([depot.catalogue(), depot.usages(), depot.plats()]);
    return { cat, usages, plats };
  }, []);

  const resultats = useMemo(() => {
    if (!donnees) return [];
    return resultatsClasses(donnees.cat, texte, donnees.usages);
  }, [donnees, texte]);

  const plats = useMemo(() => {
    if (!props.avecPlats || !donnees) return [];
    const t = texte.trim().toLowerCase();
    const u = (id: string) => donnees.usages.get(id) ?? 0;
    return donnees.plats.filter((p) => !t || p.nom.toLowerCase().includes(t)).sort((a, b) => u(b.id) - u(a.id));
  }, [donnees, texte, props.avecPlats]);

  async function choisirAliment(a: Aliment) {
    const der = await derniereQuantite(a.id);
    const t = der?.type ?? a.uniteDefaut;
    setChoisi({ aliment: a });
    setType(t === 'u' && !a.poidsUnitaireG ? 'g' : t);
    setQte(der ? String(der.quantite).replace('.', ',') : t === 'u' ? '1' : '100');
  }

  async function choisirPlat(p: Plat) {
    const der = await derniereQuantite(p.id);
    setChoisi({ plat: p });
    setQte(der ? String(der.quantite).replace('.', ',') : '1');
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

  return (
    <Feuille titre={props.titre} fermer={props.fermer}>
      {choisi ? (
        <>
          <p><strong>{choisi.aliment?.nom ?? choisi.plat?.nom}</strong></p>
          <div class="qte">
            <input inputMode="decimal" autoFocus value={qte} onInput={(e) => setQte((e.target as HTMLInputElement).value)}
              aria-label={choisi.plat ? 'Échelle (1 = recette)' : 'Quantité'} />
            {choisi.aliment ? (
              <Bascule valeur={type} changer={basculer} options={[
                { v: 'g', l: 'g' },
                { v: 'u', l: choisi.aliment.libelleUnite ? `u (${choisi.aliment.libelleUnite})` : 'u', desactive: !choisi.aliment.poidsUnitaireG },
              ]} />
            ) : (
              <span class="doux">× recette</span>
            )}
          </div>
          {apercu && <p class="doux">{kcal(apercu.kcal)} · P {Math.round(apercu.proteinesG)} g · L {Math.round(apercu.lipidesG)} g · G {Math.round(apercu.glucidesG)} g</p>}
          <div class="grille2" style={{ marginTop: 12 }}>
            <button class="second" onClick={() => setChoisi(null)}>Retour</button>
            <button disabled={q === undefined || q <= 0} onClick={async () => {
              if (choisi.aliment) await props.valider({ genre: 'aliment', aliment: choisi.aliment, quantite: q!, type });
              else await props.valider({ genre: 'plat', plat: choisi.plat!, quantite: q! });
            }}>Ajouter</button>
          </div>
        </>
      ) : (
        <>
          <input type="search" placeholder="Rechercher un aliment" value={texte} onInput={(e) => setTexte((e.target as HTMLInputElement).value)} />
          {plats.length > 0 && (
            <ul class="liste">
              {plats.map((p) => (
                <li><button class="choix" onClick={() => choisirPlat(p)}>🍽 {p.nom}</button></li>
              ))}
            </ul>
          )}
          <ListeClassee resultats={resultats} usages={donnees?.usages} choisir={choisirAliment} avecKcal />
          {donnees && texte && resultats.length === 0 && <p class="doux">Aucun aliment trouvé.</p>}
        </>
      )}
    </Feuille>
  );
}

/**
 * Résultats de recherche en trois groupes : les plus utilisés, mes ingrédients (ajoutés ou importés),
 * puis la base Anses. Sans texte, seuls les deux premiers groupes sont proposés.
 */
export function resultatsClasses(cat: Map<string, Aliment>, texte: string, usages: Map<string, number>) {
  const vide = !texte.trim();
  const r = rechercherClasse(cat.values(), texte, usages, vide ? 400 : 80);
  return vide ? r.filter((x) => x.rang !== 'anses') : r;
}

export function ListeClassee(props: { resultats: { aliment: Aliment; rang: Rang }[]; usages?: Map<string, number>; choisir: (a: Aliment) => void; avecKcal?: boolean }) {
  const groupes: Rang[] = ['utilise', 'mes-ingredients', 'anses'];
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
                      <span class="etire">{a.favori ? '★ ' : ''}{a.nom}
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
