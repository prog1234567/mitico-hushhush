'use strict';
/* =====================================================================
 * flow.js — Flujo de la partida: une Estado, Motor y Dialogo.
 *
 *   entrar()            al cargar una partida (día 1, reanudar, final…)
 *   visitarPunto(p)     al llegar a un punto de interés
 *   hablarCon(id)       al llegar junto a un personaje (conversacion.js)
 *   examinarRestos(id)  al llegar a los restos de un personaje muerto
 *   descansar()         dejar pasar un momento del día
 *   (interno) intervenir()  fase 3B: dos vecinos tienen un encuentro cerca
 *                       del jugador y este decide qué hacer (encuentros.js)
 *
 * Reglas de tiempo:
 *   - Visitar un punto de interés cuesta su "coste" (1 momento) y la
 *     decisión que se tome allí, el "tiempo" de la opción (1 por defecto).
 *   - Tras la noche empieza el día siguiente: transición + posible evento.
 *   - Al acabar la noche del último día se llama a mostrarFinal().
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

  function configurar(callbacks) { acciones = callbacks; }

  function guardar() { if (acciones.guardar) acciones.guardar(); }

  /** Refresca el HUD y la luz del mundo con el estado actual. */
  function actualizarVista(inmediato = false) {
    if (!Estado.partida) return;
    UI.actualizarJuego(Estado.vistaHUD());
    Mundo.fijarMomento(Estado.partida.momento, inmediato);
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
    Dialogo.cerrarTodo();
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

      // Partida nueva (o guardado antiguo sin diario): empieza el día
      if (!p.historial.length) await empezarDia(gen);
    });
  }

  /** Transición del día y posible evento de inicio de día. */
  async function empezarDia(gen) {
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

    // Lo que pase al amanecer ocurre donde está el jugador (para los testigos)
    const ctx = { origen: 'dia', zona: null, x: Jugador.x, y: Jugador.y, probabilidad: Motor.probabilidadInicioDia() };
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
    const ctx = Motor.prepararContexto(ev, ctxBase);
    if (!ctx) {
      p.eventoPendiente = null;
      await pasarTiempo(tiempoExtra, gen);
      return;
    }
    p.eventoPendiente = { id: ev.id, tiempoExtra, zona: ctx.zona || null, contexto: contextoGuardable(ctx) };
    guardar();

    const vista = Motor.vistaEvento(ev, ctx);
    Avisos.mostrar(`Nuevo suceso: ${vista.titulo}`);
    const indice = await esperar(Dialogo.mostrarEvento(vista), gen);
    const res = Motor.resolverOpcion(ev, indice, ctx);
    p.eventoPendiente = null;
    p.tiempoPendiente = res.tiempo + tiempoExtra;
    actualizarVista();
    guardar();

    await esperar(Dialogo.mostrarResultado(res), gen);
    await pasarTiempo(p.tiempoPendiente, gen);
  }

  /** Lo del contexto que hace falta guardar para reanudar un evento. */
  function contextoGuardable(ctx) {
    const res = {};
    for (const k of ['zona', 'x', 'y', 'actor', 'eventoActor', 'recuerdoId', 'recuerdoTexto', 'fuente', 'fuenteId', 'recuerdoFalso']) {
      if (ctx[k] !== undefined && ctx[k] !== null) res[k] = ctx[k];
    }
    return res;
  }

  /** Avanza el reloj; puede empezar un día nuevo o terminar la partida. */
  async function pasarTiempo(n, gen) {
    const p = Estado.partida;
    const antes = p.momento;
    p.tiempoPendiente = 0;
    const r = Estado.avanzarTiempo(n);
    actualizarVista();
    guardar();

    // Fase 3B: algo ha pasado entre vecinos delante del jugador
    if (!r.terminada && Vida.intervencionPendiente()) await intervenir(gen);
    if (r.terminada) { await mostrarFinal(gen); return; }
    if (r.diasPasados > 0) { await empezarDia(gen); return; }
    if (p.momento !== antes) {
      if (p.momento === 'noche') Avisos.mostrar('Ha empezado la noche', 'noche');
      else Avisos.mostrar('El sol empieza a bajar: es por la tarde', 'dia');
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
    await pausa(ConfigMundo.intervencion.esperaMs, gen);
    const indice = await esperar(Dialogo.mostrarEvento(Encuentros.vistaIntervencion(enc)), gen);
    const res = Encuentros.intervenir(enc, indice);
    actualizarVista();
    guardar();
    await esperar(Dialogo.mostrarResultado(res), gen);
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

  /** Al llegar a un punto de interés. */
  function visitarPunto(punto) {
    secuencia(async (gen) => {
      const p = Estado.partida;
      if (PuntosInteres.visitadoHoy(punto)) {
        UI.mostrarAviso('Ya has estado aquí hoy. Vuelve mañana.');
        return;
      }
      p.puntosVisitados[punto.id] = p.dia;
      Estado.registrar({ tipo: 'viaje', titulo: `Llegas a ${punto.nombre}` });

      const coste = punto.coste != null ? punto.coste : 1;
      const ctx = {
        origen: 'punto', zona: punto.zona, x: punto.x, y: punto.y,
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

  /**
   * Conversación con un personaje: la ventana de decisiones se repite con
   * cada respuesta hasta que la charla termina (ayudar, favor, amenazar
   * o despedirse).
   */
  function hablarCon(id) {
    secuencia(async (gen) => {
      const p = Estado.partida;
      const st = Mente.estado(id);
      if (!st || st.estado !== 'vivo') {
        UI.mostrarAviso(`${Mente.nombre(id)} ya no está aquí.`);
        return;
      }
      const u = st.ubicacion;
      Jugador.mirarHacia(u.x, u.y);
      const lugar = { zona: u.zona, x: u.x, y: u.y };

      let texto = Conversacion.acogida(id);
      for (;;) {
        const indice = await esperar(Dialogo.mostrarEvento(Conversacion.vista(id, texto)), gen);
        const r = Conversacion.responder(id, indice, lugar);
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
    });
  }

  /** Al llegar a los restos de un personaje. */
  function examinarRestos(id) {
    secuencia(async (gen) => {
      const st = Mente.estado(id), d = Mente.definicion(id);
      if (!st || st.estado !== 'muerto') return;
      const cuando = st.estadoDesde;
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
      Estado.registrar({ tipo: 'sistema', titulo: 'Descansas un rato bajo los árboles' });
      UI.mostrarAviso('Descansas un rato…');
      await pasarTiempo(1, gen);
    });
  }

  /**
   * Final PROVISIONAL: enseña el estado (stats, flags…). Los finales
   * reales vendrán en otra fase y sustituirán a esta función.
   */
  async function mostrarFinal(gen) {
    const p = Estado.partida;
    if (!p.terminada) {
      p.terminada = true;
      Estado.registrar({ tipo: 'sistema', titulo: 'Fin del viaje' });
    }
    guardar();
    await esperar(Dialogo.mostrarFinal(Estado.resumen()), gen);
    if (acciones.alTerminarPartida) acciones.alTerminarPartida();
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
  };

  return {
    configurar,
    entrar,
    visitarPunto,
    hablarCon,
    examinarRestos,
    descansar,
    cancelar,
    mostrarFinal,
    actualizarVista,
    Depuracion,
    get ocupado() { return ocupado; },
  };
})();

// Accesible desde la consola del navegador
window.Depuracion = Flujo.Depuracion;
