import { useMemo, useState } from 'preact/hooks';
import { apportPour, convertirQuantite, normaliser, quantiteEnGrammes, type TypeUnite } from '../core/aliments';
import { categorieDe, groupeEquivalence, LIBELLES_CATEGORIE, LIBELLES_GROUPE, versQuantite } from '../core/categories';
import { remplacants, type Remplacant } from '../core/remplacement';
import * as depot from '../data/depot';
import { lignesVue, modifierLigne, supprimerLigne, type LigneVue } from '../data/lignes';
import { contexteMenus, ingredientsHabituels } from '../data/menus';
import { texteQuantite } from './changer';
import { Bascule, Feuille } from './commun';
import type { DonneesJour } from './donnees';
import { kcal, nombre } from './format';
import { usePromesse } from './hooks';

const txt = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

/** Un aliment d'un repas : quantité, « Mangé », remplacement par un équivalent, suppression. */
export function EditionLigne(props: { l: LigneVue; d: DonneesJour; fermer: () => void }) {
  const { l, d } = props;
  const a = l.alimentId ? d.cat.get(l.alimentId) : undefined;
  const [qte, setQte] = useState(txt(l.quantite));
  const [type, setType] = useState<TypeUnite>(l.type);
  const [remplacer, setRemplacer] = useState(false);
  const q = nombre(qte);
  const valide = q !== undefined && q > 0;
  const change = valide && (q !== Math.round(l.quantite * 100) / 100 || type !== l.type);

  function basculer(t: TypeUnite) {
    if (a?.poidsUnitaireG && q !== undefined && t !== type) {
      const v = convertirQuantite(q, type, t, a);
      setQte(txt(t === 'g' ? Math.round(v) : v));
    }
    setType(t);
  }
  async function enregistrer(mange: boolean) {
    await modifierLigne(l, { ...(change ? { quantite: q!, type } : {}), ...(mange ? { confirme: true } : {}) });
    props.fermer();
  }
  const apercu = a && valide ? (() => { try { return apportPour(q!, type, a); } catch { return undefined; } })() : undefined;

  if (remplacer && a) return <Remplacer {...props} fermer={props.fermer} retour={() => setRemplacer(false)} />;
  return (
    <Feuille titre={l.nom} fermer={props.fermer}>
      <div class="qte">
        <input inputMode="decimal" aria-label="Quantité" value={qte} onInput={(e) => setQte((e.target as HTMLInputElement).value)} />
        {a && <Bascule valeur={type} changer={basculer} options={[{ v: 'g', l: 'g' }, { v: 'u', l: a.libelleUnite ?? 'u', desactive: !a.poidsUnitaireG }]} />}
      </div>
      {apercu && <p class="doux">{kcal(apercu.kcal)} · P {Math.round(apercu.proteinesG)} g · L {Math.round(apercu.lipidesG)} g · G {Math.round(apercu.glucidesG)} g</p>}
      {a && <button class="second large" onClick={() => setRemplacer(true)}>Remplacer par un autre aliment</button>}
      <div class="grille2">
        <button class="danger" onClick={async () => { await supprimerLigne(l); props.fermer(); }}>Supprimer</button>
        {l.confirme || d.futur ? (
          <button disabled={!change} onClick={() => enregistrer(false)}>Enregistrer</button>
        ) : (
          <button disabled={!valide} onClick={() => enregistrer(true)}>{change ? 'Mangé, à cette quantité' : 'Mangé'}</button>
        )}
      </div>
      {!l.confirme && !d.futur && change && <button class="discret large" onClick={() => enregistrer(false)}>Enregistrer sans noter comme mangé</button>}
      {l.confirme && !d.passe && <button class="discret large" onClick={async () => { await modifierLigne(l, { confirme: false }); props.fermer(); }}>Pas encore mangé, remettre en prévu</button>}
    </Feuille>
  );
}

/** Aliments équivalents, ceux du frigo d'abord. */
function Remplacer(props: { l: LigneVue; d: DonneesJour; fermer: () => void; retour: () => void }) {
  const { l, d } = props;
  const ancien = d.cat.get(l.alimentId!)!;
  const grammes = (() => { try { return quantiteEnGrammes(l.quantite, l.type, ancien); } catch { return 100; } })();
  const [texte, setTexte] = useState('');
  const [choisi, setChoisi] = useState<Remplacant | null>(null);
  const [corriger, setCorriger] = useState(true);
  const x = usePromesse(contexteMenus, []);
  const liste = useMemo(() => {
    if (!x) return [];
    const t = normaliser(texte.trim());
    // Sans recherche : le frigo et les aliments habituels ; avec recherche : tout le catalogue.
    const candidats = t ? [...x.cat.values()].filter((a) => !a.masque && t.split(/\s+/).every((m) => a.nomNorm.includes(m))) : ingredientsHabituels(x).map((i) => i.aliment);
    return remplacants(ancien, grammes, candidats, x.frigo, x.usages);
  }, [x, texte]);
  // Correction d'huile : sur la ligne d'huile du repas, sinon un ajout d'huile d'olive.
  const huile = d.lignes.find((y) => y.entree.repas === l.entree.repas && y.cle !== l.cle && y.alimentId && /^huile/.test(d.cat.get(y.alimentId)?.nomNorm ?? ''));
  const huilePossible = choisi && choisi.huileG !== 0 && (huile || choisi.huileG > 0);
  const cuilleres = (g: number) => `${txt(Math.abs(g) / 10)} c. à s.`;

  async function valider() {
    const r = choisi!;
    const deltaHuile = corriger && huilePossible ? r.huileG : 0;
    await modifierLigne(l, { alimentId: r.aliment.id, ...versQuantite(r.grammes, r.aliment) });
    if (deltaHuile) {
      // Le repas a pu être déplié en lignes séparées : on relit la ligne d'huile dans la base.
      const [entrees, plats, cat] = await Promise.all([depot.entreesDuJour(d.jour), depot.platsParId(), depot.catalogue()]);
      const vues = lignesVue(entrees, cat, plats, depot.idsMenusType(d.plan));
      const h = vues.find((y) => y.entree.repas === l.entree.repas && y.alimentId === huile?.alimentId);
      if (h) {
        const a = cat.get(h.alimentId!)!;
        const g = quantiteEnGrammes(h.quantite, h.type, a) + deltaHuile;
        if (g < 3) await supprimerLigne(h);
        else await modifierLigne(h, versQuantite(g, a));
      } else if (deltaHuile > 0) {
        const olive = cat.get('ciqual:17270')!;
        await depot.ajouterEntree({ jour: d.jour, repas: l.entree.repas, alimentId: olive.id, ...versQuantite(deltaHuile, olive), origine: 'modifie', ...(l.confirme ? {} : { confirme: false }) });
      }
    }
    props.fermer();
  }

  if (choisi) {
    return (
      <Feuille titre="Remplacer" fermer={props.fermer}>
        <p>{ancien.nom} ({Math.round(grammes)} g)<br /><strong>→ {choisi.aliment.nom} : {texteQuantite(choisi.grammes, d.cat.get(choisi.aliment.id))}</strong></p>
        {choisi.reduite && <p class="doux">C’est moins que l’équivalent exact : la portion s’arrête à une quantité raisonnable, ou à ce qui reste au frigo.</p>}
        {huilePossible && (
          <label class="ligne">
            <input type="checkbox" checked={corriger} onChange={(e) => setCorriger((e.target as HTMLInputElement).checked)} />
            {choisi.huileG > 0 ? `Plus maigre : ajouter ${cuilleres(choisi.huileG)} d’huile` : `Plus gras : retirer jusqu’à ${cuilleres(choisi.huileG)} d’huile`}
          </label>
        )}
        <div class="grille2">
          <button class="second" onClick={() => setChoisi(null)}>Retour</button>
          <button onClick={valider}>Remplacer</button>
        </div>
      </Feuille>
    );
  }
  const groupes: [string, Remplacant[]][] = [
    ['Dans mon frigo', liste.filter((r) => r.auFrigo)],
    [`Équivalents (${LIBELLES_GROUPE[groupeEquivalence(ancien)] ?? LIBELLES_CATEGORIE[categorieDe(ancien)].toLowerCase()})`, liste.filter((r) => !r.auFrigo && r.memeGroupe)],
    ['Proches', liste.filter((r) => !r.auFrigo && !r.memeGroupe)],
  ];
  return (
    <Feuille titre={`Remplacer « ${ancien.nom} »`} fermer={props.fermer}>
      <button class="discret" onClick={props.retour}>‹ Retour</button>
      <input type="search" placeholder="Chercher un autre équivalent" value={texte} onInput={(e) => setTexte((e.target as HTMLInputElement).value)} />
      {!x && <p class="doux">Recherche…</p>}
      {x && liste.length === 0 && <p class="doux">Aucun équivalent trouvé. Pour un aliment d’un autre type, supprime cette ligne puis ajoute l’autre avec « + ».</p>}
      {groupes.map(([titre, l2]) => l2.length > 0 && (
        <section>
          <p class="doux groupe">{titre}</p>
          <ul class="liste">
            {l2.map((r) => {
              return (
                <li key={r.aliment.id}><button class="choix entre" onClick={() => setChoisi(r)}>
                  <span class="etire">{r.aliment.nom}</span>
                  <span class="doux droite">{texteQuantite(r.grammes, d.cat.get(r.aliment.id))}{r.huileG ? <><br />huile {r.huileG > 0 ? '+' : '−'}{cuilleres(r.huileG)}</> : null}</span>
                </button></li>
              );
            })}
          </ul>
        </section>
      ))}
    </Feuille>
  );
}
