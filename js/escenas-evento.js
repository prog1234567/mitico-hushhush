'use strict';
/* =====================================================================
 * escenas-evento.js — Ver ocurrir los EVENTOS en el mapa (fase 9A).
 *
 * Cada evento (aleatorio, de historia, de viaje, de noche, de guerra, de
 * justicia, de revelación y la Noche del Despertar) se escenifica con el
 * mundo visible detrás:
 *   1. ENTRADA   lo que pasa antes de decidir (el oso sale de los árboles
 *                y se acerca; tres sombras rodean tu sitio…)
 *   2. DECISIÓN  la barra de opciones (dialog.js, modo «barra») con la
 *                escena viva detrás; la cámara deja la acción por encima
 *   3. RESULTADO según la opción elegida y su tirada (huyes y el oso te
 *                persigue, el fantasma se deshace en niebla…)
 *   4. SECUELAS  huellas en el suelo (rastro, zarpazos, ceniza, una
 *                tumba…) y los actores se marchan solos
 *
 * Es un sistema de GUIONES por PASOS basado en datos
 * (datos-escenas-evento.js): aparecer, mover, mirar, gesto, emoción,
 * burbuja, efecto, cámara, esperar, desaparecer, objeto, huella…
 * Los actores pueden ser el jugador, personajes reales (una copia suya
 * actúa y el original se oculta un momento), actores temporales del
 * ELENCO (oso, lobos, bandidos, fantasma…) u objetos.
 *
 * TODO ES VISUAL: el resultado del evento ya está decidido (con la
 * semilla de la partida) antes de verse; aquí solo se enseña. El azar
 * visual usa su propio generador (semilla de la partida + día + evento),
 * así que la misma partida se ve igual, y nunca toca Estado.aleatorio.
 *
 * Nunca bloquea más de unos segundos: un click o Espacio la salta (todo
 * llega a su estado final al instante), hay un tope por fase y un
 * vigilante que cierra una escena colgada. En el menú: escenas
 * completas, reducidas (más rápidas y cortas) o desactivadas.
 *
 * Los niños están protegidos: cualquier gesto violento con un niño se
 * cambia por un susto (y una huida).
 *
 * Uso (flow.js):
 *   const plan = EscenasEvento.preparar({ ev, ctx, vista });
 *   await EscenasEvento.entrada(plan);
 *   …Dialogo.mostrarEvento(vista, { barra: true })…
 *   await EscenasEvento.resultado(plan, { indice, exito, texto });
 *   …Dialogo.mostrarResultado(res, { barra: true })…
 *   EscenasEvento.cerrar(plan);
 *
 * Datos: datos-escenas-evento.js · Ajustes: ConfigMundo.escenasEvento
 * ===================================================================== */

const EscenasEvento = (() => {
  const C = () => ConfigMundo.escenasEvento;
  // Fase 9B: dentro de un edificio las escenas ocurren en la sala (interiores.js
  // responde dónde está cada uno); fuera, en el mapa, como siempre
  const Jugador = Interiores.espacio.jugador, Habitantes = Interiores.espacio.habitantes, Mundo = Interiores.espacio.mundo;
  const D = () => DatosEscenasEvento;
  const CONTORNO = '#1a1520';
  const MODOS = ['completas', 'reducidas', 'desactivadas'];
  const VIOLENTOS = new Set(['golpe', 'forcejeo', 'caida', 'rugir', 'retroceso', 'amenaza']);
  const PERSISTENTES = new Set(['caida', 'dormir', 'sentado', 'arrodillarse', 'agacharse', 'cojear', 'flotar', 'bailar']);
  const DURACION = { hablar: 0.9, amenaza: 0.8, rugir: 1, golpe: 0.7, forcejeo: 0.9, retroceso: 0.6, temblar: 0.7, alegria: 0.8, reverencia: 0.8, mano: 0.7, entrega: 0.8, susto: 0.6, levantar: 0.4 };
  const SUELO_PLANO = new Set(['rastro', 'zarpazo', 'mancha', 'ceniza', 'plumas']);
  const OBJETOS_QUE_SE_VAN = new Set(['antorcha', 'farol', 'carro', 'alfombra', 'estandarte', 'sello', 'amuleto']);

  let modoSinPartida = null;
  let plan = null;            // plan del evento en escena
  let escena = null;          // guion que se está reproduciendo
  let vigilante = null;
  const actores = new Map();  // nombre → actor (incluido 'jugador')
  const ocultos = new Set();  // personajes reales que actúan con una copia
  const particulas = [];
  const burbujas = [];
  const iconos = [];
  const huidas = new Map();   // mini eventos: id → { t, dur, dx, dy }
  const climaP = [];
  const efectos = {
    oscuridad: { v: 0, o: 0 }, niebla: { v: 0, o: 0, rgb: [210, 218, 226] },
    luz: { v: 0, o: 0, rgb: [255, 220, 150] }, clima: { tipo: null, v: 0, o: 0 }, destello: 0,
  };
  let foco = null;
  let zoom = 1, zoomObj = 1;
  let sacudida = 0;
  let tiempo = 0;
  let barras = 0;             // franjas de cine (0..1)
  let relojHuellas = 0;
  let niebla = null;          // lienzo de niebla (se crea una vez)
  const cacheSprites = new Map();
  const stats = { escenas: 0, saltadas: 0, porTope: 0, vigilante: 0, msActualizar: 0, msDibujar: 0, msDibujarFrame: 0, maxActores: 0, peorSeg: 0, ultima: null, miniEventos: 0 };

  /* =================================================================
   * MODO (completas | reducidas | desactivadas) Y GUARDADO
   * ================================================================= */
  const interfaz = () => (Estado.partida && Estado.partida.interfaz) || null;

  function modo() {
    const i = interfaz();
    const m = i ? i.escenasEvento : modoSinPartida;
    return MODOS.includes(m) ? m : C().modoPorDefecto;
  }

  function fijarModo(m) {
    if (!MODOS.includes(m)) return modo();
    const i = interfaz();
    if (i) i.escenasEvento = m; else modoSinPartida = m;
    return m;
  }

  /** Siguiente modo (botón del menú). */
  function alternarModo() { return fijarModo(MODOS[(MODOS.indexOf(modo()) + 1) % MODOS.length]); }

  /** Guardados antiguos: modo por defecto y huellas vacías. */
  function normalizar(partida) {
    if (!partida || !partida.interfaz) return;
    const i = partida.interfaz;
    if (!MODOS.includes(i.escenasEvento)) i.escenasEvento = C().modoPorDefecto;
    if (!Array.isArray(i.huellas)) i.huellas = [];
    i.huellas = i.huellas.filter((h) => h && typeof h.tipo === 'string' && Number.isFinite(h.x) && Number.isFinite(h.y) && !(h.hasta < partida.dia));
  }

  const velocidad = () => (modo() === 'reducidas' ? C().velocidadReducidas : 1);

  function puedeVer() {
    return !!Estado.partida && Mundo.generado && modo() !== 'desactivadas' &&
      !(typeof Vida !== 'undefined' && Vida.modoRapido);
  }

  /* =================================================================
   * UTILIDADES
   * ================================================================= */
  const facil = (t) => t * t * (3 - 2 * t);
  const lim = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dirHacia = (dx, dy) => Jugador.direccionHacia(dx, dy);

  function hashTexto(t) {
    let h = 2166136261;
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /** Generador visual reproducible: semilla de la partida + día + momento + evento. */
  function rngVisual(id) {
    const p = Estado.partida;
    return Util.crearRNG(hashTexto(`${p ? p.semilla : 0}|${p ? p.dia : 0}|${p ? p.momento : ''}|${id}`));
  }

  const elegir = (lista, rng) => (lista && lista.length ? lista[Math.floor(rng() * lista.length) % lista.length] : null);

  function frasesDe(texto) {
    const res = [];
    const re = /«([^»]{2,140})»/g;
    let m;
    while ((m = re.exec(texto || ''))) res.push(m[1]);
    return res;
  }

  function recortar(texto) {
    const t = String(texto || '').replace(/[«»]/g, '').replace(/\s+/g, ' ').trim();
    const max = C().burbujaLetras;
    return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
  }

  function primeraFrase(texto) {
    const t = String(texto || '').split('\n')[0];
    const m = t.match(/^[^.!?…]*[.!?…]/);
    return m ? m[0] : t;
  }

  /* =================================================================
   * CATEGORÍA Y REPARTO
   * ================================================================= */
  function esGuerra(ev) {
    if (!ev) return false;
    if (ev.condiciones && ev.condiciones.faseGuerra) return true;
    const t = JSON.stringify(ev.opciones || []);
    return t.includes('reputacionBando') || t.includes('tensionGuerra');
  }

  /** Categoría de escena de un evento (decide su plantilla de entrada). */
  function categoriaDe(ev) {
    if (!ev) return 'personal';
    if (ev.id === 'noche-despertar') return 'despertar';
    if (ev.nocturno) return 'noche';
    if (ev.viaje) return 'viaje';
    if (/^revelacion/.test(ev.id) || JSON.stringify(ev.opciones || []).includes('revelarRol')) return 'revelacion';
    if (ev.tipo === 'historia' || ev.prioritario) return 'historia';
    if (esGuerra(ev)) {
      const pista = pistaReparto(`${ev.titulo}\n${ev.texto}`);
      if (pista && pista.categoria) return pista.categoria;
      if (!pista || /^soldado/.test(pista.elenco[0])) return 'guerra';
    }
    return ['amenaza', 'sobrenatural', 'suerte', 'personal'].includes(ev.tipo) ? ev.tipo : 'personal';
  }

  function pistaReparto(texto) {
    return D().PISTAS.find((p) => p.elenco && p.re.test(texto)) || null;
  }

  /** Reparto deducido del texto (si no hay guion a mano). */
  function deducirReparto(p) {
    const texto = p.texto;
    if (p.actorReal) p.reparto.a = '@actor';
    const pista = pistaReparto(texto);
    if (p.categoria === 'guerra' && (!pista || !/^soldado/.test(pista.elenco[0]))) {
      Object.assign(p.reparto, p.actorReal ? { b: 'soldadoOasis' } : { a: 'soldadoPueblo', b: 'soldadoOasis' });
    } else if (pista) {
      const nombres = p.actorReal ? ['b', 'c'] : ['a', 'b', 'c'];
      pista.elenco.slice(0, nombres.length).forEach((ref, i) => { p.reparto[nombres[i]] = ref; });
    }
  }

  function deducirAmbiente(p) {
    for (const pista of D().PISTAS) {
      if (!pista.re.test(p.texto)) continue;
      if (pista.clima && !p.clima) p.clima = pista.clima;
      if (pista.relampago) p.relampago = true;
      if (pista.niebla && !p.niebla) p.niebla = pista.niebla;
      if (pista.objeto && !p.objeto) p.objeto = pista.objeto;
    }
  }

  /* =================================================================
   * PREPARAR UN PLAN
   * ================================================================= */
  /**
   * @param {{ ev?, ctx?, vista?, id?, categoria?, actor? }} o
   *   id: guion a usar (por defecto el id del evento) · actor: personaje del evento
   */
  function preparar(o = {}) {
    limpiar();
    const ev = o.ev || null;
    const ctx = o.ctx || {};
    const id = o.id || (ev && ev.id) || (o.vista && o.vista.id) || 'evento';
    const guion = D().GUIONES[id] || null;
    const categoria = o.categoria || categoriaDe(ev);
    const vista = o.vista || null;
    const texto = vista ? `${vista.titulo || ''}\n${vista.texto || ''}` : ev ? `${ev.titulo || ''}\n${ev.texto || ''}` : '';
    const rng = rngVisual(id);
    const j = Jugador.posicion();
    let frente = Jugador.dir === 'izquierda' ? -1 : Jugador.dir === 'derecha' ? 1 : (rng() < 0.5 ? -1 : 1);
    // Mejor hacia el lado con suelo libre
    if (!Mundo.puedeEstar(j.x + frente * 60, j.y) && Mundo.puedeEstar(j.x - frente * 60, j.y)) frente = -frente;
    const p = {
      id, ev, ctx, vista, guion, categoria, texto, rng, frente,
      origen: { x: j.x, y: j.y }, actorReal: o.actor || ctx.actor || null,
      reparto: {}, clima: null, relampago: false, niebla: 0, objeto: null,
      frases: frasesDe(texto), camara: null, info: null, cerrado: false,
      t0: performance.now(),
    };
    if (guion && guion.elenco) Object.assign(p.reparto, guion.elenco);
    else deducirReparto(p);
    deducirAmbiente(p);
    if (!guion || !guion.elenco || !guion.elenco.o) p.reparto.o = p.objeto ? 'obj:' + p.objeto : undefined;
    plan = p;
    return p;
  }

  /** Quita de golpe todo lo de una escena anterior (actores, efectos). */
  function limpiar() {
    if (escena) terminar(false);
    for (const a of actores.values()) if (a.personaje) ocultos.delete(a.personaje);
    actores.clear();
    ocultos.clear();
    burbujas.length = 0;
    iconos.length = 0;
    for (const k of ['oscuridad', 'niebla', 'luz']) efectos[k].o = 0;
    efectos.clima.o = 0;
    plan = null;
    foco = null;
    zoomObj = 1;
  }

  /* =================================================================
   * ACTORES
   * ================================================================= */
  function nuevoActor(nombre, datos) {
    const a = Object.assign({
      nombre, x: 0, y: 0, x0: 0, y0: 0, dir: 'abajo', lado: 1, frame: 0, dist: 0, destino: null,
      alfa: 0, alfaObj: 1, alfaVel: 4, dyCaida: 0, vyCaida: 0, gesto: null, persistente: null, levantando: null,
      saliendo: null, eliminar: false, ojos: 0, brillo: false, t: 0,
    }, datos);
    a.entidad = { get y() { return a.y + (a.esObjeto ? (a.sigue ? -1 : -2) : 0); }, dibujar: (g, cx, cy) => dibujarActor(a, g, cx, cy) };
    actores.set(nombre, a);
    stats.maxActores = Math.max(stats.maxActores, actores.size);
    return a;
  }

  /** El jugador como actor: se mueve con un desplazamiento visual. */
  function actorJugador() {
    let a = actores.get('jugador');
    if (!a) a = nuevoActor('jugador', { esJugador: true, offX: 0, offY: 0, alfa: 1, dir: Jugador.dir });
    return a;
  }

  /** Copia de un personaje real (el original se oculta mientras actúa). */
  function actorPersonaje(nombre, id) {
    const st = id && Mente.estado(id);
    const def = id && DatosPersonajes.porId(id);
    if (!st || !def || st.estado !== 'vivo') return null;
    const a = nuevoActor(nombre, {
      forma: 'persona', personaje: id, nino: Mente.esNino(id), def: { vel: 42, salida: 'volver' },
      apariencia: { especie: def.especie, color: def.color, pelaje: def.pelaje || null, nino: Mente.esNino(id) },
      accesorios: [],
    });
    const j = Jugador.posicion();
    const real = Habitantes.visible(id) ? Habitantes.dondeEsta(id) : null;
    if (real && Math.hypot(real.x - j.x, real.y - j.y) <= C().radioPersonajeReal) a.real = { x: real.x, y: real.y };
    ocultos.add(id);
    return a;
  }

  function actorTemporal(nombre, ref, def, rng) {
    const a = nuevoActor(nombre, { forma: def.forma, ref, def, nino: !!def.nino, brillo: !!def.brillo, accesorios: def.accesorios || [] });
    if (def.forma === 'persona') {
      a.apariencia = { especie: elegir(def.especies, rng) || 'zorro', color: elegir(def.ropas, rng) || '#6a6458', pelaje: def.pelajes ? elegir(def.pelajes, rng) : null, nino: !!def.nino };
    } else {
      a.paletaIdx = Math.floor(rng() * (def.paletas || [1]).length);
      a.paleta = (def.paletas || [{}])[a.paletaIdx];
    }
    return a;
  }

  function crearActor(nombre, sinTope = false) {
    if (!plan) return null;
    if (!sinTope && actores.size >= C().maxActores) return null;
    const ref = plan.reparto[nombre];
    if (!ref || typeof ref !== 'string') return null;
    if (ref === '@actor') return actorPersonaje(nombre, plan.actorReal);
    if (ref.startsWith('pj:')) return actorPersonaje(nombre, ref.slice(3));
    if (ref.startsWith('obj:')) return null;
    const def = D().ELENCO[ref];
    return def ? actorTemporal(nombre, ref, def, plan.rng) : null;
  }

  /** Actor por nombre (vivo en escena); 'jugador' siempre existe durante un plan. */
  function act(nombre) {
    if (nombre === 'jugador') return plan || actores.has('jugador') ? actorJugador() : null;
    const a = actores.get(nombre);
    return a && !a.eliminar && !a.saliendo ? a : null;
  }

  function posActor(a) {
    if (a.esJugador) return { x: Jugador.x + a.offX, y: Jugador.y + a.offY };
    return { x: a.x, y: a.y };
  }

  function fijarPos(a, x, y) {
    if (a.esJugador) { a.offX = x - Jugador.x; a.offY = y - Jugador.y; } else { a.x = x; a.y = y; }
  }

  const esNinoActor = (a) => !!a && !a.esJugador && !!a.nino;

  /* =================================================================
   * LUGARES
   * ================================================================= */
  function arbolCercano(desde, f, dist) {
    let mejor = null, mejorD = Infinity;
    for (const d of Mundo.decoradosMapa()) {
      if (!d.info || !d.info.arbol) continue;
      const dx = (d.x - desde.x) * f, dy = d.y - desde.y;
      if (dx < 24 || dx > 150 || Math.abs(dy) > 60) continue;
      const k = Math.abs(dx - dist) + Math.abs(dy) * 1.5;
      if (k < mejorD) { mejorD = k; mejor = d; }
    }
    return mejor ? { x: mejor.x, y: mejor.y + 5 } : null;
  }

  function caminoCercano(desde, f, dist) {
    const T = Mundo.T;
    const buenos = [T.CAMINO, T.EMPEDRADO, T.PUENTE].filter((v) => v != null);
    for (let d = dist; d >= 30; d -= 8) {
      for (const l of [0, -8, 8, -16, 16, -26, 26, -36, 36]) {
        const x = desde.x + f * d, y = desde.y + l;
        if (buenos.includes(Mundo.tipoEnPixel(x, y)) && Mundo.puedeEstar(x, y)) return { x, y };
      }
    }
    return null;
  }

  /** Resuelve un lugar (ver datos-escenas-evento.js) a un punto del mundo. */
  function punto(spec, s = {}) {
    if (!plan) return Jugador.posicion();
    const j0 = plan.origen, f = plan.frente;
    const dist = s.dist != null ? s.dist : C().distanciaEntrada;
    let b = null;
    if (spec && typeof spec === 'object') b = { x: spec.x, y: spec.y };
    else switch (spec || 'jugador') {
      case 'jugador': b = posActor(actorJugador()); break;
      case 'frente': case 'adelante': b = { x: j0.x + f * dist, y: j0.y }; break;
      case 'detras': b = { x: j0.x - f * dist, y: j0.y }; break;
      case 'izquierda': b = { x: j0.x - dist, y: j0.y }; break;
      case 'derecha': b = { x: j0.x + dist, y: j0.y }; break;
      case 'delante': b = { x: j0.x + f * 18, y: j0.y - 4 }; break;
      case 'cielo': b = { x: j0.x + f * dist * 0.5, y: j0.y }; break;
      case 'arboles': b = arbolCercano(j0, f, dist) || { x: j0.x + f * dist, y: j0.y }; break;
      case 'camino': b = caminoCercano(j0, f, dist) || { x: j0.x + f * dist, y: j0.y }; break;
      case 'centro': {
        const a = act('a') || act('b');
        const pj = posActor(actorJugador());
        b = a ? { x: (pj.x + a.x) / 2, y: (pj.y + a.y) / 2 } : { x: j0.x + f * 18, y: j0.y - 4 };
        break;
      }
      default: {
        const a = act(spec) || actores.get(spec);
        b = a ? posActor(a) : null;
      }
    }
    if (!b) return null;
    // Fase 9B: dentro de una sala, los actores no atraviesan las paredes
    return Interiores.limitarPunto({ x: b.x + (s.dx || 0), y: b.y + (s.dy || 0) + (s.lado || 0) });
  }

  /* =================================================================
   * REPRODUCIR UN GUION
   * ================================================================= */
  function reproducir(pasos, limiteSeg) {
    if (!plan || !puedeVer() || !pasos || !pasos.length) return Promise.resolve(false);
    if (escena) terminar(false);
    const lim = modo() === 'reducidas' ? Math.min(limiteSeg, C().maxReducidasSeg) : limiteSeg;
    stats.escenas++;
    return new Promise((res) => {
      escena = { pasos, i: 0, espera: 0, t: 0, limite: lim, resolver: res, inicio: performance.now(), id: plan.id };
      clearTimeout(vigilante);
      const esta = escena;
      vigilante = setTimeout(() => { if (escena === esta) { stats.vigilante++; saltar(); } }, C().vigilanteSeg * 1000);
      avanzar(0);
    });
  }

  /** Ejecuta los pasos que tocan (los "junto" arrancan a la vez que el siguiente). */
  function avanzar(dtEscena) {
    const e = escena;
    if (!e) return;
    e.espera -= dtEscena;
    let vueltas = 0;
    while (escena === e && e.espera <= 0 && e.i < e.pasos.length && vueltas++ < 60) {
      const paso = e.pasos[e.i++];
      let dur = 0;
      try { dur = ejecutar(paso) || 0; } catch (err) { console.warn('Paso de escena con error', paso, err); }
      // La última burbuja o emoción no retiene la escena: sigue a la vista
      // mientras se decide (o se lee el resultado)
      const ultimo = e.i >= e.pasos.length && (paso.paso === 'decir' || paso.paso === 'emocion');
      e.espera += paso.junto ? 0 : (paso.seg != null ? paso.seg : ultimo ? Math.min(dur, 0.35) : dur);
    }
  }

  function terminar(saltada) {
    const e = escena;
    if (!e) return;
    escena = null;
    clearTimeout(vigilante);
    const seg = (performance.now() - e.inicio) / 1000;
    stats.peorSeg = Math.max(stats.peorSeg, seg);
    stats.ultima = { id: e.id, seg: +seg.toFixed(2), saltada: !!saltada };
    if (e.resolver) e.resolver(true);
  }

  /** Salta la escena en curso: todo llega a su estado final al instante. */
  function saltar() {
    const e = escena;
    if (!e) return false;
    stats.saltadas++;
    while (e.i < e.pasos.length) {
      const paso = e.pasos[e.i++];
      try { instantaneo(paso); } catch (err) { console.warn('Paso de escena con error', paso, err); }
    }
    for (const a of actores.values()) acabarMovimiento(a);
    burbujas.length = Math.min(burbujas.length, 2);
    terminar(true);
    return true;
  }

  function acabarMovimiento(a) {
    if (a.destino) { fijarPos(a, a.destino.x, a.destino.y); a.destino = null; }
    a.alfa = a.saliendo ? a.alfa : a.alfaObj;
    a.dyCaida = 0;
    if (a.gesto && !PERSISTENTES.has(a.gesto.tipo)) a.gesto = null;
    a.levantando = null;
    if (a.recogidoPor) a.eliminar = true;
  }

  /** Aplica un paso sin animación (al saltar). */
  function instantaneo(s) {
    switch (s.paso) {
      case 'emocion': case 'decir': case 'efecto': case 'sacudida': case 'relampago': case 'esperar': return;
      case 'desaparecer': {
        const a = act(s.quien);
        if (a && !a.esJugador) quitar(a);
        return;
      }
      case 'camara': ejecutar(s); zoom = zoomObj; return;
      case 'luz': case 'oscuridad': case 'niebla': case 'clima': {
        ejecutar(s);
        const k = s.paso === 'clima' ? efectos.clima : efectos[s.paso];
        if (k) k.v = k.o;
        return;
      }
      default: {
        ejecutar(s);
        const a = s.quien ? (s.quien === 'jugador' ? actores.get('jugador') : actores.get(s.quien)) : null;
        if (a) acabarMovimiento(a);
      }
    }
  }

  /** Un niño nunca recibe ni hace un gesto violento: se asusta. */
  function proteger(s) {
    if (s.paso === 'gesto' && VIOLENTOS.has(s.gesto)) {
      const a = act(s.quien), t = s.a ? act(s.a) : null;
      if (esNinoActor(a)) return Object.assign({}, s, { gesto: 'susto' });
      if (esNinoActor(t)) return Object.assign({}, s, { gesto: 'hablar' });
    }
    if (s.paso === 'persigue' && esNinoActor(act(s.a))) return null;
    if (s.paso === 'efecto' && (s.tipo === 'chispas' || s.tipo === 'fuego') && (esNinoActor(act(s.en)) || esNinoActor(act(s.a)))) return null;
    return s;
  }

  function texto(t) {
    if (!t || !plan) return '';
    if (t === '@frase') return plan.frases[0] || '';
    if (t === '@frase2') return plan.frases[1] || '';
    if (t === '@opcion') return plan.info && plan.info.opcionTexto ? plan.info.opcionTexto : '';
    if (t === '@resultado') return plan.info && plan.info.texto ? primeraFrase(plan.info.texto) : '';
    return t;
  }

  function velDe(a, v) {
    if (v === 'correr') return C().velocidadCorrer;
    if (Number.isFinite(v)) return v;
    return (a.def && a.def.vel) || C().velocidadAndar;
  }

  /** Ejecuta un paso. @returns {number} segundos que hay que esperar */
  function ejecutar(paso) {
    if (!plan) return 0;
    const s = proteger(paso);
    if (!s) return 0;
    switch (s.paso) {
      case 'aparecer': {
        if (act(s.quien)) return 0;
        const a = crearActor(s.quien);
        if (!a) return 0;
        const pos = a.real || punto(s.en || 'frente', s);
        if (!pos) { quitar(a); return 0; }
        a.x = a.x0 = pos.x; a.y = a.y0 = pos.y;
        const j = posActor(actorJugador());
        a.dir = dirHacia(j.x - a.x, j.y - a.y);
        a.lado = j.x < a.x ? -1 : 1;
        if (s.dir) a.dir = s.dir;
        return entrar(a, a.real ? 'nada' : (s.efecto || (a.def && a.def.entrada) || 'camino'));
      }
      case 'mover': case 'persigue': case 'volver': {
        const a = act(s.quien);
        if (!a) return 0;
        const p = posActor(a);
        let dest = null;
        if (s.paso === 'volver') {
          dest = a.esJugador ? { x: Jugador.x, y: Jugador.y } : { x: a.x0, y: a.y0 };
        } else if (s.alejarse) {
          const de = punto(s.de || (a.esJugador ? 'a' : 'jugador')) || plan.origen;
          let vx = p.x - de.x, vy = p.y - de.y;
          const l = Math.hypot(vx, vy);
          if (l < 1) { vx = a.esJugador ? -plan.frente : plan.frente; vy = 0; } else { vx /= l; vy /= l; }
          dest = { x: p.x + vx * s.alejarse, y: p.y + vy * s.alejarse * 0.7 };
        } else {
          const t = punto(s.a || 'jugador', s);
          if (!t) return 0;
          let vx = p.x - t.x, vy = p.y - t.y;
          const d = Math.hypot(vx, vy);
          if (s.paso === 'persigue') {
            const k = Math.min(s.dist || 24, Math.max(0, d - 10));
            dest = d > 0.5 ? { x: p.x - (vx / d) * k, y: p.y - (vy / d) * k } : p;
          } else if (s.parar) {
            dest = d > s.parar ? { x: t.x + (vx / d) * s.parar, y: t.y + (vy / d) * s.parar } : p;
          } else dest = t;
        }
        const vel = velDe(a, s.vel);
        const d = Math.hypot(dest.x - p.x, dest.y - p.y);
        if (d < 0.5) return 0;
        // «volver» no retiene la escena: el regreso sigue mientras se lee
        a.destino = { x: dest.x, y: dest.y, vel, noEspera: s.paso === 'volver' };
        if (a.persistente && a.persistente.tipo !== 'cojear' && a.persistente.tipo !== 'flotar' && a.persistente.tipo !== 'bailar') levantar(a);
        return s.paso === 'volver' ? 0.2 : d / vel;
      }
      case 'mirar': {
        const a = act(s.quien);
        if (!a) return 0;
        const p = posActor(a);
        if (s.a === 'izquierda' || s.a === 'derecha' || s.a === 'arriba' || s.a === 'abajo') a.dir = s.a;
        else if (s.a === 'lejos') {
          const o = punto(a.esJugador ? 'a' : 'jugador') || plan.origen;
          a.dir = dirHacia(p.x - o.x, p.y - o.y);
        } else {
          const t = punto(s.a || 'jugador');
          if (t) a.dir = dirHacia(t.x - p.x, t.y - p.y);
        }
        if (a.dir === 'izquierda') a.lado = -1; else if (a.dir === 'derecha') a.lado = 1;
        return 0.2;
      }
      case 'gesto': {
        const a = act(s.quien);
        if (!a) return 0;
        const t = s.a ? punto(s.a) : null;
        if (t) {
          const p = posActor(a);
          a.dir = dirHacia(t.x - p.x, t.y - p.y);
          if (t.x !== p.x) a.lado = t.x < p.x ? -1 : 1;
        }
        if (s.gesto === 'levantar') { levantar(a); return DURACION.levantar; }
        const u = vectorHacia(a, t);
        if (PERSISTENTES.has(s.gesto)) {
          a.persistente = { tipo: s.gesto, t: 0, u };
          a.gesto = null;
          return s.dur || 0.45;
        }
        a.gesto = { tipo: s.gesto, t: 0, dur: s.dur || DURACION[s.gesto] || 0.8, u };
        if (s.gesto === 'rugir' || s.gesto === 'golpe') sacudida = Math.max(sacudida, s.gesto === 'rugir' ? 0.8 : 0.5);
        return a.gesto.dur;
      }
      case 'emocion': {
        const a = act(s.quien);
        if (!a || !s.icono) return 0;
        for (let i = iconos.length - 1; i >= 0; i--) if (iconos[i].quien === s.quien) iconos.splice(i, 1);
        iconos.push({ quien: s.quien, tipo: s.icono, t: 0, dur: 1.9 });
        return 0.35;
      }
      case 'decir': {
        const a = act(s.quien);
        const t = recortar(texto(s.texto));
        if (!a || !t) return 0;
        decir({ actor: s.quien }, t, s.dur);
        return Math.min(1.4, 0.55 + t.length * 0.022);
      }
      case 'efecto': {
        const n = s.n || 1;
        const en = punto(s.en || 'jugador', s);
        if (!en) return 0;
        const a = s.a ? punto(s.a) : null;
        for (let k = 0; k < n; k++) emitir(s.tipo, en.x, en.y, a);
        return s.tipo === 'monedas' ? 0.6 : 0.25;
      }
      case 'sacudida': sacudida = Math.max(sacudida, s.fuerza || 1.5); return 0.15;
      case 'relampago': efectos.destello = 1; sacudida = Math.max(sacudida, 1); return 0.3;
      case 'luz': if (s.rgb) efectos.luz.rgb = s.rgb; efectos.luz.o = s.fuerza != null ? s.fuerza : 0.3; return 0.1;
      case 'oscuridad': efectos.oscuridad.o = s.fuerza != null ? s.fuerza : 0.4; return 0.1;
      case 'niebla': if (s.rgb) efectos.niebla.rgb = s.rgb; efectos.niebla.o = s.fuerza != null ? s.fuerza : 0.5; return 0.1;
      case 'clima': {
        const tipo = s.tipo === '@clima' ? plan.clima : s.tipo;
        if (!tipo) { if (s.tipo === '@clima' && plan.niebla) efectos.niebla.o = plan.niebla; return 0; }
        efectos.clima.tipo = tipo;
        efectos.clima.o = s.fuerza != null ? s.fuerza : 0.8;
        if (s.tipo === '@clima' && plan.relampago) efectos.destello = 1;
        return 0.2;
      }
      case 'camara': {
        plan.camara = { seguir: s.seguir || null, punto: s.a && !s.seguir ? punto(s.a, s) : null };
        if (s.zoom) zoomObj = Math.min(s.zoom, C().zoomMax);
        return 0.2;
      }
      case 'esperar': return s.seg || 0.4;
      case 'desaparecer': {
        const a = act(s.quien);
        if (!a || a.esJugador) return 0;
        salir(a, s.efecto || (a.def && a.def.salida) || 'irse');
        return 0.45;
      }
      case 'objeto': {
        if (act(s.quien)) return 0;
        const ref = plan.reparto[s.quien];
        const tipo = s.tipo || (typeof ref === 'string' && ref.startsWith('obj:') ? ref.slice(4) : null);
        if (!tipo || !D().OBJETOS[tipo] || actores.size >= C().maxActores) return 0;
        const pos = punto(s.en || 'delante', s);
        if (!pos) return 0;
        const o = nuevoActor(s.quien, { esObjeto: true, tipoObjeto: tipo, x: pos.x, y: pos.y, x0: pos.x, y0: pos.y, alfa: 0, alfaVel: 6, brilla: s.brilla || !!D().OBJETOS[tipo].brilla, sigue: s.sigue || null, desfase: { x: s.dx || 0, y: s.dy || 0 } });
        if (s.cae) { o.dyCaida = -34; o.vyCaida = 0; }
        if (o.brilla) emitir('destello', pos.x, pos.y - 4);
        return s.cae ? 0.5 : 0.2;
      }
      case 'recoger': {
        const quien = act(s.quien), o = actores.get(s.objeto);
        if (!quien || !o || o.eliminar) return 0;
        o.recogidoPor = s.quien;
        o.recogerT = 0;
        return 0.4;
      }
      case 'huella': {
        const pos = punto(s.en || 'jugador', s);
        if (pos) anadirHuella(s.tipo, pos.x, pos.y, { obj: s.obj || null });
        return 0;
      }
      default: return 0;
    }
  }

  function vectorHacia(a, t) {
    if (!t) return { x: a.lado || 1, y: 0 };
    const p = posActor(a);
    const dx = t.x - p.x, dy = t.y - p.y, l = Math.hypot(dx, dy) || 1;
    return { x: dx / l, y: dy / l };
  }

  function levantar(a) {
    if (!a.persistente) return;
    a.levantando = { desde: poseGesto(a.persistente.tipo, 1, a.persistente.u, a, 9), t: 0 };
    a.persistente = null;
  }

  /** Efecto de entrada. @returns {number} s */
  function entrar(a, efecto) {
    a.alfa = 0; a.alfaObj = 1;
    switch (efecto) {
      case 'nada': a.alfa = 1; return 0.05;
      case 'arboles': a.alfaVel = 2.6; for (let k = 0; k < 2; k++) emitir('hojas', a.x, a.y - 14); return 0.45;
      case 'niebla': a.alfaVel = 1.1; emitir('niebla', a.x, a.y - 10); return 0.8;
      case 'luz': a.alfaVel = 1.4; emitir('luz', a.x, a.y - 6); emitir('destello', a.x, a.y - 14); return 0.7;
      case 'oscuridad': a.alfaVel = 0.9; a.ojos = 1.4; return 0.6;
      case 'cielo': a.alfa = 1; a.dyCaida = -90; a.vyCaida = 0; return 0.7;
      case 'suelo': a.alfaVel = 1.6; emitir('raices', a.x, a.y); return 0.6;
      default: a.alfaVel = 4; return 0.25;    // camino
    }
  }

  /** Efecto de salida: el actor se va solo y luego desaparece. */
  function salir(a, efecto) {
    if (a.esJugador || a.saliendo) return;
    const j = posActor(actorJugador());
    let ef = efecto;
    if (ef === 'volver' || (a.personaje && ef !== 'huir' && ef !== 'niebla' && ef !== 'luz')) {
      // Una copia vuelve a donde está el personaje real (o se marcha por el camino)
      const real = a.personaje && Habitantes.visible(a.personaje) ? Habitantes.dondeEsta(a.personaje) : null;
      if (real && Math.hypot(real.x - a.x, real.y - a.y) < 240) {
        a.saliendo = { efecto: 'volver', t: 0 };
        a.destino = { x: real.x, y: real.y, vel: velDe(a) };
        return;
      }
      ef = 'irse';
    }
    a.saliendo = { efecto: ef, t: 0 };
    a.persistente = a.persistente && (a.persistente.tipo === 'flotar' || a.persistente.tipo === 'bailar') ? a.persistente : null;
    a.gesto = null;
    if (ef === 'irse' || ef === 'huir' || ef === 'arboles') {
      let vx = a.x - j.x, vy = a.y - j.y;
      const l = Math.hypot(vx, vy) || 1;
      vx /= l; vy /= l;
      let dest = { x: a.x + vx * 90, y: a.y + vy * 40 };
      if (ef === 'arboles') { const t = arbolCercano({ x: a.x, y: a.y }, vx < 0 ? -1 : 1, 50); if (t) dest = { x: t.x + (vx < 0 ? -10 : 10), y: t.y - 6 }; emitir('hojas', a.x, a.y - 14); }
      a.destino = { x: dest.x, y: dest.y, vel: ef === 'huir' ? C().velocidadCorrer : velDe(a) };
      a.alfaObj = 0; a.alfaVel = ef === 'arboles' ? 1.1 : 0.9;
      a.retrasoFundido = ef === 'arboles' ? 0.4 : 0.8;
    } else if (ef === 'niebla') { a.alfaObj = 0; a.alfaVel = 1.2; emitir('niebla', a.x, a.y - 10); }
    else if (ef === 'luz') { a.alfaObj = 0; a.alfaVel = 1.5; emitir('luz', a.x, a.y - 8); emitir('destello', a.x, a.y - 16); }
    else if (ef === 'apagar') { a.alfaObj = 0; a.alfaVel = 4; emitir('chispas', a.x, a.y - 12); }
    else quitar(a);
  }

  function quitar(a) {
    a.eliminar = true;
    if (a.personaje) ocultos.delete(a.personaje);
    for (const [k, o] of actores) if (o === a) actores.delete(k);
  }

  /* =================================================================
   * FASES DE UN EVENTO
   * ================================================================= */
  function pasosEntrada(p) {
    if (p.guion && p.guion.entrada) return p.guion.entrada;
    return D().PLANTILLAS[p.categoria] || D().PLANTILLAS.personal;
  }

  /** Escena de entrada (antes de decidir). */
  function entrada(p) {
    if (!p || p !== plan || !puedeVer()) return Promise.resolve(false);
    actorJugador();
    return reproducir(pasosEntrada(p), C().maxEntradaSeg);
  }

  /** Intención de una opción de evento (luchar, huir, pagar, fuego…). */
  function intencionDe(p, indice) {
    const ev = p.ev;
    if (!ev || indice == null || indice < 0 || !ev.opciones) return 'ignorar';
    const v = typeof Motor.variante === 'function' ? Motor.variante(ev, p.ctx || {}) : ev;
    const op = (v.opciones || [])[indice];
    if (!op) return 'ignorar';
    const I = D().INTENCIONES;
    if (op.tirada && op.tirada.etiqueta && I.etiquetas[op.tirada.etiqueta]) return I.etiquetas[op.tirada.etiqueta];
    const ef = op.efectos || {};
    const sf = ef.sumarFlags || {};
    if (ef.gastarObjeto === 'fuego') return 'fuego';
    if (sf.provisiones < 0) return 'comida';
    const sucesos = [].concat(ef.suceso || []);
    if (sucesos.some((x) => x && x.tipo === 'robo' && x.autor === 'jugador')) return 'robar';
    for (const [re, k] of I.textos) if (re.test(op.texto || '')) return k;
    if (sf.monedas < 0) return 'pagar';
    if (sf.monedas > 0 || ef.darObjeto) return 'recoger';
    return op.tirada ? 'hablar' : 'aceptar';
  }

  function claves(p, info) {
    const r = info.exito === true ? 'exito' : info.exito === false ? 'fallo' : 'neutro';
    const lista = [];
    if (info.clave) lista.push(`${info.clave}.${r}`, info.clave);
    if (info.indice != null && info.indice >= 0) lista.push(`${info.indice}.${r}`, String(info.indice));
    const intencion = info.intencion || intencionDe(p, info.indice);
    lista.push(`${intencion}.${r}`, intencion);
    return { lista, r, intencion };
  }

  function buscar(fuentes, lista, comodin) {
    for (const f of fuentes) {
      if (!f) continue;
      for (const k of lista) if (f[k]) return { pasos: f[k], clave: k };
      if (comodin && f['*']) return { pasos: f['*'], clave: '*' };
    }
    return null;
  }

  /**
   * Escena del resultado (tras decidir).
   * @param {{ indice?, exito?, clave?, intencion?, texto? }} info
   */
  function resultado(p, info = {}) {
    if (!p || p !== plan || !puedeVer()) { if (p) p.info = info; return Promise.resolve(false); }
    const k = claves(p, info);
    const opcion = p.vista && p.vista.opciones ? p.vista.opciones.find((o) => o.indice === info.indice) : null;
    p.info = Object.assign({ opcionTexto: opcion ? opcion.texto.replace(/\s*\(.*?\)\s*$/, '') : '' }, info, { claves: k.lista });
    const R = D().RESULTADOS;
    const hallado = buscar([p.guion && p.guion.resultados, R[p.categoria], R.comun], k.lista, false) ||
      { pasos: R.comun[k.r] || R.comun.neutro, clave: k.r };
    p.info.claveUsada = hallado.clave;
    return reproducir(hallado.pasos, C().maxResultadoSeg);
  }

  /**
   * Cierra el evento: secuelas (huellas), los actores se marchan solos,
   * los efectos se apagan y la cámara vuelve al jugador. No bloquea.
   */
  function cerrar(p) {
    if (!p || p.cerrado) return;
    p.cerrado = true;
    if (escena && plan === p) saltar();
    if (plan === p && p.info && puedeVer()) {
      const lista = p.info.claves || [];
      const S = D().SECUELAS;
      const h = buscar([p.guion && p.guion.secuelas, S[p.categoria], S.comun], lista, true);
      if (h) for (const s of h.pasos) { try { ejecutar(s); } catch (err) { /* sin acción */ } }
    }
    if (plan !== p) return;
    // Los actores se marchan; los objetos sueltos se quedan como huella
    for (const a of [...actores.values()]) {
      if (a.esJugador || a.eliminar) continue;
      if (a.esObjeto) {
        if (a.recogidoPor) { quitar(a); continue; }
        if (a.sigue || OBJETOS_QUE_SE_VAN.has(a.tipoObjeto)) { a.saliendo = { efecto: 'fundido', t: 0 }; a.alfaObj = 0; a.alfaVel = 2.5; continue; }
        if (puedeVer()) anadirHuella('objeto', a.x, a.y, { obj: a.tipoObjeto });
        quitar(a);
        continue;
      }
      if (a.saliendo) continue;
      const sal = p.guion && p.guion.salidas && p.info ? p.guion.salidas[p.info.indice] : null;
      salir(a, sal || (a.def && a.def.salida) || 'irse');
    }
    // El jugador se queda donde ha acabado (si es suelo y no está de viaje)
    const j = actores.get('jugador');
    if (j) {
      j.gesto = null;
      if (j.persistente) levantar(j);
      const nx = Jugador.x + j.offX, ny = Jugador.y + j.offY;
      const viajando = Estado.partida && Estado.partida.viaje && Estado.partida.viaje.enCurso;
      if (Math.hypot(j.offX, j.offY) > 3 && !viajando && Mundo.puedeEstar(nx, ny) &&
          Mundo.biomaEn(nx, ny) === Viaje.zonaActual()) {
        Jugador.colocar(nx, ny);
        j.offX = 0; j.offY = 0;
      }
      j.saliendo = { efecto: 'jugador', t: 0 };
      j.destino = Math.hypot(j.offX, j.offY) > 0.5 ? { x: Jugador.x, y: Jugador.y, vel: C().velocidadAndar * 1.5 } : null;
    }
    for (const k of ['oscuridad', 'niebla', 'luz']) efectos[k].o = 0;
    efectos.clima.o = 0;
    zoomObj = 1;
    plan = null;
    foco = null;
  }

  /** Cancela todo (salir de la partida). */
  function cancelar() {
    if (escena) terminar(false);
    limpiar();
    particulas.length = 0;
    climaP.length = 0;
    huidas.clear();
    for (const k of ['oscuridad', 'niebla', 'luz']) efectos[k].v = 0;
    efectos.clima.v = 0;
    efectos.destello = 0;
    zoom = 1;
  }

  /* =================================================================
   * MINI EVENTOS ENTRE VECINOS (los llama escenas.js)
   * ================================================================= */
  /**
   * Burbujas de lo que se dicen y, si uno sale mal parado, se aparta
   * corriendo (los niños solo charlan: nunca hay violencia con ellos).
   */
  function miniEvento(a, b, animacion, resultado) {
    if (!puedeVer() || !a || !b) return;
    const j = Jugador.posicion(), pa = Habitantes.dondeEsta(a);
    if (!pa || Math.hypot(pa.x - j.x, pa.y - j.y) > C().radioMiniEvento) return;
    stats.miniEventos++;
    const nino = Mente.esNino(a) || Mente.esNino(b);
    const F = D().FRASES;
    const lista = nino ? F.nino : (F[animacion] || F.hablar);
    const par = lista[Math.floor(Math.random() * lista.length)];
    if (par[0]) decir({ npc: a }, par[0], null, 0.15);
    if (par[1]) decir({ npc: b }, par[1], null, 0.95);
    if (nino || resultado === 'neutro' || resultado === 'muerte' || !D().HUYEN_TRAS.includes(animacion)) return;
    const perdedor = resultado === 'exito' ? b : a;
    if (Mente.esNino(perdedor)) return;
    const pp = Habitantes.dondeEsta(perdedor), otro = Habitantes.dondeEsta(perdedor === a ? b : a);
    if (!pp || !otro) return;
    let vx = pp.x - otro.x, vy = pp.y - otro.y;
    const l = Math.hypot(vx, vy) || 1;
    vx /= l; vy /= l;
    const dx = vx * 34, dy = vy * 18;
    if (!Mundo.puedeEstar(pp.x + dx, pp.y + dy)) return;
    huidas.set(perdedor, { t: -2.1, dur: 0.75, dx, dy, x0: pp.x, y0: pp.y });
  }

  function decir(quien, textoB, dur, retraso = 0) {
    if (burbujas.length >= C().maxBurbujas) burbujas.shift();
    for (let i = burbujas.length - 1; i >= 0; i--) {
      const b = burbujas[i];
      if ((quien.actor && b.actor === quien.actor) || (quien.npc && b.npc === quien.npc)) burbujas.splice(i, 1);
    }
    const t = recortar(textoB);
    burbujas.push(Object.assign({ texto: t, t: -retraso, dur: dur || Math.max(C().burbujaSeg, t.length * 0.07) }, quien));
  }

  /* =================================================================
   * HUELLAS (secuelas visibles que se guardan un día)
   * ================================================================= */
  function listaHuellas() {
    const i = interfaz();
    if (!i) return null;
    if (!Array.isArray(i.huellas)) i.huellas = [];
    return i.huellas;
  }

  function anadirHuella(tipo, x, y, extra = {}) {
    const l = listaHuellas();
    const p = Estado.partida;
    if (!l || !p || !tipo) return;
    // Sin repetir la misma huella en el mismo sitio (p. ej. el tronco como secuela y como objeto)
    const igual = (h) => h.tipo === tipo ? (h.obj || null) === (extra.obj || null) : h.tipo === extra.obj || h.obj === tipo;
    if (l.some((h) => igual(h) && Math.abs(h.x - x) < 10 && Math.abs(h.y - y) < 10)) return;
    const dentro = Interiores.idActual();   // fase 9B: huellas de un interior, solo dentro de él
    l.push(Object.assign({ tipo, x: Math.round(x), y: Math.round(y), dia: p.dia, momento: p.momento, hasta: p.dia + C().huellasDias, ang: Math.round((Math.random() * 2 - 1) * 100) / 100 }, extra.obj ? { obj: extra.obj } : {}, dentro ? { interior: dentro } : {}));
    while (l.length > C().maxHuellas) l.shift();
  }

  /* =================================================================
   * PARTÍCULAS
   * ================================================================= */
  function emitir(tipo, x, y, hacia) {
    if (particulas.length > C().maxParticulas) return;
    const R = Math.random;
    const add = (p) => particulas.push(Object.assign({ vida: 0, g: 0, tam: 1, brilla: false }, p));
    switch (tipo) {
      case 'polvo': for (let k = 0; k < 10; k++) add({ x: x + (R() - 0.5) * 16, y: y - 2, vx: (R() - 0.5) * 34, vy: -8 - R() * 14, g: 25, dur: 0.5 + R() * 0.4, color: R() < 0.5 ? '#c9b48a' : '#a89878', tam: 2 }); break;
      case 'hojas': for (let k = 0; k < 9; k++) add({ x: x + (R() - 0.5) * 18, y: y - R() * 10, vx: (R() - 0.5) * 40, vy: -20 - R() * 20, g: 40, dur: 0.9 + R() * 0.5, color: ['#5a9646', '#7cb257', '#3c773b', '#d6b04a'][Math.floor(R() * 4)], tam: 2, hoja: true }); break;
      case 'chispas': for (let k = 0; k < 12; k++) { const a = R() * Math.PI * 2; add({ x, y: y - 10, vx: Math.cos(a) * 55, vy: Math.sin(a) * 38 - 12, g: 60, dur: 0.3 + R() * 0.25, color: R() < 0.5 ? '#fff6c0' : '#ffb84a', brilla: true }); } break;
      case 'fuego': for (let k = 0; k < 14; k++) add({ x: x + (R() - 0.5) * 12, y: y - 2, vx: (R() - 0.5) * 12, vy: -22 - R() * 26, dur: 0.5 + R() * 0.5, color: ['#ffd84a', '#ff9a3a', '#ff5a2a'][Math.floor(R() * 3)], tam: 2, brilla: true }); break;
      case 'destello': for (let k = 0; k < 5; k++) add({ x: x + (R() - 0.5) * 16, y: y - 4 + (R() - 0.5) * 10, vx: 0, vy: -10, dur: 0.6 + R() * 0.3, color: '#ffffff', cruz: true, brilla: true }); break;
      case 'luz': for (let k = 0; k < 12; k++) add({ x: x + (R() - 0.5) * 24, y: y + 4 - R() * 12, vx: (R() - 0.5) * 4, vy: -14 - R() * 14, dur: 1 + R() * 0.7, color: R() < 0.5 ? '#fff1a8' : '#d8f0ff', brilla: true }); break;
      case 'corazones': for (let k = 0; k < 6; k++) add({ x: x + (R() - 0.5) * 18, y: y - 14 - R() * 6, vx: (R() - 0.5) * 8, vy: -14 - R() * 8, dur: 1.2 + R() * 0.4, color: '#f48ab0', corazon: true, brilla: true }); break;
      case 'lagrimas': for (let k = 0; k < 4; k++) add({ x: x + (R() - 0.5) * 8, y: y - 18, vx: (R() - 0.5) * 10, vy: -6, g: 60, dur: 0.7, color: '#8fd0ff' }); break;
      case 'agua': for (let k = 0; k < 8; k++) add({ x: x + (R() - 0.5) * 10, y: y - 4, vx: (R() - 0.5) * 30, vy: -30 - R() * 20, g: 120, dur: 0.6, color: '#8fd0ff' }); break;
      case 'niebla': for (let k = 0; k < 7; k++) add({ x: x + (R() - 0.5) * 26, y: y + (R() - 0.5) * 10, vx: (R() - 0.5) * 10, vy: -3 - R() * 3, dur: 1.2 + R() * 0.6, color: '#e4ecf2', tam: 4 + Math.floor(R() * 3), nube: true }); break;
      case 'humo': for (let k = 0; k < 8; k++) add({ x: x + (R() - 0.5) * 12, y: y - 6, vx: (R() - 0.5) * 6, vy: -10 - R() * 10, dur: 1.4 + R() * 0.8, color: R() < 0.5 ? '#6a6a70' : '#8a8a90', tam: 3 + Math.floor(R() * 3), nube: true }); break;
      case 'plumas': for (let k = 0; k < 7; k++) add({ x: x + (R() - 0.5) * 16, y: y - 18, vx: (R() - 0.5) * 14, vy: 4 + R() * 6, dur: 1.6 + R() * 0.6, color: '#2f3346', tam: 2, hoja: true }); break;
      case 'raices': for (let k = 0; k < 14; k++) { const a = R() * Math.PI * 2, r = 8 + R() * 22; add({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.5, vx: 0, vy: -16 - R() * 20, dur: 0.9 + R() * 0.6, color: R() < 0.5 ? '#9cf5c6' : '#6ad08a', tam: 1, raya: 3 + Math.floor(R() * 3), brilla: true }); } break;
      case 'nieve': for (let k = 0; k < 14; k++) add({ x: x + (R() - 0.5) * 22, y: y - 6, vx: (R() - 0.5) * 40, vy: -18 - R() * 20, g: 40, dur: 0.7 + R() * 0.4, color: '#f4f8fb', tam: 2 }); break;
      case 'monedas': {
        const d = hacia || { x: x + 20, y };
        for (let k = 0; k < 7; k++) add({ x: x + (R() - 0.5) * 4, y: y - 12, vx: (d.x - x) * 1.5 + (R() - 0.5) * 12, vy: -48 - R() * 20, g: 140, dur: 0.6 + R() * 0.15, color: R() < 0.5 ? '#ffd84a' : '#e9b85c', tam: 2, brilla: true });
        break;
      }
      default: break;
    }
  }

  /* =================================================================
   * CADA FOTOGRAMA
   * ================================================================= */
  function actualizar(dtReal) {
    const t0 = performance.now();
    const dt = dtReal * velocidad();
    tiempo += dtReal;
    sacudida = Math.max(0, sacudida - dtReal * 5);
    efectos.destello = Math.max(0, efectos.destello - dtReal * 3);
    for (const k of ['oscuridad', 'niebla', 'luz']) {
      const e = efectos[k];
      e.v += (e.o - e.v) * (1 - Math.exp(-dt * 2.2));
      if (Math.abs(e.o - e.v) < 0.003) e.v = e.o;
    }
    const cl = efectos.clima;
    cl.v += (cl.o - cl.v) * (1 - Math.exp(-dt * 1.8));
    if (cl.v < 0.01 && cl.o === 0) { cl.v = 0; cl.tipo = cl.tipo && climaP.length ? cl.tipo : null; }
    zoom += (zoomObj - zoom) * (1 - Math.exp(-dtReal * 3));
    if (Math.abs(zoom - zoomObj) < 0.002) zoom = zoomObj;
    barras += ((escena ? 1 : 0) - barras) * (1 - Math.exp(-dtReal * 8));

    if (escena) {
      escena.t += dtReal;
      avanzar(dt);
      if (escena && escena.i >= escena.pasos.length && escena.espera <= 0 && !hayMovimiento()) terminar(false);
      else if (escena && escena.t > escena.limite) {
        stats.porTope++;
        const mov = [...actores.values()].filter((x) => !x.saliendo && (x.destino || x.alfa !== x.alfaObj || x.dyCaida < 0 || x.levantando || x.recogidoPor)).map((x) => x.nombre);
        stats.ultimoTope = { id: escena.id, paso: escena.i, de: escena.pasos.length, espera: +escena.espera.toFixed(2), moviendo: mov };
        saltar();
      }
    }

    for (const a of [...actores.values()]) actualizarActor(a, dt);
    for (let i = iconos.length - 1; i >= 0; i--) if ((iconos[i].t += dt) >= iconos[i].dur) iconos.splice(i, 1);
    for (let i = burbujas.length - 1; i >= 0; i--) if ((burbujas[i].t += dt) >= burbujas[i].dur) burbujas.splice(i, 1);
    for (let i = particulas.length - 1; i >= 0; i--) {
      const p = particulas[i];
      p.vida += dt;
      if (p.vida >= p.dur) { particulas.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
      if (p.hoja) p.x += Math.sin(p.vida * 8) * 0.4;
    }
    actualizarHuidas(dtReal);
    actualizarClima(dtReal);
    actualizarFoco();
    // Huellas caducadas (una vez cada pocos segundos)
    relojHuellas += dtReal;
    if (relojHuellas > 3) {
      relojHuellas = 0;
      const l = listaHuellas(), p = Estado.partida;
      if (l && p) for (let i = l.length - 1; i >= 0; i--) if (l[i].hasta < p.dia) l.splice(i, 1);
    }
    stats.msActualizar = stats.msActualizar * 0.9 + (performance.now() - t0) * 0.1;
  }

  function hayMovimiento() {
    for (const a of actores.values()) {
      if (a.saliendo) continue;
      if ((a.destino && !a.destino.noEspera) || (a.alfa !== a.alfaObj) || a.dyCaida < 0 || a.levantando || a.recogidoPor) return true;
    }
    return false;
  }

  function actualizarActor(a, dt) {
    a.t += dt;
    // Movimiento
    if (a.destino) {
      const p = posActor(a);
      const dx = a.destino.x - p.x, dy = a.destino.y - p.y, d = Math.hypot(dx, dy);
      const paso = a.destino.vel * dt;
      if (d <= paso) { fijarPos(a, a.destino.x, a.destino.y); a.destino = null; a.dist += d; }
      else { fijarPos(a, p.x + (dx / d) * paso, p.y + (dy / d) * paso); a.dist += paso; }
      if (d > 0.5) {
        const atras = a.esJugador && a.saliendo;   // el jugador vuelve a su sitio sin girarse
        if (!atras) a.dir = dirHacia(dx, dy);
        if (Math.abs(dx) > 0.5 && !atras) a.lado = dx < 0 ? -1 : 1;
      }
      a.frame = Math.floor(a.dist / 7) % 4;
    } else a.frame = 0;
    // Objetos que siguen a alguien (el carro, la antorcha en la mano)
    if (a.esObjeto && a.sigue) {
      const o = a.sigue === 'jugador' ? actores.get('jugador') : actores.get(a.sigue);
      if (o && !o.eliminar) {
        const p = posActor(o);
        const lado = o.lado || 1;
        if (a.tipoObjeto === 'carro') { a.x += (p.x - lado * 16 + a.desfase.x * 0 - a.x) * Math.min(1, dt * 6); a.y += (p.y - 1 - a.y) * Math.min(1, dt * 6); }
        else { a.x = p.x + lado * 6 + a.desfase.x; a.y = p.y + 1 + a.desfase.y; }
        if (o.saliendo && !a.saliendo) { a.saliendo = { efecto: 'fundido', t: 0 }; a.alfaObj = 0; a.alfaVel = Math.min(a.alfaVel, o.alfaVel || 1); }
      } else if (!a.saliendo) { a.saliendo = { efecto: 'fundido', t: 0 }; a.alfaObj = 0; a.alfaVel = 3; }
    }
    // Caída desde el cielo / objeto que cae
    if (a.dyCaida < 0) {
      a.vyCaida += 420 * dt;
      a.dyCaida = Math.min(0, a.dyCaida + a.vyCaida * dt);
      if (a.dyCaida === 0) { emitir('polvo', a.x, a.y); if (!a.esObjeto) sacudida = Math.max(sacudida, 1.2); }
    }
    // Recogido: vuela hasta quien lo recoge
    if (a.recogidoPor) {
      a.recogerT += dt;
      const q = a.recogidoPor === 'jugador' ? actores.get('jugador') : actores.get(a.recogidoPor);
      if (q) { const p = posActor(q); a.x += (p.x - a.x) * Math.min(1, dt * 10); a.y += (p.y - 8 - a.y) * Math.min(1, dt * 10); }
      a.alfa = Math.max(0, 1 - a.recogerT / 0.35);
      if (a.recogerT >= 0.35) { quitar(a); return; }
    }
    // Fundido de entrada / salida
    if (a.retrasoFundido > 0) a.retrasoFundido -= dt;
    else if (a.alfa !== a.alfaObj) {
      const v = a.alfaVel * dt;
      a.alfa = a.alfa < a.alfaObj ? Math.min(a.alfaObj, a.alfa + v) : Math.max(a.alfaObj, a.alfa - v);
    }
    if (a.ojos > 0) a.ojos -= dt;
    // Gestos
    if (a.gesto) { a.gesto.t += dt; if (a.gesto.t >= a.gesto.dur) a.gesto = null; }
    if (a.persistente) a.persistente.t += dt;
    if (a.levantando) { a.levantando.t += dt; if (a.levantando.t >= DURACION.levantar) a.levantando = null; }
    // Salida
    if (a.saliendo) {
      a.saliendo.t += dt;
      const s = a.saliendo;
      if (a.esJugador) {
        if (!a.destino && !a.levantando && !a.gesto) quitar(a);
      } else if (s.efecto === 'volver') {
        if (!a.destino || s.t > 8) quitar(a);
      } else if (a.alfa <= 0.01 || s.t > C().salidaSeg + 2) quitar(a);
    }
  }

  function actualizarHuidas(dt) {
    for (const [id, h] of huidas) {
      h.t += dt;
      if (h.t < 0) continue;
      if (h.t >= h.dur) {
        Habitantes.desplazar(id, h.x0 + h.dx, h.y0 + h.dy);
        huidas.delete(id);
      }
    }
  }

  function actualizarClima(dt) {
    const cl = efectos.clima;
    const vista = Mundo.vistaCamara();
    const W = vista.ancho, H = vista.alto;
    const objetivo = cl.tipo ? Math.round(150 * cl.v) : 0;
    const R = Math.random;
    while (cl.tipo && climaP.length < objetivo) {
      const t = cl.tipo;
      climaP.push({
        x: R() * (W + 60), y: R() * H * (climaP.length < 4 ? 1 : 0.1) - 10,
        vx: t === 'arena' ? -140 - R() * 80 : t === 'nieve' ? -30 - R() * 40 : t === 'lluvia' ? -30 : -20 - R() * 30,
        vy: t === 'arena' ? 8 + R() * 10 : t === 'nieve' ? 26 + R() * 24 : t === 'lluvia' ? 200 + R() * 60 : 22 + R() * 16,
        c: t === 'arena' ? (R() < 0.5 ? '#e0c088' : '#c9a46a') : t === 'nieve' ? '#f4f8fb' : t === 'lluvia' ? '#9ab8e0' : ['#7cb257', '#d6b04a', '#c47a3a', '#5a9646'][Math.floor(R() * 4)],
        f: R() * 6, t,
      });
    }
    for (let i = climaP.length - 1; i >= 0; i--) {
      const p = climaP[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t === 'hojas' || p.t === 'nieve') p.x += Math.sin(tiempo * 2 + p.f) * 0.3;
      if (p.y > H + 6 || p.x < -10) {
        if (climaP.length > objetivo || p.t !== cl.tipo) { climaP.splice(i, 1); continue; }
        p.x = p.t === 'arena' ? W + R() * 40 : R() * (W + 60);
        p.y = p.t === 'arena' ? R() * H : -6;
      }
    }
  }

  function actualizarFoco() {
    if (!plan || !plan.camara) { foco = null; return; }
    const c = plan.camara;
    let p = null;
    if (c.seguir) { const a = act(c.seguir); p = a ? posActor(a) : null; }
    if (!p) p = c.punto;
    if (!p) { foco = null; return; }
    // Con la barra de opciones abajo, la acción sube un poco
    const barra = typeof Dialogo !== 'undefined' && Dialogo.barra;
    const desp = barra ? Mundo.vistaCamara().alto * C().desplazarPorBarra / zoom : 0;
    foco = { x: p.x, y: p.y + desp };
  }

  /* =================================================================
   * POSES
   * ================================================================= */
  /** Pose de un gesto: { dx, dy, rot, escalaY, alfa }. s = progreso 0-1. */
  function poseGesto(tipo, s, u, a, tp) {
    const p = { dx: 0, dy: 0, rot: 0, escalaY: 1, alfa: 1 };
    const T = tiempo + (a && a.nombre ? a.nombre.length : 0);
    const lado = (u && u.x < 0) || (!u && a && a.lado < 0) ? -1 : 1;
    switch (tipo) {
      case 'hablar': p.dy = -Math.round(Math.abs(Math.sin(T * 12))); break;
      case 'amenaza': p.dx = u.x * 3 * facil(Math.min(1, s * 3)); p.dy = Math.sin(T * 18) * 0.7; break;
      case 'rugir': p.rot = -lado * 0.32 * Math.sin(Math.PI * Math.min(1, s * 1.2)); p.dx = (Math.random() - 0.5) * 1.2; break;
      case 'golpe': {
        const k = 0.45;
        const v = s < k * 0.7 ? -facil(s / (k * 0.7)) * 2 : s < k ? -2 + facil((s - k * 0.7) / (k * 0.3)) * 9 : 7 * (1 - facil((s - k) / (1 - k)));
        p.dx = u.x * v; p.dy = u.y * v * 0.6; break;
      }
      case 'forcejeo': p.dx = u.x * (2 + Math.sin(T * 28) * 1.6); p.dy = Math.sin(T * 21) * 0.8; p.rot = Math.sin(T * 17) * 0.08; break;
      case 'retroceso': { const v = -facil(Math.min(1, s * 2.5)) * 7; p.dx = u.x * v; p.dy = u.y * v * 0.5 - Math.sin(Math.min(1, s * 2.5) * Math.PI) * 3; break; }
      case 'susto': p.dy = -Math.sin(Math.PI * Math.min(1, s * 2.2)) * 5; p.dx = -u.x * 2 * Math.min(1, s * 3); break;
      case 'temblar': p.dx = (Math.random() - 0.5) * 1.6; break;
      case 'alegria': p.dy = -Math.abs(Math.sin(T * 10)) * 3; break;
      case 'reverencia': { const v = Math.sin(Math.min(1, s * 1.4) * Math.PI); p.rot = lado * 0.3 * v; p.dy = v; break; }
      case 'mano': case 'entrega': { const m = Math.sin(Math.PI * Math.min(1, s)); p.dx = u.x * 3 * m; p.dy = u.y * 2 * m; break; }
      // Persistentes (s ya no importa: tp = segundos desde que empezó)
      case 'caida': { const c = facil(Math.min(1, tp / 0.35)); p.rot = -lado * (Math.PI / 2) * c; p.dx = -u.x * 5 * c; p.dy = 2 * c; break; }
      case 'dormir': { const c = facil(Math.min(1, tp / 0.4)); p.rot = (Math.PI / 2) * c * (a && a.lado < 0 ? -1 : 1); p.dy = c; break; }
      case 'agacharse': p.escalaY = 1 - 0.14 * facil(Math.min(1, tp * 4)); break;
      case 'arrodillarse': p.escalaY = 1 - 0.22 * facil(Math.min(1, tp * 3)); p.dy = facil(Math.min(1, tp * 3)); break;
      case 'sentado': p.escalaY = 1 - 0.24 * facil(Math.min(1, tp * 4)); break;
      case 'cojear': if (a && a.destino) { const f = Math.sin(T * 10); p.rot = f > 0 ? 0.08 : -0.02; p.dy = f > 0 ? 1 : 0; } break;
      case 'flotar': p.dy = -3 + Math.sin(T * 2.2) * 2; break;
      default: break;
    }
    return p;
  }

  function poseActor(a) {
    let p = { dx: 0, dy: 0, rot: 0, escalaY: 1, alfa: 1 };
    if (a.persistente) p = poseGesto(a.persistente.tipo, 1, a.persistente.u, a, a.persistente.t);
    if (a.levantando) {
      const k = 1 - facil(Math.min(1, a.levantando.t / DURACION.levantar));
      const d = a.levantando.desde;
      p = { dx: d.dx * k, dy: d.dy * k, rot: d.rot * k, escalaY: 1 - (1 - d.escalaY) * k, alfa: 1 };
    }
    if (a.gesto) {
      const g = poseGesto(a.gesto.tipo, a.gesto.t / a.gesto.dur, a.gesto.u, a, a.gesto.t);
      p.dx += g.dx; p.dy += g.dy; p.rot += g.rot; p.escalaY *= g.escalaY;
    }
    if (a.forma === 'fantasma' || a.forma === 'espiritu' || a.forma === 'luces') p.dy += -3 + Math.sin(tiempo * 2.2 + a.x) * 2;
    else if (!a.destino && !a.esObjeto && !a.persistente && !a.gesto && (a.forma === 'oso' || a.forma === 'lobo' || a.forma === 'camello' || a.forma === 'ciervo')) {
      p.dy += Math.sin(tiempo * 3 + a.x) > 0.6 ? -0.5 : 0;   // respira
    }
    return p;
  }

  /** Pose del jugador o de un personaje real (player.js / habitantes.js vía Escenas.pose). */
  function pose(id) {
    if (id === 'jugador') {
      const a = actores.get('jugador');
      if (a && !a.eliminar) {
        const p = poseActor(a);
        return {
          dx: a.offX + p.dx, dy: a.offY + p.dy, rot: p.rot, alfa: 1, escalaY: p.escalaY,
          dir: a.dir, frame: a.destino ? a.frame : 0, enEscena: true, ox: a.offX, oy: a.offY,
        };
      }
      // Secuela: si está herido, cojea al andar
      const p = Estado.partida;
      if (p && p.flags && p.flags.herido && Jugador.enRuta) {
        const f = Math.sin(tiempo * 11);
        return { dx: 0, dy: f > 0 ? 1 : 0, rot: f > 0 ? 0.07 : -0.02, alfa: 1, escalaY: 1 };
      }
      return null;
    }
    const h = huidas.get(id);
    if (h && h.t >= 0) {
      const k = facil(Math.min(1, h.t / h.dur));
      return { dx: h.dx * k, dy: h.dy * k, ox: h.dx * k, oy: h.dy * k, rot: 0, alfa: 1, escalaY: 1, dir: dirHacia(h.dx, h.dy), frame: Math.floor(tiempo * 12) % 4 };
    }
    return null;
  }

  /* =================================================================
   * DIBUJO: SPRITES DEL ELENCO (desde código, en caché)
   * ================================================================= */
  /** Pinta un sprite con contorno oscuro (igual que player.js). */
  function sprite(clave, w, h, pintar) {
    let lz = cacheSprites.get(clave);
    if (lz) return lz;
    const base = Util.crearLienzo(w + 2, h + 2);
    const gb = base.getContext('2d');
    pintar((x, y, ww, hh, c) => { gb.fillStyle = c; gb.fillRect(1 + x, 1 + y, ww, hh); });
    lz = Util.crearLienzo(w + 2, h + 2);
    const g = lz.getContext('2d');
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.drawImage(base, dx, dy);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = CONTORNO;
    g.fillRect(0, 0, w + 2, h + 2);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(base, 0, 0);
    cacheSprites.set(clave, lz);
    return lz;
  }

  /** Espejo: pinta mirando a la derecha; si lado < 0, refleja. */
  const espejo = (P, w, lado) => (lado < 0 ? (x, y, ww, hh, c) => P(w - x - ww, y, ww, hh, c) : P);

  const FORMAS = {
    oso: { w: 32, h: 22, ax: 16, ay: 21, pintar(P0, c, f, lado) {
      const P = espejo(P0, 32, lado);
      const l1 = f === 1 ? 1 : 0, l2 = f === 3 ? 1 : 0;
      P(7, 15 - l1, 3, 6, c.oscuro); P(20, 15 - l2, 3, 6, c.oscuro);
      P(5, 7, 21, 9, c.pelo); P(7, 6, 15, 1, c.pelo); P(16, 4, 7, 3, c.pelo);
      P(7, 14, 17, 2, c.oscuro); P(8, 7, 9, 1, c.claro); P(17, 5, 4, 1, c.claro);
      P(11, 15 - l2, 3, 6, c.pelo); P(24, 15 - l1, 3, 6, c.pelo);
      P(11, 20 - l2, 3, 1, '#241812'); P(24, 20 - l1, 3, 1, '#241812');
      P(23, 6, 7, 7, c.pelo); P(23, 4, 2, 2, c.pelo); P(27, 4, 2, 2, c.pelo); P(24, 5, 1, 1, c.oscuro);
      P(28, 9, 4, 3, c.claro); P(31, 9, 1, 1, '#1a1012'); P(27, 8, 1, 1, '#120c0c'); P(29, 11, 2, 1, '#3a2418');
      P(3, 8, 2, 2, c.pelo);
    } },
    lobo: { w: 26, h: 16, ax: 13, ay: 15, pintar(P0, c, f, lado) {
      const P = espejo(P0, 26, lado);
      const l1 = f === 1 ? 1 : 0, l2 = f === 3 ? 1 : 0;
      P(0, 4, 2, 2, c.claro); P(1, 5, 5, 2, c.pelo);
      P(6, 10 - l1, 2, 5, c.oscuro); P(17, 10 - l2, 2, 5, c.oscuro);
      P(5, 6, 16, 5, c.pelo); P(6, 5, 13, 1, c.oscuro); P(7, 10, 12, 1, c.claro);
      P(9, 10 - l2, 2, 5, c.pelo); P(20, 10 - l1, 2, 5, c.pelo);
      P(19, 3, 5, 5, c.pelo); P(19, 1, 1, 2, c.oscuro); P(22, 1, 1, 2, c.oscuro);
      P(23, 5, 3, 2, c.claro); P(25, 5, 1, 1, '#111'); P(22, 4, 1, 1, '#1a1520');
    } },
    camello: { w: 30, h: 30, ax: 15, ay: 29, pintar(P0, c, f, lado) {
      const P = espejo(P0, 30, lado);
      const l1 = f === 1 ? 1 : 0, l2 = f === 3 ? 1 : 0;
      P(9, 17 - l1, 2, 12, c.oscuro); P(19, 17 - l2, 2, 12, c.oscuro);
      P(5, 12, 2, 4, c.oscuro);
      P(7, 11, 18, 7, c.pelo); P(11, 7, 8, 4, c.pelo); P(13, 6, 4, 1, c.pelo); P(12, 8, 6, 1, c.claro);
      P(10, 10, 10, 3, c.manta); P(10, 12, 10, 1, Util.ajustar(c.manta, -0.25)); P(14, 10, 2, 3, '#e9b85c');
      P(12, 17 - l2, 2, 12, c.pelo); P(22, 17 - l1, 2, 12, c.pelo);
      P(24, 6, 3, 8, c.pelo); P(24, 2, 6, 4, c.pelo); P(28, 4, 2, 2, c.claro); P(26, 3, 1, 1, '#1a1520'); P(24, 1, 1, 1, c.oscuro);
    } },
    ciervo: { w: 28, h: 34, ax: 14, ay: 33, pintar(P0, c, f, lado) {
      const P = espejo(P0, 28, lado);
      const l1 = f === 1 ? 1 : 0, l2 = f === 3 ? 1 : 0;
      P(8, 22 - l1, 2, 11, c.oscuro); P(18, 22 - l2, 2, 11, c.oscuro);
      P(5, 15, 2, 3, c.claro);
      P(6, 15, 18, 8, c.pelo); P(8, 22, 14, 1, c.claro); P(7, 15, 14, 1, c.claro);
      P(11, 22 - l2, 2, 11, c.pelo); P(21, 22 - l1, 2, 11, c.pelo);
      P(20, 9, 4, 8, c.pelo); P(21, 7, 6, 5, c.pelo); P(26, 9, 2, 2, c.claro); P(24, 8, 1, 1, '#2a4a6a');
      // Cornamenta helada
      P(22, 1, 1, 6, c.cuerno); P(20, 2, 2, 1, c.cuerno); P(19, 0, 1, 2, c.cuerno); P(23, 3, 2, 1, c.cuerno);
      P(25, 0, 1, 7, c.cuerno); P(26, 2, 2, 1, c.cuerno); P(27, 0, 1, 2, c.cuerno);
    } },
    fantasma: { w: 18, h: 26, ax: 9, ay: 25, pintar(P0, c, f, lado) {
      const P = espejo(P0, 18, lado);
      P(5, 2, 8, 2, c.cuerpo); P(4, 4, 10, 2, c.cuerpo); P(3, 6, 12, 13, c.cuerpo);
      for (let i = 0; i < 6; i++) P(3 + i * 2, 19 + ((i + f) % 2), 2, 3 - ((i + f) % 2), c.cuerpo);
      P(12, 6, 2, 12, Util.ajustar(c.cuerpo, -0.15)); P(5, 4, 3, 1, '#ffffff');
      P(6, 9, 2, 2, c.ojos); P(10, 9, 2, 2, c.ojos); P(8, 13, 2, 2, '#5a6070');
    } },
    espiritu: { w: 22, h: 38, ax: 11, ay: 37, pintar(P0, c, f) {
      const P = P0;
      P(7, 32, 2, 5, c.cuerpo); P(13, 32, 2, 5, c.cuerpo); P(4, 36, 5, 1, c.cuerpo); P(13, 36, 5, 1, c.cuerpo);
      P(7, 14, 8, 19, c.cuerpo); P(6, 16, 10, 12, c.cuerpo); P(8, 15, 2, 16, Util.ajustar(c.cuerpo, 0.18));
      P(4, 16 + (f % 2), 2, 10, c.cuerpo); P(16, 16 + ((f + 1) % 2), 2, 10, c.cuerpo);
      P(7, 6, 8, 8, c.cuerpo); P(8, 9, 2, 1, c.luz); P(12, 9, 2, 1, c.luz);
      P(6, 1, 1, 5, c.cuerpo); P(4, 2, 2, 1, c.cuerpo); P(5, 0, 1, 1, c.cuerpo);
      P(15, 1, 1, 5, c.cuerpo); P(16, 2, 2, 1, c.cuerpo); P(16, 0, 1, 1, c.cuerpo);
      P(5, 15, 3, 2, c.hojas); P(14, 20, 3, 2, c.hojas); P(8, 4, 2, 1, c.hojas); P(12, 5, 2, 1, c.hojas); P(9, 26, 3, 2, c.hojas);
      P(10, 18, 2, 3, c.luz);
    } },
  };

  function spriteForma(a) {
    const F = FORMAS[a.forma];
    if (!F) return null;
    const lado = a.lado < 0 ? -1 : 1;
    const frame = a.forma === 'fantasma' || a.forma === 'espiritu' ? Math.floor(tiempo * 3 + a.x) % 4 : a.frame;
    const clave = `${a.forma}|${a.ref}|${a.paletaIdx}|${lado}|${frame}`;
    return { lz: sprite(clave, F.w, F.h, (P) => F.pintar(P, a.paleta || {}, frame, lado)), F };
  }

  /* ---------- Accesorios de las figuras (sobre el dibujo de personaje) ---------- */
  function accesorios(g, a, dir) {
    const lado = dir === 'izquierda' ? -1 : 1;
    const frente = dir === 'abajo', espalda = dir === 'arriba', perfil = dir === 'izquierda' || dir === 'derecha';
    const ropa = a.apariencia.color;
    const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(perfil && lado < 0 ? -x - w : x, y, w, h); };
    const n = a.apariencia.nino ? 0.8 : 1;
    if (n !== 1) g.scale(n, 0.78);
    for (const ac of a.accesorios) {
      switch (ac) {
        case 'panuelo':
          if (frente) { R(-5, -17, 10, 3, '#7a2a2a'); R(-5, -17, 10, 1, '#9a3a32'); }
          else if (perfil) { R(0, -17, 8, 3, '#7a2a2a'); R(-3, -18, 2, 4, '#5a1e1e'); }
          else R(-5, -17, 10, 1, '#7a2a2a');
          break;
        case 'capucha': {
          const c = Util.ajustar(ropa, -0.25);
          if (frente) { R(-6, -25, 12, 3, c); R(-6, -22, 2, 8, c); R(4, -22, 2, 8, c); }
          else if (perfil) { R(-5, -25, 10, 3, c); R(-5, -22, 3, 9, c); }
          else R(-6, -25, 12, 11, c);
          break;
        }
        case 'casco':
          R(-5, -26, 10, 3, '#9aa0a8'); R(-6, -23, 12, 1, '#6a7078'); R(-2, -27, 3, 1, '#c8ced6');
          break;
        case 'turbante':
          R(-5, -26, 10, 4, '#f1e8d0'); R(-5, -24, 10, 1, '#d6cbb0'); if (perfil || espalda) R(-6, -22, 2, 4, '#f1e8d0');
          break;
        case 'sombrero':
          R(-7, -22, 14, 1, '#4a3420'); R(-4, -26, 8, 4, '#5a3e26'); R(-4, -23, 8, 1, '#8a3a32');
          break;
        case 'lanza':
          R(perfil ? 5 : 6, -32, 1, 30, '#8a6442'); R(perfil ? 4 : 5, -35, 3, 3, '#d8dde4');
          break;
        case 'escudo':
          if (!espalda) { R(perfil ? 1 : -9, -15, 5, 7, Util.ajustar(ropa, -0.3)); R(perfil ? 2 : -8, -14, 3, 5, ropa); R(perfil ? 3 : -7, -12, 1, 1, '#e6c160'); }
          break;
        case 'mochila':
          if (perfil) R(-7, -15, 3, 7, '#6a4a2f'); else if (espalda) R(-4, -15, 8, 8, '#6a4a2f'); else { R(-5, -13, 1, 5, '#5a3922'); R(4, -13, 1, 5, '#5a3922'); }
          break;
        case 'baston':
          R(perfil ? 6 : 7, -17, 1, 17, '#7a5a3a');
          break;
        case 'venda':
          R(-5, -22, 10, 2, '#f1e8d0'); if (perfil) R(1, -6, 3, 2, '#f1e8d0');
          break;
        case 'antorcha': {
          R(perfil ? 6 : 7, -15, 1, 8, '#6a4a2f');
          const fl = Math.floor(tiempo * 10) % 2;
          R(perfil ? 5 : 6, -18 - fl, 3, 3, '#ff9a3a'); R(perfil ? 6 : 7, -19 - fl, 1, 2, '#ffd84a');
          break;
        }
        case 'saco':
          if (perfil) R(-8, -17, 5, 7, '#b8a27a'); else R(-7, -17, 5, 6, '#b8a27a');
          break;
        case 'cuerda':
          R(2, -9, 3, 3, '#a8865a'); R(3, -8, 1, 1, '#6a4a2f');
          break;
        case 'cartas':
          R(perfil ? -2 : 3, -10, 4, 4, '#8a6442'); R(perfil ? -1 : 4, -11, 2, 2, '#f1e8d0');
          break;
        default: break;
      }
    }
  }

  /* ---------- Objetos ---------- */
  function dibujarObjeto(g, tipo, x, y) {
    const P = (dx, dy, w, h, c) => { g.fillStyle = c; g.fillRect(x + dx, y + dy, w, h); };
    const fl = Math.floor(tiempo * 10) % 2;
    switch (tipo) {
      case 'hatillo': P(-5, -6, 10, 6, CONTORNO); P(-4, -5, 8, 4, '#c9a46a'); P(-1, -8, 2, 3, '#c9a46a'); P(-2, -5, 4, 1, '#8a6442'); break;
      case 'pan': P(-4, -4, 8, 4, CONTORNO); P(-3, -4, 6, 3, '#d9a64a'); P(-2, -4, 4, 1, '#f0c870'); break;
      case 'monedas': P(-4, -3, 8, 3, CONTORNO); P(-3, -3, 2, 2, '#ffd84a'); P(0, -3, 2, 2, '#e9b85c'); P(-1, -5, 2, 2, '#ffd84a'); break;
      case 'colmena': P(-4, -9, 8, 9, CONTORNO); P(-3, -8, 6, 7, '#e0a838'); P(-3, -6, 6, 1, '#a8782a'); P(-3, -3, 6, 1, '#a8782a'); P(-1, -2, 2, 1, '#3a2418'); break;
      case 'antorcha': P(-1, -10, 2, 9, '#6a4a2f'); P(-2, -14 - fl, 4, 4, '#ff9a3a'); P(-1, -15 - fl, 2, 2, '#ffd84a'); break;
      case 'farol': P(-3, -8, 6, 8, CONTORNO); P(-2, -7, 4, 6, '#3a2a1e'); P(-1, -6, 2, 4, fl ? '#ffd84a' : '#ffb84a'); break;
      case 'carta': case 'legajo': P(-4, -5, 8, 5, CONTORNO); P(-3, -4, 6, 3, '#f1e8d0'); P(-1, -3, 2, 1, '#c9553f'); break;
      case 'estandarte': P(-1, -30, 1, 30, '#6a4a2f'); P(0, -30, 9, 6, '#44609e'); P(0, -26, 9, 1, '#e6c160'); P(3, -29, 3, 2, '#e6c160'); break;
      case 'tronco': P(-14, -6, 28, 6, CONTORNO); P(-13, -5, 26, 4, '#6b4a2f'); P(-13, -5, 26, 1, '#8a6442'); P(-14, -5, 3, 4, '#a8865a'); P(-13, -4, 1, 2, '#6b4a2f'); break;
      case 'carro': P(-11, -13, 22, 9, CONTORNO); P(-10, -12, 20, 7, '#b8463c'); P(-10, -12, 20, 2, '#d99a3a'); P(-6, -16, 12, 4, '#3f8f7a'); P(-8, -5, 5, 5, CONTORNO); P(4, -5, 5, 5, CONTORNO); P(-7, -4, 3, 3, '#8a6442'); P(5, -4, 3, 3, '#8a6442'); break;
      case 'alfombra': P(-10, -4, 20, 4, CONTORNO); P(-9, -3, 18, 2, '#c9553f'); P(-9, -3, 18, 1, '#e9b85c'); P(-6, -7, 4, 4, '#d99a3a'); P(2, -6, 5, 3, '#7d5096'); break;
      case 'sello': P(-3, -4, 6, 4, CONTORNO); P(-2, -4, 4, 3, '#e6c160'); P(-1, -3, 2, 1, '#a8782a'); break;
      case 'piedra': P(-5, -6, 10, 6, CONTORNO); P(-4, -5, 8, 5, '#8a8f96'); P(-3, -4, 3, 1, '#b8bcc2'); P(-1, -3, 3, 1, '#2f3346'); break;
      case 'lanzaRota': P(-8, -3, 10, 1, '#8a6442'); P(2, -4, 2, 2, '#d8dde4'); P(4, -2, 6, 1, '#8a6442'); break;
      case 'hierbas': P(-3, -5, 6, 5, CONTORNO); P(-2, -4, 1, 3, '#7cb257'); P(0, -5, 1, 4, '#5a9646'); P(2, -4, 1, 3, '#9cc25f'); break;
      case 'amuleto': P(-2, -4, 4, 4, CONTORNO); P(-1, -3, 2, 2, '#9cf5c6'); break;
      case 'cofre': P(-6, -8, 12, 8, CONTORNO); P(-5, -7, 10, 6, '#8a5a32'); P(-5, -7, 10, 2, '#a8723e'); P(-1, -5, 2, 2, '#e6c160'); break;
      case 'huesos': P(-6, -3, 12, 2, '#efe6d0'); P(-7, -4, 2, 2, '#efe6d0'); P(5, -4, 2, 2, '#efe6d0'); P(-2, -6, 2, 4, '#e0d6c0'); break;
      default: P(-2, -4, 4, 4, '#e9b85c');
    }
  }

  /* ---------- Huellas ---------- */
  function dibujarHuella(g, h, sx, sy) {
    const P = (dx, dy, w, hh, c) => { g.fillStyle = c; g.fillRect(sx + dx, sy + dy, w, hh); };
    switch (h.tipo) {
      case 'rastro': { g.globalAlpha = 0.55; for (let k = 0; k < 6; k++) P(-14 + k * 5, (k % 2 ? 1 : -1) + Math.round(h.ang * k), 2, 1, '#3a3024'); g.globalAlpha = 1; break; }
      case 'zarpazo': g.globalAlpha = 0.6; for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) P(-5 + k * 3 + Math.floor(i / 2), -3 + i, 1, 1, '#2a2018'); g.globalAlpha = 1; break;
      case 'mancha': g.globalAlpha = 0.45; P(-6, -1, 12, 3, '#3e3024'); P(-4, -2, 8, 5, '#3e3024'); g.globalAlpha = 1; break;
      case 'ceniza': P(-6, -2, 12, 3, '#4a4a4e'); P(-4, -3, 8, 5, '#5a5a60'); if (Math.sin(tiempo * 3 + sx) > 0.4) P(-1, -2, 1, 1, '#ff9a3a'); P(2, -1, 1, 1, '#2a2a2e'); break;
      case 'plumas': P(-5, -1, 3, 1, '#2f3346'); P(2, 0, 3, 1, '#2f3346'); P(-1, -3, 1, 3, '#4d5470'); break;
      case 'tumba':
        P(-6, -3, 13, 4, CONTORNO); P(-5, -3, 11, 3, '#5a4632'); P(-4, -4, 9, 1, '#7a6247');
        P(-1, -13, 3, 10, CONTORNO); P(-3, -11, 7, 3, CONTORNO); P(0, -12, 1, 9, '#6b4a2f'); P(-2, -10, 5, 1, '#6b4a2f');
        break;
      case 'hoguera':
        P(-6, -2, 12, 3, '#4a3a2a'); P(-5, -3, 4, 2, '#6b4a2f'); P(1, -3, 4, 2, '#6b4a2f');
        P(-2, -7 - (Math.floor(tiempo * 8) % 2), 4, 5, '#ff9a3a'); P(-1, -8 - (Math.floor(tiempo * 8) % 2), 2, 3, '#ffd84a');
        break;
      case 'fuego':
        for (let k = 0; k < 3; k++) { const f = Math.floor(tiempo * 9 + k) % 2; P(-6 + k * 4, -6 - f, 3, 5 + f, '#ff7a2a'); P(-5 + k * 4, -7 - f, 1, 3, '#ffd84a'); }
        break;
      case 'humo': {
        g.globalAlpha = 0.5;
        for (let k = 0; k < 3; k++) { const t = (tiempo * 0.6 + k / 3) % 1; P(Math.round(Math.sin(t * 6 + k) * 3) - 2, Math.round(-6 - t * 22), 4 + Math.round(t * 3), 3 + Math.round(t * 2), '#8a8a90'); }
        g.globalAlpha = 1;
        break;
      }
      case 'tronco': dibujarObjeto(g, 'tronco', sx, sy); break;
      case 'lanzaRota': dibujarObjeto(g, 'lanzaRota', sx, sy); break;
      case 'objeto': dibujarObjeto(g, h.obj || 'hatillo', sx, sy); break;
      default: break;
    }
  }

  /* ---------- Un actor ---------- */
  function dibujarActor(a, g, cx, cy) {
    const t0 = performance.now();
    const x0 = Math.round(a.x - cx), y0 = Math.round(a.y - cy);
    if (x0 < -50 || y0 < -60 || x0 > g.canvas.width + 50 || y0 > g.canvas.height + 60) return;
    const p = poseActor(a);
    const alfa = Math.max(0, Math.min(1, a.alfa * p.alfa));
    if (alfa <= 0.01) return;
    const dy = p.dy + a.dyCaida;
    if (a.esObjeto) {
      g.globalAlpha = alfa;
      if (a.dyCaida < 0) { g.fillStyle = 'rgba(10, 20, 15, 0.3)'; g.fillRect(x0 - 3, y0, 6, 1); }
      dibujarObjeto(g, a.tipoObjeto, x0, Math.round(y0 + a.dyCaida));
      g.globalAlpha = 1;
      return;
    }
    // Sombra
    const ancho = a.forma === 'oso' ? 12 : a.forma === 'camello' || a.forma === 'ciervo' ? 11 : a.forma === 'lobo' ? 9 : 6;
    if (a.forma !== 'luces') {
      g.globalAlpha = alfa * (a.forma === 'fantasma' || a.forma === 'espiritu' ? 0.5 : 1);
      g.fillStyle = 'rgba(10, 20, 15, 0.32)';
      g.beginPath();
      g.ellipse(x0, y0, ancho, 2.5, 0, 0, Util.TAU);
      g.fill();
      g.globalAlpha = 1;
    }
    if (a.forma === 'persona') {
      const dir = a.dir || 'abajo';
      const pose = { dx: p.dx, dy: dy, rot: p.rot, alfa: 1, escalaY: p.escalaY };
      Escenas.dibujarCuerpo(g, a.apariencia, dir, a.destino ? a.frame : 0, x0, y0, pose, alfa);
      if (a.accesorios && a.accesorios.length) {
        g.save();
        g.globalAlpha = alfa;
        g.translate(Math.round(x0 + p.dx), Math.round(y0 + dy));
        if (p.rot) g.rotate(p.rot);
        if (p.escalaY !== 1) g.scale(1, p.escalaY);
        accesorios(g, a, dir);
        g.restore();
      }
    } else if (a.forma === 'luces') {
      dibujarLuces(g, a, x0 + p.dx, y0 + dy, alfa, false);
    } else {
      const s = spriteForma(a);
      if (s) {
        g.save();
        g.globalAlpha = alfa * (a.forma === 'fantasma' ? 0.8 : 1);
        g.translate(Math.round(x0 + p.dx), Math.round(y0 + dy));
        if (p.rot) g.rotate(p.rot);
        if (p.escalaY !== 1) g.scale(1, p.escalaY);
        g.drawImage(s.lz, -s.F.ax - 1, -s.F.ay - 1);
        g.restore();
      }
    }
    stats.msDibujarFrame += performance.now() - t0;
  }

  function dibujarLuces(g, a, x, y, alfa, brillo) {
    const c = (a.paleta && a.paleta.luz) || '#8fd0ff';
    const baila = a.persistente && a.persistente.tipo === 'bailar';
    const v = baila ? 3.4 : 2, r = baila ? 11 : 8;
    for (let k = 0; k < 3; k++) {
      const ang = tiempo * v + k * 2.1;
      const ox = Math.round(x + Math.cos(ang) * r), oy = Math.round(y - 14 + Math.sin(ang * 1.3 + k) * 4);
      if (brillo) {
        const gr = g.createRadialGradient(ox, oy, 0, ox, oy, 9);
        gr.addColorStop(0, hexA(c, 0.55 * alfa));
        gr.addColorStop(1, hexA(c, 0));
        g.fillStyle = gr;
        g.fillRect(ox - 9, oy - 9, 18, 18);
      } else {
        g.globalAlpha = alfa;
        g.fillStyle = c; g.fillRect(ox - 1, oy - 1, 3, 3);
        g.fillStyle = '#ffffff'; g.fillRect(ox, oy, 1, 1);
        g.globalAlpha = 1;
      }
    }
  }

  function hexA(hex, a) {
    const [r, gg, b] = Util.hexARgb(hex);
    return `rgba(${r}, ${gg}, ${b}, ${Math.max(0, a).toFixed(3)})`;
  }

  /** Entidades que el mundo ordena por profundidad (actores y huellas altas). */
  function entidades() {
    stats.msDibujarFrame = 0;
    const res = [];
    for (const a of actores.values()) if (!a.esJugador && !a.eliminar) res.push(a.entidad);
    const l = listaHuellas();
    if (l && l.length) {
      const v = Mundo.vistaCamara();
      const aqui = Interiores.idActual();
      for (const h of l) {
        if (SUELO_PLANO.has(h.tipo) || (h.interior || null) !== aqui) continue;
        if (h.x < v.x - 40 || h.x > v.x + v.ancho + 40 || h.y < v.y - 40 || h.y > v.y + v.alto + 40) continue;
        res.push({ y: h.y - 2, dibujar: (g, cx, cy) => dibujarHuella(g, h, Math.round(h.x - cx), Math.round(h.y - cy)) });
      }
    }
    return res;
  }

  /** Huellas planas (rastro, zarpazos, manchas, ceniza): bajo todo lo demás. */
  function dibujarSuelo(g, cx, cy) {
    const l = listaHuellas();
    if (!l || !l.length) return;
    const aqui = Interiores.idActual();
    for (const h of l) {
      if (!SUELO_PLANO.has(h.tipo) || (h.interior || null) !== aqui) continue;
      const sx = Math.round(h.x - cx), sy = Math.round(h.y - cy);
      if (sx < -30 || sy < -30 || sx > g.canvas.width + 30 || sy > g.canvas.height + 30) continue;
      dibujarHuella(g, h, sx, sy);
    }
  }

  /** Partículas normales (antes de la oscuridad de la noche). */
  function dibujarParticulas(g, cx, cy, brillantes) {
    for (const p of particulas) {
      if (!!p.brilla !== brillantes) continue;
      const x = Math.round(p.x - cx), y = Math.round(p.y - cy);
      const f = p.vida / p.dur;
      g.globalAlpha = Math.max(0, p.nube ? 0.45 * (1 - f) : 1 - f);
      g.fillStyle = p.color;
      if (p.cruz) { g.fillRect(x, y - 1, 1, 3); g.fillRect(x - 1, y, 3, 1); }
      else if (p.corazon) { g.fillRect(x - 1, y, 1, 1); g.fillRect(x + 1, y, 1, 1); g.fillRect(x - 1, y + 1, 3, 1); g.fillRect(x, y + 2, 1, 1); }
      else if (p.raya) g.fillRect(x, y, 1, p.raya);
      else g.fillRect(x, y, p.tam, p.tam);
    }
    g.globalAlpha = 1;
  }

  /* ---------- Capa de ambiente (sobre la noche, bajo los iconos) ---------- */
  function lienzoNiebla() {
    if (niebla) return niebla;
    niebla = Util.crearLienzo(96, 54);
    const g = niebla.getContext('2d');
    const rng = Util.crearRNG(777);
    for (let k = 0; k < 26; k++) {
      const x0 = rng() * 96, y = rng() * 54, r = 8 + rng() * 16;
      // Repetida a ambos lados: la textura empalma sin costura al deslizarse
      for (const x of [x0 - 96, x0, x0 + 96]) {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
        gr.addColorStop(1, 'rgba(255, 255, 255, 0)');
        g.fillStyle = gr;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    return niebla;
  }

  function dibujarAmbiente(g, cx, cy) {
    const t0 = performance.now();
    const W = g.canvas.width, H = g.canvas.height;
    dibujarParticulas(g, cx, cy, false);
    // Oscuridad (con un claro alrededor del jugador)
    const os = efectos.oscuridad.v;
    if (os > 0.005) {
      const j = Jugador.posicion();
      const x = j.x - cx, y = j.y - cy - 10;
      const gr = g.createRadialGradient(x, y, 18, x, y, Math.max(W, H) * 0.7);
      gr.addColorStop(0, `rgba(6, 8, 20, ${(os * 0.3).toFixed(3)})`);
      gr.addColorStop(0.35, `rgba(6, 8, 20, ${(os * 0.7).toFixed(3)})`);
      gr.addColorStop(1, `rgba(6, 8, 20, ${Math.min(1, os * 0.95).toFixed(3)})`);
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }
    // Niebla que se desliza
    const ni = efectos.niebla.v;
    if (ni > 0.005) {
      const n = lienzoNiebla();
      const [r, gg, b] = efectos.niebla.rgb;
      g.save();
      g.imageSmoothingEnabled = true;
      g.globalAlpha = Math.min(0.85, ni);
      const ox = ((tiempo * 6 - cx * 0.2) % W + W) % W;
      g.drawImage(n, ox - W, 0, W, H);
      g.drawImage(n, ox, 0, W, H);
      g.globalCompositeOperation = 'source-atop';
      g.restore();
      g.fillStyle = `rgba(${r}, ${gg}, ${b}, ${(ni * 0.22).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    // Luz de color (un resplandor dorado, violeta, verde…)
    const lu = efectos.luz.v;
    if (lu > 0.005) {
      const [r, gg, b] = efectos.luz.rgb;
      g.globalCompositeOperation = 'soft-light';
      g.fillStyle = `rgba(${r}, ${gg}, ${b}, ${Math.min(1, lu * 1.6).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    // Clima (nieve, arena, lluvia, hojas) en pantalla
    if (climaP.length) {
      for (const p of climaP) {
        g.fillStyle = p.c;
        if (p.t === 'lluvia') g.fillRect(Math.round(p.x), Math.round(p.y), 1, 4);
        else if (p.t === 'arena') g.fillRect(Math.round(p.x), Math.round(p.y), 3, 1);
        else if (p.t === 'hojas') g.fillRect(Math.round(p.x), Math.round(p.y), Math.sin(p.f + tiempo * 5) > 0 ? 2 : 1, Math.sin(p.f + tiempo * 5) > 0 ? 1 : 2);
        else g.fillRect(Math.round(p.x), Math.round(p.y), p.f > 4 ? 2 : 1, p.f > 4 ? 2 : 1);
      }
      if (efectos.clima.tipo === 'arena' && efectos.clima.v > 0.05) {
        g.fillStyle = `rgba(214, 170, 100, ${(efectos.clima.v * 0.28).toFixed(3)})`;
        g.fillRect(0, 0, W, H);
      }
    }
    // Brillos: espíritus, luces errantes, ojos en la oscuridad, antorchas
    g.globalCompositeOperation = 'lighter';
    for (const a of actores.values()) {
      if (a.eliminar || a.alfa <= 0.02) continue;
      const x = Math.round(a.x - cx), y = Math.round(a.y - cy);
      if (x < -40 || y < -60 || x > W + 40 || y > H + 60) continue;
      const p = poseActor(a);
      if (a.forma === 'luces') { dibujarLuces(g, a, x + p.dx, y + p.dy, a.alfa, true); continue; }
      if (a.brillo || (a.esObjeto && D().OBJETOS[a.tipoObjeto] && D().OBJETOS[a.tipoObjeto].luz) || (a.accesorios && a.accesorios.includes('antorcha'))) {
        const c = a.forma === 'espiritu' ? (a.paleta.luz || '#9cf5c6') : a.forma === 'fantasma' ? '#c8d8ff' : a.forma === 'ciervo' ? '#b4e8ff' : '#ffb870';
        const alto = a.forma === 'espiritu' ? 20 : a.forma === 'ciervo' ? 18 : a.esObjeto ? 8 : 12;
        const rr = a.forma === 'espiritu' ? 30 : 20;
        const gr = g.createRadialGradient(x, y - alto + p.dy, 0, x, y - alto + p.dy, rr);
        gr.addColorStop(0, hexA(c, 0.32 * a.alfa * (0.85 + 0.15 * Math.sin(tiempo * 4 + x))));
        gr.addColorStop(1, hexA(c, 0));
        g.fillStyle = gr;
        g.fillRect(x - rr, y - alto + p.dy - rr, rr * 2, rr * 2);
      }
      // Ojos que brillan en la oscuridad
      const noche = (Estado.partida && Estado.partida.momento === 'noche') || efectos.oscuridad.v > 0.2;
      if (!a.esObjeto && (a.ojos > 0 || (a.def && a.def.ojosNoche && noche))) {
        const lado = a.lado < 0 ? -1 : 1;
        let ex, ey;
        if (a.forma === 'lobo') { ex = x + lado * 9; ey = y - 12; }
        else if (a.forma === 'oso') { ex = x + lado * 11; ey = y - 14; }
        else { ex = x - 2; ey = y - 20; }
        g.fillStyle = '#ffd84a';
        g.globalAlpha = Math.min(1, 0.6 + 0.4 * Math.sin(tiempo * 6));
        if (a.forma === 'persona' || a.forma === 'fantasma') { g.fillRect(ex, ey, 1, 1); g.fillRect(ex + 4, ey, 1, 1); }
        else { g.fillRect(ex, ey, 1, 1); g.fillRect(ex - lado * 2, ey, 1, 1); }
        g.globalAlpha = 1;
      }
    }
    g.globalCompositeOperation = 'source-over';
    dibujarParticulas(g, cx, cy, true);
    if (efectos.destello > 0.01) {
      g.fillStyle = `rgba(240, 246, 255, ${(efectos.destello * 0.8).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
    }
    stats.msDibujar = stats.msDibujar * 0.9 + (performance.now() - t0 + stats.msDibujarFrame) * 0.1;
  }

  /* ---------- Capa de encima: iconos, burbujas, franjas de cine ---------- */
  function posicionCabeza(b) {
    if (b.npc) {
      const p = Habitantes.dondeEsta(b.npc);
      if (!p) return null;
      const po = typeof Escenas !== 'undefined' ? Escenas.pose(b.npc) : null;
      return { x: p.x + (po ? po.dx : 0), y: p.y + (po ? po.dy : 0) - 30 };
    }
    const a = act(b.actor || b.quien) || actores.get(b.actor || b.quien);
    if (!a) return null;
    const p = posActor(a), po = poseActor(a);
    const alto = a.forma === 'oso' ? 22 : a.forma === 'lobo' ? 16 : a.forma === 'camello' ? 30 : a.forma === 'ciervo' ? 34 : a.forma === 'espiritu' ? 38 : a.forma === 'luces' ? 20 : a.esObjeto ? 10 : 28;
    return { x: p.x + po.dx, y: p.y + po.dy - alto - (a.esJugador ? 0 : 2) };
  }

  function dibujarEncima(g, cx, cy) {
    const W = g.canvas.width, H = g.canvas.height;
    for (const ic of iconos) {
      const c = posicionCabeza({ actor: ic.quien });
      if (!c) continue;
      const alfa = ic.t > ic.dur - 0.3 ? (ic.dur - ic.t) / 0.3 : Math.min(1, ic.t / 0.12);
      Escenas.dibujarIcono(g, ic.tipo, Math.round(c.x - cx), Math.round(c.y - cy - 10 - Math.min(4, ic.t * 20)), alfa);
    }
    g.font = 'bold 8px monospace';
    g.textBaseline = 'top';
    for (const b of burbujas) {
      if (b.t < 0) continue;
      const c = posicionCabeza(b);
      if (!c) continue;
      const alfa = b.t > b.dur - 0.25 ? (b.dur - b.t) / 0.25 : Math.min(1, b.t / 0.1);
      dibujarBurbuja(g, b.texto, Math.round(c.x - cx), Math.round(c.y - cy - 4), alfa, W);
    }
    // Franjas de cine y aviso para saltar
    if (barras > 0.02) {
      const h = Math.round(9 * barras);
      g.fillStyle = 'rgba(4, 6, 10, 0.85)';
      g.fillRect(0, 0, W, h);
      g.fillRect(0, H - h, W, h);
      if (escena && barras > 0.6) {
        g.font = '7px monospace';
        g.textBaseline = 'middle';
        g.textAlign = 'right';
        g.fillStyle = 'rgba(241, 232, 208, 0.75)';
        g.fillText('Clic o Espacio: saltar ▸▸', W - 6, H - h / 2);
        g.textAlign = 'start';
      }
    }
  }

  function partirLineas(g, texto, max) {
    const palabras = texto.split(' ');
    const lineas = [];
    let l = '';
    for (const p of palabras) {
      const prueba = l ? l + ' ' + p : p;
      if (g.measureText(prueba).width > max && l) { lineas.push(l); l = p; } else l = prueba;
    }
    if (l) lineas.push(l);
    return lineas.slice(0, 3);
  }

  function dibujarBurbuja(g, texto, x, y, alfa, W) {
    const lineas = partirLineas(g, texto, 112);
    const ancho = Math.ceil(Math.max(...lineas.map((l) => g.measureText(l).width))) + 8;
    const alto = lineas.length * 9 + 4;
    const bx = Math.round(lim(x - ancho / 2, 2, W - ancho - 2)), by = y - alto - 3;
    g.globalAlpha = Math.max(0, alfa);
    g.fillStyle = CONTORNO;
    g.fillRect(bx - 1, by, ancho + 2, alto);
    g.fillRect(bx, by - 1, ancho, alto + 2);
    g.fillStyle = '#f1e8d0';
    g.fillRect(bx, by, ancho, alto);
    // Rabito hacia quien habla
    const tx = lim(x, bx + 3, bx + ancho - 4);
    g.fillStyle = CONTORNO; g.fillRect(tx - 2, by + alto, 5, 2); g.fillRect(tx - 1, by + alto + 2, 3, 1);
    g.fillStyle = '#f1e8d0'; g.fillRect(tx - 1, by + alto, 3, 1); g.fillRect(tx, by + alto + 1, 1, 1);
    g.fillStyle = CONTORNO;
    lineas.forEach((l, i) => g.fillText(l, bx + 4, by + 2 + i * 9));
    g.globalAlpha = 1;
  }

  /* =================================================================
   * DEPURACIÓN
   * ================================================================= */
  /** Todos los actores del elenco, en fila junto al jugador (unos segundos). */
  function desfile(seg = 12) {
    preparar({ id: 'desfile', categoria: 'personal' });
    const j = Jugador.posicion();
    const ids = Object.keys(D().ELENCO);
    const porFila = 7;
    ids.forEach((ref, i) => {
      plan.reparto['d' + i] = ref;
      const a = crearActor('d' + i, true);
      if (!a) return;
      a.x = a.x0 = j.x + ((i % porFila) - (porFila - 1) / 2) * 30;
      a.y = a.y0 = j.y - 30 + Math.floor(i / porFila) * 42;
      a.dir = 'abajo';
      a.lado = i % 2 ? -1 : 1;
      a.alfa = 1;
      if (i % 3 === 0) a.gesto = { tipo: 'alegria', t: 0, dur: seg, u: { x: 1, y: 0 } };
    });
    plan.camara = { punto: { x: j.x, y: j.y } };
    const este = plan;
    setTimeout(() => { if (plan === este) cerrar(este); }, seg * 1000);
    return ids.length;
  }

  function tablaElenco() {
    return Object.entries(D().ELENCO).map(([id, d]) => ({
      id, nombre: d.nombre, forma: d.forma, entrada: d.entrada, salida: d.salida,
      variantes: d.forma === 'persona' ? `${(d.especies || []).length} especies × ${(d.ropas || []).length} ropas` : `${(d.paletas || []).length} paletas`,
      accesorios: (d.accesorios || []).join(', '), nino: !!d.nino,
    }));
  }

  /** Qué escena tendría cada evento (categoría, reparto, guion a mano). */
  function tablaEventos() {
    return Contenido.EVENTOS.map((ev) => {
      const cat = categoriaDe(ev);
      const g = D().GUIONES[ev.id];
      const p = { texto: `${ev.titulo}\n${ev.texto}`, categoria: cat, reparto: {}, actorReal: typeof ev.actor === 'string' ? ev.actor : ev.actor ? '(el que encaje)' : null };
      if (g && g.elenco) Object.assign(p.reparto, g.elenco); else deducirReparto(p);
      deducirAmbiente(p);
      return {
        id: ev.id, categoria: cat, guion: g ? 'a mano' : 'plantilla',
        reparto: Object.entries(p.reparto).filter(([, v]) => v).map(([k, v]) => `${k}:${v === '@actor' ? p.actorReal : v}`).join(' '),
        clima: p.clima || '', objeto: p.objeto || '',
      };
    });
  }

  function estadisticas() {
    return {
      modo: modo(), activa: !!escena, plan: plan ? plan.id : null, actores: actores.size, ocultos: [...ocultos],
      particulas: particulas.length, clima: climaP.length, burbujas: burbujas.length,
      huellas: (listaHuellas() || []).length, msActualizar: +stats.msActualizar.toFixed(3), msDibujar: +stats.msDibujar.toFixed(3),
      escenas: stats.escenas, saltadas: stats.saltadas, porTope: stats.porTope, vigilante: stats.vigilante,
      maxActores: stats.maxActores, ultimoTope: stats.ultimoTope || null, peorSeg: +stats.peorSeg.toFixed(2), ultima: stats.ultima, miniEventos: stats.miniEventos,
      enCurso: escena ? { id: escena.id, paso: escena.i, de: escena.pasos.length, t: +escena.t.toFixed(2) } : null,
    };
  }

  /* =================================================================
   * TECLADO
   * ================================================================= */
  function iniciar() {
    window.addEventListener('keydown', (e) => {
      if (!escena) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        e.stopImmediatePropagation();
        saltar();
      }
    }, true);
  }

  return {
    iniciar,
    normalizar,
    preparar,
    entrada,
    resultado,
    cerrar,
    cancelar,
    saltar,
    actualizar,
    entidades,
    dibujarSuelo,
    dibujarAmbiente,
    dibujarEncima,
    pose,
    miniEvento,
    categoriaDe,
    intencionDe,
    modo,
    fijarModo,
    alternarModo,
    desfile,
    tablaElenco,
    tablaEventos,
    estadisticas,
    huellas: () => (listaHuellas() || []).slice(),
    borrarHuellas: () => { const l = listaHuellas(); if (l) l.length = 0; },
    /** El personaje real se oculta: una copia suya está actuando. */
    oculta: (id) => ocultos.has(id),
    get activa() { return !!escena; },
    get plan() { return plan; },
    get foco() { return foco; },
    get zoom() { return zoom; },
    get sacudida() { return sacudida; },
  };
})();
