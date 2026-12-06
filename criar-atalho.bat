@echo off
setlocal
cd /d "%~dp0"
title Criar atalho - Banho e Tosa

echo Criando o atalho "Banho e Tosa" na Area de Trabalho...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Banho e Tosa.lnk')); $s.TargetPath='%~dp0iniciar.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.IconLocation='shell32.dll,13'; $s.Save()"
if errorlevel 1 (
  echo [ERRO] Nao foi possivel criar o atalho. Crie manualmente: clique com o botao direito em iniciar.bat ^> Enviar para ^> Area de trabalho.
  pause
  exit /b 1
)
echo Atalho criado.
echo.

set /p AUTO=Deseja que o sistema inicie sozinho quando o Windows ligar? (S/N): 
if /i "%AUTO%"=="S" (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$p=[Environment]::GetFolderPath('Startup'); $s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $p 'Banho e Tosa.lnk')); $s.TargetPath='%~dp0iniciar.bat'; $s.WorkingDirectory='%~dp0'; $s.WindowStyle=7; $s.Save()"
  echo Inicio automatico ativado. O navegador abrira sozinho ao ligar o computador.
)
echo.
echo Pronto! Use o icone "Banho e Tosa" da Area de Trabalho para abrir o sistema.
pause
