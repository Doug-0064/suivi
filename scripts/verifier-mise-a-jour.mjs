// Vérifie que la mise à jour de l'application installée conserve les données.
// Usage : node scripts/verifier-mise-a-jour.mjs <dist de l'ancienne version> <dist de la nouvelle>
// 1. sert l'ancienne version, crée un profil FICTIF et des données fictives, attend le service worker ;
// 2. remplace les fichiers servis par la nouvelle version, à la même adresse ;
// 3. recharge comme le ferait le téléphone et compare toutes les données, table par table.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';

// Playwright n'est pas une dépendance du projet : on utilise celui installé sur la machine.
const { chromium } = createRequire(import.meta.url)('playwright');

const [ancienne, nouvelle] = process.argv.slice(2);
if (!ancienne || !nouvelle) throw new Error('Usage : node scripts/verifier-mise-a-jour.mjs <dist ancienne> <dist nouvelle>');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.css': 'text/css' };
let racine = ancienne;
const serveur = createServer(async (req, res) => {
  let chemin = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (chemin.endsWith('/')) chemin += 'index.html';
  const f = join(racine, chemin);
  try {
    await stat(f);
    res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(await readFile(f));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => serveur.listen(4319, '127.0.0.1', r));
const URL_APP = 'http://127.0.0.1:4319/';

const lireTout = () =>
  new Promise((ok, ko) => {
    const r = indexedDB.open('suivi');
    r.onerror = () => ko(r.error);
    r.onsuccess = async () => {
      const db = r.result;
      const res = { version: db.version, tables: {} };
      for (const nom of [...db.objectStoreNames]) {
        res.tables[nom] = await new Promise((o) => {
          const q = db.transaction(nom).objectStore(nom).getAll();
          q.onsuccess = () => o(q.result);
        });
      }
      db.close();
      ok(res);
    };
  });

const navigateur = await chromium.launch();
const contexte = await navigateur.newContext({ viewport: { width: 412, height: 915 } });
const page = await contexte.newPage();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));

// 1. Ancienne version : premier lancement avec un profil fictif (section 4 du cahier des charges).
await page.goto(URL_APP);
await page.getByLabel('Taille (cm)').fill('180');
await page.getByLabel('Date de naissance').fill('1976-01-01');
await page.getByLabel("Poids à jeun aujourd'hui (kg)").fill('90');
await page.getByRole('button', { name: /Commencer/ }).click();
await page.getByText('Il reste').waitFor();
await page.evaluate(() => navigator.serviceWorker.ready);
// Quelques données fictives de plus, écrites comme le ferait l'application.
await page.evaluate(
  () =>
    new Promise((ok) => {
      const r = indexedDB.open('suivi');
      r.onsuccess = () => {
        const db = r.result;
        const t = db.transaction(['entrees', 'seances', 'pesees', 'aliments'], 'readwrite');
        const h = { creeLe: '2026-03-02T08:00:00.000Z', modifieLe: '2026-03-02T08:00:00.000Z' };
        t.objectStore('entrees').put({ id: 'e1', ...h, jour: '2026-03-02', repas: 'dejeuner', alimentId: 'ciqual:22000', quantite: 2, type: 'u', origine: 'ajoute' });
        t.objectStore('seances').put({ id: 's1', ...h, jour: '2026-03-02', type: 'renfo', statut: 'faite', prevu: { dureeMin: 45 }, reel: { dureeMin: 50 }, ressenti: 6 });
        t.objectStore('pesees').put({ id: 'p1', ...h, dateHeure: '2026-03-01T07:00', poidsKg: 90.4 });
        t.objectStore('aliments').put({ id: 'ciqual:22000', ...h, source: 'ciqual', favori: true });
        t.oncomplete = () => (db.close(), ok());
      };
    }),
);
await page.reload();
await page.getByText('Il reste').waitFor();
const avant = await page.evaluate(lireTout);
console.log(`Ancienne version : base version ${avant.version}, tables ${Object.keys(avant.tables).join(', ')}`);

// 2. Nouvelle version publiée à la même adresse.
racine = nouvelle;
const controle = page.evaluate(() => new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', () => ok(true), { once: true })));
await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
await Promise.race([controle, page.waitForTimeout(15000)]);
await page.waitForLoadState('load');
await page.reload();
await page.getByRole('button', { name: /Plan/ }).waitFor({ timeout: 20000 });
await page.getByText('Il reste').waitFor();
const apres = await page.evaluate(lireTout);
console.log(`Nouvelle version : base version ${apres.version}, tables ${Object.keys(apres.tables).join(', ')}`);

// 3. Comparaison.
const tri = (l) => JSON.stringify([...l].sort((a, b) => a.id.localeCompare(b.id)));
let ok = apres.version > avant.version;
for (const [nom, lignes] of Object.entries(avant.tables)) {
  const pareil = tri(lignes) === tri(apres.tables[nom] ?? []);
  console.log(`${pareil ? 'identique' : 'DIFFÉRENT'} : ${nom} (${lignes.length} enregistrement(s))`);
  ok &&= pareil;
}
if (erreurs.length) console.log('Erreurs de page :', erreurs);
await navigateur.close();
serveur.close();
console.log(ok && !erreurs.length ? 'RÉSULTAT : mise à jour sans perte de données.' : 'RÉSULTAT : ÉCHEC.');
process.exit(ok && !erreurs.length ? 0 : 1);
