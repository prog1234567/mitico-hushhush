'use strict';
/* =====================================================================
 * minimapa.js — Minimapa del HUD y mapa grande (tecla M).
 *
 * Todo se calcula a partir de Mundo.dimensiones(), así que si el mapa
 * crece no hay que tocar nada: el minimapa enseña una ventana alrededor
 * del jugador y el mapa grande lo enseña entero.
 *
 * AMPLIAR EL MAPA CON BIOMAS:
 *   1. Añade en BIOMAS un rectángulo (en px del mundo) con su paleta.
 *   2. Añade en ZONAS los nombres que deban salir en el mapa grande.
 * Las paletas de PALETAS ya cubren pueblo, desierto, nieve y ruinas.
 * ===================================================================== */

const Minimapa = (() => {
  const $ = (id) => document.getElementById(id);

  const VENTANA = { ancho: 64, alto: 48 };  // casillas que abarca el minimapa pequeño
  const ESCALA_GRANDE = 3;                  // píxeles por casilla en el mapa grande
  const CADA_SEG = 0.1;                     // refresco del dibujo

  /* ---------- Colores del terreno por bioma ---------- */
  const PALETAS = {
    bosque:  { suelo: '#4a843c', arbol: '#26502e', camino: '#b09062', agua: '#367d9c', arena: '#d2b887', puente: '#8e5a32' },
    pueblo:  { suelo: '#6f8f4a', arbol: '#3d5a26', camino: '#c2a679', agua: '#367d9c', arena: '#d2b887', puente: '#8e5a32' },
    desierto:{ suelo: '#d2a85e', arbol: '#7a7a38', camino: '#e6cc92', agua: '#3f97a8', arena: '#e2c27e', puente: '#8e5a32' },
    nieve:   { suelo: '#dde6ec', arbol: '#4f7268', camino: '#a9b4bd', agua: '#4a86ac', arena: '#c3ced6', puente: '#8e5a32' },
    ruinas:  { suelo: '#6d7560', arbol: '#38483a', camino: '#9c9384', agua: '#3a6d80', arena: '#aca38a', puente: '#7a5636' },
  };

  /* Regiones del mapa con un bioma distinto del primero. Hoy todo es bosque:
     { x, y, ancho, alto, paleta: 'nieve' } */
  const BIOMAS = [];
  const PALETA_BASE = 'bosque';

  /* Nombres que aparecen en el mapa grande (solo si se han descubierto) */
  const ZONAS = [
    { nombre: 'Lindero del oeste', x: 136, y: 350 },
    { nombre: 'Puente viejo', x: 540, y: 462 },
    { nombre: 'Claro de los susurros', x: 792, y: 104 },
    { nombre: 'Círculo de piedras', x: 1048, y: 860 },
    { nombre: 'Encrucijada del este', x: 1400, y: 378 },
    { nombre: 'Lago', x: 545, y: 912 },
    { nombre: 'Estanque', x: 1288, y: 700 },
    { nombre: 'Posada del Cruce', x: 1270, y: 440 },
  ];

  let terreno = null;       // lienzo de 1 píxel por casilla
  let reloj = 0;
  let tiempo = 0;
  let acciones = {};        // { alViajar(x, y), puedeAbrir() }

  function paletaEn(x, y) {
    const b = BIOMAS.find((r) => x >= r.x && y >= r.y && x < r.x + r.ancho && y < r.y + r.alto);
    return PALETAS[b ? b.paleta : PALETA_BASE];
  }

  /** Dibuja el terreno simplificado una sola vez. */
  function pintarTerreno() {
    const m = Mundo.dimensiones(), T = Mundo.T;
    terreno = Util.crearLienzo(m.ancho, m.alto);
    const g = terreno.getContext('2d');
    const color = {
      [T.HIERBA]: 'suelo', [T.CAMINO]: 'camino', [T.AGUA]: 'agua', [T.ARENA]: 'arena', [T.PUENTE]: 'puente',
    };
    for (let ty = 0; ty < m.alto; ty++) {
      for (let tx = 0; tx < m.ancho; tx++) {
        const pal = paletaEn(tx * Mundo.TS, ty * Mundo.TS);
        g.fillStyle = pal[color[Mundo.tipoEn(tx, ty)]] || pal.suelo;
        g.fillRect(tx, ty, 1, 1);
      }
    }
    for (const a of Mundo.arbolesMapa()) {
      g.fillStyle = paletaEn(a.tx * Mundo.TS, a.ty * Mundo.TS).arbol;
      g.fillRect(a.tx - 1, a.ty - 1, 3, 2);
      g.fillRect(a.tx, a.ty + 1, 1, 1);
    }
  }

  /* =================================================================
   * DIBUJO (común al pequeño y al grande)
   * @param {object} v { x0, y0 (casilla de la esquina), escala }
   * ================================================================= */
  function dibujar(g, v) {
    const m = Mundo.dimensiones(), TS = Mundo.TS, e = v.escala;
    const W = g.canvas.width, H = g.canvas.height;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0d1418';
    g.fillRect(0, 0, W, H);
    g.drawImage(terreno, -v.x0 * e, -v.y0 * e, m.ancho * e, m.alto * e);

    // Niebla sobre lo no descubierto, con un tramado suave
    const C = Exploracion.CELDA, paso = (C / TS) * e;
    for (let cy = 0; cy * C < m.altoPx; cy++) {
      for (let cx = 0; cx * C < m.anchoPx; cx++) {
        if (Exploracion.descubierto(cx * C, cy * C)) continue;
        const x = cx * paso - v.x0 * e, y = cy * paso - v.y0 * e;
        if (x >= W || y >= H || x + paso <= 0 || y + paso <= 0) continue;
        g.fillStyle = '#141d24';
        g.fillRect(x, y, paso, paso);
        g.fillStyle = '#1b2730';
        for (let j = 0; j < paso; j += 4) {
          for (let i = (j % 8) / 2; i < paso; i += 4) g.fillRect(x + i, y + j, 1, 1);
        }
      }
    }

    const aMapa = (x, y) => ({ x: Math.round((x / TS - v.x0) * e), y: Math.round((y / TS - v.y0) * e) });
    // Marcador cuadrado con contorno oscuro
    const punto = (x, y, lado, color) => {
      const p = aMapa(x, y), m2 = lado >> 1;
      g.fillStyle = '#0a0f12';
      g.fillRect(p.x - m2 - 1, p.y - m2 - 1, lado + 2, lado + 2);
      g.fillStyle = color;
      g.fillRect(p.x - m2, p.y - m2, lado, lado);
    };
    const grande = e > 1;

    // Puntos de interés: solo los descubiertos (en rombo, del color de su cristal)
    for (const pt of PuntosInteres.lista) {
      if (!Exploracion.descubierto(pt.x, pt.y)) continue;
      const p = aMapa(pt.x, pt.y), r = grande ? 4 : 2;
      for (let k = -r - 1; k <= r + 1; k++) {
        const w = r + 1 - Math.abs(k);
        g.fillStyle = '#0a0f12';
        g.fillRect(p.x - w, p.y + k, w * 2 + 1, 1);
      }
      g.fillStyle = PuntosInteres.visitadoHoy(pt) ? '#7a7f88' : pt.color;
      for (let k = -r; k <= r; k++) {
        const w = r - Math.abs(k);
        g.fillRect(p.x - w, p.y + k, w * 2 + 1, 1);
      }
    }

    // Personajes: los que se ven ahora y los conocidos en zonas descubiertas
    for (const id of Mente.IDS) {
      const st = Mente.estado(id);
      if (st.estado !== 'vivo') continue;
      const p = Habitantes.dondeEsta(id);
      if (!p) continue;
      if (!Exploracion.aLaVista(p.x, p.y) &&
          !(Exploracion.conocido(id) && Exploracion.descubierto(p.x, p.y))) continue;
      punto(p.x, p.y, grande ? 4 : 2, '#f4a3c0');
    }

    // Lo que ve la cámara
    const c = Mundo.vistaCamara();
    const a = aMapa(c.x, c.y), b = aMapa(c.x + c.ancho, c.y + c.alto);
    g.strokeStyle = 'rgba(255, 244, 210, 0.85)';
    g.lineWidth = 1;
    g.strokeRect(a.x + 0.5, a.y + 0.5, b.x - a.x - 1, b.y - a.y - 1);

    // El jugador: punto blanco y dorado que late
    const lado = grande ? 5 : 3;
    punto(Jugador.x, Jugador.y, lado + (Math.floor(tiempo * 2.5) % 2 ? 2 : 0), '#ffffff');
    punto(Jugador.x, Jugador.y, lado - 2, '#ffb52e');
  }

  /** Ventana (en casillas) que enseña el minimapa pequeño. */
  function ventanaPequena() {
    const m = Mundo.dimensiones();
    const ancho = Math.min(VENTANA.ancho, m.ancho), alto = Math.min(VENTANA.alto, m.alto);
    return {
      ancho, alto, escala: 1,
      x0: Math.round(Util.limitar(Jugador.x / Mundo.TS - ancho / 2, 0, m.ancho - ancho)),
      y0: Math.round(Util.limitar(Jugador.y / Mundo.TS - alto / 2, 0, m.alto - alto)),
    };
  }

  function pintarPequeno() {
    const lz = $('minimapa'), v = ventanaPequena();
    if (lz.width !== v.ancho || lz.height !== v.alto) { lz.width = v.ancho; lz.height = v.alto; }
    dibujar(lz.getContext('2d'), v);
  }

  function pintarGrande() {
    const lz = $('mapa-lienzo'), m = Mundo.dimensiones();
    const W = m.ancho * ESCALA_GRANDE, H = m.alto * ESCALA_GRANDE;
    if (lz.width !== W || lz.height !== H) {
      lz.width = W;
      lz.height = H;
      $('mapa-marco').style.setProperty('--proporcion', W / H);
    }
    dibujar(lz.getContext('2d'), { x0: 0, y0: 0, escala: ESCALA_GRANDE });
  }

  /** Etiquetas HTML con los nombres de las zonas descubiertas. */
  function pintarNombres() {
    const cont = $('mapa-nombres'), m = Mundo.dimensiones();
    cont.innerHTML = '';
    for (const z of ZONAS) {
      if (!Exploracion.descubierto(z.x, z.y)) continue;
      const s = document.createElement('span');
      s.textContent = z.nombre;
      // Cerca de un borde, el nombre se alinea hacia dentro para no cortarse
      const fx = z.x / m.anchoPx;
      if (fx > 0.85) s.className = 'al-borde-derecho';
      else if (fx < 0.15) s.className = 'al-borde-izquierdo';
      s.style.left = (z.x / m.anchoPx) * 100 + '%';
      s.style.top = (z.y / m.altoPx) * 100 + '%';
      cont.appendChild(s);
    }
  }

  /* =================================================================
   * MAPA GRANDE
   * ================================================================= */
  const abierto = () => !$('mapa-grande').classList.contains('oculta');

  function abrir() {
    if (!terreno) return;
    $('mapa-grande').classList.remove('oculta');
    $('mapa-aviso').textContent = 'Haz clic en una zona descubierta para ir hasta allí.';
    pintarGrande();
    pintarNombres();
  }

  function cerrar() { $('mapa-grande').classList.add('oculta'); }

  function alternar() { if (abierto()) cerrar(); else abrir(); }

  function alPulsarMapa(e) {
    const lz = $('mapa-lienzo'), m = Mundo.dimensiones();
    const r = lz.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * m.anchoPx;
    const y = ((e.clientY - r.top) / r.height) * m.altoPx;
    if (!Exploracion.descubierto(x, y)) {
      $('mapa-aviso').textContent = 'Aún no conoces esa zona: explórala primero a pie.';
      return;
    }
    cerrar();
    if (acciones.alViajar) acciones.alViajar(x, y);
  }

  function iniciar(callbacks) {
    acciones = callbacks;
    $('minimapa').addEventListener('click', () => { if (acciones.puedeAbrir()) abrir(); });
    $('mapa-lienzo').addEventListener('click', alPulsarMapa);
    $('btn-cerrar-mapa').addEventListener('click', cerrar);
  }

  /** Al entrar en una partida (tras Mundo.preparar y Exploracion.normalizar). */
  function preparar() {
    if (!terreno) pintarTerreno();
    cerrar();
    Exploracion.actualizar(1);
    pintarPequeno();
  }

  function actualizar(dt) {
    if (!terreno) return;
    tiempo += dt;
    reloj += dt;
    if (reloj < CADA_SEG) return;
    reloj = 0;
    pintarPequeno();
    if (abierto()) pintarGrande();
  }

  return {
    iniciar,
    preparar,
    actualizar,
    abrir,
    cerrar,
    alternar,
    get abierto() { return abierto(); },
  };
})();
