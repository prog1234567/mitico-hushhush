'use strict';
/* =====================================================================
 * world.js — Mundo: mapa de casillas, colisiones, rutas, cámara,
 * dibujado del terreno y efectos de ambiente (luz y partículas).
 *
 * Resolución: el juego se dibuja en un canvas de baja resolución
 * (≈400×225 píxeles lógicos) que se escala a pantalla con un factor
 * ENTERO y sin suavizado, para que el pixel art se vea nítido.
 *
 * Gráficos provisionales: el terreno, los árboles y los edificios se
 * generan desde código (pintor-terreno.js y decorados.js). Para usar
 * imágenes reales en el futuro:
 *   Recursos.cargar('deco_frondoso', 'img/frondoso.png');
 *   Recursos.cargar('deco_casa_0', 'img/casa_0.png');
 * Si la imagen existe se usa en lugar del dibujo procedural
 * (anclada por el centro de su borde inferior).
 * ===================================================================== */

/* ---------------------------------------------------------------------
 * Utilidades generales (color, aleatoriedad, ruido, lienzos)
 * --------------------------------------------------------------------- */
const Util = {
  TAU: Math.PI * 2,

  limitar(v, min, max) { return v < min ? min : v > max ? max : v; },
  lerp(a, b, t) { return a + (b - a) * t; },

  /** Generador pseudoaleatorio con semilla (mulberry32): mapas reproducibles. */
  crearRNG(semilla) {
    let s = semilla >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  /** Hash determinista de dos enteros a [0, 1). */
  hash2(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  },

  /** Ruido de valor 2D suavizado, devuelve valores en [0, 1]. */
  crearRuido(semilla) {
    const rng = Util.crearRNG(semilla);
    const valores = new Float32Array(256);
    const perm = new Uint8Array(512);
    const p = [];
    for (let i = 0; i < 256; i++) { valores[i] = rng(); p.push(i); }
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

    return function (x, y) {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const X = xi & 255, Y = yi & 255;
      const a = valores[perm[perm[X] + Y]];
      const b = valores[perm[perm[X + 1] + Y]];
      const c = valores[perm[perm[X] + Y + 1]];
      const d = valores[perm[perm[X + 1] + Y + 1]];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
  },

  hexARgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  },

  rgbAHex(r, g, b) {
    const c = (v) => Util.limitar(Math.round(v), 0, 255);
    return '#' + ((1 << 24) | (c(r) << 16) | (c(g) << 8) | c(b)).toString(16).slice(1);
  },

  mezclar(a, b, t) {
    const A = Util.hexARgb(a), B = Util.hexARgb(b);
    return Util.rgbAHex(Util.lerp(A[0], B[0], t), Util.lerp(A[1], B[1], t), Util.lerp(A[2], B[2], t));
  },

  /** Aclara (cantidad > 0) u oscurece (cantidad < 0) un color hex. */
  ajustar(hex, cantidad) {
    return cantidad >= 0 ? Util.mezclar(hex, '#ffffff', cantidad) : Util.mezclar(hex, '#000000', -cantidad);
  },

  crearLienzo(ancho, alto) {
    const c = document.createElement('canvas');
    c.width = ancho;
    c.height = alto;
    return c;
  },

  /** Elipse rellena con bordes duros (estilo pixel art). */
  elipsePixel(g, cx, cy, rx, ry, color) {
    g.fillStyle = color;
    for (let y = -ry; y <= ry; y++) {
      const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.5))));
      g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
    }
  },
};

/* ---------------------------------------------------------------------
 * Recursos: registro de imágenes (sprites) opcionales.
 * Mientras una imagen no exista, el juego usa los dibujos por código.
 * --------------------------------------------------------------------- */
const Recursos = (() => {
  const imagenes = {};

  function cargar(nombre, ruta) {
    const img = new Image();
    img.onload = () => { imagenes[nombre] = img; };
    img.onerror = () => console.warn(`No se pudo cargar el recurso "${nombre}" (${ruta}).`);
    img.src = ruta;
  }

  function obtener(nombre) {
    return imagenes[nombre] || null;
  }

  return { cargar, obtener };
})();

/* ---------------------------------------------------------------------
 * Montículo mínimo (cola de prioridad) para el algoritmo A*.
 * --------------------------------------------------------------------- */
class MonticuloMin {
  constructor() { this.datos = []; }
  get tamano() { return this.datos.length; }

  insertar(valor, prioridad) {
    const d = this.datos;
    d.push({ valor, prioridad });
    let k = d.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (d[p].prioridad <= d[k].prioridad) break;
      [d[p], d[k]] = [d[k], d[p]];
      k = p;
    }
  }

  extraer() {
    const d = this.datos;
    const cima = d[0];
    const ultimo = d.pop();
    if (d.length) {
      d[0] = ultimo;
      let k = 0;
      for (;;) {
        const i = 2 * k + 1, j = i + 1;
        let m = k;
        if (i < d.length && d[i].prioridad < d[m].prioridad) m = i;
        if (j < d.length && d[j].prioridad < d[m].prioridad) m = j;
        if (m === k) break;
        [d[m], d[k]] = [d[k], d[m]];
        k = m;
      }
    }
    return cima.valor;
  }
}

/* ---------------------------------------------------------------------
 * Mundo
 *
 * Fase 5: el mapa es grande (ConfigMundo.mapa) y lo construye
 * generador.js con los datos de datos-biomas.js. Aquí quedan las
 * consultas, la cámara, las rutas (rutas.js hace el trabajo pesado),
 * los efectos y el dibujado de cada fotograma. El terreno lo pinta
 * pintor-terreno.js por trozos; los decorados, decorados.js; el
 * ambiente de cada bioma, ambiente.js.
 * --------------------------------------------------------------------- */
const Mundo = (() => {
  const TS = 16;                     // tamaño de casilla en píxeles
  let ANCHO = 256, ALTO = 192;       // tamaño del mapa en casillas (ConfigMundo.mapa)
  let ANCHO_PX = ANCHO * TS, ALTO_PX = ALTO * TS;
  const T = Object.freeze({
    HIERBA: 0, CAMINO: 1, AGUA: 2, ARENA: 3, PUENTE: 4,
    EMPEDRADO: 5, ROCA: 6, HIELO: 7, CAMPO: 8, MURO: 9,
  });
  const RES_OBJETIVO = { ancho: 400, alto: 225 };

  let lienzo = null, ctx = null;
  let mapa = null;         // lo que devuelve Generador.generar
  let tiles = null;        // tipo de terreno por casilla
  let bloqueo = null;      // 1 = no transitable
  let profundidad = null;  // distancia a tierra de cada casilla de agua
  let decorados = [];      // árboles, casas, rocas… (decorados.js)
  let porTrozo = new Map();// trozo → decorados cuya base cae en él
  let decoVisibles = [];
  let vineta = null;
  let generado = false;
  let tiempo = 0;
  let destino = null;
  let relojHojas = 0;
  let despertar = 0;       // 0..1: cuánto ha despertado el bosque
  let iBosque = 0;
  let brillo = null;       // sprite del brillo de los árboles despiertos
  let medidor = false;     // muestra el medidor de rendimiento
  const rendimiento = { fotogramas: 0, msDibujo: 0, msActualizar: 0, fps: 0, reloj: 0, cuenta: 0, generacionMs: 0, preparacionMs: 0 };

  // Luz del momento del día: 0 = mañana, 1 = tarde, 2 = noche.
  const LUZ_MOMENTO = { manana: 0, tarde: 1, noche: 2 };
  let luzObjetivo = 1;
  let luzActual = 1;

  const camara = { x: 0, y: 0, ancho: RES_OBJETIVO.ancho, alto: RES_OBJETIVO.alto, escala: 1 };
  const camPrevia = { x: 0, y: 0 };
  const inicio = { x: 0, y: 0 };
  const efectos = [];     // ondas de click
  const particulas = [];  // polvo, chispas, hojas
  const rngEfectos = Util.crearRNG(12345);

  /* ---------- Consultas del mapa ---------- */
  const idx = (x, y) => y * ANCHO + x;
  const dentro = (tx, ty) => tx >= 0 && ty >= 0 && tx < ANCHO && ty < ALTO;

  function tipoEn(tx, ty) { return generado && dentro(tx, ty) ? tiles[idx(tx, ty)] : -1; }
  function bloqueada(tx, ty) { return !dentro(tx, ty) || bloqueo[idx(tx, ty)] === 1; }
  function tipoEnPixel(x, y) { return tipoEn(Math.floor(x / TS), Math.floor(y / TS)); }

  /** Bioma (id de DatosBiomas.ORDEN) de un punto del mundo en px. */
  function biomaEn(x, y) {
    if (!generado) return DatosBiomas.ORDEN[0];
    const tx = Util.limitar(Math.floor(x / TS), 0, ANCHO - 1), ty = Util.limitar(Math.floor(y / TS), 0, ALTO - 1);
    return DatosBiomas.ORDEN[mapa.bioma[idx(tx, ty)]];
  }

  /** ¿Puede estar el personaje (sus pies) en este punto del mundo? */
  function puedeEstar(x, y) {
    if (!generado) return false;
    const R = 3; // medio ancho de los pies
    return !bloqueada(Math.floor((x - R) / TS), Math.floor((y - 2) / TS)) &&
           !bloqueada(Math.floor((x + R) / TS), Math.floor((y - 2) / TS)) &&
           !bloqueada(Math.floor((x - R) / TS), Math.floor((y + 1) / TS)) &&
           !bloqueada(Math.floor((x + R) / TS), Math.floor((y + 1) / TS));
  }

  /**
   * Si (x, y) no es transitable, busca el suelo libre más cercano (hasta
   * 64 px; si no hay, uno alcanzable más lejos). Lo usan los puntos de
   * interés, los personajes y los guardados antiguos.
   */
  function sueloCercano(x, y) {
    if (puedeEstar(x, y)) return { x, y };
    for (let r = 4; r <= 64; r += 4) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Util.TAU;
        const nx = Math.round(x + Math.cos(a) * r), ny = Math.round(y + Math.sin(a) * r);
        if (puedeEstar(nx, ny)) return { x: nx, y: ny };
      }
    }
    if (generado) {
      const c = Rutas.casillaEnIsla(Util.limitar(Math.floor(x / TS), 0, ANCHO - 1), Util.limitar(Math.floor(y / TS), 0, ALTO - 1), islaPrincipal(), 40);
      if (c) return { x: c.x * TS + TS / 2, y: c.y * TS + TS / 2 };
    }
    console.warn(`Sin suelo libre cerca de (${x}, ${y}).`);
    return { x, y };
  }

  const islaPrincipal = () => Rutas.islaDe(Math.floor(inicio.x / TS), Math.floor(inicio.y / TS));

  /* =================================================================
   * INICIALIZACIÓN, LIENZO Y CÁMARA
   * ================================================================= */

  /** Sitios importantes (en px) a los que el generador debe dejar llegar. */
  function puntosClave() {
    const puntos = [];
    if (typeof DatosVida !== 'undefined') {
      for (const [id, l] of Object.entries(DatosVida.LUGARES)) puntos.push({ id, x: l.x, y: l.y });
    }
    if (typeof Contenido !== 'undefined') {
      for (const p of Contenido.PUNTOS_INTERES) puntos.push({ id: p.id, x: p.x, y: p.y });
    }
    if (typeof DatosObjetos !== 'undefined' && DatosObjetos.HALLAZGOS) {
      for (const h of DatosObjetos.HALLAZGOS) puntos.push({ id: h.objeto, x: h.x, y: h.y });
    }
    if (typeof DatosPersonajes !== 'undefined') {
      for (const p of DatosPersonajes.LISTA || []) if (Number.isFinite(p.x)) puntos.push({ id: p.id, x: p.x, y: p.y });
    }
    return puntos;
  }

  /** Genera el mundo la primera vez (es costoso: se hace una sola vez). */
  function preparar() {
    if (generado) return;
    const t0 = performance.now();
    ANCHO = ConfigMundo.mapa.ancho; ALTO = ConfigMundo.mapa.alto;
    ANCHO_PX = ANCHO * TS; ALTO_PX = ALTO * TS;
    mapa = Generador.generar({ puntos: puntosClave() });
    rendimiento.generacionMs = performance.now() - t0;
    tiles = mapa.tiles;
    bloqueo = mapa.bloqueo;
    profundidad = mapa.profundidad;
    decorados = mapa.decorados;
    inicio.x = mapa.inicio.x; inicio.y = mapa.inicio.y;
    iBosque = Math.max(0, DatosBiomas.indice('bosque'));

    // Decorados agrupados por trozo (solo se miran los de los trozos visibles)
    const S = ConfigMundo.render.trozo;
    porTrozo = new Map();
    for (const d of decorados) {
      const k = Math.floor(d.x / S) + ',' + Math.floor(d.y / S);
      if (!porTrozo.has(k)) porTrozo.set(k, []);
      porTrozo.get(k).push(d);
    }
    Rutas.preparar(mapa, bloqueo);
    PintorTerreno.preparar(mapa);
    Ambiente.preparar();
    crearBrillo();
    generado = true;
    rendimiento.preparacionMs = performance.now() - t0;
  }

  function crearBrillo() {
    brillo = Util.crearLienzo(48, 48);
    const g = brillo.getContext('2d');
    const gr = g.createRadialGradient(24, 24, 1, 24, 24, 23);
    gr.addColorStop(0, 'rgba(150, 255, 220, 0.9)');
    gr.addColorStop(0.5, 'rgba(110, 230, 200, 0.3)');
    gr.addColorStop(1, 'rgba(110, 230, 200, 0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 48, 48);
  }

  function configurarLienzo(c) {
    lienzo = c;
    redimensionar();
  }

  /** Ajusta la resolución lógica para que el escalado sea un entero. */
  function redimensionar() {
    if (!lienzo) return;
    const dpr = window.devicePixelRatio || 1;
    const pw = window.innerWidth * dpr, ph = window.innerHeight * dpr; // píxeles físicos
    const escala = Math.max(1, Math.round(Math.min(pw / RES_OBJETIVO.ancho, ph / RES_OBJETIVO.alto)));

    camara.escala = escala;
    camara.ancho = Math.ceil(pw / escala);
    camara.alto = Math.ceil(ph / escala);
    lienzo.width = camara.ancho;
    lienzo.height = camara.alto;
    lienzo.style.width = (camara.ancho * escala) / dpr + 'px';
    lienzo.style.height = (camara.alto * escala) / dpr + 'px';

    ctx = lienzo.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // Viñeta (oscurece los bordes de la pantalla)
    const W = camara.ancho, H = camara.alto;
    vineta = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vineta.addColorStop(0, 'rgba(8, 12, 20, 0)');
    vineta.addColorStop(1, 'rgba(8, 12, 20, 0.55)');

    limitarCamara();
    Ambiente.redimensionar(W, H);
    if (typeof Clima !== 'undefined') Clima.redimensionar(W, H);
  }

  function limitarCamara() {
    camara.x = ANCHO_PX <= camara.ancho
      ? (ANCHO_PX - camara.ancho) / 2
      : Util.limitar(camara.x, 0, ANCHO_PX - camara.ancho);
    camara.y = ALTO_PX <= camara.alto
      ? (ALTO_PX - camara.alto) / 2
      : Util.limitar(camara.y, 0, ALTO_PX - camara.alto);
  }

  /** Sigue suavemente un punto (amortiguación exponencial). */
  function seguir(x, y, dt) {
    const objX = x - camara.ancho / 2;
    const objY = y - camara.alto / 2 - 8;
    const k = 1 - Math.exp(-dt * 4.5);
    camara.x += (objX - camara.x) * k;
    camara.y += (objY - camara.y) * k;
    limitarCamara();
  }

  function centrarCamara(x, y) {
    camara.x = x - camara.ancho / 2;
    camara.y = y - camara.alto / 2 - 8;
    limitarCamara();
    camPrevia.x = camara.x;
    camPrevia.y = camara.y;
  }

  /** Convierte coordenadas de pantalla (ratón) a coordenadas del mundo. */
  function pantallaAMundo(clientX, clientY) {
    const r = lienzo.getBoundingClientRect();
    return {
      x: (clientX - r.left) * (lienzo.width / r.width) + Math.round(camara.x),
      y: (clientY - r.top) * (lienzo.height / r.height) + Math.round(camara.y),
    };
  }

  /** Lo contrario: coordenadas del mundo a píxeles de la ventana. */
  function mundoAPantalla(x, y) {
    const r = lienzo.getBoundingClientRect();
    return {
      x: r.left + (x - Math.round(camara.x)) * (r.width / lienzo.width),
      y: r.top + (y - Math.round(camara.y)) * (r.height / lienzo.height),
    };
  }

  /* =================================================================
   * BÚSQUEDA DE RUTAS (rutas.js + suavizado)
   * ================================================================= */
  function casillaLibreCercana(tx, ty, radio, px, py) {
    for (let r = 1; r <= radio; r++) {
      let mejor = null, mejorD = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const nx = tx + dx, ny = ty + dy;
          if (bloqueada(nx, ny)) continue;
          const d = Math.hypot(nx * TS + TS / 2 - px, ny * TS + TS / 2 - py);
          if (d < mejorD) { mejorD = d; mejor = { x: nx, y: ny }; }
        }
      }
      if (mejor) return mejor;
    }
    return null;
  }

  function lineaLibre(a, b) {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const pasos = Math.max(1, Math.ceil(dist / 3));
    for (let s = 1; s <= pasos; s++) {
      const t = s / pasos;
      if (!puedeEstar(Util.lerp(a.x, b.x, t), Util.lerp(a.y, b.y, t))) return false;
    }
    return true;
  }

  /** Elimina puntos intermedios cuando hay línea recta libre (movimiento natural). */
  function suavizar(desde, puntos) {
    const res = [];
    let actual = desde;
    let i = 0;
    while (i < puntos.length) {
      let j = Math.min(puntos.length - 1, i + 24);
      while (j > i && !lineaLibre(actual, puntos[j])) j--;
      res.push(puntos[j]);
      actual = puntos[j];
      i = j + 1;
    }
    return res;
  }

  /**
   * Calcula la ruta en píxeles desde (x0,y0) hasta (x1,y1).
   * Si el destino no es transitable (o no se puede llegar), busca el
   * punto alcanzable más cercano. Devuelve un array de puntos o null.
   */
  function buscarRuta(x0, y0, x1, y1) {
    if (!generado) return null;
    let sx = Util.limitar(Math.floor(x0 / TS), 0, ANCHO - 1), sy = Util.limitar(Math.floor(y0 / TS), 0, ALTO - 1);
    let ex = Util.limitar(Math.floor(x1 / TS), 0, ANCHO - 1);
    let ey = Util.limitar(Math.floor(y1 / TS), 0, ALTO - 1);
    let exacto = true;

    if (bloqueada(ex, ey)) {
      // Radio amplio: al pulsar en mitad del lago se camina hasta la orilla
      const alt = casillaLibreCercana(ex, ey, 10, x1, y1);
      if (!alt) return null;
      ex = alt.x; ey = alt.y; exacto = false;
    }
    if (bloqueada(sx, sy)) {
      const alt = casillaLibreCercana(sx, sy, 2, x0, y0);
      if (!alt) return null;
      sx = alt.x; sy = alt.y;
    }
    // Destino en otra "isla" (encerrado entre rocas…): lo más cerca que se pueda
    const isla = Rutas.islaDe(sx, sy);
    if (Rutas.islaDe(ex, ey) !== isla) {
      const alt = Rutas.casillaEnIsla(ex, ey, isla, 30);
      if (!alt) return null;
      ex = alt.x; ey = alt.y; exacto = false;
    }

    const casillas = Rutas.buscar(sx, sy, ex, ey);
    if (!casillas) return null;

    const puntos = casillas.slice(1).map((i) => ({ x: (i % ANCHO) * TS + TS / 2, y: ((i / ANCHO) | 0) * TS + TS / 2 }));
    const final = (exacto && puedeEstar(x1, y1)) ? { x: x1, y: y1 } : { x: ex * TS + TS / 2, y: ey * TS + TS / 2 };
    if (puntos.length) puntos[puntos.length - 1] = final;
    else puntos.push(final);
    return suavizar({ x: x0, y: y0 }, puntos);
  }

  /** Longitud en px de una ruta (lista de puntos) empezando en "desde". */
  function longitudRuta(desde, puntos) {
    let l = 0, a = desde;
    for (const p of puntos || []) { l += Math.hypot(p.x - a.x, p.y - a.y); a = p; }
    return l;
  }

  /** Distancia aproximada andando entre dos puntos (barata: grafo de regiones). */
  function distanciaRuta(x0, y0, x1, y1) {
    const c = generado ? Rutas.caminoAbstracto(x0, y0, x1, y1) : null;
    return c ? c.longitud * 1.12 : Math.hypot(x1 - x0, y1 - y0) * 1.3;
  }

  /* =================================================================
   * EFECTOS Y PARTÍCULAS
   * ================================================================= */
  function efectoClick(x, y, ok) {
    efectos.push({ x, y, t: 0, dur: 0.6, ok });
    const color = ok ? '#fff1a8' : '#ff7a6b';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Util.TAU + rngEfectos();
      particulas.push({
        tipo: 'chispa', x, y, color,
        vx: Math.cos(a) * 18, vy: Math.sin(a) * 9 - 14, g: 30,
        vida: 0, dur: 0.45 + rngEfectos() * 0.25,
      });
    }
  }

  function marcarDestino(punto) {
    destino = punto ? { x: punto.x, y: punto.y } : null;
  }

  /** Pequeña nube de polvo (o nieve, o arena) bajo los pies al caminar. */
  function emitirPolvo(x, y) {
    const t = tipoEnPixel(x, y), b = biomaEn(x, y);
    let color = '#dcc79f';
    if (t === T.PUENTE) color = '#c9a27a';
    else if (b === 'montana' && t !== T.CAMINO) color = '#f4f8fb';
    else if (t === T.HIELO) color = '#e2f4fa';
    else if (b === 'desierto') color = '#f0d8a0';
    else if (t === T.HIERBA) color = b === 'ruinas' ? '#9aa088' : '#a6d27c';
    else if (t === T.EMPEDRADO || t === T.MURO) color = '#b8b2a6';
    for (let k = 0; k < 3; k++) {
      particulas.push({
        tipo: 'polvo', x: x + (rngEfectos() - 0.5) * 6, y: y - 1, color,
        vx: (rngEfectos() - 0.5) * 12, vy: -6 - rngEfectos() * 8, g: 18,
        vida: 0, dur: 0.35 + rngEfectos() * 0.25,
      });
    }
  }

  function emitirHoja() {
    const frondosos = decoVisibles.filter((d) => (d.sprite === 'frondoso' || d.sprite === 'frondosoClaro') && d.bioma !== DatosBiomas.indice('montana'));
    if (!frondosos.length) return;
    const a = frondosos[Math.floor(rngEfectos() * frondosos.length)];
    const otono = DatosBiomas.ORDEN[a.bioma] === 'pueblo';
    const colores = otono ? ['#d6b04a', '#c47a3a', '#e09a4a', '#9cc25f'] : ['#7cb257', '#9cc25f', '#d6b04a', '#c47a3a'];
    particulas.push({
      tipo: 'hoja',
      x: a.x + (rngEfectos() - 0.5) * 24,
      y: a.y - 22 - rngEfectos() * 14,
      suelo: a.y - 4 + rngEfectos() * 12,
      vx: 3 + rngEfectos() * 4, vy: 9 + rngEfectos() * 6,
      fase: rngEfectos() * Util.TAU,
      color: colores[Math.floor(rngEfectos() * colores.length)],
      vida: 0, dur: 6,
    });
  }

  function calcularDecoVisibles() {
    const S = ConfigMundo.render.trozo;
    const x0 = camara.x - 40, x1 = camara.x + camara.ancho + 40;
    const y0 = camara.y - 10, y1 = camara.y + camara.alto + 70;
    decoVisibles = [];
    for (let cy = Math.floor(y0 / S); cy <= Math.floor(y1 / S); cy++) {
      for (let cx = Math.floor(x0 / S); cx <= Math.floor(x1 / S); cx++) {
        const lista = porTrozo.get(cx + ',' + cy);
        if (!lista) continue;
        for (const d of lista) if (d.x > x0 && d.x < x1 && d.y > y0 && d.y < y1) decoVisibles.push(d);
      }
    }
  }

  /** Cuánto de cada bioma se ve en pantalla (para el ambiente). */
  function pesosVista() {
    const pesos = {};
    let total = 0;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) {
      const b = biomaEn(camara.x + camara.ancho * (i + 0.5) / 5, camara.y + camara.alto * (j + 0.5) / 3);
      const w = (i === 2 && j === 1) ? 3 : 1;   // el centro cuenta más
      pesos[b] = (pesos[b] || 0) + w; total += w;
    }
    for (const k in pesos) pesos[k] /= total;
    return pesos;
  }

  /* =================================================================
   * ACTUALIZACIÓN (cada fotograma)
   * ================================================================= */
  /** Cambia la iluminación según el momento del día ('manana', 'tarde', 'noche'). */
  function fijarMomento(momento, inmediato = false) {
    luzObjetivo = momento in LUZ_MOMENTO ? LUZ_MOMENTO[momento] : 1;
    if (inmediato) luzActual = luzObjetivo;
  }

  /**
   * Cuánto ha despertado el bosque (0..1). Por escalones (ConfigMundo.despertar.niveles)
   * para no repintar el terreno a cada momento.
   */
  function fijarDespertar(valor) {
    const D = ConfigMundo.despertar;
    const nivel = Math.floor(Util.limitar(valor, 0, 1) * D.niveles + 1e-6) / D.niveles;
    despertar = nivel;
    Ambiente.fijarDespertar(nivel);
    if (generado) PintorTerreno.fijarDespertar(Math.round(D.alcanceRaices * nivel), nivel);
    return nivel;
  }

  function actualizar(dt, foco) {
    const t0 = performance.now();
    tiempo += dt;
    luzActual += (luzObjetivo - luzActual) * (1 - Math.exp(-dt * 1.2));
    // Una escena (escenas.js) puede llevar la cámara un momento hacia la acción
    const fev = typeof EscenasEvento !== 'undefined' ? EscenasEvento.foco : null;
    const fe = typeof Escenas !== 'undefined' ? Escenas.foco : null;
    // Un evento escenificado (escenas-evento.js) manda la cámara a donde pasa
    if (fev) seguir(fev.x, fev.y, dt * ConfigMundo.escenasEvento.camaraSuave / 4.5);
    else if (fe && foco) seguir(foco.x + (fe.x - foco.x) * 0.85, foco.y + (fe.y - foco.y) * 0.85, dt * ConfigMundo.escenas.camaraSuave / 4.5);
    else if (foco) seguir(foco.x, foco.y, dt);
    const dcx = camara.x - camPrevia.x, dcy = camara.y - camPrevia.y;
    camPrevia.x = camara.x;
    camPrevia.y = camara.y;

    for (let i = efectos.length - 1; i >= 0; i--) {
      efectos[i].t += dt;
      if (efectos[i].t >= efectos[i].dur) efectos.splice(i, 1);
    }

    for (let i = particulas.length - 1; i >= 0; i--) {
      const p = particulas[i];
      p.vida += dt;
      if (p.vida >= p.dur) { particulas.splice(i, 1); continue; }
      if (p.tipo === 'hoja') {
        if (p.y < p.suelo) {
          p.x += (p.vx + Math.sin(p.vida * 3 + p.fase) * 10) * dt;
          p.y += p.vy * dt;
        }
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.g * dt;
      }
    }

    calcularDecoVisibles();
    const chimeneas = [];
    for (const d of decoVisibles) {
      const ch = d.info.chimenea;
      // Fase 9C: solo echa humo si hay alguien en casa
      if (ch && (!(typeof VidaAmbiental !== 'undefined') || VidaAmbiental.chimeneaEncendida(d))) chimeneas.push({ x: d.x + ch.x, y: d.y + ch.y });
    }
    Ambiente.actualizar(dt, {
      objetivo: pesosVista(), dcx, dcy, foco, chimeneas,
      biomaFoco: foco ? biomaEn(foco.x, foco.y) : null,
    });
    if (typeof Clima !== 'undefined') Clima.actualizar(dt, { dcx, dcy });

    relojHojas += dt;
    // Fase 9C: con viento caen más hojas
    const vientoHojas = typeof Clima !== 'undefined' ? Clima.viento : 0.2;
    if (relojHojas > 0.4 / (0.6 + vientoHojas * 1.6)) {
      relojHojas = 0;
      if (particulas.length < 200) emitirHoja();
    }

    // Medidor: fotogramas por segundo
    rendimiento.reloj += dt; rendimiento.cuenta++;
    if (rendimiento.reloj >= 1) { rendimiento.fps = rendimiento.cuenta / rendimiento.reloj; rendimiento.reloj = 0; rendimiento.cuenta = 0; }
    rendimiento.msActualizar = rendimiento.msActualizar * 0.9 + (performance.now() - t0) * 0.1;
  }

  /* =================================================================
   * DIBUJADO (cada fotograma)
   * ================================================================= */
  function dibujarDecorado(g, d, cx, cy, foco) {
    const s = Decorados.obtener(d.sprite, d.v);
    if (!s) return;
    const info = d.info;
    // Si el personaje está detrás (copa de árbol, tejado), se vuelve translúcido
    const semi = info.pie.w * 8 + 6;
    const detras = foco && info.copa &&
      Math.abs(foco.x - d.x) < semi && foco.y < d.y - 2 && foco.y > d.y - info.copa + 8;
    if (detras) g.globalAlpha = 0.5;
    // Fase 9C: los árboles se mecen con el viento (la copa se desplaza, el tronco no)
    const mece = info.arbol && typeof Clima !== 'undefined' && typeof VidaAmbiental !== 'undefined' && VidaAmbiental.presupuesto().viento ? Math.round(Clima.mecer(d.x, d.azar * 10) * (0.6 + Clima.viento * 1.2)) : 0;
    if (mece) {
      const corte = Math.max(4, s.lienzo.height - 12), x = Math.round(d.x - s.ax - cx), y = Math.round(d.y - s.ay - cy);
      const medio = Math.round(corte * 0.55);
      g.drawImage(s.lienzo, 0, 0, s.lienzo.width, medio, x + mece, y, s.lienzo.width, medio);
      g.drawImage(s.lienzo, 0, medio, s.lienzo.width, corte - medio, x + Math.round(mece / 2), y + medio, s.lienzo.width, corte - medio);
      g.drawImage(s.lienzo, 0, corte, s.lienzo.width, s.lienzo.height - corte, x, y + corte, s.lienzo.width, s.lienzo.height - corte);
    } else g.drawImage(s.lienzo, Math.round(d.x - s.ax - cx), Math.round(d.y - s.ay - cy));
    g.globalAlpha = 1;

    // Árboles del bosque que brillan cuando el bosque despierta
    if (despertar > 0 && info.arbol && d.bioma === iBosque && d.azar < ConfigMundo.despertar.arbolesBrillo * despertar) {
      const noche = Util.limitar(luzActual - 1, 0, 1);
      const pulso = 0.35 + 0.25 * Math.sin(tiempo * 1.4 + d.azar * 40) + 0.3 * noche;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = Util.limitar(pulso * (0.5 + despertar * 0.5), 0, 1);
      g.drawImage(brillo, Math.round(d.x - 24 - cx), Math.round(d.y - info.copa * 0.6 - 24 - cy));
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(200, 255, 235, 0.9)';
      for (let k = 0; k < 3; k++) {
        const f = tiempo * 0.8 + k * 2.1 + d.azar * 9;
        if (Math.sin(f * 3) < 0.3) continue;
        g.fillRect(Math.round(d.x + Math.sin(f) * 12 - cx), Math.round(d.y - info.copa * 0.6 + Math.cos(f * 1.3) * 10 - cy), 1, 1);
      }
      g.globalCompositeOperation = 'source-over';
    }
  }

  function dibujarAgua(g, cx, cy) {
    const tx0 = Math.max(0, Math.floor(cx / TS)), ty0 = Math.max(0, Math.floor(cy / TS));
    const tx1 = Math.min(ANCHO - 1, Math.floor((cx + camara.ancho) / TS));
    const ty1 = Math.min(ALTO - 1, Math.floor((cy + camara.alto) / TS));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = idx(tx, ty);
        const t = tiles[i];
        const h = Util.hash2(tx, ty), h2 = Util.hash2(ty + 91, tx + 17);
        const ox = tx * TS - cx, oy = ty * TS - cy;
        if (t === T.HIELO) {
          // Destellos sobre el hielo
          const s = Math.sin(tiempo * 0.9 + h * 60);
          if (s > 0.93) {
            g.fillStyle = `rgba(255, 255, 255, ${((s - 0.93) * 12).toFixed(2)})`;
            g.fillRect(ox + 3 + Math.floor(h2 * 9), oy + 3 + Math.floor(h * 9), 1, 1);
          }
          continue;
        }
        if (t !== T.AGUA || profundidad[i] < 2) continue;
        // Ondas lentas que se desplazan
        const desp = (tiempo * 4 + h * 12) % 12;
        g.fillStyle = 'rgba(200, 235, 245, 0.12)';
        g.fillRect(ox + Math.floor(desp), oy + 3 + Math.floor(h2 * 10), 5, 1);
        // Destellos de luz
        const s = Math.sin(tiempo * 1.6 + h * 50);
        if (s > 0.85) {
          g.fillStyle = `rgba(235, 250, 255, ${((s - 0.85) * 6).toFixed(2)})`;
          const sx = ox + 4 + Math.floor(h2 * 8), sy = oy + 4 + Math.floor(h * 8);
          g.fillRect(sx, sy, 3, 1);
          g.fillRect(sx + 1, sy - 1, 1, 3);
        }
      }
    }
  }

  function dibujarEfectosSuelo(g, cx, cy) {
    // Marcador del destino actual
    if (destino) {
      const x = Math.round(destino.x - cx), y = Math.round(destino.y - cy);
      const bob = Math.round(Math.sin(tiempo * 6));
      g.fillStyle = 'rgba(255, 236, 170, 0.8)';
      g.fillRect(x - 2, y, 1, 1); g.fillRect(x + 2, y, 1, 1);
      g.fillRect(x, y - 1, 1, 1); g.fillRect(x, y + 1, 1, 1);
      g.fillRect(x - 1, y - 7 + bob, 3, 1);
      g.fillRect(x, y - 6 + bob, 1, 1);
    }
    // Ondas de click
    for (const e of efectos) {
      const p = e.t / e.dur;
      const r = 2 + p * 9;
      const alfa = (1 - p).toFixed(2);
      g.fillStyle = e.ok ? `rgba(255, 240, 180, ${alfa})` : `rgba(255, 110, 95, ${alfa})`;
      const ex = e.x - cx, ey = e.y - cy;
      for (let k = 0; k < 18; k++) {
        const ang = (k / 18) * Util.TAU;
        g.fillRect(Math.round(ex + Math.cos(ang) * r), Math.round(ey + Math.sin(ang) * r * 0.5), 1, 1);
      }
      if (!e.ok && p < 0.7) {
        for (let k = -2; k <= 2; k++) {
          g.fillRect(Math.round(ex + k), Math.round(ey + k), 1, 1);
          g.fillRect(Math.round(ex + k), Math.round(ey - k), 1, 1);
        }
      }
    }
  }

  function dibujarParticulas(g, cx, cy) {
    for (const p of particulas) {
      const resto = p.dur - p.vida;
      g.globalAlpha = p.tipo === 'hoja' ? Math.min(1, resto) : 1 - p.vida / p.dur;
      g.fillStyle = p.color;
      const x = Math.round(p.x - cx), y = Math.round(p.y - cy);
      if (p.tipo === 'hoja') {
        // Alterna orientación para simular que gira al caer
        if (Math.sin(p.vida * 6 + p.fase) > 0) g.fillRect(x, y, 2, 1);
        else g.fillRect(x, y, 1, 2);
      } else {
        g.fillRect(x, y, 1, 1);
      }
    }
    g.globalAlpha = 1;
  }

  function dibujarAmbiente(g, cx, cy, foco) {
    const W = camara.ancho, H = camara.alto;
    // Peso de cada momento según la luz actual (se mezclan en las transiciones)
    const manana = Util.limitar(1 - luzActual, 0, 1);
    const tarde = Util.limitar(1 - Math.abs(luzActual - 1), 0, 1);
    const noche = Util.limitar(luzActual - 1, 0, 1);

    Ambiente.dibujarCalor(g, lienzo, W, H, noche);
    Ambiente.dibujarTinte(g, W, H);
    // Fase 9C: la luna aclara un poco la noche
    const luna = typeof Clima !== 'undefined' ? Clima.luna() : 0;

    // Tinte: fresco por la mañana, cálido por la tarde
    g.globalCompositeOperation = 'soft-light';
    if (manana > 0.01) {
      g.fillStyle = `rgba(225, 245, 255, ${(0.3 * manana).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    if (tarde > 0.01) {
      g.fillStyle = `rgba(255, 196, 120, ${(0.35 * tarde).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    // Noche: oscurece y azula la escena
    if (noche > 0.01) {
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = 0.78 * noche * (1 - 0.14 * luna);
      g.fillStyle = '#34407a';
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
    g.globalCompositeOperation = 'source-over';
    // Fase 9C: cielo cubierto, amanecer y atardecer
    if (typeof Clima !== 'undefined') Clima.dibujarCielo(g, W, H, { manana, tarde, noche });

    // Motas y niebla de cada bioma (polen, luciérnagas, nieve, polvo…)
    Ambiente.dibujarPantalla(g, W, H, noche);
    // Fase 9C: lluvia, nieve, arena, niebla, relámpagos
    if (typeof Clima !== 'undefined') Clima.dibujarPantalla(g, W, H, noche);

    // Rayos de sol diagonales (desaparecen de noche)
    g.globalCompositeOperation = 'lighter';
    const ciclo = W + 260;
    const sol = typeof Clima !== 'undefined' ? 1 - Util.limitar(Clima.mezcla.oscurece * 2.5 + Clima.mezcla.niebla, 0, 1) : 1;
    for (let i = 0; noche < 0.99 && sol > 0.05 && i < 4; i++) {
      const base = (((i * 157 - cx * 0.35 + tiempo * 4) % ciclo) + ciclo) % ciclo - 130;
      const a = (0.03 + 0.015 * Math.sin(tiempo * 0.7 + i * 2)) * (1 - noche) * sol;
      g.fillStyle = `rgba(255, 232, 180, ${a.toFixed(3)})`;
      g.beginPath();
      g.moveTo(base, 0);
      g.lineTo(base + 26 + i * 6, 0);
      g.lineTo(base - 70 + i * 6, H);
      g.lineTo(base - 110, H);
      g.closePath();
      g.fill();
    }

    // Halo de luz alrededor del personaje (de noche, como un farolillo)
    if (foco) {
      const x = foco.x - cx, y = foco.y - cy - 10;
      const radio = 60 + 20 * noche;
      const gr = g.createRadialGradient(x, y, 0, x, y, radio);
      gr.addColorStop(0, `rgba(255, 215, 150, ${(0.10 + 0.14 * noche).toFixed(3)})`);
      gr.addColorStop(1, 'rgba(255, 215, 150, 0)');
      g.fillStyle = gr;
      g.fillRect(x - radio, y - radio, radio * 2, radio * 2);
    }

    // Viñeta
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = vineta;
    g.fillRect(0, 0, W, H);
  }

  /**
   * Luces de color (p. ej. puntos de interés) pintadas sobre la oscuridad.
   * @param {Array<{x, y, radio, rgb:[r,g,b]}>} luces en coordenadas del mundo
   */
  function dibujarLuces(g, cx, cy, luces) {
    const noche = Util.limitar(luzActual - 1, 0, 1);
    const intensidad = 0.12 + 0.28 * noche;
    g.globalCompositeOperation = 'lighter';
    for (const l of luces) {
      const x = l.x - cx, y = l.y - cy;
      if (x < -l.radio || y < -l.radio || x > camara.ancho + l.radio || y > camara.alto + l.radio) continue;
      const [r, gg, b] = l.rgb;
      const gr = g.createRadialGradient(x, y, 0, x, y, l.radio);
      gr.addColorStop(0, `rgba(${r}, ${gg}, ${b}, ${intensidad.toFixed(3)})`);
      gr.addColorStop(1, `rgba(${r}, ${gg}, ${b}, 0)`);
      g.fillStyle = gr;
      g.fillRect(x - l.radio, y - l.radio, l.radio * 2, l.radio * 2);
    }
    g.globalCompositeOperation = 'source-over';
  }

  function dibujarMedidor(g) {
    const t = PintorTerreno.estadisticas(), r = Rutas.estadisticas();
    const lineas = [
      `${rendimiento.fps.toFixed(0)} fps · dibujo ${rendimiento.msDibujo.toFixed(1)} ms · lógica ${rendimiento.msActualizar.toFixed(1)} ms`,
      `trozos ${t.enCache} (pintados ${t.pintados}, ${t.msMedia} ms, peor ${t.msPeor})`,
      `decorados ${decoVisibles.length}/${decorados.length} · rutas ${r.busquedas} (${r.msMedia} ms, peor ${r.peorMs.toFixed(1)})`,
      `${DatosBiomas.nombre(foco0 ? biomaEn(foco0.x, foco0.y) : '?')} · despertar ${despertar.toFixed(2)}`,
    ];
    g.font = '7px monospace';
    g.textBaseline = 'top';
    g.fillStyle = 'rgba(0, 0, 0, 0.6)';
    g.fillRect(2, 2, 200, lineas.length * 8 + 4);
    g.fillStyle = '#c8ffb0';
    lineas.forEach((l, i) => g.fillText(l, 4, 4 + i * 8));
  }
  let foco0 = null;

  /**
   * Dibuja el fotograma completo.
   * @param {Array} entidades objetos { y, dibujar(ctx, camX, camY) } que se
   *        ordenan por profundidad junto con los decorados.
   * @param {{x:number,y:number,dir?:string}} foco posición del personaje (luz y transparencias)
   * @param {Array} [luces] luces de color que se pintan encima de la oscuridad
   */
  const capasEncima = [];
  /** Registra una función (g, cx, cy) que se dibuja encima de todo, también de la noche. */
  function alDibujarEncima(fn) { capasEncima.push(fn); }

  function dibujar(entidades, foco, luces) {
    if (!ctx || !generado) return;
    const t0 = performance.now();
    foco0 = foco;
    const g = ctx;
    // Pequeña sacudida (un golpe en una escena)
    const sac = Math.max(typeof Escenas !== 'undefined' ? Escenas.sacudida : 0, typeof EscenasEvento !== 'undefined' ? EscenasEvento.sacudida : 0);
    const cx = Math.round(camara.x + (sac ? (Math.random() - 0.5) * sac * 4 : 0)), cy = Math.round(camara.y + (sac ? (Math.random() - 0.5) * sac * 3 : 0));

    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#16261c';
    g.fillRect(0, 0, camara.ancho, camara.alto);
    PintorTerreno.dibujar(g, cx, cy, camara.ancho, camara.alto, t0);
    dibujarAgua(g, cx, cy);
    if (typeof Clima !== 'undefined') Clima.dibujarReflejos(g, cx, cy, camara.ancho, camara.alto, Util.limitar(luzActual - 1, 0, 1));

    // Sombras de los decorados (antes que las entidades)
    g.fillStyle = 'rgba(12, 28, 18, 0.28)';
    for (const d of decoVisibles) {
      if (!d.info.sombra) continue;
      g.beginPath();
      g.ellipse(d.x - cx + 4, d.y - cy - 1, d.info.sombra, 4.5, 0, 0, Util.TAU);
      g.fill();
    }

    dibujarEfectosSuelo(g, cx, cy);
    // Huellas planas de los eventos (rastro, zarpazos, ceniza…)
    if (typeof EscenasEvento !== 'undefined') EscenasEvento.dibujarSuelo(g, cx, cy);
    // Fase 9C: hierba que se mece, surcos, rayuela, flores en las tumbas, restos
    if (typeof VidaAmbiental !== 'undefined') VidaAmbiental.dibujarSuelo(g, cx, cy);

    // Orden por profundidad (Y de la base): lo de más abajo se dibuja encima
    const lista = decoVisibles.map((d) => ({ y: d.y, deco: d }));
    for (const e of entidades) lista.push({ y: e.y, entidad: e });
    lista.sort((a, b) => a.y - b.y);
    for (const e of lista) {
      if (e.deco) dibujarDecorado(g, e.deco, cx, cy, foco);
      else e.entidad.dibujar(g, cx, cy);
    }

    // Fase 9C: sombras de nubes y partículas de los oficios
    if (typeof Clima !== 'undefined') Clima.dibujarSombras(g, cx, cy, camara.ancho, camara.alto);
    Ambiente.dibujarMundo(g, cx, cy);
    if (typeof VidaAmbiental !== 'undefined') VidaAmbiental.dibujarMundo(g, cx, cy);
    dibujarParticulas(g, cx, cy);
    dibujarAmbiente(g, cx, cy, foco);
    if (luces && luces.length) dibujarLuces(g, cx, cy, luces);
    // Capas por encima de la oscuridad (rótulos de edificios, iconos de escenas…)
    for (const fn of capasEncima) fn(g, cx, cy);
    // Zoom suave de un evento escenificado (sobre la imagen ya pintada)
    const zoom = typeof EscenasEvento !== 'undefined' ? EscenasEvento.zoom : 1;
    if (zoom > 1.002) {
      const W = camara.ancho, H = camara.alto;
      const w = W / zoom, h = H / zoom;
      g.imageSmoothingEnabled = false;
      g.drawImage(g.canvas, (W - w) / 2, (H - h) / 2, w, h, 0, 0, W, H);
    }
    rendimiento.msDibujo = rendimiento.msDibujo * 0.9 + (performance.now() - t0) * 0.1;
    if (medidor) dibujarMedidor(g);
  }

  /** Datos de rendimiento (depuración). */
  function estadisticas() {
    return {
      fps: +rendimiento.fps.toFixed(1),
      msDibujo: +rendimiento.msDibujo.toFixed(2),
      msActualizar: +rendimiento.msActualizar.toFixed(2),
      generacionMs: +rendimiento.generacionMs.toFixed(0),
      preparacionMs: +rendimiento.preparacionMs.toFixed(0),
      mapa: `${ANCHO}×${ALTO} casillas (${ANCHO_PX}×${ALTO_PX} px)`,
      decorados: decorados.length, decoradosVisibles: decoVisibles.length,
      terreno: PintorTerreno.estadisticas(),
      rutas: Rutas.estadisticas(),
    };
  }

  return {
    TS,
    T,
    /* Consultas de solo lectura (minimapa, niebla y pistas) */
    dimensiones: () => ({ ancho: ANCHO, alto: ALTO, anchoPx: ANCHO_PX, altoPx: ALTO_PX }),
    tipoEn,
    biomaEn,
    zonaEn: biomaEn,
    /** Índice de bioma de una casilla (minimapa). */
    biomaCasilla: (tx, ty) => (generado && dentro(tx, ty) ? mapa.bioma[idx(tx, ty)] : 0),
    decoradosMapa: () => decorados,
    /** (Fase 9C) Decorados en pantalla y luz del momento (0..1 cada uno). */
    decoradosVisibles: () => decoVisibles,
    luz: () => ({ manana: Util.limitar(1 - luzActual, 0, 1), tarde: Util.limitar(1 - Math.abs(luzActual - 1), 0, 1), noche: Util.limitar(luzActual - 1, 0, 1) }),
    arbolesMapa: () => decorados,   // nombre antiguo (fases 1-4)
    alDibujarEncima,
    vistaCamara: () => ({ x: camara.x, y: camara.y, ancho: camara.ancho, alto: camara.alto }),
    mundoAPantalla,
    get generado() { return generado; },
    get despertar() { return despertar; },
    preparar,
    configurarLienzo,
    redimensionar,
    centrarCamara,
    pantallaAMundo,
    puedeEstar,
    sueloCercano,
    tipoEnPixel,
    buscarRuta,
    longitudRuta,
    distanciaRuta,
    caminoAbstracto: (x0, y0, x1, y1) => (generado ? Rutas.caminoAbstracto(x0, y0, x1, y1) : null),
    efectoClick,
    marcarDestino,
    emitirPolvo,
    fijarMomento,
    fijarDespertar,
    actualizar,
    dibujar,
    estadisticas,
    mostrarMedidor: (v) => { medidor = v === undefined ? !medidor : !!v; return medidor; },
    puntoInicio: () => ({ x: inicio.x, y: inicio.y }),
  };
})();
