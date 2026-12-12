import { useState } from 'preact/hooks';
import { COEFFICIENTS_DEFAUT } from '../core/reglages';
import { demanderStockagePersistant } from '../data/db';
import * as depot from '../data/depot';
import { Champ } from './commun';
import { maintenantLocal, nombre } from './format';

/** Premier lancement : le profil est vide, rien de personnel n'est écrit dans le code. */
export function Accueil() {
  const [f, setF] = useState({ taille: '', naissance: '', poids: '', dateObjectif: '', poidsObjectif: '', proteines: '', glucides: '' });
  const [erreur, setErreur] = useState('');
  const maj = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });

  async function commencer() {
    const taille = nombre(f.taille), poids = nombre(f.poids), cible = nombre(f.poidsObjectif);
    const proteines = nombre(f.proteines), glucides = nombre(f.glucides);
    if (!taille || !f.naissance || !poids) return setErreur('Taille, date de naissance et poids sont nécessaires au calcul.');
    await demanderStockagePersistant();
    await depot.enregistrerProfil({
      sexe: 'H',
      tailleCm: taille,
      naissance: f.naissance,
      objectifs: f.dateObjectif && cible ? [{ date: f.dateObjectif, poidsKg: cible }] : [],
      maintiens: [],
    });
    await depot.enregistrerCoefficients({ ...COEFFICIENTS_DEFAUT, proteinesG: proteines ?? 0, glucidesPalierG: glucides ?? 0 });
    await depot.ajouterPesee(maintenantLocal(), poids);
  }

  return (
    <>
      <h1>Bienvenue</h1>
      <p class="doux">Tes données restent sur ce téléphone. Rien n'est envoyé sur Internet. Tu pourras tout modifier ensuite dans Plus › Réglages.</p>
      <div class="carte">
        <div class="grille2">
          <Champ libelle="Taille (cm)"><input inputMode="decimal" value={f.taille} onInput={maj('taille')} /></Champ>
          <Champ libelle="Date de naissance"><input type="date" value={f.naissance} onInput={maj('naissance')} /></Champ>
        </div>
        <Champ libelle="Poids à jeun aujourd'hui (kg)"><input inputMode="decimal" value={f.poids} onInput={maj('poids')} /></Champ>
      </div>
      <div class="carte">
        <h2>Premier objectif</h2>
        <div class="grille2">
          <Champ libelle="Date"><input type="date" value={f.dateObjectif} onInput={maj('dateObjectif')} /></Champ>
          <Champ libelle="Poids visé (kg)"><input inputMode="decimal" value={f.poidsObjectif} onInput={maj('poidsObjectif')} /></Champ>
        </div>
        <div class="grille2">
          <Champ libelle="Protéines par jour (g)"><input inputMode="decimal" value={f.proteines} onInput={maj('proteines')} /></Champ>
          <Champ libelle="Glucides nets par jour (g)"><input inputMode="decimal" value={f.glucides} onInput={maj('glucides')} /></Champ>
        </div>
      </div>
      {erreur && <div class="alerte">{erreur}</div>}
      <button style={{ width: '100%' }} onClick={commencer}>Commencer</button>
    </>
  );
}
