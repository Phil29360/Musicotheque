@echo off
cd /d "%~dp0"

if not exist ".venv\Scripts\pythonw.exe" (
    echo L'application doit d'abord etre installee :
    echo lancez start.bat une fois, puis relancez ce fichier.
    pause
    exit /b 1
)

set "PS=%TEMP%\musicotheque-raccourci.ps1"
> "%PS%" echo $ws = New-Object -ComObject WScript.Shell
>> "%PS%" echo $desktop = [Environment]::GetFolderPath('Desktop')
>> "%PS%" echo $lnk = $ws.CreateShortcut($desktop + '\Lancer Musicotheque.lnk')
>> "%PS%" echo $lnk.TargetPath = '%~dp0.venv\Scripts\pythonw.exe'
>> "%PS%" echo $lnk.Arguments = '"%~dp0background.py"'
>> "%PS%" echo $lnk.WorkingDirectory = '%~dp0'
>> "%PS%" echo $lnk.IconLocation = '%~dp0icon.ico'
>> "%PS%" echo $lnk.Description = 'Musicotheque - musique classique'
>> "%PS%" echo $lnk.Save()
>> "%PS%" echo if (Test-Path ($desktop + '\Lancer Musicotheque.lnk')) { exit 0 } else { exit 1 }

powershell -NoProfile -ExecutionPolicy Bypass -File "%PS%"

if errorlevel 1 (
    echo.
    echo Le raccourci n'a pas pu etre cree.
    echo Vous pouvez le creer a la main : clic droit sur start-sans-fenetre.bat
    echo puis "Envoyer vers" et "Bureau (creer un raccourci)".
) else (
    echo.
    echo Raccourci "Lancer Musicotheque" cree sur le bureau.
    echo Double-cliquez dessus pour ouvrir la musicotheque.
)
echo.
pause
