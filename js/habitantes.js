'use strict';
/* =====================================================================
 * habitantes.js — Personajes en el mapa (fases 3A y 3B): dibujo, nombre
 * al pasar el ratón, click para hablar y, desde la 3B, MOVIMIENTO VISIBLE.
 *
 * Reutiliza el dibujo del jugador (player.js) con la especie, la ropa y
 * el pelaje de cada personaje. Igual que los puntos de interés, cada uno
 * es una "entidad" ({ y, dibujar }) que el mundo ordena por profundidad.
 *
 * POSICIÓN LÓGICA Y POSICIÓN VISIBLE (simulación por niveles, fase 3B):
 *   - La posición lógica (Mente.estado(id).ubicacion) la decide vida.js
 *     una vez por momento del día, igual para todos los personajes.
 *   - La posición visible es la que se dibuja. Los personajes CERCA del
 *     jugador (ConfigMundo.niveles.radioDetalle) caminan hasta su sitio
 *     por el camino que calcula el mundo (Mundo.buscarRuta) y, una vez
 *     allí, dan pequeños paseos. Los LEJANOS aparecen directamente en su
 *     sitio: no gastan nada. Así el resultado de la simulación no depende
 *     de dónde esté el jugador, solo lo que se ve.
 *
 * Qué se ve según el estado vital (ver mente.js):
 *   vivo                → el personaje, en su ubicación
 *   herido, encarcelado,
 *   huido, desaparecido → nada: no está en su sitio
 *   muerto              → un marcador discreto (tierra removida y una cruz
 *                         de palos) donde murió
 *
 * Encima de la cabeza aparece un pequeño icono si una emoción está muy
 * alta (rabia, miedo, tristeza o alegría), o una SEÑAL (fase 3B) cuando
 * acaba de pasarle algo delante del jugador: «!» si puedes intervenir.
 * ===================================================================== */

const Habitantes = (() => {
  const RADIO_LLEGADA = 30;     // distancia a la que se puede hablar
  const DISTANCIA_CHARLA = 15;  // dónde se coloca el jugador para hablar
  const RADIO_MIRAR = 56;       // si el jugador está así de cerca, le miran
  const PIXELES_POR_PASO = 7;   // como el jugador
  const DURACION_SENAL = 7;     // segundos que dura una señal sobre la cabeza
  const CONTORNO = '#1a1520';
  const M = () => ConfigMundo.movimiento;

  let lista = [];      // { id, def, apariencia, fase, entidad, entidadRestos, pos, ruta… }
  let tiempo = 0;
  let resaltado = null;
  let jugador = { x: -9999, y: -9999 };
  const coste = { fotogramas: 0, ms: 0, max: 0, rutas: 0, detallados: 0 };

  const ubicacion = (h) => Mente.estado(h.id).ubicacion;
  const ahora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  /** Crea las entidades (tras Mundo.preparar y Estado.activar). */
  function preparar() {
    lista = DatosPersonajes.LISTA.map((def, i) => {
      const h = {
        id: def.id,
        def,
        apariencia: { especie: def.especie, color: def.color, pelaje: def.pelaje || null, nino: Mente.esNino(def.id) },
        fase: i * 2.3 + 1,   // para que no giren la cabeza todos a la vez
        pos: null,           // posición visible { x, y }
        meta: null,          // a dónde va ahora (la ubicación lógica o un paseo)
        ruta: [],
        distancia: 0, frame: 0, dirMov: null,
        paseo: 0, retenido: 0, senal: null, estadoVisto: null,
        alfa: 1,             // 0 = dentro de su casa (ha cruzado la puerta)
      };
      h.entidad = {
        get y() { return posicion(h).y; },
        dibujar: (g, cx, cy) => dibujarPersonaje(g, h, cx, cy),
      };
      h.entidadRestos = {
        get y() { return ubicacion(h).y - 4; },
        dibujar: (g, cx, cy) => dibujarRestos(g, h, cx, cy),
      };
      return h;
    });
    // Cada personaje sobre suelo transitable
    for (const h of lista) {
      const u = Mente.estado(h.id) && ubicacion(h);
      if (u && !Mundo.puedeEstar(u.x, u.y)) {
        const s = Mundo.sueloCercano(u.x, u.y);
        u.x = s.x;
        u.y = s.y;
      }
    }
  }

  const porId = (id) => lista.find((h) => h.id === id) || null;

  /** Posición visible (si aún no tiene, la lógica). */
  function posicion(h) {
    if (!h.pos) { const u = ubicacion(h); h.pos = { x: u.x, y: u.y }; }
    return h.pos;
  }

  function colocar(h, x, y) {
    h.pos = { x, y };
    h.ruta = [];
    h.meta = { x, y };
    h.dirMov = null;
    h.frame = 0;
  }

  /* =================================================================
   * MOVIMIENTO VISIBLE
   * ================================================================= */
  function actualizar(dt, posJugador) {
    const t0 = ahora();
    tiempo += dt;
    if (posJugador) jugador = posJugador;
    const radio = ConfigMundo.niveles.radioDetalle;
    let rutasLibres = M().rutasPorFotograma;
    let detallados = 0;

    for (const h of lista) {
      const st = Mente.estado(h.id);
      if (!st) continue;
      if (h.senal && (h.senal.t -= dt) <= 0) h.senal = null;
      if (h.retenido > 0) h.retenido -= dt;
      if (st.estado !== 'vivo') { h.pos = null; h.estadoVisto = st.estado; continue; }

      const u = st.ubicacion;
      const p = posicion(h);
      // Vuelve a aparecer (sale de prisión, se cura…): directamente en su sitio
      if (h.estadoVisto !== 'vivo') { colocar(h, u.x, u.y); h.estadoVisto = 'vivo'; }
      const dentro = typeof Edificios !== 'undefined' && Edificios.oculto(h.id);

      const cerca = Math.min(Math.hypot(p.x - jugador.x, p.y - jugador.y), Math.hypot(u.x - jugador.x, u.y - jugador.y)) <= radio;
      if (!cerca) {
        // Nivel lejano: sin animación ni rutas
        if (p.x !== u.x || p.y !== u.y || h.ruta.length) colocar(h, u.x, u.y);
        h.destinoLogico = u;
        h.alfa = dentro ? 0 : 1;
        continue;
      }
      // Entra por la puerta (se desvanece al llegar) o sale por ella (aparece)
      const fundido = dt / ConfigMundo.edificios.fundido;
      if (dentro) {
        if (h.alfa > 0 && !h.ruta.length && h.destinoLogico === u) h.alfa = Math.max(0, h.alfa - fundido);
        if (h.alfa <= 0) { if (p.x !== u.x || p.y !== u.y) colocar(h, u.x, u.y); h.destinoLogico = u; continue; }
      } else if (h.alfa < 1) {
        if (h.alfa <= 0) colocar(h, u.x, u.y);   // aparece en la puerta
        h.alfa = Math.min(1, h.alfa + fundido);
      }
      detallados++;

      // ¿Ha cambiado su sitio lógico? Camina hasta allí
      if (h.destinoLogico !== u) {
        if (rutasLibres <= 0) continue;   // el fotograma siguiente
        rutasLibres--;
        h.destinoLogico = u;
        irA(h, u.x, u.y);
      } else if (!h.ruta.length && h.retenido <= 0) {
        // Fase 9C: ya ha llegado; hace su oficio, charla, juega… (vida-ambiental.js)
        const act = typeof VidaAmbiental !== 'undefined' ? VidaAmbiental.actividad(h, u, dt, jugador) : null;
        if (act === 'propio' || act === 'quieto') continue;
        if (act && act.ir) {
          if (rutasLibres > 0) { rutasLibres--; if (act.aceptar) act.aceptar(); irA(h, act.ir.x, act.ir.y); }
        } else if (Math.hypot(jugador.x - p.x, jugador.y - p.y) > RADIO_MIRAR) {
        // Ya ha llegado: de vez en cuando da unos pasos por los alrededores
        h.paseo -= dt;
        if (h.paseo <= 0 && rutasLibres > 0) {
          const [a, b] = M().paseoCada;
          h.paseo = a + Math.random() * (b - a);
          const r = M().paseoRadio;
          const x = u.x + (Math.random() * 2 - 1) * r, y = u.y + (Math.random() * 2 - 1) * r * 0.6;
          if (Mundo.puedeEstar(x, y)) { rutasLibres--; irA(h, x, y); }
        }
        }
      }
      if (h.retenido <= 0) caminar(h, dt);
    }

    const ms = ahora() - t0;
    coste.fotogramas++;
    coste.ms += ms;
    coste.max = Math.max(coste.max, ms);
    coste.detallados = detallados;
  }

  function irA(h, x, y) {
    const p = posicion(h);
    if (Math.hypot(x - p.x, y - p.y) < 2) { h.ruta = []; return; }
    coste.rutas++;
    const ruta = Mundo.buscarRuta(p.x, p.y, x, y);
    if (ruta && ruta.length) h.ruta = ruta;
    else colocar(h, x, y);   // sin camino posible: aparece allí
  }

  function caminar(h, dt) {
    if (!h.ruta.length) { h.dirMov = null; h.frame = 0; return; }
    const p = h.pos;
    // Fase 9C: la lluvia, la nieve o la arena hacen andar algo más despacio
    let restante = M().velocidad * dt * (typeof Clima !== 'undefined' ? Clima.factorVelocidad(p.x, p.y) : 1);
    while (restante > 0 && h.ruta.length) {
      const obj = h.ruta[0];
      const dx = obj.x - p.x, dy = obj.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.01) { h.ruta.shift(); continue; }
      h.dirMov = Jugador.direccionHacia(dx, dy);
      const paso = Math.min(dist, restante);
      p.x += (dx / dist) * paso;
      p.y += (dy / dist) * paso;
      h.distancia += paso;
      restante -= paso;
      if (paso >= dist) h.ruta.shift();
    }
    h.frame = h.ruta.length ? Math.floor(h.distancia / PIXELES_POR_PASO) % 4 : 0;
    if (!h.ruta.length) h.dirMov = null;
  }

  function resaltar(id) { resaltado = id; }

  /** Lo aparta a otro sitio visible (huye tras un mini evento); luego vuelve andando. */
  function desplazar(id, x, y) {
    const h = porId(id);
    if (!h || !h.pos || !Mundo.puedeEstar(x, y)) return;
    h.pos = { x, y };
    h.ruta = [];
    h.frame = 0;
    h.destinoLogico = null;
    h.retenido = 1.5;
  }

  /** El jugador va a hablar con él: se queda quieto un rato. */
  function retener(id) {
    const h = porId(id);
    if (!h) return;
    h.retenido = M().retenerAlHablar;
    h.ruta = [];
    h.frame = 0;
  }

  /**
   * Señal sobre la cabeza de unos personajes.
   * @param {string[]} ids
   * @param {string} tipo 'pendiente' («!»: puedes intervenir) o una categoría de DatosVida.CATEGORIAS
   */
  function senalar(ids, tipo) {
    if (Vida.modoRapido) return;
    for (const id of ids || []) {
      const h = porId(id);
      if (h) h.senal = { tipo, t: tipo === 'pendiente' ? DURACION_SENAL * 2 : DURACION_SENAL };
    }
  }

  function estadisticas() {
    return {
      fotogramas: coste.fotogramas,
      msPorFotogramaMedio: coste.fotogramas ? Math.round(coste.ms / coste.fotogramas * 1000) / 1000 : 0,
      msPorFotogramaMax: Math.round(coste.max * 1000) / 1000,
      rutasCalculadas: coste.rutas,
      personajesConDetalle: coste.detallados,
    };
  }

  /* =================================================================
   * RATÓN Y CLICK
   * ================================================================= */

  /**
   * Personaje (o restos) bajo unas coordenadas del mundo.
   * @returns {{ id, tipo: 'personaje'|'restos', etiqueta } | null}
   */
  function personajeEn(x, y) {
    let mejor = null, mejorD = Infinity;
    for (const h of lista) {
      const st = Mente.estado(h.id);
      if (!st) continue;
      if (st.estado === 'vivo') {
        if (h.alfa < 0.5) continue;      // dentro de su casa
        const u = posicion(h);
        // Caja del sprite: 14 px de ancho y unos 26 de alto sobre los pies
        if (Math.abs(x - u.x) > 7 || y > u.y + 3 || y < u.y - 25) continue;
        const d = Math.abs(x - u.x) + Math.abs(y - (u.y - 11)) * 0.5;
        if (d < mejorD) {
          mejorD = d;
          mejor = { id: h.id, tipo: 'personaje', etiqueta: `${h.def.nombre} · ${Vida.oficio(h.id)}` };
        }
      } else if (st.estado === 'muerto' && !oculto(h.id)) {
        const u = st.ubicacion;
        const d = Math.hypot(x - u.x, (y - (u.y - 3)) * 1.2);
        if (d <= 9 && d < mejorD) {
          mejorD = d;
          mejor = { id: h.id, tipo: 'restos', etiqueta: (Justicia.cuerpo(h.id) || {}).estado === 'expuesto' ? `El cuerpo de ${h.def.nombre}` : `Restos de ${h.def.nombre}` };
        }
      }
    }
    return mejor;
  }

  /** Dónde se ve ahora a un personaje (la posición lógica si no está en la lista). */
  function dondeEsta(id) {
    const h = porId(id);
    const st = Mente.estado(id);
    if (!st) return null;
    return h && st.estado === 'vivo' ? posicion(h) : st.ubicacion;
  }

  /** Punto junto al personaje (del lado del jugador) al que caminar para hablar. */
  function destinoPara(id, desdeX, desdeY) {
    const u = dondeEsta(id);
    if (!u) return null;
    const lado = desdeX < u.x ? -1 : 1;
    const opciones = [
      { x: u.x + lado * DISTANCIA_CHARLA, y: u.y },
      { x: u.x - lado * DISTANCIA_CHARLA, y: u.y },
      { x: u.x, y: u.y + 12 },
      { x: u.x, y: u.y - 10 },
    ];
    if (desdeY > u.y + 8) opciones.unshift({ x: u.x, y: u.y + 12 });
    return opciones.find((p) => Mundo.puedeEstar(p.x, p.y)) || { x: u.x, y: u.y + 1 };
  }

  function cercaDe(id, x, y) {
    const u = dondeEsta(id);
    return !!u && Math.hypot(x - u.x, y - u.y) <= RADIO_LLEGADA;
  }

  /** Entidades que hay que dibujar ahora (vivos y restos). */
  function entidades() {
    const res = [];
    for (const h of lista) {
      const st = Mente.estado(h.id);
      if (!st) continue;
      if (st.estado === 'vivo') { if (h.alfa > 0 && !(typeof EscenasEvento !== 'undefined' && EscenasEvento.oculta(h.id))) res.push(h.entidad); }
      else if (st.estado === 'muerto' && !oculto(h.id)) res.push(h.entidadRestos);
    }
    return res;
  }

  /* =================================================================
   * DIBUJO
   * ================================================================= */
  function fueraDePantalla(g, sx, sy) {
    return sx < -24 || sx > g.canvas.width + 24 || sy < -8 || sy > g.canvas.height + 36;
  }

  /** Flecha que rebota sobre lo que está bajo el ratón (igual que en los puntos). */
  function flecha(g, sx, y) {
    const ay = y + Math.round(Math.sin(tiempo * 6));
    g.fillStyle = '#fff1a8';
    g.fillRect(sx - 2, ay, 5, 1);
    g.fillRect(sx - 1, ay + 1, 3, 1);
    g.fillRect(sx, ay + 2, 1, 1);
  }

  /** Iconito de ánimo (3×3 píxeles) si una emoción está disparada. */
  function iconoAnimo(g, st, sx, y) {
    const e = st.emociones;
    let tipo = null, max = 0;
    for (const [k, umbral] of [['rabia', 65], ['miedo', 65], ['tristeza', 65], ['alegria', 78]]) {
      if (e[k] >= umbral && e[k] - umbral > max) { max = e[k] - umbral; tipo = k; }
    }
    if (!tipo) return;
    const by = y + Math.round(Math.sin(tiempo * 3 + sx) * 0.6);
    const P = (dx, dy, c) => { g.fillStyle = c; g.fillRect(sx + dx, by + dy, 1, 1); };
    // Contorno oscuro para que se lea sobre cualquier fondo
    g.fillStyle = CONTORNO;
    g.fillRect(sx - 2, by - 1, 5, 5);
    if (tipo === 'rabia') { const c = '#ff5a43'; P(-1, 0, c); P(1, 0, c); P(0, 1, c); P(-1, 2, c); P(1, 2, c); }
    if (tipo === 'miedo') { const c = '#8fd0ff'; P(0, 0, c); P(-1, 1, c); P(0, 1, c); P(1, 1, c); P(0, 2, '#d8f0ff'); }
    if (tipo === 'tristeza') { const c = '#7f93c9'; P(-1, 0, c); P(0, 0, c); P(1, 0, c); P(-1, 2, '#5aa0e0'); P(1, 2, '#5aa0e0'); }
    if (tipo === 'alegria') { const c = '#ffe07a'; P(0, 0, c); P(-1, 1, c); P(0, 1, '#fff8d0'); P(1, 1, c); P(0, 2, c); }
  }

  /** Señal de la fase 3B: «!» que parpadea (intervenir) o un rombo del color de la categoría. */
  function iconoSenal(g, senal, sx, y) {
    const by = y + Math.round(Math.sin(tiempo * 5) * 1);
    if (senal.tipo === 'pendiente') {
      if (Math.floor(tiempo * 4) % 2 && senal.t < 3) return;
      g.fillStyle = CONTORNO;
      g.fillRect(sx - 2, by - 1, 5, 9);
      g.fillStyle = '#ffd84a';
      g.fillRect(sx - 1, by, 3, 4);
      g.fillRect(sx - 1, by + 5, 3, 2);
      return;
    }
    const cat = DatosVida.CATEGORIAS[senal.tipo];
    if (!cat || !cat.color) return;
    g.fillStyle = CONTORNO;
    g.fillRect(sx - 3, by, 7, 3);
    g.fillRect(sx - 2, by - 1, 5, 5);
    g.fillRect(sx - 1, by - 2, 3, 7);
    g.fillStyle = cat.color;
    g.fillRect(sx - 2, by + 1, 5, 1);
    g.fillRect(sx - 1, by, 3, 3);
    g.fillRect(sx, by - 1, 1, 5);
  }

  function dibujarPersonaje(g, h, cx, cy) {
    const st = Mente.estado(h.id);
    const u = posicion(h);
    const sx = Math.round(u.x - cx), sy = Math.round(u.y - cy);
    if (fueraDePantalla(g, sx, sy)) return;

    // Hacia dónde mira: hacia donde camina; si no, al jugador si está cerca;
    // si no, de vez en cuando mira a los lados
    let dir = h.dirMov || h.def.dir || 'abajo';
    const dx = jugador.x - u.x, dy = jugador.y - u.y;
    if (!h.dirMov) {
      if (Math.hypot(dx, dy) < RADIO_MIRAR) {
        dir = Jugador.direccionHacia(dx, dy);
      } else {
        const ciclo = (tiempo + h.fase) % 7;
        if (ciclo > 5.6) dir = ciclo > 6.3 ? 'izquierda' : 'derecha';
      }
    }

    const pose = (typeof Escenas !== 'undefined' ? Escenas.pose(h.id) : null) || (typeof VidaAmbiental !== 'undefined' && !h.ruta.length ? VidaAmbiental.pose(h.id) : null);
    // Fase 9C: ropa oscura si está de luto
    const ap = (typeof VidaAmbiental !== 'undefined' && VidaAmbiental.apariencia(h)) || h.apariencia;
    if (pose && pose.dir) dir = pose.dir;
    g.globalAlpha = h.alfa;
    g.fillStyle = 'rgba(10, 20, 15, 0.32)';
    g.beginPath();
    // La sombra acompaña a quien se aparta (fase 9A)
    g.ellipse(sx + Math.round((pose && pose.ox) || 0), sy + Math.round((pose && pose.oy) || 0), 6, 2.5, 0, 0, Util.TAU);
    g.fill();
    g.globalAlpha = 1;
    if (pose || h.alfa < 1) Escenas.dibujarCuerpo(g, ap, dir, pose && !h.ruta.length && pose.frame ? pose.frame : h.frame, sx, sy, pose, h.alfa);
    else Jugador.dibujarEn(g, ap, dir, h.frame, sx, sy);
    // Fase 9C: la herramienta de su oficio (o lo que lleve en la mano)
    if (typeof VidaAmbiental !== 'undefined' && !(pose && pose.enEscena)) VidaAmbiental.dibujarMano(g, h.id, sx, sy, dir, h.alfa);
    if (h.alfa < 1 || (pose && pose.enEscena)) { if (resaltado === h.id) flecha(g, sx, sy - 37); return; }

    if (h.senal) iconoSenal(g, h.senal, sx, sy - 36);
    else if (Acciones.dormido(h.id)) iconoSueno(g, sx, sy - 34);
    else iconoAnimo(g, st, sx, sy - 31);
    if (resaltado === h.id) flecha(g, sx, sy - (h.senal ? 42 : 37));
  }

  /** Fase 4: un cuerpo escondido no se ve ni se puede pulsar. */
  function oculto(id) {
    const c = Justicia.cuerpo(id);
    return !!c && c.estado === 'oculto';
  }

  /** Fase 4: una «z» sobre quien duerme. */
  function iconoSueno(g, sx, y) {
    const by = y + Math.round(Math.sin(tiempo * 2 + sx) * 1);
    g.fillStyle = CONTORNO;
    g.fillRect(sx - 3, by - 1, 6, 7);
    g.fillStyle = '#cfd6ff';
    g.fillRect(sx - 2, by, 4, 1);
    g.fillRect(sx, by + 1, 1, 1);
    g.fillRect(sx - 1, by + 2, 1, 2);
    g.fillRect(sx - 2, by + 4, 4, 1);
  }

  function dibujarRestos(g, h, cx, cy) {
    const u = ubicacion(h);
    const sx = Math.round(u.x - cx), sy = Math.round(u.y - cy);
    if (fueraDePantalla(g, sx, sy)) return;
    const P = (x, y, w, hh, c) => { g.fillStyle = c; g.fillRect(x, y, w, hh); };

    // Fase 4: cuerpo sin enterrar, cubierto con su propia capa
    const c = Justicia.cuerpo(h.id);
    if (c && c.estado === 'expuesto') {
      P(sx - 9, sy - 6, 19, 7, CONTORNO);
      P(sx - 8, sy - 5, 17, 5, h.def.color);
      P(sx - 8, sy - 5, 17, 1, Util.ajustar(h.def.color, 0.2));
      P(sx - 8, sy - 1, 17, 1, Util.ajustar(h.def.color, -0.3));
      if (resaltado === h.id) flecha(g, sx, sy - 12);
      return;
    }

    // Montículo de tierra removida
    P(sx - 6, sy - 3, 13, 4, CONTORNO);
    P(sx - 5, sy - 4, 11, 1, CONTORNO);
    P(sx - 5, sy - 3, 11, 3, '#5a4632');
    P(sx - 4, sy - 4, 9, 1, '#7a6247');
    P(sx - 2, sy - 2, 1, 1, '#47382a'); P(sx + 2, sy - 1, 1, 1, '#47382a');
    // Cruz de palos
    P(sx - 1, sy - 13, 3, 10, CONTORNO);
    P(sx - 3, sy - 11, 7, 3, CONTORNO);
    P(sx, sy - 12, 1, 9, '#6b4a2f');
    P(sx - 2, sy - 10, 5, 1, '#6b4a2f');
    // Una flor blanca
    P(sx + 4, sy - 5, 1, 1, '#f4f0e6'); P(sx + 3, sy - 4, 1, 1, '#f4f0e6'); P(sx + 5, sy - 4, 1, 1, '#f4f0e6');
    P(sx + 4, sy - 4, 1, 1, '#f2d36b');

    if (resaltado === h.id) flecha(g, sx, sy - 19);
  }

  return {
    preparar,
    actualizar,
    resaltar,
    retener,
    desplazar,
    senalar,
    estadisticas,
    personajeEn,
    dondeEsta,
    destinoPara,
    cercaDe,
    entidades,
    /** (Fase 9B) Su aspecto, para dibujarle dentro de los edificios. */
    apariencia: (id) => { const h = porId(id); return h ? h.apariencia : null; },
    /** ¿Se le ve ahora (no está dentro de casa)? */
    visible: (id) => { const h = porId(id); return !!h && h.alfa > 0.5 && (Mente.estado(id) || {}).estado === 'vivo'; },
  };
})();
