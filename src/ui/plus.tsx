import { useState } from 'preact/hooks';
import type { Jour } from '../core/dates';
import { CITATION_CIQUAL } from '../data/catalogue';
import { AjoutAliment, Aliments } from './aliments';
import { Entrainement } from './entrainement';
import { Frigo } from './frigo';
import { Menus } from './menus';
import { Plats } from './plats';
import { ReglageActivite } from './reglage-activite';
import { Reglages } from './reglages';
import { RepasSemaine } from './repas-semaine';
import { Sauvegarde } from './sauvegarde';

export type PagePlus = 'menu' | 'reglage-activite' | 'entrainement' | 'repas-semaine' | 'frigo' | 'menus' | 'ajout' | 'aliments' | 'plats' | 'reglages' | 'sauvegarde' | 'apropos';

const GROUPES: { titre: string; pages: { id: PagePlus; titre: string; aide?: string }[] }[] = [
  {
    titre: 'Activité',
    pages: [
      { id: 'reglage-activite', titre: 'Réglage', aide: 'Objectifs, blocs et semaine type' },
      { id: 'entrainement', titre: 'Entraînement', aide: 'Progression sur plusieurs mois, Excel' },
    ],
  },
  {
    titre: 'Repas',
    pages: [
      { id: 'repas-semaine', titre: 'Repas de la semaine', aide: 'Les repas prévus et la liste de courses' },
      { id: 'frigo', titre: 'Mon frigo', aide: 'Ce que tu as, pour les menus' },
      { id: 'menus', titre: 'Menus', aide: 'Tes repas enregistrés et ce que tu préfères' },
    ],
  },
  {
    titre: 'Aliments',
    pages: [
      { id: 'ajout', titre: 'Ajout aliment', aide: 'Ajouter ou supprimer mes aliments' },
      { id: 'aliments', titre: 'Aliments', aide: 'Par catégorie, avec leur fiche' },
      { id: 'plats', titre: 'Plats', aide: 'Recettes maison, valeurs pour 100 g' },
    ],
  },
  { titre: 'Application', pages: [{ id: 'reglages', titre: 'Réglages', aide: 'Profil, objectifs de poids, calculs' }, { id: 'sauvegarde', titre: 'Sauvegarde' }, { id: 'apropos', titre: 'À propos' }] },
];

export function Plus(props: { page?: PagePlus; lundi?: Jour; ouvrirActivite: (lundi: Jour) => void }) {
  const [page, setPage] = useState<PagePlus>(props.page ?? 'menu');
  const aller = (p: PagePlus) => {
    setPage(p);
    window.scrollTo(0, 0);
  };
  if (page === 'menu') {
    return (
      <>
        <h1>Plus</h1>
        {GROUPES.map((g) => (
          <div class="carte" key={g.titre}>
            <h2>{g.titre}</h2>
            <ul class="liste">
              {g.pages.map((p) => <li key={p.id}><button class="choix entre" onClick={() => aller(p.id)}><span>{p.titre}{p.aide && <><br /><span class="doux">{p.aide}</span></>}</span><span class="doux">›</span></button></li>)}
            </ul>
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      <div class="ligne titre-page">
        <button class="fleche" onClick={() => aller('menu')} aria-label="Retour">‹</button>
        <h1 style={{ margin: 0 }}>{GROUPES.flatMap((g) => g.pages).find((p) => p.id === page)!.titre}</h1>
      </div>
      {page === 'frigo' && <Frigo />}
      {page === 'reglage-activite' && <ReglageActivite />}
      {page === 'entrainement' && <Entrainement ouvrirReglage={() => aller('reglage-activite')} />}
      {page === 'repas-semaine' && <RepasSemaine lundi={props.lundi} ouvrirActivite={props.ouvrirActivite} ouvrirReglage={() => aller('reglage-activite')} />}
      {page === 'menus' && <Menus />}
      {page === 'ajout' && <AjoutAliment />}
      {page === 'aliments' && <Aliments />}
      {page === 'plats' && <Plats />}
      {page === 'reglages' && <Reglages />}
      {page === 'sauvegarde' && <Sauvegarde />}
      {page === 'apropos' && (
        <div class="carte">
          <p>Application de suivi personnelle. Toutes tes données restent sur le téléphone. Seule exception : quand tu scannes un produit, son numéro de code-barres est envoyé à Open Food Facts pour lire ses valeurs, sans aucune donnée personnelle.</p>
          <p>Composition des aliments : {CITATION_CIQUAL}, version 2025, sous Licence Ouverte. https://doi.org/10.57745/RDMHWY</p>
          <p>Produits scannés : © les contributeurs d’Open Food Facts, sous licence ODbL. https://world.openfoodfacts.org</p>
          <p class="doux">Version {__VERSION__}</p>
        </div>
      )}
    </>
  );
}
