'use strict';
/* =====================================================================
 * exploracion.js — Datos de INTERFAZ de cada partida: lo que el jugador
 * ha descubierto del mapa (niebla), a quién ha visto y qué pistas del
 * tutorial ha leído. No cambia nada de la lógica del juego.
 *
 * Estado guardado: partida.interfaz = {
 *   tutorial  { activo, vistas { idPista: true } }
 *   niebla    { celda, filas { "cy": "0101…" } }   '1' = descubierta
 *   conocidos { idPersonaje: true }
 * }
 * Los guardados antiguos reciben valores por defecto al cargarse.
 *
 * La niebla se guarda por celdas y filas, sin tamaño fijo: si el mapa
 * crece (más biomas) los guardados siguen sirviendo. Fase 5: al pasar
 * al mapa grande, viaje.js desplaza las celdas con el bosque.
 * Depuración: verTodo = true enseña el mapa entero (no se guarda).
 * ===================================================================== */

const Exploracion = (() => {
  const CELDA = 64;           // px del mundo que mide cada celda de niebla
  const MARGEN = 128;         // px que se descubren más allá de lo que enseña la cámara
  const CADA_SEG = 0.25;      // cada cuánto se mira lo que se ve

  let reloj = 0;
  let verTodo = false;        // depuración: todo descubierto
  let version = 0;            // cambia al descubrir algo (el minimapa repinta)

  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const datos = () => (Estado.partida ? Estado.partida.interfaz : null);

  /** Completa los campos que falten y descubre lo que ya se conocía. */
  function normalizar(partida) {
    const d = esObjeto(partida.interfaz) ? partida.interfaz : {};
    if (!esObjeto(d.tutorial)) d.tutorial = {};
    d.tutorial.activo = d.tutorial.activo === true;
    if (!esObjeto(d.tutorial.vistas)) d.tutorial.vistas = {};
    if (!esObjeto(d.niebla) || d.niebla.celda !== CELDA || !esObjeto(d.niebla.filas)) {
      d.niebla = { celda: CELDA, filas: {} };
    }
    if (!esObjeto(d.conocidos)) d.conocidos = {};
    partida.interfaz = d;
    version++;

    // Guardados antiguos: los puntos que ya visitaste quedan descubiertos
    for (const pt of PuntosInteres.lista) {
      if (partida.puntosVisitados[pt.id]) revelar(pt.x - 160, pt.y - 110, 320, 220);
    }
    return d;
  }

  /** ¿Está descubierto este punto del mundo? */
  function descubierto(x, y) {
    if (verTodo) return true;
    const d = datos();
    if (!d) return false;
    const fila = d.niebla.filas[Math.floor(y / CELDA)];
    return !!fila && fila[Math.floor(x / CELDA)] === '1';
  }

  /** Descubre las celdas que toca un rectángulo del mundo. */
  function revelar(x, y, ancho, alto) {
    const d = datos();
    if (!d) return;
    const m = Mundo.dimensiones();
    const x0 = Math.max(0, Math.floor(x / CELDA));
    const x1 = Math.min(Math.ceil(m.anchoPx / CELDA) - 1, Math.floor((x + ancho) / CELDA));
    const y0 = Math.max(0, Math.floor(y / CELDA));
    const y1 = Math.min(Math.ceil(m.altoPx / CELDA) - 1, Math.floor((y + alto) / CELDA));
    for (let cy = y0; cy <= y1; cy++) {
      let fila = d.niebla.filas[cy] || '';
      for (let cx = x0; cx <= x1; cx++) {
        if (fila[cx] === '1') continue;
        fila = fila.padEnd(cx + 1, '0');
        fila = fila.slice(0, cx) + '1' + fila.slice(cx + 1);
        version++;
      }
      d.niebla.filas[cy] = fila;
    }
  }

  /** (Fase 5) Descubre todas las celdas de un bioma. Devuelve true si había algo nuevo. */
  function revelarZona(bioma) {
    const d = datos();
    if (!d || !Mundo.generado) return false;
    const m = Mundo.dimensiones();
    const antes = version;
    for (let cy = 0; cy * CELDA < m.altoPx; cy++) {
      for (let cx = 0; cx * CELDA < m.anchoPx; cx++) {
        const x = cx * CELDA + CELDA / 2, y = cy * CELDA + CELDA / 2;
        if (Mundo.biomaEn(x, y) === bioma) revelar(cx * CELDA + 1, cy * CELDA + 1, CELDA - 2, CELDA - 2);
      }
    }
    return version !== antes;
  }

  /** ¿Está el punto dentro de lo que enseña la cámara? */
  function aLaVista(x, y) {
    const c = Mundo.vistaCamara();
    return x >= c.x && y >= c.y && x <= c.x + c.ancho && y <= c.y + c.alto;
  }

  /** Conocido: lo has visto en pantalla o has hablado con él. */
  function conocido(id) {
    const d = datos(), st = Mente.estado(id);
    if (!d || !st) return false;
    return !!d.conocidos[id] || !!(st.charla && st.charla.dia != null);
  }

  /** Cada fotograma: descubre lo que se ve y apunta a quién has visto. */
  function actualizar(dt) {
    const d = datos();
    if (!d) return;
    reloj += dt;
    if (reloj < CADA_SEG) return;
    reloj = 0;
    const c = Mundo.vistaCamara();
    revelar(c.x - MARGEN, c.y - MARGEN, c.ancho + MARGEN * 2, c.alto + MARGEN * 2);
    for (const id of Mente.IDS) {
      if (d.conocidos[id] || Mente.estado(id).estado !== 'vivo') continue;
      const p = Habitantes.dondeEsta(id);
      if (p && aLaVista(p.x, p.y)) d.conocidos[id] = true;
    }
  }

  return {
    CELDA,
    normalizar,
    revelar,
    revelarZona,
    descubierto,
    aLaVista,
    conocido,
    actualizar,
    get version() { return version; },
    get verTodo() { return verTodo; },
    set verTodo(v) { verTodo = !!v; version++; },
  };
})();
