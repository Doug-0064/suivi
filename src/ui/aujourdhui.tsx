import { useState } from 'preact/hooks';
import { age, jourLocal } from '../core/dates';
import { valeursRetenues } from '../core/journee';
import { LIBELLES_SEANCE } from '../core/seances';
import * as depot from '../data/depot';
import { REPAS, type Seance } from '../data/modele';
import { Barre } from './commun';
import { donneesDuJour } from './donnees';
import { dateLongue, kcal } from './format';
import { useLive } from './hooks';
import { FormulaireSeance } from './seance';
import { additionner } from '../core/aliments';

export function Aujourdhui(props: { ouvrirJournal: () => void; ouvrirPoids: () => void; rappelSauvegarde: boolean; ouvrirSauvegarde: () => void }) {
  const jour = jourLocal();
  const d = useLive(() => donneesDuJour(jour), [jour]);
  const [form, setForm] = useState<{ seance?: Seance; mode: 'prevue' | 'faite' } | null>(null);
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

      {props.rappelSauvegarde && (
        <div class="alerte entre">
          <span>Dimanche : pense à faire une sauvegarde.</span>
          <button class="discret" onClick={props.ouvrirSauvegarde}>Sauvegarder</button>
        </div>
      )}
      {b.deficit.serre && !d.alertes.some((a) => a.code === 'objectif-ambitieux') && (
        <div class="alerte">Objectif serré : le déficit est plafonné à {d.c.plafondDeficit} kcal par jour.</div>
      )}
      {d.alertes.map((a) => (
        <div class="alerte">{a.message}</div>
      ))}

      <div class="carte">
        <div class="entre">
          <h2>Séances</h2>
          <button class="discret" onClick={() => setForm({ mode: 'prevue' })}>+ Ajouter</button>
        </div>
        {d.seances.length === 0 && <p class="doux">Aucune séance aujourd'hui.</p>}
        <ul class="liste">
          {d.seances.map((s, i) => {
            const v = valeursRetenues(s);
            return (
              <li>
                <div class="entre">
                  <div>
                    <strong style={{ textDecoration: s.statut === 'annulee' ? 'line-through' : 'none' }}>{LIBELLES_SEANCE[s.type]}</strong>
                    <div class="doux">
                      {s.statut === 'faite' ? 'Faite' : s.statut === 'annulee' ? 'Annulée' : 'Prévue'}
                      {v?.dureeMin ? ` · ${v.dureeMin} min` : ''} · {kcal(b.coutsSeances[i]?.kcal ?? 0)}
                    </div>
                  </div>
                  <div class="ligne">
                    {s.statut === 'prevue' && <button onClick={() => setForm({ seance: s, mode: 'faite' })}>Faite</button>}
                    <button class="discret" onClick={() => setForm({ seance: s, mode: s.statut === 'faite' ? 'faite' : 'prevue' })}>Modifier</button>
                  </div>
                </div>
                <div class="ligne" style={{ justifyContent: 'flex-end' }}>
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

      <div class="carte">
        <div class="entre">
          <h2>Repas</h2>
          <button class="discret" onClick={props.ouvrirJournal}>Journal ›</button>
        </div>
        <ul class="liste">
          {REPAS.map((r) => {
            const lignes = d.entrees.filter((e) => e.repas === r.id);
            const t = additionner(lignes.map((e) => depot.apportEntree(e, d.cat, d.plats)));
            return (
              <li class="entre" onClick={props.ouvrirJournal}>
                <span>{r.libelle}</span>
                <span class="doux">{lignes.length ? kcal(t.kcal) : '—'}</span>
              </li>
            );
          })}
        </ul>
      </div>
      {form && <FormulaireSeance jour={jour} seance={form.seance} mode={form.mode} ctx={ctx} c={d.c} fermer={() => setForm(null)} />}
    </>
  );
}
