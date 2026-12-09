// Pruebas automáticas de la API: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
process.env.DB_FILE = path.join(__dirname, 'test.db');
fs.rmSync(process.env.DB_FILE, { force: true });
const { server } = require('../server');

let base, token, admin;
const call = async (ruta, { method = 'GET', body, tk } = {}) => {
  const r = await fetch(base + ruta, { method, headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: 'Bearer ' + tk } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json() };
};

test.before(() => new Promise((ok) => server.listen(0, () => { base = `http://localhost:${server.address().port}`; ok(); })));
test.after(() => { server.close(); fs.rmSync(process.env.DB_FILE, { force: true }); });

test('HU-01 rechaza correos que no son institucionales', async () => {
  const r = await call('/api/registro', { method: 'POST', body: { nombre: 'Ana', correo: 'ana@gmail.com', clave: '12345678' } });
  assert.strictEqual(r.status, 400); assert.strictEqual(r.data.campo, 'correo');
});
test('HU-01 registra con correo institucional e inicia sesión', async () => {
  const r = await call('/api/registro', { method: 'POST', body: { nombre: 'Ana Ruiz', correo: 'ana@ibero.edu.co', rol: 'Estudiante', clave: 'Clave2026!' } });
  assert.strictEqual(r.status, 201);
  const l = await call('/api/login', { method: 'POST', body: { correo: 'ana@ibero.edu.co', clave: 'Clave2026!' } });
  assert.strictEqual(l.status, 200); token = l.data.token;
});
test('HU-01 no permite correos repetidos ni claves incorrectas', async () => {
  assert.strictEqual((await call('/api/registro', { method: 'POST', body: { nombre: 'Ana', correo: 'ana@ibero.edu.co', clave: 'Clave2026!' } })).status, 409);
  assert.strictEqual((await call('/api/login', { method: 'POST', body: { correo: 'ana@ibero.edu.co', clave: 'otra' } })).status, 401);
});
test('La API exige sesión', async () => { assert.strictEqual((await call('/api/rutas?barrio=Suba&hora=07:00')).status, 401); });
test('HU-03 busca por barrio y hora, ordena y recomienda la salida más tardía que llega a tiempo', async () => {
  const r = await call('/api/rutas?barrio=suba&hora=07:00', { tk: token });
  assert.strictEqual(r.status, 200); assert.ok(r.data.opciones.length >= 2);
  assert.ok(r.data.opciones[0].recomendada);
  for (const o of r.data.opciones) assert.ok(o.llegada <= '07:00');
  const salidas = r.data.opciones.map((o) => o.salida);
  assert.deepStrictEqual(salidas, [...salidas].sort().reverse());
});
test('HU-03 sin resultados sugiere otra hora o barrio', async () => {
  const h = await call('/api/rutas?barrio=Soacha&hora=06:00', { tk: token });
  assert.strictEqual(h.data.opciones.length, 0); assert.strictEqual(h.data.sugerencia.tipo, 'hora');
  const b = await call('/api/rutas?barrio=Bosa&hora=07:00', { tk: token });
  assert.strictEqual(b.data.sugerencia.tipo, 'barrio'); assert.ok(b.data.sugerencia.barrios.includes('Suba'));
});
test('HU-04 el detalle trae paradas, horarios y fecha de actualización', async () => {
  const r = await call('/api/rutas/1', { tk: token });
  assert.strictEqual(r.status, 200); assert.ok(r.data.paradas.length >= 2); assert.ok(r.data.horarios.length >= 1); assert.ok(r.data.actualizada);
});
test('HU-05 guarda y quita favoritas', async () => {
  await call('/api/favoritas/2', { method: 'POST', tk: token });
  assert.ok((await call('/api/favoritas', { tk: token })).data.some((f) => f.id === 2));
  await call('/api/favoritas/2', { method: 'DELETE', tk: token });
  assert.ok(!(await call('/api/favoritas', { tk: token })).data.some((f) => f.id === 2));
});
test('HU-02 solo el administrador gestiona rutas', async () => {
  assert.strictEqual((await call('/api/admin/rutas', { tk: token })).status, 403);
  admin = (await call('/api/login', { method: 'POST', body: { correo: 'admin@ibero.edu.co', clave: 'Admin2026!' } })).data.token;
  assert.strictEqual((await call('/api/admin/rutas', { tk: admin })).status, 200);
});
test('HU-02 crea una ruta válida y rechaza una sin horarios', async () => {
  const mala = await call('/api/admin/rutas', { method: 'POST', tk: admin, body: { nombre: 'X', tipo: 'Bus', barrio: 'Bosa', duracion: 40, horarios: [] } });
  assert.strictEqual(mala.status, 400);
  const ok = await call('/api/admin/rutas', { method: 'POST', tk: admin, body: { nombre: 'Ruta U Bosa', tipo: 'Ruta U', barrio: 'Bosa', duracion: 60, horarios: ['05:45'], paradas: ['Portal Bosa', 'Sede principal'] } });
  assert.strictEqual(ok.status, 201);
  assert.strictEqual((await call('/api/rutas?barrio=Bosa&hora=07:00', { tk: token })).data.opciones.length, 1);
});
test('HU-02 una ruta desactivada no aparece en búsquedas', async () => {
  const id = (await call('/api/admin/rutas', { tk: admin })).data.find((r) => r.nombre === 'Ruta U Bosa').id;
  await call(`/api/admin/rutas/${id}/estado`, { method: 'PATCH', tk: admin });
  assert.strictEqual((await call('/api/rutas?barrio=Bosa&hora=07:00', { tk: token })).data.opciones.length, 0);
});
test('HU-06 los avisos de mis favoritas salen primero', async () => {
  await call('/api/favoritas/1', { method: 'POST', tk: token });
  const r = await call('/api/avisos', { tk: token });
  assert.ok(r.data.length >= 1); assert.strictEqual(r.data[0].mia, 1);
});
test('Reportes cuentan búsquedas reales', async () => {
  const r = await call('/api/admin/reportes', { tk: admin });
  assert.ok(r.data.busquedas >= 5); assert.ok(r.data.sinResultados >= 2);
});
