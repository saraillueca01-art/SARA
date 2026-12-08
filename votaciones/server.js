// Servidor del juego de votaciones entre amigas.
// La tele abre "/" (pantalla principal) y cada móvil abre "/play" escaneando el QR.
const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);
const io = new Server(server);

// ---------- Preguntas ----------
function cargarPreguntas() {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'preguntas.json'), 'utf8'));
  // Cada pregunta puede ser un texto (se vota entre las jugadoras)
  // o un objeto { "texto": "...", "opciones": ["A", "B"] } con opciones propias.
  return raw.map((p) => (typeof p === 'string' ? { texto: p } : p));
}

// ---------- Estado de la partida ----------
const estado = {
  fase: 'lobby', // lobby | pregunta | resultados | final
  preguntas: cargarPreguntas(),
  indice: -1,
  jugadoras: {}, // id -> { id, nombre, conectada }
  votos: {}, // id jugadora -> opción votada (pregunta actual)
  historial: [], // [{ texto, recuento }]
};

function jugadorasLista() {
  return Object.values(estado.jugadoras);
}

function opcionesActuales() {
  const p = estado.preguntas[estado.indice];
  if (!p) return [];
  return p.opciones && p.opciones.length ? p.opciones : jugadorasLista().map((j) => j.nombre);
}

function recuento() {
  const r = {};
  opcionesActuales().forEach((o) => (r[o] = 0));
  Object.values(estado.votos).forEach((v) => {
    if (v in r) r[v]++;
  });
  return r;
}

function ranking() {
  // Total de votos recibidos por cada jugadora a lo largo de la partida
  const total = {};
  jugadorasLista().forEach((j) => (total[j.nombre] = 0));
  estado.historial.forEach((h) => {
    Object.entries(h.recuento).forEach(([nombre, n]) => {
      if (nombre in total) total[nombre] += n;
    });
  });
  return Object.entries(total)
    .map(([nombre, votos]) => ({ nombre, votos }))
    .sort((a, b) => b.votos - a.votos);
}

function snapshot() {
  const p = estado.preguntas[estado.indice];
  return {
    fase: estado.fase,
    indice: estado.indice,
    total: estado.preguntas.length,
    pregunta: p ? p.texto : null,
    opciones: opcionesActuales(),
    jugadoras: jugadorasLista().map(({ id, nombre, conectada }) => ({
      id,
      nombre,
      conectada,
      haVotado: id in estado.votos,
    })),
    numVotos: Object.keys(estado.votos).length,
    recuento: estado.fase === 'resultados' || estado.fase === 'final' ? recuento() : null,
    ranking: estado.fase === 'final' ? ranking() : null,
  };
}

function emitir() {
  io.emit('estado', snapshot());
}

function cerrarPregunta() {
  if (estado.fase !== 'pregunta') return;
  estado.fase = 'resultados';
  estado.historial[estado.indice] = { texto: estado.preguntas[estado.indice].texto, recuento: recuento() };
}

// ---------- URL pública para el QR ----------
function ipLocal() {
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const i of ifaces || []) {
      if (i.family === 'IPv4' && !i.internal) return i.address;
    }
  }
  return 'localhost';
}
const URL_JUGAR = process.env.PUBLIC_URL
  ? process.env.PUBLIC_URL.replace(/\/$/, '') + '/play'
  : `http://${ipLocal()}:${PORT}/play`;

app.get('/qr.svg', async (_req, res) => {
  const svg = await QRCode.toString(URL_JUGAR, { type: 'svg', margin: 1 });
  res.type('image/svg+xml').send(svg);
});
app.get('/info', (_req, res) => res.json({ url: URL_JUGAR }));
app.get('/play', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'play.html')));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Tiempo real ----------
io.on('connection', (socket) => {
  socket.emit('estado', snapshot());

  // --- Móviles ---
  socket.on('unirse', ({ id, nombre }, cb) => {
    nombre = String(nombre || '').trim().slice(0, 20);
    if (!id || !nombre) return cb && cb({ ok: false, error: 'Escribe tu nombre' });
    const repetido = jugadorasLista().find(
      (j) => j.nombre.toLowerCase() === nombre.toLowerCase() && j.id !== id
    );
    if (repetido) return cb && cb({ ok: false, error: 'Ese nombre ya está cogido' });
    estado.jugadoras[id] = { id, nombre, conectada: true };
    socket.data.jugadoraId = id;
    cb && cb({ ok: true, nombre });
    emitir();
  });

  socket.on('reconectar', ({ id }, cb) => {
    const j = estado.jugadoras[id];
    if (!j) return cb && cb({ ok: false });
    j.conectada = true;
    socket.data.jugadoraId = id;
    cb && cb({ ok: true, nombre: j.nombre, voto: estado.votos[id] || null });
    emitir();
  });

  socket.on('votar', (opcion, cb) => {
    const id = socket.data.jugadoraId;
    if (!id || estado.fase !== 'pregunta') return cb && cb({ ok: false });
    if (!opcionesActuales().includes(opcion)) return cb && cb({ ok: false });
    estado.votos[id] = opcion;
    cb && cb({ ok: true });
    // Cuando han votado todas las conectadas, se muestran los resultados solos
    const conectadas = jugadorasLista().filter((j) => j.conectada);
    if (conectadas.every((j) => j.id in estado.votos)) cerrarPregunta();
    emitir();
  });

  socket.on('disconnect', () => {
    const j = estado.jugadoras[socket.data.jugadoraId];
    if (j) {
      j.conectada = false;
      emitir();
    }
  });

  // --- Tele (anfitriona) ---
  socket.on('host:siguiente', () => {
    if (estado.fase === 'pregunta') {
      cerrarPregunta();
    } else if (estado.indice + 1 >= estado.preguntas.length) {
      estado.fase = 'final';
    } else {
      estado.indice++;
      estado.votos = {};
      estado.fase = 'pregunta';
    }
    emitir();
  });

  socket.on('host:expulsar', (id) => {
    delete estado.jugadoras[id];
    delete estado.votos[id];
    io.emit('expulsada', id);
    emitir();
  });

  socket.on('host:reiniciar', () => {
    estado.preguntas = cargarPreguntas();
    estado.fase = 'lobby';
    estado.indice = -1;
    estado.votos = {};
    estado.historial = [];
    emitir();
  });
});

server.listen(PORT, () => {
  console.log('\n  🎉 Juego listo');
  console.log(`  📺 Tele (abre esto en el navegador de la tele/portátil): http://localhost:${PORT}`);
  console.log(`  📱 Móviles (el QR apunta aquí):                       ${URL_JUGAR}\n`);
});
