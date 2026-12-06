'use strict';
/* =====================================================================
 * engine.js — Motor de eventos: decide QUÉ evento ocurre y QUÉ pasa
 * al elegir una opción. No toca la interfaz: devuelve datos que
 * flow.js enseña con dialog.js.
 *
 * Cómo se elige un evento (sortearEvento):
 *   1. Se filtran los eventos ELEGIBLES (condiciones, zona, una sola vez).
 *   2. Al empezar el día, los eventos "prioritarios" (historia y
 *      revelaciones) tiran su propia probabilidad antes que el resto.
 *   3. Se tira si "pasa algo" con la probabilidad del contexto
 *      (inicio del día o punto de interés).
 *   4. Se elige uno entre los elegibles según su PESO, que combina:
 *      probabilidadBase × pesoPorContexto del evento × modificadores
 *      globales por tipo (día, momento, especie y rol oculto).
 * Todas las tiradas usan el generador con semilla de la partida.
 *
 * Eventos con personaje (fase 3A): si el evento tiene "actor", antes de
 * todo se busca QUÉ personaje lo protagoniza (Mente.buscarActor). Si no
 * hay ninguno que encaje (muerto, en prisión, no recuerda nada…), el
 * evento no es elegible. El actor elegido viaja en el contexto (ctx) y
 * se usa en textos ({actor}, {recuerdo}…), condiciones y efectos ('@actor').
 * ===================================================================== */

const Motor = (() => {
  let forzarViaje = null;   // depuración de los eventos de camino (fase 5)
  /* Tipos de evento: nombre visible y color de la etiqueta */
  const TIPOS = {
    amenaza:      { nombre: 'Amenaza', color: '#c9553f' },
    sobrenatural: { nombre: 'Sobrenatural', color: '#8b6fd6' },
    suerte:       { nombre: 'Suerte', color: '#d9a640' },
    personal:     { nombre: 'Encuentro', color: '#4f9a6a' },
    historia:     { nombre: 'Revelación', color: '#4f86c6' },
  };

  const PROB_MIN = 0.05, PROB_MAX = 0.95;   // límites por defecto de las tiradas
  const TIEMPO_POR_DEFECTO = 1;             // momentos que gasta una decisión

  /* ---------- Consultas ---------- */
  function porId(id) {
    return Contenido.EVENTOS.find((e) => e.id === id) || null;
  }

  /**
   * Fase 4: la versión del evento que toca ahora (si alguien de quien
   * depende ya no está). ev.variantes = [{ si: CONDICIÓN, …campos }]
   */
  function variante(ev, ctx = {}) {
    const v = (ev.variantes || []).find((x) => Estado.evaluar(x.si, ctx).ok);
    return v ? Object.assign({}, ev, v) : ev;
  }

  function tipo(id) {
    return TIPOS[id] || { nombre: id, color: '#777' };
  }

  /**
   * Sustituye en los textos:
   *   {nombre} {especie}            del jugador
   *   {actor} {actorEspecie} {actorOficio}   del personaje del evento
   *   {recuerdo}                    lo que el personaje recuerda ("me robaste en el camino")
   *   {fuente}                      quién se lo contó
   */
  function formatear(texto, ctx = {}) {
    const pf = Estado.perfil;
    if (!texto || !pf) return texto || '';
    let t = texto
      .replace(/\{nombre\}/g, pf.nombre)
      .replace(/\{especie\}/g, Perfiles.obtenerEspecie(pf.especie).nombre.toLowerCase());
    if (ctx.actor) {
      const d = Mente.definicion(ctx.actor);
      t = t
        .replace(/\{actor\}/g, Mente.nombre(ctx.actor))
        .replace(/\{actorEspecie\}/g, Mente.nombreEspecie(ctx.actor))
        .replace(/\{actorOficio\}/g, d ? Vida.oficio(ctx.actor) : '')
        .replace(/\{recuerdo\}/g, ctx.recuerdoTexto || 'ya sabes lo que hiciste')
        .replace(/\{fuente\}/g, ctx.fuente || 'Alguien');
    }
    return t;
  }

  /* =================================================================
   * PERSONAJE DEL EVENTO (actor)
   * ================================================================= */

  /**
   * Devuelve el contexto con el actor del evento resuelto, el mismo ctx si
   * el evento no tiene actor, o null si ningún personaje puede protagonizarlo.
   * Si ctx ya trae el actor de ESTE evento (reanudar, depuración), se respeta.
   */
  function prepararContexto(base, ctx) {
    const ev = variante(base, ctx);
    if (!ev.actor) return ctx;
    if (ctx.actor && ctx.eventoActor === ev.id) {
      if (ctx.recuerdoTexto) return ctx;
      // Actor forzado (depuración): se completa lo que recuerda, si puede
      const crit = typeof ev.actor === 'string' ? {} : ev.actor;
      const r = Mente.buscarActor(Object.assign({}, crit, { ids: [ctx.actor], estados: Object.keys(Mente.ESTADOS) }), ctx);
      return Object.assign({}, ctx, r || {}, { actor: ctx.actor });
    }
    const r = Mente.buscarActor(ev.actor, ctx);
    if (!r) return null;
    return Object.assign({}, ctx, r, { eventoActor: ev.id });
  }

  /* =================================================================
   * ELEGIBILIDAD Y PESO
   * ================================================================= */
  function esElegible(ev, ctx) {
    const p = Estado.partida;
    if (ev.unaSolaVez && p.eventosVistos[ev.id]) return false;
    // Fase 5: los eventos de camino solo salen al viajar, y al viajar solo salen ellos
    if (!!ev.viaje !== (ctx.origen === 'viaje')) return false;
    // Fase de correcciones: las amenazas nocturnas solo salen de noche a la intemperie
    if (!!ev.nocturno !== (ctx.origen === 'noche')) return false;
    const c = prepararContexto(ev, ctx);
    if (!c) return false;
    return Estado.evaluar(ev.condiciones, c).ok;
  }

  /**
   * Modificador global según el tipo del evento:
   *   - lo sobrenatural crece con los días y sube de noche,
   *   - las amenazas suben de noche, la suerte por la mañana,
   *   - la especie y el rol oculto inclinan la balanza (pesoTipo).
   */
  function modificadorTipo(tipoEvento) {
    const p = Estado.partida;
    let m = 1;
    if (tipoEvento === 'sobrenatural') {
      m *= 0.5 + p.dia / 15;                   // día 1 ≈ ×0.57 · día 15 ≈ ×1.5 · día 30 ≈ ×2.5
      if (p.momento === 'noche') m *= 1.6;
      if (p.momento === 'manana') m *= 0.6;
    }
    if (tipoEvento === 'amenaza' && p.momento === 'noche') m *= 1.3;
    if (tipoEvento === 'suerte' && p.momento === 'manana') m *= 1.2;

    const especie = Estado.ventajaEspecie().pesoTipo || {};
    if (especie[tipoEvento]) m *= especie[tipoEvento];
    const rol = Estado.obtenerRol(p.rolOculto);
    const oculto = (rol && rol.efectosOcultos && rol.efectosOcultos.pesoTipo) || {};
    if (oculto[tipoEvento]) m *= oculto[tipoEvento];
    return m;
  }

  /** Peso final de un evento en el contexto actual (≥ 0). */
  function peso(ev, ctx) {
    const p = Estado.partida;
    const c = prepararContexto(ev, ctx) || ctx;
    let w = ev.probabilidadBase != null ? ev.probabilidadBase : 0.5;
    for (const mod of ev.pesoPorContexto || []) {
      if (mod.si && !Estado.evaluar(mod.si, c).ok) continue;
      if (mod.porDia) w += mod.porDia * (p.dia - 1);
      for (const [k, f] of Object.entries(mod.porStat || {})) w += (p.stats[k] || 0) * f;
      // + opinión / emoción / rasgo del personaje del evento × factor
      if (c.actor) for (const [k, f] of Object.entries(mod.porActor || {})) w += Mente.valorDe(c.actor, k) * f;
      if (mod.sumar) w += mod.sumar;
      if (mod.multiplicar != null) w *= mod.multiplicar;
    }
    w *= modificadorTipo(ev.tipo);
    if (p.ultimoEvento === ev.id) w *= 0.3; // evita repetir el mismo evento seguido
    return Math.max(0, w);
  }

  /** Probabilidad de que pase algo al empezar el día: crece con los días. */
  function probabilidadInicioDia() {
    return Math.min(0.85, 0.45 + Estado.partida.dia * 0.012);
  }

  /**
   * Sortea el evento que ocurre en un contexto.
   * @param {{ origen: 'dia'|'punto', zona?: string, probabilidad: number }} ctx
   * @returns {object|null} el evento, o null si no pasa nada
   */
  function sortearEvento(ctx) {
    const p = Estado.partida;
    if (ctx.origen === 'viaje' && forzarViaje !== null) ctx.probabilidad = forzarViaje ? 1 : 0;
    const elegibles = Contenido.EVENTOS.filter((ev) => esElegible(ev, ctx));

    // 1) Eventos de historia (revelaciones): solo al empezar el día
    if (ctx.origen === 'dia') {
      for (const ev of elegibles.filter((e) => e.prioritario)) {
        const diaMax = ev.condiciones && ev.condiciones.diaMax;
        const sale = (ev.garantizarAlFinal && diaMax != null && p.dia >= diaMax) ||
          Estado.aleatorio() < Util.limitar(peso(ev, ctx), 0, 1);
        if (sale) { Object.assign(ctx, prepararContexto(ev, ctx)); return ev; }
      }
    }

    // 2) ¿Pasa algo?
    if (Estado.aleatorio() >= ctx.probabilidad) return null;

    // 3) Uno de los normales, según su peso
    const normales = elegibles.filter((e) => !e.prioritario);
    const ev = Estado.elegirPonderado(normales, (e) => peso(e, ctx));
    // El personaje del evento elegido se queda en el contexto
    if (ev) Object.assign(ctx, prepararContexto(ev, ctx));
    return ev;
  }

  /* =================================================================
   * OPCIONES Y TIRADAS
   * ================================================================= */

  /** Probabilidad de éxito de una tirada con los stats, flags, especie y personaje actuales. */
  function probabilidadTirada(t, ctx = {}) {
    const p = Estado.partida;
    let prob = t.base != null ? t.base : 0.5;
    for (const [k, f] of Object.entries(t.stats || {})) prob += (p.stats[k] || 0) * f;
    for (const [k, f] of Object.entries(t.flags || {})) if (p.flags[k]) prob += f;
    // p. ej. actor: { opinion: 0.004 } → convencer a quien te aprecia es más fácil
    if (ctx.actor) for (const [k, f] of Object.entries(t.actor || {})) prob += Mente.valorDe(ctx.actor, k) * f;
    const bonus = Estado.ventajaEspecie().tiradas || {};
    if (t.etiqueta && bonus[t.etiqueta]) prob += bonus[t.etiqueta];
    return Util.limitar(prob, t.min != null ? t.min : PROB_MIN, t.max != null ? t.max : PROB_MAX);
  }

  /**
   * Prepara lo que la ventana de diálogo debe mostrar de un evento.
   * Las opciones bloqueadas llevan "motivo"; las "ocultas" bloqueadas no aparecen.
   */
  function vistaEvento(base, ctx) {
    const ev = variante(base, ctx);
    const opciones = [];
    ev.opciones.forEach((op, indice) => {
      const r = Estado.evaluar(op.requisitos, ctx);
      if (!r.ok && op.oculta) return;
      opciones.push({
        indice,
        texto: formatear(op.texto, ctx),
        disponible: r.ok,
        motivo: r.ok ? '' : (op.motivo || r.motivos.join(' · ')),
        probabilidad: op.tirada ? probabilidadTirada(op.tirada, ctx) : null,
      });
    });
    // Red de seguridad: nunca dejar al jugador sin salida
    if (!opciones.some((o) => o.disponible)) {
      opciones.push({ indice: -1, texto: 'Seguir adelante', disponible: true, motivo: '', probabilidad: null });
    }
    const t = tipo(ev.tipo);
    return {
      id: ev.id, titulo: formatear(ev.titulo, ctx), texto: formatear(ev.texto, ctx),
      tipo: ev.tipo, tipoNombre: t.nombre, tipoColor: t.color, opciones,
    };
  }

  /**
   * Aplica la opción elegida: efectos comunes del evento, efectos de la
   * opción, tirada (si la hay) y diario.
   * @param {object} ctx contexto del evento (lugar y personaje)
   * @returns {{ titulo, texto, cambios, exito, probabilidad, tiempo, tipo… }}
   */
  function resolverOpcion(base, indice, ctx = {}) {
    const ev = variante(base, ctx);
    const op = ev.opciones[indice] || { texto: 'Seguir adelante', resultado: 'Decides no hacer nada y seguir tu camino.' };
    const ef = op.efectos || {};
    const estabaHerido = !!Estado.partida.flags.herido;
    // efectosComunes: lo que pasa elijas lo que elijas (p. ej. el robo que acabas de sufrir)
    const cambios = Estado.aplicarEfectos(ev.efectosComunes, ctx);
    cambios.push(...Estado.aplicarEfectos(ef, ctx));
    let tiempo = ef.tiempo != null ? ef.tiempo : TIEMPO_POR_DEFECTO;
    let resultado = op.resultado || '';
    let exito = null, probabilidad = null;

    if (op.tirada) {
      probabilidad = probabilidadTirada(op.tirada, ctx);
      exito = Estado.aleatorio() < probabilidad;
      const rama = exito ? op.tirada.exito : op.tirada.fallo;
      if (rama) {
        cambios.push(...Estado.aplicarEfectos(rama.efectos, ctx));
        if (rama.resultado) resultado = rama.resultado;
        if (rama.efectos && rama.efectos.tiempo) tiempo += rama.efectos.tiempo;
      }
    }

    if (ev.tipo === 'amenaza' && !estabaHerido && Estado.partida.flags.herido) {
      resultado += '\n(Aviso: estás herido; cúrate en un hotel o con hierbas antes de otro peligro.)';
    } else if (ev.tipo === 'amenaza' && estabaHerido && exito === false &&
        Estado.aleatorio() < ConfigMundo.finales.probMuerteHeridoEnEvento && typeof Final !== 'undefined') {
      Final.marcarTemprano('muerte', `Las heridas sufridas durante «${formatear(ev.titulo, ctx)}» fueron demasiado graves.`);
      Estado.partida.terminada = true;
      resultado += '\nTu cuerpo no resiste otra herida grave.';
      cambios.push({ texto: 'Herida mortal', signo: -1, especial: true });
    }

    resultado = formatear(resultado, ctx);
    Estado.marcarEvento(ev.id);
    let nota = '';
    if (exito !== null) nota = exito ? ' (salió bien)' : ' (salió mal)';
    Estado.registrar({
      tipo: ev.tipo,
      titulo: formatear(ev.titulo, ctx),
      texto: `Elegiste «${formatear(op.texto, ctx)}»${nota}. ${resultado}`,
      eventoId: ev.id,
    });

    const t = tipo(ev.tipo);
    return {
      titulo: formatear(ev.titulo, ctx), tipo: ev.tipo, tipoNombre: t.nombre, tipoColor: t.color,
      texto: resultado, cambios, exito, probabilidad, tiempo: Math.max(0, tiempo),
    };
  }

  return {
    TIPOS,
    porId,
    tipo,
    formatear,
    variante,
    prepararContexto,
    esElegible,
    peso,
    probabilidadInicioDia,
    sortearEvento,
    probabilidadTirada,
    vistaEvento,
    resolverOpcion,
    /** Depuración (fase 5): true = siempre hay evento de camino, false = nunca, null = normal. */
    get forzarViaje() { return forzarViaje; },
    set forzarViaje(v) { forzarViaje = v === true || v === false ? v : null; },
  };
})();
