import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { additionner, texteUnites } from '../core/aliments';
import { age, ajouterJours, type Jour } from '../core/dates';
import { valeursRetenues } from '../core/journee';
import type { Macros } from '../core/objectif';
import { decrirePalier } from '../core/paliers';
import { concerneFtp, LIBELLES_TRAVAIL } from '../core/plan';
import { LIBELLES_SEANCE } from '../core/seances';
import * as depot from '../data/depot';
import { ajouterMenu, supprimerLigne, modifierLigne, type LigneVue } from '../data/lignes';
import { REPAS, type Repas, type Seance } from '../data/modele';
import { garderSeance, supprimerSeance } from '../data/seances-plan';
import { ChangerJournee, ChangerRepas } from './changer';
import { Barre, Champ, Feuille, LigneGlissante } from './commun';
import type { DonneesJour } from './donnees';
import { kcal, nombre } from './format';
import { useLive } from './hooks';
import { EditionLigne } from './ligne';
import { duree, resumeValeurs } from './resume';
import { FormulaireSeance } from './seance';
import { Selecteur } from './selecteur';

export const quantiteLigne = (l: LigneVue, d: Pick<DonneesJour, 'cat'>) => {
  return l.type === 'u' ? texteUnites(l.quantite, l.alimentId ? d.cat.get(l.alimentId)?.libelleUnite : undefined) : `${Math.round(l.quantite)} g`;
};

/** Consommé par rapport à l'objectif : calories, protéines, lipides, glucides. */
export function BarresJour(props: { objectif: Macros; consomme: Macros }) {
  const { objectif: o, consomme: c } = props;
  return (
    <div style={{ textAlign: 'left' }}>
      <Barre nom="Calories" unite="kcal" objectif={o.kcal} consomme={c.kcal} couleur="var(--accent)" />
      <Barre nom="Protéines" objectif={o.proteinesG} consomme={c.proteinesG} couleur="var(--p)" />
      <Barre nom="Lipides" objectif={o.lipidesG} consomme={c.lipidesG} couleur="var(--l)" />
      <Barre nom="Glucides" objectif={o.glucidesG} consomme={c.glucidesG} couleur="var(--g)" />
    </div>
  );
}

export function TuilesObjectif(props: { o: Macros }) {
  const t: [string, string, string][] = [
    ['Calories', Math.round(props.o.kcal).toLocaleString('fr-FR'), 'kcal'],
    ['Protéines', String(Math.round(props.o.proteinesG)), 'g'],
    ['Glucides', String(Math.round(props.o.glucidesG)), 'g'],
    ['Lipides', String(Math.round(props.o.lipidesG)), 'g'],
  ];
  return (
    <div class="tuiles">
      {t.map(([n, v, u]) => <div><span class="doux">{n}</span><strong>{v}</strong><span class="doux">{u}</span></div>)}
    </div>
  );
}

/** Prévisions détaillées d'une séance : paliers et puissances, ou durée, dénivelé, sac… */
export function DetailSeance(props: { s: Seance; ftpW?: number }) {
  const { s, ftpW } = props;
  const v = valeursRetenues(s) ?? s.prevu;
  const rangs: [string, string][] = [];
  if (v.dureeMin) rangs.push([s.statut === 'faite' ? 'Durée' : 'Durée prévue', duree(v.dureeMin)]);
  if (v.distanceKm) rangs.push(['Distance', `${v.distanceKm.toLocaleString('fr-FR')} km`]);
  if (v.denivelePositifM) rangs.push(['Dénivelé positif', `${Math.round(v.denivelePositifM).toLocaleString('fr-FR')} m`]);
  if (v.poidsSacKg) rangs.push([s.type === 'ski' ? 'Sac et matériel' : 'Poids du sac', `${v.poidsSacKg.toLocaleString('fr-FR')} kg`]);
  if (v.vitesseKmh) rangs.push(['Vitesse moyenne', `${v.vitesseKmh.toLocaleString('fr-FR')} km/h`]);
  if (v.puissanceW) rangs.push(['Puissance moyenne', `${Math.round(v.puissanceW)} W${ftpW ? ` (${Math.round((v.puissanceW / ftpW) * 100)} % FTP)` : ''}`]);
  if (v.fcMoyenne) rangs.push(['FC moyenne', `${Math.round(v.fcMoyenne)} bpm`]);
  if (v.intervalles) rangs.push(['Intensité', 'avec intervalles']);
  if (s.ressentiPrevu && s.statut !== 'faite') rangs.push(['Difficulté prévue', `${s.ressentiPrevu}/10`]);
  if (s.statut === 'faite' && s.ressenti !== undefined) rangs.push(['Ressenti', `${s.ressenti}/10${s.ressentiPrevu ? ` (prévu ${s.ressentiPrevu})` : ''}`]);
  return (
    <div class="detail-seance">
      {rangs.map(([n, x]) => <div class="entre"><span class="doux">{n}</span><span>{x}</span></div>)}
      {!!s.paliers?.length && (
        <ol class="paliers">
          {s.paliers.map((p) => <li>{p.nom ? <strong>{p.nom} : </strong> : null}{decrirePalier(p, ftpW)}</li>)}
        </ol>
      )}
      {(s.pctFtp || !!s.paliers?.length) && !ftpW && <div class="doux">Indique ta FTP dans Plus › Réglages pour voir les puissances et avoir un coût précis.</div>}
      {s.objectif && <div class="doux">Objectif : {s.objectif}</div>}
      {s.detail && <div class="detail doux">{s.detail}</div>}
      {s.raison && <div class="doux">Pourquoi : {s.raison}</div>}
      {rangs.length === 0 && !s.paliers?.length && !s.detail && <div class="doux">Aucun détail prévu.</div>}
    </div>
  );
}

export function CarteSeances(props: { d: DonneesJour; modifiable: boolean; detailOuvert?: boolean; titre?: string }) {
  const { d } = props;
  const [form, setForm] = useState<{ seance?: Seance; mode: 'prevue' | 'faite' } | null>(null);
  const [ouvertes, setOuvertes] = useState<Record<string, boolean>>({});
  const [ftpPour, setFtpPour] = useState<Seance | null>(null);
  const b = d.bilan;
  const ctx = b && d.profil ? { poidsKg: b.tendanceKg, ageAns: age(d.profil.naissance, d.jour), depenseSansSport: b.depenseSansSport } : undefined;
  // En lecture, un jour passé ne montre que ce qui a été fait.
  const liste = d.seances.map((s, i) => ({ s, cout: b?.coutsSeances[i]?.kcal ?? 0 })).filter(({ s }) => props.modifiable || !d.passe || s.statut === 'faite');
  const etat = (s: Seance) => (s.statut === 'faite' ? 'Faite' : s.statut === 'annulee' ? 'Annulée' : d.passe ? 'Pas notée comme faite' : 'Prévue');
  return (
    <div class="carte">
      <div class="entre">
        <h2>{props.titre ?? (d.passe ? 'Activités faites' : 'Activité')}</h2>
        {props.modifiable && <button class="discret" onClick={() => setForm({ mode: d.passe ? 'faite' : 'prevue' })}>+ Ajouter</button>}
      </div>
      {d.bloc && !d.passe && <p class="doux" style={{ marginTop: 0 }}>Bloc {d.bloc.nom}{d.bloc.objectif ? ` · ${d.bloc.objectif}` : ''}</p>}
      {liste.length === 0 && <p class="doux">{d.passe ? 'Aucune activité notée ce jour-là.' : 'Repos.'}</p>}
      <ul class="liste">
        {liste.map(({ s, cout }) => {
          const ouvert = ouvertes[s.id] ?? props.detailOuvert ?? false;
          const v = valeursRetenues(s);
          return (
            <li key={s.id}>
              <div class="entre">
                <div>
                  <strong style={{ textDecoration: s.statut === 'annulee' ? 'line-through' : 'none' }}>{s.nom ?? LIBELLES_SEANCE[s.type]}</strong>
                  <div class="doux">
                    {etat(s)}{s.travail ? ` · ${LIBELLES_TRAVAIL[s.travail].toLowerCase()}` : ''}{cout > 0 ? ` · ${kcal(cout)}${s.statut === 'faite' ? ' dépensées' : ''}` : ''}
                  </div>
                  {!ouvert && v && <div>{resumeValeurs(v)}</div>}
                </div>
                {props.modifiable && s.statut === 'prevue' && !d.futur && <button onClick={() => setForm({ seance: s, mode: 'faite' })}>Faite</button>}
              </div>
              {ouvert && <DetailSeance s={s} ftpW={d.profil?.ftpW} />}
              <div class="ligne" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <button class="discret" aria-expanded={ouvert} onClick={() => setOuvertes({ ...ouvertes, [s.id]: !ouvert })}>{ouvert ? 'Masquer le détail ▴' : 'Voir le détail ▾'}</button>
                {props.modifiable && (
                  <span class="ligne">
                    <button class="discret" onClick={() => setForm({ seance: s, mode: s.statut === 'faite' ? 'faite' : 'prevue' })}>Modifier</button>
                    {s.statut === 'prevue' && <button class="discret" onClick={() => garderSeance({ ...s, statut: 'annulee' })}>Annuler</button>}
                    {s.statut === 'annulee' && <button class="discret" onClick={() => garderSeance({ ...s, statut: 'prevue' })}>Rétablir</button>}
                    <button class="danger icone" aria-label="Supprimer la séance" onClick={() => supprimerSeance(s)}>✕</button>
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {form && (
        <FormulaireSeance
          jour={d.jour}
          seance={form.seance}
          mode={form.mode}
          ctx={ctx}
          c={d.c}
          ftpW={d.profil?.ftpW}
          fermer={async (enregistree) => {
            const s = form.seance;
            const mode = form.mode;
            setForm(null);
            // Séance qui vient d'être faite, dont l'objectif mentionne la FTP.
            if (enregistree && mode === 'faite' && s && s.statut !== 'faite' && concerneFtp(s)) setFtpPour(s);
          }}
        />
      )}
      {ftpPour && <NouvelleFtp actuelle={d.profil?.ftpW} fermer={() => setFtpPour(null)} />}
    </div>
  );
}

/** Après une séance dont l'objectif mentionne la FTP. */
function NouvelleFtp(props: { actuelle?: number; fermer: () => void }) {
  const [v, setV] = useState(props.actuelle ? String(props.actuelle) : '');
  return (
    <Feuille titre="Nouvelle FTP" fermer={props.fermer}>
      <p>Cette séance servait à mesurer ta FTP. Quelle valeur retiens-tu ?</p>
      <Champ libelle="FTP (W)"><input inputMode="numeric" autoFocus value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} /></Champ>
      <div class="grille2">
        <button class="second" onClick={props.fermer}>Plus tard</button>
        <button disabled={!nombre(v)} onClick={async () => {
          const p = await depot.lireProfil();
          if (p) await depot.enregistrerProfil({ ...p, ftpW: nombre(v) });
          props.fermer();
        }}>Enregistrer</button>
      </div>
    </Feuille>
  );
}

/** Les quatre repas, un aliment par ligne. En lecture seule dans le journal, modifiables sinon. */
export function CartesRepas(props: { d: DonneesJour; modifiable: boolean; entete?: ComponentChildren }) {
  const { d } = props;
  const [ajout, setAjout] = useState<Repas | null>(null);
  const [edition, setEdition] = useState<string | null>(null);
  const [copie, setCopie] = useState<Repas | null>(null);
  const [changer, setChanger] = useState<Repas | null>(null);
  const [journee, setJournee] = useState(false);
  const libelle = (r: Repas) => REPAS.find((x) => x.id === r)!.libelle.toLowerCase();
  const enEdition = edition ? d.lignes.find((l) => l.cle === edition) : undefined;
  const resteAFaire = REPAS.some((r) => !d.lignes.some((l) => l.entree.repas === r.id && l.confirme));
  return (
    <>
      {props.modifiable && !d.passe && resteAFaire && d.bilan && (
        <button class="second large" onClick={() => setJournee(true)}>{d.lignes.length ? 'Changer les menus de la journée' : 'Proposer les menus de la journée'}</button>
      )}
      {REPAS.map((r) => {
        const lignes = d.lignes.filter((l) => l.entree.repas === r.id);
        if (!props.modifiable && !lignes.length) return null;
        const mangees = lignes.filter((l) => l.confirme);
        const prevues = lignes.filter((l) => !l.confirme);
        const total = additionner(mangees.map((l) => l.apport));
        const totalPrevu = additionner(prevues.map((l) => l.apport));
        const menu = d.menus.find((m) => m.repas === r.id);
        return (
          <div class="carte" key={r.id}>
            <div class="entre">
              <div>
                <h2 style={{ marginBottom: '2px' }}>{r.libelle}</h2>
                <div class="doux">
                  {[mangees.length ? kcal(total.kcal) : '', prevues.length ? `prévu ${kcal(totalPrevu.kcal)}` : ''].filter(Boolean).join(' · ')}
                </div>
              </div>
              {props.modifiable && (
                <div class="ligne">
                  {prevues.length > 0 && !d.futur && <button onClick={() => depot.confirmerRepas(d.jour, r.id)}>Mangé</button>}
                  <button class="second" onClick={() => setAjout(r.id)} aria-label={`Ajouter au ${r.libelle}`}>+</button>
                </div>
              )}
            </div>
            <ul class="liste">
              {lignes.map((l) => {
                const contenu = (
                  <>
                    <span class="etire">{l.nom}</span>
                    <span class="doux droite">{quantiteLigne(l, d)}<br />{Math.round(l.apport.kcal)} kcal</span>
                  </>
                );
                if (!props.modifiable) return <li key={l.cle} class={`entre ${l.confirme ? '' : 'prevu'}`}>{contenu}</li>;
                return (
                  <LigneGlissante key={l.cle} supprimer={() => supprimerLigne(l)}>
                    <div class="ligne">
                      {!d.futur && (
                        <button class={`coche ${l.confirme ? 'actif' : ''}`} aria-pressed={l.confirme} aria-label={l.confirme ? `${l.nom} : mangé, annuler` : `${l.nom} : noter comme mangé`}
                          onClick={() => modifierLigne(l, { confirme: !l.confirme })}>{l.confirme ? '✓' : ''}</button>
                      )}
                      <button class={`choix entre etire ${l.confirme ? '' : 'prevu'}`} onClick={() => setEdition(l.cle)}>{contenu}</button>
                    </div>
                  </LigneGlissante>
                );
              })}
            </ul>
            {props.modifiable && menu && prevues.length > 0 && menu.raisons && menu.raisons.length > 0 && <p class="doux" style={{ margin: '6px 0 0' }}>Pourquoi : {menu.raisons.join(', ')}.</p>}
            {props.modifiable && (
              <div class="ligne" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                {!lignes.length && <button class="discret" onClick={() => setCopie(r.id)}>Copier un autre jour</button>}
                {!d.passe && !mangees.length && d.bilan && <button class="discret" onClick={() => setChanger(r.id)}>{prevues.length ? 'Changer ce repas' : 'Avec ce que j’ai'}</button>}
              </div>
            )}
          </div>
        );
      })}
      {!props.modifiable && d.lignes.length === 0 && <div class="carte doux">{d.passe ? 'Aucun repas noté ce jour-là.' : 'Aucun menu prévu.'}</div>}

      {ajout && (
        <Selecteur titre={`Ajouter au ${libelle(ajout)}`} avecMenus fermer={() => setAjout(null)}
          valider={async (c) => {
            const confirme = !d.futur;
            if (c.genre === 'menu') await ajouterMenu(d.jour, ajout, c.plat, c.quantite, confirme);
            else await depot.ajouterEntree({ jour: d.jour, repas: ajout, alimentId: c.aliment.id, quantite: c.quantite, type: c.type, origine: 'ajoute', ...(confirme ? {} : { confirme: false }) });
            setAjout(null);
          }} />
      )}
      {enEdition && <EditionLigne key={enEdition.cle} l={enEdition} d={d} fermer={() => setEdition(null)} />}
      {copie && <CopieRepas d={d} repas={copie} fermer={() => setCopie(null)} />}
      {changer && <ChangerRepas d={d} repas={changer} fermer={() => setChanger(null)} />}
      {journee && <ChangerJournee d={d} fermer={() => setJournee(false)} />}
    </>
  );
}

function CopieRepas(props: { d: DonneesJour; repas: Repas; fermer: () => void }) {
  const [source, setSource] = useState<Jour>(ajouterJours(props.d.jour, -1));
  const [repasSource, setRepasSource] = useState<Repas>(props.repas);
  const lignes = useLive(async () => (await depot.entreesDuJour(source)).filter((e) => e.repas === repasSource && depot.estConfirmee(e)), [source, repasSource]);
  return (
    <Feuille titre="Copier un repas" fermer={props.fermer}>
      <div class="grille2">
        <label><span>Jour</span><input type="date" value={source} onInput={(e) => setSource((e.target as HTMLInputElement).value)} /></label>
        <label><span>Repas</span>
          <select value={repasSource} onChange={(e) => setRepasSource((e.target as HTMLSelectElement).value as Repas)}>
            {REPAS.map((r) => <option value={r.id}>{r.libelle}</option>)}
          </select>
        </label>
      </div>
      <p class="doux">{lignes?.length ?? 0} ligne(s) à copier.</p>
      <button class="large" disabled={!lignes?.length} onClick={async () => {
        for (const e of lignes!) {
          await depot.ajouterEntree({ jour: props.d.jour, repas: props.repas, alimentId: e.alimentId, platId: e.platId, quantite: e.quantite, type: e.type, origine: 'ajoute', ...(props.d.futur ? { confirme: false } : {}) });
        }
        props.fermer();
      }}>Copier</button>
    </Feuille>
  );
}

