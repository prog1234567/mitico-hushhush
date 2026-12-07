'use strict';
/* =====================================================================
 * flow.js — Flujo de la partida: une Estado, Motor y Dialogo.
 *
 *   entrar()            al cargar una partida (día 1, reanudar, final…)
 *   visitarPunto(p)     al llegar a un punto de interés
 *   hablarCon(id)       al llegar junto a un personaje (conversacion.js)
 *   examinarRestos(id)  al llegar a los restos de un personaje muerto
 *   descansar()         dejar pasar un momento del día
 *   viajar(x, y)        fase 5: ir a otra zona (cuesta momentos; ver viaje.js)
 *   (interno) intervenir()  fase 3B: dos vecinos tienen un encuentro cerca
 *                       del jugador y este decide qué hacer (encuentros.js)
 *
 * Reglas de tiempo:
 *   - Visitar un punto de interés cuesta su "coste" (1 momento) y la
 *     decisión que se tome allí, el "tiempo" de la opción (1 por defecto).
 *   - Tras la noche empieza el día siguiente: transición + posible evento.
 *   - Al acabar la noche del último día se llama a mostrarFinal().
 *   - (Fase 5) Moverse dentro de una zona es gratis; viajar a otra cuesta
 *     momentos según la distancia andando (ConfigMundo.viaje).
 *
 * Solo se ejecuta una secuencia a la vez ("ocupado"). Si el jugador sale
 * a perfiles a mitad, cancelar() la interrumpe; lo pendiente queda en el
 * guardado (eventoPendiente / tiempoPendiente) y se reanuda al volver.
 * ===================================================================== */

const Flujo = (() => {
  const CANCELADO = Symbol('cancelado');

  let ocupado = false;
  let generacion = 0;   // cambia al cancelar: invalida las secuencias en curso
  let acciones = {};    // { guardar(), alTerminarPartida() }
  let despertarForzado = null;   // depuración: fija cuánto ha despertado el bosque

  function configurar(callbacks) { acciones = callbacks; }

  function guardar() { if (acciones.guardar) acciones.guardar(); }

  /** Refresca el HUD y la luz del mundo con el estado actual. */
  function actualizarVista(inmediato = false) {
    if (!Estado.partida) return;
    UI.actualizarJuego(Estado.vistaHUD());
    Mundo.fijarMomento(Estado.partida.momento, inmediato);
    Mundo.fijarDespertar(despertarDelBosque());
    Viaje.actualizarHUD();
  }

  /**
   * Fase 5: cuánto ha despertado el bosque (0..1). Crece con los días y
   * con tu afinidad con el bosque (ConfigMundo.despertar).
   */
  function despertarDelBosque() {
    if (despertarForzado !== null) return despertarForzado;
    const p = Estado.partida, D = ConfigMundo.despertar;
    const dias = p.diasTotales > 1 ? (p.dia - 1) / (p.diasTotales - 1) : 1;
    const afinidad = Math.max(0, p.stats.afinidadBosque || 0) / 100;
    return Util.limitar(dias * D.porDia + afinidad * D.porAfinidad, 0, 1);
  }

  /* ---------- Secuencias (una a la vez, cancelables) ---------- */
  async function secuencia(fn) {
    if (ocupado || !Estado.partida) return;
    ocupado = true;
    const gen = generacion;
    try {
      await fn(gen);
    } catch (err) {
      if (err !== CANCELADO) console.error(err);
    } finally {
      if (gen === generacion) ocupado = false;
    }
  }

  /** Espera una ventana; si se cerró a la fuerza o se canceló, aborta la secuencia. */
  async function esperar(promesa, gen) {
    const r = await promesa;
    if (r === null || gen !== generacion) throw CANCELADO;
    return r;
  }

  /** Espera unos milisegundos (abortando si se cancela mientras tanto). */
  async function pausa(ms, gen) {
    await new Promise((r) => setTimeout(r, ms));
    if (gen !== generacion) throw CANCELADO;
  }

  function cancelar() {
    generacion++;
    ocupado = false;
    Viaje.cancelar();
    Dialogo.cerrarTodo();
    if (typeof EscenasEvento !== 'undefined') EscenasEvento.cancelar();
  }

  /* ---------- Fase 9A: eventos escenificados ---------- */
  /** ¿Se escenifica? (no en simulación rápida ni con las escenas desactivadas) */
  function hayEscenas() {
    return typeof EscenasEvento !== 'undefined' && EscenasEvento.modo() !== 'desactivadas' &&
      !(typeof Vida !== 'undefined' && Vida.modoRapido);
  }

  /** Espera una escena; si la partida se cancela mientras tanto, aborta. */
  async function verEscena(promesa, gen) {
    await promesa;
    if (gen !== generacion) throw CANCELADO;
  }

  /**
   * Un evento entero con su escena: entrada → decisión en la barra →
   * resultado según la opción y la tirada → secuelas. La escena solo
   * enseña: el resultado lo decide `resolver` (como siempre).
   * @param {{ ev?, ctx?, vista, id?, categoria? }} o  datos para EscenasEvento.preparar
   * @param {(indice) => object} resolver  aplica la opción y devuelve el resultado
   * @param {(indice, res) => object} [info]  { clave, intencion } para elegir la escena del resultado
   */
  async function eventoEscenificado(o, resolver, gen, info) {
    // Fase 9B: dentro de un edificio solo se escenifica lo que cabe en la sala
    const plan = hayEscenas() && (typeof Interiores === 'undefined' || Interiores.permiteEscena(o)) ? EscenasEvento.preparar(o) : null;
    try {
      if (plan) await verEscena(EscenasEvento.entrada(plan), gen);
      const indice = await esperar(Dialogo.mostrarEvento(o.vista, { barra: !!plan }), gen);
      const res = resolver(indice);
      if (plan) {
        Dialogo.ocultar();
        const extra = info ? info(indice, res) : {};
        await verEscena(EscenasEvento.resultado(plan, Object.assign({ indice, exito: res.exito, texto: res.texto }, extra)), gen);
      }
      await esperar(Dialogo.mostrarResultado(res, { barra: !!plan }), gen);
      return { indice, res };
    } finally {
      if (plan) EscenasEvento.cerrar(plan);
    }
  }

  /* =================================================================
   * PASOS DEL FLUJO
   * ================================================================= */

  /** Al entrar en una partida (nueva o cargada). */
  function entrar() {
    actualizarVista(true);
    secuencia(async (gen) => {
      const p = Estado.partida;
      if (p.terminada) { await mostrarFinal(gen); return; }

      // Reanudar una escena entre vecinos que se quedó sin decidir (fase 3B)
      if (Vida.intervencionPendiente()) await intervenir(gen);

      // Fase 5: un viaje que se quedó a medias (se cerró el juego por el camino)
      if (p.viaje.enCurso) { await terminarViajePendiente(gen); return; }

      // Reanudar un evento que se quedó a medias (con su lugar y su personaje)
      if (p.eventoPendiente) {
        const pend = p.eventoPendiente;
        const ev = Motor.porId(pend.id);
        if (ev) {
          const ctx = Object.assign({ origen: 'reanudar', zona: pend.zona }, pend.contexto || {});
          await ejecutarEvento(ev, pend.tiempoExtra || 0, ctx, gen);
          return;
        }
        p.eventoPendiente = null;
      }
      // Tiempo que quedó sin aplicar tras una decisión
      if (p.tiempoPendiente > 0) { await pasarTiempo(p.tiempoPendiente, gen); return; }

      await atenderJusticia(gen);
      // Partida nueva (o guardado antiguo sin diario): empieza el día
      if (!p.historial.length) await empezarDia(gen);
    });
  }

  /** Transición del día y posible evento de inicio de día. */
  async function empezarDia(gen, opciones = {}) {
    const p = Estado.partida;
    Estado.registrar({ tipo: 'dia', titulo: `Amanece el día ${p.dia}` });
    Mente.alEmpezarDia();   // rumores sobre ti que ya conoce medio bosque → diario
    actualizarVista();
    guardar();
    await esperar(Dialogo.transicionDia({
      dia: p.dia, diasTotales: p.diasTotales, momentoNombre: Estado.nombreMomento(p.momento),
    }), gen);
    if (p.dia > 1) Avisos.mostrar(`Ha amanecido: día ${p.dia} de ${p.diasTotales}`, 'dia');
    // Fase 3B: lo que ha llegado a tus oídos durante la noche
    const nuevas = Vida.noticiasNuevas();
    if (nuevas) Avisos.mostrar(`Noticias del día: ${nuevas} ${nuevas === 1 ? 'novedad' : 'novedades'} en tu diario`);

    // Lo que pase al amanecer ocurre donde está el jugador (para los testigos).
    // Tras dormir a cubierto, el amanecer trae menos sobresaltos.
    const factor = opciones.refugio ? ConfigMundo.refugio.factorAmanecer : opciones.hotel ? ConfigMundo.hotel.factorEventoNoche : 1;
    const prob = Motor.probabilidadInicioDia() * factor;
    const ctx = { origen: 'dia', zona: null, x: Jugador.x, y: Jugador.y, probabilidad: prob };
    Viaje.actualizarHUD();
    const ev = Motor.sortearEvento(ctx);
    guardar(); // el generador aleatorio ha avanzado
    if (ev) await ejecutarEvento(ev, 0, ctx, gen);
  }

  /**
   * Muestra un evento, aplica la opción elegida, enseña el resultado y
   * avanza el tiempo (el de la opción + tiempoExtra, p. ej. el del viaje).
   */
  async function ejecutarEvento(ev, tiempoExtra, ctxBase, gen) {
    const p = Estado.partida;
    // Personaje del evento: si ya no puede protagonizarlo (murió, huyó…), no ocurre
    let ctx = Motor.prepararContexto(ev, ctxBase);
    // Fase 4: un evento guardado cuyo protagonista ha muerto se cancela
    if (ctx && ctx.actor && Mente.estado(ctx.actor) && Mente.estado(ctx.actor).estado === 'muerto') ctx = null;
    if (!ctx) {
      p.eventoPendiente = null;
      await pasarTiempo(tiempoExtra, gen);
      return;
    }
    p.eventoPendiente = { id: ev.id, tiempoExtra, zona: ctx.zona || null, contexto: contextoGuardable(ctx) };
    guardar();

    const vista = Motor.vistaEvento(ev, ctx);
    Avisos.mostrar(`Nuevo suceso: ${vista.titulo}`);
    // Fase 9A: el evento se ve ocurrir en el mapa (entrada, decisión, resultado)
    await eventoEscenificado({ ev, ctx, vista }, (indice) => {
      const res = Motor.resolverOpcion(ev, indice, ctx);
      p.eventoPendiente = null;
      p.tiempoPendiente = res.tiempo + tiempoExtra;
      actualizarVista();
      guardar();
      return res;
    }, gen);
    if (Estado.partida.terminada) { await mostrarFinal(gen); return; }
    await pasarTiempo(p.tiempoPendiente, gen);
  }

  /** Lo del contexto que hace falta guardar para reanudar un evento. */
  function contextoGuardable(ctx) {
    const res = {};
    for (const k of ['zona', 'x', 'y', 'actor', 'eventoActor', 'recuerdoId', 'recuerdoTexto', 'fuente', 'fuenteId', 'recuerdoFalso', 'punto', 'desde', 'hacia']) {
      if (ctx[k] !== undefined && ctx[k] !== null) res[k] = ctx[k];
    }
    return res;
  }

  /** Avanza el reloj; puede empezar un día nuevo o terminar la partida. */
  async function pasarTiempo(n, gen, opciones = {}) {
    const p = Estado.partida;
    const antes = p.momento;
    p.tiempoPendiente = 0;
    const r = Estado.avanzarTiempo(n);
    actualizarVista();
    guardar();

    // Fase 3B: algo ha pasado entre vecinos delante del jugador
    if (!r.terminada && Vida.intervencionPendiente()) await intervenir(gen);
    if (r.terminada) { await mostrarFinal(gen); return; }
    await atenderJusticia(gen);
    if (p.terminada) return;
    // Correcciones: la noche a la intemperie es peligrosa (eventos nocturnos)
    const noche = typeof Refugio !== 'undefined' ? Refugio.contextoNoche(antes, r, opciones) : null;
    if (noche) {
      const ev = Motor.sortearEvento(noche);
      guardar();
      if (ev) {
        Avisos.mostrar('Algo se mueve en la oscuridad…', 'noche');
        await ejecutarEvento(ev, 0, noche, gen);
        if (p.terminada) return;
      }
    }
    if (r.diasPasados > 0) { await empezarDia(gen, opciones); return; }
    if (p.momento !== antes) {
      if (p.momento === 'noche') Avisos.mostrar('Ha empezado la noche', 'noche');
      else Avisos.mostrar('El sol empieza a bajar: es por la tarde', 'dia');
      if (typeof Refugio !== 'undefined') Refugio.avisar(antes);
    }
  }

  /**
   * Fase 3B: dos vecinos tienen un encuentro delante del jugador
   * (Encuentros lo dejó en partida.mundo.intervencion). Un aviso, un
   * instante para verlos (señal «!» sobre sus cabezas) y la ventana de
   * decisión: ayudar a uno, mediar, aprovecharse, mirar o marcharse.
   */
  async function intervenir(gen) {
    const enc = Vida.intervencionPendiente();
    if (!enc) return;
    Avisos.mostrar('Algo pasa cerca de ti…');
    // Correcciones: se les ve encararse antes de que decidas
    if (typeof Escenas !== 'undefined') Escenas.encuentro(enc, Encuentros.porId(enc.evento), null);
    await pausa(ConfigMundo.intervencion.esperaMs, gen);
    // Fase 9A: la decisión en la barra de abajo, con los vecinos a la vista
    const barra = hayEscenas();
    const indice = await esperar(Dialogo.mostrarEvento(Encuentros.vistaIntervencion(enc), { barra }), gen);
    const res = Encuentros.intervenir(enc, indice);
    actualizarVista();
    guardar();
    await esperar(Dialogo.mostrarResultado(res, { barra }), gen);
    if (res.alejarse) alejarse(res.alejarse);
  }

  /** Da unos pasos para apartarse de un sitio (al elegir "marcharte"). */
  function alejarse(lugar) {
    const dx = Jugador.x - lugar.x, dy = Jugador.y - lugar.y;
    const d = Math.hypot(dx, dy) || 1;
    const x = Jugador.x + (dx / d) * 110, y = Jugador.y + (dy / d) * 110;
    if (Mundo.puedeEstar(x, y)) Jugador.irA(x, y);
    else { const s = Mundo.sueloCercano(x, y); Jugador.irA(s.x, s.y); }
  }

  /* =================================================================
   * FASE 4: justicia, acciones, comercio, regalos y cuerpos
   * ================================================================= */

  /** Interrogatorios, arrestos, venganzas y chantajes pendientes. */
  async function atenderJusticia(gen) {
    if (!Justicia.pendiente() || Estado.partida.terminada) return;
    const quien = Justicia.pendiente().quien;
    if (!Mente.estado(quien) || Mente.estado(quien).estado !== 'vivo') {
      Estado.partida.justicia.pendiente = null;
      return;
    }
    Habitantes.senalar([quien], 'pendiente');
    const asunto = Justicia.pendiente();
    const vista = Justicia.vista();
    const guion = 'justicia.' + asunto.tipo;
    let res = null;
    if (hayEscenas()) {
      // Fase 9A: llegan, te sujetan, te llevan (o sales corriendo)…
      ({ res } = await eventoEscenificado({
        vista, actor: quien, categoria: 'justicia',
        id: DatosEscenasEvento.GUIONES[guion] ? guion : 'justicia.arresto',
      }, (indice) => {
        const r = Justicia.responder(indice);
        actualizarVista();
        guardar();
        return r;
      }, gen, (indice, r) => {
        const op = (vista.opciones || []).find((o) => o.indice === indice);
        const clave = Estado.partida.terminada ? 'ejecucion' : r.carcel ? 'carcel' : op && /huir/i.test(op.texto) ? 'huir' : null;
        return clave ? { clave } : {};
      }));
    } else {
      const indice = await esperar(Dialogo.mostrarEvento(vista), gen);
      res = Justicia.responder(indice);
      actualizarVista();
      guardar();
      // Correcciones: un arresto se ve (te sujetan y te llevan)
      if (res.carcel && typeof Escenas !== 'undefined' && !(typeof Vida !== 'undefined' && Vida.modoRapido)) {
        Dialogo.cerrarVentana();
        await Escenas.reproducir({ animacion: 'arresto', actor: quien, objetivo: 'jugador', resultado: 'exito' });
      }
      await esperar(Dialogo.mostrarResultado(res), gen);
    }
    Dialogo.cerrarVentana();
    if (Estado.partida.terminada) { await mostrarFinal(gen); return; }
    if (res.alejarse) alejarse({ x: res.alejarse.x + 8, y: res.alejarse.y + 8 });
    if (res.carcel) await cumplirCondena(res.carcel, gen);
  }

  /** Los días de calabozo pasan sin que puedas hacer nada. */
  async function cumplirCondena(dias, gen) {
    const r = Vida.simularRapido(dias * Estado.MOMENTOS.length);
    actualizarVista(true);
    guardar();
    if (r.terminada || Estado.partida.terminada) { await mostrarFinal(gen); return; }
    await empezarDia(gen);
  }

  /** Lanza lo pendiente de justicia fuera de otra secuencia (lo llama main.js). */
  function justiciaPendiente() {
    if (!ocupado && !Dialogo.abierto && Justicia.pendiente()) secuencia((gen) => atenderJusticia(gen));
  }

  /** Submenú de acciones. @returns {boolean} true si se hizo algo */
  async function menuAcciones(id, sobre, gen) {
    for (;;) {
      const { ids, vista } = Acciones.vistaAcciones(id, sobre);
      const accion = ids[await esperar(Dialogo.mostrarEvento(vista), gen)];
      if (!accion) return false;
      let inst = null;
      if (DatosAcciones.ACCIONES[accion].objeto !== 'no') {
        const o = Acciones.vistaObjetos(accion, id);
        const k = await esperar(Dialogo.mostrarEvento(o.vista), gen);
        if (k == null || k >= o.lista.length) continue;
        inst = o.lista[k];
      }
      const monedasAntes = Inventario.monedas();
      const res = Acciones.intentar(accion, id, inst);
      Estado.partida.tiempoPendiente = res.tiempo;
      actualizarVista();
      guardar();
      // Correcciones: la acción se ve en el mapa antes del resultado
      Dialogo.cerrarVentana();
      await escenaJugador(DatosEscenas.ACCION[accion], id, res, monedasAntes);
      await esperar(Dialogo.mostrarResultado(res), gen);
      Dialogo.cerrarVentana();
      if (Estado.partida.terminada) { await mostrarFinal(gen); return true; }
      if (res.tiempo) await pasarTiempo(res.tiempo, gen);
      else await atenderJusticia(gen);
      return true;
    }
  }

  /**
   * Correcciones: reproduce en el mapa lo que el jugador acaba de hacer a
   * alguien (escenas.js). La tirada ya está resuelta; aquí solo se enseña.
   */
  async function escenaJugador(animacion, id, res, monedasAntes = null) {
    if (!animacion || typeof Escenas === 'undefined') return;
    const st = Mente.estado(id);
    let resultado = res && res.exito != null ? (res.exito ? 'exito' : 'fallo') : 'neutro';
    if (st && st.estado === 'muerto' && res && res.exito) resultado = 'muerte';
    const textos = [];
    if (monedasAntes != null) {
      const dif = Inventario.monedas() - monedasAntes;
      if (dif) textos.push({ en: 'actor', texto: `${dif > 0 ? '+' : '−'}${Math.abs(dif)} monedas`, color: dif > 0 ? '#ffd84a' : '#e9b85c' });
    }
    await Escenas.reproducir({
      animacion, actor: 'jugador', objetivo: id, resultado, textos,
      probabilidad: res && Number.isFinite(res.probabilidad) ? res.probabilidad : null,
    });
    if (res && res.descubierto) Escenas.icono('jugador', 'exclamacion');
  }

  /** Comprar, vender o regalar. @returns {string} lo último que ha pasado */
  async function menuObjetos(id, modo, gen) {
    let aviso = modo === 'regalo' ? '¿Qué le das?' : '¿Hacemos trato?';
    for (;;) {
      const filas = [];
      if (modo === 'comercio') {
        for (const inst of Inventario.ofrece(id)) {
          const n = Inventario.precio(id, inst, true);
          filas.push({ texto: `Comprar ${Inventario.nombre(inst.id)} (${n})`, motivo: Inventario.monedas() < n ? 'No te llega' : !Inventario.libre() ? 'No te cabe' : '', hacer: () => Inventario.comprar(id, inst) });
        }
        for (const inst of Inventario.lista()) {
          const n = Inventario.precio(id, inst, false);
          filas.push({ texto: `Vender ${Inventario.nombre(inst.id)} (+${n})`, motivo: Mente.estado(id).vida.monedas < n ? 'No puede pagarlo' : '', hacer: () => Inventario.vender(id, inst) });
        }
      } else {
        for (const inst of Inventario.lista()) filas.push({ texto: `Regalar ${Inventario.nombre(inst.id)}`, motivo: '', hacer: () => Inventario.regalar(id, inst) });
      }
      const opciones = filas.map((f, indice) => ({ indice, texto: f.texto, disponible: !f.motivo, motivo: f.motivo, probabilidad: null }));
      opciones.push({ indice: filas.length, texto: 'Volver', disponible: true, motivo: '', probabilidad: null });
      const i = await esperar(Dialogo.mostrarEvento({
        id: 'trato-' + id, titulo: Mente.nombre(id), tipoNombre: modo === 'regalo' ? 'Regalo' : 'Comercio', tipoColor: '#d9a640',
        texto: `${aviso}\nTus monedas: ${Inventario.monedas()}`, opciones,
      }), gen);
      if (!filas[i]) return aviso;
      const antes = Inventario.monedas();
      aviso = filas[i].hacer();
      // Correcciones: el trato se ve (monedas que cambian de manos, un corazón al regalar)
      if (typeof Escenas !== 'undefined') {
        const dif = Inventario.monedas() - antes;
        if (dif) Escenas.flotanteJugador(`${dif > 0 ? '+' : '−'}${Math.abs(dif)} monedas`, dif > 0 ? '#ffd84a' : '#e9b85c');
        if (modo === 'regalo') Escenas.icono(id, 'corazon');
        else if (dif) Escenas.icono(id, 'moneda');
      }
      actualizarVista();
      guardar();
    }
  }

  /** Submenú de banda / saberes especiales en conversación (fase 6C). */
  async function menuBanda(id, gen) {
    if (typeof Banda === 'undefined') return 'No hay tratos disponibles.';
    let aviso = 'Tratos y saberes.';
    for (;;) {
      const ops = Banda.opcionesConversacion(id);
      if (!ops.length) return aviso;
      const opciones = ops.map((o, indice) => ({
        indice, texto: o.texto, disponible: o.disponible, motivo: o.motivo, probabilidad: null,
      }));
      opciones.push({ indice: ops.length, texto: 'Volver', disponible: true, motivo: '', probabilidad: null });
      const i = await esperar(Dialogo.mostrarEvento({
        id: 'banda-' + id, titulo: Mente.nombre(id), tipoNombre: 'Trato', tipoColor: '#8b6fd6',
        texto: `${aviso}\nTus monedas: ${Inventario.monedas()}`,
        opciones,
      }), gen);
      const elegido = ops[i];
      if (!elegido) return aviso;
      const r = Banda.ejecutar(elegido.id, id);
      aviso = r.texto;
      actualizarVista();
      guardar();
      if (r.tiempo) {
        Dialogo.cerrarVentana();
        await pasarTiempo(r.tiempo, gen);
        return null;
      }
    }
  }

  /** Submenú de guerra en conversación (fase 6B). */
  async function menuGuerra(id, gen) {
    if (typeof Guerra === 'undefined') return 'No hay asuntos de guerra.';
    let aviso = 'Asuntos de la guerra entre Robledo (el Pueblo) y Qasira (el Oasis).';
    for (;;) {
      const ops = Guerra.opcionesConversacion(id);
      const opciones = ops.map((o, indice) => ({
        indice, texto: o.texto, disponible: o.disponible, motivo: o.motivo, probabilidad: null,
      }));
      opciones.push({ indice: ops.length, texto: 'Volver', disponible: true, motivo: '', probabilidad: null });
      const i = await esperar(Dialogo.mostrarEvento({
        id: 'guerra-' + id, titulo: Mente.nombre(id), tipoNombre: 'Guerra', tipoColor: '#c9553f',
        texto: `${aviso}\nFase actual: ${DatosGuerra.FASES[Guerra.fase()].nombre} (${Math.round(Guerra.tension() * 100)} %)`,
        opciones,
      }), gen);
      const elegido = ops[i];
      if (!elegido) return aviso;
      const r = Guerra.ejecutarConversacion(elegido.id, id);
      aviso = r.texto;
      actualizarVista();
      guardar();
    }
  }

  /** Al llegar a un objeto del suelo. */
  function recogerObjeto(n) {
    if (ocupado) return;
    const texto = Inventario.recoger(n);
    if (texto) { UI.mostrarAviso(texto); guardar(); }
  }

  /** Al llegar a un punto de interés. */
  function visitarPunto(punto) {
    secuencia(async (gen) => {
      if (punto.id === 'hotelPueblo' && typeof Hotel !== 'undefined') {
        await Hotel.abrirMenu(esperar, pasarTiempo, actualizarVista, guardar, gen, null, (g) => Refugio.dormir('hotel', contextoFlujo(g), { edificio: 'hotel' }));
        return;
      }
      if (punto.id === 'espirituBosque' && typeof Espiritu !== 'undefined') {
        await Espiritu.abrirMenu(esperar, pasarTiempo, actualizarVista, guardar, gen);
        return;
      }
      const sabotajes = typeof Guerra !== 'undefined' ? Guerra.sabotajesParaLugar(punto.id) : [];
      if (sabotajes.length > 0) {
        const opciones = [
          { indice: 0, texto: `Explorar ${punto.nombre}`, disponible: true, motivo: '', probabilidad: null },
          ...sabotajes.map((s, idx) => ({ indice: idx + 1, texto: s.nombre, disponible: true, motivo: '', probabilidad: null })),
          { indice: sabotajes.length + 1, texto: 'Marcharse', disponible: true, motivo: '', probabilidad: null },
        ];
        const eleccion = await esperar(Dialogo.mostrarEvento({
          id: 'poi-guerra-' + punto.id, titulo: punto.nombre, tipoNombre: 'Lugar', tipoColor: '#c9a545',
          texto: `${punto.nombre}. Puedes recorrer el lugar o actuar en secreto sobre él.`, opciones,
        }), gen);
        if (eleccion === sabotajes.length + 1) { Dialogo.cerrarVentana(); return; }
        if (eleccion >= 1 && sabotajes[eleccion - 1]) {
          const res = Guerra.ejecutarSabotaje(sabotajes[eleccion - 1].id);
          actualizarVista();
          guardar();
          await esperar(Dialogo.mostrarResultado(res), gen);
          Dialogo.cerrarVentana();
          if (res.tiempo) await pasarTiempo(res.tiempo, gen);
          else await atenderJusticia(gen);
          return;
        }
      }
      const p = Estado.partida;
      if (PuntosInteres.visitadoHoy(punto)) {
        UI.mostrarAviso('Ya has estado aquí hoy. Vuelve mañana.');
        return;
      }
      p.puntosVisitados[punto.id] = p.dia;
      Estado.registrar({ tipo: 'viaje', titulo: `Llegas a ${punto.nombre}` });

      const coste = punto.coste != null ? punto.coste : 1;
      const ctx = {
        origen: 'punto', zona: punto.zona, punto: punto.id, x: punto.x, y: punto.y,
        probabilidad: punto.probabilidad != null ? punto.probabilidad : 1,
      };
      const ev = Motor.sortearEvento(ctx);
      if (ev) {
        await ejecutarEvento(ev, coste, ctx, gen);
      } else {
        p.tiempoPendiente = coste;
        guardar();
        await esperar(Dialogo.mostrarMensaje({
          titulo: punto.nombre,
          texto: punto.textoTranquilo || 'Todo está en calma.',
        }), gen);
        await pasarTiempo(coste, gen);
      }
    });
  }

  /* =================================================================
   * FASE 5: VIAJES ENTRE ZONAS
   * ================================================================= */
  /**
   * Viajar a (x, y), que está en otra zona: confirma (coste, llegada y
   * avisos), recorre el camino, quizá un evento de camino y pasa el tiempo.
   * @param {Function} [alLlegar] se llama al terminar el viaje (p. ej. visitar el punto)
   * @param {boolean} [sinConfirmar] depuración: salta la confirmación
   */
  function viajar(x, y, alLlegar = null, sinConfirmar = false) {
    let llegado = false;
    return secuencia(async (gen) => {
      const plan = Viaje.planificar(x, y);
      if (!plan) { if (Jugador.irA(x, y)) llegado = true; return; }
      if (plan.error) { UI.mostrarAviso(plan.error); return; }
      if (!sinConfirmar) {
        const i = await esperar(Dialogo.mostrarEvento(Viaje.vistaConfirmacion(plan)), gen);
        Dialogo.cerrarVentana();
        if (i !== 0) return;
      }
      await hacerViaje(plan, gen);
      llegado = true;
    }).then(() => { if (llegado && alLlegar) alLlegar(); });
  }

  async function esperarMarcha(promesa, gen) {
    await promesa;
    if (gen !== generacion) throw CANCELADO;
  }

  async function hacerViaje(plan, gen) {
    const p = Estado.partida;
    p.viaje.enCurso = { desde: plan.desde, hacia: plan.hacia, x: Math.round(plan.x), y: Math.round(plan.y), momentos: plan.momentos, evento: false };
    Estado.registrar({ tipo: 'viaje', titulo: `Te pones en camino hacia ${DatosBiomas.enFrase(plan.hacia)}` });
    guardar();
    Avisos.mostrar(`De camino ${DatosBiomas.conPreposicion('a', plan.hacia)}… (pulsa para adelantar)`, 'viaje');

    // Primer tramo, hasta donde puede pasar algo
    const [ida, resto] = Viaje.partirRuta(plan.origen, plan.ruta, plan.fEvento);
    await esperarMarcha(Viaje.recorrer(ida), gen);

    // Evento de camino (según la zona que se cruza, el momento y la duración)
    const ctx = {
      origen: 'viaje', zona: plan.zonaEvento, desde: plan.desde, hacia: plan.hacia,
      x: Jugador.x, y: Jugador.y, probabilidad: plan.probEvento,
    };
    p.viaje.enCurso.evento = true;
    const ev = Motor.sortearEvento(ctx);
    guardar();
    if (ev) await ejecutarEvento(ev, 0, ctx, gen);
    if (p.terminada) return;

    await esperarMarcha(Viaje.recorrer(resto), gen);
    p.viaje.enCurso = null;
    Viaje.fijarZona(plan.hacia);
    Estado.registrar({ tipo: 'viaje', titulo: `Llegas ${DatosBiomas.conPreposicion('a', plan.hacia)}` });
    p.tiempoPendiente = plan.momentos;
    guardar();
    await pasarTiempo(plan.momentos, gen);
  }

  /** Al cargar a mitad de un viaje: se llega al destino y pasa el tiempo. */
  async function terminarViajePendiente(gen) {
    const p = Estado.partida, v = p.viaje.enCurso;
    if (p.eventoPendiente) {
      const pend = p.eventoPendiente;
      const ev = Motor.porId(pend.id);
      p.eventoPendiente = null;
      if (ev) await ejecutarEvento(ev, 0, Object.assign({ origen: 'viaje', zona: pend.zona }, pend.contexto || {}), gen);
    }
    const s = Mundo.sueloCercano(v.x, v.y);
    Jugador.colocar(s.x, s.y);
    Mundo.centrarCamara(s.x, s.y);
    p.viaje.enCurso = null;
    Viaje.fijarZona(v.hacia);
    guardar();
    await pasarTiempo(v.momentos, gen);
  }

  /**
   * Conversación con un personaje: la ventana de decisiones se repite con
   * cada respuesta hasta que la charla termina (ayudar, favor, amenazar
   * o despedirse).
   */
  function hablarCon(id) {
    secuencia((gen) => conversar(id, gen));
  }

  /** La conversación en sí (también desde la puerta de una casa, dentro de otra secuencia). */
  async function conversar(id, gen) {
    {
      const p = Estado.partida;
      const st = Mente.estado(id);
      if (!st || st.estado !== 'vivo') {
        UI.mostrarAviso(`${Mente.nombre(id)} ya no está aquí.`);
        return;
      }
      const u = Habitantes.dondeEsta(id) || st.ubicacion;
      Jugador.mirarHacia(u.x, u.y);
      const lugar = { zona: st.ubicacion.zona, x: u.x, y: u.y };

      let texto = Conversacion.acogida(id);
      for (;;) {
        const indice = await esperar(Dialogo.mostrarEvento(Conversacion.vista(id, texto)), gen);
        const r = Conversacion.responder(id, indice, lugar);
        // Correcciones: se ve el gesto (hablar, ayudar, amenazar…) en el mapa
        const anim = typeof DatosEscenas !== 'undefined' ? DatosEscenas.CONVERSACION[r.accion] : null;
        if (anim && !r.submenu) {
          if (r.fin && !r.cerrar) { Dialogo.cerrarVentana(); await escenaJugador(anim, id, r); }
          else Escenas.reproducir({ animacion: anim, actor: 'jugador', objetivo: id, resultado: r.exito == null ? 'neutro' : r.exito ? 'exito' : 'fallo' });
        }
        if (r.submenu === 'acciones') {
          if (await menuAcciones(id, 'vivo', gen)) { Dialogo.cerrarVentana(); return; }
          continue;
        }
        if (r.submenu === 'hotel' && typeof Hotel !== 'undefined') {
          const msg = await Hotel.abrirMenu(esperar, pasarTiempo, actualizarVista, guardar, gen, id, (g) => Refugio.dormir('hotel', contextoFlujo(g), { edificio: 'hotel' }));
          if (msg === null) return;
          texto = msg;
          continue;
        }
        if (r.submenu === 'guerra') { texto = await menuGuerra(id, gen); continue; }
        if (r.submenu === 'banda') {
          const msg = await menuBanda(id, gen);
          if (msg === null) return;
          texto = msg;
          continue;
        }
        if (r.submenu) { texto = await menuObjetos(id, r.submenu, gen); continue; }
        p.tiempoPendiente = r.tiempo || 0;
        actualizarVista();
        guardar();
        if (!r.fin) { texto = r.texto; continue; }
        if (r.cerrar) {
          Dialogo.cerrarVentana();
          if (r.aviso) UI.mostrarAviso(r.aviso);
          return;
        }
        await esperar(Dialogo.mostrarResultado(r), gen);
        if (r.tiempo) await pasarTiempo(r.tiempo, gen);
        return;
      }
    }
  }

  /* =================================================================
   * CORRECCIONES: CASAS, EDIFICIOS Y DORMIR
   * ================================================================= */
  /** Lo que edificios.js y refugio.js necesitan del flujo. */
  function contextoFlujo(gen) {
    const ctx = {
      gen, esperar, pasarTiempo, actualizarVista, guardar,
      conversar, menuObjetos, menuAcciones,
      escena: (o) => Escenas.reproducir(o),
      dormir: (refugioId, g, opciones = {}) => Refugio.dormir(refugioId, contextoFlujo(g), opciones),
      hotel: (g, enc) => Hotel.abrirMenu(esperar, pasarTiempo, actualizarVista, guardar, g, enc,
        (g2) => Refugio.dormir('hotel', contextoFlujo(g2), { edificio: 'hotel' })),
      // Fase 9B: cruzar la puerta y seguir la partida dentro (interiores.js)
      entrarInterior: (id, modo, opciones = {}) => Interiores.entrar(id, modo, ctx, opciones),
    };
    return ctx;
  }

  /** Fase 9B: una acción dentro de un interior (usar un mueble, una reacción…), como secuencia. */
  function enInterior(fn) {
    secuencia((gen) => fn(contextoFlujo(gen)));
  }

  /** Al llegar a la puerta de una casa o de un edificio. */
  function visitarEdificio(id) {
    secuencia(async (gen) => {
      await Edificios.abrir(id, contextoFlujo(gen));
      Dialogo.cerrarVentana();
    });
  }

  /**
   * El botón «Dormir hasta el amanecer»: duerme en el refugio de al lado,
   * te lleva hasta el más cercano o duermes al raso (con su riesgo).
   */
  function dormir() {
    // Dentro de un edificio se duerme en su cama (o se dice por qué no)
    if (typeof Interiores !== 'undefined' && Interiores.activo) { enInterior((ctx) => Interiores.dormirAqui(ctx)); return; }
    secuencia(async (gen) => {
      const p = Estado.partida;
      const filas = Refugio.opcionesDormir();
      const opciones = filas.map((f, indice) => ({ indice, texto: f.texto, disponible: !f.motivo, motivo: f.motivo, probabilidad: null }));
      opciones.push({ indice: filas.length, texto: 'Todavía no', disponible: true, motivo: '', probabilidad: null });
      const cerca = Refugio.masCercano();
      const i = await esperar(Dialogo.mostrarEvento({
        id: 'dormir', titulo: 'Pasar la noche', tipoNombre: Estado.nombreMomento(p.momento), tipoColor: '#5a6ab0',
        texto: (p.momento === 'noche'
          ? 'Es noche cerrada. A la intemperie rondan bandidos y alimañas; bajo techo, el amanecer llega tranquilo.'
          : 'El sol se pone pronto. Mejor tener un techo antes de que oscurezca.') +
          (cerca ? `\nRefugio más cercano: ${Edificios.ficha(cerca.edificio).nombre} (${Refugio.rumbo(cerca)}).` : ''),
        opciones,
      }), gen);
      Dialogo.cerrarVentana();
      const f = filas[i];
      if (!f) return;
      if (f.refugio) { await Refugio.dormir(f.refugio, contextoFlujo(gen), { edificio: f.edificio }); return; }
      if (f.ir) {
        const puerta = f.ir.puerta;
        if (Mundo.biomaEn(puerta.x, puerta.y) !== Viaje.zonaActual()) {
          const plan = Viaje.planificar(puerta.x, puerta.y);
          if (plan && !plan.error) {
            const k = await esperar(Dialogo.mostrarEvento(Viaje.vistaConfirmacion(plan)), gen);
            Dialogo.cerrarVentana();
            if (k === 0) await hacerViaje(plan, gen);
          }
        } else if (Jugador.irA(puerta.x, puerta.y)) {
          Mundo.efectoClick(puerta.x, puerta.y, true);
          if (acciones.alIrAEdificio) acciones.alIrAEdificio(f.ir.edificio);
        }
        return;
      }
      if (f.raso) {
        // Al raso: pasa el tiempo hasta el amanecer y la noche decide
        Estado.registrar({ tipo: 'sistema', titulo: 'Duermes al raso', texto: 'Te tumbas donde puedes, con la bolsa bajo la cabeza.' });
        await Escenas.reproducir({ animacion: 'dormir', actor: 'jugador', resultado: 'neutro' });
        await esperar(Dialogo.transicionTexto('Duermes al raso…', 'Con un ojo abierto'), gen);
        await pasarTiempo(Refugio.momentosHastaAmanecer(), gen);
      }
    });
  }

  /** Al llegar a los restos de un personaje. */
  function examinarRestos(id) {
    secuencia(async (gen) => {
      const st = Mente.estado(id), d = Mente.definicion(id);
      if (!st || st.estado !== 'muerto') return;
      const cuando = st.estadoDesde;
      const cuerpo = Justicia.cuerpo(id);
      if (cuerpo && cuerpo.estado === 'expuesto') {
        Jugador.mirarHacia(st.ubicacion.x, st.ubicacion.y);
        await menuAcciones(id, 'cuerpo', gen);
        Dialogo.cerrarVentana();
        return;
      }
      await esperar(Dialogo.mostrarMensaje({
        titulo: `Restos de ${d.nombre}`,
        texto: `Tierra removida y dos palos atados en cruz. Aquí yace ${d.nombre}, ${Mente.nombreEspecie(id)} ${d.oficio}.\n` +
          `Murió el día ${cuando.dia}, por la ${Estado.nombreMomento(cuando.momento).toLowerCase()}. Alguien ha dejado una flor blanca.`,
      }), gen);
    });
  }

  /** Dejar pasar un momento del día sin hacer nada. */
  function descansar() {
    secuencia(async (gen) => {
      const enHotel = typeof Hotel !== 'undefined' && Hotel.tieneHabitacion() && Hotel.cercaDelHotel();
      if (enHotel) {
        Estado.aplicarEfectos({ flags: { herido: false } });
        Estado.registrar({ tipo: 'sistema', titulo: 'Descansas en tu habitación del hotel' });
        UI.mostrarAviso('Descansas en el hotel…');
        await pasarTiempo(1, gen, { hotel: true });
      } else {
        Estado.registrar({ tipo: 'sistema', titulo: 'Descansas un rato bajo los árboles' });
        UI.mostrarAviso('Descansas un rato…');
        await pasarTiempo(1, gen);
      }
    });
  }

  /** Final temprano voluntario: marcharse del valle desde el menú. */
  function marcharse() {
    secuencia(async (gen) => {
      const p = Estado.partida;
      if (!p || p.terminada) return;
      Final.marcarTemprano('marcha', 'Decidiste recoger tus cosas y marcharte del valle antes de que acabase el ciclo.');
      p.terminada = true;
      await mostrarFinal(gen);
    });
  }

  /**
   * Escena final (La Noche del Despertar) + Crónica final por capítulos
   * y guardado del final en el perfil (fase 7).
   */
  async function mostrarFinal(gen) {
    const p = Estado.partida;
    if (!p.terminada) p.terminada = true;

    const f = Final.datos();
    if (f && !f.generado) {
      if (Final.puedeElegirDespertar() && !f.decisionBosque && (!f.causaFin || f.causaFin === 'despertar')) {
        const vista = Final.vistaDespertar();
        let elegido = null;
        // Fase 9A: la Noche del Despertar se ve en el claro (el espíritu, las luces…)
        await eventoEscenificado({ vista, id: 'noche-despertar', categoria: 'despertar' }, (indice) => {
          elegido = vista.opciones.find((o) => o.indice === indice) || vista.opciones[0];
          const res = Final.aplicarDecisionBosque(elegido.id);
          actualizarVista();
          guardar();
          return res;
        }, gen, () => ({ clave: elegido.id }));
        Dialogo.cerrarVentana();
      } else if (!f.causaFin || (f.causaFin === 'despertar' && !f.decisionBosque)) {
        Final.decisionAutonomaBosque();
      }
    }

    const cronica = Final.generarCronica();
    Estado.registrar({ tipo: 'historia', titulo: `Final: ${cronica.nombreFinal}`, texto: `${cronica.tituloNombre}.` });
    if (Estado.perfil) Perfiles.registrarFinal(Estado.perfil.id, cronica);
    guardar();

    const eleccion = await esperar(Dialogo.mostrarFinal(cronica), gen);
    if (eleccion && eleccion.accion === 'nueva' && acciones.alReiniciarPerfil) {
      acciones.alReiniciarPerfil();
    } else if (acciones.alTerminarPartida) {
      acciones.alTerminarPartida();
    }
  }

  /* =================================================================
   * DEPURACIÓN (desde la consola del navegador: Depuracion.ayuda())
   * ================================================================= */
  const Depuracion = {
    ayuda() {
      console.log([
        'Depuracion.estado()             → muestra el gameState completo',
        'Depuracion.rol()                → muestra el rol oculto',
        'Depuracion.evento("osoHostil")  → fuerza un evento (zona opcional como 2º parámetro)',
        'Depuracion.pasar(3)             → avanza N momentos del día (3 = un día)',
        'Depuracion.irAlDia(8)           → salta hasta el día indicado',
        'Depuracion.stat("valentia", 10) → suma a un stat',
        'Depuracion.flag("monedas", 5)   → asigna una marca',
        'Depuracion.rolOculto("exiliado")→ cambia el rol oculto (forastero, vinculoBosque, exiliado, heredero)',
        'Depuracion.pesos("bosque")      → peso actual de cada evento en una zona',
        '',
        '— Correcciones: pueblos, casas, escenas y noche —',
        'Depuracion.casas()              → todos los edificios: puerta, quién está dentro, encargado',
        'Depuracion.irCasa("casaTejon")  → teletransporte a la puerta de una casa o edificio',
        'Depuracion.abrirCasa("hotel")   → va y abre el menú de su puerta',
        'Depuracion.puertas(true|false)  → estado de las puertas sobre el mapa',
        'Depuracion.animacion("robar", "bartolo", "exito") → fuerza una animación de acción',
        'Depuracion.escenaVecinos("bartolo", "tobias", "discutir") → escena entre dos vecinos',
        'Depuracion.noche() / tarde()    → fuerza la noche / pasa a la tarde',
        'Depuracion.refugios()           → refugios, distancia y si puedes dormir en ellos',
        'Depuracion.refugio("hotel")     → va al refugio y duerme hasta el amanecer',
        'Depuracion.nocheRaso()          → fuerza un peligro nocturno a la intemperie',
        'Depuracion.pueblos()            → pueblo actual, visitados y pista',
        '',
        '— Personajes (fase 3A) —',
        'Depuracion.personajes()                   → tabla con todos: estado, opinión, emociones',
        'Depuracion.personaje("bartolo")           → ficha completa + tabla de recuerdos',
        'Depuracion.memoria("bartolo")             → solo sus recuerdos (con la cadena del rumor)',
        'Depuracion.emocion("bartolo", "miedo", 90)→ fuerza una emoción (miedo, rabia, tristeza, alegria, confianza)',
        'Depuracion.suceso({ tipo: "agresion", autor: "jugador", objetivo: "tobias" }) → registra un suceso aquí',
        'Depuracion.rumor("tobias", "petra")       → Tobías le cuenta a Petra un rumor (3er parámetro: id de suceso)',
        'Depuracion.charlar(5)                     → 5 rondas de charla entre personajes sin pasar el tiempo',
        'Depuracion.sucesos()                      → lo que pasó de verdad y cuántos lo saben',
        'Depuracion.matar("grisela", "jugador")    → mata a un personaje (autor opcional)',
        'Depuracion.herir("anselmo", 2)            → lo hiere N días (autor opcional como 3er parámetro)',
        'Depuracion.estadoPersonaje("grisela", "encarcelado", 3) → cualquier estado vital',
        'Depuracion.revivir("grisela")             → vuelve a estar vivo en su sitio',
        'Depuracion.evento("gratitud", null, "lucia") → fuerza un evento con un actor concreto',
        '',
        '— Vida autónoma (fase 3B) —',
        'Depuracion.vida()                         → qué hace ahora cada personaje (acción, objetivo, necesidades, monedas)',
        'Depuracion.agenda("bartolo")              → su rutina, necesidades, acción actual y última decisión',
        'Depuracion.decision("bartolo")            → puntuación de TODAS las acciones ahora mismo (sin azar)',
        'Depuracion.acelerar(3)                    → simula N días seguidos sin ventanas (los vecinos viven solos)',
        'Depuracion.disputa("bartolo", "grisela")  → fuerza un conflicto entre dos (3er parámetro: id de mini evento;',
        '                                            4º: false para que ocurra donde están y no a tu lado)',
        'Depuracion.minieventos()                  → lista de mini eventos',
        'Depuracion.director()                     → tensión, objetivo, multiplicadores y topes de muertes',
        'Depuracion.sembrar("agravio")             → el director siembra un conflicto ya (semilla opcional)',
        'Depuracion.coste()                        → coste medido de la simulación (por momento y por fotograma)',
        'Depuracion.medir(2)                       → simula N días, mide el tiempo y lo DESHACE todo',
        'Depuracion.figurantes(52)                 → añade N figurantes (hasta 60 personajes); recarga la página. 0 = quitarlos',
        'Depuracion.noticias()                     → las noticias del diario con su fiabilidad',
        'Depuracion.cronica()                      → lo que pasó de verdad entre vecinos (y si te enteraste)',
        'Depuracion.cargos()                       → titulares, disputas y sucesiones',
        '',
        '— Objetos, acciones y justicia (fase 4) —',
        'Depuracion.objetos()                      → lista de objetos',
        'Depuracion.dar("veneno", 2)               → te da objetos',
        'Depuracion.quitar("veneno")               → te quita uno (sin parámetro: todo)',
        'Depuracion.monedas(50)                    → suma (o resta) monedas',
        'Depuracion.inventario("bartolo")          → lo que lleva, guarda en casa y sus monedas',
        'Depuracion.forzar("exito"|"fallo"|null, true|false|null) → resultado y si te ven',
        'Depuracion.probabilidades("bartolo")      → éxito y descubrimiento de cada acción',
        'Depuracion.sospechas()                    → delitos, sospechas, cuerpos y asuntos pendientes',
        'Depuracion.reputacion()                   → fama por zona (con "pueblo", -50 la fija)',
        '',
        '— Mapa grande, biomas y viajes (fase 5) —',
        'Depuracion.donde()                        → bioma, zona actual, casilla y lugar más cercano',
        'Depuracion.biomas()                       → biomas, tamaño, lugares y puntos de cada uno',
        'Depuracion.teletransportar("desierto")    → te lleva a un bioma (o a x, y en px; o a un lugar: "posada")',
        'Depuracion.viaje("montana")               → fuerza un viaje a ese bioma (sin confirmar; 2º parámetro: evento de camino)',
        'Depuracion.eventosViaje("ruinas")         → probabilidad y peso de los eventos de camino en una zona',
        'Depuracion.verMapa(true)                  → muestra todo el mapa sin niebla (false: vuelve la niebla)',
        'Depuracion.rendimiento()                  → fps, ms de dibujo, trozos de terreno, coste de rutas',
        'Depuracion.medidor()                      → activa/desactiva el medidor en pantalla',
        'Depuracion.rutas(100)                     → prueba N búsquedas de ruta al azar y mide su coste',
        'Depuracion.despertar(0.8)                 → fija cuánto ha despertado el bosque (null: el normal)',
        'Depuracion.mapa()                         → avisos del generador y datos del mapa',
        '',
        '— El Pueblo, familias, Hotel, Mercado y Niños (fase 6A) —',
        'Depuracion.pueblo()                       → lista los vecinos del pueblo, familias, casas y postura de guerra',
        'Depuracion.familia("bartolo")             → muestra una familia (por id o nombre, p. ej. "Tejón")',
        'Depuracion.probarNino("nina", "herir")    → comprueba que las acciones violentas/criminales contra un niño se bloquean',
        'Depuracion.hotel()                        → estado de tu habitación, precio, deuda y cofre',
        'Depuracion.tension(0.8)                   → fija la tensión de guerra (0-1) para ver cómo suben armas y medicinas',
        '',
        '— Aldea del Oasis y Guerra (fase 6B) —',
        'Depuracion.guerra()                       → estado de la guerra, fase, bajas y recursos de ambos bandos',
        'Depuracion.faseGuerra("guerraAbierta")    → fuerza una fase: pazTensa, escaramuzas, guerraAbierta, desenlace',
        'Depuracion.eventoGuerra("escaramuzaBosque") → fuerza un evento de guerra',
        'Depuracion.reputacionBando("aldea", 40)   → consulta o fija la reputación con un bando (pueblo / aldea)',
        'Depuracion.irAldea()                      → teletransporta al jugador a la Aldea del Oasis',
        '',
        '— Montaña, Ruinas, Bosque y Secretos (fase 6C) —',
        'Depuracion.irMontana()                    → teletransporta al asentamiento de la Montaña Nevada',
        'Depuracion.irRuinas()                     → teletransporta a las Ruinas (Mercado negro)',
        'Depuracion.irBosque()                     → teletransporta al corazón del Bosque (Espíritu)',
        'Depuracion.conocimiento()                 → lista los secretos del bosque descubiertos',
        'Depuracion.descubrirConocimiento("vozBosque") → fuerza el descubrimiento de una pieza de conocimiento',
        'Depuracion.banda(40)                      → consulta o fija la reputación con los Rotos',
        'Depuracion.espiritu()                     → muestra el estado y emociones del Espíritu del Bosque',
        '',
        '— Finales y Crónica (fase 7) —',
        'Depuracion.forzarFinal("pacto", true)     → fuerza un final (calmar, sellar, pacto, liberar, crecer, destruir, botin, muerte, ejecucion, destierro, marcha)',
        'Depuracion.titulos()                      → muestra qué títulos cumplen sus condiciones ahora mismo',
        'Depuracion.opcionesFinal()                → muestra todas las opciones de La Noche del Despertar y sus requisitos',
        'Depuracion.simularFinales(20)             → simula N partidas completas de 30 días y resume los finales obtenidos',
        '',
        '— Eventos escenificados (fase 9A) —',
        'Depuracion.escenaEvento("osoHostil", 0, true) → repite SOLO la escena de un evento (opción y tirada), sin aplicar nada',
        'Depuracion.eventoConEscena("ladrona")     → fuerza el evento de verdad, con su escena completa',
        'Depuracion.escenas("reducidas")           → modo de escenas: completas, reducidas o desactivadas',
        'Depuracion.elenco()                       → tabla de actores temporales (formas, variantes, accesorios)',
        'Depuracion.desfile(12)                    → saca a todo el elenco junto a ti unos segundos',
        'Depuracion.escenasEventos()               → qué escena tendría cada evento (categoría, reparto, guion a mano o plantilla)',
        'Depuracion.costeEscenas()                 → coste por fotograma, escenas saltadas, por tope o colgadas, actores',
        'Depuracion.probarEscenas(null, 1.5)       → reproduce la escena de TODOS los eventos (o una lista) y avisa de errores o cuelgues',
        'Depuracion.huellas()                      → huellas que quedan en el mapa (true: las borra)',
        '',
        '— Interiores (fase 9B) —',
        'Depuracion.entrarEdificio("herreria", "invitado") → entra en cualquier edificio (invitado, publico o escondido)',
        'Depuracion.salirEdificio()                → sale a la calle',
        'Depuracion.interiores()                   → cada edificio con su plantilla y salas',
        'Depuracion.plantillas()                   → las plantillas de interior (salas, muebles, huecos)',
        'Depuracion.ocupantes(["bruno"])           → fuerza quién está dentro (sin lista: lo deja como estaba)',
        'Depuracion.volverDueno()                  → el dueño vuelve a casa mientras estás dentro',
        'Depuracion.sucesoInterior("pelea")        → fuerza un suceso de interior (pelea, charla, inspeccion)',
        'Depuracion.hora("noche")                  → fija el momento del día (manana, tarde, noche)',
        'Depuracion.costeInteriores(3)             → mide cuánto cuesta generar y dibujar los interiores',
        'Depuracion.estadoInterior()               → dónde estás, quién hay, luz, modo',
      ].join('\n'));
    },
    estado() { console.log(JSON.parse(JSON.stringify(Estado.partida))); return Estado.partida; },
    rol() {
      const p = Estado.partida;
      return `${p.rolOculto} (${p.rolRevelado ? 'revelado' : 'oculto'})`;
    },
    evento(id, zona = null, actor = null) {
      const ev = Motor.porId(id);
      if (!ev) return `No existe el evento "${id}"`;
      if (actor && !Mente.estado(actor)) return `No existe el personaje "${actor}"`;
      const ctx = { origen: 'depuracion', zona, x: Jugador.x, y: Jugador.y };
      if (actor) Object.assign(ctx, { actor, eventoActor: id });
      if (!Motor.prepararContexto(ev, ctx)) return 'Ningún personaje encaja como protagonista de ese evento (prueba con el 3er parámetro)';
      secuencia((gen) => ejecutarEvento(ev, 0, ctx, gen));
      return 'ok';
    },
    pasar(n = 1) { secuencia((gen) => pasarTiempo(n, gen)); return 'ok'; },
    irAlDia(dia) {
      const p = Estado.partida;
      const n = (dia - p.dia) * 3 - Estado.MOMENTOS.findIndex((m) => m.id === p.momento);
      if (n <= 0) return 'Ese día ya ha pasado';
      secuencia((gen) => pasarTiempo(n, gen));
      return 'ok';
    },
    stat(id, n) { Estado.aplicarEfectos({ stats: { [id]: n } }); actualizarVista(); guardar(); return Estado.partida.stats; },
    flag(id, v) { Estado.partida.flags[id] = v; actualizarVista(); guardar(); return Estado.partida.flags; },
    rolOculto(id) {
      if (!Estado.obtenerRol(id)) return 'Rol desconocido';
      Estado.partida.rolOculto = id;
      Estado.partida.rolRevelado = false;
      guardar();
      return 'ok';
    },
    pesos(zona = null) {
      const ctx = { origen: 'punto', zona };
      const tabla = Contenido.EVENTOS.map((ev) => ({
        id: ev.id,
        elegible: Motor.esElegible(ev, ctx),
        peso: Number(Motor.peso(ev, ctx).toFixed(3)),
      }));
      console.table(tabla);
      return tabla;
    },

    /* ---------- Personajes (fase 3A) ---------- */
    personajes() {
      const tabla = Mente.IDS.map((id) => {
        const st = Mente.estado(id);
        return {
          id, estado: st.estado, zona: st.ubicacion.zona, opinion: st.opinion,
          miedo: Math.round(st.emociones.miedo), rabia: Math.round(st.emociones.rabia),
          tristeza: Math.round(st.emociones.tristeza), alegria: Math.round(st.emociones.alegria),
          confianza: Math.round(st.emociones.confianza), recuerdos: st.recuerdos.length,
        };
      });
      console.table(tabla);
      return tabla;
    },
    personaje(id) {
      const f = Mente.ficha(id);
      if (!f) return `No existe el personaje "${id}"`;
      console.log(f);
      console.table(Mente.tablaRecuerdos(id));
      return f;
    },
    memoria(id) {
      if (!Mente.estado(id)) return `No existe el personaje "${id}"`;
      const t = Mente.tablaRecuerdos(id);
      console.table(t);
      return t;
    },
    emocion(id, emocion, valor) {
      if (!Mente.fijarEmocion(id, emocion, valor)) {
        return 'Personaje o emoción desconocidos (miedo, rabia, tristeza, alegria, confianza)';
      }
      guardar();
      return Mente.estado(id).emociones;
    },
    suceso(datos) {
      if (!datos || !Mente.TIPOS[datos.tipo]) return `Tipos: ${Object.keys(Mente.TIPOS).join(', ')}`;
      const lugar = datos.lugar || { x: Jugador.x, y: Jugador.y };
      const r = Mente.registrar(Object.assign({}, datos, { lugar }));
      guardar();
      return r ? `Suceso ${r.id}. Lo recuerdan: ${r.recuerdan.map(Mente.nombre).join(', ') || 'nadie'}` : 'No se pudo registrar';
    },
    rumor(de, a, suceso = null) {
      if (!Mente.estado(de) || !Mente.estado(a)) return 'Personaje desconocido';
      const r = Mente.transmitir(de, a, suceso ? { suceso } : {});
      guardar();
      if (!r) return `${Mente.nombre(de)} no tiene nada nuevo que contarle a ${Mente.nombre(a)}`;
      const deformado = r.deformaciones.length ? ` · deformado: ${r.deformaciones.join(', ')}` : '';
      return `${Mente.nombre(de)} → ${Mente.nombre(a)}: «${Mente.describir(r.recuerdo, { hablante: de })}» · ` +
        `fiabilidad ${r.recuerdo.fiabilidad}${deformado}${r.nuevo ? '' : ' (ya lo sabía)'}`;
    },
    charlar(n = 1) {
      for (let k = 0; k < n; k++) Mente.tick();
      guardar();
      return Depuracion.personajes();
    },
    sucesos() {
      const tabla = Estado.partida.sucesos.map((s) => ({
        id: s.id, tipo: s.tipo, autor: Mente.nombre(s.autor), objetivo: s.objetivo ? Mente.nombre(s.objetivo) : '—',
        dia: s.dia, loSaben: Mente.IDS.filter((id) => Mente.estado(id).recuerdos.some((r) => r.suceso === s.id)).length,
      }));
      console.table(tabla);
      return tabla;
    },
    matar(id, autor = 'desconocido') {
      if (!Mente.estado(id)) return `No existe el personaje "${id}"`;
      const r = Mente.matar(id, { autor });
      guardar();
      return r ? `${Mente.nombre(id)} ha muerto. Lo saben: ${r.recuerdan.map(Mente.nombre).join(', ') || 'nadie'}` : 'Ya estaba muerto';
    },
    herir(id, dias = 3, autor = null) {
      if (!Mente.estado(id)) return `No existe el personaje "${id}"`;
      const r = Mente.herir(id, dias, { autor });
      guardar();
      return r ? `${Mente.nombre(id)} está herido ${dias} días` : 'No se pudo';
    },
    estadoPersonaje(id, estado, dias) {
      if (!Mente.estado(id) || !Mente.ESTADOS[estado]) return `Estados: ${Object.keys(Mente.ESTADOS).join(', ')}`;
      Mente.cambiarEstado(id, estado, { dias });
      guardar();
      return Mente.ficha(id);
    },
    revivir(id) {
      const d = Mente.definicion(id);
      if (!d) return `No existe el personaje "${id}"`;
      Mente.cambiarEstado(id, 'vivo');
      Mente.moverA(id, { zona: d.zona, x: d.x, y: d.y });
      guardar();
      return `${d.nombre} vuelve a estar en su sitio`;
    },

    /* ---------- Vida autónoma (fase 3B) ---------- */
    vida() {
      const tabla = Mente.IDS.map((id) => {
        const st = Mente.estado(id), v = st.vida, n = v.necesidades;
        const l = Agendas.lugarCercano(st.ubicacion.x, st.ubicacion.y);
        return {
          id, estado: st.estado, accion: v.accion || '—', objetivo: v.objetivo ? Mente.nombre(v.objetivo) : '—',
          cerca: l ? l.nombre : st.ubicacion.zona, viaje: v.viaje ? v.viaje.restantes : '',
          descanso: Math.round(n.descanso), compania: Math.round(n.compania), recursos: Math.round(n.recursos),
          monedas: v.monedas, cargo: Agendas.cargoDe(id) || '',
        };
      });
      console.table(tabla);
      return tabla;
    },
    agenda(id) {
      const v = Agendas.vista(id);
      if (!v) return `No existe el personaje "${id}"`;
      console.log(v);
      console.table(v.agenda);
      if (v.ultimaDecision) console.table(v.ultimaDecision);
      return v;
    },
    decision(id) {
      const st = Mente.estado(id);
      if (!st) return `No existe el personaje "${id}"`;
      if (st.estado !== 'vivo') return Mente.fraseEstado(id) + ': no decide nada';
      const tabla = Agendas.puntuar(id, { azar: false }).map((r) => {
        const fila = { accion: r.accion, puntos: r.puntos, objetivo: r.objetivo ? Mente.nombre(r.objetivo) : '' };
        for (const [k, n] of Object.entries(r.desglose)) fila[k] = Math.round(n * 100) / 100;
        return fila;
      });
      console.log(`Lo que pesa ahora (${Estado.nombreMomento(Estado.partida.momento)}) para ${Mente.nombre(id)}, sin el ±${ConfigMundo.decision.azar * 100} % de azar:`);
      console.table(tabla);
      return tabla;
    },
    acelerar(dias = 1) {
      if (ocupado) return 'Cierra antes la ventana abierta';
      const p = Estado.partida;
      const antes = { cronica: p.mundo.cronica.length, noticias: p.mundo.noticias.length };
      const muertosAntes = Mente.IDS.filter((id) => Mente.estado(id).estado === 'muerto').length;
      const t = performance.now();
      const r = Vida.simularRapido(Math.max(1, Math.round(dias * 3)));
      const ms = Math.round(performance.now() - t);
      actualizarVista(true);
      guardar();
      const muertos = Mente.IDS.filter((id) => Mente.estado(id).estado === 'muerto').length;
      const nuevos = p.mundo.cronica.slice(antes.cronica);
      console.table(nuevos.map((c) => ({ dia: c.dia, momento: c.momento, evento: c.evento, texto: c.texto, teEnteraste: !!c.conocida })));
      if (r.terminada) secuencia((gen) => mostrarFinal(gen));
      return `Ahora es el día ${p.dia} (${Estado.nombreMomento(p.momento)}). ${nuevos.length} sucesos entre vecinos, ` +
        `${muertos - muertosAntes} muertes, ${p.mundo.noticias.length - antes.noticias} noticias nuevas. Simulado en ${ms} ms.`;
    },
    disputa(a, b, eventoId = null, aqui = true) {
      if (ocupado) return 'Cierra antes la ventana abierta';
      if (!Mente.estado(a) || !Mente.estado(b)) return 'Personaje desconocido';
      if (aqui) {
        // Los trae junto al jugador para que pueda intervenir
        for (const [id, dx] of [[a, 28], [b, 48]]) {
          const st = Mente.estado(id);
          if (st.estado !== 'vivo') continue;
          Mente.moverA(id, { zona: Agendas.zonaDe(Jugador.x, Jugador.y), x: Jugador.x + dx, y: Jugador.y + 6 });
          st.vida.viaje = null;
        }
      }
      const r = Encuentros.forzar(a, b, eventoId, { intervenir: aqui });
      if (r.error) return r.error;
      guardar();
      if (r.estado === 'pendiente') secuencia((gen) => intervenir(gen));
      else Depuracion.cronica(1);
      return `Mini evento "${r.evento}": ${r.estado === 'pendiente' ? 'puedes intervenir' : 'ya ha ocurrido (mira la crónica)'}`;
    },
    minieventos() {
      const tabla = DatosVida.MINIEVENTOS.map((e) => ({
        id: e.id, nombre: e.nombre, categoria: e.categoria, intervenible: !!e.intervenible,
        resultados: e.resultados.map((r) => r.id).join(', '),
      }));
      console.table(tabla);
      return tabla;
    },
    director() {
      const v = Director.vista();
      console.log(v);
      console.table(v.multiplicadores);
      return v;
    },
    sembrar(semilla = null) {
      const r = Director.sembrar(semilla);
      guardar();
      return r ? r.texto : `No se pudo sembrar (semillas: ${DatosVida.SEMILLAS.map((s) => s.id).join(', ')})`;
    },
    coste() {
      const e = Vida.estadisticas();
      console.log(e);
      return e;
    },
    medir(dias = 2) {
      if (ocupado) return 'Cierra antes la ventana abierta';
      const r = Vida.medir(dias);
      console.log(r);
      return r;
    },
    figurantes(n = 52) {
      const max = DatosPersonajes.MAX_FIGURANTES;
      const k = Math.max(0, Math.min(max, Math.floor(n)));
      try {
        if (k) localStorage.setItem(DatosPersonajes.CLAVE_FIGURANTES, String(k));
        else localStorage.removeItem(DatosPersonajes.CLAVE_FIGURANTES);
      } catch (e) { return 'No se pudo guardar la preferencia'; }
      return `${k ? k + ' figurantes' : 'Sin figurantes'} desde la próxima carga: recarga la página (F5).`;
    },
    noticias() {
      const t = Vida.vistaNoticias().map((n) => ({ dia: n.dia, fuente: n.fuente, fiabilidad: n.fiabilidad, etiqueta: n.etiqueta, texto: n.texto }));
      console.table(t);
      return t;
    },
    cronica(ultimas = 30) {
      const t = Estado.partida.mundo.cronica.slice(-ultimas).map((c) => ({
        dia: c.dia, momento: c.momento, evento: c.evento, zona: c.zona, texto: c.texto,
        loViste: c.visto, teEnteraste: c.conocida === true, mortal: c.mortal,
      }));
      console.table(t);
      return t;
    },
    cargos() {
      const t = Vida.vistaCargos();
      console.table(t);
      return t;
    },

    /* ---------- Fase 4 ---------- */
    objetos() {
      const t = DatosObjetos.LISTA.map((o) => ({ id: o.id, nombre: o.nombre, etiquetas: o.etiquetas.join(', '), precio: o.precio, usos: o.usos, rareza: o.rareza }));
      console.table(t);
      return t;
    },
    dar(id, n = 1) {
      if (!DatosObjetos.porId(id)) return `No existe el objeto "${id}" (Depuracion.objetos())`;
      let k = 0;
      while (k < n && Inventario.dar(id)) k++;
      guardar();
      return `Recibes ${k} × ${Inventario.nombre(id)}${k < n ? ' (no cabe más)' : ''}`;
    },
    quitar(id = null) {
      if (!id) Estado.partida.inventario.length = 0;
      else if (!Inventario.quitar(Inventario.buscarId(id))) return 'No lo llevas';
      guardar();
      return 'ok';
    },
    monedas(n = 10) { Inventario.sumarMonedas(n); actualizarVista(); guardar(); return Inventario.monedas(); },
    inventario(id) {
      const st = Mente.estado(id);
      if (!st) return `No existe el personaje "${id}"`;
      const ver = (l) => l.map((i) => i.id + (i.robadoA ? ` (robado a ${i.robadoA})` : '')).join(', ') || '—';
      const r = { encima: ver(st.inventario), casa: ver(st.casa), monedas: st.vida.monedas, duerme: Acciones.dormido(id) };
      console.log(r);
      return r;
    },
    forzar(resultado = null, visto = null) {
      Acciones.forzado.exito = resultado === 'exito' ? true : resultado === 'fallo' ? false : null;
      Acciones.forzado.visto = typeof visto === 'boolean' ? visto : null;
      return `Éxito: ${resultado || 'normal'} · Visto: ${visto === null ? 'normal' : visto}`;
    },
    probabilidades(id) {
      if (!Mente.estado(id)) return `No existe el personaje "${id}"`;
      const t = Object.entries(DatosAcciones.ACCIONES).filter(([, a]) => a.sobre === 'vivo').map(([k]) => {
        const m = Acciones.mejorOpcion(k, id);
        return { accion: k, con: m && m.inst ? m.inst.id : '—', exito: m ? Math.round(m.pr.exito * 100) : null, descubrir: m ? Math.round(m.pr.descubrir * 100) : null };
      });
      console.log('Estados:', Acciones.estadosDe(null, id).join(', '));
      console.table(t);
      return t;
    },
    sospechas() {
      const t = Justicia.vistaSospechas();
      console.table(t);
      console.log({ cuerpos: Estado.partida.justicia.cuerpos, venenos: Estado.partida.justicia.venenos, pendiente: Justicia.pendiente() });
      return t;
    },
    reputacion(zona = null, valor = null) {
      if (zona && valor !== null) { Justicia.zona(zona).valor = Util.limitar(valor, -100, 100); guardar(); }
      const t = Justicia.vistaReputacion();
      console.table(t);
      return t;
    },

    /* ---------- Fase 5: mapa grande, biomas y viajes ---------- */
    donde() {
      const x = Math.round(Jugador.x), y = Math.round(Jugador.y);
      const l = Agendas.lugarCercano(x, y);
      const r = {
        bioma: Mundo.biomaEn(x, y), zonaActual: Viaje.zonaActual(), px: [x, y],
        casilla: [Math.floor(x / Mundo.TS), Math.floor(y / Mundo.TS)],
        lugarCercano: l ? `${l.nombre} (${Math.round(Math.hypot(l.x - x, l.y - y))} px)` : '—',
        reputacion: Justicia.estadoReputacion(Viaje.zonaActual()),
      };
      console.log(r);
      return r;
    },
    biomas() {
      const m = Mundo.dimensiones();
      const cuenta = {};
      for (let ty = 0; ty < m.alto; ty++) for (let tx = 0; tx < m.ancho; tx++) {
        const b = DatosBiomas.ORDEN[Mundo.biomaCasilla(tx, ty)];
        cuenta[b] = (cuenta[b] || 0) + 1;
      }
      const t = DatosBiomas.ORDEN.map((id) => ({
        id, nombre: DatosBiomas.nombre(id), casillas: cuenta[id] || 0,
        porcentaje: Math.round((cuenta[id] || 0) / (m.ancho * m.alto) * 100) + ' %',
        lugares: Object.values(DatosVida.LUGARES).filter((l) => l.zona === id).length,
        puntos: Contenido.PUNTOS_INTERES.filter((p) => p.zona === id).length,
        personajes: Mente.IDS.filter((pid) => Mente.estado(pid).ubicacion.zona === id).length,
        reputacion: Justicia.estadoReputacion(id),
      }));
      console.table(t);
      return t;
    },
    teletransportar(destino, y = null) {
      if (ocupado) return 'Cierra antes la ventana abierta';
      const alias = { hotel: 'posada', aldea: 'pozoOasis', oasis: 'pozoOasis' };
      if (typeof destino === 'string' && alias[destino]) destino = alias[destino];
      let x = null, yy = null;
      if (Number.isFinite(destino) && Number.isFinite(y)) { x = destino; yy = y; }
      else if (DatosVida.LUGARES[destino]) { x = DatosVida.LUGARES[destino].x; yy = DatosVida.LUGARES[destino].y; }
      else if (DatosBiomas.BIOMAS[destino]) {
        // El primer lugar de ese bioma (o el centro de su semilla principal)
        const l = Object.values(DatosVida.LUGARES).find((q) => q.zona === destino);
        const s = DatosBiomas.SEMILLAS.find((q) => q.bioma === destino);
        if (l) { x = l.x; yy = l.y; } else { x = s.x * Mundo.TS; yy = s.y * Mundo.TS; }
      } else return `Destinos: un bioma (${DatosBiomas.ORDEN.join(', ')}), un lugar (${Object.keys(DatosVida.LUGARES).join(', ')}) o x, y en px`;
      const s = Mundo.sueloCercano(x, yy);
      Jugador.colocar(s.x, s.y);
      Mundo.centrarCamara(s.x, s.y);
      Estado.partida.viaje.zona = Mundo.biomaEn(s.x, s.y);
      Viaje.fijarZona(Estado.partida.viaje.zona);
      guardar();
      return Depuracion.donde();
    },
    viaje(bioma, conEvento = null) {
      if (ocupado) return 'Cierra antes la ventana abierta';
      if (!DatosBiomas.BIOMAS[bioma]) return `Biomas: ${DatosBiomas.ORDEN.join(', ')}`;
      if (bioma === Viaje.zonaActual()) return 'Ya estás en esa zona';
      const l = Object.values(DatosVida.LUGARES).filter((q) => q.zona === bioma)
        .sort((a, b) => Math.hypot(a.x - Jugador.x, a.y - Jugador.y) - Math.hypot(b.x - Jugador.x, b.y - Jugador.y))[0];
      if (!l) return 'No hay lugares en ese bioma';
      Motor.forzarViaje = conEvento;   // true: siempre hay evento · false: nunca · null: normal
      viajar(l.x, l.y, null, true).then(() => { Motor.forzarViaje = null; });
      return `Viajando a ${l.nombre}…`;
    },
    eventosViaje(zona = Viaje.zonaActual()) {
      const ctx = { origen: 'viaje', zona, x: Jugador.x, y: Jugador.y };
      const t = Contenido.EVENTOS.filter((ev) => ev.viaje).map((ev) => ({
        id: ev.id, elegible: Motor.esElegible(ev, ctx), peso: Number(Motor.peso(ev, ctx).toFixed(3)),
      }));
      console.log(`Probabilidad de evento al cruzar ${DatosBiomas.enFrase(zona)} ahora (1 momento): ${Math.round(Viaje.probabilidadEvento(zona, 1) * 100)} %`);
      console.table(t);
      return t;
    },
    verMapa(activo = true) {
      Exploracion.verTodo = !!activo;
      Minimapa.repintar();
      return activo ? 'Mapa completo sin niebla (solo en esta sesión)' : 'Vuelve la niebla';
    },
    rendimiento() {
      const e = Mundo.estadisticas();
      console.log(e);
      console.table({ terreno: e.terreno, rutas: { busquedas: e.rutas.busquedas, msMedia: e.rutas.msMedia, peorMs: +e.rutas.peorMs.toFixed(2), nodosMedia: e.rutas.nodosMedia, regiones: e.rutas.regiones, islas: e.rutas.islas } });
      return e;
    },
    medidor(activo) { return Mundo.mostrarMedidor(activo) ? 'Medidor visible (arriba a la izquierda)' : 'Medidor oculto'; },
    rutas(n = 100) {
      const r = Rutas.medir(n, Math.floor(Math.random() * 1e6));
      console.log(r);
      return r;
    },
    despertar(valor = null) {
      despertarForzado = valor === null ? null : Util.limitar(Number(valor), 0, 1);
      actualizarVista();
      return `Bosque despierto: ${Mundo.despertar.toFixed(2)}${despertarForzado === null ? ' (el normal)' : ' (forzado)'}`;
    },
    mapa() {
      const r = { dimensiones: Mundo.dimensiones(), decorados: Mundo.decoradosMapa().length, inicio: Mundo.puntoInicio(), estadisticas: Mundo.estadisticas() };
      console.log(r);
      return r;
    },

    /* ---------- Fase 6A: Pueblo, familias, niños, hotel y mercado ---------- */
    pueblo() {
      const t = DatosPersonajes.LISTA.filter((d) => d.zona === 'pueblo' && !d.figurante).map((d) => {
        const st = Mente.estado(d.id);
        return {
          id: d.id, nombre: d.nombre, etapa: Mente.etapa(d.id), oficio: Vida.oficio(d.id),
          familia: d.familia || '—', casa: d.casa || '—', posturaGuerra: d.posturaGuerra || 'neutral',
          estado: st ? st.estado : '?', secreto: d.secreto || '—',
        };
      });
      console.table(t);
      return t;
    },
    familia(nombreOId) {
      if (!nombreOId) return 'Indica un id (p. ej. "bartolo") o nombre de familia (p. ej. "Tejón").';
      const q = String(nombreOId).toLowerCase();
      const def = DatosPersonajes.porId(nombreOId);
      const fam = def && def.familia ? def.familia
        : (DatosPersonajes.LISTA.find((d) => d.familia && d.familia.toLowerCase().includes(q)) || {}).familia;
      let miembros = fam ? DatosPersonajes.LISTA.filter((d) => d.familia === fam) : [];
      if (!miembros.length && def) {
        const rels = Object.entries(def.relaciones || {}).filter(([, r]) => r && r.vinculo === 'familia').map(([k]) => k);
        miembros = [def, ...rels.map(DatosPersonajes.porId).filter(Boolean)];
      }
      if (!miembros.length) return `No se encontró ninguna familia para "${nombreOId}".`;
      const t = miembros.map((d) => {
        const st = Mente.estado(d.id);
        return {
          id: d.id, nombre: d.nombre, etapa: Mente.etapa(d.id), oficio: Vida.oficio(d.id),
          casa: d.casa || '—', estado: st ? st.estado : '?', huerfano: !!(st && st.marcas.huerfano),
          miedo: st ? Math.round(st.emociones.miedo) : 0, tristeza: st ? Math.round(st.emociones.tristeza) : 0,
        };
      });
      console.log(`Familia: ${fam || def.nombre}`);
      console.table(t);
      return t;
    },
    probarNino(id = 'nina', accion = 'herir') {
      const d = DatosPersonajes.porId(id);
      if (!d) return `No existe "${id}"`;
      if (!Mente.esNino(id)) return `${d.nombre} no está en etapa de niño (es ${Mente.etapa(id)}). Prueba con "nina", "pipo" o "zuri".`;
      const a = DatosAcciones.ACCIONES[accion];
      if (!a) return `Acción desconocida "${accion}". Prueba: herir, asesinar, envenenar, robarMonedas, robarObjeto.`;
      const motivo = Acciones.motivo(accion, id);
      const herirRes = Mente.herir(id, 2, { autor: 'jugador' });
      const matarRes = Mente.matar(id, { autor: 'jugador' });
      const res = {
        nino: d.nombre, etapa: Mente.etapa(id), accion,
        bloqueadaEnAcciones: !!motivo, motivo,
        bloqueadaEnMenteHerir: herirRes === null,
        bloqueadaEnMenteMatar: matarRes === null,
      };
      console.log(res);
      return res;
    },
    /* ---------- Correcciones: pueblos, casas, escenas y noche ---------- */
    casas() {
      const t = Edificios.tabla();
      console.table(t);
      return `${t.length} edificios. Depuracion.irCasa("casaTejon") para ir a una puerta.`;
    },
    irCasa(id = 'casaTejon') {
      if (ocupado) return 'Cierra antes la ventana abierta';
      const p = Edificios.puerta(id);
      if (!p) return `Edificios: ${Edificios.todos().join(', ')}`;
      const r = Depuracion.teletransportar(p.x, p.y + 6);
      return { edificio: Edificios.ficha(id).nombre, puerta: Edificios.estadoPuerta(id), dentro: Edificios.dentro(id).map(Mente.nombre), donde: r };
    },
    /* ---------- Fase 9B: interiores ---------- */
    entrarEdificio(id = 'herreria', modo = 'invitado') {
      if (ocupado) return 'Cierra antes la ventana abierta';
      if (!Edificios.puerta(id)) return `Edificios: ${Edificios.todos().join(', ')}`;
      if (Interiores.activo) Interiores.salirInmediato();
      Depuracion.irCasa(id);
      enInterior((ctx) => Interiores.entrar(id, modo, ctx));
      return `Entrando en ${Edificios.ficha(id).nombre} (${modo})…`;
    },
    salirEdificio() {
      if (!Interiores.activo) return 'No estás dentro de ningún edificio.';
      if (ocupado) { cancelar(); Interiores.salirInmediato(); return 'Fuera (inmediato).'; }
      enInterior((ctx) => Interiores.salir(ctx));
      return 'Saliendo…';
    },
    interiores() { const t = Interiores.depuracion.lista(); console.table(t); return `${t.length} edificios`; },
    plantillas() { const t = Interiores.depuracion.plantillas(); console.table(t); return `${t.length} plantillas`; },
    ocupantes(ids = null) { return Interiores.depuracion.forzar(ids); },
    volverDueno(id = null) { return Interiores.depuracion.volverDueno(id); },
    sucesoInterior(id = 'charla') { return Interiores.depuracion.suceso(id); },
    hora(momento = 'noche') {
      if (!['manana', 'tarde', 'noche'].includes(momento)) return 'Momentos: manana, tarde, noche';
      Estado.partida.momento = momento;
      actualizarVista(true);
      return Estado.nombreMomento(momento);
    },
    costeInteriores(n = 3) { return Interiores.depuracion.coste(n); },
    estadoInterior() { return Interiores.depuracion.estado(); },
    abrirCasa(id = 'casaTejon') {
      Depuracion.irCasa(id);
      visitarEdificio(id);
      return 'Menú de la puerta abierto';
    },
    puertas(ver = true) {
      Edificios.marcarPuertas(ver);
      const t = Edificios.tabla().map((e) => ({ id: e.id, puerta: e.puerta, dentro: e.dentro, encargado: e.encargado }));
      console.table(t);
      return ver ? 'Estado de las puertas sobre el mapa (verde abierta, ámbar cerrada, rojo con llave, gris abandonada)' : 'Marcas de puertas ocultas';
    },
    animacion(nombre = 'robar', objetivo = null, resultado = 'exito', actor = 'jugador') {
      if (!DatosEscenas.ANIMACIONES[nombre]) return `Animaciones: ${Object.keys(DatosEscenas.ANIMACIONES).join(', ')}`;
      if (!objetivo) {
        const j = Jugador.posicion();
        objetivo = Mente.IDS.filter((id) => id !== actor && Habitantes.visible(id))
          .map((id) => ({ id, d: Math.hypot(Habitantes.dondeEsta(id).x - j.x, Habitantes.dondeEsta(id).y - j.y) }))
          .sort((a, b) => a.d - b.d).map((o) => o.id)[0] || null;
      }
      Escenas.reproducir({ animacion: nombre, actor, objetivo, resultado, probabilidad: 0.6, textos: nombre === 'robar' ? [{ en: 'actor', texto: '+2 monedas', color: '#ffd84a' }] : [] });
      return { animacion: nombre, actor, objetivo, resultado, enCurso: Escenas.enCurso };
    },
    escenaVecinos(a = 'bartolo', b = 'tobias', nombre = 'discutir', resultado = 'neutro') {
      Escenas.reproducir({ animacion: nombre, actor: a, objetivo: b, resultado });
      return Escenas.enCurso;
    },
    noche() {
      const p = Estado.partida;
      p.momento = 'noche';
      actualizarVista(true);
      Avisos.mostrar('Depuración: es de noche', 'noche');
      return `Día ${p.dia}, noche. Los vecinos se meten en casa; Depuracion.nocheRaso() fuerza un peligro nocturno.`;
    },
    tarde() {
      Estado.partida.momento = 'manana';
      secuencia((gen) => pasarTiempo(1, gen));
      return 'Pasa a la tarde (aviso de dónde dormir)';
    },
    refugios() {
      const t = Refugio.disponibles().map((d) => ({ id: d.id, edificio: d.edificio, zona: d.zona, distancia: Math.round(d.distancia), ok: d.estado.ok, coste: d.estado.coste, motivo: d.estado.motivo || '' }));
      console.table(t);
      return t;
    },
    refugio(id = 'hotel', monedas = 10) {
      const r = DatosRefugios.REFUGIOS[id];
      if (!r) return `Refugios: ${Object.keys(DatosRefugios.REFUGIOS).join(', ')}`;
      if (Edificios.puerta(r.edificio)) Depuracion.irCasa(r.edificio);
      if (Inventario.monedas() < monedas) Inventario.sumarMonedas(monedas - Inventario.monedas());
      const antes = { dia: Estado.partida.dia, momento: Estado.partida.momento, herido: !!Estado.partida.flags.herido };
      secuencia(async (gen) => {
        await Refugio.dormir(id, contextoFlujo(gen), { edificio: r.edificio, anfitrion: id === 'amigo' ? 'bartolo' : null });
        console.log('Refugio:', id, 'antes', antes, 'después', { dia: Estado.partida.dia, momento: Estado.partida.momento, herido: !!Estado.partida.flags.herido, monedas: Inventario.monedas() });
      });
      return `Durmiendo en ${r.nombre}…`;
    },
    nocheRaso() {
      if (ocupado) return 'Cierra antes la ventana abierta';
      Estado.partida.momento = 'noche';
      actualizarVista(true);
      secuencia(async (gen) => {
        const ctx = { origen: 'noche', zona: Viaje.zonaActual(), x: Jugador.x, y: Jugador.y, probabilidad: 1 };
        const ev = Motor.sortearEvento(ctx);
        if (ev) await ejecutarEvento(ev, 0, ctx, gen);
        else UI.mostrarAviso('Ningún peligro nocturno posible aquí');
      });
      return 'Peligro nocturno a la intemperie';
    },
    pueblos() {
      const res = { aqui: Pueblos.actual() ? Pueblos.actual().nombre : null, visitados: Estado.partida.pueblos.visitados, pista: Estado.partida.pueblos.pista };
      console.log(res);
      return res;
    },
    hotel() {
      if (typeof Hotel === 'undefined') return 'Hotel no cargado.';
      const h = Hotel.datos();
      const res = {
        tieneHabitacion: Hotel.tieneHabitacion(),
        alquiladaHastaDia: h.alquiladaHastaDia,
        deuda: h.deuda,
        precioHoy: Hotel.precio(),
        cofre: h.cofre.map((i) => i.id),
      };
      console.log(res);
      return res;
    },
    tension(valor = null) {
      if (valor !== null) Inventario.sumarTensionGuerra(Number(valor) - Inventario.tensionGuerra());
      const v = Inventario.tensionGuerra();
      console.log(`Tensión de guerra actual: ${Math.round(v * 100)} %`);
      return v;
    },

    /* ---------- Fase 6B: Aldea del Oasis y Guerra ---------- */
    guerra() {
      if (typeof Guerra === 'undefined') return 'Guerra no cargada.';
      const v = Guerra.vista();
      console.log(v);
      console.table({ Pueblo: v.facciones.pueblo.recursos, Aldea: v.facciones.aldea.recursos });
      return v;
    },
    faseGuerra(fase) {
      if (typeof Guerra === 'undefined') return 'Guerra no cargada.';
      if (!DatosGuerra.FASES[fase]) return `Fases válidas: ${Object.keys(DatosGuerra.FASES).join(', ')}`;
      Guerra.fijarFase(fase);
      actualizarVista();
      guardar();
      return Guerra.vista();
    },
    eventoGuerra(id = 'escaramuzaBosque') {
      return Depuracion.evento(id);
    },
    reputacionBando(bando = null, valor = null) {
      if (typeof Guerra === 'undefined') return 'Guerra no cargada.';
      if (bando && valor !== null) {
        Guerra.sumarReputacionBando(bando, Number(valor) - Guerra.reputacionBando(bando));
        guardar();
      }
      const res = {
        pueblo: `${Guerra.reputacionBando('pueblo')} (${Guerra.estadoReputacionBando('pueblo')})`,
        aldea: `${Guerra.reputacionBando('aldea')} (${Guerra.estadoReputacionBando('aldea')})`,
      };
      console.table(res);
      return res;
    },
    irAldea() {
      return Depuracion.teletransportar('pozoOasis');
    },

    /* ---------- Fase 6C: Montaña, Ruinas, Bosque y Secretos ---------- */
    irMontana() {
      return Depuracion.teletransportar('refugio');
    },
    irRuinas() {
      return Depuracion.teletransportar('mercadoNegro');
    },
    irBosque() {
      return Depuracion.teletransportar('claro');
    },
    conocimiento() {
      if (typeof Conocimiento === 'undefined') return 'Conocimiento no cargado.';
      const lista = Conocimiento.listaDescubiertas();
      console.table(lista.map((s) => ({ id: s.id, titulo: s.titulo, dia: s.dia, postura: s.postura, fuente: s.fuenteReal, contradiccion: s.contradiccionDescubierta })));
      return `${lista.length} / ${DatosConocimiento.PIEZAS.length} piezas descubiertas.`;
    },
    descubrirConocimiento(id = 'origenDespertar') {
      if (typeof Conocimiento === 'undefined') return 'Conocimiento no cargado.';
      const ok = Conocimiento.descubrir(id, 'Depuración');
      guardar();
      return ok ? `Descubierta: ${id}` : `Ya estaba descubierta o no existe "${id}".`;
    },
    banda(valor = null) {
      if (typeof Banda === 'undefined') return 'Banda no cargada.';
      if (valor !== null) {
        Banda.sumarReputacion(Number(valor) - Banda.reputacion());
        guardar();
      }
      const v = Banda.vista();
      console.log(v);
      return v;
    },
    espiritu() {
      if (typeof Espiritu === 'undefined') return 'Espíritu no cargado.';
      const v = Espiritu.vista();
      console.log(v);
      return v;
    },

    /* ---------- Fase 7: Finales ---------- */
    forzarFinal(decision = 'calmar', exito = true) {
      if (ocupado) return 'Cierra antes la ventana abierta';
      if (typeof Final === 'undefined') return 'Final no cargado.';
      const f = Final.datos();
      f.generado = null;
      if (['muerte', 'ejecucion', 'destierro', 'marcha'].includes(decision)) {
        Final.marcarTemprano(decision, `Final temprano forzado (${decision}).`);
        Final.decisionAutonomaBosque();
      } else {
        f.causaFin = 'despertar';
        f.estadoJugador = 'vivo';
        Final.aplicarDecisionBosque(decision, exito);
      }
      Estado.partida.terminada = true;
      guardar();
      secuencia((gen) => mostrarFinal(gen));
      return `Forzando final "${decision}"…`;
    },
    titulos() {
      if (typeof Final === 'undefined') return 'Final no cargado.';
      const t = Final.evaluarTitulos();
      console.table(t);
      return t;
    },
    opcionesFinal() {
      if (typeof Final === 'undefined') return 'Final no cargado.';
      const ctx = Final.contextoEvaluacion();
      const t = DatosFinal.OPCIONES_BOSQUE.map((o) => {
        const motivo = o.requisitos(ctx);
        return {
          id: o.id, oculta: !!o.oculta, disponible: !motivo,
          motivo: motivo || '—',
          probabilidad: !motivo ? Math.round(o.probabilidad(ctx) * 100) + ' %' : '—',
        };
      });
      console.table(t);
      return t;
    },
    simularFinales(n = 20) {
      if (typeof Final === 'undefined') return 'Final no cargado.';
      const res = Final.simularPartidas(n);
      console.table(res);
      return res;
    },

    /* ---------- Fase 9A: eventos escenificados ---------- */
    /**
     * Repite solo la escena de un evento: entrada, la opción elegida con su
     * tirada y las secuelas. No aplica efectos ni toca el azar de la partida.
     */
    async escenaEvento(id = 'osoHostil', opcion = 0, exito = true, actor = null) {
      const p = Estado.partida;
      const especial = id === 'noche-despertar' || /^justicia\./.test(id);
      const ev = especial ? null : Motor.porId(id);
      if (!ev && !especial) return `No existe el evento "${id}"`;
      const rng = p.rng;
      let ctx = { origen: 'depuracion', x: Jugador.x, y: Jugador.y };
      if (actor) Object.assign(ctx, { actor, eventoActor: id });
      let vista;
      try {
        if (ev) {
          ctx = Motor.prepararContexto(ev, ctx) || ctx;
          vista = Motor.vistaEvento(ev, ctx);
        } else if (id === 'noche-despertar') vista = Final.vistaDespertar();
        else vista = { id, titulo: 'Justicia', texto: '', opciones: [] };
      } finally { p.rng = rng; }   // el azar de la partida queda como estaba
      const modo = EscenasEvento.modo();
      if (modo === 'desactivadas') EscenasEvento.fijarModo('completas');
      const plan = EscenasEvento.preparar({ ev, ctx, vista, id, actor: actor || ctx.actor || (/^justicia/.test(id) ? 'bartolo' : null),
        categoria: id === 'noche-despertar' ? 'despertar' : /^justicia/.test(id) ? 'justicia' : undefined });
      const t0 = performance.now();
      await EscenasEvento.entrada(plan);
      const t1 = performance.now();
      const clave = typeof opcion === 'string' ? opcion : undefined;
      await EscenasEvento.resultado(plan, { indice: typeof opcion === 'number' ? opcion : -1, exito, clave });
      const t2 = performance.now();
      const usada = plan.info && plan.info.claveUsada;
      EscenasEvento.cerrar(plan);
      if (modo === 'desactivadas') EscenasEvento.fijarModo(modo);
      return { id, categoria: plan.categoria, guion: plan.guion ? 'a mano' : 'plantilla', reparto: plan.reparto, resultado: usada,
        entradaSeg: +((t1 - t0) / 1000).toFixed(2), resultadoSeg: +((t2 - t1) / 1000).toFixed(2) };
    },
    eventoConEscena(id = 'osoHostil', actor = null) {
      if (EscenasEvento.modo() === 'desactivadas') EscenasEvento.fijarModo('completas');
      return Depuracion.evento(id, null, actor);
    },
    escenas(modo = null) {
      if (modo) EscenasEvento.fijarModo(modo);
      guardar();
      return EscenasEvento.modo();
    },
    elenco() { const t = EscenasEvento.tablaElenco(); console.table(t); return t; },
    desfile(seg = 12) { return `${EscenasEvento.desfile(seg)} actores durante ${seg} s`; },
    escenasEventos() { const t = EscenasEvento.tablaEventos(); console.table(t); return t; },
    costeEscenas() {
      const r = Object.assign({}, EscenasEvento.estadisticas(), { fps: Mundo.estadisticas().fps, msDibujoMundo: Mundo.estadisticas().msDibujo });
      console.table([r]);
      return r;
    },
    /**
     * Reproduce la escena de cada evento (todos o los ids dados) con una opción
     * al azar y su tirada; mide cuánto dura y avisa si alguna se cuelga.
     */
    async probarEscenas(ids = null, maxSeg = null) {
      const lista = ids || Contenido.EVENTOS.map((e) => e.id).concat(['noche-despertar', 'justicia.arresto']);
      const informe = [];
      const errores = [];
      const avisar = (e) => errores.push(String(e && e.message || e));
      window.addEventListener('error', avisar);
      for (const id of lista) {
        const ev = Motor.porId(id);
        const n = ev && ev.opciones ? ev.opciones.length : 1;
        const opcion = id === 'noche-despertar' ? ['calmar', 'sellar', 'pacto', 'liberar', 'crecer', 'destruir'][informe.length % 6] : Math.floor(Math.random() * n);
        const antes = errores.length;
        const topes = EscenasEvento.estadisticas().porTope;
        const t0 = performance.now();
        let r = null;
        try {
          const tope = (maxSeg || ConfigMundo.escenasEvento.vigilanteSeg * 2 + 2) * 1000;
          r = await Promise.race([Depuracion.escenaEvento(id, opcion, Math.random() < 0.5), new Promise((res) => setTimeout(() => res('COLGADA'), tope))]);
        } catch (e) { avisar(e); }
        const seg = (performance.now() - t0) / 1000;
        informe.push({ id, opcion, seg: +seg.toFixed(2), resultado: r && r.resultado, colgada: r === 'COLGADA', alTope: EscenasEvento.estadisticas().porTope - topes, errores: errores.length - antes });
        await new Promise((res) => setTimeout(res, 150));
      }
      window.removeEventListener('error', avisar);
      console.table(informe);
      return { total: informe.length, colgadas: informe.filter((i) => i.colgada).length, alTope: informe.filter((i) => i.alTope).map((i) => i.id), conErrores: informe.filter((i) => i.errores).length, peorSeg: Math.max(...informe.map((i) => i.seg)), errores, informe };
    },
    huellas(borrar = false) {
      if (borrar) { EscenasEvento.borrarHuellas(); return 'Huellas borradas'; }
      const h = EscenasEvento.huellas();
      console.table(h);
      return h;
    },
  };

  return {
    configurar,
    entrar,
    visitarPunto,
    hablarCon,
    visitarEdificio,
    enInterior,
    dormir,
    examinarRestos,
    descansar,
    marcharse,
    viajar,
    recogerObjeto,
    justiciaPendiente,
    cancelar,
    mostrarFinal,
    actualizarVista,
    Depuracion,
    get ocupado() { return ocupado; },
  };
})();

// Accesible desde la consola del navegador
window.Depuracion = Flujo.Depuracion;
