[English version](README.en.md)

# Gmail Email Extractor

Script Google Apps Script qui extrait toutes les adresses e-mail d'une boîte Gmail et les exporte dans un Google Sheet.

## Fonctionnalités

- Analyse tous les dossiers Gmail : réception, envoyés, brouillons, spam, corbeille, archives et libellés.
- Extrait les adresses des en-têtes (From, To, CC, BCC) et du corps des messages.
- Déduplication : une ligne par adresse, en conservant le nom le plus complet.
- Classement par nombre d'occurrences.
- Reprise automatique : le script gère la limite d'exécution de 6 minutes de Google Apps Script et reprend là où il s'est arrêté, grâce à un déclencheur temporel.
- Sauvegarde incrémentale : écriture dans Google Sheets tous les 5 lots, pour limiter les pertes en cas d'interruption.
- Exclusion des adresses système (noreply, bounce, mailer-daemon, postmaster...).
- Le script n'envoie aucun e-mail et ne modifie pas la boîte Gmail.

## Installation

Aucune installation locale n'est nécessaire : le script s'exécute sur les serveurs de Google.

1. Ouvrir [script.google.com](https://script.google.com) avec le compte Google dont la boîte Gmail doit être analysée.
2. Cliquer sur **Nouveau projet**.
3. Supprimer la fonction par défaut `function myFunction() {}`.
4. Copier le contenu complet du fichier `gmail_address_extractor_v3.gs` de ce dépôt et le coller dans l'éditeur.
5. Enregistrer (`Ctrl+S`) et renommer le projet si besoin.

## Utilisation

### Lancer l'extraction

1. Dans la liste des fonctions, choisir `extractAllAddresses`, puis cliquer sur **Exécuter**.
2. Au premier lancement, autoriser les accès : **Examiner les autorisations**, choisir le compte, puis **Avancé** et **Accéder au projet (non sécurisé)**. Il s'agit de votre propre script. Les accès demandés concernent Gmail, Drive et Sheets.
3. Laisser le script travailler. Il s'exécute par tranches d'environ 5 minutes et se reprogramme automatiquement jusqu'à la fin de l'analyse. Il est possible de fermer l'onglet du navigateur.

### Suivre la progression

Sélectionner `checkStatus` et l'exécuter. Le journal d'exécution indique le dossier en cours, le décalage atteint (nombre de fils traités) et si l'extraction est terminée.

### Résultat

Un Google Sheet nommé **Gmail Contacts Export** est créé à la racine de Google Drive et mis à jour régulièrement.

| Email | Name | Occurrences | Last Updated |
|-------|------|-------------|--------------|
| contact@example.com | John Doe | 47 | 2026-11-30 11:00 |

À la fin de l'extraction, le tableau est trié par nombre d'occurrences décroissant.

### Fonctions disponibles

| Fonction | Description |
|----------|-------------|
| `extractAllAddresses` | Démarre ou reprend l'extraction |
| `checkStatus` | Affiche l'avancement dans le journal |
| `resetExtraction` | Réinitialise les compteurs de position (ne supprime pas la feuille) |
| `forceSave` | Force une sauvegarde immédiate dans la feuille |

### Remarques

- Pour une boîte volumineuse (plus de 10 ans d'historique), l'extraction peut durer plusieurs heures, avec plusieurs relances automatiques.
- `resetExtraction` ne remet à zéro que les compteurs de position. Les données déjà présentes dans la feuille sont rechargées au démarrage et fusionnées avec les nouveaux résultats.

## Structure du projet

```
gmail_address_extractor_v3.gs   Script Google Apps Script
README.md                       Documentation
```

## Licence

MIT

## Auteur

Yann PHILIPPE - FLOWIM
