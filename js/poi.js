'use strict';
/* =====================================================================
 * poi.js — Puntos de interés del mapa: marcadores con brillo que, al
 * hacer click y llegar, disparan un evento (lo gestiona flow.js).
 *
 * Cada punto es una pequeña pila de piedras con un cristal flotante del
 * color de su zona, dibujado desde código (pixel art). Se integra en
 * el mundo como una "entidad" más ({ y, dibujar }), así que se ordena
 * por profundidad junto a árboles y personaje. Además aporta "luces"
 * que Mundo pinta encima de la oscuridad nocturna.
 *
 * Un punto ya visitado hoy se apaga (cristal gris) hasta el día siguiente.
 * ===================================================================== */

const PuntosInteres = (() => {
  const RADIO_CLICK = 16;     // distancia (px del mundo) para acertar al marcador
  const RADIO_LLEGADA = 24;   // distancia para considerar que se ha llegado
  const ALTURA_CRISTAL = 18;  // altura del cristal sobre la base
  const ANCHOS_CRISTAL = [1, 3, 5, 5, 3, 1];
  const CONTORNO = '#1a1520';
  const GRIS = '#7a7f88';

  let puntos = [];
  let tiempo = 0;
  let resaltado = null;

  /** Crea los puntos a partir de Contenido.PUNTOS_INTERES (tras Mundo.preparar). */
  function preparar() {
    puntos = Contenido.PUNTOS_INTERES.map((def, i) => {
      // Si el punto definido no es transitable, se acerca al suelo libre
      const pos = Mundo.sueloCercano(def.x, def.y);
      const punto = Object.assign({}, def, pos, {
        fase: i * 1.7,
        claro: Util.ajustar(def.color, 0.45),
        oscuro: Util.ajustar(def.color, -0.35),
        rgb: Util.hexARgb(def.color),
      });
      punto.entidad = {
        get y() { return punto.y; },
        dibujar: (g, cx, cy) => dibujarPunto(g, punto, cx, cy),
      };
      return punto;
    });
  }

  function visitadoHoy(punto) {
    const p = Estado.partida;
    return !!p && p.puntosVisitados[punto.id] === p.dia;
  }

  /** Punto de interés bajo unas coordenadas del mundo (o null). */
  function puntoEn(x, y) {
    let mejor = null, mejorD = RADIO_CLICK;
    for (const pt of puntos) {
      // El marcador es alto: se mide contra su centro visual, algo por encima de la base
      const d = Math.hypot(x - pt.x, (y - (pt.y - 9)) * 0.75);
      if (d < mejorD) { mejorD = d; mejor = pt; }
    }
    return mejor;
  }

  function cercaDe(punto, x, y) {
    return Math.hypot(x - punto.x, y - punto.y) <= RADIO_LLEGADA;
  }

  function resaltar(id) { resaltado = id; }

  function actualizar(dt) { tiempo += dt; }

  /* =================================================================
   * DIBUJO
   * ================================================================= */

  /** Cristal en forma de rombo (5×6 píxeles) con contorno y luces. */
  function cristal(g, x, y, base, claro, oscuro) {
    const n = ANCHOS_CRISTAL.length;
    g.fillStyle = CONTORNO;
    g.fillRect(x, y - 1, 1, 1);
    g.fillRect(x, y + n, 1, 1);
    ANCHOS_CRISTAL.forEach((w, i) => g.fillRect(x - (w >> 1) - 1, y + i, w + 2, 1));
    ANCHOS_CRISTAL.forEach((w, i) => {
      const x0 = x - (w >> 1);
      g.fillStyle = base; g.fillRect(x0, y + i, w, 1);
      if (w > 1) { g.fillStyle = oscuro; g.fillRect(x + 1, y + i, w >> 1, 1); }
      if (i < 3) { g.fillStyle = claro; g.fillRect(x0, y + i, 1, 1); }
    });
    g.fillStyle = '#ffffff';
    g.fillRect(x - 1, y + 2, 1, 1);
  }

  function dibujarPunto(g, pt, cx, cy) {
    const sx = Math.round(pt.x - cx), sy = Math.round(pt.y - cy);
    const apagado = visitadoHoy(pt);
    const t = tiempo + pt.fase;
    const P = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

    // Sombra
    g.fillStyle = 'rgba(10, 20, 15, 0.32)';
    g.beginPath();
    g.ellipse(sx, sy, 7, 2.5, 0, 0, Util.TAU);
    g.fill();

    // Base: tres piedras apiladas con contorno
    P(sx - 5, sy - 4, 11, 4, CONTORNO);
    P(sx - 4, sy - 7, 9, 3, CONTORNO);
    P(sx - 3, sy - 9, 7, 2, CONTORNO);
    P(sx - 4, sy - 3, 9, 2, '#5f5b66'); P(sx - 4, sy - 3, 9, 1, '#8a8592');
    P(sx - 3, sy - 6, 7, 3, '#6f6a78'); P(sx - 3, sy - 6, 7, 1, '#9b96a3');
    P(sx - 2, sy - 8, 5, 2, '#7d7886'); P(sx - 2, sy - 8, 5, 1, '#aca7b4');
    // Runa grabada en la piedra central
    P(sx - 1, sy - 5, 3, 1, apagado ? '#4d4955' : pt.color);
    P(sx, sy - 5, 1, 2, apagado ? '#4d4955' : pt.color);

    // Cristal flotante
    const bob = apagado ? 0 : Math.round(Math.sin(t * 2.2) * 1.5);
    const yc = sy - ALTURA_CRISTAL + bob;
    if (!apagado) {
      // Halo pulsante
      const [r, gg, b] = pt.rgb;
      const radio = 9 + Math.sin(t * 3) * 1.5;
      g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(sx, yc + 3, 0, sx, yc + 3, radio);
      gr.addColorStop(0, `rgba(${r}, ${gg}, ${b}, 0.45)`);
      gr.addColorStop(1, `rgba(${r}, ${gg}, ${b}, 0)`);
      g.fillStyle = gr;
      g.fillRect(sx - radio, yc + 3 - radio, radio * 2, radio * 2);
      g.globalCompositeOperation = 'source-over';
      cristal(g, sx, yc, pt.color, pt.claro, pt.oscuro);

      // Chispas que suben
      g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 4; k++) {
        const fase = (t * 0.45 + k / 4) % 1;
        const x = sx + Math.round(Math.sin(t * 1.3 + k * 2.1) * 5);
        const y = Math.round(sy - 6 - fase * 24);
        g.fillStyle = `rgba(${r}, ${gg}, ${b}, ${((1 - fase) * 0.9).toFixed(2)})`;
        g.fillRect(x, y, 1, 1);
      }
      g.globalCompositeOperation = 'source-over';
    } else {
      cristal(g, sx, yc, GRIS, '#9aa0a8', '#5b6068');
    }

    // Flecha que rebota cuando el ratón está encima
    if (resaltado === pt.id) {
      const ay = yc - 7 + Math.round(Math.sin(tiempo * 6));
      P(sx - 2, ay, 5, 1, '#fff1a8');
      P(sx - 1, ay + 1, 3, 1, '#fff1a8');
      P(sx, ay + 2, 1, 1, '#fff1a8');
    }
  }

  /** Luces que Mundo dibuja por encima de la oscuridad (se notan de noche). */
  function luces() {
    const lista = [];
    for (const pt of puntos) {
      if (visitadoHoy(pt)) continue;
      lista.push({
        x: pt.x,
        y: pt.y - ALTURA_CRISTAL + 3,
        radio: 24 + Math.sin((tiempo + pt.fase) * 3) * 3,
        rgb: pt.rgb,
      });
    }
    return lista;
  }

  return {
    preparar,
    actualizar,
    puntoEn,
    cercaDe,
    resaltar,
    visitadoHoy,
    luces,
    entidades: () => puntos.map((pt) => pt.entidad),
    get lista() { return puntos; },
  };
})();
