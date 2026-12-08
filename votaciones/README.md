# 🥂 ¿Quién es más probable que…? — juego de votaciones entre amigas

Estilo Kahoot: la **tele** muestra las preguntas y cada amiga **vota desde su móvil** escaneando un QR.

## Cómo jugar

1. En el portátil conectado a la tele (y a la **misma WiFi** que los móviles):
   ```bash
   cd votaciones
   npm install      # solo la primera vez
   npm start
   ```
2. Abre `http://localhost:3000` en el navegador del portátil y ponlo en la tele (tecla **F** = pantalla completa).
3. Cada una escanea el QR, escribe su nombre y entra.
4. Pulsa **Empezar** (o barra espaciadora / flecha →).
   - Cuando han votado todas, los resultados salen solos. Si alguna tarda, pulsa *Ver resultados*.
   - Al final aparece el podio de **la más votada de la noche**.

Si un móvil se bloquea o se recarga la página, vuelve a entrar solo con su nombre.

## Cambiar las preguntas

Edita `preguntas.json`. Cada pregunta puede ser:

- Un texto → se vota entre las jugadoras: `"¿Quién es más probable que…?"`
- Un objeto con opciones propias:
  `{ "texto": "¿Qué plan preferís?", "opciones": ["Cena", "Discoteca"] }`

Tras editar, pulsa **Reiniciar** en la tele (no hace falta reiniciar el servidor).
