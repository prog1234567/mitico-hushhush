'use strict';
/* =====================================================================
 * ambiente.js — Efectos de ambiente de cada bioma (fase 5).
 *
 *   Bosque    polen y luciérnagas; al despertar: más luciérnagas,
 *             chispas mágicas y niebla verde azulada
 *   Pueblo    polen, humo de las chimeneas (y hojas, desde world.js)
 *   Desierto  polvo arrastrado por el viento y aire que ondula de calor
 *   Montaña   nieve que cae y aliento helado del personaje
 *   Ruinas    niebla baja y polvo gris
 *
 * El ambiente se mezcla según cuánto de cada bioma se ve en pantalla
 * (Mundo calcula esos pesos) y cambia poco a poco al cruzar una frontera.
 * La luz del día (mañana, tarde, noche) la sigue poniendo world.js por
 * encima de todo esto, así que funciona igual en todos los biomas.
 *
 * Para añadir el ambiente de un bioma nuevo: añade su entrada en MEZCLA
 * (qué motas salen y en qué proporción) y, si quieres, su niebla en NIEBLA.
 * ===================================================================== */

const Ambiente = (() => {
  const C = () => ConfigMundo.ambiente;

  /* Qué motas salen en cada bioma (proporciones) */
  const MEZCLA = {
    bosque: { polen: 0.7, luciernaga: 0.3 },
    pueblo: { polen: 0.85, luciernaga: 0.15 },
    desierto: { polvo: 1 },
    montana: { nieve: 1 },
    ruinas: { ceniza: 0.8, luciernaga: 0.2 },
  };
  /* Niebla de cada bioma: color [r, g, b] y opacidad máxima */
  const NIEBLA = {
    ruinas: { rgb: [190, 196, 200], alfa: 0.16 },
    montana: { rgb: [230, 240, 250], alfa: 0.08 },
  };
  const NIEBLA_MAGICA = { rgb: [120, 230, 200], alfa: 0.12 };

  let pesos = {};               // bioma → 0..1 (suavizado)
  let despertar = 0;            // 0..1
  let nocheVista = 0;           // (fase 9C) cuánto de noche se vio en el último fotograma
  let pesoBosque = 0;
  let tiempo = 0;
  const motas = [];
  const nieblas = [];
  const particulas = [];        // humo y aliento (en coordenadas del mundo)
  const rng = Util.crearRNG(4242);
  let relojAliento = 0;
  const relojHumo = new Map();
  let manchaNiebla = null;      // sprite suave para la niebla
  let ancho = 400, alto = 225;

  function preparar() {
    pesos = {};
    for (const id of DatosBiomas.ORDEN) pesos[id] = 0;
    pesos.bosque = 1;
    // Sprite de una mancha de niebla (degradado radial aplastado)
    manchaNiebla = Util.crearLienzo(96, 40);
    const g = manchaNiebla.getContext('2d');
    const gr = g.createRadialGradient(48, 20, 2, 48, 20, 46);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.setTransform(1, 0, 0, 0.42, 0, 11.6);
    g.fillStyle = gr;
    g.fillRect(0, 0, 96, 96);
  }

  function redimensionar(w, h) {
    ancho = w; alto = h;
    motas.length = 0;
    const max = Math.round(C().motas * (1 + ConfigMundo.despertar.luciernagas));
    for (let k = 0; k < max; k++) motas.push(nuevaMota(rng() * w, rng() * h));
    nieblas.length = 0;
    for (let k = 0; k < 7; k++) nieblas.push({ x: rng() * w, y: rng() * h, z: 0.3 + rng() * 0.3, vx: 2 + rng() * 4, fase: rng() * Util.TAU, escala: 1.4 + rng() * 1.4 });
  }

  /** Elige el tipo de una mota según los pesos de los biomas que se ven. */
  function tipoAlAzar() {
    let r = rng();
    for (const id in MEZCLA) {
      const p = pesos[id] || 0;
      if (p <= 0) continue;
      for (const tipo in MEZCLA[id]) {
        r -= p * MEZCLA[id][tipo];
        if (r <= 0) return tipo;
      }
    }
    return 'polen';
  }

  function nuevaMota(x, y) {
    const m = { x, y, z: 0.6 + rng() * 0.6, fase: rng() * Util.TAU, tipo: 'polen', vx: 0, vy: 0 };
    reasignar(m);
    return m;
  }

  function reasignar(m) {
    m.tipo = tipoAlAzar();
    // El bosque despierto añade luciérnagas y chispas mágicas
    if (m.tipo === 'polen' && pesoBosque > 0.3 && rng() < despertar * 0.75) m.tipo = rng() < 0.5 ? 'luciernaga' : 'magia';
    // Fase 9C: de noche, en el bosque y el pueblo, el polen deja paso a las luciérnagas
    else if (m.tipo === 'polen' && nocheVista > 0.5 && (pesoBosque > 0.3 || (pesos.pueblo || 0) > 0.3) && rng() < 0.45) m.tipo = 'luciernaga';
    switch (m.tipo) {
      case 'nieve': m.vx = (rng() - 0.5) * 6; m.vy = 10 + rng() * 14; break;
      case 'polvo': m.vx = (22 + rng() * 26) * (0.6 + (typeof Clima !== 'undefined' ? Clima.viento : 0.3)); m.vy = (rng() - 0.5) * 4; break;
      case 'ceniza': m.vx = 3 + rng() * 5; m.vy = 1 + rng() * 2; break;
      case 'magia': m.vx = (rng() - 0.5) * 3; m.vy = -3 - rng() * 4; break;
      default: m.vx = (rng() - 0.5) * 4; m.vy = -1 - rng() * 3;
    }
  }

  /** Cuántas motas se ven ahora (más con el bosque despierto). */
  function motasActivas() {
    return Math.min(motas.length, Math.round(C().motas * (1 + ConfigMundo.despertar.luciernagas * despertar * pesoBosque * 1.4)));
  }

  /* =================================================================
   * ACTUALIZAR
   * ================================================================= */
  /**
   * @param {number} dt
   * @param {object} info { objetivo: {bioma: peso}, dcx, dcy, foco: {x, y, dir}, biomaFoco,
   *                        chimeneas: [{x, y}] }
   */
  function actualizar(dt, info) {
    tiempo += dt;
    const k = 1 - Math.exp(-dt / Math.max(0.05, C().transicion));
    for (const id of DatosBiomas.ORDEN) pesos[id] += ((info.objetivo[id] || 0) - pesos[id]) * k;
    pesoBosque = pesos.bosque || 0;

    // Motas en pantalla (parallax con la cámara)
    const W = ancho, H = alto, n = motasActivas();
    for (let i = 0; i < n; i++) {
      const m = motas[i];
      // La nieve se mece de lado a lado; el resto flota con un vaivén suave
      const vaiven = m.tipo === 'nieve' ? Math.sin(tiempo * 1.3 + m.fase) * 8 * dt : Math.sin(tiempo * 0.7 + m.fase) * 0.08;
      m.x += m.vx * dt + vaiven - info.dcx * m.z;
      m.y += m.vy * dt - info.dcy * m.z;
      let salio = false;
      if (m.x < -8) { m.x += W + 16; salio = true; } else if (m.x > W + 8) { m.x -= W + 16; salio = true; }
      if (m.y < -8) { m.y += H + 16; salio = true; } else if (m.y > H + 8) { m.y -= H + 16; salio = true; }
      if (salio) reasignar(m);
    }
    for (const nb of nieblas) {
      nb.x += nb.vx * dt - info.dcx * nb.z;
      nb.y += Math.sin(tiempo * 0.2 + nb.fase) * 2 * dt - info.dcy * nb.z;
      if (nb.x < -150) nb.x += W + 300; else if (nb.x > W + 150) nb.x -= W + 300;
      if (nb.y < -60) nb.y += H + 120; else if (nb.y > H + 60) nb.y -= H + 120;
    }

    // Humo de las chimeneas visibles
    const cadaHumo = C().humoCada;
    for (const ch of info.chimeneas || []) {
      const clave = ch.x * 10000 + ch.y;
      const t = (relojHumo.get(clave) || rng() * cadaHumo) + dt;
      if (t >= cadaHumo && particulas.length < 220) {
        relojHumo.set(clave, 0);
        // Fase 9C: el viento tumba el humo
        const viento = typeof Clima !== 'undefined' ? Clima.viento : 0.2;
        particulas.push({ tipo: 'humo', x: ch.x + (rng() - 0.5) * 2, y: ch.y, vx: 3 + rng() * 3 + viento * 18, vy: -9 - rng() * 5 + viento * 4, vida: 0, dur: 2.6 + rng(), r: 1 });
      } else relojHumo.set(clave, t);
    }
    if (relojHumo.size > 200) relojHumo.clear();

    // Aliento helado del personaje en la montaña
    if (info.foco && info.biomaFoco === 'montana') {
      relojAliento += dt;
      if (relojAliento >= C().alientoCada) {
        relojAliento = 0;
        const f = info.foco;
        const dx = f.dir === 'izquierda' ? -6 : f.dir === 'derecha' ? 6 : 0;
        const dy = f.dir === 'arriba' ? -2 : 0;
        if (f.dir !== 'arriba') {
          for (let i = 0; i < 4; i++) {
            particulas.push({ tipo: 'aliento', x: f.x + dx, y: f.y - 15 + dy, vx: dx * 1.5 + (rng() - 0.5) * 6, vy: -3 - rng() * 3, vida: 0, dur: 0.9 + rng() * 0.4, r: 1 });
          }
        }
      }
    }

    for (let i = particulas.length - 1; i >= 0; i--) {
      const p = particulas[i];
      p.vida += dt;
      if (p.vida >= p.dur) { particulas.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.tipo !== 'humo') p.vx *= 1 - dt * 0.6;
      p.r = 1 + (p.vida / p.dur) * (p.tipo === 'humo' ? 3 : 2);
    }
  }

  /* =================================================================
   * DIBUJAR
   * ================================================================= */
  /** Humo y aliento: en el mundo, por encima de las entidades. */
  function dibujarMundo(g, cx, cy) {
    for (const p of particulas) {
      const a = 1 - p.vida / p.dur;
      const x = Math.round(p.x - cx), y = Math.round(p.y - cy), r = Math.round(p.r);
      if (p.tipo === 'humo') {
        g.fillStyle = `rgba(200, 200, 205, ${(a * 0.45).toFixed(2)})`;
        g.fillRect(x - r, y - r + 1, r * 2 + 1, r * 2 - 1);
        g.fillRect(x - r + 1, y - r, r * 2 - 1, r * 2 + 1);
      } else {
        g.fillStyle = `rgba(240, 248, 255, ${(a * 0.55).toFixed(2)})`;
        g.fillRect(x - r + 1, y, r * 2 - 1, 1);
        g.fillRect(x, y - r + 1, 1, r * 2 - 1);
      }
    }
  }

  /** Tinte propio de cada bioma (antes de la luz del día). */
  function dibujarTinte(g, W, H) {
    g.globalCompositeOperation = 'soft-light';
    for (const id of DatosBiomas.ORDEN) {
      const t = DatosBiomas.BIOMAS[id].tinte, p = pesos[id];
      if (!t || p < 0.02) continue;
      g.fillStyle = `rgba(${t[0]}, ${t[1]}, ${t[2]}, ${(t[3] * p * 3).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    g.globalCompositeOperation = 'source-over';
  }

  /** Motas y niebla: en pantalla, después de la luz del día. */
  function dibujarPantalla(g, W, H, noche) {
    nocheVista = noche;
    // Niebla (ruinas, montaña y la mágica del bosque despierto)
    const capas = [];
    for (const id in NIEBLA) if (pesos[id] > 0.05) capas.push([NIEBLA[id], pesos[id]]);
    const magia = pesoBosque * Util.limitar((despertar - 0.3) / 0.7, 0, 1);
    if (magia > 0.05) capas.push([NIEBLA_MAGICA, magia]);
    for (const [nb, peso] of capas) {
      const [r, gg, b] = nb.rgb;
      // Se tiñe la mancha con un rectángulo del color (una vez por capa)
      g.globalAlpha = nb.alfa * peso * (nb === NIEBLA_MAGICA ? 0.6 + 0.6 * noche : 1);
      for (const n of nieblas) {
        const w = 96 * n.escala, h = 40 * n.escala;
        g.drawImage(nieblaTenida(r, gg, b), Math.round(n.x - w / 2), Math.round(n.y - h / 2), w, h);
      }
      g.globalAlpha = 1;
    }

    const n = motasActivas();
    for (let i = 0; i < n; i++) {
      const m = motas[i];
      const x = Math.round(m.x), y = Math.round(m.y);
      switch (m.tipo) {
        case 'polen': {
          const a = (0.3 + 0.3 * Math.sin(tiempo * 2 + m.fase)) * (1 - 0.8 * noche);
          if (a <= 0.01) break;
          g.fillStyle = `rgba(255, 246, 200, ${a.toFixed(2)})`;
          g.fillRect(x, y, 1, 1);
          break;
        }
        case 'nieve': {
          g.fillStyle = `rgba(250, 252, 255, ${(0.75 - 0.25 * noche).toFixed(2)})`;
          g.fillRect(x, y, m.z > 0.9 ? 2 : 1, m.z > 0.9 ? 2 : 1);
          break;
        }
        case 'polvo': {
          g.fillStyle = `rgba(240, 210, 150, ${(0.45 * (1 - 0.6 * noche)).toFixed(2)})`;
          g.fillRect(x, y, m.z > 0.9 ? 3 : 2, 1);
          break;
        }
        case 'ceniza': {
          const a = 0.3 + 0.2 * Math.sin(tiempo + m.fase);
          g.fillStyle = `rgba(200, 200, 196, ${a.toFixed(2)})`;
          g.fillRect(x, y, 1, 1);
          break;
        }
        case 'magia': {
          const a = Math.max(0, Math.sin(tiempo * 2.2 + m.fase));
          if (a <= 0.02) break;
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = `rgba(130, 255, 220, ${(a * 0.7).toFixed(2)})`;
          g.fillRect(x, y, 1, 1);
          g.fillStyle = `rgba(130, 255, 220, ${(a * 0.25).toFixed(2)})`;
          g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3);
          g.globalCompositeOperation = 'source-over';
          break;
        }
        default: {   // luciérnaga
          const a = Math.max(0, Math.sin(tiempo * 1.5 + m.fase)) * (0.6 + 0.4 * noche);
          if (a <= 0.01) break;
          g.globalCompositeOperation = 'lighter';
          g.fillStyle = `rgba(255, 220, 110, ${(a * (0.2 + 0.2 * noche)).toFixed(2)})`;
          g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3);
          g.fillStyle = `rgba(255, 250, 200, ${a.toFixed(2)})`;
          g.fillRect(x, y, 1, 1);
          g.globalCompositeOperation = 'source-over';
        }
      }
    }
  }

  const tenidas = new Map();
  function nieblaTenida(r, gg, b) {
    const k = `${r},${gg},${b}`;
    let lz = tenidas.get(k);
    if (!lz) {
      lz = Util.crearLienzo(manchaNiebla.width, manchaNiebla.height);
      const g = lz.getContext('2d');
      g.drawImage(manchaNiebla, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = `rgb(${r}, ${gg}, ${b})`;
      g.fillRect(0, 0, lz.width, lz.height);
      tenidas.set(k, lz);
    }
    return lz;
  }

  /**
   * Aire que ondula de calor en el desierto: se desplazan franjas finas
   * de la imagen ya dibujada (barato a esta resolución).
   */
  function dibujarCalor(g, lienzo, W, H, noche) {
    const amp = C().calorOndulante * (pesos.desierto || 0) * (1 - noche) * (typeof Clima !== 'undefined' ? Clima.calor : 1);
    if (amp < 0.35) return;
    const desde = Math.floor(H * 0.3);
    for (let y = desde; y < H; y += 3) {
      const dx = Math.round(Math.sin(tiempo * 3 + y * 0.25) * amp * ((y - desde) / (H - desde) * 0.6 + 0.4));
      if (dx) g.drawImage(lienzo, 0, y, W, 3, dx, y, W, 3);
    }
  }

  function fijarDespertar(v) { despertar = Util.limitar(v, 0, 1); }

  return {
    preparar, redimensionar, actualizar, dibujarMundo, dibujarTinte, dibujarPantalla, dibujarCalor, fijarDespertar,
    pesos: () => ({ ...pesos }),
    get despertar() { return despertar; },
  };
})();
