// Esquema de la base de datos y datos iniciales de ejemplo
const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS usuarios (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, correo TEXT UNIQUE NOT NULL, rol TEXT NOT NULL, sal TEXT NOT NULL, clave TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sesiones (token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id), creada TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS rutas (id INTEGER PRIMARY KEY, nombre TEXT UNIQUE NOT NULL, tipo TEXT NOT NULL, barrio TEXT NOT NULL, duracion INTEGER NOT NULL, costo INTEGER DEFAULT 0, trasbordos INTEGER DEFAULT 0, estado TEXT NOT NULL DEFAULT 'Activa', actualizada TEXT);
CREATE TABLE IF NOT EXISTS paradas (id INTEGER PRIMARY KEY, ruta_id INTEGER NOT NULL REFERENCES rutas(id), nombre TEXT NOT NULL, minuto INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS horarios (id INTEGER PRIMARY KEY, ruta_id INTEGER NOT NULL REFERENCES rutas(id), salida TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS favoritas (usuario_id INTEGER NOT NULL, ruta_id INTEGER NOT NULL, creada TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (usuario_id, ruta_id));
CREATE TABLE IF NOT EXISTS avisos (id INTEGER PRIMARY KEY, ruta_id INTEGER REFERENCES rutas(id), titulo TEXT NOT NULL, mensaje TEXT NOT NULL, vigente_hasta TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS busquedas (id INTEGER PRIMARY KEY, usuario_id INTEGER, barrio TEXT, hora TEXT, resultados INTEGER, fecha TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS consultas (id INTEGER PRIMARY KEY, ruta_id INTEGER, fecha TEXT DEFAULT CURRENT_TIMESTAMP);
`;

// Rutas de ejemplo: [nombre, tipo, barrio, duración (min), costo, trasbordos, paradas, horarios]
const RUTAS = [
  ['Ruta U Norte', 'Ruta U', 'Suba', 35, 0, 0, ['Portal Suba', 'Av. Boyacá con 127', 'Calle 100 con 15', 'Sede principal'], ['06:20', '06:50', '12:30', '18:15', '21:30']],
  ['TransMilenio B + alimentador', 'TransMilenio', 'Suba', 48, 3200, 1, ['Portal Suba', 'Estación Calle 100', 'Alimentador', 'Sede principal'], ['05:30', '06:05', '06:40', '07:15', '13:00']],
  ['SITP 845', 'Bus', 'Suba', 55, 3200, 0, ['Suba Centro', 'Av. Suba con 116', 'Calle 100 con 19', 'Sede principal'], ['05:40', '05:55', '06:25', '17:30']],
  ['Ruta U Sur', 'Ruta U', 'Kennedy', 50, 0, 0, ['Portal Américas', 'Av. Boyacá con 38 sur', 'Calle 26 con 68', 'Sede principal'], ['05:50', '06:10', '18:00']],
  ['SITP 18-3', 'Bus', 'Kennedy', 65, 3200, 1, ['Kennedy Central', 'Av. 68', 'Calle 80', 'Sede principal'], ['05:20', '06:00', '13:30']],
  ['Ruta U Occidente', 'Ruta U', 'Engativá', 40, 0, 0, ['Portal 80', 'Av. 68 con 80', 'Calle 100 con 30', 'Sede principal'], ['06:15', '06:45', '18:30']],
  ['TransMilenio H', 'TransMilenio', 'Usaquén', 30, 3200, 0, ['Portal Norte', 'Estación Calle 142', 'Estación Calle 106', 'Sede principal'], ['06:00', '06:30', '07:00', '12:00']],
  ['SITP Chapinero 512', 'Bus', 'Chapinero', 25, 3200, 0, ['Calle 57 con 7', 'Calle 72 con 11', 'Calle 85 con 15', 'Sede principal'], ['06:30', '07:00', '14:00']],
  ['Ruta U Soacha', 'Ruta U', 'Soacha', 75, 0, 0, ['Soacha Centro', 'Autopista Sur', 'Calle 26', 'Sede principal'], ['08:30', '17:45']],
];

function hash(clave, sal) { return crypto.scryptSync(clave, sal, 32).toString('hex'); }

function initDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(ESQUEMA);
  if (db.prepare('SELECT count(*) AS n FROM rutas').get().n === 0) sembrar(db);
  return db;
}

function sembrar(db) {
  const usuario = (nombre, correo, rol, clave) => {
    const sal = crypto.randomBytes(8).toString('hex');
    return db.prepare('INSERT INTO usuarios (nombre, correo, rol, sal, clave) VALUES (?,?,?,?,?)').run(nombre, correo, rol, sal, hash(clave, sal)).lastInsertRowid;
  };
  usuario('Administrador', 'admin@ibero.edu.co', 'Admin', 'Admin2026!');
  const laura = usuario('Laura Gómez', 'laura@ibero.edu.co', 'Estudiante', 'Laura2026!');

  for (const [nombre, tipo, barrio, duracion, costo, trasbordos, paradas, horarios] of RUTAS) {
    const id = db.prepare("INSERT INTO rutas (nombre, tipo, barrio, duracion, costo, trasbordos, estado, actualizada) VALUES (?,?,?,?,?,?,'Activa',date('now','localtime','-3 days'))").run(nombre, tipo, barrio, duracion, costo, trasbordos).lastInsertRowid;
    paradas.forEach((p, i) => db.prepare('INSERT INTO paradas (ruta_id, nombre, minuto) VALUES (?,?,?)').run(id, p, Math.round((i / (paradas.length - 1)) * duracion)));
    horarios.forEach((h) => db.prepare('INSERT INTO horarios (ruta_id, salida) VALUES (?,?)').run(id, h));
  }
  db.prepare("INSERT INTO avisos (ruta_id, titulo, mensaje, vigente_hasta) VALUES (1, 'Cambio de horario', 'El lunes la salida de las 6:20 pasa a las 6:30 por obras en la Av. Boyacá.', date('now','localtime','+10 days'))").run();
  db.prepare("INSERT INTO avisos (ruta_id, titulo, mensaje, vigente_hasta) VALUES (4, 'Nueva salida', 'Desde esta semana hay una salida adicional a las 6:10 desde Portal Américas.', date('now','localtime','+20 days'))").run();
  db.prepare('INSERT INTO favoritas (usuario_id, ruta_id) VALUES (?, 1)').run(laura);
}

module.exports = { initDb };
