import { normaliser } from '../core/aliments';
import { lundiDe, type Jour } from '../core/dates';
import { NOUVEAU_PLAT, NOUVEL_ALIMENT, type AlimentConnu, type PlanLu } from '../core/import-plan';
import { completerPlan, type Niveaux } from '../core/entrainement';
import type { BlocPlan, ChargeSemaine, MenuType } from '../core/plan';
import type { Base } from './db';
import { idAlimentPlat } from './catalogue';
import { horodater, maintenant, nouvelId } from './db';
import { enregistrerAliments } from './depot';
import type { PlanEnr, Plat, Reglages } from './modele';

export const ID_PLAN = 'plan';

/** Le plan tel qu'enregistré, pour le modifier ou l'exporter. */
export async function lirePlanBrut(base: Base): Promise<PlanEnr | undefined> {
  const p = await base.plan.get(ID_PLAN);
  return p && !p.supprime ? p : undefined;
}

/** Le plan avec les activités « a priori » de toutes les semaines des blocs. */
export async function lirePlanEnr(base: Base): Promise<PlanEnr | undefined> {
  const [p, niveaux] = await Promise.all([lirePlanBrut(base), base.niveaux.toArray()]);
  const n: Niveaux = {};
  for (const x of niveaux) if (!x.supprime) n[x.discipline] = x.valeurs;
  return p && completerPlan(p, n);
}

/** Modifie le plan dans l'application ; il est créé s'il n'y en a pas encore. */
export async function modifierPlan(base: Base, champs: (p: PlanEnr) => Partial<Pick<PlanEnr, 'blocs' | 'semaines' | 'semaineType'>>): Promise<void> {
  await base.transaction('rw', base.plan, async () => {
    const p: PlanEnr = (await lirePlanBrut(base)) ?? { id: ID_PLAN, creeLe: maintenant(), modifieLe: '', importeLe: '', blocs: [], semaines: [], seances: [], menus: [] };
    await base.plan.put(horodater<PlanEnr>({ ...p, ...champs(p) }));
  });
}

/** Charge d'une semaine, commune à toutes les activités. Les séances importées sont réduites si on l'allège à la main. */
export const changerCharge = (base: Base, lundi: Jour, charge: ChargeSemaine) =>
  modifierPlan(base, (p) => {
    const avant = p.semaines.find((s) => s.debut === lundi);
    // Déjà allégée par le fichier : ses séances importées le sont aussi, on ne les réduit pas deux fois.
    const reduite = charge === 'allegee' && (avant?.charge !== 'allegee' || !!avant.reduite);
    const { reduite: _, ...reste } = avant ?? { debut: lundi };
    return { semaines: [...p.semaines.filter((s) => s.debut !== lundi), { ...reste, charge, ...(reduite ? { reduite } : {}) }].sort((a, b) => a.debut.localeCompare(b.debut)) };
  });

/** Aliments connus pour résoudre les noms du fichier : catalogue fusionné (Ciqual + application). */
export function alimentsConnus(cat: Map<string, { id: string; nom: string; source: AlimentConnu['source']; poidsUnitaireG?: number; masque?: boolean }>): AlimentConnu[] {
  return [...cat.values()].filter((a) => !a.masque).map((a) => ({ id: a.id, nom: a.nom, source: a.source, poidsUnitaireG: a.poidsUnitaireG }));
}

/** Un fichier sans aucun objectif de bloc (ancien modèle) n'efface pas ceux saisis dans l'application. */
function avecObjectifs(lus: BlocPlan[], anciens: BlocPlan[] = []): BlocPlan[] {
  if (lus.some((b) => b.velo || b.rando || b.typeRando)) return lus;
  return lus.map((b) => {
    const a = anciens.find((x) => normaliser(x.nom) === normaliser(b.nom));
    return a ? { ...b, ...(a.velo && { velo: a.velo }), ...(a.rando && { rando: a.rando }), ...(a.typeRando && { typeRando: a.typeRando }) } : b;
  });
}

export interface BilanImportPlan {
  alimentsAjoutes: number;
  alimentsMisAJour: number;
  platsAjoutes: number;
  platsMisAJour: number;
  seancesRetirees: number;
}

/**
 * Applique un plan lu. Seuls les onglets présents remplacent l'existant. Les séances déjà créées
 * à partir de demain, encore « prévues », sont retirées ; les séances passées ou faites ne sont jamais touchées.
 */
export async function appliquerPlan(base: Base, lu: PlanLu, aujourdhui: Jour): Promise<BilanImportPlan> {
  const bilan: BilanImportPlan = { alimentsAjoutes: 0, alimentsMisAJour: 0, platsAjoutes: 0, platsMisAJour: 0, seancesRetirees: 0 };
  await base.transaction('rw', [base.aliments, base.plats, base.reglages, base.plan, base.seances, base.semaines], async () => {
    // 1. Aliments de l'onglet Aliments.
    const idsAliments = new Map<string, string>();
    if (lu.aliments.length) {
      const r = await enregistrerAliments(lu.aliments, base);
      bilan.alimentsAjoutes = r.ajoutes;
      bilan.alimentsMisAJour = r.misAJour;
      lu.aliments.forEach((a, i) => idsAliments.set(NOUVEL_ALIMENT + normaliser(a.nom), r.ids[i]));
    }

    // 2. Plats, mis à jour par nom. Les identifiants sont fixés d'abord : un menu peut citer une recette du fichier.
    const existants = new Map((await base.plats.toArray()).filter((p) => !p.supprime).map((p) => [normaliser(p.nom), p]));
    const idsPlats = new Map(lu.plats.map((p) => [normaliser(p.nom), existants.get(normaliser(p.nom))?.id ?? nouvelId()]));
    const id = (x: string) => (x.startsWith(NOUVEAU_PLAT) ? idAlimentPlat(idsPlats.get(x.slice(NOUVEAU_PLAT.length))!) : (idsAliments.get(x) ?? x));
    for (const p of lu.plats) {
      const ancien = existants.get(normaliser(p.nom));
      if (ancien) bilan.platsMisAJour++;
      else bilan.platsAjoutes++;
      const plat = horodater<Plat>({ ...ancien, id: idsPlats.get(normaliser(p.nom)), nom: p.nom, nature: p.nature ?? ancien?.nature, repasHabituel: p.repas ?? ancien?.repasHabituel, lignes: p.lignes.map((l) => ({ ...l, alimentId: id(l.alimentId) })) });
      await base.plats.put(plat);
      existants.set(normaliser(p.nom), plat);
    }

    // 3. Plafonds hebdomadaires.
    if (lu.presents.has('Plafonds')) {
      const r = await base.reglages.get('reglages');
      await base.reglages.put(
        horodater<Reglages>({ ...r, id: 'reglages', coefficients: r?.coefficients ?? ({} as Reglages['coefficients']), plafondsHebdo: lu.plafonds.map((p) => ({ ...p, alimentId: id(p.alimentId) })) }),
      );
    }

    // 4. Plan : blocs, semaines, séances, menus type.
    const { supprime: _supprime, ...ancien } = (await base.plan.get(ID_PLAN)) ?? ({} as Partial<PlanEnr>);
    const menus: MenuType[] = lu.menus.map((m) => ({ jour: m.jour, repas: m.repas, echelle: m.echelle, platId: existants.get(normaliser(m.plat))!.id }));
    await base.plan.put(
      horodater<PlanEnr>({
        ...ancien,
        id: ID_PLAN,
        importeLe: maintenant(),
        blocs: lu.presents.has('Blocs') ? avecObjectifs(lu.blocs, ancien.blocs) : (ancien.blocs ?? []),
        semaines: lu.presents.has('Semaines') ? lu.semaines : (ancien.semaines ?? []),
        seances: lu.presents.has('Seances') ? lu.seances : (ancien.seances ?? []),
        semaineType: lu.presents.has('Semaine type') ? lu.semaineType : ancien.semaineType,
        menus: lu.presents.has('Menus type') ? menus : (ancien.menus ?? []),
      }),
    );

    // 5. Nouveau calendrier : les séances futures encore prévues sont retirées, et les semaines à venir sont à repréparer.
    if (lu.presents.has('Seances')) {
      const t = maintenant();
      const futures = (await base.seances.where('jour').above(aujourdhui).toArray()).filter((s) => !s.supprime && s.statut === 'prevue' && (s.semaine || s.planCle));
      await base.seances.bulkPut(futures.map((s) => ({ ...s, supprime: true, modifieLe: t })));
      // Les séances de l'ancien plan ne masquent pas celles du nouveau.
      const liees = (await base.seances.where('jour').above(aujourdhui).toArray()).filter((s) => s.planCle && s.supprime);
      await base.seances.bulkPut(liees.map((s) => ({ ...s, planCle: undefined, modifieLe: t })));
      bilan.seancesRetirees = futures.length;
      const semaines = (await base.semaines.where('debut').aboveOrEqual(lundiDe(aujourdhui)).toArray()).filter((s) => !s.supprime);
      await base.semaines.bulkPut(semaines.map((s) => ({ ...s, supprime: true, modifieLe: t })));
    }
  });
  return bilan;
}
