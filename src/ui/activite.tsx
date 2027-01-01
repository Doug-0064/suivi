import { useState } from 'preact/hooks';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { coutSeance, LIBELLES_SEANCE, sansDuree } from '../core/seances';
import { estIntense, valeursRetenues } from '../core/journee';
import { blocAu } from '../core/plan';
import * as depot from '../data/depot';
import { db } from '../data/depot';
import { contexteMenus } from '../data/menus';
import type { Seance } from '../data/modele';
import { lirePlanEnr } from '../data/plan';
import { ajusterJours, semaineRepas, validerActivites } from '../data/repas-semaine';
import { clesReglees, depuisProposition, seancesAffichees, supprimerSeance } from '../data/seances-plan';
import { preparerSemaine, rouvrirSemaine } from '../data/semaine';
import { apresAffichage } from './changer';
import { dateLongue, jourMois, kcal } from './format';
import { useLive } from './hooks';
import { DetailSeance } from './jour';
import { Navigation } from './journal';
import { contexteSeance, duree, resumeValeurs } from './resume';
import { FormulaireSeance } from './seance';

export const LIBELLE_CHARGE = { normale: 'semaine normale', dure: 'semaine de montée', allegee: 'semaine allégée' } as const;

/** Les activités d'une semaine : celles du plan (« a priori ») tant qu'elle n'est pas validée, puis celles enregistrées. */
async function donneesActivite(lundi: Jour, aujourdhui: Jour) {
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));
  const fin = jours[6];
  const [profil, c, pesees, plan, toutes, enr, cles] = await Promise.all([
    depot.lireProfil(), depot.lireCoefficients(), depot.pesees(), lirePlanEnr(db),
    db.seances.where('jour').between(lundi, fin, true, true).toArray(), db.semaines.get(lundi), clesReglees(),
  ]);
  const validee = !!enr && !enr.supprime;
  const aValider = !validee && fin >= aujourdhui;
  const proposition = aValider ? await preparerSemaine(db, lundi, aujourdhui) : undefined;
  const seances = jours.map((jour): Seance[] => {
    if (!proposition || jour < aujourdhui) return seancesAffichees(jour, toutes, plan, validee, cles, profil?.ftpW);
    // Ce qui a été noté ou modifié à la main reste ; le reste vient de la proposition.
    const gardees = toutes.filter((s) => !(s.semaine === lundi && s.statut === 'prevue' && !s.modifieMain));
    return [
      ...seancesAffichees(jour, gardees, undefined, true, cles, profil?.ftpW),
      ...proposition.seances.filter((s) => s.date === jour && !gardees.some((g) => !g.supprime && g.semaine === lundi && g.jour === jour && g.type === s.type)).map((s) => depuisProposition(s, profil?.ftpW)),
    ];
  });
  return {
    lundi, profil, c, pesees, plan, validee, aValider, proposition,
    charge: validee ? enr.charge : (proposition?.charge ?? plan?.semaines.find((s) => s.debut === lundi)?.charge),
    bloc: plan && (blocAu(plan.blocs, lundi) ?? blocAu(plan.blocs, fin)),
    jours: jours.map((jour, i) => {
      const ctx = contexteSeance(profil, pesees, c, jour);
      return {
        jour,
        seances: seances[i].map((s) => {
          const v = valeursRetenues(s);
          const r = ctx && v ? coutSeance(s.type, v, ctx, c, s) : undefined;
          const cout = r?.kcal ?? 0;
          return { s, cout, estime: r?.estime, sansDuree: !!v && sansDuree(s.type, v, s), duree: v?.dureeMin ?? 0, intense: estIntense(s, cout, c) };
        }),
      };
    }),
  };
}

export function Activite(props: { lundi?: Jour; ouvrirRepas: (lundi: Jour) => void; ouvrirPlan: () => void }) {
  const aujourdhui = jourLocal();
  const cetteSemaine = lundiDe(aujourdhui);
  const [lundi, setLundi] = useState(props.lundi ?? cetteSemaine);
  const d = useLive(() => donneesActivite(lundi, aujourdhui), [lundi, aujourdhui]);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [form, setForm] = useState<{ jour: Jour; seance?: Seance } | null>(null);
  const aller = (l: Jour) => { setLundi(l); setOuverte(null); window.scrollTo(0, 0); };
  const pret = d?.lundi === lundi ? d : undefined;
  const toutes = pret?.jours.flatMap((j) => j.seances).filter((x) => x.s.statut !== 'annulee') ?? [];
  const total = { min: toutes.reduce((t, x) => t + x.duree, 0), kcal: toutes.reduce((t, x) => t + x.cout, 0) };
  return (
    <>
      <Navigation quoi="Semaine" titre={`Semaine du ${jourMois(lundi)}`} precedent={() => aller(ajouterJours(lundi, -7))} suivant={() => aller(ajouterJours(lundi, 7))} />
      {lundi !== cetteSemaine && <p style={{ textAlign: 'center', margin: 0 }}><button class="discret" onClick={() => aller(cetteSemaine)}>Revenir à cette semaine</button></p>}
      {pret && (
        <>
          <p class="doux" style={{ textAlign: 'center' }}>
            {[pret.bloc ? `Bloc ${pret.bloc.nom}` : pret.plan?.blocs.length ? 'Hors des blocs du plan' : 'Aucun plan', pret.charge && pret.bloc ? LIBELLE_CHARGE[pret.charge] : ''].filter(Boolean).join(' · ')}
            {toutes.length > 0 && <><br />{toutes.length} activité{toutes.length > 1 ? 's' : ''}{total.min ? ` · ${duree(total.min)}` : ''}{total.kcal ? ` · ${kcal(total.kcal)}` : ''}</>}
          </p>
          <Validation key={lundi} d={pret} {...props} vide={!toutes.length} />
          {pret.jours.map((j) => (
            <div class="carte" key={j.jour}>
              <div class="entre">
                <h2 class="majuscule" style={{ margin: 0 }}>{dateLongue(j.jour)}</h2>
                {j.jour === aujourdhui && <span class="puce">aujourd’hui</span>}
              </div>
              {j.seances.length === 0 && <p class="doux" style={{ margin: '8px 0 0' }}>Repos</p>}
              <ul class="liste">
                {j.seances.map(({ s, cout, intense, estime, sansDuree: vide }) => (
                  <li key={s.id}>
                    <button class="choix entre" aria-expanded={ouverte === s.id} onClick={() => setOuverte(ouverte === s.id ? null : s.id)}>
                      <span class="etire">
                        <strong class={s.statut === 'annulee' ? 'barre-texte' : ''}>{s.nom ?? LIBELLES_SEANCE[s.type]}</strong>{s.statut === 'faite' && ' ✓'} {intense && <span class="puce">intense</span>}
                        <br />
                        <span class="doux">{[resumeValeurs(s.statut === 'faite' ? { ...s.prevu, ...s.reel } : s.prevu), cout > 0 ? `${estime ? 'environ ' : ''}${kcal(cout)}` : ''].filter(Boolean).join(' · ')}</span>
                        {vide && <><br /><span class="depasse">Durée à indiquer : cette activité compte 0 kcal</span></>}
                        {estime && <><br /><span class="doux">Valeur supposée. Pour être précis, indique {estime}.</span></>}
                      </span>
                      <span class="doux">{ouverte === s.id ? '▴' : '▾'}</span>
                    </button>
                    {ouverte === s.id && (
                      <>
                        <DetailSeance s={s} ftpW={pret.profil?.ftpW} />
                        <div class="ligne" style={{ justifyContent: 'flex-end' }}>
                          <button class="danger" onClick={() => supprimerSeance(s)}>Supprimer</button>
                          <button class="second" onClick={() => setForm({ jour: j.jour, seance: s })}>Modifier</button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              <div style={{ textAlign: 'right' }}><button class="discret" onClick={() => setForm({ jour: j.jour })}>+ Activité</button></div>
            </div>
          ))}
          {form && (
            <FormulaireSeance avecIntensite jour={form.jour} seance={form.seance} mode={form.seance?.statut === 'faite' ? 'faite' : 'prevue'} ctx={contexteSeance(pret.profil, pret.pesees, pret.c, form.jour)}
              c={pret.c} ftpW={pret.profil?.ftpW} fermer={() => setForm(null)} />
          )}
        </>
      )}
    </>
  );
}

function Validation(props: { d: Awaited<ReturnType<typeof donneesActivite>>; vide: boolean; ouvrirRepas: (l: Jour) => void; ouvrirPlan: () => void }) {
  const { d } = props;
  const [calcul, setCalcul] = useState(false);
  const [message, setMessage] = useState('');
  const p = d.proposition;
  async function lancer(f: () => Promise<unknown>) {
    setCalcul(true);
    setMessage('');
    await apresAffichage();
    try {
      await f();
    } catch (e) {
      console.error(e);
      setMessage('Le calcul n’a pas abouti. Réessaie ; tes activités sont conservées.');
    }
    setCalcul(false);
  }
  const valider = () => lancer(async () => {
    if (!(await validerActivites(d.lundi))) setMessage('Semaine validée, mais aucun repas n’a pu être calculé : il faut un profil et une pesée, ou tous les repas sont déjà notés.');
  });
  if (p) {
    return (
      <div class="carte">
        <h2>{calcul ? 'Calcul des repas…' : 'Semaine à valider'}</h2>
        <p class="doux">{props.vide ? 'Aucune activité prévue. Ajoute les tiennes jour par jour, ou prépare un plan.' : 'Voici les activités prévues a priori. Modifie-les si besoin, puis valide : les repas et la liste de courses sont alors calculés.'}</p>
        {[...p.raisons, ...p.avertissements].map((r) => <div class="alerte" key={r}>{r}</div>)}
        {p.retirees.map((r) => <p class="doux" key={r.seance.date + r.seance.nom}>Retirée : {r.seance.nom} ({r.raison}).</p>)}
        <button class="large" disabled={calcul} onClick={valider}>{calcul ? 'Calcul…' : 'Valider la semaine'}</button>
        {props.vide && <button class="second large" onClick={props.ouvrirPlan}>Préparer mon plan d’entraînement</button>}
        {message && <div class="alerte">{message}</div>}
      </div>
    );
  }
  if (!d.validee) return null;
  return (
    <div class="carte">
      <h2>Semaine validée ✓</h2>
      <ActivitesChangees lundi={d.lundi} occupe={calcul} ajuster={(jours) => lancer(() => ajusterJours(jours))} />
      <button class="large" onClick={() => props.ouvrirRepas(d.lundi)}>Voir les repas et les courses</button>
      {ajouterJours(d.lundi, 6) >= jourLocal() && <button class="discret large" disabled={calcul} onClick={() => lancer(() => rouvrirSemaine(db, d.lundi))}>Rouvrir la semaine</button>}
      {message && <div class="alerte">{message}</div>}
    </div>
  );
}

/** Prévient quand une activité a changé après le calcul des repas ; rien n'est modifié sans accord. */
function ActivitesChangees(props: { lundi: Jour; occupe: boolean; ajuster: (jours: Jour[]) => void }) {
  const jours = useLive(async () => {
    const [x, enr] = await Promise.all([contexteMenus(), db.semaines.get(props.lundi)]);
    return semaineRepas(x, props.lundi, jourLocal(), enr).jours.filter((j) => j.change).map((j) => j.jour);
  }, [props.lundi]);
  return jours?.length ? <AlerteChangement jours={jours} {...props} /> : null;
}

export function AlerteChangement(props: { jours: Jour[]; occupe: boolean; ajuster: (jours: Jour[]) => void }) {
  return (
    <div class="alerte">
      Tes activités ont changé depuis le calcul des repas ({props.jours.map((j) => dateLongue(j).split(' ').slice(0, 2).join(' ')).join(', ')}). Les plats peuvent rester, avec des quantités ajustées.
      <button class="second large" style={{ margin: '8px 0 0' }} disabled={props.occupe} onClick={() => props.ajuster(props.jours)}>{props.occupe ? 'Calcul…' : 'Ajuster les quantités'}</button>
    </div>
  );
}
