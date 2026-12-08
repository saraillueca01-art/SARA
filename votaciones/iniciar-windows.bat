@echo off
chcp 65001 >nul
title Quant ens coneixem? - NO TANQUES AQUESTA FINESTRA
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Falta instal-lar Node.js: entra a https://nodejs.org , descarrega la versio LTS i instal-la-la.
  echo  Despres torna a fer doble clic en aquest fitxer.
  echo.
  pause
  exit /b
)
if not exist node_modules ( echo Instal-lant ^(nomes la primera vegada^)... & call npm install --omit=dev )
set ABRIR=1
node server.js
pause
