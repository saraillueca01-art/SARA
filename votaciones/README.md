# 💗 Quant ens coneixem realment? — joc de votacions entre amigues

Estil Kahoot: la **tele** mostra les preguntes i cadascuna **vota des del mòbil** escanejant un QR.

## Com jugar

1. Al portàtil connectat a la tele (i a la **mateixa WiFi** que els mòbils):
   ```bash
   cd votaciones
   npm install      # només la primera vegada
   npm start
   ```
2. Obri `http://localhost:3000` al navegador del portàtil i posa'l a la tele (tecla **F** = pantalla completa).
3. Cadascuna escaneja el QR i toca el seu nom.
4. Prem **Començar** (o la barra d'espai / fletxa →).
   - Quan han respost totes, els resultats ixen sols. Si alguna tarda, prem *Veure resultats*.
   - Al final ix el podi de **la més votada de la nit**.

Si un mòbil es bloqueja o es recarrega, torna a entrar sol. Si una canvia de mòbil, pot tornar a tocar el seu nom.

## Canviar preguntes i noms

Tot està a `preguntas.json`:

- `noms`: la llista de noms que ix al mòbil per a entrar.
- `categories`: cada categoria té un `nom` i les seues `preguntes`. Cada pregunta pot ser:
  - Un text → es vota entre les jugadores: `"Qui és la més dramàtica?"`
  - Resposta oberta → cadascuna escriu la seua resposta i es mostren totes a la tele:
    `{ "text": "Quin és el menjar preferit de {X}?", "tipus": "oberta" }`
    `{X}` es canvia per una jugadora a l'atzar (cada vegada una diferent); ella escriu la resposta de veritat i ix destacada.
  - Amb opcions pròpies: `{ "text": "Quin pla preferiu?", "opcions": ["Sopar", "Discoteca"] }`

### Fotos de cada una

Les cares van a `public/fotos/` amb el nom de fitxer que indica `fotos` a `preguntas.json`
(per exemple `public/fotos/emma.jpg`). Millor si són quadrades. Si una no té foto, ix la inicial del seu nom.
Les fotos **no es pugen a GitHub** (estan al `.gitignore`), així que cal copiar-les a mà al portàtil.

Després d'editar, prem **Reiniciar** a la tele (no cal reiniciar el servidor).
