import { liveQuery } from 'dexie';
import { useEffect, useState } from 'preact/hooks';

/** Requête IndexedDB observée : l'écran se met à jour dès que les données changent. */
export function useLive<T>(requete: () => Promise<T>, deps: unknown[]): T | undefined {
  const [v, setV] = useState<T>();
  useEffect(() => {
    const sub = liveQuery(requete).subscribe({ next: setV, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}

export function usePromesse<T>(f: () => Promise<T>, deps: unknown[]): T | undefined {
  const [v, setV] = useState<T>();
  useEffect(() => {
    let actif = true;
    f().then((r) => actif && setV(r));
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}
