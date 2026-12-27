import { useMemo, useState } from 'preact/hooks';
import { listeCourses, type ArticleCourse } from '../core/courses';
import { ajouterJours, jourLocal, lundiDe, type Jour } from '../core/dates';
import { cocherCourse, idCourse, rangerCourses } from '../data/courses';
import { db } from '../data/depot';
import { besoinsCourses, contexteMenus } from '../data/menus';
import { Bascule } from './commun';
import { jourMois } from './format';
import { useLive } from './hooks';

export function Courses(props: { lundi?: Jour }) {
  const cetteSemaine = lundiDe(jourLocal());
  const [semaine, setSemaine] = useState<Jour>(props.lundi && props.lundi > cetteSemaine ? props.lundi : cetteSemaine);
  const d = useLive(async () => {
    const [x, coches] = await Promise.all([contexteMenus(), db.courses.where('semaine').equals(semaine).toArray()]);
    return { x, coches: new Set(coches.filter((c) => c.coche && !c.supprime).map((c) => c.id)) };
  }, [semaine]);
  const [message, setMessage] = useState('');
  const debut = semaine === cetteSemaine ? jourLocal() : semaine;
  const fin = ajouterJours(semaine, 6);
  const liste = useMemo(() => (d ? listeCourses(besoinsCourses(d.x, debut, fin), debut, fin, d.x.cat, d.x.frigo) : undefined), [d, debut, fin]);
  if (!d || !liste) return null;
  const groupes = [
    ...(liste.grande.length ? [{ debut: semaine, titre: 'Grande course', note: 'Se garde toute la semaine.', articles: liste.grande }] : []),
    ...liste.frais.map((f) => ({ debut: f.debut, titre: `Frais du ${jourMois(f.debut)}${f.fin !== f.debut ? ` au ${jourMois(f.fin)}` : ''}`, note: 'À acheter juste avant.', articles: f.articles })),
  ];
  const tous = groupes.flatMap((g) => g.articles.map((a) => ({ ...a, debut: g.debut, titre: g.titre })));
  const achetes = tous.filter((a) => d.coches.has(idCourse(a.debut, a.alimentId)));

  async function copier() {
    const texte = groupes.map((g) => `${g.titre}\n${g.articles.map((a) => `- ${a.nom} : ${a.texte}`).join('\n')}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(texte);
      setMessage('Liste copiée.');
    } catch {
      setMessage('La copie n’a pas été autorisée par le téléphone.');
    }
  }
  const Article = (p: { a: ArticleCourse; debut: Jour }) => {
    const coche = d.coches.has(idCourse(p.debut, p.a.alimentId));
    return (
      <li>
        <label class="case">
          <input type="checkbox" checked={coche} onChange={() => cocherCourse(semaine, p.debut, p.a.alimentId, !coche)} />
          <span class={`etire ${coche ? 'barre-texte' : ''}`}>{p.a.nom}<br /><span class="doux">{p.a.texte}{p.a.aVerifier ? ' · tu en as déjà, à vérifier' : ''}</span></span>
        </label>
      </li>
    );
  };
  return (
    <>
      <Bascule valeur={semaine === cetteSemaine ? 'cette' : 'suivante'} changer={(v) => setSemaine(v === 'cette' ? cetteSemaine : ajouterJours(cetteSemaine, 7))}
        options={[{ v: 'cette', l: 'Cette semaine' }, { v: 'suivante', l: 'Semaine suivante' }]} />
      <p class="doux">Ce qu’il faut pour les repas prévus et pas encore mangés, moins ce que tu as déjà au frigo.</p>
      {tous.length === 0 && <div class="carte">Rien à acheter. Si la semaine n’a pas encore de menus, propose-la dans l’onglet Plan.</div>}
      {groupes.map((g) => (
        <div class="carte" key={g.debut + g.titre}>
          <h2>{g.titre}</h2>
          <p class="doux" style={{ margin: 0 }}>{g.note}</p>
          {[...new Set(g.articles.map((a) => a.rayon))].map((r) => (
            <section key={r}>
              <p class="doux groupe">{r}</p>
              <ul class="liste">{g.articles.filter((a) => a.rayon === r).map((a) => <Article key={a.alimentId} a={a} debut={g.debut} />)}</ul>
            </section>
          ))}
        </div>
      ))}
      {message && <div class="alerte">{message}</div>}
      {tous.length > 0 && (
        <div class="grille2">
          <button class="second" onClick={copier}>Copier la liste</button>
          <button disabled={!achetes.length} onClick={async () => { await rangerCourses(achetes, d.x.frigo); setMessage(`${achetes.length} article(s) ajouté(s) à ton frigo.`); }}>Mettre au frigo</button>
        </div>
      )}
    </>
  );
}
