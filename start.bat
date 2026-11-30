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

echo Verification des composants...
python -m pip install --quiet --disable-pip-version-check -r requirements.txt

echo Demarrage de la musicotheque...
python run.py

pause
