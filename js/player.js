'use strict';
/* =====================================================================
 * player.js — Personaje del jugador: apariencia, movimiento por click
 * (siguiendo la ruta que calcula el mundo) y animación.
 *
 * Cada fotograma del personaje es un pequeño lienzo de 18×27 píxeles
 * (sprite de 16×24 + margen para el contorno) que se genera desde
 * código y se guarda en caché.
 *
 * SUSTITUIR POR SPRITES REALES:
 *   Recursos.cargar('personaje_zorro', 'img/zorro.png');
 * La imagen debe ser una hoja de 4 columnas (fotogramas de caminar
 * 0-3) × 4 filas (abajo, izquierda, derecha, arriba), cada celda de
 * ANCHO_FRAME × ALTO_FRAME, con los pies en el centro inferior.
 * (Con sprites reales el color de la ropa no se tiñe automáticamente.)
 * ===================================================================== */

const Jugador = (() => {
  const VELOCIDAD = 62;               // píxeles por segundo
  const ANCHO_FRAME = 18, ALTO_FRAME = 27;
  const ANCLA_X = 9, ANCLA_Y = 26;    // punto de los pies dentro del fotograma
  const PIXELES_POR_PASO = 7;         // distancia recorrida por fotograma de animación
  const DIRECCIONES = ['abajo', 'izquierda', 'derecha', 'arriba'];
  const COLOR_CONTORNO = '#1a1520';

  const estado = {
    x: 0, y: 0,
    dir: 'abajo',
    ruta: [],
    distancia: 0,
    frame: 0,
    moviendo: false,
    apariencia: { especie: 'zorro', color: '#b8463c' },
  };

  const cache = new Map();

  /* =================================================================
   * DIBUJO PROCEDURAL DEL PERSONAJE
   * Todas las coordenadas son de la rejilla del sprite (16×24).
   * ================================================================= */

  function paletaPersonaje(esp, ropa) {
    const pico = esp.pico || '#a3a7ae';
    return {
      pelo: esp.pelaje,
      peloOscuro: Util.ajustar(esp.pelaje, -0.25),
      peloClaro: Util.ajustar(esp.pelaje, 0.18),
      claro: esp.claro,
      oscuro: esp.oscuro,
      punta: esp.puntaCola || esp.pelaje,
      puntaOreja: esp.puntaOreja || esp.pelaje,
      interior: esp.interiorOreja || Util.ajustar(esp.pelaje, -0.35),
      nariz: esp.nariz || '#2b1d1d',
      ojos: esp.ojos || '#17111c',
      pico,
      picoOscuro: Util.ajustar(pico, -0.3),
      rosa: '#e08d9b',
      bigote: '#ece6da',
      ropa,
      ropaOscura: Util.ajustar(ropa, -0.28),
      ropaClara: Util.ajustar(ropa, 0.2),
      pantalon: '#3e3447',
      pantalonOscuro: '#2b2433',
      bota: '#221a19',
      cinturon: '#5a3922',
      hebilla: '#e6c160',
    };
  }

  /** Pierna con bota. Si está levantada, sube 1 píxel (paso). */
  function pierna(P, x, levantada, color, C) {
    if (levantada) { P(x, 17, 2, 5, color); P(x, 22, 2, 1, C.bota); }
    else { P(x, 18, 2, 5, color); P(x, 23, 2, 1, C.bota); }
  }

  function orejas(P, esp, C, hy, vista) {
    const lado = vista === 'lado';
    const frente = vista === 'frente';
    switch (esp.orejas) {
      case 'puntiagudas':
        if (lado) {
          P(6, hy - 2, 1, 1, C.puntaOreja); P(6, hy - 1, 2, 1, C.pelo); P(7, hy, 1, 1, C.interior);
        } else {
          P(3, hy - 2, 1, 1, C.puntaOreja); P(3, hy - 1, 2, 1, C.pelo); P(3, hy, 3, 1, C.pelo);
          P(12, hy - 2, 1, 1, C.puntaOreja); P(11, hy - 1, 2, 1, C.pelo); P(10, hy, 3, 1, C.pelo);
          if (frente) { P(4, hy, 1, 1, C.interior); P(11, hy, 1, 1, C.interior); }
        }
        break;
      case 'triangulares':
        if (lado) {
          P(7, hy - 2, 1, 1, C.pelo); P(6, hy - 1, 2, 1, C.pelo);
        } else {
          P(3, hy - 2, 1, 1, C.pelo); P(3, hy - 1, 2, 1, C.pelo);
          P(12, hy - 2, 1, 1, C.pelo); P(11, hy - 1, 2, 1, C.pelo);
          if (frente) { P(4, hy - 1, 1, 1, C.rosa); P(11, hy - 1, 1, 1, C.rosa); }
        }
        break;
      case 'redondas':
        if (lado) {
          P(5, hy - 2, 2, 1, C.pelo); P(5, hy - 1, 3, 1, C.pelo); P(6, hy - 1, 1, 1, C.claro);
        } else {
          P(3, hy - 2, 2, 1, C.pelo); P(3, hy - 1, 3, 1, C.pelo);
          P(11, hy - 2, 2, 1, C.pelo); P(10, hy - 1, 3, 1, C.pelo);
          if (frente) { P(4, hy - 1, 1, 1, C.claro); P(11, hy - 1, 1, 1, C.claro); }
        }
        break;
      case 'pequenas':
        if (lado) P(5, hy + 1, 2, 2, C.peloOscuro);
        else { P(2, hy + 1, 1, 2, C.peloOscuro); P(13, hy + 1, 1, 2, C.peloOscuro); }
        break;
      case 'cresta':
        if (lado) {
          P(3, hy, 2, 1, C.pelo); P(4, hy - 1, 3, 1, C.pelo); P(5, hy - 2, 2, 1, C.peloClaro);
        } else {
          P(6, hy - 1, 4, 1, C.pelo); P(7, hy - 2, 2, 1, C.peloClaro);
        }
        break;
    }
  }

  function hocicoFrente(P, esp, C, hy) {
    switch (esp.hocico) {
      case 'puntiagudo':
        P(3, hy + 6, 2, 2, C.claro); P(11, hy + 6, 2, 2, C.claro);
        P(5, hy + 6, 6, 3, C.claro); P(7, hy + 6, 2, 1, C.nariz);
        break;
      case 'largo':
        P(5, hy + 5, 6, 4, C.claro); P(7, hy + 5, 2, 1, C.nariz);
        break;
      case 'redondo':
        P(4, hy + 5, 8, 4, C.claro); P(7, hy + 5, 2, 1, C.nariz);
        P(1, hy + 6, 2, 1, C.bigote); P(13, hy + 6, 2, 1, C.bigote);
        break;
      case 'pico':
        P(6, hy + 5, 4, 1, C.pico); P(7, hy + 6, 2, 1, C.picoOscuro);
        break;
      case 'corto':
        P(6, hy + 6, 4, 2, C.claro); P(7, hy + 6, 2, 1, C.nariz);
        P(1, hy + 7, 2, 1, C.bigote); P(13, hy + 7, 2, 1, C.bigote);
        break;
      case 'ancho':
        P(5, hy + 5, 6, 4, C.claro); P(7, hy + 5, 2, 2, C.nariz);
        break;
    }
    // Ojos
    P(5, hy + 3, 1, 2, C.ojos);
    P(10, hy + 3, 1, 2, C.ojos);
  }

  function hocicoLateral(P, esp, C, hy) {
    switch (esp.hocico) {
      case 'puntiagudo':
        P(8, hy + 6, 4, 2, C.claro);
        P(12, hy + 5, 2, 2, C.pelo); P(12, hy + 7, 2, 1, C.claro); P(14, hy + 5, 1, 1, C.nariz);
        break;
      case 'largo':
        P(8, hy + 6, 4, 2, C.claro);
        P(12, hy + 5, 3, 2, C.pelo); P(12, hy + 7, 3, 1, C.claro); P(15, hy + 5, 1, 1, C.nariz);
        break;
      case 'redondo':
        P(8, hy + 5, 4, 3, C.claro); P(12, hy + 5, 2, 3, C.claro);
        P(13, hy + 5, 1, 1, C.nariz); P(14, hy + 7, 1, 1, C.bigote);
        break;
      case 'pico':
        P(12, hy + 5, 3, 1, C.pico); P(12, hy + 6, 3, 1, C.picoOscuro); P(15, hy + 6, 1, 1, C.pico);
        break;
      case 'corto':
        P(8, hy + 6, 4, 2, C.claro);
        P(12, hy + 5, 1, 3, C.claro); P(12, hy + 5, 1, 1, C.nariz); P(13, hy + 7, 2, 1, C.bigote);
        break;
      case 'ancho':
        P(8, hy + 5, 4, 3, C.claro); P(12, hy + 5, 2, 3, C.claro); P(13, hy + 5, 1, 1, C.nariz);
        break;
    }
    P(9, hy + 3, 1, 2, C.ojos);
  }

  /** Cola según la vista: 'frente' (detrás del cuerpo), 'espalda' (encima) o 'lado'. */
  function cola(P, esp, C, y, vista) {
    switch (esp.cola) {
      case 'tupida':
        if (vista === 'frente') {
          P(12, 13 + y, 3, 5, C.pelo); P(14, 14 + y, 1, 3, C.peloOscuro); P(13, 12 + y, 2, 2, C.punta);
        } else if (vista === 'espalda') {
          P(6, 14 + y, 4, 6, C.pelo); P(9, 14 + y, 1, 6, C.peloOscuro); P(6, 19 + y, 4, 2, C.punta);
        } else {
          P(2, 13 + y, 3, 4, C.pelo); P(1, 11 + y, 3, 3, C.pelo);
          P(2, 16 + y, 3, 1, C.peloOscuro); P(0, 10 + y, 2, 2, C.punta);
        }
        break;
      case 'fina':
        if (vista === 'frente') {
          P(13, 13 + y, 1, 5, C.pelo); P(14, 11 + y, 1, 3, C.pelo);
          if (esp.rayas) P(13, 15 + y, 1, 1, C.oscuro);
        } else if (vista === 'espalda') {
          P(8, 15 + y, 1, 5, C.pelo); P(9, 13 + y, 1, 3, C.pelo);
          if (esp.rayas) P(8, 17 + y, 1, 1, C.oscuro);
        } else {
          P(4, 16 + y, 1, 1, C.pelo); P(3, 14 + y, 1, 3, C.pelo);
          P(2, 11 + y, 1, 4, C.pelo); P(3, 10 + y, 1, 1, C.pelo);
          if (esp.rayas) P(2, 12 + y, 1, 1, C.oscuro);
        }
        break;
      case 'larga':
        if (vista === 'frente') {
          P(12, 16 + y, 2, 3, C.pelo); P(14, 18 + y, 1, 2, C.pelo);
        } else if (vista === 'espalda') {
          P(7, 15 + y, 2, 6, C.pelo); P(7, 20 + y, 2, 1, C.peloOscuro);
        } else {
          P(2, 16 + y, 3, 2, C.pelo); P(0, 18 + y, 3, 2, C.pelo); P(0, 19 + y, 2, 1, C.peloOscuro);
        }
        break;
      case 'plumas':
        if (vista === 'frente') {
          P(12, 15 + y, 2, 4, C.pelo);
        } else if (vista === 'espalda') {
          P(5, 16 + y, 6, 3, C.pelo); P(6, 19 + y, 4, 2, C.pelo);
          P(6, 16 + y, 1, 4, C.peloClaro); P(9, 16 + y, 1, 4, C.peloClaro);
        } else {
          P(1, 15 + y, 4, 3, C.pelo); P(0, 17 + y, 3, 2, C.pelo); P(1, 16 + y, 3, 1, C.peloClaro);
        }
        break;
      case 'corta':
        if (vista === 'espalda') P(7, 16 + y, 2, 2, C.pelo);
        else if (vista === 'lado') P(3, 15 + y, 2, 2, C.pelo);
        break;
    }
  }

  /** Vista de frente (abajo) o de espaldas (arriba). */
  function dibujarFrontal(P, esp, C, frame, bob, espalda) {
    const r = esp.robusto ? 1 : 0;
    if (!espalda) cola(P, esp, C, bob, 'frente');

    // Piernas (frames 1 y 3: una pierna levantada)
    pierna(P, 5, frame === 1, C.pantalon, C);
    pierna(P, 9, frame === 3, C.pantalon, C);

    // Torso con túnica del color elegido
    const by = 11 + bob;
    P(4 - r, by, 8 + 2 * r, 8, C.ropa);
    P(4 - r, by, 1, 8, C.ropaClara);
    P(11 + r, by, 1, 8, C.ropaOscura);
    P(4 - r, by + 5, 8 + 2 * r, 1, C.cinturon);
    P(4 - r, by + 7, 8 + 2 * r, 1, C.ropaOscura);
    if (espalda) {
      P(5 - r, by, 6 + 2 * r, 5, C.ropaOscura); // capa corta
      P(5 - r, by, 6 + 2 * r, 1, C.ropa);
    } else {
      P(6, by, 4, 1, C.claro);                  // pelaje del pecho
      P(7, by + 1, 2, 1, C.claro);
      P(7, by + 5, 2, 1, C.hebilla);
    }

    // Brazos: se balancean al caminar
    const bi = frame === 1 ? 1 : 0, bd = frame === 3 ? 1 : 0;
    P(3 - r, by + 1 + bi, 1, 4, C.ropaOscura); P(3 - r, by + 5 + bi, 1, 2, C.pelo);
    P(12 + r, by + 1 + bd, 1, 4, C.ropaOscura); P(12 + r, by + 5 + bd, 1, 2, C.pelo);

    // Cabeza
    const hy = 2 + bob;
    P(4, hy, 8, 1, C.pelo);
    P(3, hy + 1, 10, 7, C.pelo);
    P(4, hy + 8, 8, 1, C.pelo);
    P(12, hy + 2, 1, 5, C.peloOscuro);
    P(5, hy + 1, 3, 1, C.peloClaro);
    if (esp.rayas) { P(6, hy + 1, 1, 2, C.oscuro); P(9, hy + 1, 1, 2, C.oscuro); }

    if (espalda) {
      P(4, hy + 7, 8, 1, C.peloOscuro);
      orejas(P, esp, C, hy, 'espalda');
      cola(P, esp, C, bob, 'espalda');
    } else {
      hocicoFrente(P, esp, C, hy);
      orejas(P, esp, C, hy, 'frente');
    }
  }

  /** Vista lateral mirando a la derecha (la izquierda se obtiene reflejando). */
  function dibujarLateral(P, esp, C, frame, bob) {
    const r = esp.robusto ? 1 : 0;
    cola(P, esp, C, bob, 'lado');

    // Piernas: trasera (más oscura) y delantera, que se cruzan al caminar
    let tras = 6, del = 8;
    if (frame === 1) { tras = 5; del = 9; } else if (frame === 3) { tras = 9; del = 5; }
    pierna(P, tras, false, C.pantalonOscuro, C);
    pierna(P, del, false, C.pantalon, C);

    const by = 11 + bob;
    P(5 - r, by, 6 + 2 * r, 8, C.ropa);
    P(5 - r, by, 1, 8, C.ropaOscura);
    P(10 + r, by, 1, 8, C.ropaClara);
    P(5 - r, by + 5, 6 + 2 * r, 1, C.cinturon);
    P(5 - r, by + 7, 6 + 2 * r, 1, C.ropaOscura);
    P(9, by, 2, 2, C.claro);

    let ax = 7;
    if (frame === 1) ax = 8; else if (frame === 3) ax = 6;
    P(ax, by + 1, 2, 4, C.ropaOscura);
    P(ax, by + 5, 2, 2, C.pelo);

    const hy = 2 + bob;
    P(5, hy, 6, 1, C.pelo);
    P(4, hy + 1, 8, 7, C.pelo);
    P(5, hy + 8, 6, 1, C.pelo);
    P(4, hy + 2, 1, 5, C.peloOscuro);
    P(6, hy + 1, 3, 1, C.peloClaro);
    if (esp.rayas) { P(6, hy + 1, 1, 2, C.oscuro); P(8, hy + 1, 1, 2, C.oscuro); }
    hocicoLateral(P, esp, C, hy);
    orejas(P, esp, C, hy, 'lado');
  }

  /** Pinta un fotograma en un contexto de ANCHO_FRAME × ALTO_FRAME. */
  function pintarSprite(g, esp, ropa, dir, frame) {
    const espejo = dir === 'izquierda';
    // P: rellena un rectángulo en coordenadas del sprite (con espejo opcional)
    const P = (x, y, w, h, color) => {
      g.fillStyle = color;
      g.fillRect(1 + (espejo ? 16 - x - w : x), 2 + y, w, h);
    };
    const C = paletaPersonaje(esp, ropa);
    const bob = (frame === 1 || frame === 3) ? -1 : 0; // el cuerpo sube al dar el paso

    if (dir === 'izquierda' || dir === 'derecha') dibujarLateral(P, esp, C, frame, bob);
    else dibujarFrontal(P, esp, C, frame, bob, dir === 'arriba');
  }

  /**
   * Datos de dibujo de la especie de una apariencia. Además de las
   * especies jugables admite las de los personajes (DatosPersonajes.ESPECIES)
   * y un pelaje propio (apariencia.pelaje) para distinguir a cada uno.
   */
  function especieDe(apariencia) {
    const extra = typeof DatosPersonajes !== 'undefined' && DatosPersonajes.ESPECIES[apariencia.especie];
    const esp = extra || Perfiles.obtenerEspecie(apariencia.especie);
    return apariencia.pelaje ? Object.assign({}, esp, { pelaje: apariencia.pelaje }) : esp;
  }

  /**
   * Devuelve (de caché) el lienzo de un fotograma del personaje.
   * Usa la hoja de sprites real si se ha cargado; si no, el dibujo procedural
   * con un contorno oscuro de 1 píxel para que destaque sobre el terreno.
   * Sirve igual para el jugador y para los personajes del mapa.
   */
  function obtenerFrame(apariencia, dir, frame) {
    const hoja = Recursos.obtener('personaje_' + apariencia.especie);
    const nino = apariencia.nino ? 1 : 0;
    const clave = `${apariencia.especie}|${apariencia.color}|${apariencia.pelaje || ''}|${nino}|${dir}|${frame}|${hoja ? 1 : 0}`;
    let lz = cache.get(clave);
    if (lz) return lz;

    lz = Util.crearLienzo(ANCHO_FRAME, ALTO_FRAME);
    const g = lz.getContext('2d');
    if (hoja) {
      const fila = Math.max(0, DIRECCIONES.indexOf(dir));
      g.drawImage(hoja, frame * ANCHO_FRAME, fila * ALTO_FRAME, ANCHO_FRAME, ALTO_FRAME, 0, 0, ANCHO_FRAME, ALTO_FRAME);
    } else {
      const base = Util.crearLienzo(ANCHO_FRAME, ALTO_FRAME);
      pintarSprite(base.getContext('2d'), especieDe(apariencia), apariencia.color, dir, frame);
      // Contorno: la silueta desplazada en 4 direcciones, teñida de oscuro
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.drawImage(base, dx, dy);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = COLOR_CONTORNO;
      g.fillRect(0, 0, ANCHO_FRAME, ALTO_FRAME);
      g.globalCompositeOperation = 'source-over';
      g.drawImage(base, 0, 0);
    }
    if (nino) {
      const esc = Util.crearLienzo(ANCHO_FRAME, ALTO_FRAME);
      const ge = esc.getContext('2d');
      ge.imageSmoothingEnabled = false;
      const w = Math.round(ANCHO_FRAME * 0.8), h = Math.round(ALTO_FRAME * 0.78);
      ge.drawImage(lz, Math.round((ANCHO_FRAME - w) / 2), ANCLA_Y - h, w, h);
      lz = esc;
    }
    cache.set(clave, lz);
    return lz;
  }

  /** Dibuja el personaje con los pies en (x, y) de cualquier contexto (usado por la UI). */
  function dibujarEn(g, apariencia, dir, frame, x, y) {
    g.drawImage(obtenerFrame(apariencia, dir, frame), Math.round(x - ANCLA_X), Math.round(y - ANCLA_Y));
  }

  /* =================================================================
   * ESTADO, MOVIMIENTO Y ANIMACIÓN
   * ================================================================= */

  /** Coloca al personaje según el perfil y la posición guardada. */
  function crear(perfil, datos) {
    estado.apariencia = { especie: perfil.especie, color: perfil.color };
    // Posición guardada; si cae en un sitio no transitable (p. ej. el mapa ha
    // cambiado), el suelo libre más cercano; si no hay, el punto de inicio
    const finita = datos && Number.isFinite(datos.x) && Number.isFinite(datos.y);
    let pos = Mundo.puntoInicio();
    if (finita && Mundo.puedeEstar(datos.x, datos.y)) pos = datos;
    else if (finita) {
      const s = Mundo.sueloCercano(datos.x, datos.y);
      if (Mundo.puedeEstar(s.x, s.y)) pos = s;
    }
    estado.x = pos.x;
    estado.y = pos.y;
    estado.dir = datos && DIRECCIONES.includes(datos.dir) ? datos.dir : 'abajo';
    estado.ruta = [];
    estado.ritmo = 1;
    estado.distancia = 0;
    estado.frame = 0;
    estado.moviendo = false;
    Mundo.marcarDestino(null);
  }

  /** (Fase 5) Recorre una ruta ya calculada a "ritmo" × la velocidad normal (viajes). */
  function seguirRuta(ruta, ritmo = 1) {
    estado.ruta = ruta.slice();
    estado.ritmo = ritmo;
    Mundo.marcarDestino(ruta[ruta.length - 1]);
  }

  /** Coloca al personaje en un punto (fin de un viaje, depuración). */
  function colocar(x, y) {
    estado.x = x;
    estado.y = y;
    detener();
  }

  function detener() {
    estado.ruta = [];
    estado.ritmo = 1;
    estado.moviendo = false;
    estado.frame = 0;
    Mundo.marcarDestino(null);
  }

  /** Ordena caminar hasta un punto del mundo. Devuelve false si es inalcanzable. */
  function irA(x, y) {
    const ruta = Mundo.buscarRuta(estado.x, estado.y, x, y);
    if (!ruta || !ruta.length) return false;
    estado.ruta = ruta;
    estado.ritmo = 1;
    Mundo.marcarDestino(ruta[ruta.length - 1]);
    return true;
  }

  /** Dirección (abajo, izquierda…) desde un punto hacia otro, sin histéresis. */
  function direccionHacia(dx, dy) {
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'izquierda' : 'derecha';
    return dy < 0 ? 'arriba' : 'abajo';
  }

  /** Gira al personaje (quieto) hacia un punto del mundo, p. ej. alguien con quien habla. */
  function mirarHacia(x, y) {
    if (estado.ruta.length) return;
    estado.dir = direccionHacia(x - estado.x, y - estado.y);
  }

  /** Elige la dirección dominante, con algo de histéresis para evitar parpadeos en diagonal. */
  function orientar(dx, dy) {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    const eraHorizontal = estado.dir === 'izquierda' || estado.dir === 'derecha';
    const horizontal = eraHorizontal ? ax * 1.25 >= ay : ax >= ay * 1.25;
    estado.dir = horizontal ? (dx < 0 ? 'izquierda' : 'derecha') : (dy < 0 ? 'arriba' : 'abajo');
  }

  /**
   * Avanza el movimiento. Devuelve true en el fotograma en que llega al destino.
   */
  function actualizar(dt) {
    if (!estado.ruta.length) {
      estado.moviendo = false;
      estado.frame = 0;
      return false;
    }

    let restante = VELOCIDAD * (estado.ritmo || 1) * dt * (typeof Clima !== 'undefined' && (estado.ritmo || 1) === 1 ? Clima.factorVelocidad(estado.x, estado.y) : 1); // fase 9C: el clima frena un poco
    while (restante > 0 && estado.ruta.length) {
      const obj = estado.ruta[0];
      const dx = obj.x - estado.x, dy = obj.y - estado.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.01) { estado.ruta.shift(); continue; }
      orientar(dx, dy);

      if (dist <= restante) {
        estado.x = obj.x;
        estado.y = obj.y;
        estado.distancia += dist;
        restante -= dist;
        estado.ruta.shift();
      } else {
        const nx = estado.x + (dx / dist) * restante;
        const ny = estado.y + (dy / dist) * restante;
        // Colisión: si el paso choca, intenta deslizarse por un eje
        if (Mundo.puedeEstar(nx, ny)) { estado.x = nx; estado.y = ny; }
        else if (Mundo.puedeEstar(nx, estado.y)) estado.x = nx;
        else if (Mundo.puedeEstar(estado.x, ny)) estado.y = ny;
        else { estado.ruta = []; break; }
        estado.distancia += restante;
        restante = 0;
      }
    }

    estado.moviendo = true;
    const nuevoFrame = Math.floor(estado.distancia / PIXELES_POR_PASO) % 4;
    if (nuevoFrame !== estado.frame && (nuevoFrame === 1 || nuevoFrame === 3)) {
      Mundo.emitirPolvo(estado.x, estado.y);
    }
    estado.frame = nuevoFrame;

    if (!estado.ruta.length) {
      estado.moviendo = false;
      estado.frame = 0;
      estado.ritmo = 1;
      Mundo.marcarDestino(null);
      return true;
    }
    return false;
  }

  /** Dibuja al personaje en el mundo (lo llama Mundo.dibujar, ordenado por Y). */
  function dibujar(g, cx, cy) {
    const sx = Math.round(estado.x - cx), sy = Math.round(estado.y - cy);
    // Dentro de un edificio no se le ve (ha cruzado la puerta)
    const dentro = typeof Edificios !== 'undefined' ? Edificios.alfaJugador() : 1;
    if (dentro <= 0.01) return;
    // Pose de una escena (escenas.js / escenas-evento.js): gesto, giro, caída…
    const pose = typeof Escenas !== 'undefined' ? Escenas.pose('jugador') : null;
    // En un evento escenificado se desplaza con su sombra
    const ox = pose && pose.enEscena ? Math.round(pose.ox) : 0, oy = pose && pose.enEscena ? Math.round(pose.oy) : 0;
    g.fillStyle = 'rgba(10, 20, 15, 0.32)';
    g.beginPath();
    g.ellipse(sx + ox, sy + oy, 6, 2.5, 0, 0, Util.TAU);
    g.fill();
    if (pose || dentro < 1) {
      Escenas.dibujarCuerpo(g, estado.apariencia, (pose && pose.dir) || estado.dir, pose && pose.frame != null && !estado.moviendo ? pose.frame : estado.frame, sx, sy, pose, dentro);
    } else {
      dibujarEn(g, estado.apariencia, estado.dir, estado.frame, sx, sy);
    }
  }

  /* Entidad que el mundo ordena junto a árboles y otros objetos */
  const entidad = {
    get y() { return estado.y; },
    dibujar,
  };

  return {
    ANCHO_FRAME,
    ALTO_FRAME,
    ANCLA_X,
    ANCLA_Y,
    DIRECCIONES,
    get x() { return estado.x; },
    get y() { return estado.y; },
    get dir() { return estado.dir; },
    get enRuta() { return estado.ruta.length > 0; },
    /** (Fase 9B) Su aspecto, para dibujarle dentro de los edificios. */
    get apariencia() { return estado.apariencia; },
    posicion: () => ({ x: estado.x, y: estado.y }),
    entidad,
    crear,
    irA,
    seguirRuta,
    colocar,
    detener,
    mirarHacia,
    direccionHacia,
    actualizar,
    obtenerFrame,
    dibujarEn,
  };
})();
