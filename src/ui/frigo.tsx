import { useState } from 'preact/hooks';
import { categorieDe, CATEGORIES, LIBELLES_CATEGORIE } from '../core/categories';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import { mettreAuFrigo, resteFrigo, retirerDuFrigo, viderFrigo, type ArticleFrigo } from '../data/frigo';
import { texteQuantite } from './changer';
import { Bascule, Feuille } from './commun';
import { nombre } from './format';
import { useLive } from './hooks';
import { Selecteur } from './selecteur';

export function Frigo() {
  const articles = useLive(async () => {
    const [enrs, entrees, cat, plats, plan] = await Promise.all([db.frigo.toArray(), db.entrees.toArray(), depot.catalogue(), depot.platsParId(), db.plan.get('plan')]);
    return resteFrigo(enrs, entrees, cat, plats, depot.idsMenusType(plan));
  }, []);
  const [ajout, setAjout] = useState(false);
  const [edition, setEdition] = useState<ArticleFrigo | null>(null);
  const [vider, setVider] = useState(false);
  if (!articles) return null;
  return (
    <>
      <p class="doux">Ce que tu as au frigo et dans les placards. Les propositions de repas et de menus l’utilisent en priorité, et ce que tu notes comme mangé est déduit tout seul.</p>
      <button class="large" style={{ marginBottom: '12px' }} onClick={() => setAjout(true)}>+ Ajouter un ingrédient</button>
      {articles.length === 0 && <div class="carte doux">Rien pour l’instant.</div>}
      {CATEGORIES.map((c) => {
        const l = articles.filter((a) => categorieDe(a.aliment) === c).sort((a, b) => a.aliment.nom.localeCompare(b.aliment.nom, 'fr'));
        return l.length > 0 && (
          <div class="carte" key={c}>
            <h2>{LIBELLES_CATEGORIE[c]}</h2>
            <ul class="liste">
              {l.map((a) => (
                <li key={a.aliment.id}><button class="choix entre" onClick={() => setEdition(a)}>
                  <span class="etire">{a.aliment.nom}</span><span class="doux droite">{a.resteG === undefined ? 'j’en ai' : texteQuantite(a.resteG, a.aliment)}</span>
                </button></li>
              ))}
            </ul>
          </div>
        );
      })}
      {articles.length > 0 && (vider ? (
        <div class="alerte">
          <p style={{ marginTop: 0 }}>Retirer les {articles.length} ingrédients de la liste ?</p>
          <div class="grille2"><button class="second" onClick={() => setVider(false)}>Non</button><button class="danger" onClick={async () => { await viderFrigo(); setVider(false); }}>Tout retirer</button></div>
        </div>
      ) : <button class="danger" onClick={() => setVider(true)}>Vider la liste</button>)}
      {ajout && (
        <Selecteur titre="Ajouter au frigo" quantiteFacultative fermer={() => setAjout(false)} valider={async (c) => {
          if (c.genre === 'aliment') await mettreAuFrigo(c.aliment.id, c.sansQuantite ? undefined : c.quantite, c.type);
          setAjout(false);
        }} />
      )}
      {edition && <EditionArticle key={edition.aliment.id} a={edition} fermer={() => setEdition(null)} />}
    </>
  );
}

function EditionArticle(props: { a: ArticleFrigo; fermer: () => void }) {
  const { aliment: a, resteG, enr } = props.a;
  const depart = enr.type === 'u' && a.poidsUnitaireG ? 'u' : 'g';
  const [type, setType] = useState<'g' | 'u'>(depart);
  const [q, setQ] = useState(resteG === undefined ? '' : String(Math.round(depart === 'u' ? (resteG / a.poidsUnitaireG!) * 10 : resteG * 10) / 10).replace('.', ','));
  const v = nombre(q);
  return (
    <Feuille titre={a.nom} fermer={props.fermer}>
      <p class="doux">Combien en reste-t-il ? Laisse vide si tu ne veux pas compter.</p>
      <div class="qte">
        <input inputMode="decimal" aria-label="Quantité restante" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <Bascule valeur={type} changer={setType} options={[{ v: 'g', l: 'g' }, { v: 'u', l: a.libelleUnite ?? 'u', desactive: !a.poidsUnitaireG }]} />
      </div>
      <div class="grille2" style={{ marginTop: '10px' }}>
        <button class="danger" onClick={async () => { await retirerDuFrigo(a.id); props.fermer(); }}>Je n’en ai plus</button>
        <button disabled={q.trim() !== '' && !(v! > 0)} onClick={async () => { await mettreAuFrigo(a.id, v, type); props.fermer(); }}>Enregistrer</button>
      </div>
    </Feuille>
  );
}
