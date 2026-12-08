// Servidor del joc de votacions entre amigues.
// La tele obri "/" (pantalla principal) i cada mòbil obri "/play" escanejant el QR.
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

// ---------- Preguntes ----------
// preguntas.json: { noms: [...], categories: [{ nom, preguntes: [...] }] }
// Cada pregunta pot ser:
//   "text"                                     -> es vota entre les jugadores
//   { "text": "...", "opcions": ["A", "B"] }   -> es vota entre opcions pròpies
//   { "text": "... {X} ...", "tipus": "oberta" } -> cadascuna escriu la resposta;
//        {X} es canvia per una jugadora a l'atzar (la protagonista).
function carregarConfig() {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'preguntas.json'), 'utf8'));
  const preguntes = [];
  for (const cat of raw.categories || []) {
    for (const p of cat.preguntes || []) {
      const obj = typeof p === 'string' ? { text: p } : { ...p };
      obj.tipus = obj.tipus || 'vot';
      obj.categoria = cat.nom || '';
      preguntes.push(obj);
    }
  }
  return { noms: raw.noms || [], fotos: raw.fotos || {}, preguntes };
}

// ---------- Estat de la partida ----------
const config = carregarConfig();
const estat = {
  fase: 'lobby', // lobby | pregunta | resultats | final
  noms: config.noms,
  fotos: config.fotos,
  preguntes: config.preguntes,
  index: -1,
  text: null, // text de la pregunta actual (amb {X} ja substituït)
  protagonista: null, // id de la jugadora de qui va la pregunta
  jaProtagonistes: new Set(),
  jugadores: {}, // id -> { id, nom, connectada }
  respostes: {}, // id jugadora -> vot o text (pregunta actual)
  historial: [], // [{ recompte }] per al rànquing final
};

const llista = () => Object.values(estat.jugadores);
const preguntaActual = () => estat.preguntes[estat.index];

function opcionsActuals() {
  const p = preguntaActual();
  if (!p || p.tipus === 'oberta') return [];
  return p.opcions && p.opcions.length ? p.opcions : llista().map((j) => j.nom);
}

function recompte() {
  const r = {};
  opcionsActuals().forEach((o) => (r[o] = 0));
  Object.values(estat.respostes).forEach((v) => {
    if (v in r) r[v]++;
  });
  return r;
}

function ranquing() {
  const total = {};
  llista().forEach((j) => (total[j.nom] = 0));
  estat.historial.forEach((h) => {
    if (!h) return;
    Object.entries(h.recompte).forEach(([nom, n]) => {
      if (nom in total) total[nom] += n;
    });
  });
  return Object.entries(total)
    .map(([nom, vots]) => ({ nom, vots }))
    .sort((a, b) => b.vots - a.vots);
}

function snapshot() {
  const p = preguntaActual();
  const veureResultats = estat.fase === 'resultats' || estat.fase === 'final';
  const prota = estat.jugadores[estat.protagonista];
  return {
    fase: estat.fase,
    index: estat.index,
    total: estat.preguntes.length,
    noms: estat.noms,
    fotos: estat.fotos,
    pregunta: p ? estat.text : null,
    categoria: p ? p.categoria : null,
    tipus: p ? p.tipus : null,
    protagonista: prota ? prota.nom : null,
    opcions: opcionsActuals(),
    jugadores: llista().map(({ id, nom, connectada }) => ({
      id,
      nom,
      connectada,
      haRespost: id in estat.respostes,
    })),
    numRespostes: Object.keys(estat.respostes).length,
    recompte: veureResultats && p && p.tipus !== 'oberta' ? recompte() : null,
    respostesText:
      veureResultats && p && p.tipus === 'oberta'
        ? Object.entries(estat.respostes)
            .filter(([id]) => estat.jugadores[id])
            .map(([id, text]) => ({ nom: estat.jugadores[id].nom, text, esProta: id === estat.protagonista }))
            .sort((a, b) => b.esProta - a.esProta)
        : null,
    ranquing: estat.fase === 'final' ? ranquing() : null,
  };
}

const emetre = () => io.emit('estat', snapshot());

function tancarPregunta() {
  if (estat.fase !== 'pregunta') return;
  estat.fase = 'resultats';
  if (preguntaActual().tipus !== 'oberta') estat.historial[estat.index] = { recompte: recompte() };
}

function triarProtagonista() {
  const totes = llista();
  if (!totes.length) return null;
  let candidates = totes.filter((j) => !estat.jaProtagonistes.has(j.id));
  if (!candidates.length) {
    estat.jaProtagonistes.clear();
    candidates = totes;
  }
  const connectades = candidates.filter((j) => j.connectada);
  const pool = connectades.length ? connectades : candidates;
  const triada = pool[Math.floor(Math.random() * pool.length)];
  estat.jaProtagonistes.add(triada.id);
  return triada;
}

function començarPregunta() {
  const p = preguntaActual();
  estat.respostes = {};
  estat.protagonista = null;
  estat.text = p.text;
  if (p.text.includes('{X}')) {
    const prota = triarProtagonista();
    estat.protagonista = prota ? prota.id : null;
    estat.text = p.text.replaceAll('{X}', prota ? prota.nom : 'algú');
  }
  estat.fase = 'pregunta';
}

function totesHanRespost() {
  const connectades = llista().filter((j) => j.connectada);
  return connectades.length > 0 && connectades.every((j) => j.id in estat.respostes);
}

// ---------- URL pública per al QR ----------
function ipLocal() {
  // Tria la IP de la WiFi de casa (192.168.x.x, després 10.x, després 172.x), no la d'una VPN o màquina virtual
  const ips = [];
  for (const [nom, ifaces] of Object.entries(os.networkInterfaces())) {
    for (const i of ifaces || []) {
      if (i.family === 'IPv4' && !i.internal && !/vethernet|virtual|vmware|vbox|docker|utun|tailscale/i.test(nom)) ips.push(i.address);
    }
  }
  const prio = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3);
  ips.sort((a, b) => prio(a) - prio(b));
  return ips[0] || 'localhost';
}
// En internet (Render posa RENDER_EXTERNAL_URL sola) el QR apunta a l'adreça pública
const URL_PUBLICA = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
const URL_JUGAR = URL_PUBLICA
  ? URL_PUBLICA.replace(/\/$/, '') + '/play'
  : `http://${ipLocal()}:${PORT}/play`;

app.get('/qr.svg', async (_req, res) => {
  const svg = await QRCode.toString(URL_JUGAR, { type: 'svg', margin: 1 });
  res.type('image/svg+xml').send(svg);
});
app.get('/info', (_req, res) => res.json({ url: URL_JUGAR }));
app.get('/play', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'play.html')));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Temps real ----------
io.on('connection', (socket) => {
  socket.emit('estat', snapshot());

  // --- Mòbils ---
  socket.on('unir', ({ id, nom }, cb) => {
    nom = String(nom || '').trim().slice(0, 20);
    if (!id || !nom) return cb && cb({ ok: false, error: 'Tria o escriu el teu nom' });
    const altra = llista().find((j) => j.nom.toLowerCase() === nom.toLowerCase() && j.id !== id);
    if (altra) {
      if (altra.connectada) return cb && cb({ ok: false, error: 'Eixe nom ja està agafat' });
      // La que tenia el nom s'ha desconnectat (mòbil canviat, bateria...): es recupera la sessió
      if (altra.id in estat.respostes) estat.respostes[id] = estat.respostes[altra.id];
      delete estat.respostes[altra.id];
      if (estat.protagonista === altra.id) estat.protagonista = id;
      if (estat.jaProtagonistes.delete(altra.id)) estat.jaProtagonistes.add(id);
      delete estat.jugadores[altra.id];
    }
    estat.jugadores[id] = { id, nom, connectada: true };
    socket.data.jugadoraId = id;
    cb && cb({ ok: true, nom });
    emetre();
  });

  socket.on('reconnectar', ({ id }, cb) => {
    const j = estat.jugadores[id];
    if (!j) return cb && cb({ ok: false });
    j.connectada = true;
    socket.data.jugadoraId = id;
    cb && cb({ ok: true, nom: j.nom, resposta: estat.respostes[id] || null });
    emetre();
  });

  socket.on('respondre', (valor, cb) => {
    const id = socket.data.jugadoraId;
    const p = preguntaActual();
    if (!id || !estat.jugadores[id] || estat.fase !== 'pregunta') return cb && cb({ ok: false });
    if (p.tipus === 'oberta') {
      valor = String(valor || '').trim().slice(0, 140);
      if (!valor) return cb && cb({ ok: false });
    } else if (!opcionsActuals().includes(valor)) {
      return cb && cb({ ok: false });
    }
    estat.respostes[id] = valor;
    cb && cb({ ok: true });
    if (totesHanRespost()) tancarPregunta();
    emetre();
  });

  socket.on('disconnect', () => {
    const j = estat.jugadores[socket.data.jugadoraId];
    if (j) {
      j.connectada = false;
      emetre();
    }
  });

  // --- Tele (amfitriona) ---
  socket.on('host:seguent', () => {
    if (estat.fase === 'pregunta') {
      tancarPregunta();
    } else if (estat.index + 1 >= estat.preguntes.length) {
      estat.fase = 'final';
    } else if (estat.fase !== 'final') {
      estat.index++;
      començarPregunta();
    }
    emetre();
  });

  socket.on('host:expulsar', (id) => {
    delete estat.jugadores[id];
    delete estat.respostes[id];
    io.emit('expulsada', id);
    emetre();
  });

  socket.on('host:reiniciar', () => {
    const c = carregarConfig();
    Object.assign(estat, {
      noms: c.noms,
      fotos: c.fotos,
      preguntes: c.preguntes,
      fase: 'lobby',
      index: -1,
      text: null,
      protagonista: null,
      respostes: {},
      historial: [],
    });
    estat.jaProtagonistes.clear();
    emetre();
  });
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.log(`\n  ⚠️  El joc ja està obert en una altra finestra (port ${PORT}). Tanca-la i torna a provar.\n`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log('\n  🎉 Joc preparat');
  console.log(`  📺 Tele (obri açò al navegador de la tele/portàtil): http://localhost:${PORT}`);
  console.log(`  📱 Mòbils (el QR apunta ací):                        ${URL_JUGAR}\n`);
  console.log('  Per a tancar el joc, tanca aquesta finestra.\n');
  // Amb ABRIR=1 (ho posen els fitxers d'iniciar) s'obri sol el navegador amb la pantalla de la tele
  if (process.env.ABRIR) {
    const url = `http://localhost:${PORT}`;
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    require('child_process').exec(cmd, () => {});
  }
});
