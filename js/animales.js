'use strict';
/* =====================================================================
 * animales.js — Animales de ambiente (fase 9C).
 *
 * Gallinas, perros, gatos, ovejas y vacas en los pueblos; camellos y
 * escarabajos en el desierto; ciervos, ardillas, pájaros, mariposas,
 * ranas y peces en el bosque y el agua; cabras montesas y águilas en la
 * montaña; cuervos y ratas en las ruinas. De noche, lobos a lo lejos
 * (solo se ven: nunca se acercan ni hacen nada).
 *
 * Comportamiento sencillo: pasean cerca de su sitio, comen (picotean o
 * pastan), duermen de noche y se apartan si te acercas (los pájaros
 * echan a volar). No bloquean el paso ni cambian nada de la partida.
 *
 * Solo existen los que están cerca de la cámara (ConfigMundo.vidaAmbiental
 * .radio) y como mucho los que permite la calidad del ambiente. Salen de
 * DatosVidaAmbiental.MANADAS (sitio fijo) y ESPONTANEOS (según el bioma).
 *
 * Para añadir un animal: su ficha en DatosVidaAmbiental.ANIMALES y su
 * dibujo aquí en DIBUJOS (mismo id; pinta mirando a la derecha).
 * ===================================================================== */

const Animales = (() => {
  const D = () => DatosVidaAmbiental;
  const CONTORNO = '#1a1520';

  const lista = [];                 // animales que existen ahora
  const activas = new Map();        // índice de manada → true (sus animales existen)
  const acompanantes = new Map();   // clave → { animal, visto }
  const particulas = [];
  const cache = new Map();
  let tiempo = 0, relojEspontaneos = 0, contador = 0;
  const rng = Util.crearRNG(424242);   // solo para el dibujo
  const coste = { ms: 0, max: 0 };
  let ctx = null;

  /* =================================================================
   * DIBUJOS (pixel art, mirando a la derecha; se reflejan solos)
   *   P(x, y, w, h, color) · f = fotograma (0..3) · pose: pie | come | duerme | vuela
   *   c = paleta (variante de color)
   * ================================================================= */
  const DIBUJOS = {
    gallina: { w: 8, h: 8, ax: 4, ay: 7, paletas: [{ a: '#f4efe4', b: '#d8cfc0' }, { a: '#c9773e', b: '#a85a2a' }, { a: '#3a3430', b: '#24201c' }], pintar(P, c, f, pose) {
      if (pose === 'duerme') { P(1, 4, 6, 3, c.a); P(1, 6, 6, 1, c.b); P(5, 3, 2, 2, c.a); P(6, 2, 1, 1, '#d84a3a'); return; }
      const cab = pose === 'come' ? 2 : 0;
      P(1, 3, 5, 3, c.a); P(1, 5, 5, 1, c.b); P(0, 2, 2, 2, c.b);
      P(5, 1 + cab, 2, 2, c.a); P(5, cab, 1, 1, '#d84a3a'); P(7, 2 + cab, 1, 1, '#e8b030'); P(6, 1 + cab, 1, 1, '#1a1520');
      P(2, 6, 1, 1 + (f % 2), '#e8b030'); P(4, 6, 1, 2 - (f % 2), '#e8b030');
    } },
    perro: { w: 14, h: 10, ax: 7, ay: 9, paletas: [{ a: '#a8723e', b: '#7a5230', c: '#e8d8b8' }, { a: '#3a3430', b: '#24201c', c: '#d8d0c0' }, { a: '#e0c896', b: '#b89a6a', c: '#f4ecd8' }], pintar(P, c, f, pose) {
      if (pose === 'duerme') { P(1, 5, 11, 4, c.a); P(1, 8, 11, 1, c.b); P(9, 4, 4, 4, c.a); P(12, 6, 1, 1, '#1a1520'); P(0, 6, 2, 2, c.a); return; }
      const cola = Math.floor(tiempo * 8) % 2;
      P(2, 3, 9, 4, c.a); P(2, 6, 9, 1, c.b); P(4, 5, 5, 1, c.c);
      P(0, 1 + cola, 2, 3, c.a);
      P(9, 0, 4, 4, c.a); P(13, 2, 1, 2, c.b); P(9, 0, 1, 2, c.b); P(11, 1, 1, 1, '#1a1520'); P(13, 2, 1, 1, '#1a1520');
      const l = f % 2;
      P(3, 7, 1, 3 - l, c.b); P(5, 7, 1, 2 + l, c.a); P(8, 7, 1, 2 + l, c.b); P(10, 7, 1, 3 - l, c.a);
    } },
    gato: { w: 11, h: 9, ax: 5, ay: 8, paletas: [{ a: '#8d8f96', b: '#5d5f66' }, { a: '#d98a3a', b: '#a8602a' }, { a: '#2e2a30', b: '#1e1a20' }], pintar(P, c, f, pose) {
      if (pose === 'duerme') { P(1, 5, 8, 3, c.a); P(1, 7, 8, 1, c.b); P(7, 4, 3, 3, c.a); P(0, 4, 2, 2, c.a); return; }
      if (pose === 'come') {   // sentado
        P(3, 3, 5, 5, c.a); P(3, 7, 5, 1, c.b); P(6, 0, 4, 4, c.a); P(6, 0, 1, 1, c.b); P(9, 0, 1, 1, c.b); P(8, 2, 1, 1, '#7ad04a');
        P(0, 6 - (Math.floor(tiempo * 2) % 2), 3, 1, c.a); return;
      }
      P(2, 3, 6, 3, c.a); P(2, 5, 6, 1, c.b); P(7, 1, 3, 3, c.a); P(7, 0, 1, 1, c.b); P(9, 0, 1, 1, c.b); P(9, 2, 1, 1, '#7ad04a');
      P(0, 1 + (f % 2), 2, 1, c.a); P(1, 2, 1, 1, c.a);
      const l = f % 2;
      P(2, 6, 1, 2 + l, c.b); P(4, 6, 1, 3 - l, c.a); P(6, 6, 1, 2 + l, c.b); P(7, 6, 1, 3 - l, c.a);
    } },
    oveja: { w: 13, h: 10, ax: 6, ay: 9, paletas: [{ a: '#f2efe6', b: '#d6d0c0', c: '#3a3430' }, { a: '#e6dccb', b: '#c8bca4', c: '#5a4a3a' }], pintar(P, c, f, pose) {
      const cab = pose === 'come' ? 3 : 0;
      if (pose === 'duerme') { P(1, 4, 10, 5, c.a); P(1, 8, 10, 1, c.b); P(9, 4, 3, 3, c.c); return; }
      P(1, 2, 9, 6, c.a); P(2, 1, 7, 1, c.a); P(1, 7, 9, 1, c.b); P(3, 3, 2, 1, '#ffffff');
      P(9, 2 + cab, 3, 3, c.c); P(11, 3 + cab, 1, 1, '#1a1520'); P(9, 2 + cab, 1, 1, c.b);
      const l = f % 2;
      P(2, 8, 1, 2 - l, c.c); P(4, 8, 1, 1 + l, c.c); P(7, 8, 1, 2 - l, c.c); P(9, 8, 1, 1 + l, c.c);
    } },
    cabra: { w: 13, h: 12, ax: 6, ay: 11, paletas: [{ a: '#c8b08a', b: '#9a8264', c: '#f0e6d0' }, { a: '#e8e0d0', b: '#b8ac98', c: '#ffffff' }], pintar(P, c, f, pose) {
      const cab = pose === 'come' ? 3 : 0;
      if (pose === 'duerme') { P(1, 6, 9, 4, c.a); P(1, 9, 9, 1, c.b); P(9, 5, 3, 3, c.a); P(10, 3, 2, 2, '#6a5a4a'); return; }
      P(1, 4, 8, 4, c.a); P(1, 7, 8, 1, c.b); P(2, 4, 4, 1, c.c);
      P(8, 2 + cab, 3, 4, c.a); P(11, 4 + cab, 1, 1, c.b); P(10, 3 + cab, 1, 1, '#1a1520');
      P(8, 0 + cab, 1, 2, '#6a5a4a'); P(9, -1 + cab < 0 ? 0 : -1 + cab, 2, 1, '#6a5a4a'); P(10, 6 + cab, 1, 2, c.c);
      const l = f % 2;
      P(2, 8, 1, 4 - l, c.b); P(4, 8, 1, 3 + l, c.a); P(6, 8, 1, 4 - l, c.b); P(8, 8, 1, 3 + l, c.a);
    } },
    vaca: { w: 20, h: 13, ax: 10, ay: 12, paletas: [{ a: '#f2efe6', b: '#2e2a2a', c: '#e8b0a0' }, { a: '#a8723e', b: '#f2efe6', c: '#e8b0a0' }], pintar(P, c, f, pose) {
      const cab = pose === 'come' ? 3 : 0;
      if (pose === 'duerme') { P(1, 6, 15, 6, c.a); P(4, 7, 4, 3, c.b); P(15, 5, 4, 4, c.a); P(17, 8, 2, 1, c.c); return; }
      P(1, 3, 14, 6, c.a); P(3, 4, 4, 3, c.b); P(10, 3, 3, 2, c.b); P(1, 8, 14, 1, Util.ajustar(c.a, -0.15)); P(0, 4, 1, 4, c.a);
      P(14, 2 + cab, 5, 5, c.a); P(17, 5 + cab, 3, 2, c.c); P(15, 3 + cab, 1, 1, '#1a1520'); P(14, 1 + cab, 1, 1, '#d8cfc0'); P(18, 1 + cab, 1, 1, '#d8cfc0');
      P(8, 9, 2, 1, c.c);
      const l = f % 2;
      P(2, 9, 2, 4 - l, c.a); P(5, 9, 2, 3 + l, c.a); P(10, 9, 2, 4 - l, c.a); P(13, 9, 2, 3 + l, c.a);
    } },
    camello: { w: 22, h: 20, ax: 11, ay: 19, paletas: [{ a: '#c8a070', b: '#9a7a50', m: '#b8463c' }, { a: '#d8b88a', b: '#a88a60', m: '#3f8f7a' }], pintar(P, c, f, pose) {
      if (pose === 'duerme') { P(2, 12, 15, 7, c.a); P(6, 9, 6, 3, c.a); P(16, 9, 3, 6, c.a); P(16, 7, 5, 3, c.a); P(6, 12, 6, 2, c.m); return; }
      const cab = pose === 'come' ? 5 : 0;
      P(3, 8, 13, 6, c.a); P(6, 5, 6, 3, c.a); P(7, 4, 3, 1, c.a); P(6, 8, 6, 2, c.m); P(3, 13, 13, 1, c.b);
      P(15, 4 + cab, 2, 6, c.a); P(15, 2 + cab, 5, 3, c.a); P(19, 3 + cab, 1, 1, c.b); P(17, 2 + cab, 1, 1, '#1a1520');
      P(1, 9, 2, 4, c.b);
      const l = f % 2;
      P(4, 14, 2, 6 - l, c.b); P(7, 14, 2, 5 + l, c.a); P(12, 14, 2, 6 - l, c.b); P(14, 14, 2, 5 + l, c.a);
    } },
    escarabajo: { w: 5, h: 3, ax: 2, ay: 2, sinContorno: true, paletas: [{ a: '#1e2a2a', b: '#4a8a7a' }, { a: '#2a1e2a', b: '#8a5aa8' }], pintar(P, c, f) {
      P(1, 0, 3, 2, c.a); P(2, 0, 1, 1, c.b); P(4, 1, 1, 1, c.a); P(0 + (f % 2), 2, 1, 1, '#1a1520'); P(3 - (f % 2), 2, 1, 1, '#1a1520');
    } },
    ciervo: { w: 16, h: 17, ax: 8, ay: 16, paletas: [{ a: '#a8723e', b: '#7a5230', c: '#f0e2c8' }, { a: '#94683e', b: '#6a4a2a', c: '#e8d8b8' }], pintar(P, c, f, pose) {
      const cab = pose === 'come' ? 5 : 0;
      if (pose === 'duerme') { P(1, 10, 11, 5, c.a); P(1, 14, 11, 1, c.b); P(10, 8, 4, 4, c.a); P(11, 5, 1, 3, '#d8c8a8'); P(13, 5, 1, 3, '#d8c8a8'); return; }
      P(2, 6, 10, 5, c.a); P(2, 10, 10, 1, c.b); P(1, 6, 2, 2, c.c); P(4, 7, 1, 1, c.c); P(7, 8, 1, 1, c.c);
      P(11, 3 + cab, 2, 5, c.a); P(12, 1 + cab, 4, 3, c.a); P(15, 2 + cab, 1, 1, '#1a1520'); P(13, 2 + cab, 1, 1, '#1a1520');
      if (!cab) { P(11, 0, 1, 2, '#d8c8a8'); P(10, 0, 1, 1, '#d8c8a8'); P(13, 0, 1, 1, '#d8c8a8'); }
      const l = f % 2;
      P(3, 11, 1, 6 - l, c.b); P(5, 11, 1, 5 + l, c.a); P(9, 11, 1, 6 - l, c.b); P(11, 11, 1, 5 + l, c.a);
    } },
    ardilla: { w: 8, h: 8, ax: 4, ay: 7, paletas: [{ a: '#c86a2a', b: '#8a4a1e' }, { a: '#8a6a4a', b: '#5a4430' }], pintar(P, c, f, pose) {
      P(0, 0, 3, 5, c.a); P(1, 0, 2, 1, c.b); P(0, 4, 2, 2, c.a);
      P(3, 3, 3, 4, c.a); P(5, 2, 2, 2, c.a); P(6, 2, 1, 1, '#1a1520'); P(5, 1, 1, 1, c.b);
      P(3, 7, 1, 1, c.b); P(5, 7 - (pose === 'come' ? 1 : 0), 1, 1, c.b);
    } },
    pajaro: { w: 7, h: 5, ax: 3, ay: 4, paletas: [{ a: '#7a5a3a', b: '#c8a070' }, { a: '#4a5a7a', b: '#d8c8a0' }, { a: '#c84a3a', b: '#3a3430' }], pintar(P, c, f, pose) {
      if (pose === 'vuela') { const al = f % 2; P(2, 2, 3, 2, c.a); P(0, al ? 0 : 3, 2, 1, c.a); P(5, al ? 0 : 3, 2, 1, c.a); P(1, al ? 1 : 2, 1, 1, c.b); P(5, 2, 1, 1, '#e8b030'); return; }
      const cab = pose === 'come' ? 1 : 0;
      P(1, 1, 4, 3, c.a); P(2, 3, 3, 1, c.b); P(0, 2, 1, 1, c.a);
      P(4, 0 + cab, 2, 2, c.a); P(6, 1 + cab, 1, 1, '#e8b030'); P(5, 0 + cab, 1, 1, '#1a1520');
      P(2, 4, 1, 1, '#5a4a3a'); P(4, 4, 1, 1, '#5a4a3a');
    } },
    mariposa: { w: 5, h: 4, ax: 2, ay: 3, sinContorno: true, paletas: [{ a: '#f2d27a', b: '#e07a3a' }, { a: '#9ac8f0', b: '#4a7ac8' }, { a: '#f4f0e6', b: '#c8c0b0' }, { a: '#e89ac8', b: '#c84a8a' }], pintar(P, c, f) {
      const ab = f % 2;
      P(2, 1, 1, 3, '#2a2420');
      if (ab) { P(0, 0, 2, 2, c.a); P(3, 0, 2, 2, c.a); P(0, 2, 2, 1, c.b); P(3, 2, 2, 1, c.b); }
      else { P(1, 0, 1, 3, c.a); P(3, 0, 1, 3, c.a); P(1, 2, 1, 1, c.b); P(3, 2, 1, 1, c.b); }
    } },
    rana: { w: 7, h: 5, ax: 3, ay: 4, paletas: [{ a: '#5a9646', b: '#3c6e30', c: '#d8e8a0' }, { a: '#7a8a3a', b: '#4a5a24', c: '#e8e8b0' }], pintar(P, c, f, pose) {
      if (pose === 'vuela') { P(0, 2, 7, 2, c.a); P(2, 1, 3, 1, c.a); P(4, 1, 1, 1, '#1a1520'); P(0, 3, 1, 1, c.b); P(6, 3, 1, 1, c.b); return; }
      P(1, 2, 5, 2, c.a); P(2, 1, 3, 1, c.a); P(2, 1, 1, 1, '#1a1520'); P(4, 1, 1, 1, '#1a1520');
      P(2, 3, 3, 1, c.c); P(0, 3, 2, 2, c.b); P(5, 3, 2, 2, c.b);
    } },
    pez: { w: 7, h: 3, ax: 3, ay: 2, sinContorno: true, paletas: [{ a: '#c8d0d8', b: '#8a98a8' }, { a: '#e08a3a', b: '#b8602a' }, { a: '#5a7a6a', b: '#3a5a4a' }], pintar(P, c, f) {
      P(1, 0, 4, 3, c.a); P(1, 2, 4, 1, c.b); P(5, 1, 1, 1, c.a); P(4, 1, 1, 1, '#1a1520');
      P(0, f % 2 ? 0 : 1, 1, 2, c.b);
    } },
    ave: { w: 13, h: 6, ax: 6, ay: 5, paletas: [{ a: '#5a4030', b: '#f0e6d0' }, { a: '#3a3430', b: '#c8c0b0' }], pintar(P, c, f) {
      const al = Math.floor(f / 2) % 2;
      P(4, 2, 5, 2, c.a); P(9, 2, 2, 2, c.b); P(11, 3, 1, 1, '#e8b030'); P(2, 3, 2, 1, c.a);
      P(0, al ? 1 : 3, 4, 1, c.a); P(9, al ? 1 : 3, 4, 1, c.a); P(4, al ? 0 : 4, 1, 1, c.a); P(8, al ? 0 : 4, 1, 1, c.a);
    } },
    cuervo: { w: 8, h: 6, ax: 4, ay: 5, paletas: [{ a: '#24202a', b: '#4a4458' }], pintar(P, c, f, pose) {
      if (pose === 'vuela') { const al = f % 2; P(2, 2, 4, 2, c.a); P(0, al ? 0 : 4, 2, 1, c.a); P(6, al ? 0 : 4, 2, 1, c.a); P(6, 2, 2, 1, '#3a3430'); return; }
      const cab = pose === 'come' ? 1 : 0;
      P(1, 1, 5, 3, c.a); P(2, 1, 2, 1, c.b); P(0, 2, 1, 2, c.a);
      P(5, 0 + cab, 2, 2, c.a); P(7, 1 + cab, 1, 1, '#5a5048'); P(6, 0 + cab, 1, 1, '#e8d8a0');
      P(2, 4, 1, 2, '#3a3430'); P(4, 4, 1, 2, '#3a3430');
    } },
    rata: { w: 10, h: 5, ax: 5, ay: 4, paletas: [{ a: '#6a645e', b: '#4a4440' }, { a: '#5a4a3a', b: '#3a3028' }], pintar(P, c, f) {
      P(2, 1, 5, 3, c.a); P(2, 3, 5, 1, c.b); P(7, 2, 2, 2, c.a); P(9, 3, 1, 1, '#d8a0a0'); P(7, 1, 1, 1, '#d8a0a0'); P(8, 2, 1, 1, '#1a1520');
      P(0, 2 + (f % 2), 2, 1, '#d8a0a0');
      P(3, 4, 1, 1, c.b); P(6, 4, 1, 1, c.b);
    } },
    lobo: { w: 18, h: 11, ax: 9, ay: 10, paletas: [{ a: '#5a5e66', b: '#3a3e44', c: '#9a9ea6' }, { a: '#4a4640', b: '#2e2a26', c: '#8a847a' }], pintar(P, c, f) {
      P(1, 3, 3, 2, c.a); P(3, 3, 10, 4, c.a); P(4, 3, 8, 1, c.b); P(4, 6, 8, 1, c.c);
      P(12, 1, 4, 4, c.a); P(12, 0, 1, 2, c.b); P(14, 0, 1, 1, c.b); P(16, 3, 2, 1, c.c);
      const l = f % 2;
      P(4, 7, 1, 4 - l, c.b); P(6, 7, 1, 3 + l, c.a); P(10, 7, 1, 4 - l, c.b); P(12, 7, 1, 3 + l, c.a);
    } },
  };

  /** Sprite en caché con contorno oscuro (igual que el resto del juego). */
  function sprite(especie, var_, f, pose, lado) {
    const Dz = DIBUJOS[especie];
    if (!Dz) return null;
    const pal = Dz.paletas[var_ % Dz.paletas.length];
    const clave = `${especie}|${var_}|${f}|${pose}|${lado}`;
    let lz = cache.get(clave);
    if (lz) return lz;
    const w = Dz.w, h = Dz.h;
    const base = Util.crearLienzo(w + 2, h + 2);
    const gb = base.getContext('2d');
    const P0 = (x, y, ww, hh, col) => { gb.fillStyle = col; gb.fillRect(1 + x, 1 + y, ww, hh); };
    const P = lado < 0 ? (x, y, ww, hh, col) => P0(w - x - ww, y, ww, hh, col) : P0;
    Dz.pintar(P, pal, f, pose);
    if (Dz.sinContorno) lz = base;
    else {
      lz = Util.crearLienzo(w + 2, h + 2);
      const g = lz.getContext('2d');
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.drawImage(base, dx, dy);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = CONTORNO;
      g.fillRect(0, 0, w + 2, h + 2);
      g.globalCompositeOperation = 'source-over';
      g.drawImage(base, 0, 0);
    }
    if (cache.size > 900) cache.clear();
    cache.set(clave, lz);
    return lz;
  }

  /* =================================================================
   * CREAR Y QUITAR
   * ================================================================= */
  function crear(especie, x, y, extra = {}) {
    const def = D().ANIMALES[especie];
    if (!def) return null;
    const a = {
      n: ++contador, especie, def, x, y, casa: { x, y }, estado: 'quieto', t: 0.5 + rng() * 2,
      destino: null, lado: rng() < 0.5 ? -1 : 1, frame: 0, dist: 0, z: 0, alfa: 0,
      var: Math.floor(rng() * 3), fase: rng() * Util.TAU, salto: 0,
    };
    Object.assign(a, extra);
    a.entidad = { get y() { return a.y; }, dibujar: (g, cx, cy) => dibujarAnimal(g, a, cx, cy) };
    lista.push(a);
    return a;
  }

  function quitar(a) {
    const i = lista.indexOf(a);
    if (i >= 0) lista.splice(i, 1);
  }

  const AGUA = () => Mundo.T.AGUA;
  function sueloValido(a, x, y) {
    if (a.def.agua) return Mundo.tipoEnPixel(x, y) === AGUA() && Mundo.tipoEnPixel(x + 4, y) === AGUA() && Mundo.tipoEnPixel(x - 4, y) === AGUA();
    if (a.def.planea || a.def.revolotea) return true;
    return Mundo.puedeEstar(x, y);
  }

  function sueloParaEspontaneo(tipo, x, y) {
    const t = Mundo.tipoEnPixel(x, y);
    const T = Mundo.T;
    switch (tipo) {
      case 'agua': return t === T.AGUA && Mundo.tipoEnPixel(x + 6, y) === T.AGUA && Mundo.tipoEnPixel(x - 6, y) === T.AGUA && Mundo.tipoEnPixel(x, y + 4) === T.AGUA;
      case 'hierba': return (t === T.HIERBA || t === T.CAMPO) && Mundo.puedeEstar(x, y);
      case 'arena': return (t === T.ARENA || t === T.HIERBA || t === T.CAMINO) && Mundo.puedeEstar(x, y);
      case 'orilla': return Mundo.puedeEstar(x, y) && (Mundo.tipoEnPixel(x + 16, y) === T.AGUA || Mundo.tipoEnPixel(x - 16, y) === T.AGUA);
      default: return Mundo.puedeEstar(x, y);
    }
  }

  /** Manadas cerca de la cámara: crear las que entran, quitar las que salen. */
  function revisarManadas(c, max) {
    const M = D().MANADAS;
    for (let i = 0; i < M.length; i++) {
      const m = M[i];
      const d = Math.hypot(m.x - c.x, m.y - c.y);
      if (activas.has(i)) {
        if (d > c.radio * 1.5) {
          activas.delete(i);
          for (const a of lista.slice()) if (a.manada === i) quitar(a);
        }
        continue;
      }
      if (d > c.radio || lista.length + m.n > max) continue;
      const def = D().ANIMALES[m.especie];
      if (!def) continue;
      if (def.noche === 'dia' && c.noche) continue;
      activas.set(i, true);
      for (let k = 0; k < m.n; k++) {
        // Sitio y aspecto fijos para cada animal de la manada (no cambian al volver)
        const h1 = Util.hash2(i * 31 + k, 17), h2 = Util.hash2(k * 13 + 5, i + 3);
        let x = m.x + (h1 - 0.5) * def.radio * 1.2, y = m.y + (h2 - 0.5) * def.radio * 0.8;
        if (!Mundo.puedeEstar(x, y)) { const s = Mundo.sueloCercano(x, y); x = s.x; y = s.y; }
        const a = crear(m.especie, x, y, { manada: i, casa: { x: m.x, y: m.y }, var: Math.floor(Util.hash2(i, k + 40) * 3) });
        if (a && c.noche && def.noche === 'duerme') { a.estado = 'dormir'; a.alfa = 1; }
      }
    }
  }

  function espontaneos(c, max, factor) {
    const b = Mundo.biomaEn(c.x, c.y);
    const tabla = D().ESPONTANEOS[b] || [];
    for (const e of tabla) {
      const def = D().ANIMALES[e.especie];
      if (!def) continue;
      if (def.noche === 'dia' && c.noche) continue;
      if (def.noche === 'solo' && !c.noche) continue;
      const objetivo = Math.round(e.n * factor);
      const hay = lista.filter((a) => a.espontaneo && a.especie === e.especie).length;
      if (hay >= objetivo || lista.length >= max) continue;
      // Un intento por fotograma de repaso: un punto al azar en pantalla (o lejos, los lobos)
      for (let intento = 0; intento < 6; intento++) {
        let x, y;
        if (def.lejano) {
          const ang = rng() * Util.TAU, r = 190 + rng() * 60;
          x = c.jugador.x + Math.cos(ang) * r; y = c.jugador.y + Math.sin(ang) * r * 0.7;
        } else {
          x = c.vista.x + 10 + rng() * (c.vista.ancho - 20); y = c.vista.y + 20 + rng() * (c.vista.alto - 30);
          if (Math.hypot(x - c.jugador.x, y - c.jugador.y) < (def.miedo || 30) * 1.3) continue;
        }
        if (!sueloParaEspontaneo(e.suelo, x, y)) continue;
        if (def.lejano && Mundo.biomaEn(x, y) !== b) continue;
        crear(e.especie, x, y, { espontaneo: true, z: def.planea ? 46 + rng() * 20 : 0 });
        break;
      }
    }
  }

  /** Un animal que acompaña a un vecino (el camello del caravanero, el perro del pastor). */
  function acompanante(clave, especie, x, y) {
    let e = acompanantes.get(clave);
    if (!e || !lista.includes(e.animal)) {
      if (lista.length >= (ctx ? ctx.max + 4 : 40)) return null;
      const a = crear(especie, x, y, { acompanante: clave, var: Math.floor(Util.hash2(clave.length, x | 0) * 3) });
      if (!a) return null;
      e = { animal: a, visto: tiempo };
      acompanantes.set(clave, e);
    }
    e.visto = tiempo;
    e.animal.casa = { x, y };
    return e.animal;
  }

  /* =================================================================
   * ACTUALIZAR
   * ================================================================= */
  /**
   * @param {number} dt
   * @param {object} c { x, y, radio, vista {x,y,ancho,alto}, jugador {x,y}, noche, max, factor, pastores [{x,y}] }
   */
  function actualizar(dt, c) {
    const t0 = performance.now();
    tiempo += dt;
    ctx = c;
    if (!c || c.max <= 0) { if (lista.length) limpiar(); return; }
    relojEspontaneos -= dt;
    if (relojEspontaneos <= 0) {
      relojEspontaneos = 0.6;
      revisarManadas(c, c.max);
      espontaneos(c, c.max, c.factor);
      // Los acompañantes que nadie ha pedido en un rato se van
      for (const [k, e] of acompanantes) if (tiempo - e.visto > 2.5) { quitar(e.animal); acompanantes.delete(k); }
      // Rebaños que siguen al pastor
      for (const a of lista) {
        if (a.manada == null) continue;
        const m = D().MANADAS[a.manada];
        if (m.sigue !== 'pastor') continue;
        const p = (c.pastores || []).find((q) => Math.hypot(q.x - m.x, q.y - m.y) < 500);
        a.casa = p ? { x: p.x + 18, y: p.y + 6 } : { x: m.x, y: m.y };
      }
    }

    for (let i = lista.length - 1; i >= 0; i--) {
      const a = lista[i];
      const d = Math.hypot(a.x - c.x, a.y - c.y);
      if ((a.espontaneo || a.acompanante) && d > c.radio * 1.4) { quitar(a); continue; }
      if (a.especie === 'lobo' && !c.noche) a.irse = true;
      if (a.def.noche === 'dia' && c.noche && a.espontaneo) a.irse = true;
      actualizarAnimal(a, dt, c);
      if (a.irse && a.alfa <= 0) quitar(a);
    }
    for (let i = particulas.length - 1; i >= 0; i--) {
      const p = particulas[i];
      p.t += dt;
      if (p.t >= p.dur) { particulas.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.g || 0) * dt;
    }
    const ms = performance.now() - t0;
    coste.ms = coste.ms * 0.9 + ms * 0.1;
    coste.max = Math.max(coste.max * 0.995, ms);
  }

  function mover(a, tx, ty, vel, dt) {
    const dx = tx - a.x, dy = ty - a.y, l = Math.hypot(dx, dy);
    if (l < 1) return true;
    const paso = Math.min(l, vel * dt);
    const nx = a.x + dx / l * paso, ny = a.y + dy / l * paso;
    if (sueloValido(a, nx, ny)) { a.x = nx; a.y = ny; }
    else if (sueloValido(a, nx, a.y)) a.x = nx;
    else if (sueloValido(a, a.x, ny)) a.y = ny;
    else return true;   // atascado: da por llegado
    if (Math.abs(dx) > 0.5) a.lado = dx < 0 ? -1 : 1;
    a.dist += paso;
    a.frame = Math.floor(a.dist / (a.def.salta ? 6 : 3)) % 4;
    return paso >= l;
  }

  function actualizarAnimal(a, dt, c) {
    const def = a.def;
    // Aparece y desaparece con suavidad
    a.alfa = a.irse ? Math.max(0, a.alfa - dt * 1.5) : Math.min(1, a.alfa + dt * 1.5);
    if (a.irse) { if (def.lejano) mover(a, a.x + (a.x - c.jugador.x), a.y + (a.y - c.jugador.y), def.huir, dt); return; }
    a.t -= dt;
    const dj = Math.hypot(a.x - c.jugador.x, a.y - c.jugador.y);
    const miedo = (def.miedo || 0) * ConfigMundo.vidaAmbiental.huirAnimal;

    if (def.planea) {   // águila: vuela en círculos sobre su sitio
      const ang = tiempo * 0.35 + a.fase;
      a.x = a.casa.x + Math.cos(ang) * 70; a.y = a.casa.y + Math.sin(ang) * 40;
      a.lado = -Math.sin(ang) < 0 ? -1 : 1;
      a.frame = Math.floor(tiempo * 4 + a.fase) % 4;
      return;
    }
    if (def.revolotea) {   // mariposa: aleteo errático
      if (a.t <= 0 || !a.destino) { a.t = 0.6 + rng() * 0.8; a.destino = { x: a.casa.x + (rng() - 0.5) * def.radio, y: a.casa.y + (rng() - 0.5) * def.radio * 0.6 }; }
      mover(a, a.destino.x, a.destino.y, def.vel, dt);
      a.z = 8 + Math.sin(tiempo * 3 + a.fase) * 4;
      a.frame = Math.floor(tiempo * 12 + a.fase) % 2;
      return;
    }
    if (def.lejano) {   // lobo: siempre lejos; si te acercas, se va
      if (dj < miedo) { a.irse = true; return; }
      if (a.t <= 0) { a.t = 2 + rng() * 3; a.destino = { x: a.x + (rng() - 0.5) * 60, y: a.y + (rng() - 0.5) * 30 }; }
      if (a.destino && Math.hypot(a.destino.x - c.jugador.x, a.destino.y - c.jugador.y) > miedo) mover(a, a.destino.x, a.destino.y, def.vel * 0.5, dt);
      return;
    }

    // Echa a volar o huye si te acercas
    if (a.estado === 'volar') {
      a.z += 40 * dt;
      mover(a, a.x + a.lado * 100, a.y - 30, def.huir, dt);
      a.frame = Math.floor(tiempo * 14) % 2;
      if (a.z > 60) {
        if (a.espontaneo) { a.irse = true; a.alfa = 0; }
        else {   // vuelve a posarse en otro sitio de su zona
          a.z = 0; a.estado = 'quieto'; a.t = 2;
          const x = a.casa.x + (rng() - 0.5) * def.radio * 2, y = a.casa.y + (rng() - 0.5) * def.radio;
          if (Mundo.puedeEstar(x, y)) { a.x = x; a.y = y; }
          a.alfa = 0;
        }
      }
      return;
    }
    if (miedo > 0 && dj < miedo && a.estado !== 'huir') {
      if (def.vuela) {
        a.estado = 'volar'; a.lado = a.x < c.jugador.x ? -1 : 1;
        for (let k = 0; k < 3; k++) particulas.push({ tipo: 'pluma', x: a.x, y: a.y - 3, vx: (rng() - 0.5) * 20, vy: -10 - rng() * 10, g: 30, t: 0, dur: 0.6, c: '#5a4a3a' });
        return;
      }
      if (a.estado === 'dormir' && dj > miedo * 0.5) { /* sigue durmiendo */ } else { a.estado = 'huir'; a.t = 1.2 + rng(); }
    }
    if (a.estado === 'huir') {
      const dx = a.x - c.jugador.x, dy = a.y - c.jugador.y, l = Math.hypot(dx, dy) || 1;
      mover(a, a.x + dx / l * 30, a.y + dy / l * 30, def.huir, dt);
      if (def.salta) a.z = Math.abs(Math.sin(a.dist * 0.4)) * 3;
      if (a.t <= 0 || dj > miedo * 1.7) { a.estado = 'quieto'; a.t = 1 + rng() * 2; a.z = 0; }
      return;
    }
    // De noche, los diurnos duermen
    if (c.noche && def.noche === 'duerme') {
      if (a.estado !== 'dormir') { a.estado = 'dormir'; a.frame = 0; }
      if (rng() < dt * 0.15) particulas.push({ tipo: 'zeta', x: a.x + 3, y: a.y - 8, vx: 3, vy: -5, t: 0, dur: 1.4 });
      return;
    }
    if (a.estado === 'dormir') a.estado = 'quieto';

    // El perro saluda si estás cerca
    if (a.especie === 'perro' && dj < 50) { a.lado = c.jugador.x < a.x ? -1 : 1; a.estado = 'quieto'; return; }

    if (a.estado === 'andar') {
      const llego = mover(a, a.destino.x, a.destino.y, def.vel, dt);
      if (def.salta) a.z = Math.abs(Math.sin(a.dist * 0.5)) * (def.agua ? 0 : 2);
      if (def.agua && rng() < dt * 0.08) { a.estado = 'saltoPez'; a.t = 0.6; }
      if (llego || a.t <= -6) { a.estado = def.pasta || def.picotea ? 'comer' : 'quieto'; a.t = 1.5 + rng() * 3.5; a.z = 0; }
      return;
    }
    if (a.estado === 'saltoPez') {
      const k = 1 - a.t / 0.6;
      a.z = Math.sin(k * Math.PI) * 7;
      if (a.t <= 0) {
        a.z = 0; a.estado = 'andar'; a.t = 2;
        particulas.push({ tipo: 'onda', x: a.x, y: a.y, vx: 0, vy: 0, t: 0, dur: 0.8 });
      }
      return;
    }
    if (a.t <= 0) {
      // Elige otra cosa: pasear cerca de su sitio o quedarse
      if (rng() < 0.6) {
        for (let k = 0; k < 4; k++) {
          const x = a.casa.x + (rng() - 0.5) * def.radio * 2, y = a.casa.y + (rng() - 0.5) * def.radio * 1.2;
          if (sueloValido(a, x, y)) { a.destino = { x, y }; a.estado = 'andar'; a.t = 0; break; }
        }
      }
      if (a.estado !== 'andar') { a.estado = def.pasta || def.picotea ? (a.estado === 'comer' ? 'quieto' : 'comer') : 'quieto'; a.t = 1 + rng() * 3; }
      if (a.especie === 'rana' && rng() < 0.3) particulas.push({ tipo: 'nota', x: a.x, y: a.y - 6, vx: 2, vy: -8, t: 0, dur: 1 });
    }
    if (a.estado === 'comer' && def.picotea) a.frame = Math.floor(tiempo * 5 + a.fase) % 2 ? 0 : 1;
  }

  function limpiar() {
    lista.length = 0;
    activas.clear();
    acompanantes.clear();
    particulas.length = 0;
  }

  /* =================================================================
   * DIBUJAR
   * ================================================================= */
  function dibujarAnimal(g, a, cx, cy) {
    if (a.alfa <= 0.02) return;
    const sx = Math.round(a.x - cx), sy = Math.round(a.y - cy);
    if (sx < -30 || sy < -80 || sx > g.canvas.width + 30 || sy > g.canvas.height + 30) return;
    const Dz = DIBUJOS[a.especie];
    if (!Dz) return;
    let pose = 'pie';
    if (a.estado === 'dormir') pose = 'duerme';
    else if (a.estado === 'comer' && a.frame === 1) pose = 'come';
    else if (a.estado === 'comer' && a.especie === 'gato') pose = 'come';
    if (a.estado === 'volar' || a.def.planea) pose = 'vuela';
    if (a.especie === 'rana' && a.z > 1) pose = 'vuela';
    const quieto = a.estado !== 'andar' && a.estado !== 'huir' && a.estado !== 'volar' && !a.def.revolotea && !a.def.planea;
    const f = quieto && a.especie !== 'pez' ? 0 : a.def.agua ? Math.floor(tiempo * 4 + a.fase) % 2 : a.frame;
    const lz = sprite(a.especie, a.var, f, pose, a.lado);
    if (!lz) return;
    // Sombra (en el suelo, aunque vuele)
    if (a.def.sombra && !a.def.agua) {
      g.globalAlpha = a.alfa * (a.z > 20 ? 0.18 : 0.3);
      g.fillStyle = '#0a140f';
      g.fillRect(sx - a.def.sombra, sy, a.def.sombra * 2 + 1, 1);
      g.fillRect(sx - a.def.sombra + 1, sy - 1, a.def.sombra * 2 - 1, 1);
    }
    g.globalAlpha = a.alfa * (a.def.agua ? (a.z > 1 ? 0.95 : 0.55) : a.especie === 'lobo' ? 0.85 : 1);
    g.drawImage(lz, sx - Dz.ax - 1, Math.round(sy - Dz.ay - 1 - a.z));
    g.globalAlpha = 1;
  }

  function dibujarParticulas(g, cx, cy) {
    for (const p of particulas) {
      const x = Math.round(p.x - cx), y = Math.round(p.y - cy), a = 1 - p.t / p.dur;
      if (p.tipo === 'onda') {
        const r = 1 + Math.round(p.t * 6);
        g.fillStyle = `rgba(220, 240, 255, ${(a * 0.6).toFixed(2)})`;
        g.fillRect(x - r, y, 1, 1); g.fillRect(x + r, y, 1, 1); g.fillRect(x - r + 1, y - 1, r * 2 - 1, 1); g.fillRect(x - r + 1, y + 1, r * 2 - 1, 1);
      } else if (p.tipo === 'zeta') {
        g.fillStyle = `rgba(210, 220, 255, ${(a * 0.8).toFixed(2)})`;
        g.fillRect(x, y, 3, 1); g.fillRect(x + 1, y + 1, 1, 1); g.fillRect(x, y + 2, 3, 1);
      } else if (p.tipo === 'nota') {
        g.fillStyle = `rgba(200, 240, 160, ${a.toFixed(2)})`;
        g.fillRect(x, y, 1, 3); g.fillRect(x - 1, y + 2, 1, 1); g.fillRect(x + 1, y, 1, 1);
      } else {
        g.globalAlpha = a;
        g.fillStyle = p.c || '#ffffff';
        g.fillRect(x, y, 2, 1);
        g.globalAlpha = 1;
      }
    }
  }

  /** Ojos de los lobos en la oscuridad (por encima de la noche). */
  function dibujarEncima(g, cx, cy, noche) {
    if (noche < 0.3) return;
    for (const a of lista) {
      if (!a.def.ojos || a.alfa < 0.1) continue;
      const sx = Math.round(a.x - cx), sy = Math.round(a.y - cy);
      if (sx < -10 || sy < -20 || sx > g.canvas.width + 10 || sy > g.canvas.height + 10) continue;
      const parpadeo = Math.sin(tiempo * 0.9 + a.fase) > 0.96 ? 0 : 1;
      if (!parpadeo) continue;
      g.globalAlpha = a.alfa * noche * (0.7 + 0.3 * Math.sin(tiempo * 3 + a.fase));
      g.fillStyle = '#ffd84a';
      const ex = sx + a.lado * 6, ey = sy - 9;
      g.fillRect(ex, ey, 1, 1); g.fillRect(ex - a.lado * 2, ey, 1, 1);
      g.globalAlpha = 1;
    }
  }

  function entidades() {
    const res = [];
    for (const a of lista) if (a.alfa > 0.02) res.push(a.entidad);
    return res;
  }

  function tabla() {
    return lista.map((a) => ({
      especie: a.especie, nombre: a.def.nombre, zona: Mundo.biomaEn(a.x, a.y), estado: a.estado,
      origen: a.manada != null ? `manada ${a.manada}` : a.acompanante ? `acompaña: ${a.acompanante}` : 'espontáneo',
      x: Math.round(a.x), y: Math.round(a.y), alfa: +a.alfa.toFixed(2),
    }));
  }

  return {
    actualizar, entidades, dibujarParticulas, dibujarEncima, acompanante, limpiar, tabla,
    get cuantos() { return lista.length; },
    estadisticas: () => ({ animales: lista.length, manadasActivas: activas.size, particulas: particulas.length, ms: +coste.ms.toFixed(3), msMax: +coste.max.toFixed(3) }),
  };
})();
