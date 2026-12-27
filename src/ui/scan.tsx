import { useEffect, useRef, useState } from 'preact/hooks';
import { codeValide, type ProduitLu } from '../core/codebarre';
import { chercherProduit } from '../data/codebarre';
import * as depot from '../data/depot';
import { FormulaireAliment } from './aliments';
import { Feuille } from './commun';
import { kcal } from './format';

interface Detecteur { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> }
type ClasseDetecteur = new (o: { formats: string[] }) => Detecteur;

/** Scan d'un code-barres, puis fiche créée en un appui. La saisie du numéro reste possible sans appareil photo. */
export function Scan(props: { choisir: (alimentId: string) => void | Promise<void>; fermer: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState('');
  const [camera, setCamera] = useState(true);
  const [saisi, setSaisi] = useState('');
  const [code, setCode] = useState('');
  const [etat, setEtat] = useState<'lecture' | 'recherche' | 'trouve' | 'formulaire' | 'echec'>('lecture');
  const [produit, setProduit] = useState<ProduitLu | undefined>();

  async function traiter(c: string) {
    setCode(c);
    setMessage('');
    const connu = [...(await depot.catalogue()).values()].find((a) => a.codeBarre === c && !a.masque);
    if (connu) return props.choisir(connu.id);
    setEtat('recherche');
    try {
      const p = await chercherProduit(c);
      setProduit(p);
      if (!p) setMessage('Produit absent d’Open Food Facts : recopie les valeurs de l’étiquette.');
      setEtat(p && !p.manquantes.length ? 'trouve' : 'formulaire');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Recherche impossible.');
      setEtat('echec');
    }
  }

  useEffect(() => {
    if (etat !== 'lecture') return;
    const Classe = (globalThis as unknown as { BarcodeDetector?: ClasseDetecteur }).BarcodeDetector;
    if (!Classe || !navigator.mediaDevices?.getUserMedia) {
      setCamera(false);
      return;
    }
    let actif = true;
    let flux: MediaStream | undefined;
    (async () => {
      try {
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!actif || !video.current) return flux.getTracks().forEach((t) => t.stop());
        video.current.srcObject = flux;
        await video.current.play();
        const detecteur = new Classe({ formats: ['ean_13', 'ean_8', 'upc_a'] });
        while (actif && video.current) {
          const lus = await detecteur.detect(video.current).catch(() => []);
          const bon = lus.map((l) => l.rawValue).find(codeValide);
          if (bon && actif) {
            traiter(bon);
            break;
          }
          await new Promise((ok) => setTimeout(ok, 200));
        }
      } catch {
        if (actif) setCamera(false);
      }
    })();
    return () => {
      actif = false;
      flux?.getTracks().forEach((t) => t.stop());
    };
  }, [etat]);

  if (etat === 'formulaire') {
    const texte = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
    return (
      <FormulaireAliment
        titre="Compléter le produit"
        note={message || `Valeur(s) absente(s) de la fiche : ${produit?.manquantes.join(', ')}. Complète-les avec l’étiquette.`}
        codeBarre={code}
        initial={{ nom: produit?.nom ?? '', kcal: texte(produit?.kcal), proteines: texte(produit?.proteines), lipides: texte(produit?.lipides), glucides_nets: texte(produit?.glucides), fibres: texte(produit?.fibres), poids_unitaire_g: texte(produit?.poidsUnitaireG), libelle_unite: produit?.libelleUnite ?? '' }}
        fermer={(id) => (id ? props.choisir(id) : props.fermer())}
      />
    );
  }
  if (etat === 'trouve' && produit) {
    return (
      <Feuille titre="Produit trouvé" fermer={props.fermer}>
        <p><strong>{produit.nom}</strong></p>
        <p class="doux">Pour 100 g : {kcal(produit.kcal!)} · P {produit.proteines!.toLocaleString('fr-FR')} g · L {produit.lipides!.toLocaleString('fr-FR')} g · G {produit.glucides!.toLocaleString('fr-FR')} g</p>
        <div class="grille2">
          <button class="second" onClick={() => { setMessage('Corrige les valeurs si besoin.'); setEtat('formulaire'); }}>Corriger</button>
          <button onClick={async () => {
            const { manquantes: _m, ...p } = produit;
            await props.choisir(await depot.enregistrerCodeBarre(p));
          }}>Ajouter</button>
        </div>
        <p class="doux">Source : Open Food Facts, licence ODbL.</p>
      </Feuille>
    );
  }
  if (etat === 'echec') {
    return (
      <Feuille titre="Scanner un produit" fermer={props.fermer}>
        <div class="alerte">{message}</div>
        <button class="large" onClick={() => traiter(code)}>Réessayer</button>
        <div class="grille2" style={{ marginTop: '10px' }}>
          <button class="second" onClick={() => { setMessage(''); setEtat('lecture'); }}>Autre produit</button>
          <button class="second" onClick={() => { setProduit(undefined); setMessage('Recopie les valeurs de l’étiquette.'); setEtat('formulaire'); }}>Saisir à la main</button>
        </div>
      </Feuille>
    );
  }
  return (
    <Feuille titre="Scanner un produit" fermer={props.fermer}>
      {etat === 'recherche' ? <p>Recherche du produit {code}…</p> : (
        <>
          {camera ? (
            <>
              <video ref={video} class="scan" muted playsInline />
              <p class="doux">Vise le code-barres.</p>
            </>
          ) : (
            <p class="doux">L’appareil photo n’est pas disponible. Autorise-le dans Chrome, ou recopie le numéro sous le code-barres.</p>
          )}
          {message && <div class="alerte">{message}</div>}
          <div class="qte">
            <input inputMode="numeric" aria-label="Numéro du code-barres" placeholder="Numéro du code-barres" value={saisi} onInput={(e) => setSaisi((e.target as HTMLInputElement).value.replace(/\D/g, ''))} />
            <button disabled={!codeValide(saisi)} onClick={() => traiter(saisi)}>Chercher</button>
          </div>
          {saisi.length >= 13 && !codeValide(saisi) && <p class="depasse">Ce numéro n’est pas un code-barres valide : vérifie les chiffres.</p>}
          <p class="doux">Seul ce numéro est envoyé à Open Food Facts. Un produit déjà scanné fonctionne sans Internet.</p>
        </>
      )}
    </Feuille>
  );
}
