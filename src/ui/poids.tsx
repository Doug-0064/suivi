import { useRef, useState } from 'preact/hooks';
import { ajouterJours, ecartJours, jourLocal } from '../core/dates';
import { decaler, DUREES_ZOOM, fenetreAutour, glisser, graduationsDates, valeurA, type Fenetre } from '../core/zoom';
import { calculerDeficit, prochaineEcheance } from '../core/objectif';
import { alertesPoids, dateProjetee, rythme, tendance, trajectoireCible, type PointTendance } from '../core/poids';
import * as depot from '../data/depot';
import { dateCourte, jourMois, kg, maintenantLocal, nombre } from './format';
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
        <label style={{ marginTop: '10px' }}>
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

type Serie = { points: PointTendance[]; traj: { jour: string; poidsKg: number }[]; projection?: string };

/**
 * Graphique du poids : vue globale, ou zoom sur 2 semaines, 1 mois ou 3 mois.
 * Toucher la vue globale zoome autour de la date touchée ; en zoom, une vue d'ensemble reste
 * affichée sous le graphique (glisser le rectangle vert pour déplacer la période) et toucher une pesée en donne le détail.
 */
function Graphique(props: { points: PointTendance[]; profil?: Awaited<ReturnType<typeof depot.lireProfil>>; projection?: string }) {
  const { points, profil } = props;
  const [duree, setDuree] = useState(0);
  const [centre, setCentre] = useState<string | undefined>(undefined);
  const [detail, setDetail] = useState<PointTendance | undefined>(undefined);
  if (points.length === 0) return null;
  const debut = points[0].jour;
  const traj = profil ? trajectoireCible({ jour: debut, poidsKg: points[0].tendance }, profil.objectifs, profil.maintiens) : [];
  const fin = [points.at(-1)!.jour, traj.at(-1)?.jour, props.projection].filter(Boolean).sort().at(-1)!;
  const serie: Serie = { points, traj, projection: props.projection };
  const global: Fenetre = { de: debut, a: fin };
  // Sans date choisie, le zoom montre les dernières pesées.
  const f = duree ? fenetreAutour(debut, fin, centre ?? points.at(-1)!.jour, duree) : global;
  const zoome = f.de !== debut || f.a !== fin;
  const zoomer = (j: string, d = duree || 30) => { setDuree(d); setCentre(j); setDetail(undefined); };

  return (
    <>
      <div class="zoom">
        <button class="second" disabled={!zoome || f.de === debut} onClick={() => setCentre(milieu(decaler(f, -1, debut, fin)))} aria-label="Période précédente">‹</button>
        {DUREES_ZOOM.map((z) => (
          <button class={duree === z.jours ? '' : 'second'} onClick={() => { setDuree(z.jours); setDetail(undefined); }}>{z.libelle}</button>
        ))}
        <button class="second" disabled={!zoome || f.a === fin} onClick={() => setCentre(milieu(decaler(f, 1, debut, fin)))} aria-label="Période suivante">›</button>
      </div>
      <Trace serie={serie} f={f} grand={zoome} toucherJour={zoome ? undefined : (j) => zoomer(j)} toucherPoint={zoome ? setDetail : undefined} detail={detail} />
      {detail && (
        <p class="doux">
          {dateCourte(detail.jour)} : pesée <strong>{kg(detail.pesee)}</strong>, tendance {kg(detail.tendance)}
        </p>
      )}
      {zoome ? (
        <>
          <p class="doux">Vue d’ensemble : fais glisser le rectangle vert pour déplacer la période affichée.</p>
          <Trace serie={serie} f={global} mini cadre={f} deplacer={(g) => { setCentre(milieu(g)); setDetail(undefined); }} />
        </>
      ) : (
        <p class="doux">Touche le graphique pour zoomer autour d’une date.</p>
      )}
    </>
  );
}

const milieu = (f: Fenetre) => ajouterJours(f.de, Math.floor(ecartJours(f.de, f.a) / 2));

function Trace(props: {
  serie: Serie; f: Fenetre; grand?: boolean; mini?: boolean; cadre?: Fenetre; detail?: PointTendance;
  deplacer?: (f: Fenetre) => void;
  toucherJour?: (j: string) => void; toucherPoint?: (p: PointTendance) => void;
}) {
  const { serie, f, mini } = props;
  const n = Math.max(1, ecartJours(f.de, f.a));
  const dans = (j: string) => ecartJours(f.de, j) >= 0 && ecartJours(j, f.a) >= 0;
  const visibles = serie.points.filter((p) => dans(p.jour));
  const courbeT = serie.traj.map((t) => ({ jour: t.jour, v: t.poidsKg }));
  const trajV = [...courbeT.filter((t) => dans(t.jour)).map((t) => t.v), valeurA(courbeT, f.de), valeurA(courbeT, f.a)].filter((v): v is number => v !== undefined);
  // Axe vertical calculé sur les seules valeurs visibles : le zoom écarte les points.
  const valeurs = [...visibles.flatMap((p) => [p.pesee, p.tendance]), ...trajV];
  if (!valeurs.length) valeurs.push(...serie.points.map((p) => p.tendance));
  const marge = props.grand ? 0.2 : 0.5;
  const min = Math.floor((Math.min(...valeurs) - marge) * 2) / 2;
  const max = Math.ceil((Math.max(...valeurs) + marge) * 2) / 2;
  const L = 340, H = mini ? 72 : 200, mg = 30, haut = mini ? 4 : 8, bas = mini ? 4 : 20;
  const x = (j: string) => mg + (ecartJours(f.de, j) / n) * (L - mg - 6);
  const y = (v: number) => haut + ((max - v) / (max - min || 1)) * (H - haut - bas);
  const chemin = (l: { j: string; v: number }[]) => l.map((p, i) => `${i ? 'L' : 'M'}${x(p.j).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const pasG = [0.5, 1, 2, 5, 10].find((p) => (max - min) / p <= 5) ?? 10;
  const graduations = mini ? [] : Array.from({ length: Math.floor((max - min) / pasG + 1e-9) + 1 }, (_, i) => min + i * pasG);
  const dates = mini ? [] : graduationsDates(f);
  const idClip = mini ? 'clip-mini' : 'clip-poids';

  // Glisser le cadre : on suit le déplacement du doigt, où qu'il se pose sur la vue d'ensemble.
  const glisse = useRef<{ x: number; cadre: Fenetre } | null>(null);
  const jourParPixel = (svg: SVGSVGElement) => (n * L) / ((L - mg - 6) * svg.getBoundingClientRect().width);
  const glissement = props.deplacer && props.cadre ? {
    onPointerDown: (e: PointerEvent) => {
      (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
      glisse.current = { x: e.clientX, cadre: props.cadre! };
    },
    onPointerMove: (e: PointerEvent) => {
      if (!glisse.current) return;
      props.deplacer!(glisser(glisse.current.cadre, (e.clientX - glisse.current.x) * jourParPixel(e.currentTarget as SVGSVGElement), f.de, f.a));
    },
    onPointerUp: () => { glisse.current = null; },
    onPointerCancel: () => { glisse.current = null; },
  } : {};

  function toucher(e: MouseEvent) {
    const svg = e.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * L;
    const jours = Math.round(((vx - mg) / (L - mg - 6)) * n);
    const j = ajouterJours(f.de, Math.min(n, Math.max(0, jours)));
    if (props.toucherPoint && visibles.length) {
      const proche = visibles.reduce((a, b) => (Math.abs(ecartJours(a.jour, j)) <= Math.abs(ecartJours(b.jour, j)) ? a : b));
      props.toucherPoint(proche);
    } else props.toucherJour?.(j);
  }

  return (
    <svg class={mini ? 'svg-poids mini' : 'svg-poids'} viewBox={`0 0 ${L} ${H}`} role="img"
      aria-label={mini ? 'Vue d’ensemble du poids' : 'Graphique du poids'} onClick={props.deplacer ? undefined : toucher} {...glissement}>
      <clipPath id={idClip}><rect x={mg - 4} y={0} width={L - mg + 4} height={H} /></clipPath>
      {graduations.map((v) => (
        <g>
          <line x1={mg} x2={L - 6} y1={y(v)} y2={y(v)} stroke="var(--ligne)" />
          <text x={2} y={y(v) + 4}>{pasG < 1 ? v.toFixed(1).replace('.', ',') : v.toFixed(0)}</text>
        </g>
      ))}
      {props.cadre && (
        <rect class="cadre" x={x(props.cadre.de)} y={1} width={Math.max(14, x(props.cadre.a) - x(props.cadre.de))} height={H - 2} rx={3}
          fill="var(--accent-doux)" stroke="var(--accent)" stroke-width={2} opacity={0.8} />
      )}
      <g clip-path={`url(#${idClip})`}>
        {courbeT.length > 1 && <path d={chemin(courbeT.map((t) => ({ j: t.jour, v: t.v })))} fill="none" stroke="var(--doux)" stroke-dasharray="4 4" />}
        {!mini && serie.points.map((p) => (
          <circle cx={x(p.jour)} cy={y(p.pesee)} r={props.grand ? 3.5 : 2.5} fill={props.detail === p ? 'var(--orange)' : 'var(--doux)'} opacity={props.grand ? 0.9 : 0.6} />
        ))}
        {props.grand && <path d={chemin(serie.points.map((p) => ({ j: p.jour, v: p.pesee })))} fill="none" stroke="var(--doux)" stroke-width={1} opacity={0.5} />}
        <path d={chemin(serie.points.map((p) => ({ j: p.jour, v: p.tendance })))} fill="none" stroke="var(--accent)" stroke-width={mini ? 1.5 : 2.5} />
        {serie.projection && dans(serie.projection) && (
          <line x1={x(serie.projection)} x2={x(serie.projection)} y1={haut} y2={H - bas} stroke="var(--orange)" stroke-dasharray="2 3" />
        )}
      </g>
      {dates.map((j, i) => (
        <text x={x(j)} y={H - 4} text-anchor={i === 0 ? 'start' : i === dates.length - 1 && ecartJours(j, f.a) < 3 ? 'end' : 'middle'}>{jourMois(j)}</text>
      ))}
    </svg>
  );
}
