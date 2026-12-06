'use strict';
/* =====================================================================
 * viaje.js — Viajes del jugador entre zonas (fase 5) y migración de los
 * guardados del mapa antiguo.
 *
 * ZONA ACTUAL: el jugador "está" en una zona (bioma) y solo cambia de
 * zona viajando (o con la depuración). Moverse dentro de la zona es
 * gratis; ir a otra cuesta momentos del día según la distancia ANDANDO
 * (ConfigMundo.viaje.distanciaPorMomento). Antes de salir se enseña el
 * coste, la hora de llegada y los avisos (noche, te buscan, herido…).
 *
 * El viaje en sí lo lleva Flujo.viajar (flow.js): el personaje recorre
 * el camino a paso rápido (un click lo adelanta), a mitad de camino puede
 * salir un evento de camino (Contenido.EVENTOS con viaje: true) y al
 * llegar pasa el tiempo.
 *
 * Estado guardado: partida.viaje = {
 *   zona      zona actual del jugador
 *   enCurso   { desde, hacia, x, y, momentos, evento } si se cerró el juego a medio viaje
 * }
 * partida.mapa = 2 marca que la partida ya usa el mapa grande.
 * ===================================================================== */

const Viaje = (() => {
  const C = () => ConfigMundo.viaje;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const partida = () => Estado.partida;

  let marcha = null;          // recorrido en marcha: { resolver, fin }
  let ultimaPista = 0;

  /* =================================================================
   * GUARDADOS ANTIGUOS (mapa de 96 × 72 casillas, solo bosque)
   * ================================================================= */
  /**
   * Lleva una partida del mapa antiguo al grande: desplaza las posiciones
   * (el bosque antiguo está ahora en el centro), traduce las zonas antiguas
   * a biomas, manda a cada personaje vivo a su casa nueva y desplaza la
   * niebla del mapa. Idempotente (marca partida.mapa = 2).
   */
  function migrar(o) {
    if (o.mapa === 2) return false;
    const antigua = (o.jugador && Number.isFinite(o.jugador.x)) || esObjeto(o.personajes);
    o.mapa = 2;
    if (!antigua) return false;

    const A = DatosBiomas.ANTIGUO;
    const dx = A.desplazamiento.x * 16, dy = A.desplazamiento.y * 16;
    const zona = (z) => (typeof z === 'string' && A.zonas[z]) || z;
    const mover = (obj) => {
      if (esObjeto(obj) && Number.isFinite(obj.x) && Number.isFinite(obj.y)) { obj.x += dx; obj.y += dy; }
    };

    // 1) Jugador, objetos del suelo, delitos y el evento a medias
    mover(o.jugador);
    for (const s of Array.isArray(o.objetosSuelo) ? o.objetosSuelo : []) mover(s);
    if (esObjeto(o.justicia)) for (const d of Array.isArray(o.justicia.delitos) ? o.justicia.delitos : []) mover(d);
    if (esObjeto(o.eventoPendiente) && esObjeto(o.eventoPendiente.contexto)) mover(o.eventoPendiente.contexto);

    // 2) Personajes: los vivos vuelven a su casa nueva; los muertos se quedan donde cayeron
    for (const [id, st] of Object.entries(esObjeto(o.personajes) ? o.personajes : {})) {
      if (!esObjeto(st)) continue;
      const def = DatosPersonajes.porId(id);
      if (st.estado === 'muerto' || !def) mover(st.ubicacion);
      else if (esObjeto(st.ubicacion)) Object.assign(st.ubicacion, { zona: def.zona, x: def.x, y: def.y });
      if (esObjeto(st.vida)) { st.vida.destino = null; st.vida.viaje = null; }
    }
    if (esObjeto(o.mundo)) o.mundo.zonaCaliente = null;

    // 3) Zonas antiguas → biomas, en todo el guardado (recuerdos, sucesos, crónica…)
    (function recorrer(v, prof) {
      if (prof > 12 || v === null || typeof v !== 'object') return;
      if (Array.isArray(v)) { for (const x of v) recorrer(x, prof + 1); return; }
      for (const k of Object.keys(v)) {
        if (k === 'zona' && typeof v[k] === 'string') v[k] = zona(v[k]);
        else recorrer(v[k], prof + 1);
      }
    })(o, 0);

    // 4) Reputación por zona: se juntan las zonas antiguas que caen en el mismo bioma
    if (esObjeto(o.justicia) && esObjeto(o.justicia.reputacion)) {
      const nueva = {};
      for (const [z, r] of Object.entries(o.justicia.reputacion)) {
        if (!esObjeto(r)) continue;
        const k = zona(z);
        const prev = nueva[k];
        nueva[k] = prev ? {
          valor: Util.limitar((prev.valor || 0) + (r.valor || 0), -100, 100),
          recompensa: (prev.recompensa || 0) + (r.recompensa || 0),
          destierro: Math.max(prev.destierro || 0, r.destierro || 0),
        } : { ...r };
      }
      o.justicia.reputacion = nueva;
    }

    // 5) Niebla: las celdas descubiertas se desplazan con el bosque
    const ni = esObjeto(o.interfaz) && esObjeto(o.interfaz.niebla) ? o.interfaz.niebla : null;
    if (ni && esObjeto(ni.filas) && ni.celda) {
      const cx = Math.round(dx / ni.celda), cy = Math.round(dy / ni.celda);
      const filas = {};
      for (const [k, fila] of Object.entries(ni.filas)) {
        if (typeof fila === 'string' && fila.includes('1')) filas[Number(k) + cy] = '0'.repeat(cx) + fila;
      }
      ni.filas = filas;
    }
    o.viaje = null;   // se recalcula con la posición nueva
    console.info('[Viaje] Guardado del mapa antiguo adaptado al mapa grande.');
    return true;
  }

  /** Completa partida.viaje (zona actual) tras migrar. */
  function normalizar(o) {
    const v = esObjeto(o.viaje) ? o.viaje : {};
    if (!DatosBiomas.BIOMAS[v.zona]) {
      const j = o.jugador && Number.isFinite(o.jugador.x) ? o.jugador : Mundo.puntoInicio();
      v.zona = Mundo.biomaEn(j.x, j.y);
    }
    if (!esObjeto(v.enCurso) || !DatosBiomas.BIOMAS[v.enCurso.hacia] || !Number.isFinite(v.enCurso.x)) v.enCurso = null;
    o.viaje = v;
  }

  /**
   * La posición del jugador se acaba de fijar (al cargar): si su zona no
   * está ni siquiera cerca (guardado raro, teletransporte…), manda el suelo.
   * Cerca de una frontera se respeta la zona guardada.
   */
  function ajustarZona() {
    const p = partida();
    if (!p || !p.viaje || p.viaje.enCurso) return;
    const z = p.viaje.zona;
    for (let a = 0; a < 8; a++) for (const r of [0, 48, 96]) {
      if (Mundo.biomaEn(Jugador.x + Math.cos(a * Math.PI / 4) * r, Jugador.y + Math.sin(a * Math.PI / 4) * r) === z) return;
    }
    p.viaje.zona = Mundo.biomaEn(Jugador.x, Jugador.y);
  }

  const zonaActual = () => (partida() && partida().viaje ? partida().viaje.zona : DatosBiomas.ORDEN[0]);

  function fijarZona(z) {
    const p = partida();
    if (!p || !DatosBiomas.BIOMAS[z]) return;
    const antes = p.viaje.zona;
    p.viaje.zona = z;
    if (antes !== z) Avisos.mostrar(`Entras en ${DatosBiomas.enFrase(z)}`, 'viaje');
    actualizarHUD();
  }

  /* =================================================================
   * PLANIFICAR UN VIAJE
   * ================================================================= */
  /** El momento (día y nombre) tras avanzar n momentos desde ahora. */
  function momentoTras(n) {
    const p = partida();
    const M = Estado.MOMENTOS;
    let i = Math.max(0, M.findIndex((m) => m.id === p.momento)) + n;
    const dia = p.dia + Math.floor(i / M.length);
    i %= M.length;
    return { dia, momento: M[i].id, nombre: M[i].nombre, terminada: dia > p.diasTotales };
  }

  /** Probabilidad de un evento de camino al cruzar una zona. */
  function probabilidadEvento(zona, momentos) {
    const V = C();
    const base = V.probEvento[zona] != null ? V.probEvento[zona] : 0.25;
    const m = V.porMomento[partida().momento] || 1;
    let guerraMult = 1;
    if (typeof Guerra !== 'undefined' && (zona === 'bosque' || zona === 'desierto')) {
      guerraMult = ConfigMundo.guerra.viajeRiesgoGuerra[Guerra.fase()] || 1;
    }
    return Util.limitar(base * m * guerraMult * (1 + V.porMomentoExtra * Math.max(0, momentos - 1)), 0, V.maxProbEvento);
  }

  /** Punto de una ruta (lista de puntos) a una fracción f de su longitud. */
  function puntoEnRuta(desde, ruta, f) {
    const total = Mundo.longitudRuta(desde, ruta);
    let resto = total * Util.limitar(f, 0, 1), a = desde;
    for (let k = 0; k < ruta.length; k++) {
      const b = ruta[k], l = Math.hypot(b.x - a.x, b.y - a.y);
      if (resto <= l && l > 0) return { x: a.x + (b.x - a.x) * resto / l, y: a.y + (b.y - a.y) * resto / l, k };
      resto -= l; a = b;
    }
    return { x: a.x, y: a.y, k: ruta.length };
  }

  /**
   * Prepara un viaje hasta (x, y). Devuelve null si el destino está en la
   * misma zona (moverse dentro de la zona es gratis) o un plan con la ruta,
   * el coste y los avisos. { error } si no se puede llegar.
   */
  function planificar(x, y) {
    const p = partida();
    const desde = zonaActual();
    const hacia = Mundo.biomaEn(x, y);
    if (hacia === desde) return null;
    const origen = { x: Jugador.x, y: Jugador.y };
    const ruta = Mundo.buscarRuta(origen.x, origen.y, x, y);
    if (!ruta || !ruta.length) return { error: 'No encuentras ningún camino hasta allí.' };
    const final = ruta[ruta.length - 1];
    const llegaA = Mundo.biomaEn(final.x, final.y);
    if (llegaA === desde) return null;   // el destino real (la orilla, etc.) sigue en tu zona
    const longitud = Mundo.longitudRuta(origen, ruta);
    const momentos = Math.max(C().minMomentos, Math.round(longitud / C().distanciaPorMomento));

    // Zonas que se cruzan (en orden) y la del posible evento
    const cruzadas = [];
    for (let f = 0; f <= 1.0001; f += 0.05) {
      const q = puntoEnRuta(origen, ruta, f);
      const b = Mundo.biomaEn(q.x, q.y);
      if (cruzadas[cruzadas.length - 1] !== b) cruzadas.push(b);
    }
    const [e0, e1] = C().puntoEvento;
    const fEvento = e0 + Estado.aleatorio() * (e1 - e0);
    const pe = puntoEnRuta(origen, ruta, fEvento);
    const zonaEvento = Mundo.biomaEn(pe.x, pe.y);
    const probEvento = probabilidadEvento(zonaEvento, momentos);

    // Avisos
    const avisos = [];
    const llegada = momentoTras(momentos);
    if (p.momento === 'noche' || llegada.momento === 'noche') avisos.push('Viajarás de noche: los caminos son más peligrosos.');
    const rep = Justicia.estadoReputacion(llegaA);
    const rz = Justicia.zona(llegaA);
    if (rep === 'buscado') avisos.push(`En ${DatosBiomas.enFrase(llegaA)} te buscan${ConfigMundo.zonas[llegaA] && ConfigMundo.zonas[llegaA].guardia ? ' y hay guardias' : ''}.`);
    else if (rep === 'sospechoso') avisos.push(`En ${DatosBiomas.enFrase(llegaA)} te miran con recelo.`);
    else if (rep === 'heroe') avisos.push(`En ${DatosBiomas.enFrase(llegaA)} te reciben como a un héroe.`);
    if (rz.destierro > p.dia) avisos.push(`Te desterraron de allí hasta el día ${rz.destierro}.`);
    if (rz.recompensa > 0) avisos.push(`Ofrecen ${rz.recompensa} monedas por tu cabeza.`);
    if (p.flags.herido) avisos.push('Estás herido: el viaje será duro y otra herida podría ser fatal.');
    if (!(Number(p.flags.provisiones) > 0) && momentos >= 3) avisos.push('No llevas provisiones para un viaje tan largo.');
    if (typeof Guerra !== 'undefined') {
      const f = Guerra.fase();
      if ((f === 'escaramuzas' || f === 'guerraAbierta') && (cruzadas.includes('bosque') || cruzadas.includes('desierto'))) {
        avisos.push(f === 'guerraAbierta' ? 'Hay guerra abierta: patrullas y emboscadas vigilan el camino.' : 'Hay escaramuzas en el camino entre el Pueblo y el Oasis.');
      }
      const bDest = Guerra.bandoDeZona(llegaA);
      if (bDest && Guerra.estadoReputacionBando(bDest) === 'enemigo') {
        avisos.push(`Eres considerado enemigo en ${DatosBiomas.enFrase(llegaA)}.`);
      }
    }
    if (llegada.terminada) avisos.push('El viaje no terminará antes del final de tu historia.');
    const [r0, r1] = C().riesgo;
    const riesgo = probEvento < r0 ? 'bajo' : probEvento < r1 ? 'medio' : 'alto';

    return {
      desde, hacia: llegaA, x: final.x, y: final.y, ruta, origen, longitud, momentos,
      llegada, cruzadas, fEvento, zonaEvento, probEvento, riesgo, avisos,
    };
  }

  /** Ventana de confirmación (formato de Dialogo.mostrarEvento). */
  function vistaConfirmacion(plan) {
    const n = plan.momentos;
    const por = plan.cruzadas.filter((z) => z !== plan.desde && z !== plan.hacia);
    const lineas = [
      `Vas ${DatosBiomas.conPreposicion('de', plan.desde)} ${DatosBiomas.conPreposicion('a', plan.hacia)}` +
        (por.length ? `, pasando por ${por.map(DatosBiomas.enFrase).join(' y ')}` : '') + '.',
      `El viaje te llevará ${n} ${n === 1 ? 'momento' : 'momentos'} del día: llegarás ` +
        (plan.llegada.terminada ? 'cuando ya todo haya terminado.' :
          `el día ${plan.llegada.dia}, ${plan.llegada.nombre.toLowerCase()}.`),
      `Riesgo en el camino: ${plan.riesgo}.`,
    ];
    if (plan.avisos.length) lineas.push('', ...plan.avisos.map((a) => '· ' + a));
    return {
      titulo: `Viajar a ${DatosBiomas.nombre(plan.hacia)}`,
      tipoNombre: 'Viaje', tipoColor: '#c9a545',
      texto: lineas.join('\n'),
      opciones: [
        { texto: `Ponerse en camino (${n} ${n === 1 ? 'momento' : 'momentos'})`, disponible: true, indice: 0 },
        { texto: 'Quedarse aquí', disponible: true, indice: 1 },
      ],
    };
  }

  /* =================================================================
   * RECORRIDO (el personaje anda el camino a paso rápido)
   * ================================================================= */
  /** Anda la ruta hasta el final; resuelve al llegar (o al saltar con un click). */
  function recorrer(ruta) {
    return new Promise((resolver) => {
      if (!ruta || !ruta.length) { resolver(); return; }
      marcha = { resolver, fin: ruta[ruta.length - 1] };
      Jugador.seguirRuta(ruta, C().velocidadJugador);
    });
  }

  /** Divide una ruta en dos por una fracción de su longitud. */
  function partirRuta(origen, ruta, f) {
    const q = puntoEnRuta(origen, ruta, f);
    const punto = Mundo.puedeEstar(q.x, q.y) ? { x: q.x, y: q.y } : ruta[Math.min(q.k, ruta.length - 1)];
    return [ruta.slice(0, q.k).concat([punto]), [punto].concat(ruta.slice(q.k))];
  }

  /** Un click durante el viaje: llega ya al final del tramo. */
  function saltar() {
    if (!marcha) return false;
    Jugador.colocar(marcha.fin.x, marcha.fin.y);
    Mundo.centrarCamara(marcha.fin.x, marcha.fin.y);
    return true;
  }

  /** Cada fotograma (main.js). */
  function actualizar() {
    if (marcha && !Jugador.enRuta) {
      // Si algo le cortó el paso, llega igualmente al final del tramo
      const { resolver, fin } = marcha;
      if (Math.hypot(Jugador.x - fin.x, Jugador.y - fin.y) > 24) Jugador.colocar(fin.x, fin.y);
      marcha = null;
      resolver();
    }
  }

  function cancelar() {
    if (!marcha) return;
    const r = marcha.resolver;
    marcha = null;
    Jugador.detener();
    r();
  }

  /** Pista (con freno) cuando se arrastra hacia otra zona. */
  function pistaOtraZona() {
    const ahora = performance.now();
    if (ahora - ultimaPista < 2500) return;
    ultimaPista = ahora;
    UI.mostrarAviso('Eso está en otra zona: pulsa (sin arrastrar) para planear el viaje.');
  }

  /* =================================================================
   * HUD: nombre de la zona actual
   * ================================================================= */
  function actualizarHUD() {
    const el = document.getElementById('hud-zona');
    if (!el) return;
    const p = partida();
    if (!p || !p.viaje) { el.textContent = ''; return; }
    const z = p.viaje.zona;
    const rep = Justicia.estadoReputacion(z);
    const marca = { heroe: ' · héroe', sospechoso: ' · sospechoso', buscado: ' · ¡te buscan!' }[rep] || '';
    // Fase de correcciones: dentro de un pueblo se lee su nombre propio
    const pueblo = typeof Pueblos !== 'undefined' ? Pueblos.actual() : null;
    el.textContent = (pueblo ? pueblo.nombre + ' · ' : '') + DatosBiomas.nombre(z) + marca;
    el.dataset.reputacion = rep;
    el.title = DatosBiomas.BIOMAS[z].descripcion;
  }

  return {
    migrar, normalizar, ajustarZona, zonaActual, fijarZona,
    planificar, vistaConfirmacion, probabilidadEvento, momentoTras,
    recorrer, partirRuta, saltar, actualizar, cancelar, pistaOtraZona, actualizarHUD,
    get enMarcha() { return !!marcha; },
  };
})();
