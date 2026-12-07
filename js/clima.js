'use strict';
/* =====================================================================
 * clima.js — Clima dinámico, viento y luz rica (fase 9C).
 *
 *  · Cada bioma tiene su tiempo en cada momento del día (lluvia, niebla,
 *    tormenta con relámpagos, nevada, ventisca, tormenta de arena, calor
 *    que ondula…). Se ELIGE CON LA SEMILLA DE LA PARTIDA, el día y el
 *    momento (no con el azar de la partida, que no se toca): la misma
 *    partida tiene siempre el mismo tiempo. Los pesos de cada clima por
 *    bioma están en DatosVidaAmbiental.CLIMA_BIOMA.
 *  · Lo que se ve se mezcla según cuánto de cada bioma hay en pantalla
 *    (Ambiente.pesos) y cambia poco a poco (ConfigMundo.clima.transicion).
 *  · Efectos reales y moderados: menos visibilidad (bordes de pantalla),
 *    se anda algo más despacio (factorVelocidad), los vecinos que pasean
 *    se ponen a cubierto (vida-ambiental.js) y algunos eventos solo
 *    salen con cierto clima (clave «clima» de events.js → engine.js).
 *  · Viento (mece árboles, hierba, banderas, ropa tendida, humo).
 *  · Luz: amanecer y atardecer con color propio, luna con fases, y de
 *    noche las estrellas y la luna se reflejan en el agua.
 *
 * Para añadir un clima: ficha en DatosVidaAmbiental.CLIMAS (sus claves
 * de efecto) y su peso en CLIMA_BIOMA. Si necesita un efecto nuevo, se
 * dibuja aquí (dibujarPantalla).
 * ===================================================================== */

const Clima = (() => {
  const C = () => ConfigMundo.clima;
  const D = () => DatosVidaAmbiental;
  const MOMENTOS = ['manana', 'tarde', 'noche'];

  const estado = {};            // bioma → { tipo, v (0..1 cuánto ha llegado) }
  let forzado = null;           // depuración: un clima para todos los biomas
  let tonoForzado = null;       // depuración: 'amanecer' | 'atardecer'
  let tiempo = 0;
  let mezcla = { viento: 0.2, visibilidad: 1, oscurece: 0, nubes: 0, gotas: 0, copos: 0, arena: 0, niebla: 0, blanco: 0, ocre: 0, calor: 1, polvo: 0, rayos: 0 };
  let destello = 0, rayo = null, relojRayo = 4;
  let momentoPrevio = null, segMomento = 999;
  let ancho = 400, alto = 225;
  const gotas = [], copos = [], granos = [], salpicaduras = [];
  const nieblas = [];
  const estrellas = [];
  let manchaNube = null, manchaNiebla = null;
  const rng = Util.crearRNG(7331);   // solo para el dibujo (no toca la partida)
  const coste = { ms: 0 };

  /* =================================================================
   * QUÉ TIEMPO HACE (determinista con la semilla)
   * ================================================================= */
  function elegir(pesos, r) {
    let total = 0;
    for (const k in pesos) total += pesos[k];
    let x = r() * total;
    for (const k in pesos) { x -= pesos[k]; if (x <= 0) return k; }
    return Object.keys(pesos)[0];
  }

  /** Clima de un bioma un día y momento concretos (misma semilla → mismo clima). */
  function tipoPara(bioma, dia, iMomento) {
    const p = Estado.partida;
    if (!p) return 'despejado';
    const pesos = D().CLIMA_BIOMA[bioma] || { despejado: 1 };
    const ib = Math.max(0, DatosBiomas.ORDEN.indexOf(bioma));
    const semilla = ((p.semilla >>> 0) ^ Math.imul(dia + 31, 2654435761) ^ Math.imul(ib + 7, 40503)) >>> 0;
    const r = Util.crearRNG(semilla);
    let tipo = elegir(pesos, r);
    for (let k = 1; k <= iMomento; k++) if (r() < C().cambio) tipo = elegir(pesos, r);
    const def = D().CLIMAS[tipo];
    if (!def || (iMomento === 2 && def.noche === false)) tipo = 'despejado';
    return tipo;
  }

  /** Clima que hace ahora en un bioma. */
  function actual(bioma) {
    if (forzado) return forzado;
    const p = Estado.partida;
    if (!p) return 'despejado';
    return tipoPara(bioma, p.dia, Math.max(0, MOMENTOS.indexOf(p.momento)));
  }

  function defDe(tipo) { return D().CLIMAS[tipo] || D().CLIMAS.despejado; }

  /** Valor de una clave de efecto en un punto del mundo (con la transición). */
  function efectoEn(x, y, clave, neutro = 0) {
    if (!Mundo.generado) return neutro;
    const b = Mundo.biomaEn(x, y);
    const e = estado[b];
    const tipo = e ? e.tipo : actual(b);
    const v = e ? e.v : 1;
    const d = defDe(tipo)[clave];
    if (d === undefined) return neutro;
    if (typeof d === 'boolean') return d && v > 0.5;
    return Util.lerp(neutro, d, v);
  }

  /* =================================================================
   * PREPARAR
   * ================================================================= */
  function mancha(w, h, color) {
    const lz = Util.crearLienzo(w, h);
    const g = lz.getContext('2d');
    const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    gr.addColorStop(0, color);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.setTransform(1, 0, 0, h / w, 0, 0);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, w);
    return lz;
  }

  function redimensionar(w, h) {
    ancho = w; alto = h;
    if (!manchaNube) {
      manchaNube = mancha(160, 84, 'rgba(18, 26, 38, 1)');
      manchaNiebla = mancha(120, 56, 'rgba(255, 255, 255, 1)');
    }
    gotas.length = 0; copos.length = 0; granos.length = 0; nieblas.length = 0; estrellas.length = 0;
    for (let i = 0; i < 300; i++) gotas.push({ x: rng() * (w + 80) - 40, y: rng() * h, l: 3 + Math.floor(rng() * 3), v: 230 + rng() * 90, suelo: h * (0.2 + rng() * 0.8) });
    for (let i = 0; i < 320; i++) copos.push({ x: rng() * w, y: rng() * h, v: 16 + rng() * 26, f: rng() * Util.TAU, t: rng() < 0.3 ? 2 : 1 });
    for (let i = 0; i < 220; i++) granos.push({ x: rng() * w, y: rng() * h, v: 170 + rng() * 140, l: 2 + Math.floor(rng() * 4), c: rng() < 0.5 ? '#e0c088' : '#c9a46a' });
    for (let i = 0; i < 9; i++) nieblas.push({ x: rng() * w, y: rng() * h, z: 0.4 + rng() * 0.4, e: 1.6 + rng() * 1.6, f: rng() * Util.TAU });
    for (let i = 0; i < 70; i++) estrellas.push({ x: Math.floor(rng() * w), y: Math.floor(rng() * h), f: rng() * Util.TAU, b: 0.4 + rng() * 0.6 });
  }

  /* =================================================================
   * ACTUALIZAR (cada fotograma)
   * ================================================================= */
  function actualizar(dt, info = {}) {
    const t0 = performance.now();
    tiempo += dt;
    const p = Estado.partida;
    if (!p) return;
    if (p.momento !== momentoPrevio) { momentoPrevio = p.momento; segMomento = tonoForzado === 'atardecer' ? C().atardecerSeg : 0; }
    segMomento += dt;

    // Cada bioma camina hacia su clima de ahora
    const k = dt / Math.max(0.2, C().transicion);
    for (const b of DatosBiomas.ORDEN) {
      const obj = actual(b);
      const e = estado[b] || (estado[b] = { tipo: obj, v: 1 });
      if (e.tipo !== obj) { e.v -= k * 1.5; if (e.v <= 0) { e.tipo = obj; e.v = 0; } }
      else if (e.v < 1) e.v = Math.min(1, e.v + k);
    }

    // Mezcla según lo que se ve
    const pesos = Ambiente.pesos();
    const m = { viento: 0, visibilidad: 0, oscurece: 0, nubes: 0, gotas: 0, copos: 0, arena: 0, niebla: 0, blanco: 0, ocre: 0, calor: 0, polvo: 0, rayos: 0 };
    let total = 0;
    for (const b of DatosBiomas.ORDEN) {
      const w = pesos[b] || 0;
      if (w <= 0) continue;
      total += w;
      const e = estado[b], d = defDe(e.tipo), v = e.v;
      m.viento += w * Util.lerp(0.2, d.viento != null ? d.viento : 0.2, v);
      m.visibilidad += w * Util.lerp(1, d.visibilidad != null ? d.visibilidad : 1, v);
      m.calor += w * Util.lerp(1, d.calor != null ? d.calor : 1, v);
      for (const c of ['oscurece', 'nubes', 'gotas', 'copos', 'arena', 'niebla', 'blanco', 'ocre', 'polvo']) m[c] += w * (d[c] || 0) * v;
      if (d.rayos) m.rayos += w * v;
    }
    if (total > 0) for (const c in m) m[c] /= total;
    else { m.viento = 0.2; m.visibilidad = 1; m.calor = 1; }
    // Ráfagas: el viento sube y baja
    m.viento = Util.limitar(m.viento * (0.85 + 0.25 * Math.sin(tiempo * 0.7) + 0.1 * Math.sin(tiempo * 2.3)), 0, 1.2);
    mezcla = m;

    // Partículas en pantalla
    const pres = presupuesto();
    const dcx = info.dcx || 0, dcy = info.dcy || 0;
    const W = ancho, H = alto;
    const nG = Math.min(gotas.length, Math.round(150 * m.gotas * pres.particulas));
    const vx = m.viento * 70;
    for (let i = 0; i < nG; i++) {
      const g = gotas[i];
      g.x += vx * dt - dcx; g.y += g.v * dt - dcy;
      if (g.y >= g.suelo) {
        if (salpicaduras.length < 60 * pres.particulas) salpicaduras.push({ x: g.x, y: g.suelo, t: 0 });
        g.y = -6 - rng() * 30; g.x = rng() * (W + 80) - 40 - vx * 0.4; g.suelo = H * (0.15 + rng() * 0.85);
      }
      if (g.x > W + 40) g.x -= W + 80; else if (g.x < -40) g.x += W + 80;
    }
    for (let i = salpicaduras.length - 1; i >= 0; i--) {
      const s = salpicaduras[i];
      s.t += dt; s.x -= dcx; s.y -= dcy;
      if (s.t > 0.22) salpicaduras.splice(i, 1);
    }
    const nC = Math.min(copos.length, Math.round(110 * m.copos * pres.particulas));
    const vxC = 10 + m.viento * (m.blanco > 0.05 ? 190 : 40);
    for (let i = 0; i < nC; i++) {
      const c = copos[i];
      c.x += (vxC + Math.sin(tiempo * 1.4 + c.f) * 9) * dt - dcx;
      c.y += c.v * (1 + m.blanco * 2) * dt - dcy;
      if (c.y > H + 4) { c.y = -4; c.x = rng() * W; }
      if (c.y < -6) c.y = H + 2;
      if (c.x > W + 4) c.x -= W + 8; else if (c.x < -4) c.x += W + 8;
    }
    const nA = Math.min(granos.length, Math.round(170 * Math.max(m.arena, m.polvo * 0.35) * pres.particulas));
    for (let i = 0; i < nA; i++) {
      const a = granos[i];
      a.x += a.v * (0.4 + m.viento * 0.8) * dt - dcx; a.y += Math.sin(tiempo * 3 + i) * 6 * dt - dcy;
      if (a.x > W + 6) { a.x = -6; a.y = rng() * H; }
      if (a.x < -8) a.x = W + 4;
      if (a.y > H + 4) a.y = -2; else if (a.y < -4) a.y = H + 2;
    }
    for (const n of nieblas) {
      n.x += (6 + m.viento * 30) * n.z * dt - dcx * n.z;
      n.y += Math.sin(tiempo * 0.2 + n.f) * 2 * dt - dcy * n.z;
      if (n.x > W + 160) n.x -= W + 320; else if (n.x < -160) n.x += W + 320;
      if (n.y > H + 70) n.y -= H + 140; else if (n.y < -70) n.y += H + 140;
    }
    // Relámpagos
    if (destello > 0) destello = Math.max(0, destello - dt * 3.5);
    if (rayo && (rayo.t -= dt) <= 0) rayo = null;
    if (m.rayos > 0.25) {
      relojRayo -= dt;
      if (relojRayo <= 0) {
        const [a, b] = C().relampagoCada;
        relojRayo = a + rng() * (b - a);
        destello = 0.6 + 0.4 * m.rayos;
        const puntos = [];
        let x = rng() * W, y = -4;
        const fin = H * (0.35 + rng() * 0.4);
        while (y < fin) { puntos.push([Math.round(x), Math.round(y)]); x += (rng() - 0.5) * 14; y += 6 + rng() * 10; }
        rayo = { puntos, t: 0.2 };
      }
    }
    coste.ms = coste.ms * 0.9 + (performance.now() - t0) * 0.1;
  }

  function presupuesto() {
    const q = typeof VidaAmbiental !== 'undefined' ? VidaAmbiental.calidad() : 'completo';
    return q === 'minimo' ? { particulas: 0.35, nubes: false } : q === 'medio' ? { particulas: 0.65, nubes: false } : { particulas: 1, nubes: true };
  }

  /* =================================================================
   * DIBUJAR
   * ================================================================= */
  /** Sombras de nubes que cruzan el suelo (antes de la luz del día). */
  function dibujarSombras(g, cx, cy, W, H) {
    const n = mezcla.nubes;
    if (n < 0.05 || !presupuesto().nubes) return;
    g.globalAlpha = Math.min(0.32, 0.18 * n);
    const periodoX = 1100, periodoY = 760;
    const desp = tiempo * (8 + mezcla.viento * 26);
    for (let i = 0; i < 7; i++) {
      const bx = i * 397 + desp * (0.8 + (i % 3) * 0.15), by = i * 271;
      let x = ((bx - cx) % periodoX + periodoX) % periodoX - 180;
      let y = ((by - cy) % periodoY + periodoY) % periodoY - 120;
      const e = 1.4 + (i % 3) * 0.5;
      for (let ox = x; ox < W + 10; ox += periodoX) for (let oy = y; oy < H + 10; oy += periodoY) {
        g.drawImage(manchaNube, Math.round(ox), Math.round(oy), Math.round(160 * e), Math.round(84 * e));
      }
    }
    g.globalAlpha = 1;
  }

  /** Cielo cubierto, amanecer y atardecer (después de la luz de cada momento). */
  function dibujarCielo(g, W, H, luz) {
    const m = mezcla;
    if (m.oscurece > 0.01) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `rgba(92, 104, 128, ${Math.min(0.75, m.oscurece * 1.4).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    const cubierto = 1 - Util.limitar(m.oscurece * 2, 0, 0.7);
    const am = amanecer() * cubierto * (1 - luz.noche);
    if (am > 0.01) {
      g.globalCompositeOperation = 'soft-light';
      g.fillStyle = `rgba(255, 130, 150, ${(0.42 * am).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, `rgba(255, 170, 120, ${(0.16 * am).toFixed(3)})`);
      gr.addColorStop(1, 'rgba(255, 170, 120, 0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    const at = atardecer() * cubierto * (1 - luz.noche);
    if (at > 0.01) {
      g.globalCompositeOperation = 'soft-light';
      g.fillStyle = `rgba(255, 96, 40, ${(0.38 * at).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'multiply';
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, `rgba(150, 100, 170, ${(0.3 * at).toFixed(3)})`);
      gr.addColorStop(1, 'rgba(255, 255, 255, 0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
  }

  /** Estrellas y luna reflejadas en el agua (de noche y con el cielo despejado). */
  function dibujarReflejos(g, cx, cy, W, H, noche) {
    const despejado = 1 - Util.limitar(mezcla.oscurece * 3 + mezcla.niebla + mezcla.gotas, 0, 1);
    const a = noche * despejado;
    if (a < 0.05) return;
    const AGUA = Mundo.T.AGUA, HIELO = Mundo.T.HIELO;
    for (const s of estrellas) {
      const t = Mundo.tipoEnPixel(cx + s.x, cy + s.y);
      if (t !== AGUA && t !== HIELO) continue;
      const brillo = (0.5 + 0.5 * Math.sin(tiempo * 2.2 + s.f)) * s.b * a;
      if (brillo < 0.08) continue;
      g.fillStyle = `rgba(240, 246, 255, ${brillo.toFixed(2)})`;
      g.fillRect(s.x, s.y, 1, 1);
      if (s.b > 0.85 && brillo > 0.5) { g.fillStyle = `rgba(200, 220, 255, ${(brillo * 0.4).toFixed(2)})`; g.fillRect(s.x - 1, s.y, 3, 1); }
    }
    // La luna: siempre en el mismo sitio de la pantalla (está muy lejos), según su fase
    const l = luna();
    if (l < 0.08) return;
    const mx = Math.round(W * 0.72), my = Math.round(H * 0.3), r = 5;
    for (let dy = -r - 1; dy <= r + 1; dy++) {
      const ond = Math.round(Math.sin(tiempo * 2 + dy * 0.9) * 1.2);
      for (let dx = -r - 2; dx <= r + 2; dx++) {
        const d = Math.hypot(dx, dy * 1.4);
        if (d > r) continue;
        const t = Mundo.tipoEnPixel(cx + mx + dx, cy + my + dy);
        if (t !== AGUA && t !== HIELO) continue;
        // La parte en sombra de la luna (fase): se recorta por un lado
        if (dx > r * (2 * l - 1) + 0.5) continue;
        g.fillStyle = `rgba(245, 248, 225, ${(a * (0.55 - d * 0.06)).toFixed(2)})`;
        g.fillRect(mx + dx + ond, my + dy, 1, 1);
      }
    }
  }

  /** Lluvia, nieve, arena, niebla, visibilidad y relámpagos (en pantalla, sobre la luz). */
  function dibujarPantalla(g, W, H, noche) {
    const t0 = performance.now();
    const m = mezcla, pres = presupuesto();
    const oscuro = 1 - 0.55 * noche;
    // Niebla y velos de arena (manchas que se deslizan)
    const velo = m.niebla + m.ocre * 0.8;
    if (velo > 0.03) {
      const colorN = m.ocre > m.niebla ? [214, 172, 104] : [222, 228, 232];
      g.globalAlpha = Math.min(0.75, velo * 0.55) * (0.6 + 0.4 * oscuro);
      const tenida = tenir(manchaNiebla, colorN);
      for (const n of nieblas) {
        const w = 120 * n.e * 1.6, h = 56 * n.e * 1.6;
        g.drawImage(tenida, Math.round(n.x - w / 2), Math.round(n.y - h / 2), w, h);
      }
      g.globalAlpha = 1;
      g.fillStyle = `rgba(${colorN[0]}, ${colorN[1]}, ${colorN[2]}, ${Math.min(0.42, velo * 0.3 * oscuro).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    if (m.blanco > 0.02) {
      g.fillStyle = `rgba(236, 242, 248, ${Math.min(0.4, m.blanco * oscuro).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    // Lluvia
    const nG = Math.min(gotas.length, Math.round(150 * m.gotas * pres.particulas));
    if (nG) {
      g.fillStyle = `rgba(170, 196, 230, ${(0.55 * (0.7 + 0.3 * oscuro)).toFixed(2)})`;
      const incl = m.viento > 0.6 ? 1 : 0;
      for (let i = 0; i < nG; i++) {
        const p = gotas[i];
        const x = Math.round(p.x), y = Math.round(p.y);
        g.fillRect(x, y, 1, p.l);
        if (incl) g.fillRect(x + 1, y + p.l - 1, 1, 1);
      }
      g.fillStyle = 'rgba(200, 220, 245, 0.5)';
      for (const s of salpicaduras) {
        const r = s.t < 0.11 ? 1 : 2;
        g.fillRect(Math.round(s.x) - r, Math.round(s.y), 1, 1);
        g.fillRect(Math.round(s.x) + r, Math.round(s.y), 1, 1);
        if (r === 1) g.fillRect(Math.round(s.x), Math.round(s.y) - 1, 1, 1);
      }
    }
    // Nieve
    const nC = Math.min(copos.length, Math.round(110 * m.copos * pres.particulas));
    if (nC) {
      g.fillStyle = `rgba(250, 252, 255, ${(0.8 - 0.3 * noche).toFixed(2)})`;
      for (let i = 0; i < nC; i++) { const c = copos[i]; g.fillRect(Math.round(c.x), Math.round(c.y), c.t, c.t); }
    }
    // Arena y polvo
    const nA = Math.min(granos.length, Math.round(170 * Math.max(m.arena, m.polvo * 0.35) * pres.particulas));
    if (nA) {
      g.globalAlpha = 0.75 * (0.6 + 0.4 * oscuro);
      for (let i = 0; i < nA; i++) { const a = granos[i]; g.fillStyle = a.c; g.fillRect(Math.round(a.x), Math.round(a.y), a.l, 1); }
      g.globalAlpha = 1;
    }
    // Poca visibilidad: los bordes se cierran
    if (m.visibilidad < 0.97) {
      const c = m.ocre > 0.05 ? '150, 110, 60' : m.blanco > 0.05 || m.niebla > 0.1 ? '200, 206, 214' : '30, 36, 48';
      const v = Util.limitar(1 - m.visibilidad, 0, 0.7);
      const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * (0.5 - v * 0.35), W / 2, H / 2, Math.max(W, H) * 0.7);
      gr.addColorStop(0, `rgba(${c}, 0)`);
      gr.addColorStop(1, `rgba(${c}, ${Math.min(0.85, v * 1.3 * (0.5 + 0.5 * oscuro)).toFixed(3)})`);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }
    // Relámpago
    if (rayo) {
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgba(220, 232, 255, 0.9)';
      for (let i = 0; i < rayo.puntos.length - 1; i++) {
        const [x0, y0] = rayo.puntos[i], [x1, y1] = rayo.puntos[i + 1];
        const pasos = Math.max(1, Math.abs(y1 - y0));
        for (let s = 0; s <= pasos; s++) g.fillRect(Math.round(x0 + (x1 - x0) * s / pasos), Math.round(y0 + (y1 - y0) * s / pasos), 1, 1);
      }
      g.globalCompositeOperation = 'source-over';
    }
    if (destello > 0.01) {
      g.fillStyle = `rgba(235, 242, 255, ${(destello * 0.45).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    coste.ms = coste.ms * 0.95 + (performance.now() - t0) * 0.05;
  }

  const tenidas = new Map();
  function tenir(lz, [r, gg, b]) {
    const k = `${r},${gg},${b}`;
    let t = tenidas.get(k);
    if (!t) {
      t = Util.crearLienzo(lz.width, lz.height);
      const c = t.getContext('2d');
      c.drawImage(lz, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = `rgb(${r}, ${gg}, ${b})`;
      c.fillRect(0, 0, t.width, t.height);
      tenidas.set(k, t);
    }
    return t;
  }

  /* =================================================================
   * CONSULTAS
   * ================================================================= */
  /** 0..1: cuánto queda del amanecer (los primeros segundos de la mañana). */
  function amanecer() {
    if (tonoForzado === 'amanecer') return 1;
    const p = Estado.partida;
    if (!p || p.momento !== 'manana') return 0;
    return Util.limitar(1 - segMomento / C().amanecerSeg, 0, 1);
  }
  /** 0..1: cuánto se ha teñido la tarde de atardecer. */
  function atardecer() {
    if (tonoForzado === 'atardecer') return 1;
    const p = Estado.partida;
    if (!p || p.momento !== 'tarde') return 0;
    return Util.limitar(segMomento / C().atardecerSeg, 0, 1) * 0.85;
  }
  /** 0..1: cuánto se ve la luna (0 = luna nueva, 1 = llena). */
  function luna() {
    const p = Estado.partida;
    if (!p) return 0.5;
    const n = C().lunaDias;
    return 0.5 - 0.5 * Math.cos(((p.dia % n) / n) * Util.TAU);
  }

  /** Multiplica la velocidad al andar en un punto (jugador y vecinos). */
  function factorVelocidad(x, y) {
    if (!C().efectoVelocidad) return 1;
    return efectoEn(x, y, 'velocidad', 1);
  }

  return {
    redimensionar, actualizar, dibujarSombras, dibujarCielo, dibujarReflejos, dibujarPantalla,
    actual, tipoPara, factorVelocidad, luna, amanecer, atardecer,
    /** Nombre de un clima («Tormenta de arena»). */
    nombre: (tipo) => defDe(tipo).nombre,
    /** ¿Hace ahora alguno de estos climas en esa zona? (eventos con clave «clima») */
    permite: (lista, zona) => !lista || !lista.length || lista.includes(actual(zona || (typeof Viaje !== 'undefined' ? Viaje.zonaActual() : 'bosque'))),
    /** ¿Los vecinos buscan cobijo / se tapan la cabeza en ese punto? */
    refugio: (x, y) => !!efectoEn(x, y, 'refugio', false),
    capucha: (x, y) => !!efectoEn(x, y, 'capucha', false),
    /** Viento 0..1 (con ráfagas) y su oscilación en un punto (árboles, hierba, banderas). */
    get viento() { return mezcla.viento; },
    mecer: (x, fase = 0) => Math.sin(tiempo * (1.1 + mezcla.viento * 1.6) + x * 0.013 + fase) * (0.25 + mezcla.viento) + mezcla.viento * 0.35,
    get calor() { return mezcla.calor; },
    get mezcla() { return Object.assign({}, mezcla); },
    get tiempo() { return tiempo; },
    /** Depuración */
    forzar(tipo) { forzado = tipo && D().CLIMAS[tipo] ? tipo : null; for (const b in estado) if (forzado) estado[b].v = Math.min(estado[b].v, 0.99); return forzado; },
    forzarTono(t) { tonoForzado = t === 'amanecer' || t === 'atardecer' ? t : null; segMomento = t === 'atardecer' ? C().atardecerSeg : 0; return tonoForzado; },
    get forzado() { return forzado; },
    tabla() {
      const p = Estado.partida;
      return DatosBiomas.ORDEN.map((b) => ({
        bioma: b, ahora: actual(b), visible: estado[b] ? `${estado[b].tipo} (${Math.round(estado[b].v * 100)} %)` : '—',
        manana: p ? tipoPara(b, p.dia, 0) : '', tarde: p ? tipoPara(b, p.dia, 1) : '', noche: p ? tipoPara(b, p.dia, 2) : '',
        velocidad: defDe(actual(b)).velocidad || 1,
      }));
    },
    estadisticas: () => ({ ms: +coste.ms.toFixed(3), viento: +mezcla.viento.toFixed(2), visibilidad: +mezcla.visibilidad.toFixed(2), luna: +luna().toFixed(2) }),
  };
})();
