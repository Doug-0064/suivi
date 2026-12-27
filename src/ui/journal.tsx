import { useState } from 'preact/hooks';
import { ajouterJours, jourLocal, type Jour } from '../core/dates';
import { donneesDuJour } from './donnees';
import { dateLongue, kcal } from './format';
import { useLive } from './hooks';
import { BarresJour, CartesRepas, CarteSeances, TuilesObjectif } from './jour';

/** Navigation entre jours ou semaines : grandes flèches de part et d'autre du titre. */
export function Navigation(props: { titre: string; precedent: () => void; suivant: () => void; quoi: string; milieu?: () => void }) {
  return (
    <div class="navigation">
      <button class="fleche" onClick={props.precedent} aria-label={`${props.quoi} précédent${props.quoi === 'Semaine' ? 'e' : ''}`}>‹</button>
      <h1 class="majuscule" onClick={props.milieu}>{props.titre}</h1>
      <button class="fleche" onClick={props.suivant} aria-label={`${props.quoi} suivant${props.quoi === 'Semaine' ? 'e' : ''}`}>›</button>
    </div>
  );
}

/** Consultation d'une journée ; « Modifier » permet de corriger ou de rattraper ce jour-là. */
export function Journal() {
  const [jour, setJour] = useState<Jour>(jourLocal());
  const [modifier, setModifier] = useState(false);
  const d = useLive(() => donneesDuJour(jour), [jour]);
  const aller = (j: Jour) => {
    setJour(j);
    setModifier(false);
    window.scrollTo(0, 0);
  };
  const b = d?.jour === jour ? d.bilan : undefined;
  return (
    <>
      <Navigation quoi="Jour" titre={jour === jourLocal() ? "Aujourd'hui" : dateLongue(jour)} precedent={() => aller(ajouterJours(jour, -1))} suivant={() => aller(ajouterJours(jour, 1))} />
      {jour !== jourLocal() && <p style={{ textAlign: 'center', margin: 0 }}><button class="discret" onClick={() => aller(jourLocal())}>Revenir à aujourd'hui</button></p>}
      {d && d.jour === jour && (
        <>
          {b && (d.passe ? (
            <div class="carte">
              <h2>Consommé</h2>
              <BarresJour objectif={b.objectif} consomme={b.consomme} />
            </div>
          ) : (
            <div class="carte">
              <h2>Objectifs du jour</h2>
              <TuilesObjectif o={b.objectif} />
              {(b.consomme.kcal > 0 || d.prevu.kcal > 0) && (
                <p class="doux" style={{ marginBottom: 0 }}>{[b.consomme.kcal > 0 ? `Déjà mangé : ${kcal(b.consomme.kcal)}` : '', d.prevu.kcal > 0 ? `Menus prévus : ${kcal(d.prevu.kcal)}` : ''].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          ))}
          <button class={modifier ? 'large' : 'second large'} onClick={() => setModifier(!modifier)}>{modifier ? 'Terminé' : 'Modifier'}</button>
          {modifier && <p class="doux">Tu modifies {jour === jourLocal() ? 'la journée en cours' : `le ${dateLongue(jour)}`}. Chaque changement est enregistré tout de suite.</p>}
          <CartesRepas key={`r${modifier}`} d={d} modifiable={modifier} />
          <CarteSeances key={`s${modifier}`} d={d} modifiable={modifier} detailOuvert={d.passe && !modifier} />
        </>
      )}
    </>
  );
}
