import { useState } from 'preact/hooks';
import { CITATION_CIQUAL } from '../data/catalogue';
import { Aliments } from './aliments';
import { Plats } from './plats';
import { Reglages } from './reglages';
import { Sauvegarde } from './sauvegarde';

export type PagePlus = 'menu' | 'aliments' | 'plats' | 'reglages' | 'sauvegarde' | 'apropos';

const PAGES: { id: PagePlus; titre: string }[] = [
  { id: 'aliments', titre: 'Aliments' },
  { id: 'plats', titre: 'Plats' },
  { id: 'reglages', titre: 'Réglages' },
  { id: 'sauvegarde', titre: 'Sauvegarde' },
  { id: 'apropos', titre: 'À propos' },
];

export function Plus(props: { page?: PagePlus }) {
  const [page, setPage] = useState<PagePlus>(props.page ?? 'menu');
  if (page === 'menu') {
    return (
      <>
        <h1>Plus</h1>
        <ul class="liste carte">
          {PAGES.map((p) => <li><button class="choix entre" onClick={() => setPage(p.id)}><span>{p.titre}</span><span class="doux">›</span></button></li>)}
        </ul>
      </>
    );
  }
  return (
    <>
      <div class="ligne">
        <button class="discret" onClick={() => setPage('menu')} aria-label="Retour">‹</button>
        <h1 style={{ margin: 0 }}>{PAGES.find((p) => p.id === page)!.titre}</h1>
      </div>
      {page === 'aliments' && <Aliments />}
      {page === 'plats' && <Plats />}
      {page === 'reglages' && <Reglages />}
      {page === 'sauvegarde' && <Sauvegarde />}
      {page === 'apropos' && (
        <div class="carte">
          <p>Application de suivi personnelle. Toutes les données restent sur le téléphone ; aucune n'est envoyée sur Internet.</p>
          <p>Composition des aliments : {CITATION_CIQUAL}, version 2025, sous Licence Ouverte. https://doi.org/10.57745/RDMHWY</p>
          <p class="doux">Version {__VERSION__}</p>
        </div>
      )}
    </>
  );
}
