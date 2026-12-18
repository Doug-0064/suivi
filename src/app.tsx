import { useEffect, useState } from 'preact/hooks';
import { verifierRecalage } from './data/recalage';
import { CarteRecalage } from './ui/recalage';
import * as depot from './data/depot';
import { Accueil } from './ui/accueil';
import { Aujourdhui } from './ui/aujourdhui';
import { useLive } from './ui/hooks';
import { Journal } from './ui/journal';
import { Plus, type PagePlus } from './ui/plus';
import { Plan } from './ui/plan';
import { Poids } from './ui/poids';
import { CLE_DERNIERE_SAUVEGARDE } from './ui/sauvegarde';
import { ajouterJours, jourLocal, lundiDe, type Jour } from './core/dates';
import { lirePlan } from './ui/donnees';
import { exporterResultats, SemaineProposee, semaineSuivantePreparee } from './ui/semaine';

type Onglet = 'aujourdhui' | 'journal' | 'poids' | 'plan' | 'plus';

const ONGLETS: { id: Onglet; libelle: string; ico: string }[] = [
  { id: 'aujourdhui', libelle: "Aujourd'hui", ico: '◉' },
  { id: 'journal', libelle: 'Journal', ico: '☰' },
  { id: 'poids', libelle: 'Poids', ico: '⚖' },
  { id: 'plan', libelle: 'Plan', ico: '▦' },
  { id: 'plus', libelle: 'Plus', ico: '⋯' },
];

export function App() {
  const etat = useLive(async () => ({ profil: await depot.lireProfil(), plan: !!(await lirePlan()), preparee: await semaineSuivantePreparee() }), []);
  const [onglet, setOnglet] = useState<Onglet>('aujourdhui');
  const [preparer, setPreparer] = useState<Jour | null>(null);
  useEffect(() => {
    // Recalage toutes les 3 semaines : vérifié à l'ouverture, sans rien modifier sans accord.
    verifierRecalage(jourLocal()).catch((e) => console.error(e));
  }, []);
  const [pagePlus, setPagePlus] = useState<PagePlus>('menu');
  if (!etat) return null;
  if (!etat.profil) return <Accueil />;

  const estDimanche = new Date().getDay() === 0;
  const dimanche = estDimanche && localStorage.getItem(CLE_DERNIERE_SAUVEGARDE) !== jourLocal();
  const lundiSuivant = ajouterJours(lundiDe(jourLocal()), 7);
  const aller = (o: Onglet, p: PagePlus = 'menu') => {
    setPagePlus(p);
    setOnglet(o);
    window.scrollTo(0, 0);
  };

  return (
    <>
      {onglet === 'aujourdhui' && (
        <Aujourdhui
          ouvrirJournal={() => aller('journal')}
          ouvrirPoids={() => aller('poids')}
          rappelSauvegarde={dimanche}
          ouvrirSauvegarde={() => aller('plus', 'sauvegarde')}
          rappelSemaine={estDimanche && etat.plan && !etat.preparee}
          preparerSemaine={() => setPreparer(lundiSuivant)}
          carteRecalage={<CarteRecalage />}
        />
      )}
      {onglet === 'journal' && <Journal />}
      {onglet === 'poids' && <Poids />}
      {onglet === 'plan' && <Plan preparer={setPreparer} exporter={exporterResultats} />}
      {preparer && <SemaineProposee lundi={preparer} fermer={() => setPreparer(null)} />}
      {onglet === 'plus' && <Plus key={pagePlus} page={pagePlus} />}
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
