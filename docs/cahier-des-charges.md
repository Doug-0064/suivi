# Application de suivi — cahier des charges

Dec 12, 2026

Une application gratuite, installée sur le téléphone, qui affiche le programme du jour, calcule ce qu'il reste à manger en fonction des séances, propose des menus et suit le poids vers des objectifs datés. Aucune donnée personnelle ne quitte le téléphone. Ce document est destiné à Claude Code : il décrit quoi construire, dans quel ordre, et comment vérifier que c'est réussi.

**Ce document est publié avec le code, dans un dépôt public.** Il ne contient donc aucune valeur personnelle : ni poids, ni taille, ni âge, ni objectif, ni date d'événement, ni contrainte de santé. Toutes ces valeurs sont saisies ou importées dans l'application, sur le téléphone. Les exemples chiffrés utilisent un profil fictif.

## 1. Objet et contraintes

L'application sert un seul utilisateur, qui suit un plan de perte de poids et d'entraînement sur plusieurs mois, avec des objectifs de poids datés et des engagements sportifs à dates fixes. Son plan personnel et ses valeurs ne figurent **ni dans le code, ni dans ce document** : il les importe dans l'application depuis un fichier qui reste sur son téléphone (section 9).

| Contrainte | Ce qu'elle impose |
| --- | --- |
| Gratuite | aucun service payant, aucun abonnement, aucun store |
| Android, Samsung A42 5G | application installée depuis Chrome sur l'écran d'accueil |
| Téléphone seul | pas de synchronisation en V1, mais la porte reste ouverte (section 2) |
| Aucune donnée personnelle sur Internet | tout est stocké dans le téléphone ; le scan de code-barres est la seule connexion, et il n'envoie qu'un numéro de produit |
| Saisie intuitive et rapide | une journée complète se saisit en moins de 1 minutes au total |
| Français | interface, unités et formats de date français |

### Les sept fonctionnalités demandées

1. Afficher le programme de la semaine et du jour : calories, répartition protéines, lipides, glucides, séance détaillée.
2. Proposer les menus de la semaine, puis les rapprocher de ce qui est réellement mangé.
3. Calculer l'objectif calorique du jour à partir du seuil nominal et des séances faites ou prévues.
4. Calculer la consommation calorique du jour (calories, répartition protéines, lipides, glucides) au fur et à mesure de ce qui a été mangé à chaque repas et ce qu'il reste à manger pour arriver à l'objectif fixé (fonctionnalité 3).
5. Ajouter des ingrédients absents de la base.
6. Proposer un ou plusieurs repas à partir des ingrédients disponibles et de l'objectif calorique (calories, répartition protéines, lipides, glucides)
7. Suivre le poids et alerter si l'objectif demande un effort excessif.

S'y ajoute, d'après les réponses de l'utilisateur, **un plan d'entraînement modifiable et régénéré chaque semaine** à partir des semaines précédentes.

## 2. Choix techniques

**Une application web progressive (PWA), dont toutes les données restent dans le téléphone.** Un seul code, installable sur Android depuis Chrome, qui fonctionne hors ligne.

| Sujet | Choix | Raison |
| --- | --- | --- |
| Type d'application | PWA installée sur l'écran d'accueil, affichage plein écran | gratuite, sans store, fonctionne hors ligne |
| Navigateur | Chrome sur Android | installation, caméra et détection de code-barres natives |
| Stockage | IndexedDB, avec demande de stockage persistant au premier lancement | les données ne sont pas effacées par le navigateur |
| Base d'aliments | table Ciqual de l'ANSES, intégrée à la construction | référence française gratuite, aucun appel réseau |
| Menus et repas du frigo | petit solveur d'optimisation linéaire exécuté dans le téléphone | pas d'IA, pas de service payant, réponse immédiate |
| Import et export Excel | lecture et écriture de fichiers .xlsx dans le téléphone | ajout d'aliments en lot et import du plan, sans serveur |
| Code-barres | API de détection de Chrome, puis recherche du code sur Open Food Facts | seule connexion de l'application ; n'envoie que le numéro du produit |
| Code source | dépôt GitHub **public**, au nom neutre « suivi », sur le compte GitHub personnel (créé le 12 décembre 2026) ; application publiée à l'adresse \<pseudo>.github.io/suivi | nécessaire pour GitHub Pages gratuit ; ne contient aucune donnée personnelle |
| Hébergement | GitHub Pages | gratuit, sans autre compte à créer |

Le site hébergé ne contient que le programme. Il ne reçoit jamais de données : pas de compte, pas de base en ligne, pas de statistiques de visite. N'importe qui peut ouvrir son adresse, mais n'y trouve qu'une application vide.

### La règle de confidentialité du dépôt

Le dépôt étant public, **aucune valeur personnelle n'y entre jamais** : ni dans le code, ni dans les tests, ni dans la documentation, ni dans les messages de modification.

- Les valeurs par défaut du code sont génériques ; les valeurs réelles sont saisies ou importées dans l'application.
- Les tests utilisent le profil fictif de la section 4.
- Le fichier personnel d'import (section 9) n'est jamais placé dans le dossier du projet. Par précaution, le fichier `.gitignore` exclut tout fichier nommé `*-prive.*`.
- Le nom du dépôt reste neutre, par exemple `carnet` plutôt que `suivi-regime` : il apparaît publiquement sous le nom du compte.

### Le choix du cadre de développement

Laissé à Claude Code, avec trois exigences : un outil de construction léger, des dépendances peu nombreuses et sans coût, et des **tests automatiques sur tous les calculs** (section 4 et 5). Une erreur de calcul dans un outil de suivi alimentaire ne se voit pas à l'œil.

### Préparer l'ajout futur de l'ordinateur

L'ordinateur n'est pas prévu en V1, mais trois règles s'appliquent dès le début pour qu'il puisse être ajouté en quelques heures :

- chaque enregistrement porte un **identifiant unique** et une **date de dernière modification** ;
- la **sauvegarde par fichier** (export et import complets, fusion par identifiant) existe dès la V1 ;
- les **paramètres personnels** (taille, âge, objectifs, plan) sont saisis ou importés dans l'application, jamais écrits dans le code.

## 3. Les données

Chaque enregistrement porte un identifiant unique, une date de création et une date de dernière modification.

| Objet | Contenu |
| --- | --- |
| **Profil** | sexe, taille, date de naissance, objectifs de poids datés, périodes de maintien sans déficit — tout est saisi dans l'application |
| **Aliment** | nom, source (Ciqual, ajout manuel, code-barres), pour 100 g : kcal, protéines, lipides, glucides nets, fibres ; type d'unité par défaut (g ou u) ; si u : poids unitaire et libellé (« pièce », « c. à s. ») ; groupe d'équivalence ; mois de saison ; frais, surgelé ou conserve ; favori |
| **Plat** | nom, liste d'aliments avec quantité et unité, repas habituel ; mis à l'échelle en une touche |
| **Entrée de repas** | date, repas (petit-déjeuner, déjeuner, dîner, collation), aliment ou plat, **quantité + type (g ou u)**, origine (prévu, modifié, ajouté) |
| **Séance** | date, type, statut (prévue, faite, annulée), détail prévu, valeurs réelles selon le type ci-dessous, ressenti de 1 à 10, coût calculé en kcal |
| **Pesée** | date et heure prises automatiquement, poids à jeun |
| **Bilan du jour** (facultatif) | sommeil et forme de 1 à 5, douleur oui ou non avec localisation, fréquence cardiaque au réveil |
| **Plan** | blocs, semaines, séances prévues par jour, progressions, semaines allégées, événements |
| **Réglages** | protéines, paliers de glucides par bloc, plafond de déficit, facteur d'activité, plafonds hebdomadaires par aliment, coefficients des séances |

### La quantité : un nombre et un type

Chaque saisie a **une case pour la quantité et une case pour le type, g ou u**. Le type proposé par défaut est celui de l'aliment : u pour l'orange, l'œuf, l'huile d'olive ; g pour la viande, le fromage, la betterave. On peut basculer de l'un à l'autre si l'aliment a un poids unitaire. Exemples de poids unitaires à préremplir : 1 œuf = 55 g, 1 orange = 150 g de chair, 1 clémentine = 70 g, 1 c. à s. d'huile = 10 g.

### Les champs saisis à la main pour chaque séance

| Type | Champs saisis |
| --- | --- |
| Randonnée | distance, dénivelé positif, durée, poids du sac |
| Gravel, vélo | vitesse moyenne, durée, dénivelé positif, fréquence cardiaque moyenne |
| Ski de randonnée | dénivelé positif, durée, poids du sac |
| Renforcement musculaire | durée |
| Cardio-training | durée ; l'intensité est reprise de la séance prévue |
| Home trainer (MyWhoosh) | durée et puissance moyenne, affichées par MyWhoosh en fin de séance |

Le poids du sac est ajouté aux champs demandés : il change beaucoup la dépense en montée. Pour le home trainer, un import du fichier d'activité téléchargé depuis le site de MyWhoosh est envisageable plus tard, si ce fichier contient la puissance ; la saisie à la main reste la référence.

## 4. Calculs d'énergie

Tous les coefficients de cette section sont des réglages modifiables, avec ces valeurs par défaut. Chaque formule est couverte par des tests automatiques qui reprennent les exemples donnés ici. **Les exemples utilisent un profil fictif** — homme, 90 kg, 180 cm, 50 ans — et jamais les valeurs réelles de l'utilisateur.

### Dépense d'une journée sans sport

Métabolisme de base selon Mifflin-St Jeor (homme), calculé avec le **poids de tendance** (section 5), pas la dernière pesée :

```latex
MB = 10 \times poids_{kg} + 6{,}25 \times taille_{cm} - 5 \times \hat{a}ge + 5
```

Dépense d'une journée sans sport = MB × 1,3. Exemple avec le profil fictif : MB de 1 780 kcal, dépense d'une journée sans sport de 2 314 kcal.

### Coût de chaque séance

Coût net, c'est-à-dire ce qui s'ajoute à la dépense d'une journée sans sport. M = masse du corps plus sac, en kg.

| Type | Calcul | Exemple, profil fictif |
| --- | --- | --- |
| Home trainer | puissance moyenne (W) × durée (s) / 1 000 = travail en kJ, compté 1 kJ = 1 kcal | 130 W pendant 50 min → 390 kcal |
| Gravel, vélo | formule de Keytel à partir de la FC moyenne, moins la dépense d'une journée sans sport rapportée à la durée ; contrôle par un modèle physique (masse, dénivelé, vitesse) et alerte si les deux écartent de plus de 25 % | voir ci-dessous |
| Randonnée | 0,5 kcal par kg et par km, plus la montée (M × D+ × 9,81 / 1 046), majorée de 15 % pour la descente | 93 kg avec le sac, 5 km, 350 m → 585 kcal |
| Ski de randonnée | montée (M × D+ × 9,81 / 837, rendement plus faible à cause des peaux) plus 2 kcal par minute de durée | 105 kg avec sac et matériel, 1 200 m, 6 h → 2 200 kcal |
| Renforcement | (5 − 1) × 1,05 × poids × heures | 90 kg, 45 min → 285 kcal |
| Cardio-training | (MET − 1) × 1,05 × poids × heures ; MET 7 en endurance, 8,5 avec intervalles | 90 kg, 30 min en endurance → 285 kcal |

Formule de Keytel pour un homme, en kcal par minute, dépense brute :

```latex
\frac{-55{,}0969 + 0{,}6309 \times FC + 0{,}1988 \times poids + 0{,}2017 \times \hat{a}ge}{4{,}184}
```

### Seuil nominal et objectif du jour

1. **Déficit requis** = (poids de tendance − poids cible de la prochaine échéance) × 7 700 / nombre de jours de déficit restants avant cette échéance. Les jours des périodes de maintien ne comptent pas.
2. **Déficit appliqué** = le déficit requis, plafonné à 750 kcal par jour, et nul pendant les périodes de maintien (dates saisies dans le profil).
3. **Objectif du jour** = dépense d'une journée sans sport + coût des séances du jour − déficit appliqué, avec un plancher égal au MB, recalculé chaque jour avec le poids de tendance. Un jour sans sport garde ainsi un déficit d'environ 30 % du MB : l'écart entre le MB et la dépense d'une journée sans sport.

Exemple avec le profil fictif : tendance à 88 kg, objectif 80 kg, 80 jours de déficit restants hors périodes de maintien. Le déficit requis est de 8 × 7 700 / 80 = 770 kcal, ramené au plafond de 750 : l'application affiche l'alerte « objectif serré ».

### Répartition protéines, glucides, lipides

- **Protéines** : une quantité fixe en grammes, saisie dans les réglages.
- **Glucides nets** : le palier du bloc en cours, défini dans le plan importé, plus 30 g les jours où les séances dépassent 2 heures.
- **Lipides** : le reste, soit (objectif − 4 × protéines − 4 × glucides) / 9, avec un minimum de 60 g ; en dessous, ce sont les glucides qui baissent.

### Ce qu'il reste à manger, en temps réel

L'écran affiche en permanence, pour les calories et chaque macronutriment : l'objectif, le consommé et le restant. Une séance faite remplace son coût prévu par son coût réel. Ajouter, modifier ou supprimer une séance recalcule l'objectif immédiatement. Un dépassement s'affiche en orange, sans message culpabilisant.

## 5. Calculs du poids

### La tendance, et non le chiffre du jour

Toutes les décisions de l'application s'appuient sur une **moyenne lissée pondérée par le temps**, qui supporte des pesées irrégulières : une pesée isolée après une semaine sans relevé compte moins que quatre pesées rapprochées.

```latex
T_n = T_{n-1} + \left(1 - e^{-\Delta t / 7}\right) \times \left(pes\acute{e}e_n - T_{n-1}\right)
```

Δt est l'écart en jours avec la pesée précédente, et la première pesée initialise la tendance. S'il y a plusieurs pesées le même jour, seule la première compte. Le **rythme observé** est la pente de la tendance sur les 14 derniers jours, en kg par semaine.

### Le graphique

Un seul graphique : les pesées en points, la tendance en ligne, la trajectoire cible vers les objectifs saisis (plate pendant les périodes de maintien), et la date à laquelle l'objectif serait atteint au rythme actuel.

### Les alertes

| Situation | Seuil | Message proposé |
| --- | --- | --- |
| Objectif trop ambitieux | déficit requis supérieur au plafond de 750 kcal | effort trop important, et la date atteignable au plafond |
| Perte trop rapide | plus de 900 g par semaine sur 14 jours | risque de perte de muscle : ajouter 200 kcal par jour |
| Stagnation | moins de 300 g par semaine sur 21 jours, en période de déficit | vérifier les saisies, puis retirer 150 kcal par jour |
| Reprise | tendance remontée de 2 kg au-dessus du point le plus bas | deux semaines au palier de glucides le plus bas du plan |
| Pesées absentes | aucune depuis 10 jours, hors période de maintien | rappel simple |

Les alertes proposent ; elles ne modifient jamais l'objectif sans confirmation. Un rappel de pesée le matin, par notification, est activable dans les réglages.

### Le recalage automatique, à partir de la V2

Toutes les trois semaines, l'application compare la variation de poids prévue par ses calculs (somme des écarts entre apports et dépenses, divisée par 7 700) avec la variation réelle de la tendance. Si l'écart dépasse 1 kg, elle propose d'ajuster le facteur d'activité (entre 1,2 et 1,5) pour que ses prévisions collent à la réalité. C'est ce qui corrige les erreurs d'estimation de dépense, inévitables au début.

## 6. Écrans

Une barre de navigation en bas, cinq entrées : **Aujourd'hui · Journal · Poids · Plan · Plus** (aliments, réglages, sauvegarde).

### Les règles de saisie, valables partout

- **Trois appuis au maximum** pour noter un aliment déjà utilisé.
- Clavier numérique pour les quantités, grandes zones tactiles, aucun champ obligatoire inutile.
- Recherche instantanée, insensible aux accents, avec les récents et les favoris en tête.
- Tout fonctionne hors ligne, sauf la recherche d'un code-barres inconnu.
- Thème clair ou sombre selon le réglage du téléphone.

### Aujourd'hui — fonctionnalités 1, 3 et 4

- **En haut** : les calories restantes en grand, et trois barres pour protéines, lipides et glucides (objectif, consommé, restant).
- **La séance du jour**, détaillée comme dans le plan. Le bouton « Faite » ouvre la saisie des valeurs réelles, préremplie avec le prévu. On peut aussi modifier, annuler ou ajouter une séance ; l'objectif se recalcule aussitôt.
- **Les quatre repas**, préremplis avec le menu prévu et affichés en grisé tant qu'ils ne sont pas confirmés. Un appui sur « Mangé » valide le repas tel quel. On modifie une quantité d'un appui, on supprime une ligne en la faisant glisser, on ajoute avec « + ». Seul ce qui est confirmé compte dans le consommé.
- Sur chaque repas non pris, le bouton **« Avec ce que j'ai »** lance la fonctionnalité 6 (section 7).

### Journal — fonctionnalité 4

- Saisie d'un aliment : recherche, puis **quantité et type g ou u côte à côte**, le type par défaut étant celui de l'aliment.
- Ajout d'un plat enregistré en un appui, à l'échelle voulue.
- Copie d'un repas d'un autre jour.
- Bouton **« Remplacer »** sur une ligne : propose les aliments du même groupe d'équivalence, avec la correction d'huile quand on change de groupe, comme dans l'onglet « Bases et équivalences » du plan.
- Historique des jours passés, consultable et modifiable.

### Poids — fonctionnalité 7

Un champ, un bouton. Date et heure prises automatiquement, modifiables. En dessous, le graphique et les alertes de la section 5.

### Plan

La semaine en cours sur sept lignes : séance prévue et objectif calorique de chaque jour. On modifie une séance en la touchant. Le bouton « Préparer la semaine suivante » lance la génération de la section 7.

### Plus

- **Aliments** — fonctionnalité 5 : recherche, fiche de chaque aliment, ajout par formulaire (nom, protéines, lipides, glucides, fibres pour 100 g ; calories calculées si on les laisse vides), import et export Excel avec un modèle fourni, scan de code-barres à partir de la V3.
- **Réglages** : profil, objectifs, périodes de maintien, coefficients des sections 4 et 5.
- **Sauvegarde** : export d'un fichier daté contenant tout, restauration par fusion (la version la plus récente de chaque enregistrement gagne), rappel chaque dimanche, et l'état du stockage persistant.

## 7. Plan, menus et frigo

Le dimanche soir, l'application prépare la semaine suivante dans cet ordre : d'abord le plan d'entraînement, puis les objectifs de chaque jour qui en découlent, puis les menus, puis la liste de courses. Chaque proposition s'affiche avec ses raisons et reste modifiable avant validation.

### Le plan d'entraînement de la semaine suivante

**Le point de départ** est le plan importé depuis le fichier personnel (section 9) : blocs, semaine type, catalogue de séances, progressions, semaines allégées, tests de FTP et dates fixes des engagements. Le code connaît la structure de ce plan, jamais son contenu.

**Les signaux de fatigue** viennent du bilan du jour et des séances : fréquence cardiaque au réveil supérieure de 7 battements à sa moyenne sur 14 jours deux matins de suite ; sommeil à 2 sur 5 ou moins trois nuits ; forme à 2 sur 5 ou moins trois jours ; ressenti des séances supérieur de 2 points au prévu en moyenne.

| Semaine écoulée | Semaine proposée |
| --- | --- |
| 80 % des séances faites ou plus, aucun signal | progression prévue par le plan |
| 60 à 80 % des séances, ou un signal | même niveau que la semaine écoulée |
| Moins de 60 %, ou deux signaux | semaine allégée anticipée : volume réduit de 40 %, aucune intensité |
| Douleur articulaire deux jours de suite | ni force ni intensité, et le conseil de consulter si ça dure |

Quatre règles ne bougent jamais : deux séances dures au plus par semaine ; jamais trois semaines dures d'affilée ; en randonnée, un seul paramètre augmente à la fois ; une séance manquée n'est pas rattrapée. Les semaines allégées programmées sont toujours conservées. Les dates des engagements sont fixes : en cas de retard, le plan saute une étape de progression plutôt que de décaler un événement.

### Les menus de la semaine — fonctionnalité 2

- **Au départ**, la bibliothèque est remplie par l'import des plats du fichier personnel. L'application propose dès la première semaine, sans attendre d'historique.
- **Le choix des plats** respecte la saison du mois, les plafonds hebdomadaires par aliment, 600 à 800 g de légumes par jour, et ne propose pas deux fois le même plat dans la semaine.
- **Les quantités** sont ajustées par le solveur pour que chaque journée tombe sur son objectif : calories à ± 5 %, protéines d'au moins 145 g, glucides dans le palier à ± 10 g.
- **L'apprentissage** : chaque plat a un score. Mangé tel que proposé : +1. Modifié : 0. Remplacé ou supprimé : −1. Saisi spontanément sans avoir été proposé : +2, et il entre dans la bibliothèque. Plus le score est haut, plus le plat revient. Un plat refusé trois fois de suite est mis de côté, dans une liste où l'on peut le récupérer.
- **La liste de courses** suit le format déjà validé : une grande course pour ce qui se garde, puis le frais (poissonnerie, boucherie, légumes fragiles) par tranches de 3 jours, avec les formats du commerce.

### Le repas « avec ce que j'ai » — fonctionnalité 6

1. **On coche les ingrédients disponibles**, dans une liste qui met en tête les récents et les favoris, avec la quantité disponible si on la connaît.
2. **La cible du repas** est ce qu'il reste à manger dans la journée, récupéré automatiquement. Le bouton **« Reprendre mon restant »**, en haut de cet écran, lit le restant du jour dans le journal (calories, protéines, glucides, lipides) : rien n'est à saisir. Le bouton « Avec ce que j'ai » de l'écran Aujourd'hui ouvre cet écran déjà rempli de la même façon. Juste en dessous, l'écran affiche **les repas qui restent**, cochés d'office d'après les repas déjà notés : par exemple, après le petit déjeuner, déjeuner et dîner sont cochés, et l'en-cas est proposé décoché. On coche ou décoche pour fixer le nombre de repas restants. Le restant est réparti entre ces repas au prorata des calories que le plan leur prévoit, et la cible du repas demandé est sa part, ou tout le restant si c'est le dernier repas coché. Exemple : 1 500 kcal restantes après un petit déjeuner trop copieux, et un plan qui prévoit 600 kcal au déjeuner, 700 au dîner et 200 à l'en-cas. Avec les trois cochés, le déjeuner vise 600 kcal. Sans l'en-cas, il vise 1 500 × 600 / 1 300 ≈ 690 kcal.
3. **Le solveur** cherche les quantités qui s'en approchent le plus, avec des portions réalistes (viande ou poisson entre 100 et 250 g, huile entre 0 et 3 c. à s., légumes entre 100 et 400 g), au moins une source de protéines et un légume, les quantités disponibles et les plafonds par aliment. Les grammes sont arrondis à 10 g près, les unités à la pièce ou à la demi-pièce.
4. **Le résultat** : chaque ingrédient avec sa quantité et son type g ou u, les totaux face à la cible, deux variantes, et un bouton « Je mange ça » qui note le repas.
5. **Si aucune combinaison ne suffit**, l'application dit ce qui manque et comment le combler : « il manque 25 g de protéines ; 150 g de yaourt grec ou 60 g de comté complèteraient ».

## 8. Versions et critères de réception

Quatre versions, chacune utilisable seule. Chaque version est installée et utilisée au moins une semaine avant de passer à la suivante : c'est cet usage qui dit ce qui gêne.

| Version | Contenu | Elle est réussie quand |
| --- | --- | --- |
| **V1 — Le journal** | installation et stockage persistant ; profil et réglages ; base Ciqual ; unités g ou u avec poids unitaires préremplis ; saisie des repas (recherche, récents, favoris, plats) ; saisie des séances et calcul de leur coût ; objectif du jour et restant en temps réel ; pesées, tendance, graphique, alertes ; sauvegarde et restauration | elle s'installe sur le Samsung et marche en mode avion ; une journée se saisit en moins de 1 minutes ; ajouter ou supprimer une séance change l'objectif aussitôt ; les exemples des sections 4 et 5 passent dans les tests ; une sauvegarde restaurée sur un téléphone vierge redonne exactement les mêmes données |
| **V2 — Le programme** | import du plan et écran Plan ; écran Aujourd'hui complet, avec la séance détaillée et les repas prévus en grisé ; bilan du jour ; génération de la semaine suivante ; ajout d'aliments par formulaire et par Excel ; recalage automatique | le dimanche, la semaine proposée respecte les règles de la section 7 et explique ses choix ; un fichier Excel de 20 aliments s'importe sans erreur et chacun se retrouve par la recherche |
| **V3 — Le frigo** | repas « avec ce que j'ai » ; bouton Remplacer ; scan de code-barres | avec 5 ingrédients cochés, une proposition arrive en moins de 2 secondes, à ± 10 % des calories visées et ± 5 g de protéines, ou bien le message de ce qui manque ; scanner une conserve crée l'aliment en un appui |
| **V4 — La semaine** | menus de la semaine ; apprentissage par score ; liste de courses | chaque jour proposé tient ses objectifs dans les tolérances de la section 7 ; après 4 semaines, la part des repas mangés tels que proposés progresse, et l'application l'affiche ; la liste suit le format grande course plus frais par 3 jours |

L'ordre a une raison : la V1 produit les données dont les suivantes ont besoin, et les deux générateurs les plus difficiles, le frigo et les menus de la semaine, viennent en dernier, quand quelques semaines de vrais repas sont enregistrées.

## 9. Fichier personnel, méthode de travail, points à calibrer

### Le fichier personnel d'import

Toutes les valeurs personnelles entrent dans l'application par **un seul fichier Excel**, importé sur le téléphone, qui n'entre jamais dans le dépôt.

| Onglet | Contenu |
| --- | --- |
| Profil | sexe, taille, date de naissance |
| Objectifs | date et poids de chaque échéance |
| Périodes de maintien | début, fin, motif |
| Réglages | protéines, plafonds hebdomadaires par aliment |
| Plan | blocs, semaines, séance prévue chaque jour, paliers de glucides, semaines allégées, tests, événements |
| Plats | nom, ingrédients, quantités, unités |

Claude Code construit l'import et place dans le dépôt un **modèle vide** de ce fichier, qui ne contient rien de personnel. Le fichier rempli porte un nom en `-prive.xlsx`, exclu du dépôt par précaution. Il peut être rempli à la main, ou préparé dans la conversation Claude à partir du document du plan, puis envoyé directement sur le téléphone, sans passer par le dépôt.

### Travailler avec Claude Code

1. Créer sur le compte GitHub personnel un dépôt public au nom neutre, et y activer GitHub Pages. Fait le 12 décembre 2026 : dépôt « suivi » ; GitHub Pages sera activé par Claude Code à la première version.
2. Placer dans `docs/` **ce cahier des charges, et lui seul**. Le document du plan n'y entre pas : il contient les valeurs personnelles.
3. Donner à Claude Code une première consigne de ce type : « Lis docs/cahier-des-charges.md. Construis uniquement la V1 de la section 8, avec des tests automatiques pour chaque calcul des sections 4 et 5, sur le profil fictif. Respecte la règle de confidentialité de la section 2 à chaque modification. Avant d'écrire du code, propose l'architecture et la liste des écrans, et attends ma validation. »
4. Installer l'application sur le téléphone depuis Chrome, importer le fichier personnel, l'utiliser une semaine.
5. Noter ce qui gêne, revenir à Claude Code avec la liste, et passer à la version suivante quand la précédente est stable.

### Points à calibrer ou à fournir

| Point | Comment | Version |
| --- | --- | --- |
| Poids unitaires des aliments comptés à la pièce | préremplis par Claude Code à partir de valeurs standards, corrigeables | V1 |
| Valeurs manquantes de Ciqual | « traces » compté 0, « < x » compté x/2, valeur absente signalée sur la fiche | V1 |
| Licence de Ciqual | vérifier les conditions de réutilisation avant de placer les données dans le dépôt, et citer la source dans l'application | V1 |
| Coefficients de dépense des séances, surtout le ski | recalage automatique après trois semaines (section 5) | V2 |
| Groupes d'équivalence | poissons et viandes par teneur en lipides, légumes par densité en glucides | V3 |
| Saisonnalité des fruits et légumes | Ciqual ne la fournit pas : Claude Code propose un calendrier, l'utilisateur le corrige | V4 |

Dans la documentation de Ciqual, les fibres ne sont pas comptées dans les glucides. Les glucides de Ciqual sont donc directement les glucides nets utilisés par l'application. C'est établi pour l'édition 2020, à confirmer pour celle de 2025.

### Sources

- [Table Ciqual : une nouvelle version enrichie, 3 484 aliments](https://www.anses.fr/fr/actualite/table-ciqual-nouvelle-version-enrichie-plus-representative) — ANSES, novembre 2025
- [Documentation de la table Ciqual 2020, format Excel](https://zenodo.org/records/4770202/files/Table%20Ciqual%202020_doc_Excel_ENG_2020%2007%2007.pdf) — fibres exclues des glucides
- [Les offres de GitHub](https://docs.github.com/en/get-started/learning-about-github/githubs-plans) — GitHub Pages réservé aux dépôts publics sur l'offre gratuite
- [Téléchargement des activités MyWhoosh](https://forums.garmin.com/apps-software/mobile-apps-web/f/garmin-connect-web/400631/download-from-mywhoosh) — fichier de séance récupérable sur le site
