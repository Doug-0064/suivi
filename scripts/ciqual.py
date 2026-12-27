"""Convertit la table Ciqual 2025 (Excel de l'ANSES) en JSON compact pour l'application.

Usage : python3 scripts/ciqual.py <Table_Ciqual_2025_FR_....xlsx> public/ciqual-2025.json
Nécessite openpyxl. Source : Anses. 2025. Table de composition nutritionnelle des aliments Ciqual.
Les valeurs sont recopiées sans modification (« traces », « < x », « - » sont convertis par l'application).
Les poids unitaires préremplis sont des valeurs standards, corrigeables dans l'application.
"""
import json
import re
import sys
import unicodedata

import openpyxl

COLONNES = {
    'code': 'alim_code',
    'nom': 'alim_nom_fr',
    'groupe': 'alim_grp_nom_fr',
    'sousGroupe': 'alim_ssgrp_nom_fr',
    'sousSousGroupe': 'alim_ssssgrp_nom_fr',
    'kcal': 'Energie, Règlement UE N° 1169 2011 (kcal 100 g)',
    'proteines': 'Protéines, N x facteur de Jones (g 100 g)',
    'glucides': 'Glucides (g 100 g)',
    'lipides': 'Lipides (g 100 g)',
    'fibres': 'Fibres alimentaires (g 100 g)',
}

# (motif sur le nom normalisé, poids unitaire en g, libellé)
UNITES = [
    (r'^oeuf de caille', 10, 'œuf'),
    (r'^oeuf (cru|dur|poche|a la coque|au plat|brouille)', 55, 'œuf'),
    (r'^orange, chair', 150, 'orange'),
    (r'^clementine', 70, 'clémentine'),
    (r'^huile ', 10, 'c. à s.'),
    (r'^banane, chair', 120, 'banane'),
    (r'^pomme, chair', 150, 'pomme'),
    (r'^poire, chair', 150, 'poire'),
    (r'^kiwi', 75, 'kiwi'),
    (r'^peche, chair', 130, 'pêche'),
    (r'^abricot, .*cru', 40, 'abricot'),
    (r'^avocat, chair', 150, 'avocat'),
    (r'^tomate, (entiere|chair et peau), crue', 120, 'tomate'),
    (r'^yaourt', 125, 'pot'),
    (r'^fromage blanc', 100, 'pot'),
    (r'^beurre', 10, 'noisette'),
    (r'^miel', 20, 'c. à s.'),
    (r'^sucre blanc', 5, 'morceau'),
]


def normaliser(s):
    s = unicodedata.normalize('NFD', s)
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return s.lower().replace('œ', 'oe').replace('æ', 'ae')


def entete(c):
    return re.sub(r'\s+', ' ', str(c).replace('\n', ' ')).strip()


def main(source, cible):
    ws = openpyxl.load_workbook(source, read_only=True).worksheets[0]
    lignes = ws.iter_rows(values_only=True)
    idx = {entete(c): i for i, c in enumerate(next(lignes))}
    col = {k: idx[v] for k, v in COLONNES.items()}
    aliments = []
    sous_groupes = {}  # « sous-groupe › sous-sous-groupe » : codes, pour classer les aliments (viande, légume…)
    for r in lignes:
        if r[col['code']] is None:
            continue
        nom = str(r[col['nom']]).strip()
        unite = next(((p, l) for m, p, l in UNITES if re.search(m, normaliser(nom))), None)
        a = [
            int(r[col['code']]),
            nom,
            r[col['groupe']] or '',
            *[r[col[k]] if r[col[k]] is not None else '-' for k in ('kcal', 'proteines', 'lipides', 'glucides', 'fibres')],
        ]
        if unite:
            a += list(unite)
        aliments.append(a)
        sous = ' › '.join(v for v in (r[col['sousGroupe']], r[col['sousSousGroupe']]) if v and v != '-')
        if sous:
            sous_groupes.setdefault(sous, []).append(a[0])
    sortie = {
        'source': 'Anses. 2025. Table de composition nutritionnelle des aliments Ciqual',
        'licence': 'Licence Ouverte',
        'version': '2025-11-03',
        'champs': ['code', 'nom', 'groupe', 'kcal', 'proteines', 'lipides', 'glucides', 'fibres', 'poidsUnitaireG', 'libelleUnite'],
        'aliments': aliments,
        'sousGroupes': sous_groupes,
    }
    with open(cible, 'w', encoding='utf-8') as f:
        json.dump(sortie, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(aliments)} aliments, {sum(len(a) > 8 for a in aliments)} avec poids unitaire')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
