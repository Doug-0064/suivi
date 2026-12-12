import { useState } from 'preact/hooks';
import { ecartJours, jourLocal } from '../core/dates';
import { calculerDeficit, prochaineEcheance } from '../core/objectif';
import { alertesPoids, dateProjetee, rythme, tendance, trajectoireCible, type PointTendance } from '../core/poids';
import * as depot from '../data/depot';
import { dateCourte, kg, maintenantLocal, nombre } from './format';
import { useLive } from './hooks';

export function Poids() {
  const jour = jourLocal();
  const d = useLive(async () => {
    const [profil, c, pesees] = await Promise.all([depot.lireProfil(), depot.lireCoefficients(), depot.pesees()]);
    return { profil, c, pesees };
  }, []);
  const [valeur, setValeur] = useState('');
  const [dateHeure, setDateHeure] = useState(maintenantLocal());
  if (!d) return null;
  const points = tendance(d.pesees, d.c);
  const dernier = points.at(-1);
  const r14 = rythme(points, jour, 14);
  const echeance = d.profil ? prochaineEcheance(d.profil.objectifs, jour) : undefined;
  const deficit = d.profil && dernier ? calculerDeficit(jour, dernier.tendance, d.profil.objectifs, d.profil.maintiens, d.c) : undefined;
  const alertes = d.profil && deficit
    ? alertesPoids({ jour, points, maintiens: d.profil.maintiens, deficitRequis: deficit.requis, dateAtteignable: deficit.dateAtteignable }, d.c)
    : [];
  const projection = dernier && echeance ? dateProjetee(dernier.tendance, echeance.poidsKg, r14, jour) : undefined;
  const v = nombre(valeur);

  return (
    <>
      <h1>Poids</h1>
      <div class="carte">
        <div class="qte">
          <input inputMode="decimal" placeholder="Poids à jeun (kg)" value={valeur} onInput={(e) => setValeur((e.target as HTMLInputElement).value)} />
          <button disabled={v === undefined || v < 20 || v > 400} onClick={async () => {
            await depot.ajouterPesee(dateHeure, v!);
            setValeur('');
            setDateHeure(maintenantLocal());
          }}>Noter</button>
        </div>
        <label style={{ marginTop: 10 }}>
          <span>Date et heure</span>
          <input type="datetime-local" value={dateHeure} onInput={(e) => setDateHeure((e.target as HTMLInputElement).value)} />
        </label>
      </div>

      {alertes.map((a) => <div class="alerte">{a.message}</div>)}

      {dernier && (
        <div class="carte">
          <div class="grille2">
            <div><div class="doux">Tendance</div><strong>{kg(dernier.tendance)}</strong></div>
            <div><div class="doux">Rythme sur 14 jours</div><strong>{r14 === undefined ? '—' : `${r14 > 0 ? '+' : ''}${r14.toFixed(2).replace('.', ',')} kg/sem.`}</strong></div>
            {echeance && <div><div class="doux">Prochaine échéance</div><strong>{kg(echeance.poidsKg)}</strong> le {dateCourte(echeance.date)}</div>}
            {echeance && <div><div class="doux">Au rythme actuel</div><strong>{projection ? dateCourte(projection) : '—'}</strong></div>}
          </div>
          <Graphique points={points} profil={d.profil} projection={projection} />
        </div>
      )}

      <div class="carte">
        <h2>Dernières pesées</h2>
        <ul class="liste">
          {[...d.pesees].reverse().slice(0, 15).map((p) => (
            <li class="entre">
              <span>{dateCourte(p.dateHeure.slice(0, 10))} {p.dateHeure.slice(11, 16)}</span>
              <span class="ligne"><strong>{kg(p.poidsKg)}</strong><button class="danger" onClick={() => depot.supprimer('pesees', p.id)} aria-label="Supprimer">✕</button></span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function Graphique(props: { points: PointTendance[]; profil?: Awaited<ReturnType<typeof depot.lireProfil>>; projection?: string }) {
  const { points, profil } = props;
  if (points.length === 0) return null;
  const debut = points[0].jour;
  const traj = profil ? trajectoireCible({ jour: debut, poidsKg: points[0].tendance }, profil.objectifs, profil.maintiens) : [];
  const fin = [points.at(-1)!.jour, traj.at(-1)?.jour, props.projection].filter(Boolean).sort().at(-1)!;
  const n = Math.max(1, ecartJours(debut, fin));
  const valeurs = [...points.flatMap((p) => [p.pesee, p.tendance]), ...traj.map((t) => t.poidsKg)];
  const min = Math.floor(Math.min(...valeurs) - 0.5);
  const max = Math.ceil(Math.max(...valeurs) + 0.5);
  const L = 340, H = 200, mg = 30;
  const x = (j: string) => mg + (ecartJours(debut, j) / n) * (L - mg - 6);
  const y = (v: number) => 8 + ((max - v) / (max - min)) * (H - 28);
  const chemin = (l: { j: string; v: number }[]) => l.map((p, i) => `${i ? 'L' : 'M'}${x(p.j).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const pasG = Math.max(1, Math.ceil((max - min) / 4));
  const graduations = Array.from({ length: Math.floor((max - min) / pasG) + 1 }, (_, i) => min + i * pasG);
  return (
    <svg class="svg-poids" viewBox={`0 0 ${L} ${H}`} role="img" aria-label="Graphique du poids">
      {graduations.map((v) => (
        <g>
          <line x1={mg} x2={L - 6} y1={y(v)} y2={y(v)} stroke="var(--ligne)" />
          <text x={2} y={y(v) + 4}>{v.toFixed(0)}</text>
        </g>
      ))}
      {traj.length > 1 && <path d={chemin(traj.map((t) => ({ j: t.jour, v: t.poidsKg })))} fill="none" stroke="var(--doux)" stroke-dasharray="4 4" />}
      {points.map((p) => <circle cx={x(p.jour)} cy={y(p.pesee)} r={2.5} fill="var(--doux)" opacity={0.6} />)}
      <path d={chemin(points.map((p) => ({ j: p.jour, v: p.tendance })))} fill="none" stroke="var(--accent)" stroke-width={2.5} />
      {props.projection && (
        <line x1={x(props.projection)} x2={x(props.projection)} y1={8} y2={H - 20} stroke="var(--orange)" stroke-dasharray="2 3" />
      )}
      <text x={mg} y={H - 4}>{dateCourte(debut)}</text>
      <text x={L - 6} y={H - 4} text-anchor="end">{dateCourte(fin)}</text>
    </svg>
  );
}
