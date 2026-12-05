'use strict';
/* =====================================================================
 * world.js — Mundo: mapa de casillas, colisiones, rutas, cámara,
 * dibujado del terreno y efectos de ambiente (luz y partículas).
 *
 * Resolución: el juego se dibuja en un canvas de baja resolución
 * (≈400×225 píxeles lógicos) que se escala a pantalla con un factor
 * ENTERO y sin suavizado, para que el pixel art se vea nítido.
 *
 * Gráficos provisionales: el terreno y los árboles se generan desde
 * código. Para usar imágenes reales en el futuro:
 *   Recursos.cargar('arbol_0', 'img/arbol_0.png');   // árbol frondoso
 *   Recursos.cargar('arbol_1', 'img/arbol_1.png');   // árbol claro
 *   Recursos.cargar('arbol_2', 'img/arbol_2.png');   // pino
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
 * --------------------------------------------------------------------- */
const Mundo = (() => {
  const TS = 16;                     // tamaño de casilla en píxeles
  const ANCHO = 96, ALTO = 72;       // tamaño del mapa en casillas
  const ANCHO_PX = ANCHO * TS, ALTO_PX = ALTO * TS;
  const T = Object.freeze({ HIERBA: 0, CAMINO: 1, AGUA: 2, ARENA: 3, PUENTE: 4 });
  const RES_OBJETIVO = { ancho: 400, alto: 225 };
  const SEMILLA = 20261205;
  const VECINOS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
  ];

  let lienzo = null, ctx = null;
  let tiles = null;        // tipo de terreno por casilla
  let bloqueo = null;      // 1 = no transitable
  let profundidad = null;  // distancia a tierra de cada casilla de agua
  let arboles = [];
  let arbolesVisibles = [];
  let variantesArbol = [];
  let lienzoTerreno = null;
  let vineta = null;
  let generado = false;
  let tiempo = 0;
  let destino = null;
  let relojHojas = 0;

  // Luz del momento del día: 0 = mañana, 1 = tarde, 2 = noche.
  // La luz actual se acerca poco a poco a la objetivo (transición suave).
  const LUZ_MOMENTO = { manana: 0, tarde: 1, noche: 2 };
  let luzObjetivo = 1;
  let luzActual = 1;

  const camara = { x: 0, y: 0, ancho: RES_OBJETIVO.ancho, alto: RES_OBJETIVO.alto, escala: 1 };
  const camPrevia = { x: 0, y: 0 };
  const inicio = { x: 0, y: 0 };
  const efectos = [];     // ondas de click
  const particulas = [];  // polvo, chispas, hojas
  const motas = [];       // polen y luciérnagas (ambiente)
  const rngEfectos = Util.crearRNG(12345);

  /* ---------- Consultas del mapa ---------- */
  const idx = (x, y) => y * ANCHO + x;
  const dentro = (tx, ty) => tx >= 0 && ty >= 0 && tx < ANCHO && ty < ALTO;
  const esAgua = (t) => t === T.AGUA || t === T.PUENTE;

  function tipoEn(tx, ty) { return dentro(tx, ty) ? tiles[idx(tx, ty)] : -1; }
  function bloqueada(tx, ty) { return !dentro(tx, ty) || bloqueo[idx(tx, ty)] === 1; }
  function tipoEnPixel(x, y) { return tipoEn(Math.floor(x / TS), Math.floor(y / TS)); }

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
   * 64 px). Lo usan los puntos de interés y los personajes.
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
    console.warn(`Sin suelo libre cerca de (${x}, ${y}).`);
    return { x, y };
  }

  /* =================================================================
   * GENERACIÓN DEL MAPA DE PRUEBA
   * ================================================================= */

  /** Altura (en casillas) del camino principal para cada columna. */
  function yCamino(x) {
    return 24 + Math.round(Math.sin((x - 12) * 0.09) * 2.2);
  }

  function generar() {
    const rng = Util.crearRNG(SEMILLA);
    const ruido = Util.crearRuido(SEMILLA + 1);
    tiles = new Uint8Array(ANCHO * ALTO);   // todo hierba (0)
    bloqueo = new Uint8Array(ANCHO * ALTO);
    const poner = (x, y, t) => { if (dentro(x, y)) tiles[idx(x, y)] = t; };

    // 1) Lago grande al sur y un estanque al este (bordes irregulares)
    const lagos = [
      { x: 34, y: 57, rx: 10, ry: 7 },
      { x: 80, y: 43, rx: 4.5, ry: 3.2 },
    ];
    for (const l of lagos) {
      for (let y = Math.floor(l.y - l.ry - 3); y <= l.y + l.ry + 3; y++) {
        for (let x = Math.floor(l.x - l.rx - 3); x <= l.x + l.rx + 3; x++) {
          const dx = (x - l.x) / l.rx, dy = (y - l.y) / l.ry;
          const borde = 1 + (ruido(x * 0.3, y * 0.3) - 0.5) * 0.6;
          if (dx * dx + dy * dy < borde) poner(x, y, T.AGUA);
        }
      }
    }

    // 2) Río serpenteante que baja del norte hasta el lago
    for (let y = 0; y <= 57; y++) {
      const cx = 30 + Math.sin(y * 0.13) * 3 + Math.sin(y * 0.047 + 1) * 2.5;
      for (let x = Math.round(cx - 1.6); x <= Math.round(cx + 1.6); x++) poner(x, y, T.AGUA);
    }

    // 3) Caminos (si pisan agua se convierten en puente)
    const pintarCamino = (x, y) => {
      if (!dentro(x, y)) return;
      const i = idx(x, y);
      tiles[i] = esAgua(tiles[i]) ? T.PUENTE : T.CAMINO;
    };
    const claro = (cx, cy, r) => {
      for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
        for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
          const d = Math.hypot(x - cx, y - cy) + (ruido(x * 0.5, y * 0.5) - 0.5) * 1.5;
          if (d < r) pintarCamino(x, y);
        }
      }
    };
    // Camino principal de oeste a este (2 casillas de ancho)
    for (let x = 0; x < ANCHO; x++) {
      const y = yCamino(x);
      pintarCamino(x, y);
      pintarCamino(x, y + 1);
      // Puentes rectangulares: si una de las dos filas es puente, lo son ambas
      // (el río cruza en diagonal y si no el puente quedaría escalonado)
      if (tiles[idx(x, y)] === T.PUENTE || tiles[idx(x, y + 1)] === T.PUENTE) {
        tiles[idx(x, y)] = T.PUENTE;
        tiles[idx(x, y + 1)] = T.PUENTE;
      }
    }
    // Ramal sur hacia un claro
    for (let y = yCamino(64) + 2; y <= 50; y++) {
      const x = 64 + Math.round(Math.sin(y * 0.25) * 1.5);
      pintarCamino(x, y);
      pintarCamino(x + 1, y);
    }
    claro(65, 51, 4.2);
    // Ramal norte hacia otro claro
    for (let y = 8; y < yCamino(48); y++) {
      const x = 48 + Math.round(Math.sin(y * 0.3) * 1.2);
      pintarCamino(x, y);
      pintarCamino(x + 1, y);
    }
    claro(49, 8, 3.2);

    // 4) Orillas de arena junto al agua
    const copia = tiles.slice();
    for (let y = 0; y < ALTO; y++) {
      for (let x = 0; x < ANCHO; x++) {
        if (copia[idx(x, y)] !== T.HIERBA) continue;
        let junto = false;
        for (let dy = -1; dy <= 1 && !junto; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dentro(x + dx, y + dy) && copia[idx(x + dx, y + dy)] === T.AGUA) { junto = true; break; }
          }
        }
        if (junto) tiles[idx(x, y)] = T.ARENA;
      }
    }

    // 5) Colisiones del terreno: el agua no se puede pisar (el puente sí)
    for (let i = 0; i < tiles.length; i++) bloqueo[i] = tiles[i] === T.AGUA ? 1 : 0;

    calcularProfundidad();

    // 6) Punto de inicio sobre el camino
    inicio.x = 18 * TS + TS / 2;
    inicio.y = (yCamino(18) + 1) * TS;

    // 7) Árboles
    colocarArboles(rng, ruido);
  }

  /** Distancia (en casillas) de cada casilla de agua a la tierra más cercana. */
  function calcularProfundidad() {
    profundidad = new Uint8Array(ANCHO * ALTO);
    const cola = [];
    for (let i = 0; i < tiles.length; i++) {
      if (esAgua(tiles[i])) profundidad[i] = 255;
      else cola.push(i);
    }
    for (let cabeza = 0; cabeza < cola.length; cabeza++) {
      const i = cola[cabeza];
      const x = i % ANCHO, y = (i / ANCHO) | 0;
      for (const [dx, dy] of VECINOS) {
        if (!dentro(x + dx, y + dy)) continue;
        const j = idx(x + dx, y + dy);
        if (profundidad[j] === 255) {
          profundidad[j] = profundidad[i] + 1;
          cola.push(j);
        }
      }
    }
  }

  function colocarArboles(rng, ruido) {
    arboles = [];
    const ocupado = new Uint8Array(ANCHO * ALTO);
    const hayCerca = (x, y, prueba) => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (prueba(x + dx, y + dy)) return true;
        }
      }
      return false;
    };

    for (let y = 0; y < ALTO; y++) {
      for (let x = 0; x < ANCHO; x++) {
        if (tiles[idx(x, y)] !== T.HIERBA) continue;

        // Bosque denso en los bordes, manchas de bosque en el interior
        const borde = Math.min(x, y, ANCHO - 1 - x, ALTO - 1 - y);
        let prob;
        if (borde < 2) prob = 0.85;
        else if (borde < 5) prob = 0.4;
        else prob = ruido(x * 0.11 + 40, y * 0.11 + 40) > 0.6 ? 0.35 : 0.03;
        if (rng() > prob) continue;

        // Ni junto a caminos/agua, ni pegado a otro árbol, ni en el inicio
        if (hayCerca(x, y, (a, b) => dentro(a, b) && tiles[idx(a, b)] !== T.HIERBA)) continue;
        if (hayCerca(x, y, (a, b) => dentro(a, b) && ocupado[idx(a, b)] === 1)) continue;
        if (Math.hypot(x - 18, y - yCamino(18)) < 4) continue;

        ocupado[idx(x, y)] = 1;
        bloqueo[idx(x, y)] = 1; // el tronco bloquea su casilla
        const esPino = rng() < (y < 20 ? 0.55 : 0.3);
        arboles.push({
          tx: x, ty: y,
          x: x * TS + TS / 2,
          y: y * TS + 14,     // base del tronco (para ordenar por profundidad)
          v: esPino ? 2 : (rng() < 0.5 ? 0 : 1),
        });
      }
    }
  }

  /* =================================================================
   * DIBUJO DEL TERRENO (se pinta UNA vez en un lienzo grande)
   * Punto de sustitución: aquí se podría dibujar un tileset real.
   * ================================================================= */
  function pintarTerreno() {
    const W = ANCHO_PX, H = ALTO_PX;
    const r1 = Util.crearRuido(SEMILLA + 2);
    const r2 = Util.crearRuido(SEMILLA + 3);
    const r3 = Util.crearRuido(SEMILLA + 4);

    // 1) Tipo de terreno por píxel, con bordes deformados por ruido
    //    para que las orillas y los caminos parezcan orgánicos.
    const tipoPx = new Uint8Array(W * H);
    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        const real = tiles[(py >> 4) * ANCHO + (px >> 4)];
        let t;
        if (real === T.PUENTE) {
          t = T.AGUA; // bajo el puente hay agua; las tablas se pintan después
        } else {
          const wx = px + (r1(px * 0.09, py * 0.09) - 0.5) * 10;
          const wy = py + (r1(px * 0.09 + 57.3, py * 0.09 + 21.9) - 0.5) * 10;
          t = tipoEn(Math.floor(wx / TS), Math.floor(wy / TS));
          if (t === -1 || t === T.PUENTE) t = real;
        }
        tipoPx[py * W + px] = t;
      }
    }

    // 2) Color base por píxel con paletas cortas y tramado (dither)
    const pal = (lista) => lista.map(Util.hexARgb);
    const P_HIERBA = pal(['#3d7436', '#4a843c', '#589445', '#67a24d', '#7cb257']);
    const P_CAMINO = pal(['#86653f', '#977449', '#a78456', '#b89565']);
    const P_ARENA = pal(['#c4a878', '#d2b887', '#dfc897']);
    const P_AGUA = pal(['#5aaabb', '#4593ab', '#367d9c', '#2b6a8c', '#22577a', '#1c4769']);
    const ESPUMA = Util.hexARgb('#d8eeea');
    const ORILLA = Util.hexARgb('#8fcad3');
    const BORDE_CAMINO = Util.hexARgb('#6f5236');
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const elegir = (lista, v) => lista[Util.limitar(Math.floor(v * lista.length), 0, lista.length - 1)];
    const esTierra = (x, y) => x >= 0 && y >= 0 && x < W && y < H && tipoPx[y * W + x] !== T.AGUA;
    const esHierba = (x, y) => x >= 0 && y >= 0 && x < W && y < H && tipoPx[y * W + x] === T.HIERBA;

    const profundidadSuave = (px, py) => {
      const fx = px / TS - 0.5, fy = py / TS - 0.5;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const ax = fx - x0, ay = fy - y0;
      const p = (x, y) => Math.min(5, profundidad[idx(Util.limitar(x, 0, ANCHO - 1), Util.limitar(y, 0, ALTO - 1))]);
      return Util.lerp(Util.lerp(p(x0, y0), p(x0 + 1, y0), ax), Util.lerp(p(x0, y0 + 1), p(x0 + 1, y0 + 1), ax), ay);
    };

    lienzoTerreno = Util.crearLienzo(W, H);
    const g = lienzoTerreno.getContext('2d');
    const img = g.createImageData(W, H);
    const d = img.data;

    for (let py = 0; py < H; py++) {
      for (let px = 0; px < W; px++) {
        const i = py * W + px;
        const t = tipoPx[i];
        const b = BAYER[((py & 3) << 2) | (px & 3)] / 16 - 0.5;
        let c;
        if (t === T.HIERBA) {
          const n = r2(px * 0.015, py * 0.015) * 0.6 + r3(px * 0.07, py * 0.07) * 0.4;
          c = elegir(P_HIERBA, (n - 0.2) / 0.6 + b * 0.22);
        } else if (t === T.CAMINO) {
          c = elegir(P_CAMINO, (r3(px * 0.12, py * 0.12) - 0.15) / 0.7 + b * 0.3);
          if (esHierba(px + 1, py) || esHierba(px - 1, py) || esHierba(px, py + 1) || esHierba(px, py - 1)) c = BORDE_CAMINO;
        } else if (t === T.ARENA) {
          c = elegir(P_ARENA, r3(px * 0.1 + 9, py * 0.1) + b * 0.3);
        } else {
          const prof = profundidadSuave(px, py);
          c = elegir(P_AGUA, (prof - 0.6) / 3.2 + r2(px * 0.05 + 77, py * 0.05) * 0.25 - 0.1 + b * 0.18);
          // Espuma y agua clara junto a la orilla
          if (esTierra(px + 1, py) || esTierra(px - 1, py) || esTierra(px, py + 1) || esTierra(px, py - 1)) c = ESPUMA;
          else if (b > -0.2 && (esTierra(px + 2, py) || esTierra(px - 2, py) || esTierra(px, py + 2) || esTierra(px, py - 2))) c = ORILLA;
        }
        const k = i * 4;
        d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);

    // 3) Detalles: matas, flores, piedras, guijarros, nenúfares
    const rng = Util.crearRNG(SEMILLA + 5);
    const p = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    const tipoP = (x, y) => (x >= 0 && y >= 0 && x < W && y < H) ? tipoPx[y * W + x] : -1;
    const FLORES = ['#f4e27a', '#f29bb8', '#f7f4ec', '#b7a4ee', '#ef8a5e'];
    const azar = (n) => Math.floor(rng() * n);

    for (let ty = 0; ty < ALTO; ty++) {
      for (let tx = 0; tx < ANCHO; tx++) {
        const t = tiles[idx(tx, ty)];
        const ox = tx * TS, oy = ty * TS;

        if (t === T.HIERBA) {
          const matas = azar(3);
          for (let k = 0; k < matas; k++) {
            const x = ox + 1 + azar(13), y = oy + 2 + azar(12);
            if (tipoP(x, y) !== T.HIERBA || tipoP(x + 2, y) !== T.HIERBA) continue;
            p(x, y, 1, 2, '#33652f');
            p(x + 2, y, 1, 2, '#33652f');
            p(x + 1, y - 1, 1, 3, '#3c7235');
            p(x + 1, y - 1, 1, 1, '#8cc265');
          }
          if (rng() < 0.07) {
            const col = FLORES[azar(FLORES.length)];
            const n = 1 + azar(3);
            for (let k = 0; k < n; k++) {
              const x = ox + 2 + azar(12), y = oy + 2 + azar(12);
              if (tipoP(x, y) !== T.HIERBA) continue;
              p(x, y + 1, 1, 1, '#2f5e2b');
              p(x - 1, y, 1, 1, col); p(x + 1, y, 1, 1, col); p(x, y - 1, 1, 1, col);
              p(x, y, 1, 1, '#fff6c2');
            }
          }
          if (rng() < 0.025) {
            const x = ox + 3 + azar(9), y = oy + 3 + azar(9);
            if (tipoP(x, y) === T.HIERBA) {
              p(x, y + 2, 4, 1, 'rgba(0,0,0,0.2)');
              p(x, y, 3, 2, '#7d827c');
              p(x, y, 2, 1, '#a9aea6');
            }
          }
        } else if (t === T.CAMINO) {
          for (let k = 0; k < 3; k++) {
            if (rng() < 0.4) continue;
            const x = ox + azar(16), y = oy + azar(16);
            if (tipoP(x, y) === T.CAMINO) p(x, y, 1, 1, rng() < 0.5 ? '#6e5236' : '#c9a777');
          }
        } else if (t === T.ARENA) {
          for (let k = 0; k < 2; k++) {
            const x = ox + azar(16), y = oy + azar(16);
            if (tipoP(x, y) === T.ARENA) p(x, y, 1, 1, rng() < 0.5 ? '#b39a6c' : '#ecd9ab');
          }
        } else if (t === T.AGUA && profundidad[idx(tx, ty)] >= 2 && rng() < 0.06) {
          // Nenúfar
          const x = ox + 4 + azar(8), y = oy + 4 + azar(8);
          p(x - 2, y - 1, 5, 3, '#3f7f3a');
          p(x - 1, y - 2, 3, 1, '#3f7f3a');
          p(x - 1, y + 2, 3, 1, '#2f6a2e');
          p(x - 1, y - 1, 2, 1, '#5d9e4c');
          p(x + 1, y - 2, 1, 2, '#2b6a8c'); // muesca
          if (rng() < 0.4) { p(x, y, 2, 1, '#f3b6c8'); p(x, y - 1, 1, 1, '#fde1ea'); }
        }
      }
    }

    // 4) Puentes de madera (las tablas van en vertical: se cruza en horizontal)
    for (let ty = 0; ty < ALTO; ty++) {
      for (let tx = 0; tx < ANCHO; tx++) {
        if (tiles[idx(tx, ty)] !== T.PUENTE) continue;
        const ox = tx * TS, oy = ty * TS;
        for (let k = 0; k < TS; k += 4) {
          p(ox + k, oy, 3, TS, k % 8 === 0 ? '#9c6c40' : '#8e6139');
          p(ox + k, oy, 3, 1, '#b8885a');
          p(ox + k + 3, oy, 1, TS, '#5b3a22');
          p(ox + k + 1, oy + 2 + ((tx + k) % 3) * 4, 1, 1, '#4a2f1b'); // clavos
        }
        if (tipoEn(tx, ty - 1) !== T.PUENTE) { // barandilla superior
          p(ox, oy - 2, TS, 3, '#5a3a22');
          p(ox, oy - 2, TS, 1, '#8a5c36');
          p(ox + 3, oy - 6, 2, 5, '#4a2f1b');
          p(ox + 3, oy - 6, 2, 1, '#8a5c36');
          p(ox + 11, oy - 6, 2, 5, '#4a2f1b');
          p(ox + 11, oy - 6, 2, 1, '#8a5c36');
        }
        if (tipoEn(tx, ty + 1) !== T.PUENTE) { // barandilla inferior y sombra
          p(ox, oy + TS, TS, 3, 'rgba(10,30,45,0.35)');
          p(ox, oy + TS - 3, TS, 3, '#5a3a22');
          p(ox, oy + TS - 3, TS, 1, '#8a5c36');
        }
      }
    }
  }

  /* =================================================================
   * ÁRBOLES (pre-renderizados en lienzos pequeños = "sprites")
   * ================================================================= */
  function circulo(g, cx, cy, r, color) {
    g.fillStyle = color;
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r + r * 0.8 - y * y));
      g.fillRect(cx - w, cy + y, w * 2 + 1, 1);
    }
  }

  function arbolFrondoso(c, semilla) {
    const rng = Util.crearRNG(semilla);
    const W = 38, H = 46, ax = 19, ay = 44;
    const lz = Util.crearLienzo(W, H);
    const g = lz.getContext('2d');

    // Tronco y raíces
    g.fillStyle = c.tronco; g.fillRect(16, 26, 6, 18);
    g.fillStyle = c.troncoOsc; g.fillRect(20, 26, 2, 18);
    g.fillStyle = c.troncoClaro; g.fillRect(16, 28, 1, 15);
    g.fillStyle = c.tronco; g.fillRect(14, 42, 2, 2); g.fillRect(22, 42, 2, 2);

    // Copa: varias masas de hojas superpuestas con contorno y luces
    const masas = [[19, 15, 12], [10, 22, 8], [28, 22, 8], [19, 26, 8], [12, 11, 7], [26, 12, 7]];
    for (const [x, y, r] of masas) circulo(g, x, y, r + 1, c.contorno);
    for (const [x, y, r] of masas) circulo(g, x, y, r, c.oscuro);
    for (const [x, y, r] of masas) circulo(g, x - 1, y - 2, r - 2, c.medio);
    circulo(g, 14, 10, 4, c.claro);
    circulo(g, 21, 8, 3, c.claro);
    circulo(g, 9, 18, 3, c.claro);
    circulo(g, 25, 15, 2, c.claro);
    // Textura de hojas
    for (let k = 0; k < 70; k++) {
      const [bx, by, br] = masas[Math.floor(rng() * masas.length)];
      const a = rng() * Util.TAU, dist = rng() * (br - 2);
      const x = Math.round(bx + Math.cos(a) * dist), y = Math.round(by + Math.sin(a) * dist);
      g.fillStyle = (y < 16 && rng() < 0.6) ? c.brillo : c.oscuro;
      g.fillRect(x, y, 1, 1);
    }
    return { lienzo: lz, ax, ay, copaArriba: 42, sombra: 14 };
  }

  function pino(c) {
    const W = 32, H = 50, ax = 16, ay = 48;
    const lz = Util.crearLienzo(W, H);
    const g = lz.getContext('2d');

    g.fillStyle = c.tronco; g.fillRect(14, 38, 4, 10);
    g.fillStyle = c.troncoOsc; g.fillRect(16, 38, 2, 10);

    // Pisos de ramas: [fila superior, alto, semiancho]
    const pisos = [[3, 12, 5], [10, 13, 8], [18, 13, 11], [26, 14, 14]];
    const triangulo = (arriba, alto, semi, color, soloIzq) => {
      g.fillStyle = color;
      for (let r = 0; r < alto; r++) {
        const hw = Math.round(((r + 1) / alto) * semi);
        g.fillRect(16 - hw, arriba + r, soloIzq ? Math.max(1, Math.floor(hw * soloIzq)) : hw * 2 + 1, 1);
      }
    };
    for (const [a, al, s] of pisos) triangulo(a - 1, al + 2, s + 1, c.contorno);
    for (const [a, al, s] of pisos) {
      triangulo(a, al, s, c.oscuro);
      triangulo(a, al - 1, s, c.medio, 0.9);
      triangulo(a, al - 3, s, c.claro, 0.4);
    }
    const rng = Util.crearRNG(77);
    for (let k = 0; k < 25; k++) {
      const [a, al, s] = pisos[Math.floor(rng() * pisos.length)];
      const r = Math.floor(rng() * (al - 2));
      const hw = Math.round(((r + 1) / al) * s);
      g.fillStyle = c.brillo;
      g.fillRect(16 - hw + Math.floor(rng() * Math.max(1, hw)), a + r, 1, 1);
    }
    return { lienzo: lz, ax, ay, copaArriba: 46, sombra: 11 };
  }

  function crearVariantesArbol() {
    variantesArbol = [
      arbolFrondoso({
        contorno: '#1d3a24', oscuro: '#2c5a32', medio: '#3c773b', claro: '#5a9646', brillo: '#86bd5c',
        tronco: '#6b4a2f', troncoOsc: '#4a3120', troncoClaro: '#8a6442',
      }, 11),
      arbolFrondoso({
        contorno: '#26361b', oscuro: '#3d5a26', medio: '#557a2f', claro: '#7a9d3c', brillo: '#b4c75a',
        tronco: '#76573a', troncoOsc: '#4f3825', troncoClaro: '#987454',
      }, 23),
      pino({
        contorno: '#122a22', oscuro: '#1f4a38', medio: '#2b6047', claro: '#3f7c57', brillo: '#64a06c',
        tronco: '#5e4029', troncoOsc: '#3f2a1a',
      }),
    ];
  }

  /* =================================================================
   * INICIALIZACIÓN, LIENZO Y CÁMARA
   * ================================================================= */

  /** Genera el mundo la primera vez (es costoso: se hace una sola vez). */
  function preparar() {
    if (generado) return;
    generar();
    crearVariantesArbol();
    pintarTerreno();
    generado = true;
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
    iniciarMotas();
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
   * BÚSQUEDA DE RUTAS (A* sobre casillas + suavizado)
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

  function aEstrella(sx, sy, ex, ey) {
    const N = ANCHO * ALTO;
    const coste = new Float32Array(N).fill(Infinity);
    const padre = new Int32Array(N).fill(-1);
    const cerrado = new Uint8Array(N);
    const iIni = idx(sx, sy), iFin = idx(ex, ey);
    const heuristica = (x, y) => {
      const dx = Math.abs(x - ex), dy = Math.abs(y - ey);
      return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
    };
    const abiertos = new MonticuloMin();
    coste[iIni] = 0;
    abiertos.insertar(iIni, heuristica(sx, sy));

    while (abiertos.tamano) {
      const actual = abiertos.extraer();
      if (actual === iFin) break;
      if (cerrado[actual]) continue;
      cerrado[actual] = 1;
      const ax = actual % ANCHO, ay = (actual / ANCHO) | 0;
      for (const [dx, dy, c] of VECINOS) {
        const nx = ax + dx, ny = ay + dy;
        if (bloqueada(nx, ny)) continue;
        // En diagonal no se pueden "cortar" esquinas
        if (dx && dy && (bloqueada(ax + dx, ay) || bloqueada(ax, ay + dy))) continue;
        const ni = idx(nx, ny);
        if (cerrado[ni]) continue;
        const nuevo = coste[actual] + c;
        if (nuevo < coste[ni]) {
          coste[ni] = nuevo;
          padre[ni] = actual;
          abiertos.insertar(ni, nuevo + heuristica(nx, ny));
        }
      }
    }

    if (iFin !== iIni && padre[iFin] === -1) return null;
    const camino = [];
    for (let i = iFin; i !== -1; i = padre[i]) {
      camino.push({ x: i % ANCHO, y: (i / ANCHO) | 0 });
      if (i === iIni) break;
    }
    return camino.reverse();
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
   * Si el destino no es transitable, busca el punto libre más cercano.
   * Devuelve un array de puntos o null si no hay camino.
   */
  function buscarRuta(x0, y0, x1, y1) {
    if (!generado) return null;
    let sx = Math.floor(x0 / TS), sy = Math.floor(y0 / TS);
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

    const casillas = aEstrella(sx, sy, ex, ey);
    if (!casillas) return null;

    const puntos = casillas.slice(1).map((c) => ({ x: c.x * TS + TS / 2, y: c.y * TS + TS / 2 }));
    const final = (exacto && puedeEstar(x1, y1)) ? { x: x1, y: y1 } : { x: ex * TS + TS / 2, y: ey * TS + TS / 2 };
    if (puntos.length) puntos[puntos.length - 1] = final;
    else puntos.push(final);
    return suavizar({ x: x0, y: y0 }, puntos);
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
        vida: 0, dur: 0.45 + rngEfectos() * 0.2,
      });
    }
  }

  function marcarDestino(punto) {
    destino = punto ? { x: punto.x, y: punto.y } : null;
  }

  /** Pequeña nube de polvo bajo los pies al caminar. */
  function emitirPolvo(x, y) {
    const t = tipoEnPixel(x, y);
    const color = t === T.HIERBA ? '#a6d27c' : t === T.PUENTE ? '#c9a27a' : '#dcc79f';
    for (let k = 0; k < 3; k++) {
      particulas.push({
        tipo: 'polvo', x: x + (rngEfectos() - 0.5) * 6, y: y - 1, color,
        vx: (rngEfectos() - 0.5) * 12, vy: -6 - rngEfectos() * 8, g: 18,
        vida: 0, dur: 0.35 + rngEfectos() * 0.25,
      });
    }
  }

  function emitirHoja() {
    const frondosos = arbolesVisibles.filter((a) => a.v !== 2);
    if (!frondosos.length) return;
    const a = frondosos[Math.floor(rngEfectos() * frondosos.length)];
    const colores = ['#7cb257', '#9cc25f', '#d6b04a', '#c47a3a'];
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

  function iniciarMotas() {
    motas.length = 0;
    const r = Util.crearRNG(999);
    for (let k = 0; k < 45; k++) {
      motas.push({
        x: r() * camara.ancho, y: r() * camara.alto,
        z: 0.6 + r() * 0.6,                 // parallax
        vx: (r() - 0.5) * 4, vy: -1 - r() * 3,
        fase: r() * Util.TAU,
        tipo: r() < 0.22 ? 'luciernaga' : 'polen',
      });
    }
  }

  function calcularArbolesVisibles() {
    const x0 = camara.x - 40, x1 = camara.x + camara.ancho + 40;
    const y0 = camara.y - 10, y1 = camara.y + camara.alto + 60;
    arbolesVisibles = arboles.filter((a) => a.x > x0 && a.x < x1 && a.y > y0 && a.y < y1);
  }

  /* =================================================================
   * ACTUALIZACIÓN (cada fotograma)
   * ================================================================= */
  /** Cambia la iluminación según el momento del día ('manana', 'tarde', 'noche'). */
  function fijarMomento(momento, inmediato = false) {
    luzObjetivo = momento in LUZ_MOMENTO ? LUZ_MOMENTO[momento] : 1;
    if (inmediato) luzActual = luzObjetivo;
  }

  function actualizar(dt, foco) {
    tiempo += dt;
    luzActual += (luzObjetivo - luzActual) * (1 - Math.exp(-dt * 1.2));
    if (foco) seguir(foco.x, foco.y, dt);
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

    // Motas de ambiente en espacio de pantalla con parallax
    const W = camara.ancho, H = camara.alto;
    for (const m of motas) {
      m.x += m.vx * dt + Math.sin(tiempo * 0.7 + m.fase) * 0.08 - dcx * m.z;
      m.y += m.vy * dt - dcy * m.z;
      if (m.x < -8) m.x += W + 16; else if (m.x > W + 8) m.x -= W + 16;
      if (m.y < -8) m.y += H + 16; else if (m.y > H + 8) m.y -= H + 16;
    }

    calcularArbolesVisibles();
    relojHojas += dt;
    if (relojHojas > 0.4) {
      relojHojas = 0;
      if (particulas.length < 200) emitirHoja();
    }
  }

  /* =================================================================
   * DIBUJADO (cada fotograma)
   * ================================================================= */
  function dibujarArbol(g, a, cx, cy, foco) {
    const sprite = Recursos.obtener('arbol_' + a.v);
    const v = variantesArbol[a.v];
    // Si el personaje está detrás de la copa, ésta se vuelve translúcida
    const detras = foco &&
      Math.abs(foco.x - a.x) < 16 && foco.y < a.y - 2 && foco.y > a.y - v.copaArriba + 8;
    if (detras) g.globalAlpha = 0.5;
    if (sprite) {
      g.drawImage(sprite, Math.round(a.x - sprite.width / 2 - cx), Math.round(a.y - sprite.height - cy));
    } else {
      g.drawImage(v.lienzo, Math.round(a.x - v.ax - cx), Math.round(a.y - v.ay - cy));
    }
    g.globalAlpha = 1;
  }

  function dibujarAgua(g, cx, cy) {
    const tx0 = Math.max(0, Math.floor(cx / TS)), ty0 = Math.max(0, Math.floor(cy / TS));
    const tx1 = Math.min(ANCHO - 1, Math.floor((cx + camara.ancho) / TS));
    const ty1 = Math.min(ALTO - 1, Math.floor((cy + camara.alto) / TS));
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = idx(tx, ty);
        if (tiles[i] !== T.AGUA || profundidad[i] < 2) continue;
        const h = Util.hash2(tx, ty), h2 = Util.hash2(ty + 91, tx + 17);
        const ox = tx * TS - cx, oy = ty * TS - cy;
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
      g.globalAlpha = 0.78 * noche;
      g.fillStyle = '#34407a';
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
    g.globalCompositeOperation = 'source-over';

    // Polen (de día) y luciérnagas (brillan más de noche)
    for (const m of motas) {
      const x = Math.round(m.x), y = Math.round(m.y);
      if (m.tipo === 'polen') {
        const a = (0.3 + 0.3 * Math.sin(tiempo * 2 + m.fase)) * (1 - 0.8 * noche);
        if (a <= 0.01) continue;
        g.fillStyle = `rgba(255, 246, 200, ${a.toFixed(2)})`;
        g.fillRect(x, y, 1, 1);
      } else {
        const a = Math.max(0, Math.sin(tiempo * 1.5 + m.fase)) * (0.6 + 0.4 * noche);
        if (a <= 0.01) continue;
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = `rgba(255, 220, 110, ${(a * (0.2 + 0.2 * noche)).toFixed(2)})`;
        g.fillRect(x - 1, y, 3, 1);
        g.fillRect(x, y - 1, 1, 3);
        g.fillStyle = `rgba(255, 250, 200, ${a.toFixed(2)})`;
        g.fillRect(x, y, 1, 1);
        g.globalCompositeOperation = 'source-over';
      }
    }

    // Rayos de sol diagonales (desaparecen de noche)
    g.globalCompositeOperation = 'lighter';
    const ciclo = W + 260;
    for (let i = 0; noche < 0.99 && i < 4; i++) {
      const base = (((i * 157 - cx * 0.35 + tiempo * 4) % ciclo) + ciclo) % ciclo - 130;
      const a = (0.03 + 0.015 * Math.sin(tiempo * 0.7 + i * 2)) * (1 - noche);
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

  /**
   * Dibuja el fotograma completo.
   * @param {Array} entidades objetos { y, dibujar(ctx, camX, camY) } que se
   *        ordenan por profundidad junto con los árboles.
   * @param {{x:number,y:number}} foco posición del personaje (luz y transparencias)
   * @param {Array} [luces] luces de color que se pintan encima de la oscuridad
   */
  function dibujar(entidades, foco, luces) {
    if (!ctx || !generado) return;
    const g = ctx;
    const cx = Math.round(camara.x), cy = Math.round(camara.y);

    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#16261c';
    g.fillRect(0, 0, camara.ancho, camara.alto);
    g.drawImage(lienzoTerreno, -cx, -cy);
    dibujarAgua(g, cx, cy);

    // Sombras de los árboles (antes que las entidades)
    g.fillStyle = 'rgba(12, 28, 18, 0.28)';
    for (const a of arbolesVisibles) {
      g.beginPath();
      g.ellipse(a.x - cx + 4, a.y - cy - 1, variantesArbol[a.v].sombra, 4.5, 0, 0, Util.TAU);
      g.fill();
    }

    dibujarEfectosSuelo(g, cx, cy);

    // Orden por profundidad (Y de la base): lo de más abajo se dibuja encima
    const lista = arbolesVisibles.map((a) => ({ y: a.y, arbol: a }));
    for (const e of entidades) lista.push({ y: e.y, entidad: e });
    lista.sort((a, b) => a.y - b.y);
    for (const e of lista) {
      if (e.arbol) dibujarArbol(g, e.arbol, cx, cy, foco);
      else e.entidad.dibujar(g, cx, cy);
    }

    dibujarParticulas(g, cx, cy);
    dibujarAmbiente(g, cx, cy, foco);
    if (luces && luces.length) dibujarLuces(g, cx, cy, luces);
  }

  return {
    TS,
    T,
    /* Consultas de solo lectura (minimapa, niebla y pistas) */
    dimensiones: () => ({ ancho: ANCHO, alto: ALTO, anchoPx: ANCHO_PX, altoPx: ALTO_PX }),
    tipoEn,
    arbolesMapa: () => arboles,
    vistaCamara: () => ({ x: camara.x, y: camara.y, ancho: camara.ancho, alto: camara.alto }),
    mundoAPantalla,
    get generado() { return generado; },
    preparar,
    configurarLienzo,
    redimensionar,
    centrarCamara,
    pantallaAMundo,
    puedeEstar,
    sueloCercano,
    tipoEnPixel,
    buscarRuta,
    efectoClick,
    marcarDestino,
    emitirPolvo,
    fijarMomento,
    actualizar,
    dibujar,
    puntoInicio: () => ({ x: inicio.x, y: inicio.y }),
  };
})();
