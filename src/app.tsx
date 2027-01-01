import { useEffect, useState } from 'preact/hooks';
import { verifierRecalage } from './data/recalage';
import { CarteRecalage } from './ui/recalage';
import * as depot from './data/depot';
import { semaineValidee } from './data/semaine';
import { Accueil } from './ui/accueil';
import { Aujourdhui } from './ui/aujourdhui';
import { useLive } from './ui/hooks';
import { Journal } from './ui/journal';
import { Plus, type PagePlus } from './ui/plus';
import { Poids } from './ui/poids';
import { CLE_DERNIERE_SAUVEGARDE } from './ui/sauvegarde';
import { ajouterJours, jourLocal, lundiDe, type Jour } from './core/dates';
import { Activite } from './ui/activite';

type Onglet = 'aujourdhui' | 'journal' | 'poids' | 'activite' | 'plus';

const ONGLETS: { id: Onglet; libelle: string; ico: string }[] = [
  { id: 'aujourdhui', libelle: "Aujourd'hui", ico: '◉' },
  { id: 'journal', libelle: 'Journal', ico: '☰' },
  { id: 'poids', libelle: 'Poids', ico: '⚖' },
  { id: 'activite', libelle: 'Activité', ico: '▦' },
  { id: 'plus', libelle: 'Plus', ico: '⋯' },
];

export function App() {
  const lundiSuivant = ajouterJours(lundiDe(jourLocal()), 7);
  const etat = useLive(async () => ({ profil: await depot.lireProfil(), preparee: await semaineValidee(depot.db, lundiSuivant) }), [lundiSuivant]);
  const [onglet, setOnglet] = useState<Onglet>('aujourdhui');
  useEffect(() => {
    // Recalage toutes les 3 semaines : vérifié à l'ouverture, sans rien modifier sans accord.
    verifierRecalage(jourLocal()).catch((e) => console.error(e));
  }, []);
  /** Semaine ouverte depuis un autre écran. */
  const [lundi, setLundi] = useState<Jour | undefined>();
  const [pagePlus, setPagePlus] = useState<PagePlus>('menu');
  if (!etat) return null;
  if (!etat.profil) return <Accueil />;

  const estDimanche = new Date().getDay() === 0;
  const dimanche = estDimanche && localStorage.getItem(CLE_DERNIERE_SAUVEGARDE) !== jourLocal();
  const aller = (o: Onglet, p: PagePlus = 'menu', l?: Jour) => {
    setPagePlus(p);
    setLundi(l);
    setOnglet(o);
    window.scrollTo(0, 0);
  };

  return (
    <>
      {onglet === 'aujourdhui' && (
        <Aujourdhui
          ouvrirPoids={() => aller('poids')}
          rappelSauvegarde={dimanche}
          ouvrirSauvegarde={() => aller('plus', 'sauvegarde')}
          rappelSemaine={estDimanche && !etat.preparee}
          preparerSemaine={() => aller('activite', 'menu', lundiSuivant)}
          carteRecalage={<CarteRecalage />}
        />
      )}
      {onglet === 'journal' && <Journal />}
      {onglet === 'poids' && <Poids />}
      {onglet === 'activite' && <Activite key={lundi} lundi={lundi} ouvrirRepas={(l) => aller('plus', 'repas-semaine', l)} ouvrirPlan={() => aller('plus', 'entrainement')} />}
      {onglet === 'plus' && <Plus key={pagePlus} page={pagePlus} lundi={lundi} ouvrirActivite={(l) => aller('activite', 'menu', l)} />}
      <nav class="onglets">
        {ONGLETS.map((o) => (
          <button class={onglet === o.id ? 'actif' : ''} onClick={() => aller(o.id)}>
            <span class="ico">{o.ico}</span>
            {o.libelle}
          </button>
        ))}
      </nav>
    </>
  );
}
