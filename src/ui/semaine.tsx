import { useEffect, useState } from 'preact/hooks';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { feuillesResultats } from '../core/export-resultats';
import { LIBELLES_TRAVAIL } from '../core/plan';
import type { Proposition, SeanceProposee } from '../core/semaine';
import type { ValeursSeance } from '../core/seances';
import { db } from '../data/depot';
import * as depot from '../data/depot';
import { ecrireClasseur, telecharger } from '../data/excel';
import { lirePlanEnr } from '../data/plan';
import { proposer, validerSemaine } from '../data/semaine';
import { Feuille } from './commun';
import { dateLongue, nombre } from './format';
import { resumeValeurs } from './resume';

const CHAMPS: { cle: keyof ValeursSeance; libelle: string }[] = [
  { cle: 'dureeMin', libelle: 'min' },
  { cle: 'distanceKm', libelle: 'km' },
  { cle: 'denivelePositifM', libelle: 'm D+' },
  { cle: 'poidsSacKg', libelle: 'kg sac' },
];

/** La semaine proposée : chaque séance avec sa raison, modifiable ou retirable, puis « Valider ». */
export function SemaineProposee(props: { lundi: Jour; fermer: () => void }) {
  const [p, setP] = useState<Proposition | null | undefined>(undefined);
  const [retirees, setRetirees] = useState<Set<number>>(new Set());
  const [edition, setEdition] = useState<number | null>(null);
  useEffect(() => {
    proposer(db, props.lundi, jourLocal()).then((r) => setP(r ?? null));
  }, [props.lundi]);

  if (p === undefined) return <Feuille titre="Semaine proposée" fermer={props.fermer}><p class="doux">Calcul…</p></Feuille>;
  if (p === null) {
    return (
      <Feuille titre="Semaine proposée" fermer={props.fermer}>
        <p>Aucun plan importé : importe d'abord le fichier du plan (écran Plan).</p>
      </Feuille>
    );
  }
  const modifier = (i: number, s: SeanceProposee) => setP({ ...p, seances: p.seances.map((x, j) => (j === i ? s : x)) });
  async function valider() {
    await validerSemaine(db, { ...p!, seances: p!.seances.filter((_, i) => !retirees.has(i)) }, jourLocal());
    props.fermer();
  }
  const titre = { progression: 'Progression', maintien: 'Même niveau', allegee: 'Semaine allégée' }[p.mode];

  return (
    <Feuille titre={`Semaine du ${dateLongue(p.lundi)}`} fermer={props.fermer}>
      <p>
        <strong>{titre}</strong>
        <span class="doux"> · {p.charge === 'dure' ? 'montée en charge' : p.charge === 'allegee' ? 'semaine allégée' : 'semaine normale'}</span>
      </p>
      {p.signaux.length === 0 && !p.douleur && <p class="doux">Aucun signe de fatigue la semaine écoulée.</p>}
      {p.raisons.map((r) => <div class="alerte">{r}</div>)}
      {p.avertissements.map((r) => <div class="alerte">{r}</div>)}
      {p.retirees.map((r) => <p class="doux">Retirée : {r.seance.nom} ({r.raison}).</p>)}
      <ul class="liste">
        {p.seances.map((s, i) => (
          <li style={{ opacity: retirees.has(i) ? 0.4 : 1 }}>
            <div class="entre">
              <div>
                <strong>{dateLongue(s.date)}</strong> · {s.nom}
                {s.fixe && <span class="puce">fixe</span>} {s.dure && <span class="puce">dure</span>}
                <div class="doux">{LIBELLES_TRAVAIL[s.travail]} · {resumeValeurs(s.valeurs)}</div>
                {s.raison && <div class="doux">Pourquoi : {s.raison}</div>}
              </div>
            </div>
            <div class="ligne" style={{ justifyContent: 'flex-end' }}>
              {!retirees.has(i) && <button class="discret" onClick={() => setEdition(edition === i ? null : i)}>Modifier</button>}
              <button class="discret" onClick={() => { const r = new Set(retirees); r.has(i) ? r.delete(i) : r.add(i); setRetirees(r); }}>{retirees.has(i) ? 'Remettre' : 'Retirer'}</button>
            </div>
            {edition === i && (
              <div class="grille2">
                {CHAMPS.map((c) => (
                  <label><span>{c.libelle}</span>
                    <input inputMode="decimal" value={s.valeurs[c.cle] !== undefined ? String(s.valeurs[c.cle]).replace('.', ',') : ''}
                      onInput={(e) => modifier(i, { ...s, valeurs: { ...s.valeurs, [c.cle]: nombre((e.target as HTMLInputElement).value) }, raison: s.raison ? `${s.raison} (modifié)` : 'modifié à la main' })} />
                  </label>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {p.seances.length === 0 && <p class="doux">Le plan ne prévoit aucune séance cette semaine.</p>}
      <button style={{ width: '100%' }} onClick={valider}>Valider la semaine</button>
      <p class="doux">La validation crée les séances et les repas prévus. Tout reste modifiable ensuite dans l'écran Plan.</p>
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
  const s = await db.semaines.get(lundi);
  return !!s && !s.supprime;
}
