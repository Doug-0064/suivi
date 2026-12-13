import { useState } from 'preact/hooks';
import * as depot from './data/depot';
import { Accueil } from './ui/accueil';
import { Aujourdhui } from './ui/aujourdhui';
import { useLive } from './ui/hooks';
import { Journal } from './ui/journal';
import { Plus, type PagePlus } from './ui/plus';
import { Plan } from './ui/plan';
import { Poids } from './ui/poids';
import { CLE_DERNIERE_SAUVEGARDE } from './ui/sauvegarde';
import { jourLocal } from './core/dates';

type Onglet = 'aujourdhui' | 'journal' | 'poids' | 'plan' | 'plus';

const ONGLETS: { id: Onglet; libelle: string; ico: string }[] = [
  { id: 'aujourdhui', libelle: "Aujourd'hui", ico: '◉' },
  { id: 'journal', libelle: 'Journal', ico: '☰' },
  { id: 'poids', libelle: 'Poids', ico: '⚖' },
  { id: 'plan', libelle: 'Plan', ico: '▦' },
  { id: 'plus', libelle: 'Plus', ico: '⋯' },
];

export function App() {
  const etat = useLive(async () => ({ profil: await depot.lireProfil() }), []);
  const [onglet, setOnglet] = useState<Onglet>('aujourdhui');
  const [pagePlus, setPagePlus] = useState<PagePlus>('menu');
  if (!etat) return null;
  if (!etat.profil) return <Accueil />;

  const dimanche = new Date().getDay() === 0 && localStorage.getItem(CLE_DERNIERE_SAUVEGARDE) !== jourLocal();
  const aller = (o: Onglet, p: PagePlus = 'menu') => {
    setPagePlus(p);
    setOnglet(o);
    window.scrollTo(0, 0);
  };

  return (
    <>
      {onglet === 'aujourdhui' && (
        <Aujourdhui ouvrirJournal={() => aller('journal')} ouvrirPoids={() => aller('poids')} rappelSauvegarde={dimanche} ouvrirSauvegarde={() => aller('plus', 'sauvegarde')} />
      )}
      {onglet === 'journal' && <Journal />}
      {onglet === 'poids' && <Poids />}
      {onglet === 'plan' && <Plan />}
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
