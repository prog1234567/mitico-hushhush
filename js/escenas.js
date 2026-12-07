'use strict';
/* =====================================================================
 * escenas.js — Ver actuar a los personajes en el mapa (fase de
 * correcciones). Cuando el jugador hace algo a alguien, o dos vecinos
 * tienen un encuentro cerca, los implicados se orientan el uno al otro y
 * hacen un gesto breve (hablar, alargar la mano, forcejear, golpear,
 * entregar algo, caer…), con iconos sobre la cabeza, partículas, textos
 * flotantes («−2 monedas»), una pequeña sacudida y la reacción de los
 * testigos. Si la acción tiene tirada, antes hay un instante de tensión.
 *
 * Todo es VISUAL: la lógica del juego ya se ha resuelto antes (con la
 * semilla de la partida) y aquí solo se enseña. El azar de los efectos
 * usa Math.random y no toca el generador de la partida.
 *
 * Datos: datos-escenas.js · Ajustes: ConfigMundo.escenas
 *
 * Uso:
 *   await Escenas.reproducir({ animacion: 'robar', actor: 'jugador', objetivo: 'bartolo',
 *                              resultado: 'exito', probabilidad: 0.6, textos: [...] })
 *   Escenas.encuentro(enc, ev, res)    (encuentros.js: mini eventos entre vecinos)
 *   Escenas.pose(id)                   (habitantes.js / player.js al dibujar)
 *
 * Un click durante una escena la termina al momento (Escenas.saltar).
 * Las escenas del jugador bloquean el control (ya está dentro de una
 * secuencia de flow.js); las de los vecinos NO bloquean nada.
 * ===================================================================== */

const Escenas = (() => {
  const C = () => ConfigMundo.escenas;
  // Fase 9B: dentro de un edificio las escenas ocurren en la sala (interiores.js
  // responde dónde está cada uno); fuera, en el mapa, como siempre
  const Jugador = Interiores.espacio.jugador, Habitantes = Interiores.espacio.habitantes, Mundo = Interiores.espacio.mundo;
  const CONTORNO = '#1a1520';
  const D = () => DatosEscenas;

  let actual = null;                // escena en curso
  const cola = [];                  // escenas de vecinos en espera
  const poses = new Map();          // id → pose de este fotograma
  const testigos = new Map();       // id → { icono, t, mirar, huida, dx, dy }
  const iconos = [];                // { id, tipo, t, dur }
  const textos = [];                // { x, y, texto, color, t, dur }
  const particulas = [];
  let sacudida = 0;
  let tiempo = 0;
  let foco = null;                  // punto al que mira la cámara (o null)

  /* ---------- Posiciones ---------- */
  function posDe(id) {
    if (!id) return null;
    if (id === 'jugador') return Jugador.posicion();
    if (typeof id === 'object') return id;           // un punto (una puerta)
    const p = Habitantes.dondeEsta(id);
    return p ? { x: p.x, y: p.y } : null;
  }

  const esPersonaje = (id) => typeof id === 'string' && id !== 'jugador' && !!Mente.estado(id);
  const esNino = (id) => esPersonaje(id) && Mente.esNino(id);
  const facil = (t) => t * t * (3 - 2 * t);
  const lim = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* =================================================================
   * CREAR UNA ESCENA
   * ================================================================= */
  /** Mezcla la animación base con la variante del resultado. */
  function definicion(nombre, resultado) {
    const base = D().ANIMACIONES[nombre] || D().ANIMACIONES.hablar;
    const variante = base[resultado] || base.neutro || base.exito || {};
    return Object.assign({}, base, variante, { nombre });
  }

  function crear(o) {
    let nombre = o.animacion || 'hablar';
    let resultado = o.resultado || 'neutro';
    let def = definicion(nombre, resultado);
    // Regla de protección: nada violento contra (ni por parte de) un niño
    if ((def.violenta || ['caida', 'desvanecer', 'retroceso', 'empujon'].includes(def.reaccion)) &&
        (esNino(o.objetivo) || esNino(o.actor))) {
      nombre = 'hablar'; resultado = 'neutro'; def = definicion('hablar', 'neutro');
    }
    const a = posDe(o.actor);
    if (!a) return null;
    const b = posDe(o.objetivo) || (o.punto ? { x: o.punto.x, y: o.punto.y } : null);
    const conTension = !!def.tension && o.probabilidad != null;
    const dist = b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    const acercar = b && def.acercar && dist > def.acercar + 2 ? 0.35 : 0;
    return {
      o, def, nombre, resultado,
      actor: o.actor, objetivo: esPersonaje(o.objetivo) || o.objetivo === 'jugador' ? o.objetivo : null,
      a0: { x: a.x, y: a.y }, b0: b ? { x: b.x, y: b.y } : null,
      fases: { acercar, tension: conTension ? C().tensionSeg : 0, accion: def.duracion, salida: 0.3 },
      t: 0, impacto: false, jugador: o.actor === 'jugador' || o.objetivo === 'jugador',
      resolver: null, textosExtra: o.textos || [],
    };
  }

  /**
   * Reproduce una escena y espera a que acabe (o a que se salte con un click).
   * Si no se puede ver (lejos, simulación rápida), termina enseguida.
   */
  function reproducir(o) {
    if (typeof Vida !== 'undefined' && Vida.modoRapido) return Promise.resolve(false);
    const e = crear(o);
    if (!e) return Promise.resolve(false);
    const j = Jugador.posicion();
    const centro = e.b0 ? { x: (e.a0.x + e.b0.x) / 2, y: (e.a0.y + e.b0.y) / 2 } : e.a0;
    if (!e.jugador && Math.hypot(centro.x - j.x, centro.y - j.y) > C().radioVer) return Promise.resolve(false);
    if (actual) terminar();             // la del jugador tiene prioridad
    return new Promise((res) => {
      e.resolver = res;
      empezar(e);
    });
  }

  function empezar(e) {
    actual = e;
    const centro = e.b0 ? { x: (e.a0.x + e.b0.x) / 2, y: (e.a0.y + e.b0.y) / 2 } : e.a0;
    e.centro = centro;
    // La cámara solo se mueve si la escena es del jugador o si el jugador está quieto
    foco = e.def.camara && (e.jugador || !Jugador.enRuta) ? centro : null;
  }

  /** Mini evento entre vecinos visto de cerca (no bloquea nada). */
  function encuentro(enc, ev, res) {
    if (typeof Vida !== 'undefined' && Vida.modoRapido) return;
    if (!enc || !ev || !enc.roles) return;
    const a = enc.roles.a, b = enc.roles.b;
    if (!a || !b) return;
    const clave = `${ev.id}.${res && res.resultado}`;
    const anim = D().RESULTADO[clave] || D().MINIEVENTO[ev.id] || D().CATEGORIA[ev.categoria] || 'hablar';
    const evRes = res && res.resultado ? (ev.resultados || []).find((r) => r.id === res.resultado) : null;
    let resultado = 'neutro';
    if (res && res.mortal) resultado = 'muerte';
    else if (evRes && evRes.favorece === 'a') resultado = 'exito';
    else if (evRes && evRes.favorece === 'b') resultado = 'fallo';
    const j = Jugador.posicion(), pa = posDe(a);
    if (!pa || Math.hypot(pa.x - j.x, pa.y - j.y) > C().radioVer) return;
    const peticion = { animacion: anim, actor: a, objetivo: b, resultado };
    // Fase 9A: lo que se dicen en burbujas y, si uno sale mal parado, se aparta
    if (typeof EscenasEvento !== 'undefined') EscenasEvento.miniEvento(a, b, anim, resultado);
    if (!actual) reproducir(peticion);
    else if (cola.length < C().maxCola) cola.push(peticion);
  }

  /** Termina la escena en curso (saltar o al acabar). */
  function terminar() {
    const e = actual;
    if (!e) return;
    if (!e.impacto) hacerImpacto(e);
    actual = null;
    foco = null;
    poses.clear();
    if (e.resolver) e.resolver(true);
  }

  /** Un click: salta la escena en curso (y vacía la cola de vecinos). */
  function saltar() {
    if (!actual) return false;
    cola.length = 0;
    terminar();
    return true;
  }

  /* =================================================================
   * EL IMPACTO: partículas, textos, iconos, sacudida y testigos
   * ================================================================= */
  function hacerImpacto(e) {
    e.impacto = true;
    const d = e.def;
    const pa = e.a0, pb = e.b0 || e.a0;
    const px = pb.x * 0.6 + pa.x * 0.4, py = pb.y * 0.6 + pa.y * 0.4 - 12;
    if (d.particulas) emitir(d.particulas, px, py, pa, pb);
    if (d.sacudida) sacudida = Math.max(sacudida, d.sacudida);
    if (d.iconoActor) icono(e.actor, d.iconoActor);
    if (d.iconoObjetivo && e.objetivo) icono(e.objetivo, d.iconoObjetivo);
    const lista = [];
    if (d.texto) lista.push(d.texto);
    lista.push(...e.textosExtra);
    lista.forEach((t, i) => {
      const quien = t.en === 'objetivo' && e.b0 ? e.b0 : e.a0;
      flotante(quien.x, quien.y - 30 - i * 9, (t.texto || '').replace('{monedas}', e.o.monedas != null ? e.o.monedas : ''), t.color);
    });
    reaccionTestigos(e);
  }

  function reaccionTestigos(e) {
    const tipo = D().TESTIGOS[e.def.testigos || 'mirar'] || D().TESTIGOS.mirar;
    const c = e.centro || e.a0;
    const j = Jugador.posicion();
    let n = 0;
    for (const id of Mente.IDS) {
      if (n >= 8) break;
      if (id === e.actor || id === e.objetivo) continue;
      const st = Mente.estado(id);
      if (!st || st.estado !== 'vivo') continue;
      if (typeof Edificios !== 'undefined' && Edificios.oculto(id)) continue;
      const p = Habitantes.dondeEsta(id);
      if (!p || Math.hypot(p.x - c.x, p.y - c.y) > C().radioTestigos) continue;
      if (Math.hypot(p.x - j.x, p.y - j.y) > C().radioVer + 60) continue;
      n++;
      const huye = tipo.huyen && Math.random() < C().probHuirTestigo;
      const dx = p.x - c.x, dy = p.y - c.y, l = Math.hypot(dx, dy) || 1;
      testigos.set(id, {
        icono: Mente.esNino(id) && tipo.huyen ? 'gota' : tipo.icono,
        t: 0, dur: 2.4, mirar: { x: c.x, y: c.y },
        huida: huye ? { x: (dx / l) * 18, y: (dy / l) * 12 } : null,
      });
      // «mirar»: solo giran la cabeza; lo demás, con su icono
      if ((e.def.testigos || 'mirar') !== 'mirar') icono(id, Mente.esNino(id) && tipo.huyen ? 'gota' : tipo.icono, 2.2);
    }
    // Si el jugador lo ve y no es parte, también reacciona (un «!» breve)
    if (!e.jugador && e.def.testigos !== 'mirar') icono('jugador', 'exclamacion', 1.2);
  }

  function icono(id, tipo, dur = 1.8) {
    if (!id || !tipo) return;
    for (let i = iconos.length - 1; i >= 0; i--) if (iconos[i].id === id) iconos.splice(i, 1);
    iconos.push({ id, tipo, t: 0, dur });
  }

  function flotante(x, y, texto, color = '#f1e8d0') {
    if (!texto) return;
    textos.push({ x, y, texto, color, t: 0, dur: C().textoFlotanteSeg });
  }

  /** Texto flotante sobre el jugador (en el mapa o dentro de un edificio). */
  function flotanteJugador(texto, color) {
    const j = Jugador.posicion();
    flotante(j.x, j.y - 30, texto, color);
  }

  /* ---------- Partículas ---------- */
  function emitir(tipo, x, y, pa, pb) {
    if (particulas.length > C().maxParticulas) return;
    const R = Math.random;
    const add = (p) => particulas.push(Object.assign({ vida: 0, g: 0, tam: 1 }, p));
    if (tipo === 'monedas') {
      // De la bolsa del objetivo a la mano del actor
      for (let k = 0; k < 6; k++) add({ tipo, x: pb.x + (R() - 0.5) * 4, y: pb.y - 12, vx: (pa.x - pb.x) * 1.4 + (R() - 0.5) * 14, vy: -40 - R() * 25, g: 120, dur: 0.6 + R() * 0.2, color: R() < 0.5 ? '#ffd84a' : '#e9b85c', tam: 2 });
    } else if (tipo === 'polvo') {
      for (let k = 0; k < 10; k++) add({ tipo, x: x + (R() - 0.5) * 14, y: y + 10, vx: (R() - 0.5) * 30, vy: -8 - R() * 14, g: 25, dur: 0.5 + R() * 0.4, color: R() < 0.5 ? '#c9b48a' : '#a89878', tam: 2 });
    } else if (tipo === 'chispas') {
      for (let k = 0; k < 10; k++) { const a = R() * Math.PI * 2; add({ tipo, x, y, vx: Math.cos(a) * 50, vy: Math.sin(a) * 35 - 10, g: 60, dur: 0.3 + R() * 0.2, color: R() < 0.5 ? '#fff6c0' : '#ffb84a' }); }
    } else if (tipo === 'destello') {
      for (let k = 0; k < 5; k++) add({ tipo, x: x + (R() - 0.5) * 16, y: y + (R() - 0.5) * 10, vx: 0, vy: -10, dur: 0.6 + R() * 0.3, color: '#ffffff', cruz: true });
    } else if (tipo === 'corazones') {
      for (let k = 0; k < 5; k++) add({ tipo, x: x + (R() - 0.5) * 16, y: y - R() * 6, vx: (R() - 0.5) * 8, vy: -14 - R() * 8, dur: 1.2 + R() * 0.4, color: '#f48ab0', corazon: true });
    } else if (tipo === 'veneno') {
      for (let k = 0; k < 7; k++) add({ tipo, x: x + (R() - 0.5) * 10, y: y + 4, vx: (R() - 0.5) * 6, vy: -10 - R() * 10, dur: 0.9 + R() * 0.4, color: R() < 0.5 ? '#7ad66a' : '#b4f08a', tam: 2 });
    } else if (tipo === 'lagrimas') {
      for (let k = 0; k < 4; k++) add({ tipo, x: x + (R() - 0.5) * 8, y: y - 4, vx: (R() - 0.5) * 10, vy: -6, g: 60, dur: 0.7, color: '#8fd0ff' });
    } else if (tipo === 'luz') {
      for (let k = 0; k < 8; k++) add({ tipo, x: x + (R() - 0.5) * 22, y: y + 8 - R() * 10, vx: (R() - 0.5) * 4, vy: -12 - R() * 10, dur: 1 + R() * 0.6, color: R() < 0.5 ? '#fff1a8' : '#d8f0ff' });
    }
  }

  /* =================================================================
   * GESTOS → POSE (desplazamiento, giro, transparencia…)
   * ================================================================= */
  /**
   * @param {string} g gesto · @param {number} s progreso de la acción (0-1)
   * @param {number} k fracción del impacto · @param {{x,y}} u vector unitario hacia el otro
   * @param {boolean} reaccion el gesto empieza en el impacto (reacción del objetivo)
   */
  function gesto(g, s, k, u, reaccion) {
    const r = reaccion ? lim((s - k) / Math.max(0.05, 1 - k), 0, 1) : s;
    const p = { dx: 0, dy: 0, rot: 0, alfa: 1, escalaY: 1, mano: 0, objeto: 0 };
    if (reaccion && s < k) return p;
    const T = tiempo;
    switch (g) {
      case 'hablar': p.dy = -Math.round(Math.abs(Math.sin(T * 12))); break;
      case 'mano': {
        const m = s < k ? facil(s / k) : 1 - facil((s - k) / (1 - k)) * 0.6;
        p.dx = u.x * 3 * m; p.dy = u.y * 2 * m; p.mano = m; break;
      }
      case 'entrega': {
        const m = s < k ? facil(s / k) : 1 - facil((s - k) / (1 - k));
        p.dx = u.x * 2 * m; p.mano = m; p.objeto = s < k ? s / k : 0; break;
      }
      case 'golpe': {
        const v = s < k * 0.7 ? -facil(s / (k * 0.7)) * 2 : s < k ? -2 + facil((s - k * 0.7) / (k * 0.3)) * 9 : 7 * (1 - facil((s - k) / (1 - k)));
        p.dx = u.x * v; p.dy = u.y * v * 0.6; p.mano = s > k * 0.7 && s < k + 0.15 ? 1 : 0; break;
      }
      case 'forcejeo': {
        const f = Math.sin(T * 28) * 1.6;
        p.dx = u.x * (2 + f); p.dy = Math.sin(T * 21) * 0.8; p.rot = Math.sin(T * 17) * 0.08; p.mano = 1; break;
      }
      case 'empujon': { const v = r < 0.3 ? -facil(r / 0.3) * 5 : -5 * (1 - facil((r - 0.3) / 0.7)); p.dx = u.x * v; p.dy = u.y * v * 0.5; break; }
      case 'retroceso': { const v = -facil(Math.min(1, r * 3)) * 6; p.dx = u.x * v; p.dy = u.y * v * 0.5 - Math.sin(Math.min(1, r * 3) * Math.PI) * 3; p.rot = -Math.sign(u.x || 1) * 0.15 * Math.min(1, r * 3); break; }
      case 'sobresalto': p.dy = -Math.sin(Math.min(1, r * 2.5) * Math.PI) * 5; p.dx = -u.x * 2 * Math.min(1, r * 3); break;
      case 'caida': case 'desvanecer': {
        const c = facil(Math.min(1, r * 2.2));
        const lado = u.x > 0 ? -1 : 1;                 // cae hacia el lado contrario al golpe
        p.rot = lado * (Math.PI / 2) * c; p.dx = -u.x * 5 * c; p.dy = 2 * c;
        if (g === 'desvanecer') p.alfa = 1 - 0.55 * facil(lim((r - 0.45) / 0.55, 0, 1));
        else if (r > 0.85) { const v = (r - 0.85) / 0.15; p.rot *= 1 - v; }   // se levanta al final
        break;
      }
      case 'agacharse': p.escalaY = 1 - 0.14 * facil(Math.min(1, s * 4)) * (s > 0.85 ? (1 - s) / 0.15 : 1); p.dx = u.x * 2 * Math.min(1, s * 4); break;
      case 'temblar': p.dx = (Math.random() - 0.5) * 1.6; break;
      case 'alegria': p.dy = -Math.abs(Math.sin(T * 10)) * 3; break;
      case 'reverencia': { const v = Math.sin(Math.min(1, s * 1.6) * Math.PI); p.rot = (u.x >= 0 ? 1 : -1) * 0.3 * v; p.dy = v; break; }
      case 'amenaza': p.dx = u.x * 3 * facil(Math.min(1, s * 3)); p.dy = Math.sin(T * 18) * 0.7; break;
      case 'llamar': { const golpe = Math.max(0, Math.sin(s * Math.PI * 6)); p.dy = -golpe * 1.5; p.mano = golpe; break; }
      case 'dormir': p.rot = (Math.PI / 2) * facil(Math.min(1, s * 2)); p.dy = 1; break;
      default: break;
    }
    return p;
  }

  /** Calcula las poses de este fotograma. */
  function calcularPoses() {
    poses.clear();
    for (const [id, t] of testigos) {
      const p = Habitantes.dondeEsta(id);
      if (!p) continue;
      const h = t.huida ? facil(Math.min(1, t.t / 0.6)) * (t.t > t.dur - 0.5 ? (t.dur - t.t) / 0.5 : 1) : 0;
      poses.set(id, {
        dx: t.huida ? t.huida.x * h : 0, dy: t.huida ? t.huida.y * h : 0, rot: 0, alfa: 1, escalaY: 1,
        dir: Jugador.direccionHacia(t.mirar.x - p.x, t.mirar.y - p.y), frame: t.huida && h > 0 && h < 1 ? Math.floor(tiempo * 10) % 4 : 0,
      });
    }
    const e = actual;
    if (!e) return;
    const F = e.fases;
    const a = e.a0, b = e.b0;
    const vx = b ? b.x - a.x : 0, vy = b ? b.y - a.y : 0;
    const dist = Math.hypot(vx, vy) || 1;
    const u = { x: vx / dist, y: vy / dist };
    const uInv = { x: -u.x, y: -u.y };
    // Acercamiento: el actor da unos pasos hacia el objetivo (y vuelve al final)
    const avance = b && e.def.acercar ? Math.max(0, dist - e.def.acercar) : 0;
    const tA = F.acercar ? Math.min(1, e.t / F.acercar) : 1;
    const tFin = e.t - (F.acercar + F.tension + F.accion);
    const vuelta = tFin > 0 ? 1 - facil(Math.min(1, tFin / F.salida)) : 1;
    const ox = u.x * avance * facil(tA) * vuelta, oy = u.y * avance * facil(tA) * vuelta;
    const enAccion = e.t >= F.acercar + F.tension;
    const s = enAccion ? Math.min(1, (e.t - F.acercar - F.tension) / F.accion) : 0;
    const k = e.def.impacto || 0.5;
    const caminando = e.t < F.acercar && avance > 0;
    const terminada = tFin > 0;

    // Actor
    const ga = enAccion && !terminada ? gesto(e.def.actor, s, k, u, false) : { dx: 0, dy: 0, rot: 0, alfa: 1, escalaY: 1 };
    if (enAccion && e.def.actorFinal && s >= k) Object.assign(ga, gesto(e.def.actorFinal, s, k, u, true));
    const dirA = e.def.actor === 'llamar' ? 'arriba' : b ? Jugador.direccionHacia(vx, vy) : null;
    poses.set(e.actor, Object.assign(ga, { dx: ga.dx + ox, dy: ga.dy + oy, dir: dirA, frame: caminando ? Math.floor(tiempo * 10) % 4 : 0, enEscena: true }));
    if (e.objetivo && b) {
      let go = { dx: 0, dy: 0, rot: 0, alfa: 1, escalaY: 1 };
      if (enAccion && !terminada) {
        go = s < k ? gesto(e.def.objetivo, s, k, uInv, false) : gesto(e.def.reaccion || e.def.objetivo, s, k, uInv, !!e.def.reaccion);
      } else if (terminada && e.def.reaccion === 'desvanecer') {
        go = gesto('desvanecer', 1, k, uInv, true);
      }
      poses.set(e.objetivo, Object.assign(go, { dir: Jugador.direccionHacia(-vx, -vy), frame: 0, enEscena: true }));
    }
  }

  /* =================================================================
   * CADA FOTOGRAMA
   * ================================================================= */
  function actualizar(dt) {
    tiempo += dt;
    sacudida = Math.max(0, sacudida - dt * 6);
    for (let i = iconos.length - 1; i >= 0; i--) if ((iconos[i].t += dt) >= iconos[i].dur) iconos.splice(i, 1);
    for (let i = textos.length - 1; i >= 0; i--) if ((textos[i].t += dt) >= textos[i].dur) textos.splice(i, 1);
    for (const [id, t] of testigos) if ((t.t += dt) >= t.dur) testigos.delete(id);
    for (let i = particulas.length - 1; i >= 0; i--) {
      const p = particulas[i];
      p.vida += dt;
      if (p.vida >= p.dur) { particulas.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
    }
    const e = actual;
    if (e) {
      // Si un implicado deja de estar (murió y no es la animación de muerte, entró en casa…), se acaba
      e.t += dt;
      const F = e.fases;
      if (!e.impacto && e.t >= F.acercar + F.tension + F.accion * (e.def.impacto || 0.5)) hacerImpacto(e);
      if (e.t >= F.acercar + F.tension + F.accion + F.salida) {
        terminar();
        const sig = cola.shift();
        if (sig) reproducir(sig);
      }
    } else if (cola.length) reproducir(cola.shift());
    calcularPoses();
  }

  /* =================================================================
   * DIBUJO
   * ================================================================= */
  function pose(id) {
    return poses.get(id) || (typeof EscenasEvento !== 'undefined' ? EscenasEvento.pose(id) : null);
  }

  /**
   * Dibuja un cuerpo (jugador o vecino) con su pose: desplazado, girado,
   * agachado o desvaneciéndose. Lo usan player.js y habitantes.js.
   */
  function dibujarCuerpo(g, apariencia, dir, frame, sx, sy, p, alfaExtra = 1) {
    const alfa = (p ? p.alfa : 1) * alfaExtra;
    if (alfa <= 0.01) return;
    if (!p || (!p.rot && p.escalaY === 1 && alfa === 1)) {
      Jugador.dibujarEn(g, apariencia, dir, frame, sx + (p ? Math.round(p.dx) : 0), sy + (p ? Math.round(p.dy) : 0));
    } else {
      g.save();
      g.globalAlpha = alfa;
      g.translate(Math.round(sx + p.dx), Math.round(sy + p.dy));
      if (p.rot) g.rotate(p.rot);
      if (p.escalaY !== 1) g.scale(1, p.escalaY);
      Jugador.dibujarEn(g, apariencia, dir, frame, 0, 0);
      g.restore();
    }
    // La mano que se alarga (o el objeto que pasa de unas manos a otras)
    if (p && p.mano > 0.3 && actual && actual.b0) {
      const u = unitario();
      const hx = Math.round(sx + p.dx + u.x * 7), hy = Math.round(sy + p.dy - 10 + u.y * 3);
      g.fillStyle = CONTORNO; g.fillRect(hx - 1, hy - 1, 4, 4);
      g.fillStyle = apariencia.color || '#d9a640'; g.fillRect(hx, hy, 2, 2);
    }
    if (p && p.objeto > 0 && actual && actual.b0) {
      const a = actual.a0, b = actual.b0;
      const x = Math.round(Util.lerp(a.x, b.x, p.objeto) - (a.x - sx)), y = Math.round(Util.lerp(a.y, b.y, p.objeto) - (a.y - sy) - 12 - Math.sin(p.objeto * Math.PI) * 6);
      g.fillStyle = CONTORNO; g.fillRect(x - 2, y - 2, 5, 5);
      g.fillStyle = '#e9b85c'; g.fillRect(x - 1, y - 1, 3, 3);
      g.fillStyle = '#fff1a8'; g.fillRect(x - 1, y - 1, 1, 1);
    }
  }

  function unitario() {
    const a = actual.a0, b = actual.b0;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  }

  /** Iconos de 7×7 sobre la cabeza (mismo estilo que los de habitantes.js). */
  function dibujarIcono(g, tipo, sx, y, alfa = 1) {
    const by = y + Math.round(Math.sin(tiempo * 5) * 1);
    const P = (dx, dy, w, h, c) => { g.fillStyle = c; g.fillRect(sx + dx, by + dy, w, h); };
    g.globalAlpha = alfa;
    P(-4, -1, 9, 9, CONTORNO);
    switch (tipo) {
      case 'bocadillo': P(-3, 0, 7, 5, '#f1e8d0'); P(-2, 5, 2, 2, '#f1e8d0'); P(-2, 2, 1, 1, CONTORNO); P(0, 2, 1, 1, CONTORNO); P(2, 2, 1, 1, CONTORNO); break;
      case 'exclamacion': P(-1, 0, 3, 4, '#ffd84a'); P(-1, 5, 3, 2, '#ffd84a'); break;
      case 'interrogacion': P(-2, 0, 5, 1, '#8fd0ff'); P(2, 1, 1, 2, '#8fd0ff'); P(0, 3, 2, 1, '#8fd0ff'); P(0, 4, 1, 1, '#8fd0ff'); P(0, 6, 1, 1, '#8fd0ff'); break;
      case 'corazon': P(-3, 1, 3, 2, '#f48ab0'); P(1, 1, 3, 2, '#f48ab0'); P(-2, 3, 5, 2, '#f48ab0'); P(-1, 5, 3, 1, '#f48ab0'); P(0, 6, 1, 1, '#f48ab0'); P(-2, 1, 1, 1, '#ffd0e0'); break;
      case 'corazonRoto': P(-3, 1, 3, 2, '#b06080'); P(1, 1, 3, 2, '#b06080'); P(-2, 3, 5, 2, '#b06080'); P(-1, 5, 3, 1, '#b06080'); P(0, 1, 1, 5, CONTORNO); break;
      case 'ira': P(-3, 0, 2, 2, '#ff5a43'); P(2, 0, 2, 2, '#ff5a43'); P(-3, 5, 2, 2, '#ff5a43'); P(2, 5, 2, 2, '#ff5a43'); P(-1, 2, 3, 3, '#ff5a43'); break;
      case 'moneda': P(-2, 0, 5, 7, '#e9b85c'); P(-3, 1, 7, 5, '#e9b85c'); P(-1, 1, 3, 5, '#ffd84a'); P(0, 2, 1, 3, '#a8782a'); break;
      case 'gota': P(0, 0, 1, 1, '#8fd0ff'); P(-1, 1, 3, 2, '#8fd0ff'); P(-2, 3, 5, 3, '#8fd0ff'); P(-1, 6, 3, 1, '#8fd0ff'); P(-1, 3, 1, 1, '#d8f0ff'); break;
      case 'estrella': P(0, 0, 1, 7, '#fff1a8'); P(-3, 3, 7, 1, '#fff1a8'); P(-2, 1, 1, 1, '#ffb84a'); P(2, 1, 1, 1, '#ffb84a'); P(-2, 5, 1, 1, '#ffb84a'); P(2, 5, 1, 1, '#ffb84a'); break;
      case 'zzz': P(-3, 0, 4, 1, '#cfd6ff'); P(-1, 1, 1, 1, '#cfd6ff'); P(-3, 2, 4, 1, '#cfd6ff'); P(1, 4, 3, 1, '#cfd6ff'); P(2, 5, 1, 1, '#cfd6ff'); P(1, 6, 3, 1, '#cfd6ff'); break;
      case 'nota': P(0, 0, 3, 1, '#ffe07a'); P(2, 0, 1, 5, '#ffe07a'); P(-1, 4, 3, 3, '#ffe07a'); break;
      case 'lagrima': P(-2, 1, 1, 1, '#7f93c9'); P(2, 1, 1, 1, '#7f93c9'); P(-2, 3, 1, 3, '#5aa0e0'); P(2, 3, 1, 3, '#5aa0e0'); break;
      case 'destello': P(0, 0, 1, 7, '#ffffff'); P(-3, 3, 7, 1, '#ffffff'); P(-1, 2, 3, 3, '#fff1a8'); break;
      default: break;
    }
    g.globalAlpha = 1;
  }

  /** Entidad que el mundo dibuja al final del orden por profundidad: partículas. */
  const entidad = {
    get y() { return 1e9; },
    dibujar(g, cx, cy) {
      for (const p of particulas) {
        const x = Math.round(p.x - cx), y = Math.round(p.y - cy);
        g.globalAlpha = Math.max(0, 1 - p.vida / p.dur);
        g.fillStyle = p.color;
        if (p.cruz) { g.fillRect(x, y - 1, 1, 3); g.fillRect(x - 1, y, 3, 1); }
        else if (p.corazon) { g.fillRect(x - 1, y, 1, 1); g.fillRect(x + 1, y, 1, 1); g.fillRect(x - 1, y + 1, 3, 1); g.fillRect(x, y + 2, 1, 1); }
        else g.fillRect(x, y, p.tam, p.tam);
      }
      g.globalAlpha = 1;
    },
  };

  /**
   * Lo que va por encima de todo (también de la oscuridad de la noche):
   * iconos, textos flotantes y el instante de tensión.
   */
  function dibujarEncima(g, cx, cy) {
    for (const ic of iconos) {
      const p = ic.id === 'jugador' ? Jugador.posicion() : Habitantes.dondeEsta(ic.id);
      if (!p) continue;
      const po = poses.get(ic.id);
      const alfa = ic.t > ic.dur - 0.3 ? (ic.dur - ic.t) / 0.3 : Math.min(1, ic.t / 0.12);
      dibujarIcono(g, ic.tipo, Math.round(p.x - cx + (po ? po.dx : 0)), Math.round(p.y - cy - 38 + (po ? po.dy : 0) - Math.min(4, ic.t * 20)), alfa);
    }
    // Tensión: anillo que se cierra y la probabilidad, antes del resultado
    const e = actual;
    if (e && e.fases.tension && e.t >= e.fases.acercar && e.t < e.fases.acercar + e.fases.tension) {
      const f = (e.t - e.fases.acercar) / e.fases.tension;
      const c = e.b0 || e.a0;
      const x = Math.round(c.x - cx), y = Math.round(c.y - cy - 10);
      const r = Math.round(26 - f * 16);
      g.fillStyle = `rgba(255, 216, 74, ${(0.35 + 0.5 * f).toFixed(2)})`;
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2 + tiempo * 2;
        if (k % 2) g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.55), 1, 1);
      }
      const pa = e.a0;
      dibujarIcono(g, 'bocadillo', Math.round(pa.x - cx), Math.round(pa.y - cy - 40), Math.floor(tiempo * 6) % 2 ? 1 : 0.6);
      if (e.o.probabilidad != null) textoPixel(g, `${Math.round(e.o.probabilidad * 100)} %`, x, y - 28, '#ffd84a', 1);
    }
    for (const t of textos) {
      const f = t.t / t.dur;
      textoPixel(g, t.texto, Math.round(t.x - cx), Math.round(t.y - cy - f * 14), t.color, f > 0.7 ? (1 - f) / 0.3 : 1);
    }
  }

  function textoPixel(g, texto, x, y, color, alfa) {
    g.globalAlpha = Math.max(0, alfa);
    g.font = 'bold 8px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = CONTORNO;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.fillText(texto, x + dx, y + dy);
    g.fillStyle = color || '#f1e8d0';
    g.fillText(texto, x, y);
    g.globalAlpha = 1;
    g.textAlign = 'start';
  }

  return {
    reproducir,
    encuentro,
    saltar,
    actualizar,
    pose,
    dibujarCuerpo,
    dibujarEncima,
    dibujarIcono,
    textoPixel,
    flotante,
    flotanteJugador,
    icono,
    entidad,
    get activa() { return !!actual; },
    /** La escena es del jugador: bloquea el control (lo justo) */
    get bloquea() { return !!actual && actual.jugador && actual.t < C().bloquearSeg + actual.fases.acercar + actual.fases.tension; },
    get foco() { return foco; },
    get sacudida() { return sacudida; },
    get enCurso() { return actual ? { animacion: actual.nombre, actor: actual.actor, objetivo: actual.objetivo, resultado: actual.resultado, t: +actual.t.toFixed(2) } : null; },
  };
})();
