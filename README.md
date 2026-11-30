# 🎼 Musicothèque — bibliothèque de musique classique

Application **locale** (tourne sur votre PC, sans internet) qui indexe tous vos
fichiers MP3 et permet de naviguer dans votre musique classique :
**compositeurs → œuvres → versions** (plusieurs interprétations de la même
œuvre, ex. quatre versions des *Quatre Saisons* de Vivaldi), albums,
recherche et lecteur audio intégré.

## Installation (une seule fois)

1. Installez [Python](https://www.python.org/downloads/) si nécessaire —
   lors de l'installation, cochez **"Add Python to PATH"**.
2. Double-cliquez sur **`start.bat`**.
   La première fois, il télécharge automatiquement les composants requis
   (quelques minutes), puis ouvre la musicothèque dans votre navigateur à
   l'adresse `http://127.0.0.1:8765`.

## Première utilisation

1. Au premier lancement, la page d'accueil affiche le dossier musical attendu :
   `E:/Musiques Classiques`. S'il est correct, cliquez **Enregistrer** : l'analyse
   démarre automatiquement. Sinon, cliquez **Parcourir…** pour naviguer dans
   vos disques et sélectionner le dossier exact (les deux écritures `E:/...`
   et `E:\...` sont acceptées). Vous pouvez aussi relancer l'analyse à tout
   moment avec le bouton **⟳ Analyser** en haut à droite.
2. Le scan parcourt tout le dossier en profondeur et lit les **tags ID3** des
   MP3 (titre, album, compositeur, chef d'orchestre, orchestre, n° de piste…).
   Quand un tag manque, l'information est **déduite de l'arborescence de vos
   dossiers** (ex. `E:/Musiques Classiques/Mozart/Requiem - Bernstein/…`).
3. Les pochettes intégrées aux MP3 sont affichées dans les albums.

## Navigation

- **Compositeurs** (colonne de gauche) : chaque compositeur propose ses
  **Œuvres**, ses **Albums** ou toutes ses pistes.
- **Œuvres & versions** : chaque œuvre (ex. *Les Quatre Saisons*) regroupe
  toutes ses **versions** — une version = un dossier d'album ; les versions
  sont identifiées par le chef d'orchestre / l'orchestre / l'album.
- **Albums** : chaque dossier = une version d'album, avec pochette.
- **Fiche d'œuvre** : cliquer sur une œuvre ouvre une page montrant toutes
  ses versions côte à côte, chacune avec sa pochette et ses pistes.
- **Favoris** : cliquez sur l'étoile ☆ d'une piste pour la marquer ; toutes
  vos étoiles sont regroupées dans le menu **Favoris** (conservées même
  après une nouvelle analyse).
- **Mes listes** (colonne de gauche) : créez vos propres listes de lecture
  (le bouton ＋ à côté de chaque piste permet de l'ajouter à une liste).
- **Explorer & trier** : filtres par chef d'orchestre, orchestre, genre et
  année, avec tri par titre, compositeur, album, année ou durée.
- **Recherche** (en haut) : cherche dans les titres, œuvres, compositeurs,
  chefs d'orchestre, orchestres, albums et noms de fichiers.
- **Lecteur** (barre en bas) : lecture, précédent/suivant, barre de
  progression, volume. Cliquer sur ▶ dans une liste enchaîne toute la liste.

## Raccourci sur le bureau

Double-cliquez sur **`creer-raccourci-bureau.bat`** : un raccourci nommé
**« Lancer Musicotheque »** (avec l'icône note de musique) est créé sur
votre bureau. Double-cliquer sur ce raccourci démarre la musicothèque en
arrière-plan et ouvre votre navigateur, sans aucune fenêtre. (À lancer
après avoir utilisé `start.bat` au moins une fois.)

## Démarrage sans fenêtre noire

À côté de `start.bat`, le fichier **`start-sans-fenetre.bat`** lance la
musicothèque en arrière-plan : aucune fenêtre noire, seule une **icône de
note de musique apparaît près de l'horloge** (zone de notification) :

- clic (gauche) sur l'icône : ouvre la musicothèque dans le navigateur ;
- clic droit sur l'icône : **Quitter** (arrête le serveur proprement).

Sous Windows 11, l'icône peut être rangée dans la petite zone masquée en
forme de chevron à côté de l'horloge : cliquez sur ce chevron pour la
voir, puis glissez-la vers la barre des tâches pour la garder visible.
Si rien n'apparaît, le fichier `data\erreur-demarrage.log` contiendra la
description de l'erreur rencontrée au démarrage.

Les deux lancements utilisent la même bibliothèque ; utilisez l'un ou
l'autre selon votre préférence. Note : le fichier `.bat` téléchargé peut
être bloqué par Windows au premier lancement — voir la section ci-dessous.

## Ajouter vos CD plus tard

Rippez vos CD en MP3 (avec les tags remplis : compositeur, album, chef
d'orchestre…) dans le même dossier — par ex.
`E:/Musiques Classiques/Mozart/Don Giovanni - Abbado/` — puis cliquez sur
**⟳ Analyser** : seuls les nouveaux fichiers sont traités, l'analyse est
rapide.

## Windows bloque le lancement de start.bat

Si Windows affiche « Contrôle intelligent des applications a bloqué un
fichier potentiellement dangereux » au lancement, c'est le blocage
générique de Windows pour tout fichier `.bat` téléchargé d'Internet —
ce n'est pas une détection de virus.

**Solution (à faire une seule fois)** : débloquer le fichier.

1. Clic droit sur le **ZIP téléchargé** (avant extraction) → **Propriétés**.
2. En bas de l'onglet **Général**, cochez **Débloquer**, puis OK.
3. Extrayez le ZIP normalement : les fichiers extraits ne sont plus bloqués.

Si vous avez déjà extrait : clic droit sur `start.bat` → **Propriétés** →
cochez **Débloquer** → OK. Si la case n'apparaît pas, ouvrez PowerShell
(menu Démarrer, tapez « PowerShell ») et exécutez :

```powershell
Unblock-File "D:\Musicotheque\start.bat"
```

L'application n'a **jamais besoin** d'être lancée « en tant
qu'administrateur » : elle lit uniquement vos fichiers musicaux sur `E:`
et écrit dans son propre dossier `D:\Musicotheque`. Le lancement normal
par double-clic suffit et n'affiche aucune demande de confirmation.

## Où sont stockées les données ?

- La base d'indexation et les pochettes extraites sont dans le dossier `data/`
  du programme (rien n'est modifié dans vos fichiers musicaux, jamais).
- Le dossier musical est mémorisé dans `data/config.json` (modifiable aussi
  depuis la page d'accueil).

## Configuration avancée (facultatif)

- Changer le port : créer un raccourci vers `start.bat` ne convient pas ;
  modifiez `PORT` dans `run.py` (par défaut `8765`).
- Lancer sans le `.bat` (si vous connaissez Python) :

  ```bash
  python -m venv .venv
  .venv\Scripts\activate
  pip install -r requirements.txt
  python run.py
  ```

## Structure du projet

```
start.bat            Lanceur Windows (double-clic)
run.py               Démarre le serveur local et ouvre le navigateur
requirements.txt     Composants Python nécessaires
app/
  main.py            Serveur web + API (recherche, streaming audio, pochettes)
  scanner.py         Analyse du dossier musical, lecture des tags ID3,
                     regroupement par œuvre / version
  db.py              Base SQLite (index de la bibliothèque)
  config.py          Configuration (dossier musical…)
  static/            Interface (HTML/CSS/JS)
```
