import { useState } from 'preact/hooks';
import { additionner } from '../core/aliments';
import { age, jourLocal } from '../core/dates';
import { valeursRetenues } from '../core/journee';
import { concerneFtp, LIBELLES_TRAVAIL } from '../core/plan';
import { LIBELLES_SEANCE } from '../core/seances';
import * as depot from '../data/depot';
import { REPAS, type BilanJourEnr, type EntreeRepas, type Repas, type Seance } from '../data/modele';
import { Barre, Champ, Feuille, LigneGlissante } from './commun';
import { donneesDuJour } from './donnees';
import { dateLongue, kcal, nombre } from './format';
import { useLive } from './hooks';
import { EditionEntree } from './journal';
import { resumeValeurs } from './resume';
import { FormulaireSeance } from './seance';
import { Selecteur } from './selecteur';

export function Aujourdhui(props: {
  ouvrirJournal: () => void;
  ouvrirPoids: () => void;
  rappelSauvegarde: boolean;
  ouvrirSauvegarde: () => void;
  /** Dimanche : la semaine suivante n'est pas encore préparée. */
  rappelSemaine?: boolean;
  preparerSemaine?: () => void;
  /** Carte de recalage (étape 7). */
  carteRecalage?: preact.ComponentChildren;
}) {
  const jour = jourLocal();
  const d = useLive(() => donneesDuJour(jour), [jour]);
  const [form, setForm] = useState<{ seance?: Seance; mode: 'prevue' | 'faite' } | null>(null);
  const [ajout, setAjout] = useState<Repas | null>(null);
  const [edition, setEdition] = useState<EntreeRepas | null>(null);
  const [ftpPour, setFtpPour] = useState<Seance | null>(null);
  if (!d) return null;
  const b = d.bilan;
  if (!b || !d.profil) {
    return (
      <div class="carte">
        <h2>Première pesée</h2>
        <p>L'objectif du jour se calcule à partir du poids de tendance. Note une pesée pour commencer.</p>
        <button onClick={props.ouvrirPoids}>Noter une pesée</button>
      </div>
    );
  }
  const ctx = { poidsKg: b.tendanceKg, ageAns: age(d.profil.naissance, jour), depenseSansSport: b.depenseSansSport };
  const reste = b.restant.kcal;
  const nomEntree = (e: EntreeRepas) => (e.alimentId ? d.cat.get(e.alimentId)?.nom ?? 'Aliment inconnu' : `🍽 ${d.plats.get(e.platId!)?.nom ?? 'Plat supprimé'}`);
  const qteEntree = (e: EntreeRepas) => {
    if (e.platId) return `× ${String(e.quantite).replace('.', ',')}`;
    const a = d.cat.get(e.alimentId!);
    return e.type === 'u' ? `${String(e.quantite).replace('.', ',')} ${a?.libelleUnite ?? 'u'}` : `${e.quantite} g`;
  };

  return (
    <>
      <h1 class="majuscule">{dateLongue(jour)}</h1>
      <div class="carte restant">
        <div class="doux">{reste >= 0 ? 'Il reste' : 'Dépassement'}</div>
        <div class={`grand ${reste < 0 ? 'depasse' : ''}`}>{Math.abs(Math.round(reste)).toLocaleString('fr-FR')}</div>
        <div class="doux">kcal sur {kcal(b.objectif.kcal)} · consommé {kcal(b.consomme.kcal)}</div>
        <div style={{ textAlign: 'left' }}>
          <Barre nom="Protéines" objectif={b.objectif.proteinesG} consomme={b.consomme.proteinesG} couleur="var(--p)" />
          <Barre nom="Lipides" objectif={b.objectif.lipidesG} consomme={b.consomme.lipidesG} couleur="var(--l)" />
          <Barre nom="Glucides" objectif={b.objectif.glucidesG} consomme={b.consomme.glucidesG} couleur="var(--g)" />
        </div>
      </div>

      {props.rappelSemaine && props.preparerSemaine && (
        <div class="alerte entre">
          <span>Dimanche : prépare la semaine suivante.</span>
          <button class="discret" onClick={props.preparerSemaine}>Préparer</button>
        </div>
      )}
      {props.rappelSauvegarde && (
        <div class="alerte entre">
          <span>Dimanche : pense à faire une sauvegarde.</span>
          <button class="discret" onClick={props.ouvrirSauvegarde}>Sauvegarder</button>
        </div>
      )}
      {props.carteRecalage}
      {b.deficit.serre && !d.alertes.some((a) => a.code === 'objectif-ambitieux') && (
        <div class="alerte">Objectif serré : le déficit est plafonné à {d.c.plafondDeficit} kcal par jour.</div>
      )}
      {d.alertes.map((a) => (
        <div class="alerte">{a.message}</div>
      ))}

      <div class="carte">
        <div class="entre">
          <h2>Séance du jour</h2>
          <button class="discret" onClick={() => setForm({ mode: 'prevue' })}>+ Ajouter</button>
        </div>
        {d.bloc && <p class="doux" style={{ marginTop: 0 }}>Bloc {d.bloc.nom}{d.bloc.objectif ? ` · ${d.bloc.objectif}` : ''}</p>}
        {d.seances.length === 0 && <p class="doux">Repos aujourd'hui.</p>}
        <ul class="liste">
          {d.seances.map((s, i) => {
            const v = valeursRetenues(s);
            const cible = s.pctFtp && d.profil?.ftpW ? Math.round((s.pctFtp / 100) * d.profil.ftpW) : undefined;
            return (
              <li>
                <div class="entre">
                  <div>
                    <strong style={{ textDecoration: s.statut === 'annulee' ? 'line-through' : 'none' }}>{s.nom ?? LIBELLES_SEANCE[s.type]}</strong>
                    <div class="doux">
                      {s.statut === 'faite' ? 'Faite' : s.statut === 'annulee' ? 'Annulée' : 'Prévue'}
                      {s.travail ? ` · ${LIBELLES_TRAVAIL[s.travail].toLowerCase()}` : ''} · {kcal(b.coutsSeances[i]?.kcal ?? 0)}
                    </div>
                  </div>
                  {s.statut === 'prevue' && <button onClick={() => setForm({ seance: s, mode: 'faite' })}>Faite</button>}
                </div>
                <div style={{ marginTop: 6 }}>
                  {v && <div>{resumeValeurs({ ...v, puissanceW: cible ? undefined : v.puissanceW })}{cible ? ` · ${cible} W (${s.pctFtp} % FTP)` : s.pctFtp ? ` · ${s.pctFtp} % FTP` : ''}</div>}
                  {s.pctFtp && !d.profil?.ftpW && <div class="doux">Indique ta FTP dans Plus › Réglages pour estimer la puissance et le coût.</div>}
                  {s.objectif && <div class="doux">Objectif : {s.objectif}</div>}
                  {s.detail && <div class="detail doux">{s.detail}</div>}
                  {s.raison && <div class="doux">Pourquoi : {s.raison}</div>}
                  {s.statut === 'faite' && s.ressenti !== undefined && <div class="doux">Ressenti {s.ressenti}/10{s.ressentiPrevu ? ` (prévu ${s.ressentiPrevu})` : ''}</div>}
                </div>
                <div class="ligne" style={{ justifyContent: 'flex-end' }}>
                  <button class="discret" onClick={() => setForm({ seance: s, mode: s.statut === 'faite' ? 'faite' : 'prevue' })}>Modifier</button>
                  {s.statut !== 'annulee' ? (
                    <button class="discret" onClick={() => depot.enregistrerSeance({ ...s, statut: 'annulee' })}>Annuler</button>
                  ) : (
                    <button class="discret" onClick={() => depot.enregistrerSeance({ ...s, statut: 'prevue' })}>Rétablir</button>
                  )}
                  <button class="danger" onClick={() => depot.supprimer('seances', s.id)}>Supprimer</button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {REPAS.map((r) => {
        const lignes = d.entrees.filter((e) => e.repas === r.id);
        const total = additionner(lignes.filter(depot.estConfirmee).map((e) => depot.apportEntree(e, d.cat, d.plats)));
        const prevues = lignes.filter((e) => e.confirme === false);
        const totalPrevu = additionner(prevues.map((e) => depot.apportEntree(e, d.cat, d.plats)));
        return (
          <div class="carte">
            <div class="entre">
              <h2>
                {r.libelle} <span class="doux">{total.kcal ? kcal(total.kcal) : ''}{prevues.length ? ` · prévu ${kcal(totalPrevu.kcal)}` : ''}</span>
              </h2>
              <div class="ligne">
                {prevues.length > 0 && <button class="second" onClick={() => depot.confirmerRepas(jour, r.id)}>Mangé</button>}
                <button onClick={() => setAjout(r.id)} aria-label={`Ajouter au ${r.libelle}`}>+</button>
              </div>
            </div>
            <ul class="liste">
              {lignes.map((e) => (
                <LigneGlissante supprimer={() => depot.supprimer('entrees', e.id)}>
                  <button class={`choix entre ${e.confirme === false ? 'prevu' : ''}`} onClick={() => setEdition(e)}>
                    <span class="etire">{nomEntree(e)}</span>
                    <span class="doux">{qteEntree(e)} · {Math.round(depot.apportEntree(e, d.cat, d.plats).kcal)}</span>
                  </button>
                </LigneGlissante>
              ))}
            </ul>
          </div>
        );
      })}
      <p class="doux">En grisé : prévu, pas encore compté. « Mangé » valide le repas tel quel ; glisser une ligne vers la gauche la supprime.</p>

      <BilanDuJour jour={jour} b={d.bilanJour} />

      {form && (
        <FormulaireSeance
          jour={jour}
          seance={form.seance}
          mode={form.mode}
          ctx={ctx}
          c={d.c}
          fermer={async () => {
            const s = form.seance;
            setForm(null);
            // Séance réellement enregistrée comme faite, dont l'objectif mentionne la FTP.
            if (form.mode === 'faite' && s && s.statut !== 'faite' && concerneFtp(s) && (await depot.db.seances.get(s.id))?.statut === 'faite') setFtpPour(s);
          }}
        />
      )}
      {ajout && (
        <Selecteur titre={`Ajouter au ${REPAS.find((r) => r.id === ajout)!.libelle.toLowerCase()}`} avecPlats fermer={() => setAjout(null)}
          valider={async (c) => {
            await depot.ajouterEntree(c.genre === 'aliment'
              ? { jour, repas: ajout, alimentId: c.aliment.id, quantite: c.quantite, type: c.type, origine: 'ajoute' }
              : { jour, repas: ajout, platId: c.plat.id, quantite: c.quantite, type: 'u', origine: 'ajoute' });
            setAjout(null);
          }} />
      )}
      {edition && <EditionEntree e={edition} nom={nomEntree(edition)} fermer={() => setEdition(null)} />}
      {ftpPour && <NouvelleFtp actuelle={d.profil.ftpW} fermer={() => setFtpPour(null)} />}
    </>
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

function Notes(props: { valeur?: number; changer: (v: number) => void; libelle: string }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <span class="doux">{props.libelle}</span>
      <div class="notes">
        {[1, 2, 3, 4, 5].map((n) => (
          <button class={props.valeur === n ? 'actif' : ''} onClick={() => props.changer(n)} aria-label={`${props.libelle} ${n} sur 5`}>{n}</button>
        ))}
      </div>
    </div>
  );
}

/** Bilan du jour, facultatif : il alimente les signes de fatigue du dimanche. */
function BilanDuJour(props: { jour: string; b?: BilanJourEnr }) {
  const [ouvert, setOuvert] = useState(false);
  const [fc, setFc] = useState('');
  const [lieu, setLieu] = useState('');
  const b = props.b;
  const maj = (champs: Partial<BilanJourEnr>) => depot.enregistrerBilanJour(props.jour, champs);
  const rempli = b && (b.sommeil || b.forme || b.douleur !== undefined || b.fcReveil);
  return (
    <div class="carte">
      <button class="choix entre" onClick={() => { setOuvert(!ouvert); setFc(b?.fcReveil ? String(b.fcReveil) : ''); setLieu(b?.localisation ?? ''); }}>
        <strong>Bilan du jour</strong>
        <span class="doux">
          {rempli ? [b!.sommeil && `sommeil ${b!.sommeil}/5`, b!.forme && `forme ${b!.forme}/5`, b!.fcReveil && `FC ${b!.fcReveil}`, b!.douleur && 'douleur'].filter(Boolean).join(' · ') : 'facultatif'} {ouvert ? '▴' : '▾'}
        </span>
      </button>
      {ouvert && (
        <div style={{ marginTop: 8 }}>
          <Notes libelle="Sommeil" valeur={b?.sommeil} changer={(v) => maj({ sommeil: v })} />
          <Notes libelle="Forme" valeur={b?.forme} changer={(v) => maj({ forme: v })} />
          <Champ libelle="FC au réveil (bpm)">
            <input inputMode="numeric" value={fc} onInput={(e) => setFc((e.target as HTMLInputElement).value)} onBlur={() => maj({ fcReveil: nombre(fc) })} />
          </Champ>
          <div class="entre" style={{ marginBottom: 10 }}>
            <span>Douleur articulaire</span>
            <div class="bascule">
              <button class={b?.douleur === false ? 'actif' : ''} onClick={() => maj({ douleur: false, localisation: undefined })}>Non</button>
              <button class={b?.douleur ? 'actif' : ''} onClick={() => maj({ douleur: true })}>Oui</button>
            </div>
          </div>
          {b?.douleur && (
            <Champ libelle="Où ?">
              <input value={lieu} placeholder="genou, cheville…" onInput={(e) => setLieu((e.target as HTMLInputElement).value)} onBlur={() => maj({ localisation: lieu || undefined })} />
            </Champ>
          )}
        </div>
      )}
    </div>
  );
}
