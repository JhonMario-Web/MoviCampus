// Utilidades compartidas del frontend
const MC = {
  token: () => localStorage.getItem('mc_token'),
  usuario: () => JSON.parse(localStorage.getItem('mc_usuario') || 'null'),

  async api(ruta, opts = {}) {
    const res = await fetch(ruta, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(MC.token() ? { Authorization: 'Bearer ' + MC.token() } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !location.pathname.endsWith('login.html')) { MC.salir(false); return; }
    if (!res.ok) throw Object.assign(new Error(data.error || 'Algo salió mal. Intenta de nuevo.'), { campo: data.campo, status: res.status });
    return data;
  },

  // Protege la página: sin sesión vuelve al login; con rol equivocado, a su inicio.
  proteger(rol) {
    const u = MC.usuario();
    if (!MC.token() || !u) { location.href = 'login.html'; return null; }
    if (rol === 'Admin' && u.rol !== 'Admin') { location.href = 'panel.html'; return null; }
    if (rol === 'Usuario' && u.rol === 'Admin') { location.href = 'admin-rutas.html'; return null; }
    return u;
  },

  async salir(avisar = true) {
    if (avisar) { try { await MC.api('/api/logout', { method: 'POST' }); } catch {} }
    localStorage.removeItem('mc_token'); localStorage.removeItem('mc_usuario');
    location.href = 'login.html';
  },

  esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  hora12(h) { const [a, b] = h.split(':').map(Number); return `${a % 12 || 12}:${String(b).padStart(2, '0')} ${a < 12 ? 'a. m.' : 'p. m.'}`; },
  sumar(h, min) { const [a, b] = h.split(':').map(Number); const t = a * 60 + b + min; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; },
  fecha(iso) { return new Date(iso + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }); },
  pesos: (n) => (n ? '$' + Number(n).toLocaleString('es-CO') : 'Gratis'),

  toast(msg) {
    const t = document.createElement('div'); t.className = 'toast'; t.role = 'status'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2400);
  },

  icon: {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 21h4"/></svg>',
  },

  nav(activo) {
    const items = [['panel.html', 'Buscar', 'search'], ['favoritas.html', 'Favoritas', 'star'], ['avisos.html', 'Avisos', 'bell']];
    return `<nav class="bottom-nav" aria-label="Navegación principal">${items.map(([h, l, i]) => `<a href="${h}" class="${l === activo ? 'active' : ''}" ${l === activo ? 'aria-current="page"' : ''}>${MC.icon[i]}${l}</a>`).join('')}</nav>`;
  },

  tarjetaRuta(r, extra = '') {
    return `<a class="card route" href="detalle.html?id=${r.id}${r.salida ? '&salida=' + r.salida : ''}" ${r.recomendada ? 'style="border:2px solid var(--primary)"' : ''}>
      <div class="route-head"><h3>${MC.esc(r.nombre)}</h3>${extra}</div>
      <div class="route-meta">${r.salida ? `<span>Sale ${MC.hora12(r.salida)}</span>` : ''}<span>${r.duracion} min</span><span>${MC.esc(r.tipo)}</span></div></a>`;
  },

  sidebar(activo) {
    const l = (h, t, k) => `<a href="${h}" class="${activo === k ? 'active' : ''}">${t}</a>`;
    return `<aside class="sidebar"><div class="brand-name">MoviCampus</div>${l('admin-rutas.html', 'Rutas y horarios', 'r')}${l('admin-avisos.html', 'Avisos', 'a')}${l('admin-reportes.html', 'Reportes', 'p')}<a href="#" onclick="MC.salir();return false" style="margin-top:auto">Cerrar sesión</a></aside>`;
  },
};
