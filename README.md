# Suivi

Application web progressive (PWA) de suivi : journal alimentaire, séances, objectif calorique du jour et poids.
Elle s'installe sur Android depuis Chrome et fonctionne hors ligne. **Toutes les données restent sur le téléphone** :
le site ne contient que le programme, et ne reçoit jamais de données. Seule connexion : au scan d'un produit, son numéro
de code-barres est envoyé à Open Food Facts.

Le cahier des charges est dans [`docs/cahier-des-charges.md`](docs/cahier-des-charges.md). Ce dépôt contient les versions V1 à V4 de la section 8 (la V4, menus et courses, est livrée avec la 3.0.0).

## Version 3.2 en bref

- **Activités et repas séparés** : l'onglet « Activité » remplace « Plan ». Il montre une semaine à la fois, avec des flèches.
  Les activités y sont prévues a priori, modifiables, puis la semaine est validée. Les repas ne sont calculés qu'à ce moment.
- **Plus > Activité > Réglage** : objectifs, niveau de départ, blocs, semaine type, jours d'activité intense.
- **Plus > Activité > Entraînement** : progression du vélo et de la randonnée (à pied ou à ski) par bloc. Les semaines allégées sont
  communes à toutes les activités ; renforcement et cardio restent stables. Import et export Excel.
  Les séances importées sont prioritaires ; les semaines sans séance importée sont remplies depuis la semaine type.
- **Plus > Repas > Repas de la semaine** : repas de la semaine validée, faits d'abord avec le frigo, et liste de courses qui suit les changements.
  Si une activité change après la validation, l'application propose d'ajuster les quantités sans changer les plats.
- **Jours intenses** (séance marquée intense, intervalles ou seuil, ou 600 kcal et plus) : 20 g de protéines en plus, réglable,
  et whey facultative à la collation. Cela ne vaut que pour les semaines validées avec la 3.2 : l'historique ne change pas.
- **Données conservées** : aucune table ni version de base modifiée, seulement des champs facultatifs.

### 3.2.1

- **Aucune activité ne compte zéro en silence** : sans puissance, vitesse ou parcours saisi, la dépense est estimée d'après la durée
  (home trainer : FTP du profil, sinon 2 W/kg, et 75 % de la FTP pour un test ou une séance intense, 65 % sinon). Une valeur saisie reste prioritaire.
- **Les menus proposés tiennent l'objectif** : si les portions habituelles ne suffisent pas, des lignes sortent du menu et une protéine maigre
  peut y entrer ; si « Ajuster » n'y arrive pas avec les mêmes plats, les repas du jour sont refaits (`tests/objectifs-tenus.test.ts`).

## V3 en bref

- **Aujourd'hui** : l'écran où l'on note. Menus détaillés aliment par aliment : quantité, « mangé » ou remplacement ligne par ligne.
- **Avec ce que j'ai** : un repas, une journée ou un seul aliment changés d'après le contenu du frigo. Le frigo se déduit des repas notés.
- **Journal** : consultation seule. Consommé et activités faites pour les jours passés, objectifs et détail de l'activité pour la suite ;
  « Modifier » ouvre la correction du jour affiché. Un jour passé, seules les séances notées comme faites comptent dans l'objectif.
- **Plan** (devenu « Activité » en 3.2) : paliers de home trainer (durée, % FTP, répétitions, récupération), « Proposer la semaine » en deux étapes (séances, menus),
  « Événements à préparer » (anciens objectifs sportifs).
- **Menus** : générés dans les tolérances de la section 7, d'abord avec les aliments utilisés et ajoutés ; score par menu, mise de côté après
  trois refus ; liste de courses (grande course, puis frais par 3 jours).
- **Plats** : recettes comptées comme un aliment, valeurs pour 100 g calculées. Un plat de la V2 avec un repas habituel, ou cité par les
  menus type, devient un **menu** ; le choix se change sur sa fiche.
- **Aliments** : quatre catégories, « Les plus utilisés » (plus de 5 fois sur les 30 derniers jours), « Mes aliments », « Mes plats », « Anses ».
  L'ajout (formulaire, scan, Excel) et la suppression se font dans « Ajout aliment ». Un aliment supprimé n'est plus proposé, mais garde ses
  valeurs dans les journées, les plats et les menus qui l'utilisent.
- **Import du plan** : deux colonnes facultatives, `paliers` (onglet Seances, par exemple
  `Échauffement : 10 min 55 % ; 3 x (8 min 95 % + 4 min 55 %)`) et `nature` (onglet Plats, `plat` ou `menu`). Les anciens fichiers restent lisibles.
- **Données V2 conservées** : la base passe en version 3 en ajoutant quatre tables, sans réécrire d'enregistrement
  (`tests/migration-v3.test.ts`, et `node scripts/verifier-mise-a-jour.mjs <dist V2> <dist V3>` dans Chromium).

## V2 en bref

- **Plan** : import du fichier personnel (modèle vide : [`modeles/modele-plan.xlsx`](modeles/modele-plan.xlsx), 8 onglets décrits dans son onglet « Lisez-moi »),
  écran Plan, objectifs sportifs et niveau de départ saisis dans l'application.
- **Semaine suivante** : seuls les signes de fatigue (bilan du jour, ressenti) et la douleur freinent. Les sorties d'endurance à vélo,
  home trainer et randonnée ne descendent jamais sous le niveau réel et montent de 10 % au plus pendant les semaines de montée,
  vers les objectifs sportifs. Le reste est repris du plan. Chaque choix affiche sa raison. Export Excel des résultats.
- **Aujourd'hui** : séance détaillée, repas prévus en grisé (« Mangé »), bilan du jour.
- **Aliments** : ajout par formulaire, import et export Excel ([`modeles/modele-aliments.xlsx`](modeles/modele-aliments.xlsx)).
  La recherche affiche d'abord les aliments les plus utilisés, puis « mes ingrédients » (ajoutés ou importés), puis la base Anses ;
  sans texte, la base Anses n'est pas listée. « Mes ingrédients » servira de base aux propositions de menus.
- **Poids** : zoom sur 2 semaines, 1 mois ou 3 mois (toucher le graphique zoome autour de la date), flèches pour se déplacer,
  vue d'ensemble conservée sous le graphique, détail d'une pesée au toucher.
- **Recalage** du facteur d'activité toutes les 3 semaines, appliqué seulement après accord.
- **Données V1 conservées** : la base passe en version 2 en ajoutant des tables, sans réécrire d'enregistrement.
  `node scripts/verifier-mise-a-jour.mjs <dist V1> <dist V2>` installe la V1 dans Chromium avec des données fictives,
  publie la V2 à la même adresse et compare toutes les tables.

## Confidentialité

Le dépôt est public : aucune valeur personnelle n'y entre, ni dans le code, ni dans les tests, ni dans la documentation,
ni dans les messages de modification. Les valeurs réelles sont saisies dans l'application. Les tests utilisent
uniquement le profil fictif de la section 4 (homme, 90 kg, 180 cm, 50 ans). Les fichiers `*-prive.*` et `*.xlsx`
sont exclus par `.gitignore` (sauf les modèles vides de `modeles/`), et des tests vérifient qu'aucun n'est présent et que
les modèles ne contiennent que des en-têtes.

## Développement

```sh
npm install
npm test         # tests automatiques des calculs (sections 4 et 5), du catalogue et de la sauvegarde
npm run dev      # serveur local
npm run build    # version de production dans dist/
npm run modeles  # régénère les modèles vides de modeles/
```

Outils : Vite, TypeScript, Preact, Dexie (IndexedDB), vite-plugin-pwa, Vitest, read-excel-file et write-excel-file (lecture et écriture .xlsx dans le téléphone).

- `src/core/` : calculs purs, sans écran ni stockage (énergie, séances, objectif, macros, tendance, alertes, unités).
- `src/data/` : stockage IndexedDB, catalogue d'aliments, sauvegarde et restauration par fusion.
- `src/ui/` : écrans.
- `tests/` : tests automatiques.

La publication sur GitHub Pages est **manuelle** : onglet Actions, workflow « Tests et publication », « Run workflow » sur `main`. Une fusion sur `main` lance seulement les tests.

## Données Ciqual

`public/ciqual-2025.json` est généré à partir de la table Excel officielle :

```sh
python3 scripts/ciqual.py Table_Ciqual_2025_FR_2025_11_03.xlsx public/ciqual-2025.json
```

Le fichier contient aussi le sous-groupe de chaque aliment, qui sert à le classer (viande, légume, féculent…).

Source : Anses. 2025. Table de composition nutritionnelle des aliments Ciqual. https://doi.org/10.57745/RDMHWY —
réutilisation sous Licence Ouverte. Les fibres ne sont pas comptées dans les glucides de Ciqual : ce sont donc des
glucides nets. « traces » est compté 0, « < x » est compté x/2, une valeur absente est signalée sur la fiche.
Les poids unitaires préremplis (œuf 55 g, orange 150 g, clémentine 70 g, c. à s. d'huile 10 g…) sont des valeurs
standards, corrigeables dans l'application.

## Choix de calcul à connaître

- Randonnée : la majoration de 15 % pour la descente s'applique à la montée seule (c'est ce qui donne l'exemple du cahier).
- Les exemples du cahier sont arrondis ; les tests vérifient les valeurs exactes des formules (randonnée 583,6 kcal,
  ski 2 196,8 kcal, renforcement et cardio 283,5 kcal).
- Vélo : le contrôle de la formule de Keytel utilise un modèle physique (pente, roulement, air, rendement de 24 %),
  dont les coefficients sont modifiables dans les réglages. Sans FC moyenne, c'est le modèle physique qui est retenu.
- Rappel de pesée : une PWA sans serveur ne peut pas programmer de notification fiable ; l'application affiche un
  rappel à l'ouverture après 10 jours sans pesée.
