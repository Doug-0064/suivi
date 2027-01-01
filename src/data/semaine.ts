import { ajouterJours, ecartJours, lundiDe, type Jour } from '../core/dates';
import { valeursPrevues } from '../core/paliers';
import { clePlan, type ChargeSemaine, type DisciplineRegulee } from '../core/plan';
import { proposerSemaine, type EntreeSemaine, type Proposition } from '../core/semaine';
import type { ValeursSeance } from '../core/seances';
import type { Base } from './db';
import { horodater, maintenant } from './db';
import type { EntreeRepas, Seance, SemaineEnr } from './modele';
import { lirePlanEnr } from './plan';

const actifs = <T extends { supprime?: boolean }>(l: T[]) => l.filter((e) => !e.supprime);

/** Rassemble ce qu'il faut pour préparer la semaine qui commence `lundi`. */
export async function entreeSemaine(base: Base, lundi: Jour, aujourdhui: Jour): Promise<EntreeSemaine | undefined> {
  const plan = await lirePlanEnr(base);
  if (!plan) return undefined;
  const [seances, bilans, objectifs, niveaux, semaines, reglees] = await Promise.all([
    base.seances.where('jour').between(ajouterJours(lundi, -42), lundi, true, false).toArray(),
    base.bilans.where('jour').between(ajouterJours(lundi, -35), lundi, true, false).toArray(),
    base.objectifsSportifs.toArray(),
    base.niveaux.toArray(),
    base.semaines.where('debut').below(lundi).toArray(),
    base.seances.filter((s) => !!s.planCle && (!!s.modifieMain || (s.statut !== 'prevue' && !s.supprime))).toArray(),
  ]);
  const niveauxSaisis: Partial<Record<DisciplineRegulee, ValeursSeance>> = {};
  for (const n of actifs(niveaux)) niveauxSaisis[n.discipline] = n.valeurs;
  const chargesPreparees: Record<Jour, ChargeSemaine> = {};
  for (const s of actifs(semaines)) if (s.statut === 'validee') chargesPreparees[s.debut] = s.charge;
  // Une séance du plan déjà faite, déplacée, modifiée ou supprimée à la main n'est pas reproposée.
  const cles = new Set(reglees.map((s) => s.planCle));
  return {
    lundi,
    aPartirDe: aujourdhui > lundi ? aujourdhui : undefined,
    planSeances: plan.seances.filter((s) => !cles.has(clePlan(s))),
    planSemaines: plan.semaines,
    chargesPreparees,
    historique: actifs(seances),
    bilans: actifs(bilans),
    objectifs: actifs(objectifs),
    niveauxSaisis,
  };
}

/**
 * Activités « a priori » d'une semaine à valider. La semaine en cours et la suivante sont ajustées à la fatigue et aux
 * sorties déjà faites ; les semaines plus lointaines restent celles du plan, et sans plan la semaine est vide.
 */
export async function preparerSemaine(base: Base, lundi: Jour, aujourdhui: Jour): Promise<Proposition> {
  if (lundi <= ajouterJours(lundiDe(aujourdhui), 7)) {
    const p = await proposer(base, lundi, aujourdhui);
    if (p) return p;
  }
  const e = await entreeSemaine(base, lundi, aujourdhui);
  const fin = ajouterJours(lundi, 6);
  return {
    lundi, mode: 'progression', charge: e?.planSemaines.find((s) => s.debut === lundi)?.charge ?? 'normale', signaux: [], raisons: [], avertissements: [], retirees: [],
    seances: (e?.planSeances ?? []).filter((s) => s.date >= (e!.aPartirDe ?? lundi) && s.date <= fin).map((s) => ({ ...s, valeursPlan: s.valeurs })),
  };
}

export async function semaineValidee(base: Base, lundi: Jour): Promise<boolean> {
  const s = await base.semaines.get(lundi);
  return !!s && !s.supprime && s.statut === 'validee';
}

/** Réglages de calcul d'une semaine : sans supplément de protéines si elle n'a pas été validée depuis la 3.2. */
export const reglagesSemaine = <C extends { proteinesBonusIntenseG: number }>(c: C, s: SemaineEnr | undefined): C => (s?.proteinesIntenses ? c : { ...c, proteinesBonusIntenseG: 0 });

/** Rouvre une semaine validée : ses activités redeviennent « a priori », ses repas restent en place jusqu'à la validation suivante. */
export async function rouvrirSemaine(base: Base, lundi: Jour): Promise<void> {
  const s = await base.semaines.get(lundi);
  if (s) await base.semaines.put({ ...s, supprime: true, modifieLe: maintenant() });
}

export async function proposer(base: Base, lundi: Jour, aujourdhui: Jour): Promise<Proposition | undefined> {
  const e = await entreeSemaine(base, lundi, aujourdhui);
  return e ? proposerSemaine(e) : undefined;
}

/**
 * Valide une proposition : crée les séances prévues (en remplaçant celles d'une préparation précédente
 * encore « prévues »), enregistre la semaine et crée les repas prévus en grisé d'après les menus type
 * (`avecMenusType` faux : les menus sont proposés à part, voir data/menus.ts).
 */
export async function validerSemaine(base: Base, p: Proposition, aujourdhui: Jour, avecMenusType = true): Promise<void> {
  const plan = await lirePlanEnr(base);
  const ftp = (await base.profil.get('profil'))?.ftpW;
  const depuis = aujourdhui > p.lundi ? aujourdhui : p.lundi;
  // Home trainer : durée et puissance prévues d'après les paliers ou le % de FTP, pour estimer le coût de la séance.
  const prevuDe = (s: Proposition['seances'][number]) => valeursPrevues(s.valeurs, s, ftp);
  const fin = ajouterJours(p.lundi, 6);
  const t = maintenant();
  await base.transaction('rw', [base.seances, base.semaines, base.entrees], async () => {
    const anciennes = actifs(await base.seances.where('jour').between(depuis, fin, true, true).toArray()).filter((s) => s.semaine === p.lundi && s.statut === 'prevue' && !s.modifieMain);
    await base.seances.bulkPut(anciennes.map((s) => ({ ...s, supprime: true, modifieLe: t })));
    // Une séance déjà faite ou annulée de cette semaine n'est pas recréée.
    const gardees = actifs(await base.seances.where('jour').between(depuis, fin, true, true).toArray()).filter((s) => s.semaine === p.lundi && (s.statut !== 'prevue' || s.modifieMain));
    await base.seances.bulkPut(
      p.seances.filter((s) => !gardees.some((g) => g.jour === s.date && g.type === s.type)).map((s) =>
        horodater<Seance>({
          jour: s.date,
          type: s.type,
          statut: 'prevue',
          prevu: prevuDe(s),
          travail: s.travail,
          nom: s.nom,
          objectif: s.objectif,
          detail: s.detail,
          dure: s.dure,
          fixe: s.fixe,
          ressentiPrevu: s.ressentiPrevu,
          pctFtp: s.pctFtp,
          paliers: s.paliers,
          planCle: clePlan(s),
          raison: s.raison,
          semaine: p.lundi,
        }),
      ),
    );
    const ancienne = await base.semaines.get(p.lundi);
    await base.semaines.put(
      horodater<SemaineEnr>({
        id: p.lundi,
        creeLe: ancienne?.creeLe,
        debut: p.lundi,
        statut: 'validee',
        proteinesIntenses: true,
        charge: p.charge,
        signaux: p.signaux,
        raisons: [...p.raisons, ...p.avertissements],
      }),
    );

    // Repas prévus : une fois par jour et par repas ; une ligne prévue supprimée ne revient pas.
    for (let j = depuis; avecMenusType && j <= fin; j = ajouterJours(j, 1)) {
      const jourSemaine = ecartJours(lundiDe(j), j);
      const existantes = await base.entrees.where('jour').equals(j).toArray();
      for (const m of plan?.menus.filter((x) => x.jour === jourSemaine) ?? []) {
        if (existantes.some((e) => e.repas === m.repas && e.platId === m.platId && e.origine !== 'ajoute')) continue;
        await base.entrees.put(horodater<EntreeRepas>({ jour: j, repas: m.repas, platId: m.platId, quantite: m.echelle, type: 'u', origine: 'prevu', confirme: false }));
      }
    }
  });
}
