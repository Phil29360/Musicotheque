@echo off
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo Python n'est pas installe ou absent du PATH.
    echo Installez Python depuis https://www.python.org/downloads/
    echo et cochez "Add Python to PATH" pendant l'installation.
    pause
    exit /b 1
)

if not exist .venv (
    echo Premiere installation : creation de l'environnement Python...
    python -m venv .venv
)

call .venv\Scripts\activate.bat

echo Verification des composants (peut prendre une minute la premiere fois)...
python -m pip install --quiet --disable-pip-version-check -r requirements.txt pystray pillow

if not exist ".venv\Scripts\pythonw.exe" (
    echo Erreur : pythonw.exe est introuvable dans l'environnement.
    echo Relancez start.bat une fois, puis reessayez.
    pause
    exit /b 1
)

echo Demarrage en arriere-plan...
start "" /D "%~dp0" ".venv\Scripts\pythonw.exe" "%~dp0background.py"

echo.
echo La musicotheque demarre. Une icone de note de musique apparait
echo pres de l'horloge : clic gauche = ouvrir, clic droit = Quitter.
echo.
echo Sous Windows 11, l'icone peut etre rangee dans la petite zone
echo masquee en forme de chevron juste a cote de l'horloge :
echo cliquez sur ce chevron pour la voir, puis glissez-la vers la
echo barre des taches pour la garder toujours visible.
echo.
echo Si aucune icone n'apparait apres 30 secondes, ouvrez le fichier
echo data\erreur-demarrage.log et transmettez son contenu.
echo.
echo Cette fenetre va se fermer toute seule dans quelques secondes.
timeout /t 8 >nul
