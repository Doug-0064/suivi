import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';

export function Feuille(props: { titre: string; fermer: () => void; children: ComponentChildren }) {
  return (
    <div class="feuille-fond" onClick={(e) => e.target === e.currentTarget && props.fermer()}>
      <div class="feuille" role="dialog" aria-label={props.titre}>
        <div class="entre">
          <h2>{props.titre}</h2>
          <button class="discret" onClick={props.fermer} aria-label="Fermer">✕</button>
        </div>
        {props.children}
      </div>
    </div>
  );
}

export function Bascule<T extends string>(props: { valeur: T; options: { v: T; l: string; desactive?: boolean }[]; changer: (v: T) => void }) {
  return (
    <div class="bascule">
      {props.options.map((o) => (
        <button type="button" class={o.v === props.valeur ? 'actif' : ''} disabled={o.desactive} onClick={() => props.changer(o.v)}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

/** Ligne qu'on supprime en la faisant glisser vers la gauche. */
export function LigneGlissante(props: { supprimer: () => void; children: ComponentChildren }) {
  const depart = useRef<number | null>(null);
  const [dx, setDx] = useState(0);
  return (
    <li
      class="glisse"
      style={{ transform: `translateX(${dx}px)` }}
      onTouchStart={(e) => (depart.current = e.touches[0].clientX)}
      onTouchMove={(e) => depart.current !== null && setDx(Math.min(0, e.touches[0].clientX - depart.current))}
      onTouchEnd={() => {
        if (dx < -110) props.supprimer();
        depart.current = null;
        setDx(0);
      }}
    >
      {props.children}
    </li>
  );
}

export function Champ(props: { libelle: string; children: ComponentChildren }) {
  return (
    <label>
      <span>{props.libelle}</span>
      {props.children}
    </label>
  );
}

export function Barre(props: { nom: string; unite?: string; objectif: number; consomme: number; couleur: string }) {
  const reste = props.objectif - props.consomme;
  const pct = props.objectif > 0 ? Math.min(100, (props.consomme / props.objectif) * 100) : 0;
  const depasse = reste < 0;
  const u = props.unite ?? 'g';
  const n = (v: number) => Math.round(v).toLocaleString('fr-FR');
  return (
    <div class="barre">
      <div class="entre">
        <strong>{props.nom}</strong>
        <span class={depasse ? 'depasse' : 'doux'}>
          {n(props.consomme)} / {n(props.objectif)} {u} · {depasse ? `+${n(-reste)} ${u}` : `reste ${n(reste)} ${u}`}
        </span>
      </div>
      <div class="piste">
        <div class="rempli" style={{ width: `${pct}%`, background: depasse ? 'var(--orange)' : props.couleur }} />
      </div>
    </div>
  );
}
