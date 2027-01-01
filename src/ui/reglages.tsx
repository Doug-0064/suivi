import { useEffect, useState } from 'preact/hooks';
import type { Periode } from '../core/dates';
import type { ObjectifPoids } from '../core/objectif';
import { COEFFICIENTS_DEFAUT, type Coefficients } from '../core/reglages';
import * as depot from '../data/depot';
import { Champ } from './commun';
import { kg, nombre } from './format';
import { tendance } from '../core/poids';
import { usePromesse } from './hooks';
import { HistoriqueRecalages } from './recalage';

const LIBELLES: Partial<Record<keyof Coefficients, string>> = {
  proteinesG: 'Protéines par jour (g)',
  proteinesBonusIntenseG: 'Protéines en plus les jours intenses (g)',
  seuilSeanceIntenseKcal: 'Activité intense à partir de (kcal)',
  glucidesPalierG: 'Palier de glucides nets (g)',
  glucidesBonusSeanceLongueG: 'Glucides en plus si séances > 2 h (g)',
  lipidesMinG: 'Lipides minimum (g)',
  legumesMinG: 'Légumes par jour dans les menus : minimum (g)',
  legumesMaxG: 'Légumes par jour dans les menus : maximum (g)',
  plafondDeficit: 'Plafond de déficit (kcal/jour)',
  facteurActivite: "Facteur d'activité",
  kcalParKg: 'kcal par kg',
  ftpEstimeeWKg: 'Home trainer : FTP supposée si elle n’est pas saisie (W/kg)',
  randoKcalParKgKm: 'Randonnée : kcal par kg et par km',
  randoRendementMontee: 'Randonnée : diviseur de la montée',
  randoMajorationDescente: 'Randonnée : majoration descente (0,15 = 15 %)',
  skiRendementMontee: 'Ski : diviseur de la montée',
  skiKcalParMinute: 'Ski : kcal par minute',
  metRenforcement: 'MET renforcement',
  metCardioEndurance: 'MET cardio endurance',
  metCardioIntervalles: 'MET cardio intervalles',
  facteurMet: 'Facteur MET (1,05)',
  veloMasseKg: 'Vélo : masse du vélo (kg)',
  veloCrr: 'Vélo : coefficient de roulement',
  veloCdA: 'Vélo : CdA (m²)',
  veloDensiteAir: "Vélo : densité de l'air",
  veloRendement: 'Vélo : rendement',
  veloEcartAlerte: 'Vélo : écart d’alerte (0,25 = 25 %)',
  constanteTendanceJours: 'Tendance : constante (jours)',
  seuilPerteRapideKgSem: 'Alerte perte rapide (kg/sem.)',
  seuilStagnationKgSem: 'Alerte stagnation (kg/sem.)',
  seuilRepriseKg: 'Alerte reprise (kg)',
  joursSansPesee: 'Rappel sans pesée (jours)',
  seanceLongueMin: 'Séance longue au-delà de (min)',
};

export function Reglages() {
  const charge = usePromesse(async () => {
    const [profil, c, pesees] = await Promise.all([depot.lireProfil(), depot.lireCoefficients(), depot.pesees()]);
    return { profil, c, tendanceKg: tendance(pesees, c).at(-1)?.tendance };
  }, []);
  const [taille, setTaille] = useState('');
  const [ftp, setFtp] = useState('');
  const [naissance, setNaissance] = useState('');
  const [objectifs, setObjectifs] = useState<ObjectifPoids[]>([]);
  const [maintiens, setMaintiens] = useState<(Periode & { motif?: string })[]>([]);
  const [coef, setCoef] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!charge) return;
    setTaille(charge.profil ? String(charge.profil.tailleCm) : '');
    setNaissance(charge.profil?.naissance ?? '');
    setFtp(charge.profil?.ftpW ? String(charge.profil.ftpW) : '');
    setObjectifs(charge.profil?.objectifs ?? []);
    setMaintiens(charge.profil?.maintiens ?? []);
    setCoef(Object.fromEntries(Object.entries(charge.c).map(([k, v]) => [k, String(v).replace('.', ',')])));
  }, [charge]);

  if (!charge) return null;

  async function enregistrer() {
    const t = nombre(taille);
    if (!t || !naissance) return setMessage('Taille et date de naissance requises.');
    await depot.enregistrerProfil({ sexe: 'H', tailleCm: t, naissance, ftpW: nombre(ftp), objectifs: objectifs.filter((o) => o.date && o.poidsKg > 0), maintiens: maintiens.filter((m) => m.debut && m.fin) });
    const c = { ...COEFFICIENTS_DEFAUT };
    for (const k of Object.keys(c) as (keyof Coefficients)[]) {
      const v = nombre(coef[k] ?? '');
      if (v !== undefined) c[k] = v;
    }
    await depot.enregistrerCoefficients(c);
    setMessage('Réglages enregistrés.');
  }

  return (
    <>
      <div class="carte">
        <h2>Profil</h2>
        <div class="grille2">
          <Champ libelle="Taille (cm)"><input inputMode="decimal" value={taille} onInput={(e) => setTaille((e.target as HTMLInputElement).value)} /></Champ>
          <Champ libelle="Date de naissance"><input type="date" value={naissance} onInput={(e) => setNaissance((e.target as HTMLInputElement).value)} /></Champ>
          <Champ libelle="FTP (W)"><input inputMode="numeric" value={ftp} onInput={(e) => setFtp((e.target as HTMLInputElement).value)} /></Champ>
          <Champ libelle="Poids de tendance"><input disabled value={charge.tendanceKg !== undefined ? kg(charge.tendanceKg) : '—'} /></Champ>
        </div>
        <p class="doux">Le poids se note dans l'écran Poids ; les calculs utilisent la tendance.</p>
      </div>
      <div class="carte">
        <div class="entre"><h2>Objectifs de poids</h2><button class="discret" onClick={() => setObjectifs([...objectifs, { date: '', poidsKg: 0 }])}>+ Ajouter</button></div>
        {objectifs.map((o, i) => (
          <div class="ligne" style={{ marginBottom: '8px' }}>
            <input type="date" value={o.date} onInput={(e) => setObjectifs(objectifs.map((x, j) => (j === i ? { ...x, date: (e.target as HTMLInputElement).value } : x)))} />
            <input inputMode="decimal" placeholder="kg" value={o.poidsKg ? String(o.poidsKg).replace('.', ',') : ''}
              onInput={(e) => setObjectifs(objectifs.map((x, j) => (j === i ? { ...x, poidsKg: nombre((e.target as HTMLInputElement).value) ?? 0 } : x)))} />
            <button class="danger" onClick={() => setObjectifs(objectifs.filter((_, j) => j !== i))} aria-label="Retirer">✕</button>
          </div>
        ))}
      </div>
      <div class="carte">
        <div class="entre"><h2>Périodes de maintien</h2><button class="discret" onClick={() => setMaintiens([...maintiens, { debut: '', fin: '' }])}>+ Ajouter</button></div>
        {maintiens.map((m, i) => (
          <div style={{ marginBottom: '12px' }}>
            <div class="ligne">
              <input type="date" aria-label="Début" value={m.debut} onInput={(e) => setMaintiens(maintiens.map((x, j) => (j === i ? { ...x, debut: (e.target as HTMLInputElement).value } : x)))} />
              <input type="date" aria-label="Fin" value={m.fin} onInput={(e) => setMaintiens(maintiens.map((x, j) => (j === i ? { ...x, fin: (e.target as HTMLInputElement).value } : x)))} />
              <button class="danger" onClick={() => setMaintiens(maintiens.filter((_, j) => j !== i))} aria-label="Retirer">✕</button>
            </div>
            <input placeholder="Motif" value={m.motif ?? ''} style={{ marginTop: '6px' }} onInput={(e) => setMaintiens(maintiens.map((x, j) => (j === i ? { ...x, motif: (e.target as HTMLInputElement).value } : x)))} />
          </div>
        ))}
      </div>
      <div class="carte">
        <h2>Coefficients</h2>
        <p class="doux">Valeurs par défaut du cahier des charges, modifiables.</p>
        {(Object.keys(LIBELLES) as (keyof Coefficients)[]).map((k) => (
          <Champ libelle={LIBELLES[k]!}>
            <input inputMode="decimal" value={coef[k] ?? ''} onInput={(e) => setCoef({ ...coef, [k]: (e.target as HTMLInputElement).value })} />
          </Champ>
        ))}
      </div>
      {message && <p>{message}</p>}
      <button style={{ width: '100%' }} onClick={enregistrer}>Enregistrer les réglages</button>
      <div style={{ marginTop: '12px' }}><HistoriqueRecalages /></div>
    </>
  );
}
