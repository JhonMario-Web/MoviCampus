// MoviCampus · MVP
// Backend en Node.js sin dependencias externas: http + node:sqlite.
// Requiere Node 22.13 o superior. Ejecutar: node server.js
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { initDb } = require('./db');

const PORT = process.env.PORT || 3000;
const DOMINIO = 'ibero.edu.co';
const PUBLIC = path.join(__dirname, 'public');
const db = initDb(process.env.DB_FILE || path.join(__dirname, 'movicampus.db'));

// ---------- utilidades ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { ok(null); } }); });
const hash = (clave, sal) => crypto.scryptSync(clave, sal, 32).toString('hex');
const aMin = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
const aHora = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function usuarioDe(req) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  if (!t) return null;
  return db.prepare('SELECT u.id, u.nombre, u.correo, u.rol FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token = ?').get(t) || null;
}

function rutaCompleta(id) {
  const r = db.prepare('SELECT * FROM rutas WHERE id = ?').get(id);
  if (!r) return null;
  r.paradas = db.prepare('SELECT nombre, minuto FROM paradas WHERE ruta_id = ? ORDER BY minuto').all(id);
  r.horarios = db.prepare('SELECT salida FROM horarios WHERE ruta_id = ? ORDER BY salida').all(id).map((h) => h.salida);
  r.avisos = db.prepare("SELECT id, titulo, mensaje, vigente_hasta FROM avisos WHERE ruta_id = ? AND vigente_hasta >= date('now','localtime') ORDER BY id DESC").all(id);
  return r;
}

// ---------- búsqueda (HU-03) ----------
// Para cada ruta activa del barrio, toma la última salida que llega a tiempo.
// Ordena de la salida más tardía a la más temprana: la primera es la recomendada.
function buscar(barrio, horaLlegada) {
  const limite = aMin(horaLlegada);
  const rutas = db.prepare("SELECT * FROM rutas WHERE estado = 'Activa' AND lower(barrio) = lower(?)").all(barrio.trim());
  const opciones = [];
  for (const r of rutas) {
    const salidas = db.prepare('SELECT salida FROM horarios WHERE ruta_id = ?').all(r.id).map((h) => aMin(h.salida));
    const validas = salidas.filter((s) => s + r.duracion <= limite);
    if (!validas.length) continue;
    const salida = Math.max(...validas);
    opciones.push({ id: r.id, nombre: r.nombre, tipo: r.tipo, duracion: r.duracion, costo: r.costo, salida: aHora(salida), llegada: aHora(salida + r.duracion), trasbordos: r.trasbordos });
  }
  opciones.sort((a, b) => aMin(b.salida) - aMin(a.salida));
  if (opciones[0]) opciones[0].recomendada = true;

  let sugerencia = null;
  if (!opciones.length) {
    const primeras = rutas.map((r) => {
      const s = db.prepare('SELECT min(salida) AS s FROM horarios WHERE ruta_id = ?').get(r.id).s;
      return s ? aMin(s) + r.duracion : null;
    }).filter(Boolean);
    if (primeras.length) sugerencia = { tipo: 'hora', hora: aHora(Math.min(...primeras)) };
    else {
      const otros = db.prepare("SELECT DISTINCT barrio FROM rutas WHERE estado = 'Activa' ORDER BY barrio").all().map((x) => x.barrio);
      sugerencia = { tipo: 'barrio', barrios: otros };
    }
  }
  return { opciones, sugerencia };
}

// ---------- API ----------
async function api(req, res, url) {
  const u = usuarioDe(req);
  const ruta = url.pathname;
  const m = req.method;

  if (m === 'POST' && ruta === '/api/registro') {
    const b = await readBody(req);
    if (!b || !b.nombre || !b.correo || !b.clave) return json(res, 400, { error: 'Completa todos los campos.' });
    const correo = b.correo.trim().toLowerCase();
    if (!correo.endsWith('@' + DOMINIO)) return json(res, 400, { error: `Debe ser un correo @${DOMINIO}`, campo: 'correo' });
    if (b.clave.length < 8) return json(res, 400, { error: 'La contraseña debe tener mínimo 8 caracteres.', campo: 'clave' });
    if (db.prepare('SELECT 1 FROM usuarios WHERE correo = ?').get(correo)) return json(res, 409, { error: 'Ese correo ya está registrado.', campo: 'correo' });
    const sal = crypto.randomBytes(8).toString('hex');
    const rol = ['Estudiante', 'Docente', 'Administrativo'].includes(b.rol) ? b.rol : 'Estudiante';
    db.prepare('INSERT INTO usuarios (nombre, correo, rol, sal, clave) VALUES (?,?,?,?,?)').run(b.nombre.trim(), correo, rol, sal, hash(b.clave, sal));
    return json(res, 201, { ok: true });
  }

  if (m === 'POST' && ruta === '/api/login') {
    const b = (await readBody(req)) || {};
    const x = db.prepare('SELECT * FROM usuarios WHERE correo = ?').get((b.correo || '').trim().toLowerCase());
    if (!x || hash(b.clave || '', x.sal) !== x.clave) return json(res, 401, { error: 'Correo o contraseña incorrectos.' });
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO sesiones (token, usuario_id) VALUES (?,?)').run(token, x.id);
    return json(res, 200, { token, usuario: { nombre: x.nombre, correo: x.correo, rol: x.rol } });
  }

  if (!u) return json(res, 401, { error: 'Inicia sesión para continuar.' });

  if (m === 'POST' && ruta === '/api/logout') {
    db.prepare('DELETE FROM sesiones WHERE token = ?').run((req.headers.authorization || '').replace('Bearer ', ''));
    return json(res, 200, { ok: true });
  }
  if (m === 'GET' && ruta === '/api/barrios') {
    return json(res, 200, db.prepare("SELECT DISTINCT barrio FROM rutas WHERE estado = 'Activa' ORDER BY barrio").all().map((x) => x.barrio));
  }
  if (m === 'GET' && ruta === '/api/rutas') {
    const barrio = url.searchParams.get('barrio') || '';
    const hora = url.searchParams.get('hora') || '';
    if (!barrio || !/^\d{2}:\d{2}$/.test(hora)) return json(res, 400, { error: 'Indica barrio y hora de llegada.' });
    const r = buscar(barrio, hora);
    db.prepare('INSERT INTO busquedas (usuario_id, barrio, hora, resultados) VALUES (?,?,?,?)').run(u.id, barrio.trim(), hora, r.opciones.length);
    return json(res, 200, r);
  }
  let k = ruta.match(/^\/api\/rutas\/(\d+)$/);
  if (m === 'GET' && k) {
    const r = rutaCompleta(Number(k[1]));
    if (!r || (r.estado !== 'Activa' && u.rol !== 'Admin')) return json(res, 404, { error: 'Ruta no encontrada.' });
    if (u.rol !== 'Admin') db.prepare('INSERT INTO consultas (ruta_id) VALUES (?)').run(r.id);
    r.favorita = !!db.prepare('SELECT 1 FROM favoritas WHERE usuario_id = ? AND ruta_id = ?').get(u.id, r.id);
    return json(res, 200, r);
  }
  if (m === 'GET' && ruta === '/api/favoritas') {
    const rows = db.prepare("SELECT r.id, r.nombre, r.tipo, r.duracion, (SELECT min(salida) FROM horarios h WHERE h.ruta_id = r.id) AS salida, (SELECT count(*) FROM avisos a WHERE a.ruta_id = r.id AND a.vigente_hasta >= date('now','localtime')) AS avisos FROM favoritas f JOIN rutas r ON r.id = f.ruta_id WHERE f.usuario_id = ? AND r.estado = 'Activa' ORDER BY f.creada DESC").all(u.id);
    return json(res, 200, rows);
  }
  k = ruta.match(/^\/api\/favoritas\/(\d+)$/);
  if (k && m === 'POST') { db.prepare('INSERT OR IGNORE INTO favoritas (usuario_id, ruta_id) VALUES (?,?)').run(u.id, Number(k[1])); return json(res, 201, { ok: true }); }
  if (k && m === 'DELETE') { db.prepare('DELETE FROM favoritas WHERE usuario_id = ? AND ruta_id = ?').run(u.id, Number(k[1])); return json(res, 200, { ok: true }); }
  if (m === 'GET' && ruta === '/api/avisos') {
    const rows = db.prepare("SELECT a.id, a.titulo, a.mensaje, a.vigente_hasta, r.nombre AS ruta, a.ruta_id, EXISTS(SELECT 1 FROM favoritas f WHERE f.usuario_id = ? AND f.ruta_id = a.ruta_id) AS mia FROM avisos a LEFT JOIN rutas r ON r.id = a.ruta_id WHERE a.vigente_hasta >= date('now','localtime') ORDER BY mia DESC, a.id DESC").all(u.id);
    return json(res, 200, rows);
  }

  // ----- administrador (HU-02) -----
  if (ruta.startsWith('/api/admin')) {
    if (u.rol !== 'Admin') return json(res, 403, { error: 'Solo el administrador puede hacer esto.' });
    if (m === 'GET' && ruta === '/api/admin/rutas') {
      return json(res, 200, db.prepare('SELECT r.*, (SELECT count(*) FROM horarios h WHERE h.ruta_id = r.id) AS n_horarios FROM rutas r ORDER BY r.nombre').all());
    }
    if ((m === 'POST' && ruta === '/api/admin/rutas') || (m === 'PUT' && (k = ruta.match(/^\/api\/admin\/rutas\/(\d+)$/)))) {
      const b = await readBody(req);
      const err = validarRuta(b);
      if (err) return json(res, 400, { error: err });
      const id = k ? Number(k[1]) : null;
      const repetida = db.prepare('SELECT id FROM rutas WHERE lower(nombre) = lower(?)').get(b.nombre.trim());
      if (repetida && repetida.id !== id) return json(res, 409, { error: 'Ya existe una ruta con ese nombre.' });
      const vals = [b.nombre.trim(), b.tipo, b.barrio.trim(), Number(b.duracion), Number(b.costo) || 0, Number(b.trasbordos) || 0];
      let rid = id;
      if (id) db.prepare("UPDATE rutas SET nombre=?, tipo=?, barrio=?, duracion=?, costo=?, trasbordos=?, actualizada=date('now','localtime') WHERE id=?").run(...vals, id);
      else rid = Number(db.prepare("INSERT INTO rutas (nombre, tipo, barrio, duracion, costo, trasbordos, estado, actualizada) VALUES (?,?,?,?,?,?,'Activa',date('now','localtime'))").run(...vals).lastInsertRowid);
      db.prepare('DELETE FROM horarios WHERE ruta_id = ?').run(rid);
      for (const h of b.horarios) db.prepare('INSERT INTO horarios (ruta_id, salida) VALUES (?,?)').run(rid, h);
      db.prepare('DELETE FROM paradas WHERE ruta_id = ?').run(rid);
      (b.paradas || []).forEach((p, i, arr) => db.prepare('INSERT INTO paradas (ruta_id, nombre, minuto) VALUES (?,?,?)').run(rid, p, Math.round((i / Math.max(arr.length - 1, 1)) * Number(b.duracion))));
      return json(res, id ? 200 : 201, rutaCompleta(rid));
    }
    if (m === 'PATCH' && (k = ruta.match(/^\/api\/admin\/rutas\/(\d+)\/estado$/))) {
      const r = db.prepare('SELECT estado FROM rutas WHERE id = ?').get(Number(k[1]));
      if (!r) return json(res, 404, { error: 'Ruta no encontrada.' });
      const nuevo = r.estado === 'Activa' ? 'Inactiva' : 'Activa';
      db.prepare("UPDATE rutas SET estado = ?, actualizada = date('now','localtime') WHERE id = ?").run(nuevo, Number(k[1]));
      return json(res, 200, { estado: nuevo });
    }
    if (m === 'POST' && ruta === '/api/admin/avisos') {
      const b = await readBody(req);
      if (!b || !b.titulo || !b.mensaje || !/^\d{4}-\d{2}-\d{2}$/.test(b.vigente_hasta || '')) return json(res, 400, { error: 'Completa título, mensaje y fecha de vigencia.' });
      db.prepare('INSERT INTO avisos (ruta_id, titulo, mensaje, vigente_hasta) VALUES (?,?,?,?)').run(b.ruta_id || null, b.titulo, b.mensaje, b.vigente_hasta);
      return json(res, 201, { ok: true });
    }
    if (m === 'GET' && ruta === '/api/admin/reportes') {
      const total = db.prepare('SELECT count(*) AS n FROM busquedas').get().n;
      return json(res, 200, {
        busquedas: total,
        sinResultados: db.prepare('SELECT count(*) AS n FROM busquedas WHERE resultados = 0').get().n,
        rutasActivas: db.prepare("SELECT count(*) AS n FROM rutas WHERE estado = 'Activa'").get().n,
        avisos: db.prepare("SELECT count(*) AS n FROM avisos WHERE vigente_hasta >= date('now','localtime')").get().n,
        usuarios: db.prepare("SELECT count(*) AS n FROM usuarios WHERE rol <> 'Admin'").get().n,
        topRutas: db.prepare('SELECT r.nombre, count(*) AS n FROM consultas c JOIN rutas r ON r.id = c.ruta_id GROUP BY r.id ORDER BY n DESC LIMIT 5').all(),
        topBarrios: db.prepare('SELECT barrio, count(*) AS n FROM busquedas GROUP BY lower(barrio) ORDER BY n DESC LIMIT 5').all(),
      });
    }
  }
  return json(res, 404, { error: 'No encontrado.' });
}

function validarRuta(b) {
  if (!b || !b.nombre || !b.tipo || !b.barrio) return 'Completa nombre, tipo y barrio.';
  if (!(Number(b.duracion) > 0)) return 'La duración debe ser mayor que cero.';
  if (!Array.isArray(b.horarios) || !b.horarios.length) return 'Agrega al menos un horario de salida.';
  if (b.horarios.some((h) => !/^\d{2}:\d{2}$/.test(h))) return 'Los horarios deben tener el formato HH:MM.';
  return null;
}

// ---------- servidor ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'login.html' : url.pathname));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(302, { Location: '/login.html' }); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    json(res, 500, { error: 'Error interno del servidor.' });
  }
});

if (require.main === module) server.listen(PORT, () => console.log(`MoviCampus corriendo en http://localhost:${PORT}`));
module.exports = { server, db };
