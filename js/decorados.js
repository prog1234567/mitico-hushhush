'use strict';
/* =====================================================================
 * decorados.js — Sprites del decorado (fase 5): árboles de cada bioma,
 * casas, puestos, rocas, cactus, columnas, la cueva, la torre…
 *
 * Todos se dibujan desde código (pixel art) la primera vez que hacen
 * falta y se guardan en caché. Igual que con los árboles de la fase 1,
 * se pueden sustituir por imágenes reales:
 *   Recursos.cargar('deco_casa_0', 'img/casa_0.png');
 *   Recursos.cargar('deco_cactus', 'img/cactus.png');
 * La imagen se ancla por el centro de su borde inferior.
 *
 * SPRITES describe cada uno (lo usa también el generador del mapa):
 *   pie       { w, h } casillas que ocupa la base (las bloquea si "bloquea")
 *   copa      alto en px por encima de la base: si el jugador queda detrás,
 *             el sprite se vuelve translúcido
 *   sombra    radio en px de la sombra (0 = sin sombra)
 *   mini      color en el minimapa (null = no sale)
 *   chimenea  { x, y } desde la base: de ahí sale humo (ambiente.js)
 *   ventanas  (fase 9C) [[dx, dy, ancho, alto]] desde la base: se encienden de noche
 *   puerta    (fase 9C) [dx, dy, ancho, alto]: se tapia si la casa queda abandonada
 *   arbol     true = árbol (puede brillar cuando el bosque despierta)
 *   variantes número de variantes de color
 *
 * CÓMO AÑADIR UN DECORADO: añade su ficha en SPRITES y su función de
 * dibujo en DIBUJOS (mismo nombre). Después úsalo en DatosBiomas
 * (DECORADOS para colocarlo a mano o VEGETACION para repartirlo).
 * ===================================================================== */

const Decorados = (() => {
  const CONTORNO = '#1a1520';

  const SPRITES = {
    frondoso:      { pie: { w: 1, h: 1 }, bloquea: true, copa: 42, sombra: 14, mini: 'arbol', arbol: true },
    frondosoClaro: { pie: { w: 1, h: 1 }, bloquea: true, copa: 42, sombra: 14, mini: 'arbol', arbol: true },
    pino:          { pie: { w: 1, h: 1 }, bloquea: true, copa: 46, sombra: 11, mini: 'arbol', arbol: true },
    pinoNevado:    { pie: { w: 1, h: 1 }, bloquea: true, copa: 46, sombra: 11, mini: 'arbol', arbol: true },
    arbusto:       { pie: { w: 1, h: 1 }, bloquea: false, copa: 0, sombra: 6, mini: null },
    cactus:        { pie: { w: 1, h: 1 }, bloquea: true, copa: 26, sombra: 6, mini: 'arbol' },
    cactusBajo:    { pie: { w: 1, h: 1 }, bloquea: false, copa: 0, sombra: 5, mini: null },
    arbustoSeco:   { pie: { w: 1, h: 1 }, bloquea: false, copa: 0, sombra: 5, mini: null },
    palmera:       { pie: { w: 1, h: 1 }, bloquea: true, copa: 40, sombra: 12, mini: 'arbol', arbol: true },
    arbolMuerto:   { pie: { w: 1, h: 1 }, bloquea: true, copa: 34, sombra: 9, mini: 'arbol' },
    rocaArena:     { pie: { w: 1, h: 1 }, bloquea: true, copa: 0, sombra: 9, mini: 'roca' },
    rocaNieve:     { pie: { w: 1, h: 1 }, bloquea: true, copa: 0, sombra: 9, mini: 'roca' },
    escombros:     { pie: { w: 1, h: 1 }, bloquea: false, copa: 0, sombra: 0, mini: null },
    columna:       { pie: { w: 1, h: 1 }, bloquea: true, copa: 30, sombra: 6, mini: 'muro' },
    columnaRota:   { pie: { w: 1, h: 1 }, bloquea: true, copa: 0, sombra: 6, mini: 'muro' },
    estatua:       { pie: { w: 1, h: 1 }, bloquea: true, copa: 30, sombra: 7, mini: 'muro' },
    torre:         { pie: { w: 3, h: 2 }, bloquea: true, copa: 58, sombra: 22, mini: 'muro' },
    casa:          { pie: { w: 3, h: 2 }, bloquea: true, copa: 40, sombra: 0, mini: '#9a4a3a', chimenea: { x: 9, y: -40 }, variantes: 4,
                     ventanas: [[-15, -16, 7, 6], [8, -16, 5, 6]], puerta: [-4, -13, 9, 13] },
    posada:        { pie: { w: 4, h: 2 }, bloquea: true, copa: 46, sombra: 0, mini: '#8a3a2e', chimenea: { x: -18, y: -46 },
                     ventanas: [[-24, -23, 5, 6], [-16, -23, 5, 6], [12, -23, 5, 6], [18, -23, 5, 6], [-22, -11, 6, 6], [14, -11, 6, 6]], puerta: [-5, -15, 11, 15] },
    concejo:       { pie: { w: 4, h: 2 }, bloquea: true, copa: 52, sombra: 0, mini: '#5a4a7a', ventanas: [[-19, -23, 6, 8], [11, -23, 6, 8]], puerta: [-6, -19, 13, 19] },
    taller:        { pie: { w: 3, h: 2 }, bloquea: true, copa: 36, sombra: 0, mini: '#7a5a3a', chimenea: { x: 12, y: -36 } },
    botica:        { pie: { w: 3, h: 2 }, bloquea: true, copa: 42, sombra: 0, mini: '#3f8f7a', chimenea: { x: -10, y: -40 }, ventanas: [[-16, -17, 9, 7], [7, -17, 8, 7]], puerta: [-4, -13, 8, 13] },
    templo:        { pie: { w: 3, h: 2 }, bloquea: true, copa: 50, sombra: 0, mini: '#b0a698' },
    herreria:      { pie: { w: 3, h: 2 }, bloquea: true, copa: 38, sombra: 0, mini: '#5a4a44', chimenea: { x: 10, y: -38 }, ventanas: [[-15, -10, 8, 6]], puerta: [0, -13, 9, 13] },
    panaderia:     { pie: { w: 3, h: 2 }, bloquea: true, copa: 40, sombra: 0, mini: '#c4703a', chimenea: { x: -10, y: -40 }, ventanas: [[7, -16, 6, 6], [-16, -16, 9, 6]], puerta: [-4, -13, 8, 13] },
    establo:       { pie: { w: 3, h: 2 }, bloquea: true, copa: 36, sombra: 0, mini: '#7a5230' },
    puesto:        { pie: { w: 2, h: 1 }, bloquea: true, copa: 22, sombra: 0, mini: '#c9a545', variantes: 4 },
    fuente:        { pie: { w: 2, h: 1 }, bloquea: true, copa: 0, sombra: 0, mini: '#6fa8c8' },
    garita:        { pie: { w: 1, h: 1 }, bloquea: true, copa: 28, sombra: 7, mini: '#7a5a3a' },
    tienda:        { pie: { w: 2, h: 1 }, bloquea: true, copa: 24, sombra: 0, mini: '#c9a070', variantes: 2 },
    casaAdobe:     { pie: { w: 3, h: 2 }, bloquea: true, copa: 36, sombra: 0, mini: '#c89a6a', variantes: 3, ventanas: [[-15, -16, 6, 5]], puerta: [-5, -13, 9, 13] },
    tiendaJefa:    { pie: { w: 4, h: 2 }, bloquea: true, copa: 42, sombra: 0, mini: '#b8463c' },
    cuartelOasis:  { pie: { w: 3, h: 2 }, bloquea: true, copa: 38, sombra: 0, mini: '#9a704a' },
    almacenAgua:   { pie: { w: 3, h: 2 }, bloquea: true, copa: 36, sombra: 0, mini: '#4593ab' },
    camello:       { pie: { w: 2, h: 1 }, bloquea: true, copa: 22, sombra: 8, mini: null, variantes: 2 },
    atalaya:       { pie: { w: 1, h: 1 }, bloquea: true, copa: 34, sombra: 8, mini: '#9a7a5a' },
    pozo:          { pie: { w: 1, h: 1 }, bloquea: true, copa: 18, sombra: 6, mini: '#8a7a6a' },
    costillar:     { pie: { w: 2, h: 1 }, bloquea: true, copa: 22, sombra: 0, mini: '#f0e6d0' },
    refugio:       { pie: { w: 3, h: 2 }, bloquea: true, copa: 40, sombra: 0, mini: '#6a4a2e', chimenea: { x: 12, y: -40 }, ventanas: [[-16, -17, 7, 6]], puerta: [-5, -15, 10, 15] },
    cabanaMontana: { pie: { w: 3, h: 2 }, bloquea: true, copa: 38, sombra: 0, mini: '#7a5230', chimenea: { x: 10, y: -38 }, variantes: 2, ventanas: [[-14, -14, 6, 5]], puerta: [-4, -12, 8, 12] },
    santuario:     { pie: { w: 3, h: 2 }, bloquea: true, copa: 46, sombra: 0, mini: '#9aa6b4' },
    tiendaNegra:   { pie: { w: 2, h: 1 }, bloquea: true, copa: 24, sombra: 0, mini: '#3a3444' },
    entradaTunel:  { pie: { w: 2, h: 1 }, bloquea: true, copa: 20, sombra: 0, mini: '#242228' },
    barricada:     { pie: { w: 2, h: 1 }, bloquea: true, copa: 18, sombra: 4, mini: '#6b563c' },
    cueva:         { pie: { w: 3, h: 1 }, bloquea: true, copa: 0, sombra: 0, mini: '#20242c' },
    mojon:         { pie: { w: 1, h: 1 }, bloquea: true, copa: 14, sombra: 6, mini: 'roca' },
    arcoRuinas:    { pie: { w: 1, h: 1 }, bloquea: false, copa: 42, sombra: 0, mini: null },
    // Fase de correcciones: los dos pueblos se reconocen
    posadaOasis:   { pie: { w: 4, h: 2 }, bloquea: true, copa: 44, sombra: 0, mini: '#d8a868', ventanas: [[-7, -23, 2, 3], [7, -23, 2, 3]] },
    arcoOasis:     { pie: { w: 1, h: 1 }, bloquea: false, copa: 46, sombra: 0, mini: '#e0b070' },
    portalRobledo: { pie: { w: 1, h: 1 }, bloquea: false, copa: 44, sombra: 0, mini: '#8a6442' },
    cartel:        { pie: { w: 1, h: 1 }, bloquea: false, copa: 0, sombra: 4, mini: null, variantes: 3 },
    palmeraMaceta: { pie: { w: 1, h: 1 }, bloquea: false, copa: 0, sombra: 5, mini: null },
  };

  const cache = new Map();   // 'sprite|variante' → { lienzo, ax, ay }

  /* ---------- Utilidades de dibujo ---------- */
  function lienzo(w, h) {
    const lz = Util.crearLienzo(w, h);
    const g = lz.getContext('2d');
    const P = (x, y, ww, hh, c) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); };
    return { lz, g, P };
  }

  function circulo(g, cx, cy, r, color) {
    g.fillStyle = color;
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r + r * 0.8 - y * y));
      g.fillRect(cx - w, cy + y, w * 2 + 1, 1);
    }
  }

  /** Contorno oscuro de 1 px alrededor de la silueta (como los personajes). */
  function conContorno(lz) {
    const out = Util.crearLienzo(lz.width + 2, lz.height + 2);
    const g = out.getContext('2d');
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) g.drawImage(lz, dx, dy);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = CONTORNO;
    g.fillRect(0, 0, out.width, out.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(lz, 1, 1);
    return out;
  }

  /** Empaqueta un sprite: lienzo + ancla (base, en px del lienzo). */
  const sprite = (lz, ax, ay) => ({ lienzo: lz, ax, ay });
  const contorneado = (lz, ax, ay) => sprite(conContorno(lz), ax + 1, ay + 1);

  /* =================================================================
   * ÁRBOLES (los de la fase 1 y sus parientes)
   * ================================================================= */
  function arbolFrondoso(c, semilla) {
    const rng = Util.crearRNG(semilla);
    const { lz, g } = lienzo(38, 46);
    g.fillStyle = c.tronco; g.fillRect(16, 26, 6, 18);
    g.fillStyle = c.troncoOsc; g.fillRect(20, 26, 2, 18);
    g.fillStyle = c.troncoClaro; g.fillRect(16, 28, 1, 15);
    g.fillStyle = c.tronco; g.fillRect(14, 42, 2, 2); g.fillRect(22, 42, 2, 2);
    const masas = [[19, 15, 12], [10, 22, 8], [28, 22, 8], [19, 26, 8], [12, 11, 7], [26, 12, 7]];
    for (const [x, y, r] of masas) circulo(g, x, y, r + 1, c.contorno);
    for (const [x, y, r] of masas) circulo(g, x, y, r, c.oscuro);
    for (const [x, y, r] of masas) circulo(g, x - 1, y - 2, r - 2, c.medio);
    circulo(g, 14, 10, 4, c.claro); circulo(g, 21, 8, 3, c.claro);
    circulo(g, 9, 18, 3, c.claro); circulo(g, 25, 15, 2, c.claro);
    for (let k = 0; k < 70; k++) {
      const [bx, by, br] = masas[Math.floor(rng() * masas.length)];
      const a = rng() * Util.TAU, dist = rng() * (br - 2);
      const x = Math.round(bx + Math.cos(a) * dist), y = Math.round(by + Math.sin(a) * dist);
      g.fillStyle = (y < 16 && rng() < 0.6) ? c.brillo : c.oscuro;
      g.fillRect(x, y, 1, 1);
    }
    return sprite(lz, 19, 44);
  }

  function pino(c, nieve) {
    const { lz, g } = lienzo(32, 50);
    g.fillStyle = c.tronco; g.fillRect(14, 38, 4, 10);
    g.fillStyle = c.troncoOsc; g.fillRect(16, 38, 2, 10);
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
    if (nieve) {
      // Nieve sobre cada piso: una franja blanca en la parte de arriba
      for (const [a, al, s] of pisos) {
        for (let r = 0; r < 4; r++) {
          const hw = Math.round(((r + 1) / al) * s);
          g.fillStyle = r < 3 ? '#f4f8fb' : '#c9d8e4';
          g.fillRect(16 - hw, a + r, hw * 2 + (r === 3 ? -1 : 1), 1);
        }
        g.fillStyle = '#dbe6ee';
        g.fillRect(16 - s + 1, a + al - 1, 3, 1);
        g.fillRect(16 + s - 3, a + al - 1, 2, 1);
      }
    }
    return sprite(lz, 16, 48);
  }

  const COLORES_ARBOL = {
    frondoso: { contorno: '#1d3a24', oscuro: '#2c5a32', medio: '#3c773b', claro: '#5a9646', brillo: '#86bd5c', tronco: '#6b4a2f', troncoOsc: '#4a3120', troncoClaro: '#8a6442' },
    frondosoClaro: { contorno: '#26361b', oscuro: '#3d5a26', medio: '#557a2f', claro: '#7a9d3c', brillo: '#b4c75a', tronco: '#76573a', troncoOsc: '#4f3825', troncoClaro: '#987454' },
    pino: { contorno: '#122a22', oscuro: '#1f4a38', medio: '#2b6047', claro: '#3f7c57', brillo: '#64a06c', tronco: '#5e4029', troncoOsc: '#3f2a1a' },
    pinoNevado: { contorno: '#14262a', oscuro: '#21423f', medio: '#2e5752', claro: '#43706a', brillo: '#7fa8a0', tronco: '#5a4232', troncoOsc: '#3c2b20' },
  };

  /* =================================================================
   * DIBUJOS: uno por sprite. Reciben la variante y devuelven { lienzo, ax, ay }
   * ================================================================= */
  const DIBUJOS = {
    frondoso: () => arbolFrondoso(COLORES_ARBOL.frondoso, 11),
    frondosoClaro: () => arbolFrondoso(COLORES_ARBOL.frondosoClaro, 23),
    pino: () => pino(COLORES_ARBOL.pino, false),
    pinoNevado: () => pino(COLORES_ARBOL.pinoNevado, true),

    arbusto() {
      const { lz, g } = lienzo(16, 12);
      circulo(g, 5, 7, 4, '#2f5a2a'); circulo(g, 10, 6, 5, '#3a6a30'); circulo(g, 9, 5, 3, '#4f8a3c');
      g.fillStyle = '#7cb257'; g.fillRect(8, 3, 2, 1); g.fillRect(4, 5, 1, 1);
      g.fillStyle = '#e8d070'; g.fillRect(12, 6, 1, 1); g.fillRect(6, 8, 1, 1);
      return contorneado(lz, 8, 11);
    },

    cactus() {
      const { lz, P } = lienzo(16, 28);
      const V = '#4f8a3c', O = '#3a6a2c', C = '#79b25a';
      P(6, 2, 4, 25, V); P(6, 2, 1, 25, C); P(9, 2, 1, 25, O); P(7, 1, 2, 1, V);
      P(1, 10, 2, 8, V); P(1, 17, 5, 2, V); P(1, 10, 1, 8, C);       // brazo izquierdo
      P(13, 6, 2, 8, V); P(10, 13, 5, 2, V); P(14, 6, 1, 8, O);      // brazo derecho
      for (let y = 4; y < 26; y += 4) { P(7, y, 1, 1, '#d8e6b0'); P(8, y + 2, 1, 1, '#d8e6b0'); }
      P(7, 0, 2, 1, '#f08aa0');
      return contorneado(lz, 8, 27);
    },

    cactusBajo() {
      const { lz, g, P } = lienzo(12, 11);
      circulo(g, 6, 6, 4, '#4f8a3c'); P(3, 4, 2, 4, '#79b25a'); P(8, 4, 1, 5, '#3a6a2c');
      P(5, 1, 2, 2, '#f2c94c'); P(6, 1, 1, 1, '#ff8a6a');
      P(4, 6, 1, 1, '#d8e6b0'); P(7, 7, 1, 1, '#d8e6b0');
      return contorneado(lz, 6, 10);
    },

    arbustoSeco() {
      const { lz, P } = lienzo(14, 10);
      const c = ['#8a6a40', '#a07a48', '#6e5232'];
      const ramas = [[1, 6, 4, 1], [3, 4, 1, 3], [5, 2, 1, 6], [7, 3, 4, 1], [9, 1, 1, 4], [10, 5, 3, 1], [6, 6, 5, 1], [2, 8, 9, 1]];
      ramas.forEach((r, i) => P(r[0], r[1], r[2], r[3], c[i % 3]));
      return contorneado(lz, 7, 9);
    },

    palmera() {
      const { lz, P } = lienzo(34, 42);
      // Tronco curvo con anillos
      for (let y = 14; y < 41; y++) {
        const x = 15 + Math.round(Math.sin((y - 14) * 0.09) * 3);
        P(x, y, 3, 1, (y % 3) ? '#9a6a3e' : '#7a5030');
        P(x, y, 1, 1, '#b8885a');
      }
      // Hojas: arcos que caen hacia los lados
      const hojas = [[-1, -0.3], [1, -0.3], [-1, 0.25], [1, 0.25], [-0.4, -0.9], [0.4, -0.9]];
      for (const [dx, dy] of hojas) {
        for (let k = 0; k < 13; k++) {
          const x = 16 + Math.round(dx * k), y = 13 + Math.round(dy * k + k * k * 0.035);
          P(x, y, 2, 2, '#3d7a34');
          P(x, y, 1, 1, '#6aac4c');
        }
      }
      P(14, 11, 5, 4, '#2f5e2a'); P(15, 12, 2, 2, '#8a5a30'); P(17, 14, 2, 2, '#7a4a28');   // cocos
      return contorneado(lz, 17, 41);
    },

    arbolMuerto() {
      const { lz, P } = lienzo(30, 38);
      const T = '#6e6252', O = '#4e4438', C = '#8e8270';
      P(13, 14, 4, 23, T); P(13, 14, 1, 23, C); P(16, 14, 1, 23, O);
      P(11, 35, 2, 2, T); P(17, 35, 2, 2, T);
      const ramas = [[8, 8, 6, 2], [6, 4, 2, 5], [16, 10, 7, 2], [22, 5, 2, 6], [12, 2, 2, 12], [18, 16, 6, 1], [5, 16, 8, 1], [24, 3, 3, 1], [3, 3, 3, 1]];
      for (const r of ramas) P(r[0], r[1], r[2], r[3], T);
      P(12, 2, 1, 6, C); P(8, 8, 3, 1, C);
      return contorneado(lz, 15, 37);
    },

    rocaArena() { return roca(['#7a4a30', '#95603e', '#b0784e', '#d9a070'], false); },
    rocaNieve() { return roca(['#3f4856', '#525d6c', '#6f7b8c', '#9aa6b4'], true); },

    escombros() {
      const { lz, P } = lienzo(18, 9);
      const c = ['#6b6860', '#827e75', '#99958b', '#55524c'];
      const piedras = [[1, 5, 4, 3], [5, 3, 5, 5], [10, 5, 3, 3], [13, 4, 4, 4], [8, 1, 3, 2]];
      piedras.forEach((p, i) => { P(p[0], p[1], p[2], p[3], c[i % 4]); P(p[0], p[1], p[2], 1, '#a6a198'); });
      P(4, 7, 1, 1, '#4f6a3a'); P(12, 3, 1, 1, '#4f6a3a');
      return contorneado(lz, 9, 8);
    },

    columna() {
      const { lz, P } = lienzo(12, 32);
      P(1, 0, 10, 3, '#a6a198'); P(1, 0, 10, 1, '#c2beb4');                    // capitel
      P(2, 3, 8, 25, '#8f8a80'); P(2, 3, 2, 25, '#b0aba0'); P(8, 3, 2, 25, '#6b675f');
      for (let y = 6; y < 27; y += 5) P(4, y, 1, 3, '#7a766d');                // estrías
      P(0, 28, 12, 3, '#827e75'); P(0, 28, 12, 1, '#a6a198');                  // basa
      P(3, 14, 2, 3, '#5f7a46'); P(7, 22, 2, 2, '#5f7a46');                    // musgo
      return contorneado(lz, 6, 31);
    },

    columnaRota() {
      const { lz, P } = lienzo(20, 18);
      P(3, 4, 8, 11, '#8f8a80'); P(3, 4, 2, 11, '#b0aba0'); P(9, 4, 2, 11, '#6b675f');
      P(3, 3, 3, 1, '#8f8a80'); P(7, 2, 2, 2, '#8f8a80');                      // rotura
      P(1, 15, 12, 2, '#827e75'); P(1, 15, 12, 1, '#a6a198');
      P(12, 12, 7, 4, '#8a857b'); P(12, 12, 7, 1, '#aca79c');                  // trozo caído
      P(5, 9, 2, 2, '#5f7a46');
      return contorneado(lz, 7, 17);
    },

    estatua() {
      const { lz, g, P } = lienzo(16, 32);
      P(1, 24, 14, 7, '#827e75'); P(1, 24, 14, 1, '#a6a198'); P(12, 25, 3, 6, '#6b675f');
      P(4, 10, 8, 14, '#9a958a'); P(4, 10, 2, 14, '#b5b0a5'); P(10, 10, 2, 14, '#76726a');
      circulo(g, 8, 6, 4, '#9a958a'); P(6, 3, 2, 2, '#b5b0a5');
      P(2, 11, 2, 8, '#8f8a80'); P(12, 11, 2, 6, '#8f8a80');                   // brazos
      P(8, 2, 3, 2, '#5f7a46'); P(4, 20, 3, 3, '#5f7a46'); P(9, 15, 2, 2, '#4f6a3a');
      P(6, 6, 1, 1, '#55524c'); P(9, 6, 1, 1, '#55524c');
      return contorneado(lz, 8, 31);
    },

    torre() {
      const { lz, P } = lienzo(46, 60);
      const C = '#8f8a80', O = '#6b675f', L = '#aca79c';
      P(5, 10, 36, 50, C); P(5, 10, 4, 50, L); P(37, 10, 4, 50, O);
      for (let y = 14; y < 58; y += 6) for (let x = 7 + ((y / 6) % 2) * 4; x < 39; x += 8) P(x, y, 6, 1, O);
      // Almenas rotas
      for (const [x, h] of [[5, 6], [13, 10], [21, 3], [29, 8], [35, 4]]) P(x, 10 - h, 6, h, C);
      P(14, 30, 7, 10, '#2a2a30'); P(14, 30, 7, 2, '#45454c');               // ventana
      P(19, 46, 9, 14, '#24242a'); P(19, 46, 9, 2, '#3c3c44');               // puerta
      P(6, 20, 3, 12, '#4f6a3a'); P(32, 36, 4, 9, '#4f6a3a'); P(10, 52, 6, 4, '#5f7a46');
      return contorneado(lz, 23, 59);
    },

    casa(v) {
      const tejados = [
        ['#9a4a3a', '#b85c48', '#6e3226'],
        ['#7a5a3a', '#94704a', '#58402a'],
        ['#4f5e7a', '#647494', '#3a4458'],
        ['#4c6e4a', '#648a62', '#344c32'],
      ][v % 4];
      const { lz, P } = lienzo(48, 44);
      // Paredes
      P(5, 20, 38, 23, '#d6c4a0'); P(5, 20, 38, 2, '#e8dabc'); P(38, 20, 5, 23, '#b8a682');
      for (let y = 26; y < 42; y += 5) P(5, y, 33, 1, '#c4b08c');
      P(20, 30, 9, 13, '#6b4a2f'); P(20, 30, 9, 2, '#8a6442'); P(26, 36, 1, 2, '#e6c160');   // puerta
      P(9, 27, 7, 6, '#3a4a5a'); P(9, 27, 7, 1, '#6b4a2f'); P(12, 27, 1, 6, '#6b4a2f');       // ventana
      P(32, 27, 5, 6, '#3a4a5a'); P(32, 27, 5, 1, '#6b4a2f');
      P(9, 28, 2, 2, '#f2d27a');                                                              // luz
      // Tejado a dos aguas
      for (let r = 0; r < 18; r++) {
        const w = 10 + r * 2;
        P(24 - w / 2 - 1, 3 + r, w + 2, 1, tejados[2]);
        P(24 - w / 2, 3 + r, w, 1, r % 4 === 0 ? tejados[2] : tejados[0]);
        P(24 - w / 2, 3 + r, Math.floor(w / 3), 1, tejados[1]);
      }
      P(31, 2, 5, 9, '#7a6a5a'); P(31, 2, 5, 1, '#9a8a7a');                                  // chimenea
      return contorneado(lz, 24, 43);
    },

    posada() {
      const { lz, P } = lienzo(66, 50);
      P(4, 22, 58, 27, '#c9b28a'); P(4, 22, 58, 2, '#ddc8a0'); P(56, 22, 6, 27, '#a8936e');
      for (let x = 4; x < 62; x += 9) P(x, 22, 2, 27, '#6b4a2f');                             // entramado
      P(4, 34, 58, 2, '#6b4a2f');
      P(28, 34, 11, 15, '#5a3a22'); P(28, 34, 11, 2, '#7a5236'); P(36, 41, 1, 2, '#e6c160');
      for (const x of [9, 17, 45, 51]) { P(x, 26, 5, 6, '#3a4a5a'); P(x + 1, 27, 2, 2, '#f2d27a'); }
      for (const x of [11, 47]) { P(x, 38, 6, 6, '#3a4a5a'); P(x + 1, 39, 2, 2, '#f2d27a'); }
      for (let r = 0; r < 20; r++) {
        const w = 28 + r * 2;
        P(33 - w / 2 - 1, 2 + r, w + 2, 1, '#5a2a1e');
        P(33 - w / 2, 2 + r, w, 1, r % 4 === 0 ? '#6e3226' : '#8a3a2e');
        P(33 - w / 2, 2 + r, Math.floor(w / 4), 1, '#a84e3e');
      }
      P(13, 0, 6, 10, '#7a6a5a');                                                             // chimenea
      // Cartel con una jarra
      P(40, 31, 1, 4, '#4a3120'); P(41, 30, 10, 1, '#4a3120');
      P(44, 31, 6, 6, '#d9a640'); P(45, 32, 3, 4, '#f2e6c0'); P(48, 33, 2, 2, '#d9a640');
      return contorneado(lz, 33, 49);
    },

    concejo() {
      const { lz, P } = lienzo(60, 56);
      P(4, 24, 52, 31, '#d8d0c0'); P(4, 24, 52, 2, '#ebe4d6'); P(50, 24, 6, 31, '#b8ae9c');
      for (const x of [8, 18, 38, 46]) P(x, 28, 3, 27, '#c4baa8');                            // pilastras
      P(24, 36, 13, 19, '#5a3a22'); P(24, 36, 13, 2, '#7a5236'); P(30, 36, 1, 19, '#4a2f1b');
      for (const x of [11, 41]) { P(x, 32, 6, 8, '#3a4a5a'); P(x, 32, 6, 1, '#8a6442'); }
      for (let r = 0; r < 16; r++) {
        const w = 22 + r * 2.5;
        P(30 - w / 2 - 1, 8 + r, w + 2, 1, '#3a2e4e');
        P(30 - w / 2, 8 + r, w, 1, r % 4 === 0 ? '#4a3c62' : '#5a4a7a');
      }
      P(27, 0, 6, 9, '#c4baa8'); P(28, 2, 4, 5, '#3a2e24'); P(29, 3, 2, 3, '#e6c160');        // campana
      P(42, 0, 1, 12, '#4a3120'); P(43, 0, 8, 5, '#b8463c'); P(43, 0, 8, 1, '#d86a5c');       // bandera
      return contorneado(lz, 30, 55);
    },

    taller() {
      const { lz, g, P } = lienzo(50, 40);
      P(4, 16, 42, 23, '#a08060'); P(4, 16, 42, 2, '#b89470');
      P(14, 22, 22, 17, '#3a2e24');                                                           // portón abierto
      P(16, 30, 8, 6, '#8a6442'); P(26, 32, 6, 4, '#6b4a2f');                                 // banco y cajas
      for (let r = 0; r < 14; r++) P(2 + r, 2 + r, 46 - r * 2, 1, r % 3 ? '#6e5236' : '#58402a');
      P(34, 0, 5, 8, '#7a6a5a');
      circulo(g, 7, 32, 5, '#5a3a22'); circulo(g, 7, 32, 3, '#a08060'); P(6, 31, 3, 3, '#5a3a22');   // rueda
      return contorneado(lz, 25, 39);
    },

    puesto(v) {
      const toldo = [['#b8463c', '#f2e6d0'], ['#3f8f7a', '#f2e6d0'], ['#d99a3a', '#f8f0dc'], ['#5d5d8f', '#f2e6d0']][v % 4];
      const { lz, P } = lienzo(32, 26);
      P(3, 9, 2, 16, '#5a3a22'); P(27, 9, 2, 16, '#5a3a22');
      P(2, 16, 28, 6, '#8a6442'); P(2, 16, 28, 1, '#a88058');                                 // mostrador
      P(5, 13, 4, 3, '#d9a640'); P(11, 14, 3, 2, '#7cb257'); P(17, 13, 4, 3, '#c9553f'); P(23, 14, 4, 2, '#e8d8a8');
      for (let x = 0; x < 32; x += 4) { P(x, 3, 4, 6, (x / 4) % 2 ? toldo[1] : toldo[0]); P(x, 9, 4, 2, (x / 4) % 2 ? toldo[1] : toldo[0]); }
      P(0, 2, 32, 1, '#5a3a22');
      return contorneado(lz, 16, 25);
    },

    botica() {
      const { lz, P } = lienzo(48, 44);
      P(5, 20, 38, 23, '#d8d4c4'); P(5, 20, 38, 2, '#ece8d8'); P(38, 20, 5, 23, '#b8b2a2');
      P(20, 30, 8, 13, '#4e3c2c'); P(20, 30, 8, 2, '#6e5640'); P(26, 36, 1, 2, '#e6c160');
      // Escaparate con frascos verdes y hierbas
      P(8, 26, 9, 7, '#2a3a3c'); P(8, 26, 9, 1, '#5a4a3a');
      P(10, 29, 2, 3, '#72d69a'); P(13, 28, 2, 4, '#a8e67a'); P(15, 30, 1, 2, '#e6c160');
      P(31, 26, 8, 7, '#2a3a3c'); P(31, 26, 8, 1, '#5a4a3a'); P(33, 28, 3, 3, '#f2d27a');
      // Tejado verde botica
      for (let r = 0; r < 18; r++) {
        const w = 10 + r * 2;
        P(24 - w / 2 - 1, 3 + r, w + 2, 1, '#264d42');
        P(24 - w / 2, 3 + r, w, 1, r % 4 === 0 ? '#264d42' : '#3a7a68');
        P(24 - w / 2, 3 + r, Math.floor(w / 3), 1, '#4f9a84');
      }
      P(11, 2, 5, 9, '#7a6a5a'); P(11, 2, 5, 1, '#9a8a7a');
      // Cartel colgante de mortero
      P(31, 22, 6, 4, '#3f8f7a'); P(32, 23, 4, 2, '#d8f0e4');
      return contorneado(lz, 24, 43);
    },

    templo() {
      const { lz, P } = lienzo(50, 54);
      P(6, 22, 38, 31, '#cfc8b8'); P(6, 22, 38, 2, '#e4ded0'); P(38, 22, 6, 31, '#aba494');
      for (const x of [9, 38]) P(x, 24, 3, 29, '#bdb6a6');
      // Puerta arqueada
      P(20, 36, 10, 17, '#5a3a22'); P(21, 35, 8, 1, '#5a3a22'); P(20, 36, 10, 2, '#7a5236');
      // Vidriera redonda
      P(22, 26, 6, 6, '#3a4a6a'); P(23, 27, 2, 2, '#ffd27a'); P(25, 29, 2, 2, '#8fd0ff');
      // Tejado y campanario
      for (let r = 0; r < 16; r++) {
        const w = 12 + r * 2;
        P(25 - w / 2 - 1, 7 + r, w + 2, 1, '#4e4840');
        P(25 - w / 2, 7 + r, w, 1, r % 4 === 0 ? '#4e4840' : '#6e665c');
      }
      P(21, 0, 8, 9, '#bdb6a6'); P(23, 2, 4, 5, '#2e2a24'); P(24, 3, 2, 3, '#e6c160');
      return contorneado(lz, 25, 53);
    },

    herreria() {
      const { lz, P } = lienzo(50, 42);
      P(4, 18, 42, 23, '#9a8c82'); P(4, 18, 42, 2, '#b5a69b'); P(40, 18, 6, 23, '#786b62');
      // Fragua abierta con brasa
      P(8, 26, 12, 15, '#2b2422'); P(10, 31, 8, 6, '#b83c28'); P(11, 33, 6, 3, '#ff9a3c');
      // Puerta
      P(25, 28, 9, 13, '#5a3a22'); P(25, 28, 9, 2, '#7a5236');
      // Yunque fuera
      P(37, 36, 6, 2, '#3a3e48'); P(38, 38, 4, 3, '#2a2e36'); P(36, 35, 7, 1, '#687080');
      // Tejado oscuro
      for (let r = 0; r < 15; r++) {
        const w = 16 + r * 2;
        P(25 - w / 2 - 1, 3 + r, w + 2, 1, '#2b282c');
        P(25 - w / 2, 3 + r, w, 1, r % 3 === 0 ? '#3a353a' : '#4f484e');
      }
      P(32, 0, 6, 10, '#5a5552'); P(32, 0, 6, 1, '#7a7470');
      return contorneado(lz, 25, 41);
    },

    panaderia() {
      const { lz, P } = lienzo(48, 44);
      P(5, 20, 38, 23, '#e0cfa8'); P(5, 20, 38, 2, '#f0e2c0'); P(38, 20, 5, 23, '#bfa982');
      P(20, 30, 8, 13, '#6b4a2f'); P(20, 30, 8, 2, '#8a6442'); P(26, 36, 1, 2, '#e6c160');
      // Mostrador con hogazas
      P(8, 27, 9, 6, '#3a2a1e'); P(8, 33, 9, 2, '#8a6442');
      P(9, 31, 3, 2, '#d99a3a'); P(13, 31, 3, 2, '#e6b250');
      P(31, 27, 6, 6, '#3a4a5a'); P(32, 28, 2, 2, '#f2d27a');
      // Tejado terracota cálido
      for (let r = 0; r < 18; r++) {
        const w = 10 + r * 2;
        P(24 - w / 2 - 1, 3 + r, w + 2, 1, '#7a3a1e');
        P(24 - w / 2, 3 + r, w, 1, r % 4 === 0 ? '#8e4624' : '#c46a36');
        P(24 - w / 2, 3 + r, Math.floor(w / 3), 1, '#dc824c');
      }
      P(11, 2, 5, 9, '#7a6a5a'); P(11, 2, 5, 1, '#9a8a7a');
      return contorneado(lz, 24, 43);
    },

    establo() {
      const { lz, P } = lienzo(50, 40);
      P(4, 16, 42, 23, '#8a603c'); P(4, 16, 42, 2, '#a8784e');
      for (let x = 6; x < 44; x += 6) P(x, 16, 1, 23, '#6b4a2f');
      // Puerta doble abierta + heno
      P(14, 24, 14, 15, '#3a2618');
      P(15, 34, 6, 5, '#d9b850'); P(17, 33, 3, 2, '#f0d270');
      P(32, 26, 8, 6, '#2e2016'); P(33, 29, 6, 3, '#d9b850');
      for (let r = 0; r < 14; r++) P(2 + r, 2 + r, 46 - r * 2, 1, r % 3 ? '#6b4a2f' : '#523620');
      return contorneado(lz, 25, 39);
    },

    fuente() {
      const { lz, g, P } = lienzo(34, 24);
      Util.elipsePixel(g, 17, 15, 15, 7, '#8f8a80');
      Util.elipsePixel(g, 17, 14, 13, 5, '#4593ab');
      Util.elipsePixel(g, 17, 13, 10, 3, '#5aaabb');
      P(15, 2, 4, 12, '#a19b90'); P(15, 2, 1, 12, '#c4beb2');
      P(12, 1, 10, 2, '#a19b90'); P(13, 0, 8, 1, '#c4beb2');
      P(16, 3, 2, 1, '#d8eeea'); P(10, 12, 2, 1, '#d8eeea'); P(22, 14, 3, 1, '#d8eeea');
      return contorneado(lz, 17, 22);
    },

    garita() {
      const { lz, P } = lienzo(22, 30);
      P(3, 12, 16, 17, '#8a6442'); P(3, 12, 16, 2, '#a88058'); P(15, 12, 4, 17, '#6b4a2f');
      P(7, 16, 8, 6, '#2a2a30');
      for (let r = 0; r < 10; r++) P(11 - r - 1, 2 + r, r * 2 + 2, 1, r % 3 ? '#4f5e7a' : '#3a4458');
      P(10, 0, 2, 3, '#4a3120'); P(12, 0, 5, 3, '#4f86c6');
      return contorneado(lz, 11, 29);
    },

    tienda(v) {
      const lona = [['#d9b07a', '#b8905a', '#f0d4a0'], ['#c98a6a', '#a86a4c', '#e8b090']][v % 2];
      const { lz, P } = lienzo(38, 26);
      for (let r = 0; r < 20; r++) {
        const w = 4 + r * 1.6;
        P(19 - w / 2, 4 + r, w, 1, lona[0]);
        P(19 - w / 2, 4 + r, w / 3, 1, lona[2]);
        P(19 + w / 6, 4 + r, w / 3, 1, lona[1]);
      }
      P(15, 14, 8, 10, '#5a3a22'); P(16, 15, 6, 9, '#3a2418');                                // entrada
      P(18, 0, 2, 6, '#6b4a2f'); P(20, 0, 5, 3, '#c9553f');
      for (let x = 4; x < 34; x += 6) P(x, 23, 3, 1, '#8a6a40');
      return contorneado(lz, 19, 25);
    },

    casaAdobe(v) {
      const tonos = [
        ['#d9b584', '#edd0a4', '#b89262', '#8a5a3a'],
        ['#cfa274', '#e3bc90', '#ad8154', '#3f8f7a'],
        ['#d6be92', '#ead5ae', '#b39b70', '#b8463c'],
      ][v % 3];
      const { lz, P } = lienzo(48, 38);
      // Cuerpo de adobe
      P(5, 14, 38, 23, tonos[0]); P(5, 14, 38, 2, tonos[1]); P(38, 14, 5, 23, tonos[2]);
      // Pretil y vigas de madera sobresaliendo
      P(4, 11, 40, 3, tonos[2]); P(4, 10, 40, 1, tonos[1]);
      for (const x of [9, 17, 25, 33]) P(x, 14, 2, 2, '#6b4a2f');
      // Puerta sombreada y ventana con celosía
      P(19, 24, 9, 13, '#3a2418'); P(20, 23, 7, 1, '#3a2418'); P(19, 24, 9, 2, '#5a3a22');
      P(9, 21, 6, 5, '#2a221c'); P(10, 22, 4, 3, '#6b4a2f'); P(11, 22, 1, 3, '#2a221c');
      // Toldo de tela junto a la puerta
      P(29, 22, 8, 3, tonos[3]); P(29, 25, 8, 1, '#f2e6d0');
      // Tinaja junto a la entrada
      P(14, 33, 4, 4, '#a85a3a'); P(15, 32, 2, 1, '#c87a52');
      return contorneado(lz, 24, 37);
    },

    tiendaJefa() {
      const { lz, P } = lienzo(64, 46);
      // Gran jaima de mando con franjas carmesí y oro
      for (let r = 0; r < 24; r++) {
        const w = 14 + r * 2;
        P(32 - w / 2, 8 + r, w, 1, r % 5 === 0 ? '#a83c32' : '#d9b47a');
        P(32 - w / 2, 8 + r, Math.floor(w / 4), 1, '#e8ca96');
        P(32 + w / 4, 8 + r, Math.floor(w / 4), 1, '#b8905a');
      }
      // Faldón inferior
      P(4, 32, 56, 13, '#c89e64'); P(4, 32, 56, 2, '#a83c32'); P(52, 32, 8, 13, '#a07846');
      // Entrada amplia con cortinas recogidas
      P(24, 30, 16, 15, '#2a1a14'); P(24, 30, 3, 15, '#a83c32'); P(37, 30, 3, 15, '#a83c32');
      P(27, 30, 10, 2, '#e6c160');
      // Mástil y estandarte del Oasis
      P(31, 0, 2, 9, '#5a3a22'); P(33, 1, 9, 5, '#b8463c'); P(35, 2, 5, 3, '#e6c160');
      P(14, 3, 2, 12, '#5a3a22'); P(48, 3, 2, 12, '#5a3a22');
      return contorneado(lz, 32, 45);
    },

    cuartelOasis() {
      const { lz, P } = lienzo(50, 42);
      P(4, 14, 42, 27, '#c49664'); P(4, 14, 42, 2, '#dbb280'); P(40, 14, 6, 27, '#9e7448');
      // Almenas de adobe
      for (let x = 4; x < 46; x += 7) P(x, 10, 4, 4, '#c49664');
      // Portón y aspilleras
      P(19, 25, 12, 16, '#4a3120'); P(19, 25, 12, 2, '#6b4a2f'); P(24, 25, 2, 16, '#3a2418');
      P(10, 21, 2, 6, '#2a221c'); P(38, 21, 2, 6, '#2a221c');
      // Lanzas apoyadas y estandarte
      P(15, 24, 1, 17, '#6b4a2f'); P(15, 22, 1, 2, '#cfd6df');
      P(34, 24, 1, 17, '#6b4a2f'); P(34, 22, 1, 2, '#cfd6df');
      P(24, 2, 2, 9, '#5a3a22'); P(26, 2, 7, 4, '#c9553f');
      return contorneado(lz, 25, 41);
    },

    almacenAgua() {
      const { lz, g, P } = lienzo(48, 40);
      // Cúpula blanca/arena fresca para guardar agua
      Util.elipsePixel(g, 24, 16, 17, 11, '#e8dcc4');
      Util.elipsePixel(g, 20, 14, 10, 6, '#f4ecda');
      P(6, 18, 36, 21, '#d8c8a8'); P(6, 18, 36, 2, '#ebe0c8'); P(36, 18, 6, 21, '#b6a484');
      P(19, 26, 10, 13, '#3a4a5a'); P(19, 26, 10, 2, '#5a7a8a');
      // Tinajas grandes azules/barro fuera
      P(9, 32, 6, 7, '#367d9c'); P(10, 31, 4, 1, '#5aaabb');
      P(33, 33, 5, 6, '#a85a3a'); P(34, 32, 3, 1, '#c87a52');
      return contorneado(lz, 24, 39);
    },

    camello(v) {
      const pel = v % 2 === 0 ? ['#c89a56', '#a87c3e', '#e2bc80'] : ['#b68246', '#926430', '#d4a268'];
      const { lz, P } = lienzo(28, 22);
      // Patas largas
      P(7, 13, 2, 8, pel[1]); P(11, 13, 2, 8, pel[0]); P(17, 13, 2, 8, pel[1]); P(20, 13, 2, 8, pel[0]);
      // Cuerpo y joroba
      P(6, 8, 16, 6, pel[0]); P(9, 4, 8, 5, pel[0]); P(10, 4, 5, 2, pel[2]);
      // Cuello y cabeza
      P(21, 5, 3, 7, pel[0]); P(23, 3, 4, 3, pel[0]); P(26, 4, 1, 1, '#1a1520');
      // Cola
      P(4, 9, 2, 4, pel[1]);
      // Manta/carga de caravana
      if (v % 2 === 0) { P(9, 6, 8, 4, '#b8463c'); P(10, 7, 6, 2, '#e6c160'); }
      else { P(9, 6, 8, 4, '#3f8f7a'); P(11, 7, 4, 2, '#d9b584'); }
      return contorneado(lz, 14, 21);
    },

    atalaya() {
      const { lz, P } = lienzo(22, 34);
      P(4, 10, 14, 23, '#c49664'); P(4, 10, 14, 2, '#dbb280'); P(14, 10, 4, 23, '#9e7448');
      for (const x of [4, 10, 15]) P(x, 6, 3, 4, '#c49664');
      P(8, 22, 6, 11, '#3a2418'); P(9, 14, 4, 4, '#2a221c');
      P(10, 0, 1, 7, '#5a3a22'); P(11, 1, 6, 3, '#c9553f');
      return contorneado(lz, 11, 33);
    },

    pozo() {
      const { lz, g, P } = lienzo(20, 22);
      Util.elipsePixel(g, 10, 17, 8, 4, '#8a7a6a'); Util.elipsePixel(g, 10, 16, 6, 2, '#2a2420');
      P(2, 4, 2, 13, '#6b4a2f'); P(16, 4, 2, 13, '#6b4a2f'); P(1, 3, 18, 2, '#8a6442');
      P(9, 5, 1, 8, '#c9b28a'); P(8, 12, 3, 3, '#8a6442');
      return contorneado(lz, 10, 21);
    },

    costillar() {
      const { lz, P } = lienzo(40, 24);
      P(2, 18, 36, 3, '#e8dcc0'); P(2, 18, 36, 1, '#fff6e0');                                 // espinazo
      for (let k = 0; k < 6; k++) {
        const x = 5 + k * 6, h = 14 - Math.abs(k - 2.5) * 2;
        P(x, 18 - h, 2, h, '#efe4c8'); P(x + 2, 18 - h, 2, 2, '#efe4c8'); P(x, 18 - h, 1, h, '#fff8e8');
      }
      P(32, 12, 7, 7, '#e8dcc0'); P(34, 14, 2, 2, '#3a2e24');                                 // cráneo
      return contorneado(lz, 20, 23);
    },

    refugio() {
      const { lz, P } = lienzo(50, 44);
      for (let y = 20; y < 43; y += 4) { P(5, y, 40, 3, '#7a5230'); P(5, y, 40, 1, '#94683e'); P(5, y + 3, 40, 1, '#4a3120'); }
      P(20, 28, 10, 15, '#3a2418'); P(21, 29, 8, 14, '#5a3a22');
      P(9, 26, 7, 6, '#2a3440'); P(10, 27, 3, 3, '#f2c060');
      for (let r = 0; r < 18; r++) {
        const w = 12 + r * 2;
        P(25 - w / 2 - 1, 2 + r, w + 2, 1, '#4a3a30');
        P(25 - w / 2, 2 + r, w, 1, r < 6 || r % 5 === 0 ? '#f2f6fa' : '#6a4a2e');
      }
      P(25 - 23, 19, 48, 2, '#e2ecf2');                                                       // alero nevado
      P(33, 0, 5, 9, '#5a5a5a'); P(33, 0, 5, 2, '#f2f6fa');
      return contorneado(lz, 25, 43);
    },

    cueva() {
      const { lz, g, P } = lienzo(56, 44);
      Util.elipsePixel(g, 28, 30, 27, 13, '#4f5a68');
      Util.elipsePixel(g, 28, 26, 23, 12, '#677384');
      Util.elipsePixel(g, 22, 20, 12, 7, '#7f8b9c');
      Util.elipsePixel(g, 28, 34, 11, 9, '#14161c');                                          // boca
      Util.elipsePixel(g, 28, 36, 8, 7, '#0a0b0f');
      P(17, 36, 22, 7, '#0a0b0f');
      for (let x = 19; x < 38; x += 4) P(x, 26 + (x % 3), 2, 4, '#cfe6f2');                    // carámbanos
      Util.elipsePixel(g, 26, 14, 14, 4, '#f2f6fa');                                          // nieve encima
      return contorneado(lz, 28, 43);
    },

    mojon() {
      const { lz, P } = lienzo(14, 16);
      const c = ['#5a6575', '#6e7a8a', '#848fa0'];
      P(1, 11, 12, 4, c[0]); P(2, 7, 10, 4, c[1]); P(3, 4, 8, 3, c[2]); P(5, 1, 4, 3, c[1]);
      P(3, 4, 8, 1, '#f2f6fa'); P(5, 1, 4, 1, '#f2f6fa'); P(2, 7, 3, 1, '#f2f6fa');
      P(9, 8, 2, 2, '#b8463c');                                                               // cinta roja
      return contorneado(lz, 7, 15);
    },

    arcoRuinas() {
      const { lz, P } = lienzo(52, 46);
      const C = '#8f8a80', O = '#6b675f', L = '#aca79c';
      P(2, 8, 9, 37, C); P(2, 8, 2, 37, L); P(9, 8, 2, 37, O);
      P(41, 14, 9, 31, C); P(41, 14, 2, 31, L); P(48, 14, 2, 31, O);
      P(0, 4, 26, 6, C); P(0, 4, 26, 1, L); P(0, 9, 26, 1, O);                                // dintel roto
      P(26, 6, 4, 3, C);
      P(40, 10, 11, 5, C); P(40, 10, 11, 1, L);
      for (let y = 14; y < 44; y += 6) { P(2, y, 9, 1, O); P(41, y + 3, 9, 1, O); }
      P(4, 20, 3, 6, '#4f6a3a'); P(44, 30, 3, 5, '#4f6a3a'); P(12, 3, 6, 2, '#5f7a46');
      return contorneado(lz, 26, 45);
    },

    cabanaMontana(v) {
      const madera = v % 2 === 0 ? ['#7a5230', '#94683e', '#4a3120'] : ['#68482c', '#825c3a', '#3e2918'];
      const { lz, P } = lienzo(46, 40);
      for (let y = 18; y < 39; y += 4) { P(5, y, 36, 3, madera[0]); P(5, y, 36, 1, madera[1]); P(5, y + 3, 36, 1, madera[2]); }
      P(19, 27, 8, 12, '#3a2418'); P(20, 28, 6, 11, '#5a3a22');
      P(9, 25, 6, 5, '#2a3440'); P(10, 26, 2, 2, '#f2c060');
      for (let r = 0; r < 16; r++) {
        const w = 12 + r * 2;
        P(23 - w / 2 - 1, 2 + r, w + 2, 1, '#4a3a30');
        P(23 - w / 2, 2 + r, w, 1, r < 6 || r % 4 === 0 ? '#eef4f8' : madera[0]);
      }
      P(31, 0, 5, 8, '#5a5a5a'); P(31, 0, 5, 2, '#f2f6fa');
      return contorneado(lz, 23, 39);
    },

    santuario() {
      const { lz, g, P } = lienzo(52, 48);
      Util.elipsePixel(g, 26, 18, 16, 11, '#6e7684');
      Util.elipsePixel(g, 23, 15, 10, 6, '#9aa2ae');
      P(7, 20, 38, 27, '#7c838e'); P(7, 20, 38, 2, '#a0a7b0'); P(39, 20, 6, 27, '#5a616b');
      P(20, 30, 12, 17, '#1a2230'); P(21, 29, 10, 1, '#1a2230');
      P(12, 26, 4, 8, '#3f4856'); P(36, 26, 4, 8, '#3f4856');
      P(24, 4, 4, 4, '#ffd27a'); P(25, 2, 2, 2, '#fff6c0');
      Util.elipsePixel(g, 26, 12, 12, 3, '#eef4f8');
      return contorneado(lz, 26, 47);
    },

    tiendaNegra() {
      const { lz, P } = lienzo(36, 26);
      for (let r = 0; r < 18; r++) {
        const w = 8 + r * 1.5;
        P(18 - w / 2, 5 + r, w, 1, r % 4 === 0 ? '#2b2533' : '#3e3548');
      }
      P(13, 14, 10, 11, '#1a1520'); P(14, 15, 8, 10, '#241e2c');
      P(6, 19, 5, 5, '#7a5230'); P(25, 20, 5, 4, '#5a4a3a');
      P(17, 1, 2, 5, '#4a3120'); P(19, 1, 5, 3, '#8b6fd6');
      return contorneado(lz, 18, 25);
    },

    entradaTunel() {
      const { lz, g, P } = lienzo(36, 26);
      Util.elipsePixel(g, 18, 17, 16, 9, '#55524c');
      Util.elipsePixel(g, 18, 14, 13, 7, '#6b6860');
      Util.elipsePixel(g, 18, 19, 8, 6, '#141218');
      P(9, 15, 2, 10, '#4e3c2c'); P(25, 15, 2, 10, '#4e3c2c'); P(9, 13, 18, 2, '#6b4a2f');
      return contorneado(lz, 18, 25);
    },

    /* ---------- Fase de correcciones: Qasira y Robledo ---------- */
    posadaOasis() {
      const { lz, g, P } = lienzo(66, 48);
      // Dos alturas de adobe con patio porticado y cúpula pequeña
      P(4, 18, 58, 29, '#d6b07a'); P(4, 18, 58, 2, '#ecca98'); P(56, 18, 6, 29, '#b38a58');
      P(2, 14, 62, 4, '#b38a58'); P(2, 13, 62, 1, '#ecca98');
      for (const x of [8, 18, 28, 38, 48]) P(x, 15, 2, 3, '#6b4a2f');                       // vigas
      Util.elipsePixel(g, 46, 10, 9, 6, '#ead7b4'); Util.elipsePixel(g, 44, 8, 5, 3, '#f8ecd2');
      // Arcos del pórtico con la entrada en medio
      for (const x of [8, 20, 40]) { P(x, 28, 8, 19, '#3a2418'); P(x + 1, 27, 6, 1, '#3a2418'); P(x, 28, 8, 2, '#5a3a22'); }
      P(28, 26, 11, 21, '#2a1a12'); P(29, 25, 9, 1, '#2a1a12'); P(28, 26, 11, 2, '#6b4a2f');
      P(32, 36, 1, 2, '#e6c160');
      // Farolillos y cartel con una alfombra
      P(26, 24, 2, 3, '#f2c060'); P(40, 24, 2, 3, '#f2c060');
      P(10, 20, 14, 5, '#a83c32'); P(11, 21, 12, 3, '#e6c160'); P(13, 22, 8, 1, '#a83c32');
      // Tinajas
      P(52, 40, 4, 6, '#a85a3a'); P(53, 39, 2, 1, '#c87a52');
      return contorneado(lz, 33, 47);
    },

    arcoOasis() {
      const { lz, g, P } = lienzo(60, 50);
      const C = '#d6b07a', L = '#ecca98', O = '#a88050';
      P(2, 14, 9, 35, C); P(2, 14, 2, 35, L); P(9, 14, 2, 35, O);
      P(49, 14, 9, 35, C); P(49, 14, 2, 35, L); P(56, 14, 2, 35, O);
      // Arco de herradura
      for (let k = 0; k < 14; k++) {
        const w = Math.round(Math.sqrt(196 - k * k) * 1.4);
        P(30 - w - 4, 16 - Math.round(k * 0.6), 4, 1, C);
        P(30 + w, 16 - Math.round(k * 0.6), 4, 1, C);
      }
      P(4, 4, 52, 6, C); P(4, 4, 52, 1, L); P(4, 9, 52, 1, O);
      // Remates y banderolas
      for (const x of [4, 14, 24, 34, 44, 52]) P(x, 1, 4, 3, C);
      P(8, 18, 3, 8, '#b8463c'); P(49, 18, 3, 8, '#b8463c');
      P(9, 19, 1, 6, '#e6c160'); P(50, 19, 1, 6, '#e6c160');
      // Rótulo con el nombre del pueblo (dibujo de un pozo y una media luna)
      P(22, 5, 16, 4, '#5a3a22'); P(23, 6, 14, 2, '#e6c160'); P(29, 6, 2, 2, '#5a3a22');
      Util.elipsePixel(g, 30, 0, 2, 1, '#e6c160');
      return contorneado(lz, 30, 49);
    },

    portalRobledo() {
      const { lz, P } = lienzo(56, 48);
      const M = '#7a5230', L = '#94683e', O = '#4a3120';
      P(4, 12, 6, 35, M); P(4, 12, 2, 35, L); P(9, 12, 1, 35, O);
      P(46, 12, 6, 35, M); P(46, 12, 2, 35, L); P(51, 12, 1, 35, O);
      P(0, 8, 56, 5, M); P(0, 8, 56, 1, L); P(0, 12, 56, 1, O);
      P(2, 4, 52, 4, '#3a4458'); P(2, 4, 52, 1, '#4f5e7a');                           // tejadillo
      // Tablón con el nombre y una bellota (emblema de Robledo)
      P(16, 14, 24, 8, '#c4a26a'); P(16, 14, 24, 1, '#e0c48c'); P(16, 21, 24, 1, '#8a6442');
      P(26, 16, 4, 3, '#7a5230'); P(25, 15, 6, 1, '#4a3120'); P(27, 19, 2, 1, '#7a5230');
      P(19, 17, 4, 1, '#4a3120'); P(33, 17, 4, 1, '#4a3120');
      P(20, 13, 1, 1, '#4a3120'); P(35, 13, 1, 1, '#4a3120');
      // Faroles
      P(11, 22, 3, 4, '#f2c060'); P(42, 22, 3, 4, '#f2c060'); P(11, 21, 3, 1, O); P(42, 21, 3, 1, O);
      return contorneado(lz, 28, 47);
    },

    cartel(v) {
      // 0: «← Robledo» · 1: cruce (Robledo ← → Qasira) · 2: «Qasira →»
      const { lz, P } = lienzo(24, 22);
      P(11, 6, 2, 15, '#6b4a2f'); P(11, 6, 1, 15, '#8a6442');
      const flecha = (y, haciaIzq, color) => {
        const x0 = haciaIzq ? 3 : 7;
        P(x0, y, 14, 5, '#c4a26a'); P(x0, y, 14, 1, '#e0c48c'); P(x0, y + 4, 14, 1, '#8a6442');
        if (haciaIzq) { P(1, y + 1, 2, 3, '#c4a26a'); P(0, y + 2, 1, 1, '#c4a26a'); }
        else { P(21, y + 1, 2, 3, '#c4a26a'); P(23, y + 2, 1, 1, '#c4a26a'); }
        P(x0 + 3, y + 2, 8, 1, color);
      };
      if (v % 3 === 0) flecha(3, true, '#3a4458');
      else if (v % 3 === 2) flecha(3, false, '#a83c32');
      else { flecha(1, true, '#3a4458'); flecha(8, false, '#a83c32'); }
      return contorneado(lz, 12, 21);
    },

    palmeraMaceta() {
      const { lz, P } = lienzo(16, 18);
      P(4, 11, 8, 6, '#a85a3a'); P(5, 10, 6, 1, '#c87a52'); P(4, 11, 8, 1, '#c87a52');
      for (const [dx, dy] of [[-1, -0.3], [1, -0.3], [-0.5, -0.8], [0.5, -0.8]]) {
        for (let k = 0; k < 6; k++) P(8 + Math.round(dx * k), 9 + Math.round(dy * k + k * k * 0.08), 2, 1, k % 2 ? '#3d7a34' : '#6aac4c');
      }
      return contorneado(lz, 8, 17);
    },

    barricada() {
      const { lz, P } = lienzo(32, 20);
      P(2, 11, 28, 4, '#6b4a2f'); P(2, 11, 28, 1, '#8a6442');
      P(4, 6, 4, 13, '#5a3a22'); P(14, 5, 4, 14, '#5a3a22'); P(24, 7, 4, 12, '#5a3a22');
      P(8, 15, 6, 4, '#6b6860'); P(18, 14, 5, 5, '#827e75');
      return contorneado(lz, 16, 19);
    },
  };

  function roca(c, nieve) {
    const { lz, g, P } = lienzo(20, 14);
    Util.elipsePixel(g, 10, 8, 9, 5, c[0]);
    Util.elipsePixel(g, 9, 7, 7, 4, c[1]);
    Util.elipsePixel(g, 8, 5, 4, 2, c[2]);
    P(6, 4, 3, 1, c[3]);
    if (nieve) { Util.elipsePixel(g, 9, 4, 6, 2, '#f2f6fa'); P(4, 5, 3, 1, '#dbe6ee'); }
    return contorneado(lz, 10, 13);
  }

  /* =================================================================
   * API
   * ================================================================= */
  function info(id) { return SPRITES[id] || null; }

  /** Sprite (de caché) de un decorado: { lienzo, ax, ay } o una imagen real cargada. */
  function obtener(id, variante = 0) {
    const real = Recursos.obtener(`deco_${id}_${variante}`) || Recursos.obtener('deco_' + id);
    if (real) return { lienzo: real, ax: real.width / 2, ay: real.height };
    const clave = id + '|' + variante;
    let s = cache.get(clave);
    if (!s) {
      const fn = DIBUJOS[id];
      if (!fn) { console.warn(`Decorado desconocido: ${id}`); return null; }
      s = fn(variante);
      cache.set(clave, s);
    }
    return s;
  }

  return { SPRITES, info, obtener };
})();
