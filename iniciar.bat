@echo off
setlocal
cd /d "%~dp0"
title Banho e Tosa - Sistema
echo ==========================================
echo   Banho e Tosa - iniciando o sistema...
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERRO] O Node.js nao esta instalado. Baixe a versao LTS em https://nodejs.org
  echo e instale com as opcoes padrao. Depois abra este iniciador novamente.
  pause
  exit /b 1
)

rem --- Primeira vez: instala as dependencias ---
if not exist "node_modules" (
  echo Primeira execucao: instalando componentes. Aguarde...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ERRO] Falha ao instalar. Verifique a conexao com a internet.
    pause
    exit /b 1
  )
)

rem --- Liga o MySQL se ele ainda nao estiver ativo ---
netstat -ano | findstr ":3306" | findstr "LISTENING" >nul
if errorlevel 1 (
  echo Ligando o MySQL...
  net start MySQL80 >nul 2>nul
  net start MySQL >nul 2>nul
  net start MySQL57 >nul 2>nul
  if exist "C:\xampp\mysql\bin\mysqld.exe" (
    start "MySQL" /min "C:\xampp\mysql\bin\mysqld.exe" --defaults-file="C:\xampp\mysql\bin\my.ini" --standalone
  )
  for /l %%i in (1,1,15) do (
    netstat -ano | findstr ":3306" | findstr "LISTENING" >nul
    if not errorlevel 1 goto mysql_ok
    timeout /t 1 /nobreak >nul
  )
  echo [AVISO] Nao consegui confirmar que o MySQL ligou automaticamente.
  echo Se o sistema acusar erro de conexao, ligue o MySQL manualmente.
)
:mysql_ok

rem --- Primeira vez: pede a senha do MySQL e cria o .env ---
node scripts\configurar.js
if errorlevel 1 (
  pause
  exit /b 1
)

echo.
echo Iniciando o sistema. O navegador vai abrir sozinho.
echo NAO FECHE esta janela enquanto estiver usando o sistema.
echo.
set ABRIR_NAVEGADOR=1
node backend\server.js
echo.
echo O sistema foi encerrado. Se apareceu algum erro acima, envie o texto para o suporte.
pause
