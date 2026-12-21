/* QuickLunch · Módulo C · motor de la presentación (reutilizado de la presentación de Óptica Amaru del mismo autor)
   - Escenario de 1920×1080 escalado a la ventana.
   - Cada escena tiene pasos; cada paso es una función que anima pantallas reales del sistema
     (HTML generado por Django con datos ficticios) cargadas en iframes locales.
   - Retroceder o saltar reconstruye el estado ejecutando los pasos sin animación. */
(() => {
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const norm = t => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();
const PARAMS = new URLSearchParams(location.search);
const CAPTURA = PARAMS.has('captura');
const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches || CAPTURA;
const escenario = $('#escenario');
const P = window.PANTALLAS || {};
const REF = window.DEMO_REFS || {};

const BLOQUES = ['Introducción', 'Análisis', 'Diseño', 'Implementación', 'Pruebas', 'Mantenimiento', 'Cierre'];

/* ================================================================ estado global */
const E = {
  actual: -1, paso: 0, ocupado: false, saltar: false, cola: null,
  explorando: false, general: false, notas: false, inicioReloj: null,
};

/* ================================================================ ajuste a pantalla */
function ajustar() {
  const k = Math.min(innerWidth / 1920, innerHeight / 1080);
  escenario.style.transform = `translate(-50%,-50%) scale(${k})`;
  E.escala = k;
}
addEventListener('resize', ajustar);
ajustar();

/* ================================================================ búsqueda dentro de una pantalla
   '#id' / '.clase'      → querySelector
   '@texto'              → el elemento más interno visible que contiene el texto
   'css@texto'           → primer elemento css visible cuyo texto contiene el texto
   '...^contenedor'      → sube al ancestro que coincide con el selector */
function visible(e) { return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; }
function buscar(doc, sel) {
  if (!doc) return null;
  if (sel && sel.nodeType === 1) return sel;
  if (sel.includes('||')) { for (const alt of sel.split('||')) { const r = buscar(doc, alt.trim()); if (r) return r; } return null; }
  if (sel.includes('>>')) { const [a, b] = sel.split('>>'); const cont = buscar(doc, a.trim()); return cont ? buscar(cont, b.trim()) : null; }
  let sube = null;
  if (sel.includes('^')) { [sel, sube] = sel.split('^'); }
  let el = null;
  if (sel.includes('@')) {
    const i = sel.indexOf('@'); const css = sel.slice(0, i); const txt = norm(sel.slice(i + 1));
    const cand = $$(css || (doc.nodeType === 9 ? 'body *' : '*'), doc).filter(e => norm(e.textContent).includes(txt) && visible(e));
    el = css ? cand[0] : (cand.filter(e => !cand.some(o => o !== e && e.contains(o)))[0] || cand[0]);
  } else {
    try { el = $$(sel, doc).find(visible) || doc.querySelector(sel); } catch (_) { el = null; }
  }
  if (el && sube) { try { el = el.closest(sube) || el; } catch (_) { /* selector inválido */ } }
  return el;
}

/* ================================================================ Marco: navegador / teléfono con pantallas reales */
class Marco {
  constructor(fig, opciones = {}) {
    this.fig = fig;
    this.claves = (fig.dataset.pantallas || '').split(',').filter(Boolean);
    this.ancho = +(fig.dataset.ancho || 1440);
    this.interactivo = !!opciones.interactivo;
    fig.innerHTML = `<div class="barra"><i></i><i></i><i></i><span class="url"></span><span class="chip-demo">Datos ficticios</span></div>
      <div class="ventana"><div class="lienzo"></div><div class="capa-mover"></div><div class="visor"></div>
      <svg class="cursor" viewBox="0 0 24 24"><use href="#i-cursor"/></svg></div>`;
    this.ventana = $('.ventana', fig); this.lienzo = $('.lienzo', fig);
    this.visorEl = $('.visor', fig); this.cursorEl = $('.cursor', fig); this.url = $('.url', fig);
    this.frames = {}; this.promesas = {}; this.sucios = new Set();
    this.actual = null; this.cam = { x: 0, y: 0, s: 1 };
  }
  get Vw() { return this.ventana.clientWidth; }
  get Vh() { return this.ventana.clientHeight; }
  s0() { return this.Vw / this.ancho; }
  doc(k = this.actual) { const f = this.frames[k]; return f && f.contentDocument; }
  win(k = this.actual) { const f = this.frames[k]; return f && f.contentWindow; }

  /* crea (o recarga) el iframe de una pantalla */
  cargar(k, recargar = false) {
    if (!P[k]) { console.warn('Pantalla inexistente', k); return Promise.resolve(); }
    if (this.promesas[k] && !recargar) return this.promesas[k];
    let f = this.frames[k];
    if (!f) {
      f = document.createElement('iframe');
      f.className = 'pantalla'; f.tabIndex = -1; f.title = 'Pantalla del sistema: ' + k;
      f.setAttribute('aria-hidden', 'true');
      f.style.width = this.ancho + 'px';
      this.lienzo.appendChild(f); this.frames[k] = f;
    }
    f.style.height = Math.ceil((this.Vh || 800) / (this.s0() || 1)) + 'px';
    this.promesas[k] = new Promise(res => {
      f.onload = () => { this.preparar(f).then(res); };
      f.srcdoc = P[k].html;
    });
    this.sucios.delete(k);
    return this.promesas[k];
  }
  async preparar(f) {
    const d = f.contentDocument, w = f.contentWindow;
    if (!d) return;
    const st = d.createElement('style');
    st.textContent = `.demo-foco{outline:none!important;border-color:#ea580c!important;box-shadow:0 0 0 .25rem rgba(234,88,12,.22)!important}
      html{scroll-behavior:auto!important}*{caret-color:transparent}`;
    d.head.appendChild(st);
    // la copia de demostración no navega ni envía formularios
    d.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (a && !a.getAttribute('href').startsWith('#') && !a.hasAttribute('data-bs-toggle')) {
        e.preventDefault(); if (this.interactivo) aviso('En la copia local los enlaces no navegan. Usa «Sistema en línea» para la versión real.');
      }
    }, true);
    d.addEventListener('submit', e => { e.preventDefault(); if (this.interactivo) aviso('Copia de demostración: el formulario no se envía.'); }, true);
    // las teclas de la presentación siguen funcionando aunque el foco quede dentro de la pantalla
    d.addEventListener('keydown', e => { if (!this.interactivo || e.key === 'Escape') teclado(e); });
    // la firma usa setPointerCapture; con eventos simulados no hay puntero real que capturar
    try {
      const orig = w.Element.prototype.setPointerCapture;
      w.Element.prototype.setPointerCapture = function (id) { try { orig.call(this, id); } catch (_) { /* simulado */ } };
    } catch (_) { /* nada */ }
    try { await Promise.race([d.fonts.ready, sleep(1500)]); } catch (_) { /* nada */ }
    await Promise.all($$('img', d).map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 1500); })));
    this.medir(f);
    setTimeout(() => this.medir(f), 400);
  }
  medir(f) {
    const d = f.contentDocument; if (!d || !d.documentElement) return;
    const min = Math.ceil(this.Vh / this.s0());
    const h = Math.max(min, d.documentElement.scrollHeight, d.body ? d.body.scrollHeight : 0);
    f.style.height = h + 'px';
  }
  async mostrar(k, o = {}) {
    await this.cargar(k);
    const f = this.frames[k];
    Object.values(this.frames).forEach(x => x.classList.toggle('visible', x === f));
    if (o.instantaneo) { f.style.transition = 'none'; requestAnimationFrame(() => (f.style.transition = '')); }
    this.actual = k;
    const info = P[k] || {};
    this.url.textContent = info.terminal ? info.ruta : ('127.0.0.1:8000' + acortar(info.ruta || '/'));
    this.ocultarVisor(); this.quitarAnotaciones();
    if (!o.mantenerCamara) this.general(0);
  }
  /* cámara */
  aplicar(c, ms) {
    this.cam = c;
    this.lienzo.style.transition = ms ? `transform ${ms}ms cubic-bezier(.65,0,.35,1)` : 'none';
    this.lienzo.style.transform = `translate(${-c.x * c.s}px,${-c.y * c.s}px) scale(${c.s})`;
  }
  docH() { const f = this.frames[this.actual]; return f ? parseFloat(f.style.height) : this.Vh / this.s0(); }
  general(ms = 900) { this.aplicar({ x: 0, y: 0, s: this.s0() }, ms); }
  rect(sel) {
    if (sel && typeof sel === 'object' && 'w' in sel && 'x' in sel) return sel;
    if (typeof sel === 'string' && sel.startsWith('rango:')) {
      const [a, b] = sel.slice(6).split('~~').map(x => buscar(this.doc(), x.trim()));
      if (!a || !b) { console.warn('Rango no encontrado:', sel, 'en', this.actual); return null; }
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const x = Math.min(ra.left, rb.left), y = Math.min(ra.top, rb.top);
      const r2 = Math.max(ra.right, rb.right, x + 700), b2 = Math.max(ra.bottom, rb.bottom);
      return { x, y, w: r2 - x, h: b2 - y, el: a };
    }
    const el = buscar(this.doc(), sel);
    if (!el) { console.warn('No encontrado:', sel, 'en', this.actual); return null; }
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, el };
  }
  destino(r, o = {}) {
    const m = o.margen ?? 36, s0 = this.s0();
    let s = o.zoom ? s0 * o.zoom : Math.min(this.Vw / (r.w + 2 * m), this.Vh / (r.h + 2 * m));
    s = clamp(s, o.min ?? s0, o.max ?? s0 * 2.3);
    const vw = this.Vw / s, vh = this.Vh / s;
    let x = r.x + r.w / 2 - vw / 2;
    let y = o.arriba ? r.y - m : r.y + r.h / 2 - vh / 2;
    x = clamp(x, 0, Math.max(0, this.ancho - vw));
    y = clamp(y, 0, Math.max(0, this.docH() - vh));
    return { x, y, s };
  }
  enfocar(sel, o = {}, rapido = false) {
    const r = this.rect(sel); if (!r) return null;
    const c = this.destino(r, o);
    this.aplicar(c, rapido ? 0 : (o.ms ?? 1100));
    if (o.visor !== false) this.visor(r, c, o.pad, rapido); else this.ocultarVisor();
    return r;
  }
  visor(r, c = this.cam, pad = 10, rapido = false) {
    const v = this.visorEl;
    if (rapido) v.style.transition = 'none';
    Object.assign(v.style, {
      left: ((r.x - c.x) * c.s - pad) + 'px', top: ((r.y - c.y) * c.s - pad) + 'px',
      width: (r.w * c.s + 2 * pad) + 'px', height: (r.h * c.s + 2 * pad) + 'px',
    });
    v.classList.add('on');
    if (rapido) requestAnimationFrame(() => (v.style.transition = ''));
  }
  ocultarVisor() { this.visorEl.classList.remove('on'); this.cursorEl.classList.remove('on'); }
  puntoEnVentana(r, fx = .5, fy = .5) { const c = this.cam; return { x: (r.x + r.w * fx - c.x) * c.s, y: (r.y + r.h * fy - c.y) * c.s }; }
  moverCursor(r, fx = .55, fy = .6) {
    const p = this.puntoEnVentana(r, fx, fy);
    Object.assign(this.cursorEl.style, { left: p.x + 'px', top: p.y + 'px' });
    this.cursorEl.classList.add('on');
    return p;
  }
  onda(p) {
    const o = document.createElement('div'); o.className = 'onda';
    o.style.left = p.x + 'px'; o.style.top = p.y + 'px';
    this.ventana.appendChild(o); setTimeout(() => o.remove(), 700);
  }
  anotar(sel, html, lado = 'derecha', rapido = false) {
    const r = this.rect(sel); if (!r) return;
    const c = this.cam;
    const a = document.createElement('div'); a.className = 'anotacion'; a.innerHTML = html;
    this.ventana.appendChild(a);
    const L = (r.x - c.x) * c.s, T = (r.y - c.y) * c.s, W = r.w * c.s, H = r.h * c.s;
    const aw = Math.min(420, a.offsetWidth), ah = a.offsetHeight;
    let x, y;
    if (lado === 'derecha') { x = L + W + 26; y = T + H / 2 - ah / 2; }
    else if (lado === 'izquierda') { x = L - aw - 26; y = T + H / 2 - ah / 2; }
    else if (lado === 'abajo') { x = L + W / 2 - aw / 2; y = T + H + 22; }
    else { x = L + W / 2 - aw / 2; y = T - ah - 22; }
    x = clamp(x, 16, this.Vw - aw - 16); y = clamp(y, 16, this.Vh - ah - 16);
    a.style.left = x + 'px'; a.style.top = y + 'px';
    if (rapido) a.style.transition = 'none';
    requestAnimationFrame(() => a.classList.add('on'));
  }
  quitarAnotaciones() { $$('.anotacion', this.ventana).forEach(a => a.remove()); }
  async reiniciar() {
    this.ocultarVisor(); this.quitarAnotaciones();
    const recargas = [...this.sucios].map(k => this.cargar(k, true));
    await Promise.all(recargas);
    if (this.claves[0]) await this.mostrar(this.claves[0], { instantaneo: true });
  }
}
function acortar(ruta) { return ruta.replace(/[A-Za-z0-9_\-]{30,}/g, m => m.slice(0, 8) + '…'); }

/* ================================================================ contexto de un paso */
class Ctx {
  constructor(esc, rapido) { this.esc = esc; this.rapidoBase = rapido; }
  get r() { return this.rapidoBase || E.saltar || reducido(); }
  m(n) { return this.esc.marcos[n]; }
  async esperar(ms) { if (this.r) return; const fin = performance.now() + ms; while (performance.now() < fin) { if (E.saltar) return; await sleep(Math.min(40, fin - performance.now())); } }
  on(sel, cls = 'on') { $$(sel, this.esc.el).forEach(e => e.classList.add(cls)); }
  off(sel, cls = 'on') { $$(sel, this.esc.el).forEach(e => e.classList.remove(cls)); }
  lista(nombre, i) {
    $$(`[data-lista="${nombre}"] li`, this.esc.el).forEach((li, j) => {
      li.classList.toggle('hecho', j < i); li.classList.toggle('actual', j === i);
    });
  }
  marcarItems(sel, i, todos = false) {
    $$(sel, this.esc.el).forEach((li, j) => { li.classList.toggle('hecho', todos || j < i); li.classList.toggle('actual', !todos && j === i); });
  }
  async ver(marco, k) { await this.m(marco).mostrar(k, { instantaneo: this.r }); if (!this.r) await this.esperar(350); }
  async enfocar(marco, sel, o = {}) { const r = this.m(marco).enfocar(sel, o, this.r); await this.esperar(o.espera ?? 1150); return r; }
  general(marco) { this.m(marco).ocultarVisor(); this.m(marco).general(this.r ? 0 : 900); return this.esperar(900); }
  anotar(marco, sel, html, lado) { this.m(marco).anotar(sel, html, lado, this.r); return this.esperar(300); }
  async clic(marco, sel, o = {}) {
    const M = this.m(marco), r = M.rect(sel); if (!r) return;
    if (o.enfocar !== false) { M.enfocar(r, o, this.r); await this.esperar(o.esperaFoco ?? 900); }
    if (!this.r) { const p = M.moverCursor(r); await this.esperar(750); M.onda(p); await this.esperar(200); }
    if (o.disparar !== false) { r.el.click(); M.sucios.add(M.actual); }
    await this.esperar(350);
  }
  async escribir(marco, sel, texto, o = {}) {
    const M = this.m(marco), r = M.rect(sel); if (!r) return;
    if (o.enfocar !== false) { M.enfocar(r, o, this.r); await this.esperar(o.esperaFoco ?? 850); }
    const el = r.el, w = M.win();
    el.classList.add('demo-foco'); M.sucios.add(M.actual);
    const disparar = () => el.dispatchEvent(new w.Event('input', { bubbles: true }));
    el.value = '';
    if (this.r) { el.value = texto; disparar(); }
    else for (const ch of texto) {
      if (E.saltar) { el.value = texto; disparar(); break; }
      el.value += ch; disparar(); await sleep(o.vel ?? 55);
    }
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
    if (o.blur !== false) { el.dispatchEvent(new w.FocusEvent('blur')); }
    if (!o.mantenerFoco) setTimeout(() => el.classList.remove('demo-foco'), this.r ? 0 : 600);
    await this.esperar(250);
  }
  valor(marco, sel, v) {
    const M = this.m(marco), el = buscar(M.doc(), sel); if (!el) return;
    el.value = v; el.dispatchEvent(new (M.win().Event)('change', { bubbles: true })); el.dispatchEvent(new (M.win().Event)('input', { bubbles: true }));
    M.sucios.add(M.actual);
  }
  marcar(marco, sel, estado = true) {
    const M = this.m(marco), el = buscar(M.doc(), sel); if (!el) return;
    if (el.checked !== estado) el.click();
    M.sucios.add(M.actual);
  }
  archivo(marco, sel, nombre) {
    const M = this.m(marco), el = buscar(M.doc(), sel), w = M.win(); if (!el) return;
    try {
      const dt = new w.DataTransfer();
      dt.items.add(new w.File([new Uint8Array([137, 80, 78, 71])], nombre, { type: 'image/png' }));
      el.files = dt.files; el.dispatchEvent(new w.Event('change', { bubbles: true }));
    } catch (_) { /* navegadores sin DataTransfer */ }
    M.sucios.add(M.actual);
  }
  async firmar(marco, sel, semilla = 1) {
    const M = this.m(marco), r = M.rect(sel); if (!r) return;
    const w = M.win(), el = r.el;
    const puntos = trazoFirma(semilla);
    const ev = (tipo, p) => el.dispatchEvent(new w.PointerEvent(tipo, {
      bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: tipo === 'pointerup' ? 0 : 1,
      clientX: r.x + p[0] * r.w, clientY: r.y + p[1] * r.h,
    }));
    M.sucios.add(M.actual);
    for (const trazo of puntos) {
      ev('pointerdown', trazo[0]);
      for (let i = 1; i < trazo.length; i++) {
        ev('pointermove', trazo[i]);
        if (!this.r && i % 3 === 0) {
          const q = M.puntoEnVentana(r, trazo[i][0], trazo[i][1]);
          Object.assign(M.cursorEl.style, { transition: 'none', left: q.x + 'px', top: q.y + 'px' });
          M.cursorEl.classList.add('on');
          await sleep(14);
        }
      }
      ev('pointerup', trazo[trazo.length - 1]);
    }
    M.cursorEl.style.transition = '';
    await this.esperar(300);
  }
  riel(cfg) { aplicarRiel(cfg); }
}

/* firma ficticia: dos trazos en coordenadas relativas al lienzo */
function trazoFirma(sem = 1) {
  const t1 = [], t2 = [];
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    t1.push([.10 + t * .62, .55 - .22 * Math.sin(t * 8.5 + sem) * (1 - t * .35) - .09 * Math.sin(t * 21 + sem * 2)]);
  }
  for (let i = 0; i <= 24; i++) { const t = i / 24; t2.push([.16 + t * .66, .78 - .03 * t]); }
  return [t1, t2];
}

/* ================================================================ riel del recorrido */
const RIEL = $('#riel');
function aplicarRiel(cfg) {
  if (!cfg) { RIEL.classList.remove('on'); return; }
  RIEL.classList.add('on');
  RIEL.classList.toggle('oscuro', !!cfg.oscuro);
  RIEL.classList.toggle('neutro', !!cfg.neutro);
  RIEL.style.setProperty('--rc', cfg.color || 'var(--azul)');
  const nodos = $$('.nodo', RIEL);
  const act = new Set(cfg.activos || []);
  nodos.forEach((n, i) => {
    const k = n.dataset.k;
    n.classList.toggle('act', act.has(k));
    const sig = nodos[i + 1];
    n.classList.toggle('sig', act.has(k) && sig && act.has(sig.dataset.k));
    $('small', n).textContent = (cfg.variantes && cfg.variantes[k]) || '';
  });
}
const C_PART = 'var(--azul)', C_CONV = 'var(--verde)', C_EMP = 'var(--naranja)', C_GES = 'var(--azul-o)';

/* ================================================================ ESCENAS */
const ESCENAS = [
/* 1 */ {
  id: 'portada', b: 0, t: 'Portada', dur: 25, oscuro: true,
  notas: ['Expone: ambos. Francine saluda al profesor y presenta al equipo (nombre de cada uno).', 'Javier, en una frase: «El Módulo C muestra a Cocina los pedidos confirmados del día, suma las porciones por producto y controla la preparación con historial».', 'Anunciar el orden: cinco etapas, pruebas, defectos, mejora, conclusiones y después la demostración en vivo.'],
  pasos: [async c => { c.on('[data-entra]'); }],
},
/* 2 */ {
  id: 'partida', b: 0, t: 'Punto de partida: EV3', dur: 60,
  notas: ['Expone: Francine.', 'El problema: sin consulta por fecha ni total confiable, Cocina revisa pedido por pedido y suma a mano.', 'En EV3 sacamos 62,5 de 70. Lo más bajo fue documentación (1,25 de 5) y arquitectura, seguridad y calidad (11,25 de 15).', 'Paso 2: cada observación del docente tiene una respuesta y una prueba que la comprueba. Nombrar dos o tres, no leerlas todas.'],
  pasos: [
    async c => { c.on('[data-entra]'); await c.esperar(400); c.on('#nota-ev3'); },
    async c => { c.on('[data-entra]'); c.on('#nota-ev3'); for (const o of $$('[data-obs]', c.esc.el)) { o.classList.add('on'); await c.esperar(180); } },
  ],
},
/* 3 */ {
  id: 'analisis', b: 1, t: 'Análisis: actores y acceso', dur: 75,
  notas: ['Expone: Francine (ella hizo el inicio de sesión y el registro de eventos).', 'Objetivo: que Cocina consulte los confirmados por fecha, sume porciones y controle la preparación dejando registro.', '8 requisitos funcionales y 5 no funcionales, cada uno con criterio de aceptación verificable.', 'Recorrer los cuatro actores en la pantalla real: 302 al login, clave incorrecta, 403 al Trabajador, 200 a Cocina.', 'Frase clave: «La protección no depende de ocultar botones: la vista y el servicio vuelven a comprobar el grupo».', 'Al final, el alcance: el módulo no crea ni cancela pedidos; eso es del módulo B.'],
  explorar: ['login', 'login_error', 'denegado', 'panel'],
  pasos: [
    async c => { c.lista('an', 0); await c.enfocar('an', '.auth-card', { margen: 90, max: 1.7 }); await c.anotar('an', '.auth-card', '<b>Visitante sin sesión:</b> al pedir <span class="mono">/cocina/</span> el servidor responde 302 y lo trae aquí.', 'derecha'); },
    async c => {
      c.lista('an', 1); c.m('an').quitarAnotaciones();
      await c.escribir('an', '#id_username', 'cocina_demo1', { margen: 90, max: 1.7, vel: 45 });
      await c.escribir('an', '#id_password', 'clave-incorrecta', { enfocar: false, vel: 30 });
      await c.clic('an', 'button@Entrar', { enfocar: false, disparar: false });
      await c.ver('an', 'login_error');
      await c.enfocar('an', '.alert-message', { margen: 70, max: 1.9 });
    },
    async c => { c.lista('an', 2); await c.ver('an', 'denegado'); await c.enfocar('an', '.auth-card', { margen: 60, max: 1.6 }); await c.anotar('an', '.alert-message', '<b>HTTP 403:</b> tiene sesión, pero no pertenece al grupo Cocina (SEG-01).', 'derecha'); },
    async c => { c.lista('an', 3); c.m('an').quitarAnotaciones(); await c.ver('an', 'panel'); await c.esperar(500); await c.enfocar('an', '.stats-grid', { margen: 30 }); c.on('[data-nota]'); },
  ],
},
/* 4 */ {
  id: 'diseno', b: 2, t: 'Diseño: decisiones y estructura', dur: 80,
  notas: ['Expone: Javier (estructura y modelos).', 'Casos de uso: el Personal de Cocina usa todas las funciones; el Trabajador y el Visitante solo intentan entrar y reciben 403 o 302. Cambiar estado incluye registrar el cambio; retroceder exige justificar.', 'Paso 2, arquitectura: Django con plantillas HTML. Django trae login, grupos, ORM, migraciones y CSRF; las pantallas son listados y formularios, así que no hacía falta React ni una API.', 'Paso 3, modelo entidad-relación: MariaDB frente a SQLite, por el bloqueo de fila que usa la prueba de concurrencia. Las tablas de auditoría no se pueden editar ni borrar.', 'Paso 4, clases: services concentra las reglas; las vistas solo reciben la solicitud y muestran el resultado.', 'Paso 5, secuencia: el grupo se revisa en la vista y en el servicio, y todo se guarda en una transacción.', 'Si el profesor pide ver un detalle, hacer clic en el diagrama para ampliarlo.'],
  pasos: [0, 1, 2, 3, 4].map(n => async c => diagrama(c, n)),
},
/* 5b */ {
  id: 'actividades', b: 2, t: 'Diseño: diagramas de actividad', dur: 90,
  notas: ['Expone: Francine.', 'Un diagrama de actividad por cada caso de uso principal. Todos parten con las mismas dos preguntas: sesión iniciada (si no, 302 al login) y grupo Cocina (si no, 403).', 'Iniciar sesión: si la clave es incorrecta vuelve a pedirla y no registra nada; si es correcta crea la sesión y registra «Inicio de sesión» en Historial.', 'Consultar pedidos: si la fecha viene mal escrita usa la de hoy y avisa; los cancelados no aparecen; el filtro de estado es opcional.', 'Cambio de estado: es el flujo más largo. Cada rechazo hace rollback y muestra un mensaje; solo el camino completo llega al COMMIT.', 'Consolidado: suma solo confirmados. Historial: si el pedido no existe, avisa y vuelve a la lista. Bitácora: muestra los 50 movimientos más recientes, con filtro de fecha opcional.'],
  pasos: [0, 1, 2, 3, 4, 5].map(n => async c => { c.lista('ac', n); verDiag(c, '#diag-act', ACTS, n); if (n === 5) c.on('[data-nota]'); await c.esperar(300); }),
},
/* 5 */ {
  id: 'flujo', b: 3, t: 'Implementación: flujo válido', dur: 75,
  notas: ['Expone: Francine (formulario de retroceso y campo de fecha).', 'Pantalla real con datos demo del 20-12-2026: tres pedidos confirmados de Pollo con arroz.', 'Al pulsar «Iniciar preparación» el navegador envía un POST con token CSRF; la vista verifica el rol y llama al servicio.', 'Mensaje verde y contadores actualizados: el cambio quedó guardado.', 'En el historial del pedido: estado anterior, nuevo, responsable, fecha y justificación. Esos registros no se pueden editar ni borrar.'],
  explorar: ['panel', 'avance', 'historial_pedido', 'filtro', 'manana', 'vacio', 'bitacora'],
  pasos: [
    async c => { c.lista('fv', 0); await c.enfocar('fv', '.filter-panel', { margen: 24, max: 1.6, espera: 1100 }); await c.enfocar('fv', '.table-panel', { margen: 20 }); },
    async c => { c.lista('fv', 1); await c.clic('fv', 'tr@Valentina >> button@Iniciar preparación', { margen: 40, max: 1.8, disparar: false }); },
    async c => { c.lista('fv', 2); await c.ver('fv', 'avance'); await c.enfocar('fv', '.alert-message', { margen: 40, max: 1.8, espera: 1300 }); await c.enfocar('fv', 'tr@Valentina', { margen: 30, max: 1.7 }); },
    async c => { c.lista('fv', 3); await c.ver('fv', 'historial_pedido'); await c.enfocar('fv', 'section.table-panel@Transiciones registradas', { margen: 24 }); c.on('[data-nota]'); },
  ],
},
/* 6 */ {
  id: 'reglas', b: 3, t: 'Implementación: reglas, nube y marco jurídico', dur: 110,
  notas: ['Expone: Javier (servicios, reglas y control de acceso).', 'Paso 1: la pantalla solo ofrece el siguiente paso, pero alguien puede manipular el formulario. Si envía «preparado» desde «pendiente», el servidor lo rechaza (FN-04).', 'Paso 2 y 3: retroceder exige un motivo con texto; solo espacios no sirve (UT-03, FN-05).', 'Paso 4: la regla está en validar_transicion(), una función pura que no toca la base de datos.', 'Paso 5: cambiar_estado_pedido() vuelve a verificar el rol, bloquea la fila con select_for_update y guarda todo en una transacción.', 'Riesgos OWASP 2025 cubiertos: A01 control de acceso y A05 inyección. Ley 21.459: nadie excede su autorización y todo queda trazado. No decir que «cumplimos la ley»: son controles alineados.', 'Paso 6 (observación de EV3): hoy funciona solo en local. IaaS sería una máquina virtual con Django y MariaDB; PaaS, publicarla en una plataforma administrada; SaaS, usar QuickLunch desde el navegador. Para publicarlo faltan HTTPS, respaldos y monitoreo.', 'Con datos reales: Constitución art. 19 N.º 4, Ley 19.628 (vigente) y Ley 21.719, que rige desde el 15-10-2027 por la Ley 21.855. La bitácora guarda solo usuario, acción y fecha, nunca la clave.'],
  explorar: ['salto', 'sin_motivo', 'con_motivo', 'codigo_servicio', 'bitacora'],
  pasos: [
    async c => {
      c.lista('rg', 0);
      await c.enfocar('rg', 'tr@Matías', { margen: 40, max: 1.7, espera: 900 });
      await c.anotar('rg', 'tr@Matías', '<b>Formulario manipulado:</b> se envía <span class="mono">estado=preparado</span> desde «pendiente».', 'abajo');
      await c.esperar(1200); c.m('rg').quitarAnotaciones();
      await c.ver('rg', 'salto'); await c.enfocar('rg', '.alert-message', { margen: 40, max: 1.9 });
    },
    async c => {
      c.lista('rg', 1);
      await c.ver('rg', 'avance');
      await c.escribir('rg', 'tr@Valentina >> .retroceso-input', '   ', { margen: 50, max: 1.8 });
      await c.clic('rg', 'tr@Valentina >> button@Volver a pendiente', { enfocar: false, disparar: false });
      await c.ver('rg', 'sin_motivo'); await c.enfocar('rg', '.alert-message', { margen: 40, max: 1.9 });
    },
    async c => {
      c.lista('rg', 2);
      await c.escribir('rg', 'tr@Valentina >> .retroceso-input', 'Falta guarnición', { margen: 50, max: 1.8, vel: 50 });
      await c.clic('rg', 'tr@Valentina >> button@Volver a pendiente', { enfocar: false, disparar: false });
      await c.ver('rg', 'con_motivo'); await c.enfocar('rg', '.alert-message', { margen: 40, max: 1.9 });
    },
    async c => { c.lista('rg', 3); await c.ver('rg', 'codigo_servicio'); await c.enfocar('rg', 'rango:#L-101~~#L-111', { margen: 30, max: 1.6 }); },
    async c => { c.lista('rg', 4); c.off('[data-legal]'); await c.enfocar('rg', 'rango:#L-134~~#L-163', { margen: 24 }); c.on('[data-nota]'); },
    async c => {
      c.lista('rg', 5); c.off('[data-nota]'); c.on('[data-legal]');
      await c.ver('rg', 'bitacora'); await c.enfocar('rg', 'section@Bitácora general', { margen: 24, max: 1.5 });
      await c.anotar('rg', 'section@Bitácora general', '<b>Datos mínimos:</b> usuario, acción y fecha. La clave nunca se registra (IN-03).', 'arriba');
    },
  ],
},
/* 7 */ {
  id: 'pruebas', b: 4, t: 'Pruebas', dur: 75,
  notas: ['Expone: Francine (comprobaciones manuales, evidencias e indicadores).', 'Salida real de la suite final contra MariaDB 10.11, guardada en evidencias/.', '23 casos diseñados: 20 automatizados en tests.py y 3 manuales (instalación nueva, SQL de RN01 y triple cálculo del consolidado). Superan el mínimo de 15 de la pauta.', 'Destacar IN-04 (lo pidió el docente): dos hilos aplican el mismo cambio a la vez; select_for_update bloquea la fila del pedido, uno se guarda, el otro recibe el rechazo y queda un solo movimiento. Por eso se necesita MariaDB y no SQLite.', 'Interpretación honesta: 100 % significa que se cumplen los escenarios definidos, no que no existan defectos. La cobertura mide requisitos (32 de 34), no líneas de código.'],
  explorar: ['test_final', 'codigo_pruebas'],
  pasos: [
    async c => { c.lista('pr', 0); await c.enfocar('pr', 'rango:.l@test_avance_de_un_paso~~.l@test_salto_repeticion', { margen: 24, max: 1.5 }); },
    async c => {
      c.lista('pr', 1); await c.enfocar('pr', 'rango:.l@test_un_fallo_al_guardar~~.l@test_dos_usuarios', { margen: 30, max: 1.5 });
      await c.anotar('pr', '.l@test_dos_usuarios', '<b>IN-04, concurrencia:</b> dos hilos envían el mismo cambio a la vez. <span class="mono">select_for_update</span> bloquea la fila: uno se guarda y el otro se rechaza. Queda 1 movimiento.', 'arriba');
    },
    async c => { c.m('pr').quitarAnotaciones(); c.lista('pr', 2); await c.enfocar('pr', 'rango:.l@test_acceso_segun~~.l@Cocina puede entrar', { margen: 40, max: 1.5 }); },
    async c => { c.lista('pr', 3); await c.enfocar('pr', 'rango:.l@test_carga_demo_agrega~~.l@test_carga_demo_se_detiene', { margen: 20 }); },
    async c => { c.lista('pr', 4); await c.enfocar('pr', 'rango:.l@Ran 20 tests~~.l@Destroying test database', { margen: 50, max: 1.9 }); c.on('[data-nota]'); },
  ],
},
/* 8 */ {
  id: 'consolidado', b: 4, t: 'Evidencia: consolidado y RN01', dur: 60,
  notas: ['Expone: Javier (datos de prueba).', 'Es el caso que pidió el docente: tres pedidos de 2 porciones y uno cancelado de 5.', 'El consolidado suma solo confirmados: 6, no 11. El cancelado sigue guardado (RN04), solo no se cuenta.', 'El 6 se comprobó tres veces: a mano, con SQL y en la pantalla del sistema.', 'RN01: en los datos demo, ningún trabajador tiene dos pedidos activos en una fecha. En pedidos reales la regla le corresponde al módulo B.'],
  explorar: ['consolidado', 'sql'],
  pasos: [
    async c => { await c.enfocar('co', '.stats-grid', { margen: 24, espera: 900 }); c.on('#suma'); },
    async c => { c.on('#suma'); await c.enfocar('co', 'article.stat-card@Total de porciones', { margen: 40, max: 2 }); await c.enfocar('co', 'section.table-panel@Productos y cantidades', { margen: 24, max: 1.6 }); },
    async c => { c.on('#suma'); await c.ver('co', 'sql'); await c.enfocar('co', 'rango:.l@Detalle del primer día~~.l@Consolidado del sistema', { margen: 24, max: 1.5 }); c.on('#tres'); },
    async c => { c.on('#suma'); c.on('#tres'); await c.enfocar('co', 'rango:.l@Recuento de pedidos activos~~.l@(0 filas)', { margen: 20 }); c.on('[data-nota]'); },
  ],
},
/* 9 */ {
  id: 'defectos', b: 5, t: 'Mantenimiento: defectos', dur: 75,
  notas: ['Expone: Francine (coordinación y evidencias).', 'Cinco defectos: dos vienen de EV3 (observaciones del docente) y tres los encontramos nosotros.', 'DEF-03 es el mejor ejemplo: lo destapó una prueba automatizada. La revisión inicial falló con NameError en la opción --reiniciar.', 'Tras importar Historial y EstadoPreparacion, la misma prueba aprueba en la suite final.', 'Cada defecto tiene severidad, causa raíz, archivo, solución y prueba de confirmación. No quedan críticos ni altos abiertos.'],
  explorar: ['test_inicial', 'test_final'],
  pasos: [
    async c => { marcarDef(c, [0, 1]); await c.enfocar('df', 'rango:.l@Found 14 test~~.l@Creating test database', { margen: 30, max: 1.4 }); },
    async c => { marcarDef(c, [2]); await c.enfocar('df', 'rango:.l@ERROR: test_carga~~.l@FAILED (errors=1)', { margen: 20 }); await c.anotar('df', '.l@NameError', '<b>DEF-03:</b> faltaba importar <span class="mono">Historial</span> en cargar_datos_demo.py.', 'arriba'); },
    async c => { marcarDef(c, [2]); c.m('df').quitarAnotaciones(); await c.ver('df', 'test_final'); await c.enfocar('df', 'rango:.l@test_carga_demo_puede_reiniciar~~.l@test_carga_demo_se_detiene', { margen: 24, max: 1.4 }); },
    async c => { marcarDef(c, [3, 4]); await c.enfocar('df', 'rango:.l@Ran 20 tests~~.l@Destroying test database', { margen: 50, max: 1.9 }); c.on('[data-nota]'); },
  ],
},
/* 10 */ {
  id: 'mejora', b: 5, t: 'Mantenimiento: mejora verificada', dur: 55,
  notas: ['Expone: Javier.', 'Antes: la regla de transición estaba dentro de cambiar_estado_pedido(), junto a la transacción, y solo se podía probar con base de datos.', 'Después: validar_transicion() es una función pura; las pruebas UT-01 a UT-03 corren sin base de datos y el servicio la reutiliza con los mismos mensajes.', 'Medidas: de 0 a 3 unitarias sin base, de 1 a 5 casos inválidos, de 14 a 20 automatizadas y concurrencia aprobada por primera vez en MariaDB.'],
  explorar: ['codigo_servicio', 'codigo_pruebas'],
  pasos: [
    async c => { antesDespues(c, 'a'); await c.enfocar('mj', 'rango:#L-115~~#L-163', { margen: 20 }); },
    async c => { antesDespues(c, 'd'); await c.enfocar('mj', 'rango:#L-82~~#L-111', { margen: 24, max: 1.4 }); },
    async c => { antesDespues(c, 'd'); await c.ver('mj', 'codigo_pruebas'); await c.enfocar('mj', 'rango:#L-32~~#L-44', { margen: 24, max: 1.5 }); c.on('[data-nota]'); },
  ],
},
/* 11 */ {
  id: 'cierre', b: 6, t: 'Conclusiones y demostración', dur: 75, oscuro: true,
  notas: ['Paso 1 · Francine: los tres logros y el aprendizaje del equipo.', 'Paso 2 · Javier: los pendientes, con honestidad y cada uno con su acción. El más importante: RN01 al crear pedidos reales en el módulo B.', 'Paso 3 · Demostración en vivo: Javier opera y Francine narra. Tecla S abre el sistema local (antes: MariaDB encendida, migrate y cargar_datos_demo).', 'El PPT y las capturas no reemplazan la ejecución: mostrar los seis puntos en el sistema real.', 'Paso 4: preguntas.'],
  pasos: [
    async c => { cierre(c, 'concl'); for (const l of $$('[data-l]', c.esc.el)) { l.classList.add('on'); await c.esperar(200); } c.on('[data-apr]'); },
    async c => { cierre(c, 'concl'); c.on('[data-l]'); c.on('[data-apr]'); c.on('[data-pend]'); },
    async c => { cierre(c, 'demo'); for (const l of $$('[data-dl]', c.esc.el)) { l.classList.add('on'); await c.esperar(140); } },
    async c => { cierre(c, 'preg'); },
  ],
},
];

/* ---------------------------------------------------------------- ayudas de escenas */
const DIAG = [
  ['Casos de uso', 'Personal de Cocina, Trabajador y Visitante · control de acceso RN07', []],
  ['Arquitectura', 'Django con plantillas HTML · reglas en services.py', [1, 3]],
  ['Modelo entidad-relación', 'MariaDB · claves foráneas protegidas · tablas de auditoría', [2]],
  ['Diagrama de clases', 'services concentra las reglas del negocio', [4]],
  ['Secuencia del cambio de estado', 'Rol en la vista y en el servicio · una sola transacción', []],
];
const ACTS = [
  ['Iniciar sesión e ingresar al panel', 'Clave incorrecta: vuelve a pedirla · correcta: registra el inicio'],
  ['Consultar pedidos confirmados por fecha', 'Fecha mal escrita: usa la de hoy · cancelados fuera'],
  ['Cambio de estado de preparación', 'Cada rechazo hace rollback · solo el camino completo llega al COMMIT'],
  ['Consultar el consolidado de porciones', 'Suma solo pedidos confirmados'],
  ['Consultar el historial de un pedido', 'Pedido inexistente: avisa y vuelve a la lista'],
  ['Consultar la bitácora general', 'Últimos 50 movimientos · filtro de fecha opcional'],
];
function verDiag(c, sel, datos, n) {
  const caja = $(sel, c.esc.el);
  $$('img', caja).forEach(i => i.classList.toggle('on', +i.dataset.d === n));
  $('.d-tit', caja).textContent = datos[n][0]; $('.d-sub', caja).textContent = datos[n][1];
}
async function diagrama(c, n) {
  verDiag(c, '#diag-dis', DIAG, n);
  $$('.dec', c.esc.el).forEach(d => { const k = +d.dataset.dec; d.classList.toggle('on', DIAG[n][2].includes(k)); d.classList.toggle('visto', n === 4 || DIAG.slice(1, n).some(x => x[2].includes(k))); });
  await c.esperar(300);
}
/* Ampliar un diagrama con un clic; no avanza la presentación. */
(() => {
  const lupa = document.getElementById('lupa-diag');
  if (!lupa) return;
  const cerrar = () => lupa.classList.remove('on');
  document.addEventListener('click', e => {
    const d = e.target.closest('.diagrama');
    if (d) { e.stopPropagation(); e.preventDefault(); const img = d.querySelector('img.on'); if (img) { lupa.querySelector('img').src = img.src; lupa.classList.add('on'); } return; }
    if (lupa.classList.contains('on') && e.target.closest('#lupa-diag')) { e.stopPropagation(); cerrar(); }
  }, true);
  const CIERRAN = ['Escape', ' ', 'Enter', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'];
  // con la lupa abierta, avanzar o retroceder (teclado o presentador USB) solo la cierra: no cambia de paso
  document.addEventListener('keydown', e => { if (lupa.classList.contains('on')) { e.stopPropagation(); e.preventDefault(); if (!e.repeat && CIERRAN.includes(e.key)) cerrar(); } }, true);
})();
function marcarDef(c, ids) { $$('.defecto', c.esc.el).forEach(d => d.classList.toggle('on', ids.includes(+d.dataset.def))); }
function antesDespues(c, v) {
  $('#medidas', c.esc.el).parentElement.classList.toggle('despues', v === 'd');
  $$('#ad span', c.esc.el).forEach(s => s.classList.toggle('sel', s.dataset.v === v));
}
function cierre(c, v) { $$('#esc-cierre .vista', c.esc.el.ownerDocument).forEach(x => x.classList.toggle('on', x.dataset.v === v)); }

/* ================================================================ escenas en ejecución */
class Escena {
  constructor(def, i) {
    this.def = def; this.i = i; this.el = $('#esc-' + def.id);
    this.marcos = {};
    $$('[data-marco]', this.el).forEach(f => (this.marcos[f.dataset.marco] = new Marco(f)));
    this.inicial = new Map($$('*', this.el).filter(e => !(e.parentElement && e.parentElement.closest('.marco'))).map(e => [e, [e.getAttribute('class'), e.getAttribute('style')]]));
  }
  async preparar() {
    await Promise.all(Object.values(this.marcos).map(m => m.claves[0] ? m.cargar(m.claves[0]) : 0));
  }
  precargarResto() {
    (async () => { for (const m of Object.values(this.marcos)) for (const k of m.claves) { await m.cargar(k); } })();
  }
  async reiniciar() {
    for (const [e, [cl, st]] of this.inicial) {
      if (cl === null) e.removeAttribute('class'); else if (e.getAttribute('class') !== cl) e.setAttribute('class', cl);
      if (st === null) e.removeAttribute('style'); else if (e.getAttribute('style') !== st) e.setAttribute('style', st);
    }
    await Promise.all(Object.values(this.marcos).map(m => m.reiniciar()));
  }
}
let ESC = [];

/* ================================================================ navegación */
function totalPasos(i) { return ESCENAS[i].pasos.length; }
async function irA(i, paso = 0, animarUltimo = true) {
  i = clamp(i, 0, ESCENAS.length - 1);
  paso = clamp(paso, 0, totalPasos(i) - 1);
  if (E.ocupado) { E.saltar = true; E.cola = [i, paso, animarUltimo]; return; }
  E.ocupado = true; E.saltar = false;
  try {
    const nueva = ESC[i], anterior = E.actual >= 0 ? ESC[E.actual] : null;
    const cambia = !anterior || anterior !== nueva;
    if (cambia) {
      await nueva.preparar();
      await nueva.reiniciar();
      // estado previo al paso (sin animar) antes de mostrar la escena
      for (let p = 0; p < (animarUltimo ? paso : paso + 1); p++) await ESCENAS[i].pasos[p](new Ctx(nueva, true));
      await transicion(anterior, nueva);
      E.actual = i; E.paso = paso; actualizarHUD();
      if (animarUltimo) await ESCENAS[i].pasos[paso](new Ctx(nueva, false));
      nueva.precargarResto();
      gestionarMemoria(i);
    } else if (paso === E.paso + 1 && animarUltimo) {
      E.paso = paso; actualizarHUD();
      await ESCENAS[i].pasos[paso](new Ctx(nueva, false));
    } else {
      await nueva.reiniciar();
      for (let p = 0; p <= paso; p++) await ESCENAS[i].pasos[p](new Ctx(nueva, true));
      E.paso = paso; actualizarHUD();
    }
  } catch (err) { console.error(err); }
  E.ocupado = false; E.saltar = false;
  if (E.cola) { const [a, b, c] = E.cola; E.cola = null; irA(a, b, c); }
}
async function transicion(sal, ent) {
  escenario.classList.toggle('modo-oscuro', !!ent.def.oscuro);
  aplicarRiel(ent.def.riel || null);
  ent.el.classList.add('activa');
  if (!sal) return;
  const dur = reducido() ? 1 : 900;
  if (dur > 1) {
    // la escena nueva entra apenas desplazada y la anterior se retira hacia atrás: sin cortes ni destellos
    ent.el.animate([{ opacity: 0, transform: 'translate3d(0,14px,0) scale(1.015)' }, { opacity: 1, transform: 'none' }], { duration: dur, easing: 'cubic-bezier(.2,.75,.15,1)' });
    const a = sal.el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0,-8px,0) scale(.985)' }], { duration: dur * .65, easing: 'cubic-bezier(.55,0,.45,1)', fill: 'forwards' });
    await Promise.race([a.finished, sleep(dur)]);
    a.cancel();
  }
  sal.el.classList.remove('activa');
}
const idx = id => ESCENAS.findIndex(e => e.id === id);
/* escena y paso que siguen al último paso de una escena (la escena 4 salta a la síntesis de datos) */
function destino(i) {
  const d = ESCENAS[i].despues;
  if (d) return [idx(d[0]), d[1]];
  return i + 1 < ESCENAS.length ? [i + 1, 0] : null;
}
function siguiente() {
  if (E.ocupado) { E.saltar = true; return; }
  const dst = destino(E.actual);
  if (E.paso + 1 < totalPasos(E.actual)) irA(E.actual, E.paso + 1);
  else if (dst) irA(dst[0], dst[1]);
  if (!E.inicioReloj) E.inicioReloj = Date.now();
}
function anterior() {
  if (E.paso > 0) irA(E.actual, E.paso - 1, false);
  else if (E.actual > 0) irA(E.actual - 1, totalPasos(E.actual - 1) - 1, false);
}
/* sistema real en una pestaña con nombre: si ya está abierta, se vuelve a ella sin recargarla */
const URL_SISTEMA = 'http://127.0.0.1:8000/cocina/';
let VS = null;
function abrirSistema() {
  if (VS && !VS.closed) { try { VS.focus(); } catch (_) { /* nada */ } aviso('El sistema ya está abierto en otra pestaña.'); return; }
  VS = window.open(URL_SISTEMA, 'quicklunch-sistema');
  if (!VS) aviso('El navegador bloqueó la pestaña. Usa el botón «Sistema local».');
}
function irRecorrido() { irA(idx('cierre'), 2, false); }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && VS && E.actual === idx('cierre')) aviso('De vuelta en la presentación: → pasa a las preguntas · V vuelve a la lista de la demostración');
});
/* libera pantallas de escenas lejanas para no cargar todo en memoria */
function gestionarMemoria(i) {
  ESC.forEach((e, j) => {
    if (Math.abs(j - i) > 2) Object.values(e.marcos).forEach(m => { Object.values(m.frames).forEach(f => f.remove()); m.frames = {}; m.promesas = {}; m.actual = null; });
  });
  [i + 1, i - 1].forEach(j => { if (ESC[j]) ESC[j].preparar(); });
}

/* ================================================================ HUD */
function construirProgreso() {
  const nav = $('#progreso');
  BLOQUES.forEach((nombre, b) => {
    const idx = ESCENAS.map((e, i) => e.b === b ? i : -1).filter(i => i >= 0);
    const bt = document.createElement('button');
    bt.type = 'button'; bt.style.setProperty('--n', idx.length); bt.dataset.b = b;
    bt.innerHTML = `<span class="seg">${idx.map(i => `<i data-i="${i}"></i>`).join('')}</span>${nombre}`;
    bt.setAttribute('aria-label', `Ir al bloque ${nombre}`);
    bt.addEventListener('click', e => { e.stopPropagation(); irA(idx[0], 0); });
    nav.appendChild(bt);
  });
}
function actualizarHUD() {
  const i = E.actual, d = ESCENAS[i];
  $$('#progreso button').forEach(bt => bt.classList.toggle('actual', +bt.dataset.b === d.b));
  $$('#progreso .seg i').forEach(s => { const j = +s.dataset.i; s.classList.toggle('pasada', j < i); s.classList.toggle('actual', j === i); });
  $('#contador').textContent = `${String(i + 1).padStart(2, '0')} / ${ESCENAS.length}`;
  history.replaceState(null, '', `#${i + 1}${E.paso ? '.' + (E.paso + 1) : ''}`);
  // notas
  $('#notas-titulo').textContent = `${i + 1}. ${d.t}`;
  $('#notas-tiempo').textContent = `${franja(d)} · paso ${E.paso + 1}/${d.pasos.length}`;
  $('#notas-lista').innerHTML = d.notas.map(n => `<li>${n}</li>`).join('');
  $$('#general .tarjeta').forEach(t => t.classList.toggle('actual', +t.dataset.i === i));
  actualizarPresentador();
}
/* ventana del presentador (segunda pantalla): notas, paso y reloj sincronizados */
let VP = null;
function abrirPresentador() {
  VP = window.open('', 'quicklunch-presentador', 'width=960,height=720');
  if (!VP) { aviso('El navegador bloqueó la ventana. Permite ventanas emergentes para este archivo.'); return; }
  VP.document.open();
  VP.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Notas del presentador · QuickLunch</title>
  <style>body{margin:0;font-family:Inter,system-ui,sans-serif;background:#111827;color:#e8eef8;padding:32px 40px}
  h1{font-size:30px;margin:0 0 6px}h2{font-size:18px;color:#fdba74;margin:0 0 20px;font-weight:600}
  ul{font-size:22px;line-height:1.5;padding-left:24px}li+li{margin-top:8px}
  .fila{display:flex;justify-content:space-between;gap:20px;margin-top:26px;padding-top:18px;border-top:1px solid #2c3d63;font-size:18px;color:#9fb1cf}
  b{color:#fff}.reloj{font-size:44px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums}
  p.ayuda{font-size:15px;color:#7184a6;margin-top:24px}</style></head>
  <body><div id="app"></div><p class="ayuda">Las flechas, la barra espaciadora, O, E y Home/End también funcionan desde esta ventana.</p></body></html>`);
  VP.document.close();
  VP.document.addEventListener('keydown', e => teclado(e));
  actualizarPresentador();
}
function actualizarPresentador() {
  if (!VP || VP.closed || E.actual < 0) return;
  const i = E.actual, d = ESCENAS[i], dst = destino(i), sig = dst && ESCENAS[dst[0]];
  const t = E.inicioReloj ? mmss((Date.now() - E.inicioReloj) / 1000) : '00:00';
  const app = VP.document.getElementById('app'); if (!app) return;
  app.innerHTML = `<h1>${i + 1}. ${d.t}</h1><h2>Paso ${E.paso + 1} de ${d.pasos.length} · ${franja(d)}</h2>
    <ul>${d.notas.map(n => `<li>${n}</li>`).join('')}</ul>
    <div class="fila"><span>Siguiente: <b>${sig ? (dst[0] + 1) + '. ' + sig.t : 'Fin de la presentación'}</b></span><span class="reloj">${t}</span></div>`;
}
/* minuto objetivo de cada escena, acumulado según su duración */
function franja(d) {
  const i = ESCENAS.indexOf(d), ini = ESCENAS.slice(0, i).reduce((a, e) => a + e.dur, 0);
  return `minuto ${mmss(ini)}–${mmss(ini + d.dur)}`;
}
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}`;
setInterval(() => { $('#reloj').textContent = E.inicioReloj ? mmss((Date.now() - E.inicioReloj) / 1000) : '00:00'; actualizarPresentador(); }, 1000);
$('#reloj-reiniciar').addEventListener('click', e => { e.stopPropagation(); E.inicioReloj = Date.now(); });

function construirGeneral() {
  const cont = $('#general-bloques');
  const fila = document.createElement('div'); fila.className = 'ir-bloque';
  fila.innerHTML = '<span>Ir al bloque</span>';
  BLOQUES.forEach((nombre, b) => {
    const i0 = ESCENAS.findIndex(e => e.b === b);
    const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = nombre; bt.dataset.b = b;
    bt.addEventListener('click', ev => { ev.stopPropagation(); cerrarGeneral(); irA(i0, 0); });
    fila.appendChild(bt);
  });
  cont.appendChild(fila);
  const rej = document.createElement('div'); rej.className = 'rejilla';
  const grupo = (titulo, nota, filtro) => {
    const h = document.createElement('h3'); h.innerHTML = `${titulo}<small>${nota}</small>`; rej.appendChild(h);
    ESCENAS.forEach((e, i) => {
      if (!filtro(e)) return;
      const t = document.createElement('button'); t.type = 'button'; t.className = 'tarjeta'; t.dataset.i = i; t.dataset.b = e.b;
      t.innerHTML = `<div class="mini" style="background-image:url(assets/miniaturas/escena-${String(i + 1).padStart(2, '0')}.jpg)"></div><span><em>${BLOQUES[e.b]}</em><b>${i + 1}</b>${e.t}<small>${mmss(e.dur)} aprox.</small></span>`;
      t.addEventListener('click', ev => { ev.stopPropagation(); cerrarGeneral(); irA(i, 0); });
      rej.appendChild(t);
    });
  };
  grupo('Introducción', 'portada y punto de partida', e => e.b === 0);
  grupo('Las cinco etapas', 'pantallas reales de QuickLunch generadas con datos ficticios', e => e.b > 0 && e.b < 6);
  grupo('Cierre', 'conclusiones, demostración en vivo y preguntas', e => e.b === 6);
  cont.appendChild(rej);
}
function abrirGeneral() { E.general = true; $('#general').classList.add('on'); const t = $(`#general .tarjeta[data-i="${E.actual}"]`); t && t.focus(); }
function cerrarGeneral() { E.general = false; $('#general').classList.remove('on'); }
function alternarNotas() { E.notas = !E.notas; $('#notas').classList.toggle('on', E.notas); $('[data-accion="notas"]').classList.toggle('activo', E.notas); }
function pantallaCompleta() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => aviso('El navegador no permitió la pantalla completa. Prueba con F11.'));
}
let avisoT;
function aviso(txt) { const a = $('#aviso'); a.textContent = txt; a.classList.add('on'); clearTimeout(avisoT); avisoT = setTimeout(() => a.classList.remove('on'), 2600); }

/* ================================================================ exploración */
const PUNTOS = {
  login: [['Formulario', '.auth-card']],
  login_error: [['Mensaje de error', '.alert-message']],
  denegado: [['Acceso denegado', '.auth-card']],
  panel: [['Contadores', '.stats-grid'], ['Filtros', '.filter-panel'], ['Pedidos', '.table-panel']],
  avance: [['Mensaje', '.alert-message'], ['Pedido avanzado', 'tr@Valentina']],
  salto: [['Rechazo', '.alert-message']],
  sin_motivo: [['Rechazo', '.alert-message'], ['Motivo', '.retroceso-input']],
  con_motivo: [['Guardado', '.alert-message']],
  historial_pedido: [['Resumen', 'section.table-panel'], ['Transiciones', 'section.table-panel@Transiciones registradas']],
  consolidado: [['Total', 'article.stat-card@Total de porciones'], ['Productos', 'section.table-panel@Productos y cantidades']],
  bitacora: [['Estados', 'section@Historial de estados'], ['Bitácora', 'section@Bitácora general']],
  test_final: [['Resultado', '.l@Ran 20 tests'], ['Concurrencia', '.l@test_dos_usuarios']],
  test_inicial: [['Error', '.l@NameError'], ['Resultado', '.l@FAILED']],
  codigo_servicio: [['validar_transicion', 'rango:#L-82~~#L-111'], ['cambiar_estado_pedido', 'rango:#L-115~~#L-163']],
  codigo_pruebas: [['UT-02', 'rango:#L-32~~#L-44']],
};
const EXP = { marco: null, claves: [], herramienta: 'interactuar' };
function abrirExplorador() {
  const d = ESCENAS[E.actual];
  let claves = d.explorar || [];
  if (!claves.length) claves = [...new Set(Object.values(ESC[E.actual].marcos).flatMap(m => m.claves))];
  if (!claves.length) { aviso('Esta escena no tiene pantallas del sistema para explorar.'); return; }
  E.explorando = true; $('#explorador').classList.add('on');
  const fig = $('#exp-marco'); fig.dataset.pantallas = claves.join(',');
  EXP.marco = new Marco(fig, { interactivo: true }); EXP.claves = claves;
  fig.classList.add('interactuar'); fig.classList.remove('mover'); EXP.herramienta = 'interactuar';
  $$('#explorador .herr [data-h]').forEach(b => b.classList.toggle('sel', b.dataset.h === 'interactuar'));
  const visible = Object.values(ESC[E.actual].marcos).map(m => m.actual).find(k => claves.includes(k));
  const pest = $('#exp-pestanas'); pest.innerHTML = '';
  claves.forEach(k => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = nombrePantalla(k); b.dataset.k = k;
    b.addEventListener('click', () => verExp(k)); pest.appendChild(b);
  });
  conectarExplorador();
  verExp(visible || claves[0]);
}
function nombrePantalla(k) {
  const n = { login: 'Inicio de sesión', login_error: 'Clave incorrecta', denegado: 'Acceso denegado', panel: 'Panel de Cocina', avance: 'Avance válido', salto: 'Salto rechazado', sin_motivo: 'Sin motivo', con_motivo: 'Con motivo', avance2: 'Avance', historial_pedido: 'Historial del pedido', consolidado: 'Consolidado', filtro: 'Filtro por estado', manana: 'Pedidos de mañana', bitacora: 'Bitácora', vacio: 'Fecha sin pedidos', test_final: 'Suite final', test_inicial: 'Revisión inicial', sql: 'SQL de evidencia', codigo_servicio: 'services.py', codigo_pruebas: 'tests.py' };
  return n[k] || k;
}
async function verExp(k) {
  $$('#exp-pestanas button').forEach(b => b.classList.toggle('sel', b.dataset.k === k));
  await EXP.marco.mostrar(k, { instantaneo: true });
  actualizarZoom();
  const lista = $('#exp-puntos');
  const pts = PUNTOS[k] || [];
  lista.innerHTML = `<h4>Detalles de esta pantalla</h4>` + (pts.length ? '' : '<p>Usa la rueda del mouse para recorrer la pantalla y + / − para acercar.</p>');
  pts.forEach(([t, s]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', () => { EXP.marco.enfocar(s, { margen: 40, max: EXP.marco.s0() * 2.5 }); setTimeout(actualizarZoom, 50); }); lista.appendChild(b); });
  lista.insertAdjacentHTML('beforeend', '<p>Rueda: desplazar · Ctrl + rueda: zoom · «Mover» para arrastrar · doble clic para acercar. Los formularios responden como en el sistema, pero no se envían.</p>');
}
function actualizarZoom() { if (!EXP.marco) return; $('#exp-zoom').textContent = Math.round(EXP.marco.cam.s / EXP.marco.s0() * 100) + '%'; }
function zoomExp(f, cx, cy) {
  const M = EXP.marco, c = M.cam, s0 = M.s0();
  const s = clamp(c.s * f, s0 * .6, s0 * 4);
  cx = cx ?? M.Vw / 2; cy = cy ?? M.Vh / 2;
  const px = c.x + cx / c.s, py = c.y + cy / c.s;
  moverExp({ x: px - cx / s, y: py - cy / s, s }, 180);
}
function moverExp(c, ms = 0) {
  const M = EXP.marco, vw = M.Vw / c.s, vh = M.Vh / c.s;
  c.x = clamp(c.x, Math.min(0, M.ancho - vw), Math.max(0, M.ancho - vw));
  c.y = clamp(c.y, 0, Math.max(0, M.docH() - vh));
  M.aplicar(c, ms); M.ocultarVisor(); actualizarZoom();
}
function conectarExplorador() {
  const M = EXP.marco, v = M.ventana;
  const rueda = e => {
    e.preventDefault();
    const sc = E.escala || 1;
    if (e.ctrlKey || e.metaKey) {
      const r = v.getBoundingClientRect();
      zoomExp(Math.exp(-e.deltaY * .002), e.view === window ? (e.clientX - r.left) / sc : e.clientX * M.cam.s - M.cam.x * M.cam.s, e.view === window ? (e.clientY - r.top) / sc : e.clientY * M.cam.s - M.cam.y * M.cam.s);
    } else moverExp({ x: M.cam.x + (e.shiftKey ? e.deltaY : e.deltaX) / M.cam.s, y: M.cam.y + (e.shiftKey ? 0 : e.deltaY) / M.cam.s, s: M.cam.s });
  };
  v.addEventListener('wheel', rueda, { passive: false });
  M._rueda = rueda;
  const lienzo = M.lienzo;
  const obs = new MutationObserver(() => {
    Object.values(M.frames).forEach(f => { if (!f.dataset.rueda && f.contentDocument) { f.dataset.rueda = 1; f.contentDocument.addEventListener('wheel', rueda, { passive: false }); } });
  });
  obs.observe(lienzo, { childList: true });
  setInterval(() => obs.takeRecords(), 2000);
  let arrastre = null;
  const capa = $('.capa-mover', M.fig);
  capa.addEventListener('pointerdown', e => { arrastre = [e.clientX, e.clientY, { ...M.cam }]; capa.setPointerCapture(e.pointerId); });
  capa.addEventListener('pointermove', e => { if (!arrastre) return; const sc = E.escala || 1; const [x0, y0, c] = arrastre; moverExp({ x: c.x - (e.clientX - x0) / sc / c.s, y: c.y - (e.clientY - y0) / sc / c.s, s: c.s }); });
  capa.addEventListener('pointerup', () => (arrastre = null));
  capa.addEventListener('dblclick', e => { const r = v.getBoundingClientRect(), sc = E.escala || 1; zoomExp(1.6, (e.clientX - r.left) / sc, (e.clientY - r.top) / sc); });
}
function cerrarExplorador() {
  E.explorando = false; $('#explorador').classList.remove('on');
  if (EXP.marco) { Object.values(EXP.marco.frames).forEach(f => f.remove()); }
  EXP.marco = null; $('#exp-marco').innerHTML = '';
  window.focus();
}
$$('#explorador .herr [data-h]').forEach(b => b.addEventListener('click', ev => {
  ev.stopPropagation();
  const h = b.dataset.h, M = EXP.marco; if (!M) return;
  if (h === 'interactuar' || h === 'mover') {
    EXP.herramienta = h; M.fig.classList.toggle('mover', h === 'mover'); M.fig.classList.toggle('interactuar', h === 'interactuar');
    $$('#explorador .herr [data-h="interactuar"],#explorador .herr [data-h="mover"]').forEach(x => x.classList.toggle('sel', x.dataset.h === h));
  } else if (h === 'mas') zoomExp(1.25);
  else if (h === 'menos') zoomExp(.8);
  else if (h === 'ajustar') { M.general(300); setTimeout(actualizarZoom, 20); }
  else if (h === 'cerrar') cerrarExplorador();
}));
$('#explorador').addEventListener('click', e => e.stopPropagation());
$('#general').addEventListener('click', e => { e.stopPropagation(); if (e.target.id === 'general') cerrarGeneral(); });
$('#notas').addEventListener('click', e => e.stopPropagation());

/* ================================================================ teclado, clic y controles */
/* Presentador inalámbrico (USB o receptor USB): el sistema operativo lo reconoce como un teclado,
   así que sus botones llegan como teclas (Av Pág / Re Pág, flechas, espacio o Enter) y entran por
   teclado(), igual que el teclado normal. Aquí solo se filtran las pulsaciones que no son del usuario:
   la repetición automática al mantener el botón apretado y los rebotes de un mismo clic. */
const TECLAS_NAV = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' ', 'Enter', 'Backspace'];
const REBOTE_MS = 90;
let ultimaNav = { k: '', t: 0 };
function pulsacionRepetida(e) {
  if (!TECLAS_NAV.includes(e.key)) return false;
  if (e.repeat) return true;
  const t = performance.now();
  if (e.key === ultimaNav.k && t - ultimaNav.t < REBOTE_MS) return true;
  ultimaNav = { k: e.key, t };
  return false;
}
function teclado(e) {
  const k = e.key;
  if (E.explorando) { if (k === 'Escape') { e.preventDefault(); cerrarExplorador(); } return; }
  if (E.general) {
    if (k === 'Escape' || k === 'o' || k === 'O') { e.preventDefault(); cerrarGeneral(); }
    else if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(k)) {
      e.preventDefault();
      const ts = $$('#general .tarjeta'); let i = ts.indexOf(document.activeElement); if (i < 0) i = E.actual;
      const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 6, ArrowUp: -6 }[k];
      ts[clamp(i + d, 0, ts.length - 1)].focus();
    }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (pulsacionRepetida(e)) { e.preventDefault(); return; }
  switch (k) {
    case 'ArrowRight': case ' ': case 'PageDown': case 'Enter': case 'ArrowDown': e.preventDefault(); siguiente(); break;
    case 'ArrowLeft': case 'PageUp': case 'Backspace': case 'ArrowUp': e.preventDefault(); anterior(); break;
    // botón «iniciar presentación» de muchos presentadores (F5 / Mayús+F5): pantalla completa en vez de recargar
    case 'F5': e.preventDefault(); if (!document.fullscreenElement) pantallaCompleta(); break;
    case 'Home': e.preventDefault(); irA(0, 0); break;
    case 'End': e.preventDefault(); irA(ESCENAS.length - 1, 0); break;
    case 'f': case 'F': e.preventDefault(); pantallaCompleta(); break;
    case 'o': case 'O': e.preventDefault(); abrirGeneral(); break;
    case 'n': case 'N': e.preventDefault(); alternarNotas(); break;
    case 'e': case 'E': e.preventDefault(); abrirExplorador(); break;
    case 'p': case 'P': e.preventDefault(); abrirPresentador(); break;
    case 's': case 'S': e.preventDefault(); abrirSistema(); break;
    case 'v': case 'V': e.preventDefault(); irRecorrido(); break;
    case 'Escape': if (E.notas) alternarNotas(); break;
    default:
      if (/^[1-9]$/.test(k) && e.shiftKey === false && $('#general').classList.contains('on')) irA(+k - 1, 0);
  }
}
/* Si el foco llegó a un botón de la barra con Tab, Enter/espacio lo activan como siempre.
   Si llegó con un clic del ratón, esas teclas vuelven a avanzar la presentación (el presentador las usa). */
let focoConTab = false;
addEventListener('pointerdown', () => { focoConTab = false; }, true);
addEventListener('keydown', e => { if (e.key === 'Tab') focoConTab = true; }, true);
addEventListener('keydown', e => {
  const foco = document.activeElement;
  if (foco && foco.closest && foco.closest('#controles,#progreso') && (e.key === 'Enter' || e.key === ' ')) {
    if (focoConTab) return;
    foco.blur();
  }
  teclado(e);
});
escenario.addEventListener('click', e => {
  const ir = e.target.closest('[data-ir]'), abrir = e.target.closest('[data-abrir-sistema]');
  if (ir) { e.stopPropagation(); irA(idx(ir.dataset.ir), 0); return; }
  if (abrir) { e.stopPropagation(); abrirSistema(); return; }
  if (e.target.closest('#controles,#progreso,#notas,#general,#explorador,.recorrido,.vivo-acceso')) return;
  if (E.explorando || E.general) return;
  siguiente();
});
$$('#controles [data-accion]').forEach(b => b.addEventListener('click', e => {
  e.stopPropagation();
  ({ anterior, siguiente, general: abrirGeneral, notas: alternarNotas, pantalla: pantallaCompleta, explorar: abrirExplorador })[b.dataset.accion]();
}));
$('#controles a.en-linea').addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); abrirSistema(); });
let dormir;
function despertar() { $('#controles').classList.remove('dormido'); clearTimeout(dormir); dormir = setTimeout(() => { if (!$('#controles').matches(':hover')) $('#controles').classList.add('dormido'); }, 3200); }
addEventListener('mousemove', despertar); addEventListener('keydown', despertar);

/* ================================================================ arranque */
(async () => {
  if (CAPTURA) escenario.classList.add('captura', 'sin-movimiento');
  construirProgreso(); construirGeneral();
  try { await Promise.race([document.fonts.ready, sleep(2500)]); } catch (_) { /* nada */ }
  ESC = ESCENAS.map((d, i) => new Escena(d, i));
  const h = (location.hash || '').slice(1).split('.');
  const i = clamp((+h[0] || 1) - 1, 0, ESCENAS.length - 1), p = Math.max(0, (+h[1] || 1) - 1);
  await irA(i, p, false);
  const carga = $('#carga'); carga.style.opacity = 0; setTimeout(() => carga.remove(), 650);
  despertar();
  window.__PRESENTACION__ = { irA, E, ESCENAS, ESC, siguiente, anterior, destino, listo: true };
  addEventListener('hashchange', () => {
    const h2 = (location.hash || '').slice(1).split('.');
    const j = clamp((+h2[0] || 1) - 1, 0, ESCENAS.length - 1), q = Math.max(0, (+h2[1] || 1) - 1);
    if (j !== E.actual || q !== E.paso) irA(j, q, false);
  });
})();
})();
