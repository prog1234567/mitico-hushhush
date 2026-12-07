'use strict';
/* =====================================================================
 * interiores.js — El interior de casas y edificios (fase 9B).
 *
 *  · Entrar y salir se VE: la puerta se abre (entreabierta si es a
 *    escondidas, con huellas de pasos), el personaje cruza el umbral y
 *    un fundido (o un telón) lleva al interior. Salir es lo mismo al revés.
 *  · Dentro hay un modo de juego propio: una sala dibujada como el mapa,
 *    con su cámara, su luz (ventanas de día, lámparas y hogar de noche) y
 *    click para moverse. La sala sale de una plantilla
 *    (datos-interiores.js) y se decora según quién vive allí, siempre
 *    igual para la misma casa (semilla de la partida + id del edificio).
 *  · Quien está en el edificio según su rutina aparece dentro haciendo
 *    lo suyo: cocina, trabaja, lee, charla, juega o duerme en su cama.
 *    Entran y salen por la puerta. Si vuelve el dueño mientras estás
 *    dentro a escondidas, se ve llegar y reaccionar, y tiras para huir o
 *    esconderte. Con los niños nunca hay violencia.
 *  · Los muebles se usan con un click (cama, cofre, ventana, libros,
 *    altar, mostrador…). Las tiradas son las de siempre o las de
 *    ConfigMundo.interiores.
 *  · Las escenas (escenas.js, escenas-evento.js) se ven aquí dentro: este
 *    módulo les ofrece un «espacio» (Interiores.espacio) que responde
 *    dónde está cada uno dentro de la sala.
 *
 * Se guarda en partida.interior { edificio, sala, x, y, modo } (o null) y
 * en partida.interiores { rezos, usados } (límites diarios).
 *
 * Datos: datos-interiores.js · Ajustes: ConfigMundo.interiores
 * ===================================================================== */

const Interiores = (() => {
  const C = () => ConfigMundo.interiores;
  const D = DatosInteriores;
  const TS = 16;
  const CONTORNO = '#1a1520';
  const partida = () => Estado.partida;
  const lim = (v, a, b) => (v < a ? a : v > b ? b : v);
  const facil = (t) => t * t * (3 - 2 * t);
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  /* Puertas de cada decorado (para abrirlas en el mapa): desplazamiento
     desde el ancla del decorado, ancho y alto en píxeles. La base de la
     puerta es la base del decorado. */
  const PUERTAS = {
    casa: [0.5, 9, 13], posada: [0.5, 11, 15], concejo: [0.5, 13, 19], taller: [0, 22, 17], botica: [0, 8, 13],
    templo: [0, 10, 17], herreria: [4.5, 9, 13], panaderia: [0, 8, 13], establo: [-4, 14, 15], tienda: [0, 8, 10],
    casaAdobe: [-0.5, 9, 13], tiendaJefa: [0, 16, 15], cuartelOasis: [0, 12, 16], almacenAgua: [0, 10, 13],
    refugio: [0, 10, 15], cabanaMontana: [0, 8, 12], santuario: [0, 12, 17], tiendaNegra: [0, 10, 11],
    posadaOasis: [0.5, 11, 21], entradaTunel: [0, 12, 12], puestoGuardia: [0, 9, 13],
  };

  /* ---------- Estado ---------- */
  let activo = false;
  let actual = null;            // { edId, def, pl, salaId, sala, modo, puerta, cobijo }
  const cache = new Map();      // clave → sala generada (las últimas C().cacheMax)
  const ocupantes = new Map();  // id → ocupante
  const forzados = new Set();   // depuración: gente que se pone dentro a la fuerza
  const visitas = new Map();    // id → segundos (un guardia que entra a mirar)
  const particulas = [];
  const pasos = [];             // huellas de pasos dentro (a escondidas)
  const pasosMundo = [];        // huellas de pasos en la puerta (al colarse)
  const avatar = { x: 0, y: 0, dir: 'arriba', ruta: [], dist: 0, frame: 0, moviendo: false, cama: null, alfa: 1 };
  const camara = { x: 0, y: 0 };
  let objetivo = null;          // { tipo: 'mueble'|'persona'|'puerta', … } al que se camina
  let resaltado = null;         // { tipo, ref } bajo el ratón
  let transicion = null;        // { t, dur, desde, hasta, resolver }
  let negro = 0;                // 0..1: cuánto tapa el fundido
  let tipoNegro = 'fundido';    // 'fundido' | 'telon'
  let puertaMundo = null;       // { edId, ab, objetivo, rect }
  let tiempo = 0;
  let relojSync = 0, relojSuceso = 30, relojPaso = 0;
  let gracia = 0;               // s en que nadie te nota (al entrar o esconderte)
  let escondido = 0;            // s que sigues escondido tras una buena tirada
  let pendiente = null;         // { id, motivo, t } reacción que espera su momento
  let oscActual = 0.5;
  let lienzo = null, lienzoLuz = null;
  const stats = { generadas: 0, msGenerar: 0, msDibujo: 0, msLogica: 0, dibujos: 0 };

  /* =================================================================
   * DATOS GUARDADOS
   * ================================================================= */
  function normalizar(p) {
    if (!p) return;
    const i = esObjeto(p.interiores) ? p.interiores : {};
    if (!esObjeto(i.rezos)) i.rezos = {};
    if (!esObjeto(i.usados)) i.usados = {};
    p.interiores = i;
    const g = p.interior;
    p.interior = esObjeto(g) && typeof g.edificio === 'string' ? g : null;
  }
  const guardados = () => { const p = partida(); if (!p.interiores) normalizar(p); return p.interiores; };
  function usadoHoy(clave) { return guardados().usados[clave] === partida().dia; }
  function marcarUsado(clave) {
    const u = guardados().usados;
    u[clave] = partida().dia;
    // Limpieza: lo de días anteriores ya no importa
    for (const k of Object.keys(u)) if (u[k] < partida().dia) delete u[k];
  }

  function paraGuardar() {
    if (!activo || !actual) return null;
    return { edificio: actual.edId, sala: actual.salaId, x: Math.round(avatar.x), y: Math.round(avatar.y), modo: actual.modo };
  }

  /* =================================================================
   * PLANTILLAS Y GENERACIÓN
   * ================================================================= */
  function hashTexto(t) {
    let h = 2166136261;
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /** Plantilla (con sus cambios) de un edificio o null. */
  function plantillaDe(edId) {
    const def = Edificios.ficha(edId);
    if (!def) return null;
    let ref = def.interior || D.INTERIOR_DE[edId];
    if (!ref) {
      const deco = Edificios.decorado(edId);
      ref = deco && D.POR_SPRITE[deco.sprite];
      if (ref === 'casaPequena' && Edificios.duenos(edId).length >= D.FAMILIAR_DESDE) ref = 'casaFamiliar';
    }
    const o = typeof ref === 'string' ? { plantilla: ref } : (ref || { plantilla: 'casaPequena' });
    const base = D.PLANTILLAS[o.plantilla];
    if (!base) return null;
    return { id: o.plantilla, def: Object.assign({}, base, o, { salas: base.salas }) };
  }

  const vivo = (id) => { const st = Mente.estado(id); return !!st && st.estado === 'vivo'; };
  const rutinaDe = (id) => DatosVida.RUTINAS[(Mente.definicion(id) || {}).rutina] || DatosVida.RUTINAS.campesino || {};

  /** Una sala ya generada (de la caché) o nueva. */
  function obtenerSala(edId, pl, salaId) {
    const clave = `${edId}|${pl.id}|${salaId}`;
    if (cache.has(clave)) {
      const s = cache.get(clave);
      cache.delete(clave); cache.set(clave, s);    // la más reciente al final
      return s;
    }
    const t0 = performance.now();
    const s = generarSala(edId, pl, salaId);
    s.clave = clave;
    stats.generadas++;
    stats.msGenerar = performance.now() - t0;
    cache.set(clave, s);
    while (cache.size > C().cacheMax) cache.delete(cache.keys().next().value);
    return s;
  }

  function generarSala(edId, pl, salaId) {
    const P = pl.def, S = P.salas[salaId];
    const def = Edificios.ficha(edId) || {};
    const W = S.ancho, H = S.alto;
    const paleta = Object.assign({}, D.BASE, D.PALETAS[P.paleta] || {});
    const s = {
      edId, plantillaId: pl.id, salaId, W, H, ancho: W * TS, alto: H * TS, puerta: S.puerta, salida: S.salida || null,
      paleta, suelo: D.SUELOS[P.suelo] || D.SUELOS.tablas, pared: D.PAREDES[P.pared] || D.PAREDES.yeso,
      bloqueo: new Uint8Array(W * H), muebles: [], puestos: [], vacia: !!def.vacia, publico: def.tipo === 'publico',
    };
    for (let x = 0; x < W; x++) { s.bloqueo[x] = 1; s.bloqueo[W + x] = 1; }
    const rng = Util.crearRNG(hashTexto(`${partida().semilla}:${edId}:${salaId}`));

    const poner = (tipo, tx, ty, opts = {}) => {
      const base = D.MUEBLES[tipo];
      if (!base) { console.warn(`Mueble desconocido: ${tipo}`); return null; }
      const m = crearMueble(s, base, tipo, tx, ty, opts);
      s.muebles.push(m);
      return m;
    };
    // 1. Ventanas y muebles fijos
    const tipoVentana = P.ventana === null ? null : (P.ventana || 'ventana');
    if (tipoVentana) for (const vx of S.ventanas || []) poner(tipoVentana, vx, 0);
    for (const [tipo, tx, ty, opts] of S.muebles || []) poner(tipo, tx, ty, opts || {});

    // 2. Huecos según quién vive aquí
    const H2 = S.huecos || {};
    const duenos = Edificios.duenos(edId).length ? Edificios.duenos(edId)
      : (def.lugar ? Mente.IDS.filter((id) => (Mente.definicion(id) || {}).casa === def.lugar) : []);
    const adultos = duenos.filter((id) => !Mente.esNino(id));
    const monedas = adultos.length ? adultos.reduce((a, id) => a + (rutinaDe(id).monedas || 8), 0) / adultos.length : 8;
    const pobre = s.vacia || monedas <= D.DECORACION.pobreHasta;
    const rica = !s.vacia && monedas >= D.DECORACION.ricaDesde;
    const hayNino = duenos.some((id) => Mente.esNino(id));
    s.riqueza = s.vacia ? 'abandonada' : pobre ? 'pobre' : rica ? 'acomodada' : 'normal';
    // Una cama por persona de la familia
    const camas = (H2.camas || []).slice();
    if (s.vacia) {
      if (camas.length && rng() < 0.6) poner('catre', camas[0][0], camas[0][1], { nombre: 'Catre viejo' });
    } else {
      duenos.forEach((id, i) => {
        const h = camas[i];
        if (!h) return;
        const tipo = Mente.esNino(id) ? 'camaNino' : pobre && (P.cama || 'cama') === 'cama' ? 'catre' : (P.cama || 'cama');
        poner(tipo, h[0], h[1], { dueno: id, nombre: `${D.MUEBLES[tipo].nombre} de ${Mente.nombre(id)}` });
      });
    }
    // Lo de su oficio
    const libres = (lista) => (lista || []).slice();
    for (const h of libres(H2.oficio)) {
      if (s.vacia) break;
      const quien = adultos.find((id) => D.DECORACION.oficios[(Mente.definicion(id) || {}).rutina]);
      const tipo = quien && D.DECORACION.oficios[Mente.definicion(quien).rutina];
      if (tipo && D.MUEBLES[tipo]) poner(tipo, h[0], h[1], { pared: true });
    }
    // Pared: retratos, tapices, trofeos… según su carácter
    const rasgo = (r) => Math.max(0, ...adultos.map((id) => ((Mente.definicion(id) || {}).personalidad || {})[r] || 0));
    for (const h of libres(H2.pared)) {
      if (s.vacia) { if (rng() < 0.7) poner('telaranas', h[0], h[1]); continue; }
      if (pobre && rng() < 0.5) continue;
      const opciones = D.DECORACION.pared.map(([tipo, peso, r, umbral]) => [tipo, peso + (r && rasgo(r) >= umbral ? 4 : 0)]).filter(([, p]) => p > 0);
      const tipo = elegirPeso(opciones, rng);
      if (tipo) poner(tipo, h[0], h[1]);
    }
    // Suelo: juguetes, trastos, un joyero…
    const suelo = libres(H2.suelo);
    let k = 0;
    const siguiente = () => (k < suelo.length ? suelo[k++] : null);
    if (s.vacia) {
      for (let i = 0; i < 2; i++) { const h = siguiente(); if (h) poner(i ? 'trastos' : 'escombros', h[0], h[1]); }
    } else {
      if (hayNino) { const h = siguiente(); if (h) poner('juguetes', h[0], h[1]); }
      if (pobre) for (let i = 0; i < 2; i++) { const h = siguiente(); if (h) poner('trastos', h[0], h[1]); }
      if (rica) { const h = siguiente(); if (h) poner('joyero', h[0], h[1], { dueno: adultos[0] || null }); }
      const n = 1 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const h = siguiente();
        if (!h) break;
        poner(D.DECORACION.suelo.comun[Math.floor(rng() * D.DECORACION.suelo.comun.length)], h[0], h[1]);
      }
    }
    // Alfombra si la casa no es pobre
    for (const h of libres(H2.alfombra)) if (!pobre && (rica || rng() < 0.55)) poner(P.alfombra || 'alfombra', h[0], h[1]);

    // 3. Casillas bloqueadas, accesos y puestos
    for (const m of s.muebles) {
      if (!m.bloquea) continue;
      for (let y = m.ty; y < m.ty + m.h; y++) for (let x = m.tx; x < m.tx + m.w; x++) {
        if (x >= 0 && x < W && y >= 0 && y < H) s.bloqueo[y * W + x] = 1;
      }
    }
    // La puerta siempre libre (y la casilla de encima)
    s.bloqueo[(H - 1) * W + s.puerta] = 0;
    if (H > 3) s.bloqueo[(H - 2) * W + s.puerta] = 0;
    const alcanzable = componente(s, s.puerta, H - 1);
    for (const m of s.muebles) {
      m.acceso = accesoDe(s, m, alcanzable);
      for (const [dx, dy, dir, actividad] of m.def.puestos || []) {
        const x = m.x + dx, y = m.y + dy;
        const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
        if (!celdaLibre(s, tx, ty) || !alcanzable[ty * W + tx]) continue;
        s.puestos.push({ x, y, dir, actividad, mueble: m });
      }
    }
    s.alcanzable = alcanzable;
    s.luces = s.muebles.filter((m) => m.def.luz);
    s.ventanas = s.muebles.filter((m) => m.def.vidrio);
    s.lienzo = pintarFondo(s);
    return s;
  }

  function elegirPeso(opciones, rng) {
    const total = opciones.reduce((a, [, p]) => a + p, 0);
    let r = rng() * total;
    for (const [v, p] of opciones) { r -= p; if (r <= 0) return v; }
    return opciones.length ? opciones[opciones.length - 1][0] : null;
  }

  function crearMueble(s, base, tipo, tx, ty, opts) {
    const def = Object.assign({}, base);
    for (const k of ['nombre', 'uso', 'texto', 'secreto', 'escondite', 'pared']) if (opts[k] != null) def[k] = opts[k];
    if (opts.luzRgb && def.luz) def.luz = Object.assign({}, def.luz, { rgb: opts.luzRgb });
    const pal = opts.colores ? Object.assign({}, s.paleta, opts.colores) : s.paleta;
    const capas = base.capas.concat(opts.adorno && base.adornos ? (base.adornos[opts.adorno] || []) : []);
    const m = {
      n: s.muebles.length, tipo, def, tx, ty, w: base.w || 1, h: base.h || 1, x: tx * TS, y: ty * TS,
      pared: !!def.pared, plano: !!def.plano, bloquea: !def.pared && !def.plano && def.bloquea !== false,
      opts, pal, capas, dueno: opts.dueno || null, durmiente: null,
    };
    // Caja para el ratón: el pie y lo que sobresale del dibujo
    let x0 = 0, y0 = 0, x1 = m.w * TS, y1 = m.h * TS;
    for (const [x, y, w, h] of m.capas) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); }
    if (m.pared) { y0 = Math.max(y0, 0); y1 = Math.min(y1, 2 * TS); }
    m.caja = { x0: m.x + x0, y0: m.y + y0, x1: m.x + x1, y1: m.y + y1 };
    m.ySort = m.pared ? -1000 : (ty + m.h) * TS - 1;
    return m;
  }

  /* ---------- Rejilla: casillas libres, componente, rutas ---------- */
  function celdaLibre(s, tx, ty) { return tx >= 0 && ty >= 2 && tx < s.W && ty < s.H && !s.bloqueo[ty * s.W + tx]; }

  function componente(s, tx0, ty0) {
    const vis = new Uint8Array(s.W * s.H);
    if (!celdaLibre(s, tx0, ty0)) return vis;
    const cola = [[tx0, ty0]];
    vis[ty0 * s.W + tx0] = 1;
    while (cola.length) {
      const [x, y] = cola.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (celdaLibre(s, nx, ny) && !vis[ny * s.W + nx]) { vis[ny * s.W + nx] = 1; cola.push([nx, ny]); }
      }
    }
    return vis;
  }

  /** Casilla libre y alcanzable junto a un mueble, mejor por delante (abajo). */
  function accesoDe(s, m, alc) {
    const cand = [];
    const fila = m.pared ? 2 : m.ty + m.h;
    for (let x = m.tx; x < m.tx + m.w; x++) cand.push([x, fila, 0]);
    if (!m.pared) {
      for (let y = m.ty; y < m.ty + m.h; y++) { cand.push([m.tx - 1, y, 1]); cand.push([m.tx + m.w, y, 1]); }
      for (let x = m.tx; x < m.tx + m.w; x++) cand.push([x, m.ty - 1, 2]);
      if (!m.bloquea) for (let y = m.ty; y < m.ty + m.h; y++) for (let x = m.tx; x < m.tx + m.w; x++) cand.push([x, y, -1]);
    } else {
      for (let x = m.tx - 1; x <= m.tx + m.w; x++) cand.push([x, 3, 3]);
    }
    const cx = m.x + m.w * TS / 2;
    let mejor = null, mejorD = Infinity;
    for (const [x, y, pen] of cand) {
      if (!celdaLibre(s, x, y) || !alc[y * s.W + x]) continue;
      const d = Math.abs(x * TS + 8 - cx) + pen * 12;
      if (d < mejorD) { mejorD = d; mejor = { x: x * TS + 8, y: y * TS + 10 }; }
    }
    return mejor;
  }

  function sala() { return activo && actual ? actual.sala : null; }

  function puedeEstar(x, y) {
    const s = sala();
    return !!s && celdaLibre(s, Math.floor(x / TS), Math.floor(y / TS));
  }

  function lineaLibre(a, b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.ceil(d / 4);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (!puedeEstar(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
    }
    return true;
  }

  /** Casilla libre más cercana a un punto. */
  function sueloCercano(x, y) {
    const s = sala();
    if (!s) return { x, y };
    if (puedeEstar(x, y)) return { x, y };
    let mejor = null, mejorD = Infinity;
    for (let ty = 2; ty < s.H; ty++) for (let tx = 0; tx < s.W; tx++) {
      if (!celdaLibre(s, tx, ty) || (s.alcanzable && !s.alcanzable[ty * s.W + tx])) continue;
      const px = tx * TS + 8, py = ty * TS + 10, d = Math.hypot(px - x, py - y);
      if (d < mejorD) { mejorD = d; mejor = { x: px, y: py }; }
    }
    return mejor || { x, y };
  }

  /** Ruta (lista de puntos) entre dos puntos de la sala, o null. */
  function buscarRuta(x0, y0, x1, y1) {
    const s = sala();
    if (!s) return null;
    const ini = sueloCercano(x0, y0), fin = sueloCercano(x1, y1);
    const a = [Math.floor(ini.x / TS), Math.floor(ini.y / TS)], b = [Math.floor(fin.x / TS), Math.floor(fin.y / TS)];
    const W = s.W, previo = new Int16Array(W * s.H).fill(-1);
    const ia = a[1] * W + a[0], ib = b[1] * W + b[0];
    previo[ia] = ia;
    const cola = [ia];
    while (cola.length) {
      const i = cola.shift();
      if (i === ib) break;
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!celdaLibre(s, nx, ny)) continue;
        if (dx && dy && (!celdaLibre(s, x + dx, y) || !celdaLibre(s, x, y + dy))) continue;
        const j = ny * W + nx;
        if (previo[j] !== -1) continue;
        previo[j] = i;
        cola.push(j);
      }
    }
    if (previo[ib] === -1) return null;
    const celdas = [];
    for (let i = ib; i !== ia; i = previo[i]) celdas.push({ x: (i % W) * TS + 8, y: ((i / W) | 0) * TS + 10 });
    celdas.reverse();
    if (celdas.length) celdas[celdas.length - 1] = { x: fin.x, y: fin.y };
    else celdas.push({ x: fin.x, y: fin.y });
    // Suavizado: salta a lo más lejano que se ve en línea recta
    const res = [];
    let desde = { x: x0, y: y0 }, i = 0;
    while (i < celdas.length) {
      let j = celdas.length - 1;
      while (j > i && !lineaLibre(desde, celdas[j])) j--;
      res.push(celdas[j]);
      desde = celdas[j];
      i = j + 1;
    }
    return res;
  }

  /* =================================================================
   * MOVIMIENTO (jugador y ocupantes)
   * ================================================================= */
  function orientar(e, dx, dy) {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    const eraH = e.dir === 'izquierda' || e.dir === 'derecha';
    const h = eraH ? ax * 1.25 >= ay : ax >= ay * 1.25;
    e.dir = h ? (dx < 0 ? 'izquierda' : 'derecha') : (dy < 0 ? 'arriba' : 'abajo');
  }

  /** Avanza por su ruta. Devuelve true el fotograma en que llega. */
  function mover(e, dt, vel) {
    if (!e.ruta.length) { e.moviendo = false; e.frame = 0; return false; }
    let resto = vel * dt;
    while (resto > 0 && e.ruta.length) {
      const o = e.ruta[0];
      const dx = o.x - e.x, dy = o.y - e.y, d = Math.hypot(dx, dy);
      if (d < 0.01) { e.ruta.shift(); continue; }
      orientar(e, dx, dy);
      if (d <= resto) { e.x = o.x; e.y = o.y; e.dist += d; resto -= d; e.ruta.shift(); }
      else { e.x += dx / d * resto; e.y += dy / d * resto; e.dist += resto; resto = 0; }
    }
    e.moviendo = true;
    e.frame = Math.floor(e.dist / 5) % 4;
    if (!e.ruta.length) { e.moviendo = false; e.frame = 0; return true; }
    return false;
  }

  function irA(e, x, y) {
    const r = buscarRuta(e.x, e.y, x, y);
    if (!r || !r.length) return false;
    e.ruta = r;
    return true;
  }

  /* =================================================================
   * ENTRAR, SALIR Y CAMBIAR DE SALA
   * ================================================================= */
  function fundir(haciaNegro, tipo = tipoNegro) {
    if (haciaNegro) tipoNegro = tipo;
    if (transicion && transicion.resolver) transicion.resolver();
    const dur = (tipoNegro === 'telon' ? C().telonSeg : C().fundidoSeg) * (typeof Vida !== 'undefined' && Vida.modoRapido ? 0 : 1);
    return new Promise((res) => {
      if (dur <= 0) { negro = haciaNegro ? 1 : 0; res(); return; }
      transicion = { t: 0, dur, desde: negro, hasta: haciaNegro ? 1 : 0, resolver: res };
    });
  }

  const pausa = (seg) => new Promise((r) => setTimeout(r, seg * 1000));
  const esp = (ctx, promesa) => ctx.esperar(Promise.resolve(promesa).then(() => true), ctx.gen);

  function rectPuerta(edId) {
    const deco = Edificios.decorado(edId);
    if (!deco) return null;
    const d = PUERTAS[deco.sprite] || [0, 10, 14];
    return { x: deco.x + d[0] - d[1] / 2, y: deco.y - d[2], w: d[1], h: d[2], base: deco.y };
  }

  /** Primera sala de un edificio. */
  const salaInicial = (pl) => Object.keys(pl.def.salas)[0];

  /**
   * Entra en un edificio: puerta, umbral, fundido y la sala.
   * @param {string} modo 'invitado' | 'publico' | 'escondido'
   */
  async function entrar(edId, modo, ctx, opciones = {}) {
    const pl = plantillaDe(edId);
    if (!pl) return false;
    Dialogo.cerrarVentana();
    const sigilo = modo === 'escondido';
    const puerta = Edificios.puerta(edId);
    const rect = rectPuerta(edId);
    try {
      Jugador.mirarHacia(puerta.x, puerta.y - 20);
      puertaMundo = rect ? { edId, ab: 0, objetivo: sigilo ? 0.42 : 1, rect, vel: sigilo ? 0.6 : 1 } : null;
      await esp(ctx, pausa(C().puertaSeg * (sigilo ? 1.5 : 1)));
      if (sigilo) sembrarPasosMundo(puerta, rect);
      Edificios.entrarJugador(edId);
      await esp(ctx, pausa(C().cruzarSeg * (sigilo ? 1.4 : 1)));
      await esp(ctx, fundir(true, sigilo ? 'telon' : 'fundido'));
      cargar(edId, opciones.sala || salaInicial(pl), modo, null, opciones);
      puertaMundo = null;
      await esp(ctx, fundir(false));
      if (sigilo) UI.mostrarAviso('Dentro, a oscuras. Cuidado con hacer ruido…');
      ctx.guardar();
      return true;
    } catch (err) {
      abortar();
      throw err;
    }
  }

  /** Carga una sala y pone al jugador en ella (sin transición). */
  function cargar(edId, salaId, modo, pos = null, opciones = {}) {
    const pl = plantillaDe(edId);
    const s = obtenerSala(edId, pl, salaId);
    actual = {
      edId, def: Edificios.ficha(edId), pl, salaId, sala: s, modo,
      puerta: Edificios.puerta(edId), cobijo: opciones.cobijo || (actual && actual.edId === edId ? actual.cobijo : null),
    };
    activo = true;
    for (const m of s.muebles) m.durmiente = null;
    const p = pos && puedeEstar(pos.x, pos.y) ? pos : { x: s.puerta * TS + 8, y: s.alto - 5 };
    Object.assign(avatar, { x: p.x, y: p.y, dir: 'arriba', ruta: [], dist: 0, frame: 0, moviendo: false, cama: null, alfa: 1 });
    ocupantes.clear();
    particulas.length = 0;
    pasos.length = 0;
    objetivo = null;
    pendiente = null;
    escondido = 0;
    gracia = C().graciaSeg;
    relojSuceso = rango(C().sucesoSeg);
    sincronizar(true);
    centrarCamara(true);
    oscActual = oscuridadObjetivo();
  }

  async function cambiarSala(salaId, ctx, llegada = null) {
    await esp(ctx, fundir(true, 'fundido'));
    const modo = actual.modo, edId = actual.edId, anterior = actual.salaId;
    cargar(edId, salaId, modo);
    // Se llega junto al paso que lleva a la sala de la que vienes
    const vuelta = actual.sala.muebles.find((m) => m.opts.a === anterior);
    const p = llegada || (vuelta && vuelta.acceso);
    if (p) { avatar.x = p.x; avatar.y = p.y; }
    centrarCamara(true);
    await esp(ctx, fundir(false));
    ctx.guardar();
  }

  /** Salir a la calle (o a la sala de abajo). */
  async function salir(ctx, opciones = {}) {
    if (!activo || !actual) return;
    if (actual.sala.salida && !opciones.calle) { await cambiarSala(actual.sala.salida, ctx); return; }
    const edId = actual.edId, sigilo = actual.modo === 'escondido';
    try {
      await esp(ctx, fundir(true, opciones.rapido ? 'fundido' : sigilo ? 'telon' : 'fundido'));
      terminar(edId);
      const rect = rectPuerta(edId);
      puertaMundo = rect ? { edId, ab: sigilo ? 0.42 : 1, objetivo: sigilo ? 0.42 : 1, rect, vel: 1 } : null;
      await esp(ctx, fundir(false));
      if (puertaMundo) puertaMundo.objetivo = 0;
      ctx.guardar();
    } catch (err) {
      abortar();
      throw err;
    }
  }

  /** Deja el interior (el jugador vuelve a verse en la puerta). */
  function terminar(edId) {
    activo = false;
    actual = null;
    ocupantes.clear();
    objetivo = null;
    pendiente = null;
    visitas.clear();
    avatar.cama = null;
    Edificios.salirJugador();
    Mundo.centrarCamara(Jugador.x, Jugador.y);
  }

  /** Algo canceló la secuencia a mitad: nada se queda a medias. */
  function abortar() {
    if (transicion && transicion.resolver) transicion.resolver();
    transicion = null;
    negro = 0;
    if (!activo) { puertaMundo = null; Edificios.salirJugador(); }
  }

  /** Fuera sin transición (arresto, viaje, depuración…). */
  function salirInmediato() {
    if (!activo) return;
    terminar();
    negro = 0;
    transicion = null;
    puertaMundo = null;
  }

  /** Al cargar una partida guardada dentro de un edificio. */
  function restaurar(g) {
    reiniciar();
    if (!g || !Edificios.ficha(g.edificio)) return false;
    const pl = plantillaDe(g.edificio);
    if (!pl) return false;
    const puerta = Edificios.puerta(g.edificio);
    if (Math.hypot(Jugador.x - puerta.x, Jugador.y - puerta.y) > 40) Jugador.colocar(puerta.x, puerta.y);
    Edificios.entrarJugador(g.edificio, true);
    cargar(g.edificio, pl.def.salas[g.sala] ? g.sala : salaInicial(pl), g.modo || 'invitado', { x: g.x, y: g.y });
    return true;
  }

  /** Olvida todo (cambio de partida, salir al menú). */
  function reiniciar() {
    if (transicion && transicion.resolver) transicion.resolver();
    transicion = null;
    negro = 0;
    activo = false;
    actual = null;
    ocupantes.clear();
    forzados.clear();
    visitas.clear();
    objetivo = null;
    pendiente = null;
    puertaMundo = null;
    pasosMundo.length = 0;
    cache.clear();
  }

  /* =================================================================
   * OCUPANTES
   * ================================================================= */
  function idsDentro() {
    const res = new Set();
    if (!actual) return res;
    // Tu habitación del hotel: nadie más
    if (actual.pl.id === 'hotel' && actual.salaId !== 'vestibulo') return res;
    const lista = Edificios.presentes(actual.edId).concat(Edificios.dentro(actual.edId));
    for (const id of lista) {
      const st = Mente.estado(id);
      if (st && st.estado === 'vivo' && !(st.vida && st.vida.viaje)) res.add(id);
    }
    for (const id of forzados) if (vivo(id)) res.add(id);
    for (const id of visitas.keys()) if (vivo(id)) res.add(id);
    return res;
  }

  const esDeLaCasa = (id) => Edificios.duenos(actual.edId).includes(id) || ((actual.def.encargados || []).includes(id));

  function sincronizar(inicial = false) {
    if (!actual) return;
    const quieren = idsDentro();
    for (const [id, o] of ocupantes) {
      if (!quieren.has(id) && !o.saliendo) despedir(o);
    }
    for (const id of quieren) {
      const o = ocupantes.get(id);
      if (o) {
        if (o.saliendo) { o.saliendo = false; o.alfaObj = 1; asignar(o); }
        else if ((o.actividad === 'dormir') !== Acciones.dormido(id)) asignar(o);
        continue;
      }
      const nuevo = crearOcupante(id, inicial);
      if (!nuevo) continue;
      // Vuelve el dueño mientras estás dentro a escondidas
      if (!inicial && actual.modo === 'escondido' && esDeLaCasa(id) && !Acciones.dormido(id) && !pendiente) {
        pendiente = { id, motivo: 'vuelve', t: 1.3 };
      }
    }
  }

  function crearOcupante(id, inicial) {
    const s = actual.sala;
    const o = {
      id, x: s.puerta * TS + 8, y: s.alto - 5, ruta: [], dir: 'arriba', dist: 0, frame: 0, moviendo: false,
      alfa: inicial ? 1 : 0, alfaObj: 1, saliendo: false, actividad: 'pasear', puesto: null, cama: null, enCama: false,
      t: rango(C().cambiarPuestoSeg), fase: Math.random() * 10, nino: Mente.esNino(id), chispa: 0,
    };
    ocupantes.set(id, o);
    if (!asignar(o, inicial)) { ocupantes.delete(id); return null; }
    if (inicial) colocarEnDestino(o);
    return o;
  }

  function despedir(o) {
    o.saliendo = true;
    liberar(o);
    const s = actual.sala;
    o.ruta = buscarRuta(o.x, o.y, s.puerta * TS + 8, s.alto - 4) || [];
    if (!o.ruta.length) o.alfaObj = 0;
  }

  function liberar(o) {
    if (o.cama) { if (o.cama.durmiente === o.id) o.cama.durmiente = null; o.cama = null; }
    if (o.enCama) { o.enCama = false; const a = o.destinoCama; if (a) { o.x = a.x; o.y = a.y; } }
    o.puesto = null;
  }

  const PREFERENCIAS = {
    manana: ['cocinar', 'hornear', 'trabajar', 'forjar', 'tejer', 'escribir', 'leer', 'comer', 'atender'],
    tarde: ['comer', 'leer', 'charlar', 'sentarse', 'tejer', 'calentarse', 'trabajar'],
    noche: ['charlar', 'comer', 'calentarse', 'leer', 'sentarse', 'rezar'],
  };

  /** Le busca sitio y actividad. Devuelve false si no hay dónde ponerle (duerme arriba). */
  function asignar(o, inicial = false) {
    const s = actual.sala;
    liberar(o);
    const ocupado = (p) => [...ocupantes.values()].some((x) => x !== o && x.puesto === p);
    // Dormido: a su cama (o a una libre)
    if (Acciones.dormido(o.id)) {
      const camas = s.muebles.filter((m) => m.def.uso === 'dormir' && m.def.dormir && !m.opts.propia && !m.durmiente);
      const cama = camas.find((m) => m.dueno === o.id) || camas.find((m) => !m.dueno || !vivo(m.dueno) || !idsDentro().has(m.dueno));
      if (!cama) return false;
      o.cama = cama;
      cama.durmiente = o.id;
      o.actividad = 'dormir';
      o.destinoCama = cama.acceso || { x: cama.x + 8, y: cama.y + cama.h * TS + 6 };
      o.destino = o.destinoCama;
      if (!inicial) irA(o, o.destino.x, o.destino.y);
      return true;
    }
    let prefs;
    if (o.nino) prefs = ['jugar', 'comer', 'sentarse'];
    else if ((actual.def.encargados || []).includes(o.id) && s.publico) prefs = (actual.pl.def.trabajo || ['atender']).concat(PREFERENCIAS[partida().momento] || []);
    else prefs = (PREFERENCIAS[partida().momento] || PREFERENCIAS.tarde).slice().sort(() => Math.random() - 0.5);
    let puesto = null;
    for (const a of prefs) {
      const libres = s.puestos.filter((p) => p.actividad === a && !ocupado(p));
      if (libres.length) { puesto = libres[Math.floor(Math.random() * libres.length)]; break; }
    }
    if (!puesto && !o.nino) {
      const libres = s.puestos.filter((p) => !ocupado(p) && !['atender', 'forjar', 'hornear', 'rezar'].includes(p.actividad));
      if (libres.length && Math.random() < 0.7) puesto = libres[Math.floor(Math.random() * libres.length)];
    }
    o.puesto = puesto;
    o.actividad = puesto ? puesto.actividad : (o.nino ? 'jugar' : 'pasear');
    o.destino = puesto ? { x: puesto.x, y: puesto.y } : puntoLibre();
    if (!inicial) irA(o, o.destino.x, o.destino.y);
    return true;
  }

  function colocarEnDestino(o) {
    if (o.destino) { o.x = o.destino.x; o.y = o.destino.y; }
    o.ruta = [];
    if (o.cama) acostar(o);
    else if (o.puesto) o.dir = o.puesto.dir;
  }

  function acostar(o) {
    o.enCama = true;
    o.x = o.cama.x + o.cama.def.dormir.x;
    o.y = o.cama.y + o.cama.def.dormir.y;
  }

  function puntoLibre() {
    const s = actual.sala;
    for (let i = 0; i < 30; i++) {
      const tx = Math.floor(Math.random() * s.W), ty = 3 + Math.floor(Math.random() * (s.H - 4));
      if (celdaLibre(s, tx, ty) && s.alcanzable[ty * s.W + tx]) return { x: tx * TS + 8, y: ty * TS + 10 };
    }
    return { x: s.puerta * TS + 8, y: s.alto - 20 };
  }

  const rango = ([a, b]) => a + Math.random() * (b - a);

  function actualizarOcupante(o, dt) {
    o.alfa += Math.sign(o.alfaObj - o.alfa) * dt / 0.4;
    o.alfa = lim(o.alfa, 0, 1);
    if (o.congelado > 0) { o.congelado -= dt; return; }
    const llego = mover(o, dt, C().velocidadVecino * (o.nino && o.actividad === 'jugar' ? 1.4 : 1));
    if (o.saliendo) {
      if (llego || !o.ruta.length) o.alfaObj = 0;
      if (o.alfa <= 0) ocupantes.delete(o.id);
      return;
    }
    if (llego) {
      if (o.cama) acostar(o);
      else if (o.puesto) o.dir = o.puesto.dir;
    }
    if (o.enCama || o.cama) return;
    // De vez en cuando cambia de sitio (los niños, a menudo)
    o.t -= dt * (o.nino ? 2.2 : 1);
    const fijo = o.puesto && ['atender', 'forjar', 'hornear'].includes(o.actividad) && Math.random() < 0.8;
    if (o.t <= 0 && !o.ruta.length) {
      o.t = rango(C().cambiarPuestoSeg);
      if (!fijo) asignar(o);
    }
    // Lo que se ve de su actividad
    if (!o.ruta.length && o.puesto) {
      o.chispa -= dt;
      if (o.chispa <= 0) {
        o.chispa = 0.5 + Math.random() * 0.8;
        const m = o.puesto.mueble;
        if (o.actividad === 'forjar') chispas(m.x + 8, m.y + 4, 5, '#ffcf60');
        else if (o.actividad === 'trabajar' && m.def.llamas) chispas(m.x + 16, m.y - 4, 3, '#ff9040');
        else if (o.actividad === 'cocinar' || o.actividad === 'hornear') vapor(m.x + m.w * 8, m.y - 6);
        else if (o.actividad === 'charlar' && Math.random() < 0.25) Escenas.icono(o.id, 'bocadillo');
        else if (o.actividad === 'jugar' && Math.random() < 0.2) Escenas.icono(o.id, 'nota');
      }
    }
  }

  function chispas(x, y, n, color) {
    for (let i = 0; i < n && particulas.length < 160; i++) {
      particulas.push({ x, y, vx: (Math.random() - 0.5) * 50, vy: -20 - Math.random() * 40, g: 120, vida: 0, dur: 0.4 + Math.random() * 0.3, color, tam: 1, brilla: true });
    }
  }
  function vapor(x, y) {
    if (particulas.length < 160) particulas.push({ x: x + (Math.random() - 0.5) * 6, y, vx: (Math.random() - 0.5) * 4, vy: -10, g: 0, vida: 0, dur: 1.6, color: 'rgba(230,230,240,0.5)', tam: 2, nube: true });
  }
  function brillos(x, y, n, color = '#ffe9a0') {
    for (let i = 0; i < n && particulas.length < 160; i++) {
      particulas.push({ x: x + (Math.random() - 0.5) * 24, y: y + (Math.random() - 0.5) * 10, vx: (Math.random() - 0.5) * 6, vy: -12 - Math.random() * 16, g: 0, vida: 0, dur: 1.2 + Math.random(), color, tam: 1, brilla: true });
    }
  }

  /* =================================================================
   * LUZ
   * ================================================================= */
  function momento() { return partida() ? partida().momento : 'manana'; }

  function oscuridadObjetivo() {
    const base = (C().oscuridad[momento()] != null ? C().oscuridad[momento()] : 0.4);
    return lim(base + (actual && actual.modo === 'escondido' ? C().oscuridadSigilo : 0), 0, 0.95);
  }

  /** ¿Da luz este mueble ahora? */
  function encendida(m) {
    const l = m.def.luz;
    if (!l || !actual) return false;
    if (actual.sala.vacia) return false;
    if (l.siempre) return true;
    const gente = [...ocupantes.values()].some((o) => !o.saliendo);
    const despiertos = [...ocupantes.values()].some((o) => !o.saliendo && o.actividad !== 'dormir');
    const abierto = actual.sala.publico && Edificios.estadoPuerta(actual.edId) === 'abierta';
    if (l.hogar) return gente || abierto || (actual.modo !== 'escondido' && actual.cobijo);
    if (l.noche) return momento() === 'noche' && (despiertos || abierto || actual.modo === 'invitado');
    return false;
  }

  /** Cuánta luz hay en un punto (0 oscuro … 1 muy iluminado). Lo usa el sigilo. */
  function luzEn(x, y) {
    if (!actual) return 1;
    let v = C().luzAmbiente[momento()] != null ? C().luzAmbiente[momento()] : 0.5;
    for (const m of actual.sala.luces) {
      if (!encendida(m)) continue;
      const l = m.def.luz;
      const d = Math.hypot(x - (m.x + l.dx), y - 10 - (m.y + l.dy));
      v += Math.max(0, 1 - d / l.radio) * 0.9;
    }
    if (momento() !== 'noche') {
      for (const m of actual.sala.ventanas) {
        const d = Math.hypot(x - (m.x + m.w * 8), y - 3 * TS);
        v += Math.max(0, 1 - d / 60) * 0.25;
      }
    }
    if (actual.modo === 'escondido') v -= 0.1;
    return lim(v, 0, 1);
  }

  function colorVidrio() {
    return { manana: '#bfe3f5', tarde: '#f0b878', noche: '#1c2440' }[momento()] || '#bfe3f5';
  }

  /* =================================================================
   * CADA FOTOGRAMA
   * ================================================================= */
  function actualizar(dt) {
    const t0 = performance.now();
    tiempo += dt;
    // Fundido
    if (transicion) {
      transicion.t += dt;
      const f = Math.min(1, transicion.t / transicion.dur);
      negro = transicion.desde + (transicion.hasta - transicion.desde) * facil(f);
      if (f >= 1) { const r = transicion.resolver; transicion = null; if (r) r(); }
    }
    // La puerta del mapa
    if (puertaMundo) {
      const p = puertaMundo;
      p.ab += Math.sign(p.objetivo - p.ab) * Math.min(Math.abs(p.objetivo - p.ab), dt / C().puertaSeg * p.vel);
      if (p.objetivo === 0 && p.ab <= 0.001 && !activo) puertaMundo = null;
    }
    for (let i = pasosMundo.length - 1; i >= 0; i--) { pasosMundo[i].t += dt; if (pasosMundo[i].t > 4) pasosMundo.splice(i, 1); }
    if (!activo || !actual) return;
    if (!partida()) { reiniciar(); return; }
    // Seguridad: si al jugador lo han llevado lejos (arresto, viaje…), ya no está dentro
    if (!transicion && Math.hypot(Jugador.x - actual.puerta.x, Jugador.y - actual.puerta.y) > 90) { salirInmediato(); return; }

    const vel = actual.modo === 'escondido' ? C().velocidadSigilo : C().velocidad;
    const llego = mover(avatar, dt, vel);
    avatar.alfa += Math.sign((escondido > 0 ? 0.4 : 1) - avatar.alfa) * dt * 2;
    avatar.alfa = lim(avatar.alfa, 0.4, 1);
    if (actual.modo === 'escondido' && avatar.moviendo) {
      relojPaso -= dt;
      if (relojPaso <= 0) {
        relojPaso = C().pasosSeg;
        pasos.push({ x: avatar.x + (pasos.length % 2 ? 2 : -2), y: avatar.y, t: 0 });
        if (pasos.length > 24) pasos.shift();
      }
    }
    for (let i = pasos.length - 1; i >= 0; i--) { pasos[i].t += dt; if (pasos[i].t > 2.2) pasos.splice(i, 1); }
    gracia = Math.max(0, gracia - dt);
    escondido = Math.max(0, escondido - dt);

    relojSync -= dt;
    if (relojSync <= 0) { relojSync = 0.5; sincronizar(false); }
    for (const [id, s] of visitas) { if (s - dt <= 0) visitas.delete(id); else visitas.set(id, s - dt); }
    for (const o of [...ocupantes.values()]) actualizarOcupante(o, dt);

    for (let i = particulas.length - 1; i >= 0; i--) {
      const p = particulas[i];
      p.vida += dt;
      if (p.vida >= p.dur) { particulas.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
    }
    oscActual += (oscuridadObjetivo() - oscActual) * (1 - Math.exp(-dt * 1.5));
    centrarCamara(false, dt);

    const libre = !Flujo.ocupado && !Dialogo.abierto && !transicion && !EscenasEvento.activa;
    if (libre) {
      sucesos(dt);
      if (actual.modo === 'escondido') vigilar(dt);
      if (pendiente) {
        pendiente.t -= dt;
        if (pendiente.t <= 0) {
          const r = pendiente;
          pendiente = null;
          if (ocupantes.has(r.id)) Flujo.enInterior((ctx) => reaccionar(r.id, r.motivo, ctx));
        }
      }
      if (llego && objetivo) {
        const o = objetivo;
        objetivo = null;
        Flujo.enInterior((ctx) => usar(o, ctx));
      }
    } else if (llego && objetivo) objetivo = null;
    stats.msLogica = stats.msLogica * 0.9 + (performance.now() - t0) * 0.1;
  }

  /** A escondidas: quien está despierto puede notarte; quien duerme, despertarse. */
  function vigilar(dt) {
    if (gracia > 0 || escondido > 0 || pendiente) return;
    const luz = luzEn(avatar.x, avatar.y);
    for (const o of ocupantes.values()) {
      if (o.saliendo || o.alfa < 0.8) continue;
      const d = Math.hypot(o.x - avatar.x, o.y - avatar.y);
      if (o.actividad === 'dormir') {
        if (avatar.moviendo && d < C().radioDespertar && Math.random() < C().probDespertarSeg * dt) {
          const st = Mente.estado(o.id);
          if (st) st.marcas.despierto = true;   // vida.js lo borra al amanecer
          Escenas.icono(o.id, 'interrogacion');
          UI.mostrarAviso(`${Mente.nombre(o.id)} se remueve en la cama…`);
          asignar(o);
          o.congelado = 1.2;
        }
        continue;
      }
      if (d > C().radioOir) continue;
      const p = C().probNotarSeg * dt * (0.25 + luz) * (1 - d / C().radioOir) * (avatar.moviendo ? 1 : C().factorQuieto);
      if (Math.random() < p) { pendiente = { id: o.id, motivo: 'nota', t: 0 }; return; }
    }
  }

  /** Ruido (una tirada fallida): quien esté despierto cerca puede venir. */
  function ruido(factor = C().ruidoAlFallar) {
    const luz = luzEn(avatar.x, avatar.y);
    for (const o of ocupantes.values()) {
      if (o.saliendo || o.actividad === 'dormir') continue;
      const d = Math.hypot(o.x - avatar.x, o.y - avatar.y);
      if (d > C().radioOir * 1.8) continue;
      if (Math.random() < lim(0.25 * factor * (0.4 + luz) * (1 - d / (C().radioOir * 1.8)), 0, 0.95)) return o.id;
    }
    return null;
  }

  /** Quien te ve hacer algo feo estando dentro como invitado o en un edificio público. */
  function testigoDe() {
    const luz = luzEn(avatar.x, avatar.y);
    for (const o of ocupantes.values()) {
      if (o.saliendo || o.actividad === 'dormir' || o.nino) continue;
      const d = Math.hypot(o.x - avatar.x, o.y - avatar.y);
      if (Math.random() < lim(0.35 + 0.4 * luz - d / 400, 0.05, 0.9)) return o.id;
    }
    return null;
  }

  /* ---------- Pequeños sucesos dentro ---------- */
  function sucesos(dt) {
    relojSuceso -= dt;
    if (relojSuceso > 0) return;
    relojSuceso = rango(C().sucesoSeg);
    if (Math.random() > C().probSuceso || Escenas.activa) return;
    lanzarSuceso();
  }

  function lanzarSuceso(id = null) {
    if (!actual) return null;
    const pid = actual.pl.id;
    const despiertos = [...ocupantes.values()].filter((o) => !o.saliendo && o.actividad !== 'dormir' && !o.nino && !o.ruta.length);
    const zona = Viaje.zonaActual();
    const candidatos = D.SUCESOS.filter((s) => (!id || s.id === id) && (s.donde === '*' || s.donde.includes(pid)) &&
      (!s.minimo || despiertos.length >= s.minimo) &&
      (!s.buscado || ['buscado', 'sospechoso'].includes(Justicia.estadoReputacion(zona))));
    if (!candidatos.length) return null;
    const s = elegirPeso(candidatos.map((c) => [c, c.peso || 1]), Math.random);
    if (s.id === 'inspeccion') {
      const guardia = Agendas.autoridades().find((a) => vivo(a) && Mente.definicion(a).zona === zona && !ocupantes.has(a));
      if (!guardia) return null;
      visitas.set(guardia, 9);
      sincronizar(false);
      const o = ocupantes.get(guardia);
      if (!o) return null;
      if (s.aviso) Avisos.mostrar(s.aviso);
      setTimeout(() => {
        if (!activo || !ocupantes.has(guardia)) return;
        Escenas.icono(guardia, 'interrogacion');
        const visto = escondido <= 0 && Math.random() < 0.35 + luzEn(avatar.x, avatar.y) * 0.5;
        if (visto && Justicia.estadoReputacion(zona) === 'buscado') {
          Escenas.icono(guardia, 'exclamacion');
          if (Justicia.pedir({ tipo: 'arresto', quien: guardia, zona })) UI.mostrarAviso(`¡${Mente.nombre(guardia)} te ha reconocido!`);
        } else if (visto && actual && actual.modo === 'escondido') pendiente = { id: guardia, motivo: 'nota', t: 0.4 };
      }, 2200);
      return s.id;
    }
    const [a, b] = despiertos.sort(() => Math.random() - 0.5);
    if (!a || !b) return null;
    const frases = s.frases || [];
    Escenas.reproducir({
      animacion: s.animacion, actor: a.id, objetivo: b.id, resultado: s.resultado || 'neutro',
      textos: frases.length ? [{ en: 'actor', texto: frases[Math.floor(Math.random() * frases.length)], color: '#f1e8d0' }] : [],
    });
    if (s.id === 'pelea') {
      Mente.ajustarEmocion(a.id, 'rabia', 8);
      Mente.ajustarEmocion(b.id, 'rabia', 8);
    }
    if (s.aviso) Avisos.mostrar(s.aviso);
    return s.id;
  }

  /* ---------- Cámara ---------- */
  function centrarCamara(inmediato, dt = 0) {
    const s = sala();
    if (!s) return;
    const v = Mundo.vistaCamara();
    const fev = EscenasEvento.foco, fe = Escenas.foco;
    const f = fev || fe || avatar;
    const eje = (pos, tam, total, mi, ma) => (total + ma - mi <= tam ? (mi + total + ma) / 2 - tam / 2 : lim(pos - tam / 2, mi, total + ma - tam));
    const ox = eje(f.x, v.ancho, s.ancho, -8, 8), oy = eje(f.y - 8, v.alto, s.alto, -4, 14);
    if (inmediato) { camara.x = ox; camara.y = oy; return; }
    const k = 1 - Math.exp(-dt * 5);
    camara.x += (ox - camara.x) * k;
    camara.y += (oy - camara.y) * k;
  }

  /* =================================================================
   * DIBUJO
   * ================================================================= */
  function contexto() {
    if (!lienzo) lienzo = document.getElementById('lienzo-juego');
    return lienzo ? lienzo.getContext('2d') : null;
  }

  function color(c, pal) {
    if (c === '@vidrio') return colorVidrio();
    if (c === '@runa') return `rgba(140, 220, 255, ${(0.45 + 0.4 * Math.sin(tiempo * 2)).toFixed(2)})`;
    return pal[c] || c;
  }

  function pintarCapas(g, capas, ox, oy, pal) {
    for (const [x, y, w, h, c] of capas) {
      g.fillStyle = color(c, pal);
      g.fillRect(ox + x, oy + y, w, h);
    }
  }

  /** Suelo y pared del fondo, pintados una vez por sala. */
  function pintarFondo(s) {
    const M = 8;
    const c = document.createElement('canvas');
    c.width = s.ancho + M * 2;
    c.height = s.alto + M * 2;
    const g = c.getContext('2d');
    const rng = Util.crearRNG(hashTexto(s.clave || s.edId + s.salaId) + 7);
    g.translate(M, M);
    // Suelo
    const su = s.suelo;
    g.fillStyle = su.base;
    g.fillRect(0, 2 * TS, s.ancho, s.alto - 2 * TS);
    if (su.patron === 'tablas') {
      for (let y = 2 * TS, f = 0; y < s.alto; y += 6, f++) {
        let x = -Math.floor(rng() * 30);
        while (x < s.ancho) {
          const l = 22 + Math.floor(rng() * 20);
          g.fillStyle = su.vetas[Math.floor(rng() * su.vetas.length)];
          g.fillRect(x, y, l, 6);
          g.fillStyle = su.junta;
          g.fillRect(x, y, 1, 6);
          x += l;
        }
        g.fillStyle = su.junta;
        g.fillRect(0, y, s.ancho, 1);
      }
    } else if (su.patron === 'losas') {
      const t = su.tam || 16;
      for (let y = 2 * TS, f = 0; y < s.alto; y += t, f++) {
        for (let x = (f % 2) * (t / 2) - t; x < s.ancho; x += t) {
          g.fillStyle = su.vetas[Math.floor(rng() * su.vetas.length)];
          g.fillRect(x, y, t, t);
          g.fillStyle = su.junta;
          g.fillRect(x, y, t, 1);
          g.fillRect(x, y, 1, t);
        }
      }
    } else {
      for (let i = 0; i < s.W * s.H * 5; i++) {
        g.fillStyle = su.vetas[Math.floor(rng() * su.vetas.length)];
        g.fillRect(Math.floor(rng() * s.ancho), 2 * TS + Math.floor(rng() * (s.alto - 2 * TS)), 1 + Math.floor(rng() * 3), 1);
      }
      for (let i = 0; i < s.W * 2; i++) {
        g.fillStyle = su.junta;
        g.fillRect(Math.floor(rng() * s.ancho), 2 * TS + Math.floor(rng() * (s.alto - 2 * TS)), 2, 1);
      }
    }
    // Sombra de la pared sobre el suelo
    g.fillStyle = 'rgba(0, 0, 0, 0.22)';
    g.fillRect(0, 2 * TS, s.ancho, 4);
    g.fillStyle = 'rgba(0, 0, 0, 0.1)';
    g.fillRect(0, 2 * TS + 4, s.ancho, 4);
    // Pared del fondo
    const pa = s.pared, alto = 2 * TS;
    g.fillStyle = pa.cara;
    g.fillRect(0, 0, s.ancho, alto);
    switch (pa.patron) {
      case 'yeso':
        for (let i = 0; i < s.W * 3; i++) { g.fillStyle = pa.sombra; g.fillRect(Math.floor(rng() * s.ancho), 4 + Math.floor(rng() * 20), 2 + Math.floor(rng() * 4), 1); }
        g.fillStyle = pa.viga; g.fillRect(0, 0, s.ancho, 3);
        for (let x = 0; x < s.ancho; x += 48) g.fillRect(x, 0, 3, alto - 4);
        break;
      case 'adobe':
        for (let i = 0; i < s.W * 4; i++) { g.fillStyle = rng() < 0.5 ? pa.sombra : '#e0b480'; g.fillRect(Math.floor(rng() * s.ancho), 2 + Math.floor(rng() * 24), 3 + Math.floor(rng() * 5), 2); }
        break;
      case 'troncos':
        for (let y = 0; y < alto - 4; y += 6) { g.fillStyle = pa.sombra; g.fillRect(0, y + 5, s.ancho, 1); g.fillStyle = '#8e6440'; g.fillRect(0, y, s.ancho, 1); }
        break;
      case 'sillares':
        for (let y = 0, f = 0; y < alto - 4; y += 8, f++) {
          for (let x = (f % 2) * 8 - 16; x < s.ancho; x += 16) {
            g.fillStyle = rng() < 0.5 ? pa.cara : pa.sombra;
            g.fillRect(x + 1, y + 1, 15, 7);
            g.fillStyle = pa.borde; g.fillRect(x, y, 16, 1); g.fillRect(x, y, 1, 8);
          }
        }
        break;
      case 'lona':
        for (let x = 0; x < s.ancho; x += 8) { g.fillStyle = pa.sombra; g.fillRect(x, 0, 3, alto); }
        g.fillStyle = pa.borde; g.fillRect(0, 0, s.ancho, 2);
        break;
      case 'roca':
        for (let i = 0; i < s.W * 3; i++) { g.fillStyle = rng() < 0.5 ? pa.sombra : '#6e6a66'; g.fillRect(Math.floor(rng() * s.ancho), Math.floor(rng() * 26), 4 + Math.floor(rng() * 8), 3 + Math.floor(rng() * 4)); }
        break;
      case 'tablones':
        for (let x = 0; x < s.ancho; x += 8) { g.fillStyle = (x / 8) % 2 ? pa.cara : pa.sombra; g.fillRect(x, 0, 8, alto); g.fillStyle = pa.borde; g.fillRect(x, 0, 1, alto); }
        break;
      default: break;
    }
    g.fillStyle = pa.zocalo;
    g.fillRect(0, alto - 4, s.ancho, 4);
    g.fillStyle = pa.borde;
    g.fillRect(0, alto - 1, s.ancho, 1);
    if (s.vacia) {   // polvo y grietas
      g.fillStyle = 'rgba(200, 190, 170, 0.12)';
      for (let i = 0; i < s.W * 4; i++) g.fillRect(Math.floor(rng() * s.ancho), 2 * TS + Math.floor(rng() * (s.alto - 2 * TS)), 3, 2);
      g.fillStyle = pa.borde;
      for (let i = 0; i < 4; i++) { const x = Math.floor(rng() * s.ancho); g.fillRect(x, 6, 1, 8); g.fillRect(x + 1, 13, 1, 6); }
    }
    return c;
  }

  /** Dibuja el interior entero (en lugar del mapa). */
  function dibujar() {
    const g = contexto();
    const s = sala();
    if (!g || !s) return;
    const t0 = performance.now();
    const v = Mundo.vistaCamara();
    const W = v.ancho, H = v.alto;
    const sac = Math.max(Escenas.sacudida, EscenasEvento.sacudida);
    const cx = Math.round(camara.x + (sac ? (Math.random() - 0.5) * sac * 4 : 0)), cy = Math.round(camara.y + (sac ? (Math.random() - 0.5) * sac * 3 : 0));
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#07060a';
    g.fillRect(0, 0, W, H);
    g.drawImage(s.lienzo, -8 - cx, -8 - cy);
    // Lo que está en el suelo y en la pared
    for (const m of s.muebles) if (m.plano) pintarMueble(g, m, cx, cy);
    for (const m of s.muebles) if (m.pared) pintarMueble(g, m, cx, cy);
    EscenasEvento.dibujarSuelo(g, cx, cy);
    for (const p of pasos) {
      g.globalAlpha = Math.max(0, 0.5 * (1 - p.t / 2.2));
      g.fillStyle = '#2a1e18';
      g.fillRect(Math.round(p.x - cx), Math.round(p.y - cy), 2, 1);
    }
    g.globalAlpha = 1;
    // Por profundidad
    const lista = [];
    for (const m of s.muebles) if (!m.plano && !m.pared) lista.push({ y: m.ySort, dibujar: (gg) => pintarMueble(gg, m, cx, cy) });
    for (const o of ocupantes.values()) if (!o.enCama) lista.push({ y: o.y, dibujar: (gg) => pintarOcupante(gg, o, cx, cy) });
    if (!avatar.cama) lista.push({ y: avatar.y, dibujar: (gg) => pintarAvatar(gg, cx, cy) });
    lista.push({ y: Escenas.entidad.y, dibujar: (gg) => Escenas.entidad.dibujar(gg, cx, cy) });
    for (const e of EscenasEvento.entidades()) lista.push({ y: e.y, dibujar: (gg) => e.dibujar(gg, cx, cy) });
    lista.sort((a, b) => a.y - b.y);
    for (const e of lista) e.dibujar(g);
    pintarFrente(g, s, cx, cy);
    // Partículas normales
    for (const p of particulas) if (!p.brilla) pintarParticula(g, p, cx, cy);
    pintarLuz(g, s, cx, cy, W, H);
    for (const p of particulas) if (p.brilla) pintarParticula(g, p, cx, cy);
    // Encima de la oscuridad: quien duerme (zzz), resaltado, escenas
    for (const o of ocupantes.values()) {
      if (o.actividad === 'dormir' && o.enCama && o.alfa > 0.5) Escenas.dibujarIcono(g, 'zzz', Math.round(o.x - cx) + 4, Math.round(o.y - cy) - 34 + Math.round(Math.sin(tiempo * 2 + o.fase)), 0.9);
    }
    pintarResaltado(g, cx, cy);
    EscenasEvento.dibujarAmbiente(g, cx, cy);
    Escenas.dibujarEncima(g, cx, cy);
    EscenasEvento.dibujarEncima(g, cx, cy);
    const zoom = EscenasEvento.zoom;
    if (zoom > 1.002) {
      const w = W / zoom, h = H / zoom;
      g.imageSmoothingEnabled = false;
      g.drawImage(g.canvas, (W - w) / 2, (H - h) / 2, w, h, 0, 0, W, H);
    }
    // Rótulo de la sala
    g.font = '7px monospace';
    g.fillStyle = 'rgba(0, 0, 0, 0.55)';
    const rotulo = `${actual.def.nombre}${actual.modo === 'escondido' ? ' · a escondidas' : ''}`;
    g.fillRect(4, H - 12, g.measureText(rotulo).width + 6, 10);
    g.fillStyle = actual.modo === 'escondido' ? '#c8b0ff' : '#f1e8d0';
    g.textBaseline = 'top';
    g.fillText(rotulo, 7, H - 11);
    stats.msDibujo = stats.msDibujo * 0.9 + (performance.now() - t0) * 0.1;
    stats.dibujos++;
  }

  function pintarMueble(g, m, cx, cy) {
    const ox = m.x - cx, oy = m.y - cy;
    if (ox + m.w * TS < -40 || oy > g.canvas.height + 40 || ox > g.canvas.width + 40) return;
    const luz = m.def.luz && encendida(m);
    pintarCapas(g, m.capas, ox, oy, m.pal);
    if (luz && m.def.capasLuz) pintarCapas(g, m.def.capasLuz, ox, oy, m.pal);
    if (m.def.llamas && (luz || m.def.luz.siempre)) {
      const cols = m.def.colorLlama || ['#fff1a8', '#ffb040', '#e05020'];
      for (const [x, y, t] of m.def.llamas) {
        const a = Math.sin(tiempo * 9 + x) * 1.2;
        g.fillStyle = cols[2]; g.fillRect(ox + x - t / 2, oy + y - t + a * 0.3, t, t + 1);
        g.fillStyle = cols[1]; g.fillRect(ox + x - t / 2 + 1, oy + y - t - 1 + a, Math.max(1, t - 2), t);
        g.fillStyle = cols[0]; g.fillRect(ox + x - 1, oy + y - t + a, 2, Math.max(1, t - 2));
      }
    }
    if (m.def.brillo && Math.sin(tiempo * 3 + m.n) > 0.85) { g.fillStyle = '#fff8d0'; g.fillRect(ox + 6, oy + 6, 1, 1); g.fillRect(ox + 5, oy + 7, 3, 1); }
    // Cama: quien duerme en ella, tapado
    const quien = m.durmiente && (m.durmiente === 'jugador' || (ocupantes.get(m.durmiente) && ocupantes.get(m.durmiente).enCama)) ? m.durmiente : null;
    if (quien && m.def.dormir) {
      const ap = quien === 'jugador' ? Jugador.apariencia : Habitantes.apariencia(quien);
      if (ap) Jugador.dibujarEn(g, ap, 'abajo', 0, ox + m.def.dormir.x, oy + m.def.dormir.y);
      if (m.def.encima) pintarCapas(g, m.def.encima, ox, oy, m.pal);
    }
    // De luto: un lazo negro en la cabecera
    if (m.dueno && m.def.uso === 'dormir' && !vivo(m.dueno)) {
      g.fillStyle = CONTORNO; g.fillRect(ox + 6, oy + 1, 4, 3); g.fillRect(ox + 5, oy + 4, 2, 2); g.fillRect(ox + 9, oy + 4, 2, 2);
    }
  }

  function pintarFrente(g, s, cx, cy) {
    const pa = s.pared;
    // Paredes de los lados
    g.fillStyle = pa.borde;
    g.fillRect(-6 - cx, -2 - cy, 6, s.alto + 10);
    g.fillRect(s.ancho - cx, -2 - cy, 6, s.alto + 10);
    g.fillStyle = pa.zocalo;
    g.fillRect(-5 - cx, -2 - cy, 3, s.alto + 10);
    g.fillRect(s.ancho + 2 - cx, -2 - cy, 3, s.alto + 10);
    // Pared de abajo, con el hueco de la puerta
    const px = s.puerta * TS;
    g.fillStyle = pa.zocalo;
    g.fillRect(-6 - cx, s.alto - cy, px + 6, 8);
    g.fillRect(px + TS - cx, s.alto - cy, s.ancho - px - TS + 6, 8);
    g.fillStyle = pa.cara;
    g.fillRect(-6 - cx, s.alto - cy, px + 6, 2);
    g.fillRect(px + TS - cx, s.alto - cy, s.ancho - px - TS + 6, 2);
    // Umbral y hoja de la puerta (entornada hacia dentro)
    g.fillStyle = '#0c0a10';
    g.fillRect(px - cx, s.alto - cy, TS, 8);
    const luzFuera = { manana: 'rgba(255, 240, 200, 0.35)', tarde: 'rgba(255, 190, 120, 0.3)', noche: 'rgba(120, 140, 220, 0.18)' }[momento()];
    g.fillStyle = luzFuera;
    g.fillRect(px + 2 - cx, s.alto + 1 - cy, TS - 4, 7);
    g.fillStyle = '#5e3a22';
    g.fillRect(px + TS - cx, s.alto - 10 - cy, 3, 12);
    g.fillStyle = '#8a5a34';
    g.fillRect(px + TS + 1 - cx, s.alto - 9 - cy, 1, 10);
    if (s.salida) { g.fillStyle = '#b07a48'; g.fillRect(px + 4 - cx, s.alto + 2 - cy, 8, 1); g.fillRect(px + 6 - cx, s.alto + 4 - cy, 4, 1); }
  }

  function pintarParticula(g, p, cx, cy) {
    const f = p.vida / p.dur;
    g.globalAlpha = Math.max(0, p.nube ? 0.5 * (1 - f) : 1 - f);
    g.fillStyle = p.color;
    g.fillRect(Math.round(p.x - cx), Math.round(p.y - cy), p.tam, p.tam);
    g.globalAlpha = 1;
  }

  function sombra(g, sx, sy) {
    g.fillStyle = 'rgba(10, 8, 12, 0.32)';
    g.beginPath();
    g.ellipse(sx, sy, 6, 2.5, 0, 0, Util.TAU);
    g.fill();
  }

  function pintarAvatar(g, cx, cy) {
    const sx = Math.round(avatar.x - cx), sy = Math.round(avatar.y - cy);
    const pose = Escenas.pose('jugador');
    const ox = pose && pose.enEscena ? Math.round(pose.ox) : 0, oy = pose && pose.enEscena ? Math.round(pose.oy) : 0;
    sombra(g, sx + ox, sy + oy);
    let p = pose;
    if (!p && actual.modo === 'escondido') p = { dx: 0, dy: 0, rot: 0, escalaY: 0.86, alfa: 1 };
    Escenas.dibujarCuerpo(g, Jugador.apariencia, (pose && pose.dir) || avatar.dir, pose && pose.frame != null && !avatar.moviendo ? pose.frame : avatar.frame, sx, sy, p, avatar.alfa);
  }

  function pintarOcupante(g, o, cx, cy) {
    if (EscenasEvento.oculta(o.id)) return;
    const ap = Habitantes.apariencia(o.id);
    if (!ap || o.alfa <= 0.01) return;
    const sx = Math.round(o.x - cx), sy = Math.round(o.y - cy);
    const pose = Escenas.pose(o.id);
    g.globalAlpha = o.alfa;
    sombra(g, sx + Math.round((pose && pose.ox) || 0), sy + Math.round((pose && pose.oy) || 0));
    g.globalAlpha = 1;
    let p = pose;
    let dy = 0;
    if (!p && !o.ruta.length) {
      if (o.actividad === 'jugar') dy = -Math.round(Math.abs(Math.sin(tiempo * 7 + o.fase)) * 2);
      else if (o.actividad === 'comer' || o.actividad === 'forjar') dy = Math.round(Math.sin(tiempo * (o.actividad === 'forjar' ? 10 : 3) + o.fase));
      if (['rezar', 'sentarse', 'calentarse'].includes(o.actividad) || dy) p = { dx: 0, dy, rot: 0, escalaY: ['rezar', 'sentarse', 'calentarse'].includes(o.actividad) ? 0.86 : 1, alfa: 1 };
    }
    Escenas.dibujarCuerpo(g, ap, (pose && pose.dir) || o.dir, pose && pose.frame != null && !o.ruta.length ? pose.frame : o.frame, sx, sy, p, o.alfa);
  }

  function pintarResaltado(g, cx, cy) {
    if (!resaltado) return;
    const ay = Math.round(Math.sin(tiempo * 6));
    let x, y;
    if (resaltado.tipo === 'persona') {
      const o = ocupantes.get(resaltado.ref);
      if (!o) return;
      x = Math.round(o.x - cx); y = Math.round(o.y - cy) - (o.enCama ? 22 : 38);
    } else if (resaltado.tipo === 'mueble') {
      const m = resaltado.ref;
      x = Math.round((m.caja.x0 + m.caja.x1) / 2 - cx); y = Math.round(m.caja.y0 - cy) - 6;
      g.strokeStyle = 'rgba(255, 241, 168, 0.5)';
      g.strokeRect(Math.round(m.caja.x0 - cx) + 0.5, Math.round(m.caja.y0 - cy) + 0.5, m.caja.x1 - m.caja.x0 - 1, m.caja.y1 - m.caja.y0 - 1);
    } else if (resaltado.tipo === 'puerta') {
      const s = sala();
      x = s.puerta * TS + 8 - cx; y = s.alto - 14 - cy;
    } else return;
    g.fillStyle = '#fff1a8';
    g.fillRect(x - 2, y + ay, 5, 1);
    g.fillRect(x - 1, y + 1 + ay, 3, 1);
    g.fillRect(x, y + 2 + ay, 1, 1);
  }

  /** Penumbra, luces de las lámparas y del hogar, luz de las ventanas. */
  function pintarLuz(g, s, cx, cy, W, H) {
    if (!lienzoLuz) lienzoLuz = document.createElement('canvas');
    if (lienzoLuz.width !== W || lienzoLuz.height !== H) { lienzoLuz.width = W; lienzoLuz.height = H; }
    const l = lienzoLuz.getContext('2d');
    l.globalCompositeOperation = 'source-over';
    l.clearRect(0, 0, W, H);
    l.fillStyle = `rgba(6, 8, 20, ${oscActual.toFixed(3)})`;
    l.fillRect(0, 0, W, H);
    l.globalCompositeOperation = 'destination-out';
    const encendidas = s.luces.filter(encendida);
    for (const m of encendidas) {
      const L = m.def.luz;
      const x = m.x + L.dx - cx, y = m.y + L.dy - cy;
      const r = L.radio * (1 + Math.sin(tiempo * 7 + m.n) * 0.03);
      const gr = l.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(0,0,0,0.95)');
      gr.addColorStop(0.55, 'rgba(0,0,0,0.55)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      l.fillStyle = gr;
      l.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const fuerzaVentana = { manana: 0.85, tarde: 0.7, noche: 0.25 }[momento()] || 0.5;
    for (const m of s.ventanas) {
      const [vx, vy, vw, vh] = m.def.vidrio;
      const x = m.x + vx - cx, y = m.y + vy - cy;
      l.fillStyle = `rgba(0,0,0,${fuerzaVentana})`;
      l.fillRect(x, y, vw, vh);
      const fx = x + vw / 2 + 10, fy = 2 * TS - cy + 26;
      const gr = l.createRadialGradient(fx, fy, 0, fx, fy, 46);
      gr.addColorStop(0, `rgba(0,0,0,${(fuerzaVentana * 0.8).toFixed(2)})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      l.fillStyle = gr;
      l.fillRect(fx - 46, fy - 46, 92, 92);
    }
    // Un poco de luz donde estás (para verte a ti mismo)
    {
      const x = avatar.x - cx, y = avatar.y - cy - 10;
      const gr = l.createRadialGradient(x, y, 0, x, y, 30);
      gr.addColorStop(0, 'rgba(0,0,0,0.35)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      l.fillStyle = gr;
      l.fillRect(x - 30, y - 30, 60, 60);
    }
    g.drawImage(lienzoLuz, 0, 0);
    // Brillo cálido de las luces y haces de las ventanas
    g.globalCompositeOperation = 'lighter';
    for (const m of encendidas) {
      const L = m.def.luz;
      const x = m.x + L.dx - cx, y = m.y + L.dy - cy, r = L.radio * 0.8;
      const [rr, gg, bb] = L.rgb;
      const a = (0.1 + 0.12 * oscActual) * (1 + Math.sin(tiempo * 9 + m.n) * 0.08);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${rr},${gg},${bb},${a.toFixed(3)})`);
      gr.addColorStop(1, `rgba(${rr},${gg},${bb},0)`);
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const haz = { manana: [255, 244, 210, 0.07], tarde: [255, 176, 100, 0.08], noche: [140, 160, 255, 0.04] }[momento()];
    for (const m of s.ventanas) {
      const [vx, vy, vw, vh] = m.def.vidrio;
      const x = m.x + vx - cx, y = m.y + vy - cy;
      const col = m.def.color ? [200, 160, 255, haz[3] * 1.4] : haz;
      g.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${col[3]})`;
      g.beginPath();
      g.moveTo(x, y + vh);
      g.lineTo(x + vw, y + vh);
      g.lineTo(x + vw + 26, y + vh + 46);
      g.lineTo(x + 8, y + vh + 46);
      g.closePath();
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    // Viñeta (más cerrada a escondidas)
    const vin = actual.modo === 'escondido' ? 0.65 : 0.45;
    const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
    gr.addColorStop(0, 'rgba(4, 4, 10, 0)');
    gr.addColorStop(1, `rgba(4, 4, 10, ${vin})`);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }

  /** El fundido o el telón, encima de todo (mapa o interior). */
  function dibujarTransicion() {
    if (negro <= 0.001) return;
    const g = contexto();
    if (!g) return;
    const W = g.canvas.width, H = g.canvas.height;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (tipoNegro === 'telon') {
      const h = Math.ceil(H / 2 * negro);
      g.fillStyle = '#050408';
      g.fillRect(0, 0, W, h);
      g.fillRect(0, H - h, W, h);
      g.fillStyle = 'rgba(140, 110, 200, 0.6)';
      if (negro < 0.98) { g.fillRect(0, h - 1, W, 1); g.fillRect(0, H - h, W, 1); }
    } else {
      g.fillStyle = `rgba(5, 4, 8, ${negro.toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
  }

  /* ---------- En el mapa: la puerta abierta y las huellas de pasos ---------- */
  function sembrarPasosMundo(puerta, rect) {
    const dx = (rect ? rect.x + rect.w / 2 : puerta.x) - Jugador.x, dy = (rect ? rect.base : puerta.y) - Jugador.y;
    for (let i = 0; i < 5; i++) {
      const t = i / 5;
      pasosMundo.push({ x: Jugador.x + dx * t + (i % 2 ? 2 : -2), y: Jugador.y + dy * t + 2, t: -i * 0.12 });
    }
  }

  function entidadesMundo() {
    const res = [];
    if (puertaMundo && puertaMundo.ab > 0.01) {
      const p = puertaMundo;
      res.push({
        y: p.rect.base + 0.5,
        dibujar: (g, cx, cy) => {
          const r = p.rect, ab = p.ab;
          const x = Math.round(r.x - cx), y = Math.round(r.y - cy), w = Math.round(r.w), h = Math.round(r.h);
          const abierto = Math.max(1, Math.round(w * ab));
          g.fillStyle = '#120c10';
          g.fillRect(x, y, abierto, h);
          // Luz de dentro de noche
          if (momento() === 'noche') { g.fillStyle = 'rgba(255, 190, 100, 0.35)'; g.fillRect(x, y + 2, abierto, h - 2); }
          // La hoja de la puerta, girada
          g.fillStyle = CONTORNO;
          g.fillRect(x + abierto - 1, y, 3, h);
          g.fillStyle = '#8a5a34';
          g.fillRect(x + abierto, y + 1, Math.max(1, Math.round((w - abierto) * 0.35) + 1), h - 1);
        },
      });
    }
    if (pasosMundo.length) {
      res.push({
        y: -99999,
        dibujar: (g, cx, cy) => {
          for (const p of pasosMundo) {
            if (p.t < 0) continue;
            g.globalAlpha = Math.max(0, 0.6 * (1 - p.t / 4));
            g.fillStyle = '#2a1e18';
            g.fillRect(Math.round(p.x - cx), Math.round(p.y - cy), 2, 1);
            // «Sonido» de los pasos: un aro que se abre
            if (p.t < 0.6) {
              g.strokeStyle = `rgba(200, 180, 255, ${(0.5 * (1 - p.t / 0.6)).toFixed(2)})`;
              g.beginPath();
              g.ellipse(Math.round(p.x - cx) + 1, Math.round(p.y - cy), 2 + p.t * 14, 1 + p.t * 5, 0, 0, Util.TAU);
              g.stroke();
            }
          }
          g.globalAlpha = 1;
        },
      });
    }
    return res;
  }

  /* =================================================================
   * RATÓN
   * ================================================================= */
  function pantallaAInterior(clientX, clientY) {
    const c = contexto().canvas;
    const r = c.getBoundingClientRect();
    return { x: (clientX - r.left) * (c.width / r.width) + Math.round(camara.x), y: (clientY - r.top) * (c.height / r.height) + Math.round(camara.y) };
  }

  /** Qué hay en un punto de la sala: persona, mueble, puerta o nada. */
  function queHay(x, y) {
    const s = sala();
    if (!s) return null;
    let mejor = null, mejorD = Infinity;
    for (const o of ocupantes.values()) {
      if (o.saliendo || o.alfa < 0.5) continue;
      const enCama = o.enCama;
      const dentro = enCama ? Math.abs(x - o.x) <= 8 && y >= o.y - 28 && y <= o.y - 8 : Math.abs(x - o.x) <= 7 && y >= o.y - 26 && y <= o.y + 2;
      if (dentro && Math.abs(y - o.y) < mejorD) { mejorD = Math.abs(y - o.y); mejor = { tipo: 'persona', ref: o.id }; }
    }
    if (mejor) return mejor;
    if (x >= s.puerta * TS - 2 && x <= s.puerta * TS + TS + 2 && y >= s.alto - 12 && y <= s.alto + 10) return { tipo: 'puerta' };
    // Muebles: el de delante primero; lo plano y lo de la pared, al final
    const orden = s.muebles.filter((m) => m.def.uso || m.def.texto || m.def.nombre).sort((a, b) => (a.plano - b.plano) || (b.ySort - a.ySort));
    for (const m of orden) {
      const c = m.caja;
      if (x >= c.x0 && x < c.x1 && y >= c.y0 && y < c.y1 && (m.def.uso || m.def.texto)) return { tipo: 'mueble', ref: m };
    }
    return null;
  }

  function etiqueta(h) {
    if (!h) return null;
    if (h.tipo === 'puerta') return sala().salida ? 'Volver abajo' : 'Salir a la calle';
    if (h.tipo === 'persona') {
      const o = ocupantes.get(h.ref);
      const act = D.ACTIVIDADES[o.actividad] || '';
      return `${Mente.nombre(h.ref)}${act ? ' · ' + act : ''}${o.nino ? ' · un niño' : ''}`;
    }
    const m = h.ref;
    let t = m.def.nombre;
    if (m.durmiente && ocupantes.has(m.durmiente)) t += ` · duerme ${Mente.nombre(m.durmiente)}`;
    if (m.def.uso === 'leer' && m.def.secreto && !Conocimiento.tiene(m.def.secreto)) t += ' · parece importante';
    if (m.dueno && !vivo(m.dueno) && m.def.uso === 'dormir') t += ' · de luto';
    if (m.def.luz && !encendida(m) && !m.def.luz.siempre) t += ' · apagada';
    return t;
  }

  /** El ratón se mueve sobre la sala: resalta y devuelve el texto. */
  function hover(clientX, clientY, bloqueada) {
    if (!activo) return null;
    const p = pantallaAInterior(clientX, clientY);
    resaltado = bloqueada ? null : queHay(p.x, p.y);
    return resaltado ? etiqueta(resaltado) : null;
  }

  function quitarResaltado() { resaltado = null; }

  /** Click en la sala: andar hasta allí y, al llegar, usar lo que hubiera. */
  function click(clientX, clientY) {
    if (!activo || transicion || avatar.cama) return;
    const p = pantallaAInterior(clientX, clientY);
    const h = queHay(p.x, p.y);
    const s = sala();
    let destino = p;
    if (h && h.tipo === 'persona') {
      const o = ocupantes.get(h.ref);
      const lado = avatar.x < o.x ? -1 : 1;
      destino = o.enCama ? (o.cama.acceso || o) : sueloCercano(o.x + lado * 14, o.y);
    } else if (h && h.tipo === 'mueble') destino = h.ref.acceso || sueloCercano(h.ref.x + 8, h.ref.y + h.ref.h * TS + 6);
    else if (h && h.tipo === 'puerta') destino = { x: s.puerta * TS + 8, y: s.alto - 5 };
    const cerca = Math.hypot(destino.x - avatar.x, destino.y - avatar.y) < 3;
    const ok = cerca || irA(avatar, destino.x, destino.y);
    objetivo = ok && h ? Object.assign({}, h) : null;
    if (cerca && objetivo) { const o = objetivo; objetivo = null; Flujo.enInterior((ctx) => usar(o, ctx)); }
  }

  /* =================================================================
   * USAR LO QUE HAY DENTRO (lo llama flow.js en una secuencia)
   * ctx = contextoFlujo(gen) de flow.js
   * ================================================================= */
  const nombreEd = () => actual.def.nombre;
  const lugarMundo = () => ({ zona: Viaje.zonaActual(), x: actual.puerta.x, y: actual.puerta.y });

  /** Dueño adulto vivo al que se le roba (o quien vive/atiende aquí). */
  function victima() {
    const duenos = Edificios.duenos(actual.edId);
    const lista = duenos.length ? duenos : Mente.IDS.filter((id) => actual.def.lugar && (Mente.definicion(id) || {}).casa === actual.def.lugar).concat(actual.def.encargados || []);
    return lista.find((id) => vivo(id) && !Mente.esNino(id)) || null;
  }

  async function mensaje(ctx, titulo, texto) {
    await ctx.esperar(Dialogo.mostrarMensaje({ titulo, texto }), ctx.gen);
    Dialogo.cerrarVentana();
  }

  async function resultado(ctx, o) {
    await ctx.esperar(Dialogo.mostrarResultado(Object.assign({ tipoNombre: 'Dentro', tipoColor: '#9a7a4a', cambios: [] }, o)), ctx.gen);
    Dialogo.cerrarVentana();
  }

  async function usar(o, ctx) {
    if (!activo || !actual) return;
    if (o.tipo === 'puerta') { await salir(ctx); return; }
    if (o.tipo === 'persona') { await conPersona(o.ref, ctx); return; }
    const m = o.ref;
    avatar.dir = m.pared ? 'arriba' : Jugador.direccionHacia(m.x + m.w * 8 - avatar.x, m.y + m.h * 8 - avatar.y);
    const uso = m.def.uso || 'mirar';
    const f = USOS[uso] || USOS.mirar;
    await f(m, ctx);
  }

  async function conPersona(id, ctx) {
    const o = ocupantes.get(id);
    if (!o || !vivo(id)) return;
    avatar.dir = Jugador.direccionHacia(o.x - avatar.x, o.y - avatar.y);
    if (actual.modo === 'escondido') {
      if (Acciones.dormido(id)) {
        // Lo de siempre sobre quien duerme (registrar, robar…); con un niño solo lo no violento
        const hizo = await ctx.menuAcciones(id, 'vivo', ctx.gen);
        Dialogo.cerrarVentana();
        if (hizo && ocupantes.has(id) && !Acciones.dormido(id)) pendiente = { id, motivo: 'nota', t: 0.3 };
        return;
      }
      await reaccionar(id, 'nota', ctx);
      return;
    }
    if (!o.enCama) o.dir = Jugador.direccionHacia(avatar.x - o.x, avatar.y - o.y);
    if (Acciones.dormido(id)) {
      UI.mostrarAviso(`${Mente.nombre(id)} duerme. Mejor no despertarle.`);
      return;
    }
    o.congelado = 6;
    await ctx.conversar(id, ctx.gen);
    Dialogo.cerrarVentana();
  }

  /* ---------- Cada uso ---------- */
  const USOS = {
    async mirar(m) {
      UI.mostrarAviso(m.def.texto || m.def.nombre);
    },

    async dormir(m, ctx) { await dormirEn(m, ctx); },

    async cofreHotel(m, ctx) {
      if (!Hotel.tieneHabitacion()) { UI.mostrarAviso('Este cofre es de quien alquile la habitación.'); return; }
      await Hotel.abrirCofre(ctx.esperar, ctx.actualizarVista, ctx.guardar, ctx.gen);
      Dialogo.cerrarVentana();
    },

    async cofre(m, ctx) { await robar(m, ctx, 'cofre'); },
    async rebuscar(m, ctx) { await robar(m, ctx, 'rebuscar'); },
    async valioso(m, ctx) { await robar(m, ctx, 'valioso'); },

    async mesa(m, ctx) {
      const clave = `${actual.edId}:mesa`;
      const gente = [...ocupantes.values()].filter((o) => !o.saliendo && o.actividad !== 'dormir' && !o.nino);
      if (actual.modo === 'escondido') { await robar(m, ctx, 'rebuscar'); return; }
      if (!gente.length || partida().momento === 'manana' || usadoHoy(clave)) { UI.mostrarAviso(m.def.texto); return; }
      marcarUsado(clave);
      for (const o of gente) { Mente.aplicarEfecto(o.id, { opinion: 2 }); Escenas.icono(o.id, 'corazon'); }
      Estado.registrar({ tipo: 'sistema', titulo: `Compartes la mesa en ${nombreEd()}`, texto: `Con ${gente.map((o) => Mente.nombre(o.id)).join(', ')}.` });
      await mensaje(ctx, nombreEd(), `Te sientas a la mesa con ${gente.map((o) => Mente.nombre(o.id)).join(' y ')}. Pan, algo caliente y conversación. Se te quedan mirando con algo más de simpatía.`);
      await ctx.pasarTiempo(1, ctx.gen);
    },

    async calentarse(m, ctx) {
      if (actual.modo === 'escondido') { UI.mostrarAviso('No es momento de ponerse cómodo.'); return; }
      if (!encendida(m) && !(m.def.luz && m.def.luz.siempre)) { UI.mostrarAviso(`${m.def.nombre}: está apagado.`); return; }
      const i = await ctx.esperar(Dialogo.mostrarEvento({
        id: 'fuego', titulo: m.def.nombre, tipoNombre: 'Dentro', tipoColor: '#9a7a4a', texto: m.def.texto,
        opciones: [{ indice: 0, texto: 'Descansar un rato junto al fuego (1 momento)', disponible: true, motivo: '', probabilidad: null },
          { indice: 1, texto: 'Seguir', disponible: true, motivo: '', probabilidad: null }],
      }), ctx.gen);
      Dialogo.cerrarVentana();
      if (i !== 0) return;
      brillos(m.x + 16, m.y, 6, '#ffb040');
      Estado.registrar({ tipo: 'sistema', titulo: `Descansas junto al fuego (${nombreEd()})` });
      await ctx.pasarTiempo(1, ctx.gen);
    },

    async ventana(m, ctx) {
      const p = actual.puerta;
      const fuera = Mente.presentes({ x: p.x, y: p.y, radio: 170 }).filter((id) => !ocupantes.has(id) && Habitantes.visible(id));
      const mom = partida().momento;
      const cielo = { manana: 'Luz clara de mañana.', tarde: 'El sol de la tarde alarga las sombras.', noche: 'Es de noche: apenas se distinguen las siluetas.' }[mom];
      const lineas = [cielo];
      if (fuera.length) lineas.push(`Ves pasar a ${fuera.slice(0, 4).map((id) => Mente.nombre(id) + (Agendas.esAutoridad(id) ? ' (de guardia)' : '')).join(', ')}${fuera.length > 4 ? '…' : ''}.`);
      else lineas.push('No se ve a nadie fuera.');
      const zona = Viaje.zonaActual();
      if (Justicia.estadoReputacion(zona) === 'buscado' && fuera.some((id) => Agendas.esAutoridad(id))) lineas.push('La guardia ronda demasiado cerca. Mejor no salir todavía.');
      if (m.def.color) lineas.unshift('La luz entra roja, verde y dorada por los cristales.');
      await mensaje(ctx, 'Por la ventana', lineas.join('\n'));
    },

    async leer(m, ctx) { await leer(m, ctx); },

    async esconderse(m, ctx) {
      avatar.x = m.acceso ? m.acceso.x : avatar.x;
      avatar.y = m.acceso ? m.acceso.y : avatar.y;
      escondido = 3;
      UI.mostrarAviso(m.def.escondite ? 'Te metes en el hueco y cierras la trampilla…' : 'Te escondes y esperas…');
      const pasarRato = actual.modo === 'escondido';
      if (!pasarRato) { await pausa(1.2); escondido = 0; UI.mostrarAviso('Nadie te busca. Sales de tu escondite.'); return; }
      escondido = 999;
      try {
        await ctx.pasarTiempo(ConfigMundo.edificios.esconderMomentos, ctx.gen);
      } finally { escondido = 0; }
      if (!activo || partida().terminada) return;
      sincronizar(false);
      // ¿Te encuentran los de la casa al volver?
      const aqui = [...ocupantes.values()].filter((o) => !o.saliendo && !o.nino && o.actividad !== 'dormir' && esDeLaCasa(o.id));
      const prob = ConfigMundo.edificios.probVerteEscondido * (m.def.escondite ? 0.5 : 1);
      pendiente = null;
      gracia = C().graciaSeg;
      if (aqui.length && Estado.aleatorio() < prob) { await reaccionar(aqui[0].id, 'escondite', ctx); return; }
      UI.mostrarAviso(aqui.length ? 'Nadie te ha visto. Sigues dentro.' : 'Pasa el rato. Sigues dentro, sin que nadie lo sepa.');
    },

    async paso(m, ctx) {
      const a = m.opts.a;
      if (!a || !actual.pl.def.salas[a]) return;
      if (a === 'habitacion' && actual.pl.id === 'hotel' && !Hotel.tieneHabitacion()) {
        UI.mostrarAviso('Arriba solo suben los huéspedes: alquila una habitación en el mostrador.');
        return;
      }
      await cambiarSala(a, ctx);
    },

    async menu(m, ctx) {
      if (actual.modo === 'escondido') { await robar(m, ctx, 'rebuscar'); return; }
      await Edificios.menuDentro(actual.edId, ctx, m.def.nombre);
      Dialogo.cerrarVentana();
    },

    async rezar(m, ctx) { await rezar(m, ctx); },

    async tablon(m, ctx) { await mensaje(ctx, m.def.nombre, Edificios.textoTablon()); },
    async buscados(m, ctx) { await mensaje(ctx, m.def.nombre, Edificios.textoBuscados()); },
  };

  /* ---------- Camas ---------- */
  async function dormirEn(m, ctx) {
    if (m.durmiente && m.durmiente !== 'jugador') { UI.mostrarAviso(`${Mente.nombre(m.durmiente)} duerme ahí.`); return false; }
    const d = actual.def;
    let refugio = null, opciones = { edificio: actual.edId };
    if (m.opts.propia === 'hotel') {
      if (!Hotel.tieneHabitacion()) { UI.mostrarAviso('Esta cama es de quien alquile la habitación.'); return false; }
      refugio = 'hotel';
    } else if (d.tipo === 'publico' && d.refugio && actual.modo !== 'escondido') refugio = d.refugio;
    else if (actual.modo === 'escondido') {
      if (partida().momento === 'manana') { UI.mostrarAviso('A plena luz, dormir aquí sería pedir que te pillen.'); return false; }
      refugio = 'escondido';
    } else if (m.dueno === null && d.tipo === 'casa' && d.vacia) refugio = 'escondido';
    else {
      const anf = actual.cobijo || anfitrion();
      const ok = anf && Mente.estado(anf).opinion >= ConfigMundo.edificios.opinionCobijo && partida().momento !== 'manana';
      if (!ok) { UI.mostrarAviso(anf ? `${Mente.nombre(anf)} no te ha ofrecido una cama.` : 'No es tu cama.'); return false; }
      refugio = 'amigo';
      opciones.anfitrion = anf;
    }
    if (refugio === 'hotel' && partida().momento === 'manana' && !Hotel.tieneHabitacion()) return false;
    // Te acuestas en ella y amanece
    avatar.cama = m;
    m.durmiente = 'jugador';
    try {
      return await Refugio.dormir(refugio, ctx, opciones);
    } finally {
      if (m.durmiente === 'jugador') m.durmiente = null;
      avatar.cama = null;
      if (m.acceso) { avatar.x = m.acceso.x; avatar.y = m.acceso.y; }
    }
  }

  function anfitrion() {
    return Edificios.duenos(actual.edId).find((id) => vivo(id) && !Mente.esNino(id) && ocupantes.has(id) && !Acciones.dormido(id)) || null;
  }

  /** El botón «Dormir» estando dentro: la cama que te corresponda. */
  async function dormirAqui(ctx) {
    if (!activo) return false;
    const camas = actual.sala.muebles.filter((m) => m.def.uso === 'dormir' && !(m.durmiente && m.durmiente !== 'jugador'));
    const propia = camas.find((m) => m.opts.propia === 'hotel');
    let cama = (propia && Hotel.tieneHabitacion() && propia) || camas.find((m) => !m.dueno && !m.opts.propia) || camas.find((m) => !m.opts.propia && (!m.dueno || !vivo(m.dueno) || !ocupantes.has(m.dueno)));
    if (actual.pl.id === 'hotel' && actual.salaId === 'vestibulo') {
      if (Hotel.tieneHabitacion()) { await cambiarSala('habitacion', ctx); cama = actual.sala.muebles.find((m) => m.opts.propia === 'hotel'); }
      else {
        // Se paga la noche en el mostrador (lo mismo que hace refugio.js) y se sube
        const enc = (actual.def.encargados || []).find((id) => ocupantes.has(id) && vivo(id)) || null;
        const a = Hotel.alquilar(1, enc);
        if (!a.ok) { UI.mostrarAviso(a.texto); return false; }
        Avisos.mostrar('Pagas solo esta noche en el Hotel del Cruce');
        await cambiarSala('habitacion', ctx);
        cama = actual.sala.muebles.find((m) => m.opts.propia === 'hotel');
      }
    }
    if (!cama) { UI.mostrarAviso('Aquí no hay dónde dormir. Sal y busca un refugio.'); return false; }
    if (cama.acceso) irA(avatar, cama.acceso.x, cama.acceso.y);
    await pausa(0.4);
    return dormirEn(cama, ctx);
  }

  /* ---------- Robar, rebuscar, coger algo valioso ---------- */
  async function robar(m, ctx, tipo) {
    const clave = `${actual.edId}:${actual.salaId}:${m.n}`;
    const vic = m.dueno && vivo(m.dueno) ? m.dueno : victima();
    if (usadoHoy(clave)) { UI.mostrarAviso('Ya has mirado ahí hoy. No queda nada que te interese.'); return; }
    const escondidas = actual.modo === 'escondido';
    // Como invitado (o en público) puede verte alguien: es un robo delante de testigos
    const testigo = escondidas ? null : testigoDe();
    const base = tipo === 'cofre' ? C().probCofre : tipo === 'valioso' ? C().probValioso : C().probRebuscar;
    const luz = luzEn(avatar.x, avatar.y);
    const prob = lim(base + (1 - luz) * 0.15 - (escondidas ? 0 : 0.1), 0.05, 0.95);
    const i = await ctx.esperar(Dialogo.mostrarEvento({
      id: 'robar-' + m.n, titulo: m.def.nombre, tipoNombre: escondidas ? 'A escondidas' : 'Dentro', tipoColor: escondidas ? '#6b5a8a' : '#9a7a4a',
      texto: `${m.def.texto || ''}${vic ? `\nEs de ${Mente.nombre(vic)}.` : ''}${!escondidas && ocupantes.size ? '\nHay gente delante.' : ''}`,
      opciones: [
        { indice: 0, texto: tipo === 'cofre' ? 'Abrirlo y llevarte lo que haya' : tipo === 'valioso' ? 'Cogerlo sin que se note' : 'Rebuscar', disponible: true, motivo: '', probabilidad: prob },
        { indice: 1, texto: 'Dejarlo', disponible: true, motivo: '', probabilidad: null },
      ],
    }), ctx.gen);
    Dialogo.cerrarVentana();
    if (i !== 0) return;
    marcarUsado(clave);
    const exito = Estado.aleatorio() < prob;
    await Escenas.reproducir({ animacion: 'registrar', actor: 'jugador', punto: { x: m.x + m.w * 8, y: m.y + m.h * 8 }, resultado: exito ? 'exito' : 'fallo', probabilidad: prob });
    let texto;
    const monedasAntes = Inventario.monedas();
    if (exito) {
      texto = botin(vic, tipo);
      if (vic) {
        Mente.registrar({ tipo: 'robo', autor: 'desconocido', objetivo: vic, gravedad: tipo === 'valioso' ? 0.35 : 0.25 });
        Justicia.crearDelito({ tipo: 'robo', victima: vic, lugar: lugarMundo(), visto: false });
        Estado.aplicarEfectos({ stats: { karma: -3 } });
        Estado.sumarHuella('robos', 1);
      }
    } else texto = { cofre: 'El cierre chirría y no cede.', rebuscar: 'Algo se cae con estrépito.', valioso: 'Se te escurre de las manos y golpea el suelo.' }[tipo];
    const dif = Inventario.monedas() - monedasAntes;
    if (dif) Escenas.flotanteJugador(`+${dif} monedas`, '#ffd84a');
    ctx.actualizarVista();
    ctx.guardar();
    await resultado(ctx, { titulo: m.def.nombre, texto, probabilidad: prob, exito, cambios: [{ texto: exito ? 'Sin hacer ruido' : 'Has hecho ruido', signo: exito ? 1 : -1 }] });
    // ¿Alguien lo ha visto u oído?
    const quien = testigo || (!exito ? ruido() : null);
    if (quien && ocupantes.has(quien)) await reaccionar(quien, 'robo', ctx);
  }

  function botin(vic, tipo) {
    if (!vic) {
      const n = Estado.aleatorio() < 0.5 ? 1 + Math.floor(Estado.aleatorio() * 3) : 0;
      if (n) Inventario.sumarMonedas(n);
      return n ? `Entre el polvo encuentras ${n} monedas olvidadas.` : 'Solo polvo, trapos y migas.';
    }
    if (tipo === 'cofre') return Acciones.EFECTOS.saquearCasa({ id: vic });
    const v = Mente.estado(vic).vida;
    const n = Math.min(v.monedas, tipo === 'valioso' ? 4 + Math.floor(Estado.aleatorio() * 6) : 1 + Math.floor(Estado.aleatorio() * 3));
    if (n <= 0) return 'No hay nada de valor. Esta casa no tiene ni para lo justo.';
    v.monedas -= n;
    Inventario.sumarMonedas(n);
    return tipo === 'valioso' ? `Dentro hay ${n} monedas y un anillo de latón sin valor. Te quedas las monedas.` : `Encuentras ${n} monedas en una lata.`;
  }

  /* ---------- Leer: pistas, rumores y Secretos del Bosque ---------- */
  async function leer(m, ctx) {
    const clave = `${actual.edId}:leer:${m.n}`;
    const vic = victima();
    const lineas = [];
    if (m.tipo === 'retrato') {
      const fam = Edificios.duenos(actual.edId);
      lineas.push(fam.length ? `Un retrato de ${fam.map((id) => Mente.nombre(id) + (vivo(id) ? '' : ' (ya no está)')).join(', ')}.` : m.def.texto);
    } else if (m.tipo === 'trofeo') lineas.push(vic ? `${m.def.texto} Alguien ha grabado «${Mente.nombre(vic)}» en la placa.` : m.def.texto);
    else lineas.push(m.def.texto || 'Papeles.');
    let exito = null, prob = null;
    if (!usadoHoy(clave) && ['estanteLibros', 'escritorio', 'repisaLibros', 'estanteLibrosPared', 'runas', 'mapa'].includes(m.tipo)) {
      marcarUsado(clave);
      prob = C().probLeer;
      exito = Estado.aleatorio() < prob;
      if (exito && m.def.secreto && !Conocimiento.tiene(m.def.secreto) && Estado.aleatorio() < C().probSecreto + (actual.modo === 'escondido' ? 0.15 : 0)) {
        Conocimiento.descubrir(m.def.secreto, `${m.def.nombre} (${nombreEd()})`);
        lineas.push(`Entre todo lo demás, algo te llama la atención: «${DatosConocimiento.porId(m.def.secreto).texto}»`);
        brillos(m.x + m.w * 8, m.y, 10, '#c8f0ff');
      } else if (exito) {
        const rec = vic && Mente.rumorParaJugador(vic);
        if (rec) {
          Mente.marcarContado(vic, rec);
          const que = Mente.capitalizar(Mente.describir(rec, { hablante: vic, sinCuando: true }));
          Mente.apuntarRumor(rec, `Lo lees en ${nombreEd()}`, `«${que}».`);
          lineas.push(`Una nota de puño y letra de ${Mente.nombre(vic)}: «${que}».`);
        } else if (m.def.secreto && Conocimiento.tiene(m.def.secreto)) lineas.push('Vuelves a leer lo que ya sabes. Nada nuevo.');
        else lineas.push('Cuentas, recetas y cartas sin importancia.');
      } else lineas.push('Está todo revuelto o escrito en una letra imposible. No sacas nada en claro.');
    }
    ctx.guardar();
    if (exito === null) await mensaje(ctx, m.def.nombre, lineas.join('\n'));
    else await resultado(ctx, { titulo: m.def.nombre, texto: lineas.join('\n'), probabilidad: prob, exito });
  }

  /* ---------- Rezar ---------- */
  /**
   * El efecto de rezar (tirada, límite diario, karma o afinidad, y lo
   * que piensa el hermano Bruno). Lo usan el altar de dentro y el menú
   * de la puerta del templo. @returns resultado para Dialogo.mostrarResultado
   */
  function efectoRezo(edId, lugar) {
    const R = D.REZO, p = partida(), st = p.stats;
    const g = guardados();
    const veces = g.rezos[p.dia] || 0;
    for (const k of Object.keys(g.rezos)) if (+k < p.dia) delete g.rezos[k];
    const L = R.lugares[lugar] || R.lugares.altar;
    const lineas = [];
    const cambios = [];
    let exito = null, prob = null;
    if (veces >= R.limiteDiario) lineas.push(R.yaRezado);
    else {
      g.rezos[p.dia] = veces + 1;
      prob = lim(R.prob + R.porKarma * (st.karma || 0) / 100 + (lugar === 'santuario' ? R.porAfinidad * (st.afinidadBosque || 0) / 100 : 0), 0.1, 0.95);
      exito = Estado.aleatorio() < prob;
      if (exito) {
        Estado.aplicarEfectos({ stats: { [L.stat]: L.exito } });
        lineas.push(L.texto);
        cambios.push({ texto: `${L.stat === 'karma' ? 'Karma' : 'Afinidad con el bosque'} +${L.exito}`, signo: 1 });
      } else lineas.push(R.fallo);
    }
    // El hermano Bruno se fija
    const B = R.bruno;
    if (edId === B.edificio && vivo(B.id) && (Edificios.presentes(edId).includes(B.id) || ocupantes.has(B.id)) && !Acciones.dormido(B.id) && veces < R.limiteDiario) {
      const buscado = Justicia.estadoReputacion(Viaje.zonaActual()) === 'buscado';
      const k = st.karma || 0;
      const [d, t] = buscado ? [B.buscado, B.textoBuscado] : k >= B.umbralBueno ? [B.bueno, B.textoBueno] : k <= B.umbralMalo ? [B.malo, B.textoMalo] : [B.neutro, B.textoNeutro];
      Mente.aplicarEfecto(B.id, { opinion: d });
      Escenas.icono(B.id, d > 0 ? 'corazon' : 'ira');
      lineas.push(t);
      cambios.push({ texto: `Opinión de ${Mente.nombre(B.id)} ${d > 0 ? '+' : ''}${d}`, signo: d > 0 ? 1 : -1 });
    }
    Estado.registrar({ tipo: 'sistema', titulo: `Rezas en ${(Edificios.ficha(edId) || {}).nombre || 'un altar'}`, texto: lineas.join(' ') });
    return { titulo: 'Rezar', tipoNombre: 'Oración', tipoColor: '#b8a060', texto: lineas.join('\n'), probabilidad: prob, exito: exito === null ? undefined : exito, cambios };
  }

  async function rezar(m, ctx) {
    const lugar = actual.pl.id === 'santuario' ? 'santuario' : actual.pl.id === 'templo' ? 'templo' : 'altar';
    await Escenas.reproducir({ animacion: 'rezar', actor: 'jugador', punto: { x: m.x + m.w * 8, y: m.y }, resultado: 'neutro' });
    const res = efectoRezo(actual.edId, lugar);
    if (res.exito) brillos(m.x + m.w * 8, m.y - 6, 14, lugar === 'santuario' ? '#ffe070' : '#fff1c0');
    ctx.actualizarVista();
    ctx.guardar();
    await ctx.esperar(Dialogo.mostrarResultado(res), ctx.gen);
    Dialogo.cerrarVentana();
  }

  /* =================================================================
   * TE DESCUBREN
   * ================================================================= */
  function esconditeCerca() {
    let mejor = null, d0 = C().radioEscondite;
    for (const m of actual.sala.muebles) {
      if (m.def.uso !== 'esconderse' || !m.acceso) continue;
      const d = Math.hypot(m.acceso.x - avatar.x, m.acceso.y - avatar.y);
      if (d < d0) { d0 = d; mejor = m; }
    }
    return mejor;
  }

  /**
   * Alguien te ve dentro: lo que hace (sorpresa, enfado, miedo; un niño
   * solo llama a sus padres) y tu tirada para huir o esconderte.
   * @param {'vuelve'|'nota'|'robo'|'escondite'} motivo
   */
  async function reaccionar(id, motivo, ctx) {
    const o = ocupantes.get(id);
    if (!o || !vivo(id) || !activo) return;
    objetivo = null;
    avatar.ruta = [];
    liberar(o);
    o.ruta = [];
    o.congelado = 99;
    o.dir = Jugador.direccionHacia(avatar.x - o.x, avatar.y - o.y);
    avatar.dir = Jugador.direccionHacia(o.x - avatar.x, o.y - avatar.y);
    const st = Mente.estado(id), def = Mente.definicion(id);
    const nino = Mente.esNino(id);
    const adultosCasa = Edificios.duenos(actual.edId).filter((x) => vivo(x) && !Mente.esNino(x));
    const vic = nino ? (adultosCasa[0] || null) : id;
    let tipo = nino ? 'nino' : st.opinion >= 25 ? 'sorpresa' : ((def.personalidad || {}).valentia || 0.5) >= 0.55 ? 'ira' : 'miedo';
    if (motivo === 'robo' && tipo === 'sorpresa') tipo = 'ira';
    // La guardia no pide socorro: te da el alto (y la tirada es la misma)
    const autoridad = !nino && tipo !== 'sorpresa' && Agendas.esAutoridad(id);
    if (autoridad) tipo = 'ira';
    const n = Mente.nombre(id), a = def.genero === 'f' ? 'a' : 'o';
    Escenas.icono(id, 'exclamacion');
    await esp(ctx, pausa(0.5));
    const dichos = {
      sorpresa: '«¿Tú? ¿Qué haces en mi casa?»',
      ira: autoridad ? '«¡Alto! ¡Quedas detenido!»' : motivo === 'robo' ? '«¡Ladrón! ¡Suelta eso!»' : '«¡Fuera de mi casa, ladrón!»',
      miedo: '«¡Socorro! ¡Guardias!»',
      nino: '«¡Mamá! ¡Papá! ¡Hay alguien en casa!»',
    };
    Escenas.flotante(o.x, o.y - 40, dichos[tipo].replace(/[«»]/g, ''), tipo === 'ira' ? '#ffb0a0' : '#f1e8d0');
    if (tipo === 'ira') await esp(ctx, Escenas.reproducir({ animacion: 'amenazar', actor: id, objetivo: 'jugador', resultado: 'neutro' }));
    else Escenas.icono(id, tipo === 'sorpresa' ? 'interrogacion' : 'gota');
    const intro = {
      vuelve: `${n} entra por la puerta y se queda helad${a} al verte.`,
      nota: `${n} se gira de golpe: te ha visto.`,
      robo: `${n} te ve con las manos en lo ajeno.`,
      escondite: `${n} aparta lo que te tapaba y te encuentra agazapado.`,
    }[motivo] || `${n} te ve.`;
    const luz = luzEn(avatar.x, avatar.y);
    const esc = esconditeCerca();
    const dPuerta = Math.hypot(o.x - (actual.sala.puerta * TS + 8), o.y - actual.sala.alto);
    const pHuir = lim(C().probHuir + C().bonoOscuridad * (1 - luz) - (dPuerta < 40 ? 0.15 : 0) + (nino ? 0.25 : 0), 0.05, 0.95);
    const pEsc = lim(C().probEsconder + C().bonoOscuridad * (1 - luz) + (esc ? C().bonoEscondite : 0), 0.05, 0.9);
    const sinEsconder = motivo === 'robo' || motivo === 'escondite' ? 'Ya te ha visto de lleno' : '';
    const opciones = [
      { indice: 0, texto: 'Huir por la puerta', disponible: true, motivo: '', probabilidad: pHuir },
      { indice: 1, texto: esc ? `Esconderte (${esc.def.nombre.toLowerCase()})` : 'Esconderte en la penumbra', disponible: !sinEsconder, motivo: sinEsconder, probabilidad: pEsc },
      { indice: 2, texto: 'Dar la cara', disponible: true, motivo: '', probabilidad: null },
    ];
    const i = await ctx.esperar(Dialogo.mostrarEvento({
      id: 'descubierto', titulo: 'Te han descubierto', tipoNombre: 'A escondidas', tipoColor: '#b04a4a',
      texto: `${intro}\n${dichos[tipo]}${nino ? '\n(Es un niño: solo quiere que te vayas.)' : ''}`, opciones,
    }), ctx.gen);
    Dialogo.cerrarVentana();
    o.congelado = 0;
    const textos = [];
    if (i === 1 && !sinEsconder) {
      const ok = Estado.aleatorio() < pEsc;
      if (ok) {
        if (esc && esc.acceso) { avatar.x = esc.acceso.x; avatar.y = esc.acceso.y; }
        escondido = 20;
        gracia = 6;
        Escenas.icono(id, 'interrogacion');
        Mente.ajustarEmocion(id, 'miedo', 10);
        asignar(o);
        await resultado(ctx, { titulo: 'Te escondes', texto: `Contienes la respiración. ${n} mira alrededor, murmura algo y se convence de que ha sido el viento.`, probabilidad: pEsc, exito: true });
        return;
      }
      textos.push(`${n} te encuentra enseguida.`);
      if (!nino) await esp(ctx, Escenas.reproducir({ animacion: 'forcejeo', actor: id, objetivo: 'jugador', resultado: 'fallo' }));
      textos.push(...consecuencias(id, vic, tipo, 'pillado'));
      await resultado(ctx, { titulo: 'Te encuentran', texto: textos.join('\n'), probabilidad: pEsc, exito: false });
      await salir(ctx, { calle: true, rapido: true });
      return;
    }
    if (i === 0) {
      const ok = Estado.aleatorio() < pHuir;
      if (ok) {
        Escenas.icono(id, nino ? 'lagrima' : 'ira');
        textos.push('Sales disparado por la puerta antes de que pueda pararte.');
        textos.push(...consecuencias(id, vic, tipo, 'huido'));
        await salir(ctx, { calle: true, rapido: true });
        await resultado(ctx, { titulo: 'Huyes', texto: textos.join('\n'), probabilidad: pHuir, exito: true });
        return;
      }
      if (!nino) await esp(ctx, Escenas.reproducir({ animacion: 'forcejeo', actor: id, objetivo: 'jugador', resultado: 'fallo' }));
      textos.push(nino ? 'Tropiezas con un taburete; el niño ya ha salido corriendo a avisar.' : `${n} te corta el paso y te sujeta hasta que te sueltas a duras penas.`);
      textos.push(...consecuencias(id, vic, tipo, 'pillado'));
      await resultado(ctx, { titulo: 'No llegas a la puerta', texto: textos.join('\n'), probabilidad: pHuir, exito: false });
      await salir(ctx, { calle: true, rapido: true });
      return;
    }
    // Dar la cara
    textos.push(tipo === 'sorpresa' ? `Le explicas como puedes qué hacías aquí. ${n} no se lo cree del todo, pero te acompaña a la puerta.` : 'Levantas las manos y sales despacio, sin dar la espalda.');
    textos.push(...consecuencias(id, vic, tipo, 'cara'));
    await resultado(ctx, { titulo: 'Das la cara', texto: textos.join('\n') });
    await salir(ctx, { calle: true });
  }

  /** Opinión, memoria, delito y quizá la guardia. Devuelve textos. */
  function consecuencias(id, vic, tipo, como) {
    const textos = [];
    const opin = como === 'huido' ? C().opinionHuido : como === 'cara' ? Math.round(C().opinionDescubierto / 2) : C().opinionDescubierto;
    const afectados = Mente.esNino(id) ? Edificios.duenos(actual.edId).filter((x) => vivo(x) && !Mente.esNino(x)) : [id];
    for (const af of afectados) Mente.aplicarEfecto(af, { opinion: opin });
    Mente.ajustarEmocion(id, tipo === 'ira' ? 'rabia' : 'miedo', 20);
    Mente.registrar({ tipo: 'desaire', autor: 'jugador', objetivo: vic || id, testigos: [id] });
    let d = null;
    if (vic && !(tipo === 'sorpresa' && como === 'cara')) {
      d = Justicia.crearDelito({ tipo: 'allanamiento', victima: vic, lugar: lugarMundo(), visto: true, conocido: true, testigos: [id] });
      Estado.aplicarEfectos({ stats: { karma: -1 } });
    }
    if (d && tipo !== 'sorpresa' && Estado.aleatorio() < C().probLlamarGuardia) {
      const zona = Viaje.zonaActual();
      // Si quien te pilla es de la guardia, te detiene él mismo
      const aut = Agendas.esAutoridad(id) ? id : Agendas.autoridades().find((a) => vivo(a) && Mente.definicion(a).zona === zona && a !== id);
      if (aut && Justicia.pedir({ tipo: 'arresto', quien: aut, delito: d.n, zona })) textos.push(aut === id ? `${Mente.nombre(aut)} no piensa dejarlo así: irá a por ti.` : `Se oyen gritos llamando a ${Mente.nombre(aut)}.`);
    }
    textos.push(`${afectados.map(Mente.nombre).join(' y ')} no ${afectados.length > 1 ? 'olvidarán' : 'olvidará'} esto.`);
    Estado.registrar({ tipo: 'suceso', titulo: `Te descubren dentro de ${nombreEd()}`, texto: textos.join(' ') });
    return textos;
  }

  /* =================================================================
   * ESPACIO PARA LAS ESCENAS (escenas.js y escenas-evento.js)
   * Fuera de un edificio responde el mundo; dentro, la sala.
   * ================================================================= */
  const avatarApi = {
    get x() { return avatar.x; },
    get y() { return avatar.y; },
    get dir() { return avatar.dir; },
    get enRuta() { return avatar.ruta.length > 0; },
    posicion: () => ({ x: avatar.x, y: avatar.y }),
    colocar: (x, y) => { avatar.x = x; avatar.y = y; avatar.ruta = []; },
    mirarHacia: (x, y) => { if (!avatar.ruta.length) avatar.dir = Jugador.direccionHacia(x - avatar.x, y - avatar.y); },
    irA: (x, y) => irA(avatar, x, y),
    detener: () => { avatar.ruta = []; },
  };
  const habitantesApi = {
    dondeEsta: (id) => { const o = ocupantes.get(id); return o && !o.saliendo ? { x: o.x, y: o.y, zona: Viaje.zonaActual() } : null; },
    visible: (id) => { const o = ocupantes.get(id); return !!o && !o.saliendo && o.alfa > 0.5 && vivo(id); },
    desplazar: (id, x, y) => { const o = ocupantes.get(id); if (o && puedeEstar(x, y)) { liberar(o); o.x = x; o.y = y; o.ruta = []; o.congelado = 1.5; } },
    retener: (id) => { const o = ocupantes.get(id); if (o) { o.ruta = []; o.congelado = 3; } },
  };
  const mundoApi = {
    puedeEstar,
    sueloCercano,
    vistaCamara: () => { const v = Mundo.vistaCamara(); return { x: camara.x, y: camara.y, ancho: v.ancho, alto: v.alto }; },
    decoradosMapa: () => [],
    tipoEnPixel: () => -1,
    biomaEn: () => Viaje.zonaActual(),
    zonaEn: () => Viaje.zonaActual(),
  };
  const proxy = (dentro, fuera) => new Proxy({}, {
    get(_, k) {
      if (activo && actual && k in dentro) return dentro[k];
      const v = fuera()[k];
      return v;
    },
  });
  const espacio = {
    jugador: proxy(avatarApi, () => Jugador),
    habitantes: proxy(habitantesApi, () => Habitantes),
    mundo: proxy(mundoApi, () => Mundo),
  };

  /** Lleva un punto de una escena dentro de la sala (los actores no atraviesan paredes). */
  function limitarPunto(p) {
    if (!activo || !p) return p;
    const s = actual.sala;
    return { x: lim(p.x, 10, s.ancho - 10), y: lim(p.y, 2 * TS + 8, s.alto - 4) };
  }

  /** ¿Se escenifica este evento aquí dentro? (si no, solo la ventana de siempre) */
  function permiteEscena(o) {
    if (!activo) return true;
    const cat = (o && o.categoria) || EscenasEvento.categoriaDe(o && o.ev);
    return C().categoriasEscena.includes(cat);
  }

  /* =================================================================
   * DEPURACIÓN
   * ================================================================= */
  const depuracion = {
    lista() {
      return Edificios.todos().map((id) => {
        const pl = plantillaDe(id);
        return {
          id, nombre: Edificios.ficha(id).nombre, plantilla: pl ? pl.id : '—', salas: pl ? Object.keys(pl.def.salas).join(', ') : '',
          enCache: [...cache.keys()].filter((k) => k.startsWith(id + '|')).length,
        };
      });
    },
    plantillas() {
      return Object.entries(D.PLANTILLAS).map(([id, p]) => ({
        id, nombre: p.nombre, salas: Object.entries(p.salas).map(([k, s]) => `${k} ${s.ancho}×${s.alto}`).join(', '),
        muebles: Object.values(p.salas).reduce((a, s) => a + (s.muebles || []).length, 0),
        huecos: Object.values(p.salas).reduce((a, s) => a + Object.values(s.huecos || {}).reduce((b, l) => b + l.length, 0), 0),
      }));
    },
    forzar(ids) {
      forzados.clear();
      for (const id of ids || []) if (Mente.estado(id)) forzados.add(id);
      if (activo) sincronizar(true);
      return [...forzados];
    },
    volverDueno(id = null) {
      if (!activo) return 'No estás dentro de ningún edificio.';
      const lista = Edificios.duenos(actual.edId).concat(actual.def.encargados || []).filter((x) => vivo(x) && !Mente.esNino(x));
      const quien = id || lista.find((x) => !ocupantes.has(x)) || lista[0];
      if (!quien) return 'Aquí no vive ningún adulto.';
      const st = Mente.estado(quien);
      st.marcas.despierto = true;
      Mente.moverA(quien, { zona: Viaje.zonaActual(), x: actual.puerta.x, y: actual.puerta.y });
      ocupantes.delete(quien);
      forzados.add(quien);
      gracia = 0;
      crearOcupante(quien, false);
      pendiente = { id: quien, motivo: 'vuelve', t: 1.3 };
      return `${Mente.nombre(quien)} vuelve a casa…`;
    },
    suceso(id) { return lanzarSuceso(id) || 'No hay a quién (o no se dan las condiciones).'; },
    coste(n = 3) {
      const t0 = performance.now();
      let salas = 0;
      const guardada = new Map(cache);
      for (let k = 0; k < n; k++) {
        cache.clear();
        for (const id of Edificios.todos()) {
          const pl = plantillaDe(id);
          if (!pl) continue;
          for (const sid of Object.keys(pl.def.salas)) { generarSala(id, pl, sid); salas++; }
        }
      }
      const ms = performance.now() - t0;
      cache.clear();
      for (const [k, v] of guardada) cache.set(k, v);
      return {
        salasGeneradas: salas, msPorSala: +(ms / salas).toFixed(3), msTotal: +ms.toFixed(1),
        msDibujo: +stats.msDibujo.toFixed(3), msLogica: +stats.msLogica.toFixed(3), enCache: cache.size, ocupantes: ocupantes.size,
      };
    },
    estado() {
      return activo ? {
        edificio: actual.edId, plantilla: actual.pl.id, sala: actual.salaId, modo: actual.modo, riqueza: actual.sala.riqueza,
        luz: +luzEn(avatar.x, avatar.y).toFixed(2), escondido: escondido > 0,
        ocupantes: [...ocupantes.values()].map((o) => `${Mente.nombre(o.id)} (${o.actividad}${o.enCama ? ', en la cama' : ''})`),
        muebles: actual.sala.muebles.length,
      } : 'Fuera.';
    },
    /** Los muebles de la sala: número, tipo, uso y nombre. */
    muebles() {
      if (!activo) return [];
      return actual.sala.muebles.map((m) => ({ n: m.n, tipo: m.tipo, uso: m.opts.uso || m.def.uso || '', nombre: m.opts.nombre || m.def.nombre, dueno: m.dueno || '' }));
    },
    /** Anda hasta el primer mueble cuyo tipo, uso o número coincida y lo usa (como un click). */
    usar(filtro) {
      if (!activo) return 'No estás dentro de ningún edificio.';
      const m = actual.sala.muebles.find((q) => q.n === filtro || q.tipo === filtro || (q.opts.uso || q.def.uso) === filtro);
      if (!m) return `No hay «${filtro}» aquí.`;
      const destino = m.acceso || sueloCercano(m.x + 8, m.y + m.h * TS + 6);
      const cerca = Math.hypot(destino.x - avatar.x, destino.y - avatar.y) < 3;
      if (cerca) { Flujo.enInterior((ctx) => usar({ tipo: 'mueble', ref: m }, ctx)); return 'Usando…'; }
      if (!irA(avatar, destino.x, destino.y)) return 'No se llega.';
      objetivo = { tipo: 'mueble', ref: m };
      return `Hacia ${m.opts.nombre || m.def.nombre}…`;
    },
  };

  return {
    normalizar,
    paraGuardar,
    restaurar,
    reiniciar,
    entrar,
    salir,
    salirInmediato,
    usar,
    dormirAqui,
    efectoRezo,
    actualizar,
    dibujar,
    dibujarTransicion,
    entidadesMundo,
    hover,
    quitarResaltado,
    click,
    limitarPunto,
    permiteEscena,
    luzEn,
    espacio,
    depuracion,
    plantillaDe: (id) => { const p = plantillaDe(id); return p ? p.id : null; },
    get activo() { return activo; },
    get bloquea() { return !!transicion || negro > 0.5; },
    get edificio() { return activo && actual ? actual.edId : null; },
    /** Para las huellas de las escenas: en qué interior pasa (o null). */
    idActual: () => (activo && actual ? `${actual.edId}|${actual.salaId}` : null),
    get stats() { return Object.assign({}, stats); },
  };
})();
