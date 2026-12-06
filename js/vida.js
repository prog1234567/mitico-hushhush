'use strict';
/* =====================================================================
 * vida.js — Vida autónoma del mundo (fase 3B): une agendas, encuentros
 * y director, y lleva los cargos y las noticias.
 *
 * Se engancha a los dos puntos que dejó la fase 3A:
 *   Mente.alDecidir(fn)       → cada personaje vivo decide qué hacer
 *                               (Agendas.decidir)
 *   Estado.alPasarMomento(fn) → cuando ya han decidido todos:
 *        1. destinos y movimiento (viajes entre zonas incluidos)
 *        2. efectos de la acción (sueldo, descanso…) y huidas
 *        3. encuentros y mini eventos (Encuentros.procesar)
 *        4. cargos vacantes, disputas y elecciones
 *        5. director (tensión, conflictos nuevos)
 *        6. por la mañana: noticias por rumor y ausencias
 *
 * SIMULACIÓN POR NIVELES: la lógica es la MISMA para todos (por eso los
 * resultados no dependen de dónde mires). Lo que cambia es el dibujo:
 * habitantes.js hace caminar por el mapa a los que están cerca del
 * jugador y coloca directamente en su sitio a los lejanos.
 *
 * Estado guardado: partida.mundo = {
 *   cargos { alcalde: { titular, desde, disputa, historia } },
 *   director { … } (director.js),
 *   cronica [ lo que pasó de verdad en los mini eventos ],
 *   noticias [ lo que sabe el jugador, con su fiabilidad ],
 *   intervencion   encuentro pendiente de que el jugador decida (o null),
 *   tumbas { id: dia }, claves { … }, contadores…
 * }
 * Personajes: partida.personajes[id].vida (ver agendas.js).
 * ===================================================================== */

const Vida = (() => {
  const C = ConfigMundo;
  const MAX_CRONICA = 200;
  const MAX_CLAVES = 500;

  const config = { posicionJugador: null };
  let modoRapido = false;        // acelerar / medir: sin ventanas ni señales
  let costeDecision = 0;         // ms de las decisiones del momento en curso
  const coste = { n: 0, total: 0, max: 0, ultimo: null };
  let relojTumbas = 0;

  const partida = () => Estado.partida;
  const mundo = () => Estado.partida.mundo;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const ahora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const r2 = (v) => Math.round(v * 100) / 100;

  function configurar(c) { Object.assign(config, c); }

  function enteroEntre([a, b]) { return a + Math.floor(Estado.aleatorio() * (b - a + 1)); }

  /* =================================================================
   * NORMALIZACIÓN (guardados antiguos → valores por defecto)
   * ================================================================= */
  function normalizar(p) {
    const m = esObjeto(p.mundo) ? p.mundo : {};
    p.mundo = m;
    if (!Array.isArray(m.cronica)) m.cronica = [];
    if (!Array.isArray(m.noticias)) m.noticias = [];
    if (!esObjeto(m.claves)) m.claves = {};
    if (!esObjeto(m.tumbas)) m.tumbas = {};
    for (const k of ['contadorEncuentros', 'contadorNoticias', 'noticiasLeidas']) {
      if (!Number.isFinite(m[k])) m[k] = 0;
    }
    if (!Number.isFinite(m.ultimaIntervencion)) m.ultimaIntervencion = -99;
    if (typeof m.zonaCaliente !== 'string') m.zonaCaliente = null;
    if (!esObjeto(m.intervencion) || !esObjeto(m.intervencion.roles) || !Encuentros.porId(m.intervencion.evento)) {
      m.intervencion = null;
    }
    normalizarCargos(m);
    Director.normalizar(m);
    Agendas.normalizar(p);
  }

  function normalizarCargos(m) {
    if (!esObjeto(m.cargos)) m.cargos = {};
    for (const k of Object.keys(DatosVida.CARGOS)) {
      const c = esObjeto(m.cargos[k]) ? m.cargos[k] : {};
      if (c.titular === undefined) {
        const d = DatosPersonajes.LISTA.find((x) => x.cargo === k);
        c.titular = d ? d.id : null;
      }
      if (c.titular !== null && !Mente.definicion(c.titular)) c.titular = null;
      if (!esObjeto(c.desde)) c.desde = { dia: 1 };
      if (!esObjeto(c.disputa) || !Array.isArray(c.disputa.candidatos)) c.disputa = null;
      if (!Array.isArray(c.historia)) c.historia = [];
      m.cargos[k] = c;
    }
  }

  /* =================================================================
   * EL JUGADOR
   * ================================================================= */
  function indiceMomento() {
    const p = partida();
    return (p.dia - 1) * 3 + Math.max(0, Estado.MOMENTOS.findIndex((x) => x.id === p.momento));
  }

  function distanciaJugador(lugar) {
    if (modoRapido || !config.posicionJugador || !lugar) return Infinity;
    const j = config.posicionJugador();
    return j ? Math.hypot(j.x - lugar.x, j.y - lugar.y) : Infinity;
  }

  /** ¿Está en pantalla (o casi)? Lo ve ocurrir. */
  function jugadorVe(lugar) { return distanciaJugador(lugar) <= C.niveles.radioDetalle; }

  /** ¿Está lo bastante cerca para que se le ofrezca intervenir? */
  function puedeIntervenir(lugar) {
    const m = mundo();
    return !m.intervencion &&
      distanciaJugador(lugar) <= C.intervencion.radio &&
      indiceMomento() - m.ultimaIntervencion >= C.intervencion.momentosEntre;
  }

  function intervencionPendiente() {
    const p = partida();
    return p && p.mundo ? p.mundo.intervencion : null;
  }

  /* =================================================================
   * MOVIMIENTO LÓGICO Y VIAJES
   * ================================================================= */
  /**
   * Un momento más de viaje. Fase 5: si el viaje tiene camino (puntos de
   * Mundo.caminoAbstracto), avanza por él una fracción igual cada momento;
   * los guardados antiguos (sin camino) siguen en línea recta.
   */
  function avanzarViaje(id, empezar) {
    const st = Mente.estado(id), v = st.vida, via = v.viaje, u = st.ubicacion;
    if (!empezar) via.restantes--;
    if (via.restantes <= 0) {
      Mente.moverA(id, via.destino);
      v.viaje = null;
      return;
    }
    let x, y;
    if (Array.isArray(via.camino) && via.camino.length >= 2 && Number.isFinite(via.total)) {
      const p = puntoEnCamino(via.camino, (via.total - via.restantes + 1) / (via.total + 1));
      x = p.x; y = p.y;
    } else {
      const f = 1 / (via.restantes + 1);
      x = Math.round(u.x + (via.destino.x - u.x) * f);
      y = Math.round(u.y + (via.destino.y - u.y) * f);
    }
    // La línea recta puede cruzar el lago o el río: entonces espera en
    // la orilla y en el siguiente momento sigue (siempre llega al destino)
    if (!Mundo.puedeEstar(x, y)) {
      const s = sueloSinAviso(x, y);
      if (!s) return;
      Mente.moverA(id, { zona: Agendas.zonaDe(s.x, s.y), x: s.x, y: s.y });
      return;
    }
    Mente.moverA(id, { zona: Agendas.zonaDe(x, y), x, y });
  }

  /** Punto a una fracción f (0..1) de la longitud de un camino [[x, y], …]. */
  function puntoEnCamino(camino, f) {
    let total = 0;
    for (let k = 1; k < camino.length; k++) total += Math.hypot(camino[k][0] - camino[k - 1][0], camino[k][1] - camino[k - 1][1]);
    let resto = total * Util.limitar(f, 0, 1);
    for (let k = 1; k < camino.length; k++) {
      const [ax, ay] = camino[k - 1], [bx, by] = camino[k];
      const l = Math.hypot(bx - ax, by - ay);
      if (resto <= l && l > 0) return { x: Math.round(ax + (bx - ax) * resto / l), y: Math.round(ay + (by - ay) * resto / l) };
      resto -= l;
    }
    const u = camino[camino.length - 1];
    return { x: u[0], y: u[1] };
  }

  /** Suelo transitable cerca (hasta 48 px) o null, sin avisos en la consola. */
  function sueloSinAviso(x, y) {
    for (let r = 8; r <= 48; r += 8) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const nx = Math.round(x + Math.cos(a) * r), ny = Math.round(y + Math.sin(a) * r);
        if (Mundo.puedeEstar(nx, ny)) return { x: nx, y: ny };
      }
    }
    return null;
  }

  /**
   * Mueve a un personaje a su destino. Dentro de su zona llega en el mismo
   * momento; a otra zona viaja: tantos momentos como la distancia REAL
   * andando (Mundo.caminoAbstracto) dividida entre distanciaPorMomento.
   */
  function mover(id, destino) {
    if (!destino) return;
    const st = Mente.estado(id), v = st.vida, u = st.ubicacion;
    if (destino.zona !== u.zona) {
      const ruta = Mundo.caminoAbstracto(u.x, u.y, destino.x, destino.y);
      const longitud = ruta ? ruta.longitud * 1.12 : Math.hypot(destino.x - u.x, destino.y - u.y) * 1.3;
      const pasos = Math.floor(longitud / C.viaje.distanciaPorMomento);
      if (pasos >= 1) {
        v.viaje = {
          destino, restantes: pasos, total: pasos, accion: v.accion, objetivo: v.objetivo,
          camino: ruta ? reducirCamino(ruta.puntos) : null,
        };
        avanzarViaje(id, true);
        return;
      }
    }
    Mente.moverA(id, destino);
  }

  /** Camino compacto para el guardado: como mucho 24 puntos enteros. */
  function reducirCamino(puntos) {
    const paso = Math.max(1, Math.ceil(puntos.length / 24));
    const res = [];
    for (let k = 0; k < puntos.length; k += paso) res.push([Math.round(puntos[k].x), Math.round(puntos[k].y)]);
    const u = puntos[puntos.length - 1];
    res.push([Math.round(u.x), Math.round(u.y)]);
    return res;
  }

  /** Destinos (dos pasadas: quien sigue a otro va a donde ESE va) y movimiento. */
  function moverTodos(libres) {
    for (const id of libres) {
      const v = Mente.estado(id).vida;
      v.destino = v.viaje ? v.viaje.destino : Agendas.destinoBase(id);
    }
    for (const id of libres) {
      const st = Mente.estado(id), v = st.vida;
      if (v.viaje || v.destino) continue;
      const acc = DatosVida.ACCIONES[v.accion] || {};
      const obj = acc.destino === 'autoridad' ? v.objetivoExtra : v.objetivo;
      if (!obj || !Agendas.libre(obj)) {
        v.destino = { lugar: null, zona: st.ubicacion.zona, x: st.ubicacion.x, y: st.ubicacion.y };
        continue;
      }
      const so = Mente.estado(obj);
      const punto = (!so.vida.viaje && so.vida.destino) || so.ubicacion;
      const i = Mente.IDS.indexOf(id);
      v.destino = { lugar: punto.lugar || null, zona: punto.zona, x: Math.round(punto.x + (i % 2 ? 12 : -12)), y: Math.round(punto.y + 4) };
    }
    for (const id of libres) {
      const v = Mente.estado(id).vida;
      if (v.viaje && v.viaje.destino === v.destino) avanzarViaje(id, false);
      else mover(id, v.destino);
    }
  }

  /** Lo que da la acción al hacerla (sueldo, descanso, comida…). */
  function efectosAccion(id) {
    const st = Mente.estado(id), v = st.vida;
    if (v.viaje) return;
    const acc = DatosVida.ACCIONES[v.accion];
    const ef = acc && acc.efecto;
    if (ef) {
      for (const [k, n] of Object.entries(ef.necesidades || {})) v.necesidades[k] = Util.limitar(v.necesidades[k] + n, 0, 100);
      for (const [k, n] of Object.entries(ef.emociones || {})) Mente.ajustarEmocion(id, k, n);
      if (ef.monedas) v.monedas = Math.max(0, v.monedas + ef.monedas);
      if (ef.sueldo) {
        const s = Agendas.rutinaDe(id).sueldo || [0, 1];
        v.monedas += enteroEntre(s);
      }
    }
    if (v.accion === 'huir') intentarHuida(id);
    if (partida().momento === 'manana') delete st.marcas.despierto;   // fase 4
  }

  /** Con muchísimo miedo, quien huye puede marcharse del bosque. */
  function intentarHuida(id) {
    const st = Mente.estado(id);
    if (st.emociones.miedo < C.huida.umbralMiedo) return;
    const huidos = Mente.IDS.filter((x) => Mente.estado(x).estado === 'huido').length;
    if (huidos >= Math.ceil(Mente.IDS.length * C.huida.maxHuidos)) return;
    if (Estado.aleatorio() >= C.huida.probabilidad * Director.multiplicador('huida')) return;
    const permanente = Estado.aleatorio() < C.huida.permanente;
    const u = st.ubicacion;
    const lugar = { zona: u.zona, x: u.x, y: u.y, nombre: Agendas.lugarCercano(u.x, u.y).nombre };
    Mente.cambiarEstado(id, 'huido', permanente ? {} : { dias: enteroEntre(C.huida.dias) });
    st.vida.viaje = null;
    const r = Mente.registrar({ tipo: 'huida', autor: id, objetivo: id, lugar });
    Director.sumarPulso(0.4);
    anotarCronica({
      enc: { evento: 'huida', roles: { a: id }, lugar },
      texto: `${Mente.nombre(id)} ha huido del bosque, muert${Mente.definicion(id).genero === 'f' ? 'a' : 'o'} de miedo${permanente ? ', y no piensa volver' : ''}.`,
      sucesos: r ? [{ id: r.id }] : [], visto: jugadorVe(lugar),
    });
  }

  /* =================================================================
   * TICK
   * ================================================================= */
  Mente.alDecidir((id) => {
    const t = ahora();
    Agendas.decidir(id);
    costeDecision += ahora() - t;
  });

  function alPasarMomento() {
    const p = partida();
    if (!p || !p.mundo) return;
    const t0 = ahora();
    const libres = Mente.IDS.filter(Agendas.libre);
    moverTodos(libres);
    for (const id of libres) if (Mente.estado(id).estado === 'vivo') efectosAccion(id);
    const t1 = ahora();
    const enc = Encuentros.procesar();
    const t2 = ahora();
    revisarCargos();
    Director.actualizar();
    if (p.momento === 'manana') noticiasDelDia();
    const t3 = ahora();

    const ultimo = {
      decisiones: r2(costeDecision), movimiento: r2(t1 - t0), encuentros: r2(t2 - t1), resto: r2(t3 - t2),
      vida: r2(costeDecision + t3 - t0), parejas: enc.parejas, miniEventos: enc.eventos,
    };
    costeDecision = 0;
    coste.ultimo = ultimo;
  }
  Estado.alPasarMomento(alPasarMomento);

  /** Lo llama Estado al terminar cada momento con el coste total (mente + vida). */
  function registrarCoste(ms) {
    coste.n++;
    coste.total += ms;
    coste.max = Math.max(coste.max, ms);
    if (coste.ultimo) coste.ultimo.total = r2(ms);
  }

  /* =================================================================
   * CARGOS Y SUCESIÓN
   * ================================================================= */
  function nombreCargo(k, id) {
    const c = DatosVida.CARGOS[k];
    const d = id && Mente.definicion(id);
    return c.nombre[d && d.genero === 'f' ? 'f' : 'm'];
  }

  /** Oficio con el que se nombra hoy a un personaje (los cargos cambian de manos). */
  function oficio(id) {
    const d = Mente.definicion(id);
    if (!d) return '';
    const p = partida();
    if (!p || !p.mundo) return d.oficio;
    const k = Agendas.cargoDe(id);
    if (k && k !== d.cargo) return nombreCargo(k, id);   // cargo nuevo: «alcalde»
    if (!k && d.cargo) return 'ex' + d.oficio;           // lo perdió: «exalcaldesa»
    return d.oficio;
  }

  function lugarCargo(k) {
    const l = Agendas.lugar(DatosVida.CARGOS[k].lugar) || Agendas.lugar('concejo');
    return { zona: l.zona, x: l.x, y: l.y, nombre: l.nombre };
  }

  function revisarCargos() {
    const p = partida(), m = mundo();
    for (const [k, c] of Object.entries(m.cargos)) {
      if (c.titular) {
        const st = Mente.estado(c.titular);
        if (st && C.cargos.pierdenCargo.includes(st.estado)) vacante(k, Mente.fraseEstado(c.titular));
      } else if (!c.disputa) {
        iniciarDisputa(k, null, null);
      }
      if (c.disputa && p.momento === 'manana' && p.dia >= c.disputa.resolver) resolverDisputa(k);
    }
  }

  function vacante(k, motivo) {
    const c = mundo().cargos[k];
    const anterior = c.titular;
    c.titular = null;
    c.historia.push({ dia: partida().dia, titular: anterior, fin: motivo });
    iniciarDisputa(k, anterior, motivo);
  }

  function popularidad(id) {
    let s = 0, n = 0;
    for (const o of Mente.IDS) {
      if (o === id || Mente.estado(o).estado !== 'vivo') continue;
      s += Mente.relacion(o, id);
      n++;
    }
    return n ? s / n / 100 : 0;
  }

  function iniciarDisputa(k, anterior, motivo) {
    const p = partida(), c = mundo().cargos[k], def = DatosVida.CARGOS[k];
    const lugarC = DatosVida.LUGARES[def.lugar];
    const zonaCargo = lugarC ? lugarC.zona : null;
    const todos = Mente.IDS.filter((id) => Agendas.libre(id) && !Agendas.cargoDe(id) && !Mente.esNino(id));
    const locales = zonaCargo ? todos.filter((id) => Mente.definicion(id).zona === zonaCargo) : [];
    const posibles = locales.length ? locales : todos;
    const puntuados = posibles.map((id) => {
      const pe = Mente.estado(id).personalidad;
      let s = popularidad(id) + Estado.aleatorio() * 0.2;
      for (const [r, f] of Object.entries(def.aptitud || {})) s += (pe[r] || 0) * f;
      for (const [r, f] of Object.entries(def.ambicion || {})) s += (pe[r] || 0) * f;
      return { id, s };
    }).sort((a, b) => b.s - a.s).slice(0, C.cargos.candidatos);
    if (!puntuados.length) return;
    const candidatos = puntuados.map((x) => x.id);
    c.disputa = { desde: p.dia, resolver: Math.min(p.diasTotales, p.dia + enteroEntre(C.cargos.diasDisputa)), candidatos };
    for (const id of candidatos) {
      Mente.estado(id).marcas.candidato = k;
      Mente.estado(id).vida.votos = 0;
    }
    Director.sumarPulso(0.6);
    const lista = candidatos.map(Mente.nombre);
    const quienes = lista.length > 1 ? lista.slice(0, -1).join(', ') + ' y ' + lista[lista.length - 1] : lista[0];
    const previo = anterior ? `${Mente.nombre(anterior)} ya no ocupa ${def.titulo}: ${motivo}. ` : '';
    const texto = `${previo}Empieza la disputa por ${def.titulo}. Aspiran al puesto: ${quienes}. La elección será el día ${c.disputa.resolver}.`;
    anadirNoticia({ texto, fiabilidad: 0.95, fuente: 'pregon', importante: true, titulo: `Disputa por ${def.titulo}`, clave: `disputa:${k}:${p.dia}` });
  }

  function resolverDisputa(k) {
    const p = partida(), c = mundo().cargos[k], def = DatosVida.CARGOS[k];
    const cands = c.disputa.candidatos.filter((id) => Mente.estado(id).estado === 'vivo');
    const limpiar = () => {
      for (const id of Mente.IDS) {
        const st = Mente.estado(id);
        if (st.marcas.candidato === k) { delete st.marcas.candidato; delete st.marcas.apoyoJugador; delete st.marcas.pidioApoyo; }
        st.vida.apoyo = null;
        st.vida.votos = 0;
      }
    };
    if (!cands.length) { c.disputa = null; limpiar(); return; }

    const votos = new Map(cands.map((id) => [id, 0]));
    for (const id of Mente.IDS) {
      const st = Mente.estado(id);
      if (st.estado !== 'vivo') continue;
      if (votos.has(id)) { votos.set(id, votos.get(id) + 1); continue; }
      let mejor = null, mp = -Infinity;
      for (const cand of cands) {
        const pts = Mente.relacion(id, cand) + (st.vida.apoyo === cand ? 40 : 0) +
          Mente.estado(cand).personalidad.lealtad * st.personalidad.lealtad * 20 + Estado.aleatorio() * 10;
        if (pts > mp) { mp = pts; mejor = cand; }
      }
      votos.set(mejor, votos.get(mejor) + 1);
    }
    for (const cand of cands) {
      const st = Mente.estado(cand);
      let extra = st.vida.votos;
      if (st.marcas.apoyoJugador) extra += C.cargos.votosApoyoJugador + Math.max(0, p.stats.fama) / 20;
      votos.set(cand, votos.get(cand) + extra);
    }
    const orden = [...votos.entries()].sort((a, b) => b[1] - a[1] || Mente.IDS.indexOf(a[0]) - Mente.IDS.indexOf(b[0]));
    const ganador = orden[0][0];

    c.titular = ganador;
    c.desde = { dia: p.dia };
    c.disputa = null;
    c.historia.push({ dia: p.dia, titular: ganador, inicio: true });
    const lugar = lugarCargo(k);
    Mente.registrar({ tipo: 'nombramiento', autor: ganador, objetivo: ganador, lugar });
    for (const [perdedor] of orden.slice(1)) {
      Mente.ajustarRelacion(perdedor, ganador, C.cargos.rencorPerdedor);
      Mente.ajustarEmocion(perdedor, 'rabia', 10);
    }
    limpiar();
    const recuento = orden.map(([id, n]) => `${Mente.nombre(id)} ${Math.round(n)}`).join(', ');
    const texto = `${Mente.nombre(ganador)} es desde hoy ${nombreCargo(k, ganador)}. Recuento de apoyos: ${recuento}.`;
    anadirNoticia({ texto, fiabilidad: 1, fuente: 'pregon', importante: true, titulo: `Nuevo cargo: ${nombreCargo(k, ganador)}`, clave: `eleccion:${k}:${p.dia}` });
    anotarCronica({ enc: { evento: 'eleccion', roles: { a: ganador }, lugar }, texto, sucesos: [], visto: true });
  }

  /* =================================================================
   * CRÓNICA (la verdad) Y NOTICIAS (lo que sabe el jugador)
   * ================================================================= */
  function anotarCronica({ enc, texto, sucesos = [], visto = false, mortal = false }) {
    const p = partida(), m = mundo();
    const entrada = {
      n: enc.n || null, dia: p.dia, momento: p.momento, evento: enc.evento,
      roles: Object.assign({}, enc.roles), zona: enc.lugar ? enc.lugar.zona : null,
      texto, sucesos: sucesos.map((s) => s.id), visto, conocida: visto, mortal,
    };
    m.cronica.push(entrada);
    if (m.cronica.length > MAX_CRONICA) m.cronica.splice(0, m.cronica.length - MAX_CRONICA);
    if (sucesos.some((s) => s.tipo && DatosVida.DELITOS.includes(s.tipo)) && enc.lugar) {
      const l = Agendas.lugarCercano(enc.lugar.x, enc.lugar.y);
      if (l) m.zonaCaliente = l.id;
    }
    if (visto && entrada.sucesos.length) {
      anadirNoticia({
        texto, fiabilidad: 1, fuente: 'visto', clave: 'cronica:' + m.cronica.length + ':' + p.dia + ':' + (enc.n || enc.evento),
        importante: mortal, titulo: mortal ? 'Has visto morir a alguien' : null,
      });
    }
  }

  /**
   * Añade una noticia a la sección «Noticias del día» del diario.
   * @param {object} n { texto, fiabilidad 0-1, fuente: visto|rumor|tumba|ausencia|pregon,
   *                     clave (evita duplicados), importante (también al diario), titulo }
   */
  function anadirNoticia({ texto, fiabilidad = 1, fuente = 'rumor', clave = null, importante = false, titulo = null }) {
    const p = partida(), m = mundo();
    if (clave) {
      if (m.claves[clave]) return false;
      m.claves[clave] = p.dia;
      const ks = Object.keys(m.claves);
      if (ks.length > MAX_CLAVES) delete m.claves[ks[0]];
    }
    m.noticias.push({ n: ++m.contadorNoticias, dia: p.dia, momento: p.momento, texto, fiabilidad: r2(fiabilidad), fuente });
    if (m.noticias.length > C.noticias.max) m.noticias.splice(0, m.noticias.length - C.noticias.max);
    if (importante) Estado.registrar({ tipo: 'noticia', titulo: titulo || 'Noticias', texto });
    return true;
  }

  /** ¿Conoce el jugador a este personaje lo bastante para notar su ausencia? */
  function loConoce(id) {
    const st = Mente.estado(id), d = Mente.definicion(id);
    // Los vecinos de siempre, sí; a un figurante, solo si has tratado con él
    return !d.figurante || (st.charla && st.charla.dia != null) ||
      st.recuerdos.some((r) => r.autor === 'jugador' || r.objetivo === 'jugador');
  }

  /** Cada mañana: rumores de lo que pasó lejos y ausencias que se notan. */
  function noticiasDelDia() {
    const p = partida(), m = mundo();
    let anotadas = 0;
    for (const c of m.cronica) {
      if (c.conocida || !c.sucesos.length) continue;
      if (anotadas >= C.noticias.maxRumoresDia) break;
      const principal = c.sucesos[0];
      const versiones = new Map();
      let conocedores = 0;
      for (const id of Mente.IDS) {
        const st = Mente.estado(id);
        if (st.estado === 'muerto') continue;
        const rec = st.recuerdos.find((r) => r.suceso === principal);
        if (!rec) continue;
        conocedores++;
        const k = `${rec.tipo}|${rec.autor}|${rec.objetivo}|${rec.zona}`;
        const e = versiones.get(k) || { n: 0, fiab: 0, rec };
        e.n++;
        e.fiab += rec.fiabilidad;
        versiones.set(k, e);
      }
      if (!conocedores) {
        if (p.dia - c.dia > 3) c.conocida = 'nadie';
        continue;
      }
      const prob = 1 - Math.pow(1 - C.noticias.probPorConocedor, conocedores);
      if (Estado.aleatorio() >= prob) continue;
      const mejor = [...versiones.values()].sort((a, b) => b.n - a.n)[0];
      // De segunda mano: nunca es del todo seguro (tope fiabilidadRumor)
      const fiabilidad = Math.min(C.noticias.fiabilidadRumor, (mejor.fiab / mejor.n) * (0.5 + 0.5 * mejor.n / conocedores));
      c.conocida = true;
      anadirNoticia({
        texto: `Se dice que ${Mente.describir(mejor.rec)}. Lo comentan ${conocedores} ${conocedores === 1 ? 'vecino' : 'vecinos'}.`,
        fiabilidad, fuente: 'rumor', clave: 'rumor:' + principal,
      });
      anotadas++;
    }

    for (const id of Mente.IDS) {
      const st = Mente.estado(id);
      if (st.estado === 'vivo' || st.estado === 'herido') continue;
      const dias = p.dia - st.estadoDesde.dia;
      if (dias < C.noticias.diasAusencia || !loConoce(id)) continue;
      if (st.estado === 'muerto' && m.tumbas[id]) continue;
      const zona = DatosPersonajes.ZONAS[Mente.definicion(id).zona] || 'el bosque';
      anadirNoticia({
        texto: `Hace ${dias} días que nadie ve a ${Mente.nombre(id)} por ${zona}. Nadie sabe decirte qué ha sido de ${Mente.definicion(id).genero === 'f' ? 'ella' : 'él'}.`,
        fiabilidad: C.noticias.fiabilidadAusencia, fuente: 'ausencia', clave: `ausencia:${id}:${st.estadoDesde.dia}`,
      });
    }
  }

  /** Cada fotograma (con calma): ¿pasa el jugador junto a una tumba nueva? */
  function actualizar(dt) {
    const p = partida();
    if (!p || !p.mundo || !config.posicionJugador) return;
    relojTumbas += dt;
    if (relojTumbas < 0.5) return;
    relojTumbas = 0;
    const j = config.posicionJugador();
    const m = mundo();
    for (const id of Mente.IDS) {
      const st = Mente.estado(id);
      if (st.estado !== 'muerto' || m.tumbas[id]) continue;
      const c = Justicia.cuerpo(id);
      if (c && c.estado !== 'enterrado') continue;   // fase 4: aún no hay tumba
      const u = st.ubicacion;
      if (Math.hypot(u.x - j.x, u.y - j.y) > C.noticias.radioTumba) continue;
      m.tumbas[id] = p.dia;
      const d = Mente.definicion(id);
      anadirNoticia({
        texto: `Encuentras una tumba reciente: es la de ${d.nombre}, ${Mente.nombreEspecie(id)} ${d.oficio}. Murió el día ${st.estadoDesde.dia}.`,
        fiabilidad: 1, fuente: 'tumba', importante: true, titulo: `La tumba de ${d.nombre}`, clave: `tumba:${id}`,
      });
      UI.mostrarAviso(`Una tumba reciente: ${d.nombre}`);
    }
  }

  /* ---------- Vista para el diario ---------- */
  const FUENTES = {
    visto: 'Lo viste', tumba: 'Lo viste', rumor: 'Rumor', ausencia: 'Ausencia', pregon: 'Pregón',
  };

  function etiquetaFiabilidad(f) {
    if (f >= 0.9) return 'seguro';
    if (f >= 0.65) return 'fiable';
    if (f >= 0.4) return 'dudoso';
    return 'habladurías';
  }

  function vistaNoticias() {
    const p = partida();
    if (!p || !p.mundo) return [];
    const leidas = p.mundo.noticiasLeidas;
    return p.mundo.noticias.slice().reverse().map((n) => ({
      dia: n.dia, momento: n.momento, texto: n.texto, fuente: FUENTES[n.fuente] || n.fuente,
      fiabilidad: n.fiabilidad, etiqueta: etiquetaFiabilidad(n.fiabilidad), nueva: n.n > leidas,
    }));
  }

  function noticiasNuevas() {
    const p = partida();
    if (!p || !p.mundo) return 0;
    return p.mundo.noticias.filter((n) => n.n > p.mundo.noticiasLeidas).length;
  }

  function marcarNoticiasLeidas() {
    const p = partida();
    if (p && p.mundo) p.mundo.noticiasLeidas = p.mundo.contadorNoticias;
  }

  /* =================================================================
   * RESUMEN, DEPURACIÓN Y MEDIDAS
   * ================================================================= */
  function resumenFinal() {
    const m = mundo();
    const filas = Object.entries(m.cargos).map(([k, c]) => ({
      nombre: Mente.capitalizar(DatosVida.CARGOS[k].titulo),
      valor: c.titular ? Mente.nombre(c.titular) : (c.disputa ? 'en disputa' : 'vacante'),
    }));
    const muertos = Mente.IDS.filter((id) => Mente.estado(id).estado === 'muerto').length;
    filas.push({ nombre: 'Habitantes muertos', valor: `${muertos} de ${Mente.IDS.length}` });
    filas.push({ nombre: 'Sucesos entre vecinos', valor: m.cronica.length });
    filas.push({ nombre: 'Noticias que llegaron a tus oídos', valor: m.noticias.length });
    return filas;
  }

  /** Avanza el mundo n momentos sin ventanas ni eventos del jugador. */
  function simularRapido(n) {
    modoRapido = true;
    try { return Estado.avanzarTiempo(n); } finally { modoRapido = false; }
  }

  /**
   * Mide el coste de simular N días con los personajes actuales y DESHACE
   * la simulación (la partida queda exactamente como estaba).
   */
  function medir(dias = 2) {
    const p = partida();
    const copia = JSON.stringify(p);
    const tiempos = [];
    const vivos = Mente.IDS.filter((id) => Mente.estado(id).estado === 'vivo').length;
    modoRapido = true;
    try {
      for (let k = 0; k < dias * 3 && !p.terminada; k++) {
        const t = ahora();
        Estado.avanzarTiempo(1);
        tiempos.push(ahora() - t);
      }
    } finally {
      modoRapido = false;
      const datos = JSON.parse(copia);
      for (const k of Object.keys(p)) delete p[k];
      Object.assign(p, datos);
    }
    const media = tiempos.reduce((s, x) => s + x, 0) / Math.max(1, tiempos.length);
    return {
      personajes: Mente.IDS.length, vivosAlEmpezar: vivos, momentosSimulados: tiempos.length,
      msPorMomentoMedio: r2(media), msPorMomentoMax: r2(Math.max(0, ...tiempos)),
      msPorDia: r2(media * 3),
      nota: 'Simulación deshecha: la partida sigue igual que antes de medir.',
    };
  }

  function estadisticas() {
    const vivos = Mente.IDS.filter((id) => Mente.estado(id).estado === 'vivo').length;
    return {
      personajes: Mente.IDS.length, vivos,
      momentosMedidos: coste.n,
      msPorMomentoMedio: coste.n ? r2(coste.total / coste.n) : 0,
      msPorMomentoMax: r2(coste.max),
      ultimoMomento: coste.ultimo,
      fotogramas: Habitantes.estadisticas(),
    };
  }

  function vistaCargos() {
    const m = mundo();
    return Object.entries(m.cargos).map(([k, c]) => ({
      cargo: k, titular: c.titular ? Mente.nombre(c.titular) : '—',
      disputa: c.disputa ? `${c.disputa.candidatos.map(Mente.nombre).join(', ')} · elección el día ${c.disputa.resolver}` : '—',
      historia: c.historia.map((h) => `día ${h.dia}: ${Mente.nombre(h.titular)} ${h.inicio ? 'entra' : 'sale (' + h.fin + ')'}`).join(' · ') || '—',
    }));
  }

  return {
    configurar,
    normalizar,
    indiceMomento,
    jugadorVe,
    puedeIntervenir,
    intervencionPendiente,
    registrarCoste,
    anotarCronica,
    anadirNoticia,
    actualizar,
    vistaNoticias,
    noticiasNuevas,
    marcarNoticiasLeidas,
    resumenFinal,
    simularRapido,
    medir,
    estadisticas,
    vistaCargos,
    nombreCargo,
    oficio,
    get modoRapido() { return modoRapido; },
  };
})();
