'use strict';
/* =====================================================================
 * minimapa.js — Minimapa del HUD y mapa grande (tecla M).
 *
 * Todo se calcula a partir de Mundo.dimensiones(), así que si el mapa
 * crece no hay que tocar nada: el minimapa enseña una ventana alrededor
 * del jugador y el mapa grande lo enseña entero.
 *
 * Fase 5: los colores salen de cada bioma (DatosBiomas.BIOMAS[id].mini)
 * y los nombres del mapa grande, de DatosBiomas.ROTULOS. Para un bioma o
 * un sitio nuevo no hay que tocar este archivo.
 * ===================================================================== */

const Minimapa = (() => {
  const $ = (id) => document.getElementById(id);

  const VENTANA = { ancho: 64, alto: 48 };  // casillas que abarca el minimapa pequeño
  const ESCALA_GRANDE = 3;                  // píxeles por casilla en el mapa grande
  const CADA_SEG = 0.1;                     // refresco del dibujo

  let terreno = null;       // lienzo de 1 píxel por casilla
  let niebla = null;        // lienzo de la niebla (1 píxel por casilla), se rehace al descubrir
  let versionNiebla = -1;
  let reloj = 0;
  let tiempo = 0;
  let acciones = {};        // { alViajar(x, y), puedeAbrir() }

  /** Colores del minimapa del bioma de una casilla. */
  const paletaDe = (tx, ty) => DatosBiomas.BIOMAS[DatosBiomas.ORDEN[Mundo.biomaCasilla(tx, ty)]].mini;

  /** Dibuja el terreno simplificado una sola vez. */
  function pintarTerreno() {
    const m = Mundo.dimensiones(), T = Mundo.T;
    terreno = Util.crearLienzo(m.ancho, m.alto);
    const g = terreno.getContext('2d');
    const color = {
      [T.HIERBA]: 'suelo', [T.CAMINO]: 'camino', [T.AGUA]: 'agua', [T.ARENA]: 'arena', [T.PUENTE]: 'puente',
      [T.EMPEDRADO]: 'empedrado', [T.ROCA]: 'roca', [T.HIELO]: 'hielo', [T.CAMPO]: 'campo', [T.MURO]: 'muro',
    };
    const img = g.createImageData(m.ancho, m.alto);
    const cache = new Map();
    const rgb = (hex) => { let c = cache.get(hex); if (!c) { c = Util.hexARgb(hex); cache.set(hex, c); } return c; };
    for (let ty = 0; ty < m.alto; ty++) {
      for (let tx = 0; tx < m.ancho; tx++) {
        const pal = paletaDe(tx, ty);
        const c = rgb(pal[color[Mundo.tipoEn(tx, ty)]] || pal.suelo);
        // Un poco de textura para que no sea plano
        const k = Util.hash2(tx, ty) < 0.5 ? 0.94 : 1;
        const i = (ty * m.ancho + tx) * 4;
        img.data[i] = c[0] * k; img.data[i + 1] = c[1] * k; img.data[i + 2] = c[2] * k; img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    for (const d of Mundo.decoradosMapa()) {
      const mini = d.info.mini;
      if (!mini) continue;
      const pal = paletaDe(d.tx, d.ty);
      g.fillStyle = pal[mini] || mini;
      if (d.info.arbol || mini === 'arbol') { g.fillRect(d.tx - 1, d.ty - 1, 3, 2); g.fillRect(d.tx, d.ty + 1, 1, 1); }
      else g.fillRect(d.tx - Math.floor(d.info.pie.w / 2), d.ty - d.info.pie.h + 1, d.info.pie.w, d.info.pie.h);
    }
  }

  /** Niebla: 1 píxel por casilla, tramada; solo se rehace cuando se descubre algo. */
  function pintarNiebla() {
    const m = Mundo.dimensiones();
    if (!niebla) niebla = Util.crearLienzo(m.ancho, m.alto);
    const g = niebla.getContext('2d');
    g.clearRect(0, 0, m.ancho, m.alto);
    const C = Exploracion.CELDA, lado = C / Mundo.TS;
    for (let cy = 0; cy * C < m.altoPx; cy++) {
      for (let cx = 0; cx * C < m.anchoPx; cx++) {
        if (Exploracion.descubierto(cx * C, cy * C)) continue;
        g.fillStyle = '#141d24';
        g.fillRect(cx * lado, cy * lado, lado, lado);
        g.fillStyle = '#1b2730';
        for (let j = 0; j < lado; j += 2) for (let i = (j % 4) / 2; i < lado; i += 2) g.fillRect(cx * lado + i, cy * lado + j, 1, 1);
      }
    }
    versionNiebla = Exploracion.version;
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

    // Niebla sobre lo no descubierto (capa en caché)
    if (versionNiebla !== Exploracion.version) pintarNiebla();
    g.drawImage(niebla, -v.x0 * e, -v.y0 * e, m.ancho * e, m.alto * e);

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

    // Correcciones: el camino real entre Robledo y Qasira (punteado, aunque no se haya explorado)
    const camino = caminoReal();
    if (camino.length) {
      g.fillStyle = 'rgba(255, 226, 150, 0.9)';
      const paso = grande ? 3 : 4;
      for (let k = 0; k < camino.length; k += paso) {
        const p = aMapa(camino[k].x, camino[k].y);
        g.fillRect(p.x, p.y, 1, 1);
      }
    }
    // Los dos pueblos: siempre visibles (círculo de su color)
    for (const a of Object.values(DatosPueblos.ASENTAMIENTOS)) {
      const p = aMapa(a.x, a.y), rr = grande ? 7 : 3;
      for (let dy = -rr - 1; dy <= rr + 1; dy++) {
        const w = Math.round(Math.sqrt(Math.max(0, (rr + 1) * (rr + 1) - dy * dy)));
        g.fillStyle = '#0a0f12'; g.fillRect(p.x - w, p.y + dy, w * 2 + 1, 1);
      }
      for (let dy = -rr; dy <= rr; dy++) {
        const w = Math.round(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
        g.fillStyle = a.color; g.fillRect(p.x - w, p.y + dy, w * 2 + 1, 1);
      }
      g.fillStyle = '#0a0f12'; g.fillRect(p.x - 1, p.y - 1, 3, 3);
    }
    // Dónde dormir (cama azul): el hotel siempre; los demás, si se han descubierto
    if (typeof Refugio !== 'undefined') {
      for (const rf of Refugio.marcas()) {
        if (!rf.hotel && !Exploracion.descubierto(rf.x, rf.y)) continue;
        const p = aMapa(rf.x, rf.y), w = grande ? 4 : 2;
        g.fillStyle = '#0a0f12'; g.fillRect(p.x - w - 1, p.y - 2, w * 2 + 3, grande ? 5 : 4);
        g.fillStyle = '#9fb4ff'; g.fillRect(p.x - w, p.y - 1, w * 2 + 1, grande ? 3 : 2);
        g.fillStyle = '#f1e8d0'; g.fillRect(p.x - w, p.y - 1, grande ? 2 : 1, grande ? 2 : 1);
      }
    }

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

  /**
   * Correcciones: ruta del camino real entre las entradas de los dos
   * pueblos (se calcula una vez por mundo, con el buscador de rutas).
   */
  let camino = null, caminoDe = null;
  function caminoReal() {
    if (caminoDe === Mundo.decoradosMapa()) return camino;
    caminoDe = Mundo.decoradosMapa();
    const A = DatosPueblos.ASENTAMIENTOS;
    const r = Mundo.buscarRuta(A.robledo.entrada.x, A.robledo.entrada.y, A.qasira.entrada.x, A.qasira.entrada.y);
    // Puntos cada ~16 px para dibujarlo punteado
    camino = [];
    if (r && r.length) {
      let prev = { x: A.robledo.entrada.x, y: A.robledo.entrada.y };
      for (const q of r) {
        const d = Math.hypot(q.x - prev.x, q.y - prev.y), n = Math.max(1, Math.round(d / 16));
        for (let k = 1; k <= n; k++) camino.push({ x: prev.x + (q.x - prev.x) * k / n, y: prev.y + (q.y - prev.y) * k / n });
        prev = q;
      }
    }
    return camino;
  }

  /** Pueblo cuya marca está bajo un punto del mapa grande (o null). */
  function puebloEn(x, y) {
    for (const a of Object.values(DatosPueblos.ASENTAMIENTOS)) if (Math.hypot(x - a.x, y - a.y) <= 140) return a;
    return null;
  }

  /** Etiquetas HTML con los nombres de los biomas y sitios descubiertos. */
  function pintarNombres() {
    const cont = $('mapa-nombres'), m = Mundo.dimensiones();
    cont.innerHTML = '';
    // Correcciones: los nombres de los pueblos, siempre
    for (const a of Object.values(DatosPueblos.ASENTAMIENTOS)) {
      const s = document.createElement('span');
      s.textContent = a.nombre;
      s.classList.add('rotulo-pueblo-mapa');
      s.style.color = a.color;
      s.style.left = (a.x / m.anchoPx) * 100 + '%';
      s.style.top = ((a.y - a.radio * 0.75) / m.altoPx) * 100 + '%';
      cont.appendChild(s);
    }
    for (const z of DatosBiomas.ROTULOS) {
      if (!Exploracion.descubierto(z.x, z.y)) continue;
      const s = document.createElement('span');
      s.textContent = z.nombre;
      if (z.tipo === 'bioma') s.classList.add('rotulo-bioma');
      // Cerca de un borde, el nombre se alinea hacia dentro para no cortarse
      const fx = z.x / m.anchoPx;
      if (fx > 0.85) s.classList.add('al-borde-derecho');
      else if (fx < 0.15) s.classList.add('al-borde-izquierdo');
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
    $('mapa-aviso').textContent = `Estás en ${DatosBiomas.enFrase(Viaje.zonaActual())}. Haz clic en un sitio descubierto para ir; ir a otra zona es un viaje y cuesta tiempo.`;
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
      // Correcciones: a los pueblos se puede ir siempre (por el camino real)
      const pueblo = puebloEn(x, y);
      if (pueblo) { cerrar(); if (acciones.alViajar) acciones.alViajar(pueblo.entrada.x, pueblo.entrada.y); return; }
      $('mapa-aviso').textContent = 'Aún no conoces esa zona: explórala primero a pie (a Robledo y a Qasira puedes ir siempre).';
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

  /** Repinta ya (p. ej. tras Depuracion.verMapa). */
  function repintar() {
    if (!terreno) return;
    versionNiebla = -1;
    pintarPequeno();
    if (abierto()) { pintarGrande(); pintarNombres(); }
  }

  /** Al entrar en una partida (tras Mundo.preparar y Exploracion.normalizar). */
  function preparar() {
    if (!terreno) pintarTerreno();
    versionNiebla = -1;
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
    repintar,
    get abierto() { return abierto(); },
  };
})();
