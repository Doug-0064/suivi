import { useEffect, useState } from 'preact/hooks';
import { categorieDe } from '../core/categories';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { feuillesResultats } from '../core/export-resultats';
import type { NomRepas } from '../core/frigo';
import type { JourGenere } from '../core/menus';
import { ajusterPaliers, decrirePalier, valeursPrevues } from '../core/paliers';
import { LIBELLES_TRAVAIL } from '../core/plan';
import type { Proposition, SeanceProposee } from '../core/semaine';
import type { ValeursSeance } from '../core/seances';
import { db } from '../data/depot';
import * as depot from '../data/depot';
import { ecrireClasseur, telecharger } from '../data/excel';
import { appliquerMenus, contexteMenus, proposerMenus } from '../data/menus';
import { lirePlanEnr } from '../data/plan';
import { proposer, validerSemaine } from '../data/semaine';
import { ApercuJour, apresAffichage, totalLignes } from './changer';
import { Champ, Feuille } from './commun';
import { dateLongue, jourMois, nombre } from './format';
import { usePromesse } from './hooks';
import { resumeValeurs } from './resume';

const CHAMPS: { cle: keyof ValeursSeance; libelle: string }[] = [
  { cle: 'dureeMin', libelle: 'Durée (min)' },
  { cle: 'distanceKm', libelle: 'Distance (km)' },
  { cle: 'denivelePositifM', libelle: 'Dénivelé positif (m)' },
  { cle: 'poidsSacKg', libelle: 'Sac (kg)' },
];

/** La semaine proposée, en deux étapes : les séances, puis les menus. Rien n'est enregistré avant « Valider ». */
export function SemaineProposee(props: { lundi: Jour; fermer: () => void }) {
  const [p, setP] = useState<Proposition | null | undefined>(undefined);
  const [retirees, setRetirees] = useState<Set<number>>(new Set());
  const [edition, setEdition] = useState<number | null>(null);
  const [etape, setEtape] = useState<'seances' | 'menus'>('seances');
  useEffect(() => {
    proposer(db, props.lundi, jourLocal()).then((r) => {
      setP(r ?? null);
      if (!r) setEtape('menus');
    });
  }, [props.lundi]);

  const titre = `Semaine du ${jourMois(props.lundi)}`;
  if (p === undefined) return <Feuille titre={titre} fermer={props.fermer}><p class="doux">Calcul…</p></Feuille>;
  const retenues = p ? p.seances.filter((_, i) => !retirees.has(i)) : [];
  if (etape === 'menus') return <EtapeMenus lundi={props.lundi} titre={titre} proposition={p ? { ...p, seances: retenues } : null} retour={p ? () => setEtape('seances') : undefined} fermer={props.fermer} />;
  if (!p) return null;

  const modifier = (i: number, s: SeanceProposee) => setP({ ...p, seances: p.seances.map((x, j) => (j === i ? s : x)) });
  const mode = { progression: 'Progression', maintien: 'Même niveau', allegee: 'Semaine allégée' }[p.mode];

  return (
    <Feuille titre={titre} fermer={props.fermer}>
      <p class="etape">Étape 1 sur 2 : les séances</p>
      <p>
        <strong>{mode}</strong>
        <span class="doux"> · {p.charge === 'dure' ? 'montée en charge' : p.charge === 'allegee' ? 'semaine allégée' : 'semaine normale'}</span>
      </p>
      {p.signaux.length === 0 && !p.douleur && <p class="doux">Aucun signe de fatigue la semaine écoulée.</p>}
      {p.raisons.map((r) => <div class="alerte">{r}</div>)}
      {p.avertissements.map((r) => <div class="alerte">{r}</div>)}
      {p.retirees.map((r) => <p class="doux">Retirée : {r.seance.nom} ({r.raison}).</p>)}
      <ul class="liste">
        {p.seances.map((s, i) => (
          <li key={i} style={{ opacity: retirees.has(i) ? 0.4 : 1 }}>
            <strong class="majuscule" style={{ display: 'block' }}>{dateLongue(s.date)}</strong>
            {s.nom} {s.fixe && <span class="puce">fixe</span>} {s.dure && <span class="puce">dure</span>}
            <div class="doux">{LIBELLES_TRAVAIL[s.travail]} · {resumeValeurs(s.valeurs)}</div>
            {!!s.paliers?.length && <div class="doux">{s.paliers.map((x) => decrirePalier(x)).join(' ; ')}</div>}
            {s.raison && <div class="doux">Pourquoi : {s.raison}</div>}
            <div class="ligne" style={{ justifyContent: 'flex-end' }}>
              {!retirees.has(i) && <button class="discret" onClick={() => setEdition(edition === i ? null : i)}>Modifier</button>}
              <button class="discret" onClick={() => { const r = new Set(retirees); r.has(i) ? r.delete(i) : r.add(i); setRetirees(r); }}>{retirees.has(i) ? 'Remettre' : 'Retirer'}</button>
            </div>
            {edition === i && (
              <div class="grille2">
                {CHAMPS.map((c) => (
                  <Champ libelle={c.libelle}>
                    <input inputMode="decimal" value={s.valeurs[c.cle] !== undefined ? String(s.valeurs[c.cle]).replace('.', ',') : ''}
                      onChange={(e) => {
                        const v = nombre((e.target as HTMLInputElement).value);
                        modifier(i, {
                          ...s,
                          valeurs: { ...s.valeurs, [c.cle]: v, ...(c.cle === 'dureeMin' && s.paliers ? { puissanceW: undefined } : {}) },
                          // Les paliers suivent la nouvelle durée.
                          ...(c.cle === 'dureeMin' && v && s.paliers ? { paliers: ajusterPaliers(s.paliers, v) } : {}),
                          raison: 'modifié à la main',
                        });
                      }} />
                  </Champ>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {p.seances.length === 0 && <p class="doux">Le plan ne prévoit aucune séance sur les jours qui restent.</p>}
      <button class="large" onClick={() => setEtape('menus')}>Continuer : les menus</button>
    </Feuille>
  );
}

function EtapeMenus(props: { lundi: Jour; titre: string; proposition: Proposition | null; retour?: () => void; fermer: () => void }) {
  const { proposition: p } = props;
  const x = usePromesse(contexteMenus, []);
  const [menus, setMenus] = useState<JourGenere[] | null>(null);
  const [calcul, setCalcul] = useState(true);
  const [avec, setAvec] = useState(true);
  const [ecartes, setEcartes] = useState<string[]>([]);
  const [graine, setGraine] = useState(0);
  const aujourdhui = jourLocal();
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(props.lundi, i)).filter((j) => j >= aujourdhui);

  // L'objectif de chaque jour tient compte des séances retenues à l'étape 1 et de celles déjà faites ou ajoutées à la main.
  const seances = () => {
    if (!p || !x) return undefined;
    return new Map(jours.map((j) => [j, [
      ...x.seances.filter((s) => s.jour === j && !s.supprime && !(s.semaine === p.lundi && s.statut === 'prevue' && !s.modifieMain)),
      ...p.seances.filter((s) => s.date === j).map((s) => ({ type: s.type, statut: 'prevue' as const, prevu: valeursPrevues(s.valeurs, s, x.profil?.ftpW) })),
    ]]));
  };
  async function calculer(g: number) {
    if (!x) return;
    setCalcul(true);
    await apresAffichage();
    setMenus(proposerMenus(x, { jours, graine: g, eviter: ecartes, seances: seances() }));
    setGraine(g);
    setCalcul(false);
  }
  useEffect(() => {
    calculer(0);
  }, [x]);

  async function autreIdee(j: JourGenere, repas: NomRepas) {
    if (!x || !menus) return;
    setCalcul(true);
    await apresAffichage();
    const ancien = j.repas.find((r) => r.repas === repas)!;
    const evites = [...ecartes, ancien.cle];
    // Le contexte contient les autres repas de la proposition : le remplaçant complète la journée et la semaine.
    const autres = menus.flatMap((m) => m.repas.filter((r) => !(m.jour === j.jour && r.repas === repas)).map((r) => ({ jour: m.jour, r })));
    const remplaces = new Set(menus.flatMap((m) => m.repas.map((r) => `${m.jour}|${r.repas}`)));
    const h = { creeLe: '', modifieLe: '' };
    const x2 = {
      ...x,
      entrees: [
        ...x.entrees.filter((e) => e.confirme !== false || !remplaces.has(`${e.jour}|${e.repas}`)),
        ...autres.flatMap(({ jour, r }, n) => r.lignes.map((l, k) => ({ id: `essai${n}-${k}`, ...h, jour, repas: r.repas, alimentId: l.alimentId, quantite: l.grammes, type: 'g' as const, origine: 'prevu' as const, confirme: false }))),
      ],
      proposes: [...x.proposes, ...autres.map(({ jour, r }, n) => ({ id: `essai${n}`, ...h, jour, repas: r.repas, cle: r.cle, nom: r.nom, lignes: r.lignes }))],
    };
    const [neuf] = proposerMenus(x2, { jours: [j.jour], repas: [repas], eviter: evites, graine: graine + evites.length, seances: seances() });
    const r = neuf?.repas[0];
    if (r) {
      setMenus(menus.map((m) => {
        if (m.jour !== j.jour) return m;
        const repasJour = m.repas.map((y) => (y.repas === repas ? r : y));
        const t = totalLignes(repasJour.flatMap((y) => y.lignes), x.cat);
        const legumes = (y: typeof r) => y.lignes.filter((l) => categorieDe(x.cat.get(l.alimentId)!) === 'legume').reduce((s, l) => s + l.grammes, 0);
        return { ...m, repas: repasJour, totaux: t, ecarts: neuf.ecarts, legumesG: m.legumesG + legumes(r) - legumes(ancien) };
      }));
      setEcartes(evites);
    }
    setCalcul(false);
  }
  async function valider() {
    if (p) await validerSemaine(db, p, aujourdhui, false);
    if (avec && menus) await appliquerMenus(menus);
    props.fermer();
  }

  return (
    <Feuille titre={props.titre} fermer={props.fermer}>
      <p class="etape">{p ? 'Étape 2 sur 2 : les menus' : 'Les menus'}</p>
      {!p && <p class="doux">Aucun plan importé : seuls les menus sont proposés.</p>}
      <p class="doux">Construits d’abord avec ce que tu manges le plus et ce que tu as au frigo, puis avec des aliments de saison. Les repas déjà mangés ne bougent pas ; les menus déjà prévus sont remplacés.</p>
      <label class="case"><input type="checkbox" checked={avec} onChange={() => setAvec(!avec)} /><span class="etire">Ajouter ces menus à la semaine</span></label>
      {(!menus || !x) && <p>Calcul des menus…</p>}
      {avec && menus && x && (
        <>
          {menus.length === 0 && <div class="alerte">Pas de menu à proposer : il faut un profil et une pesée, ou la semaine est déjà mangée.</div>}
          {menus.map((j) => <ApercuJour key={j.jour} j={j} cat={x.cat} titre={dateLongue(j.jour)} occupe={calcul} autre={(r) => autreIdee(j, r)} />)}
          {menus.length > 0 && <button class="second large" disabled={calcul} onClick={() => calculer(graine + 1)}>{calcul ? 'Calcul…' : 'Refaire tous les menus'}</button>}
        </>
      )}
      <div class={props.retour ? 'grille2' : ''} style={{ marginTop: '10px' }}>
        {props.retour && <button class="second" onClick={props.retour}>Retour aux séances</button>}
        <button class="large" disabled={calcul || (!p && !(avec && menus?.length))} onClick={valider}>Valider la semaine</button>
      </div>
      <p class="doux">Après validation, tout reste modifiable, et la liste de courses est dans Plus › Liste de courses.</p>
    </Feuille>
  );
}

/** Export des résultats pour réviser le plan, par exemple avec Claude. */
export async function exporterResultats() {
  const [seances, bilans, pesees, semaines, objectifs, plan, c] = await Promise.all([
    db.seances.toArray(), db.bilans.toArray(), depot.pesees(), db.semaines.toArray(), depot.objectifsSportifs(), lirePlanEnr(db), depot.lireCoefficients(),
  ]);
  const actifs = <T extends { supprime?: boolean }>(l: T[]) => l.filter((x) => !x.supprime);
  const feuilles = feuillesResultats({
    seances: actifs(seances),
    planParJour: new Map((plan?.seances ?? []).map((s) => [`${s.date}|${s.type}`, s.valeurs])),
    bilans: actifs(bilans),
    pesees,
    semaines: actifs(semaines),
    objectifs,
    c,
  });
  telecharger(await ecrireClasseur(feuilles), `suivi-resultats-${jourLocal()}.xlsx`);
}

/** Lundi de la semaine suivante, et si elle est déjà préparée. */
export async function semaineSuivantePreparee(): Promise<boolean> {
  const lundi = ajouterJours(lundiDe(jourLocal()), 7);
  const [s, menus] = await Promise.all([db.semaines.get(lundi), db.menusProposes.where('jour').between(lundi, ajouterJours(lundi, 6), true, true).toArray()]);
  return (!!s && !s.supprime) || menus.some((m) => !m.supprime && !m.annule);
}
