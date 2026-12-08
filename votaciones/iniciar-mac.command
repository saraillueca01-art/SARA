#!/bin/bash
# Doble clic per a iniciar el joc al Mac. No tanques la finestra mentre jugueu.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  Falta instal·lar Node.js: entra a https://nodejs.org, descarrega la versió LTS i instal·la-la."
  echo "  Després torna a fer doble clic en aquest fitxer."
  read -p "  Prem Enter per a tancar."
  exit 1
fi
[ -d node_modules ] || { echo "Instal·lant (només la primera vegada)..."; npm install --omit=dev; }
ABRIR=1 node server.js
