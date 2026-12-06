'use strict';
/* =====================================================================
 * state.js — Estado de la partida (gameState) de las fases 2 y 3A.
 *
 * El gameState ES el objeto "partida" que profiles.js guarda en la
 * clave propia de cada perfil. Este módulo:
 *   - completa los campos que falten (guardados antiguos → sin romperse),
 *   - sortea el rol oculto y aplica la ventaja de especie una sola vez,
 *   - ofrece un generador aleatorio con semilla cuyo estado se guarda
 *     (la partida es reproducible y distinta entre perfiles),
 *   - avanza el tiempo (momentos y días),
 *   - evalúa condiciones y aplica efectos de los eventos,
 *   - escribe el diario (historial).
 *
 * Campos del gameState (además de los de la fase 1: jugador, creada…):
 *   dia, diasTotales, momento ('manana' | 'tarde' | 'noche')
 *   stats { afinidadBosque, lealtadPueblos, valentia, karma, fama }
 *   flags { … }               marcas booleanas o numéricas
 *   relaciones { id: -100…100 }
 *   semilla, rng              semilla de la partida y estado actual del generador
 *   historial [ … ]           diario: lo ocurrido, en orden
 *   eventosVistos { id: n }   cuántas veces ha salido cada evento
 *   rolOculto, rolRevelado
 *   puntosVisitados { id: dia }
 *   eventoPendiente, tiempoPendiente   para reanudar si se sale a medias
 *   terminada
 *
 * Fase 3A (los completa Mente.normalizar, ver mente.js):
 *   personajes { id: { estado, ubicacion, emociones, opinion, recuerdos… } }
 *   sucesos [ … ], contadorSucesos, rumoresOidos { … }, migraciones { … }
 *
 * Fase 3B (los completa Vida.normalizar, ver vida.js y agendas.js):
 *   personajes[id].vida { necesidades, monedas, accion, viaje… }
 *   mundo { cargos, director, cronica, noticias, intervencion… }
 *
 * Cada vez que pasa un momento del día se avisa a los "oyentes"
 * registrados con alPasarMomento() (la mente de los personajes).
 * ===================================================================== */

const Estado = (() => {
  const VERSION = 5;   // 5 = mapa grande con biomas (ver viaje.js: migrar)
  const LIMITE = 100;            // stats y relaciones van de -100 a 100
  const MAX_HISTORIAL = 400;     // entradas del diario que se conservan

  const MOMENTOS = [
    { id: 'manana', nombre: 'Mañana' },
    { id: 'tarde', nombre: 'Tarde' },
    { id: 'noche', nombre: 'Noche' },
  ];

  const STATS = [
    { id: 'afinidadBosque', nombre: 'Afinidad con el bosque', corto: 'Bosque' },
    { id: 'lealtadPueblos', nombre: 'Lealtad de los pueblos', corto: 'Pueblos' },
    { id: 'valentia', nombre: 'Valentía', corto: 'Valentía' },
    { id: 'karma', nombre: 'Karma', corto: 'Karma' },
    { id: 'fama', nombre: 'Fama', corto: 'Fama' },
  ];

  let p = null;        // partida activa
  let perfil = null;   // perfil activo (nombre, especie…)
  const oyentesMomento = [];   // funciones a las que se avisa en cada momento del día

  /* ---------- Utilidades ---------- */
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const limitar = (v) => Util.limitar(Math.round(v), -LIMITE, LIMITE);
  const ahoraMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  /** Hash FNV-1a de un texto a entero de 32 bits (para la semilla). */
  function hashTexto(texto) {
    let h = 0x811c9dc5;
    for (let i = 0; i < texto.length; i++) {
      h ^= texto.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  /** "robasteAlViajero" → "robaste al viajero" (para motivos generados). */
  function humanizar(clave) {
    return clave.replace(/([A-Z])/g, ' $1').toLowerCase();
  }

  function nombreStat(id) {
    const s = STATS.find((x) => x.id === id);
    return s ? s.nombre : humanizar(id);
  }

  function nombreMomento(id) {
    const m = MOMENTOS.find((x) => x.id === id);
    return m ? m.nombre : id;
  }

  /** Nombre de un personaje real (personajes.js) o de las relaciones antiguas. */
  function nombrePersonaje(id) {
    const d = DatosPersonajes.porId(id);
    if (d) return d.nombre;
    const c = Contenido.PERSONAJES[id];
    return c ? c.nombre : humanizar(id);
  }

  function obtenerRol(id) {
    return Contenido.ROLES.find((r) => r.id === id) || null;
  }

  function ventajaEspecie(especie) {
    return Contenido.VENTAJAS_ESPECIE[especie || (perfil && perfil.especie)] || {};
  }

  /* =================================================================
   * GENERADOR ALEATORIO CON SEMILLA (mulberry32, igual que Util.crearRNG)
   * Su estado vive en partida.rng, así que se guarda y se restaura:
   * con las mismas decisiones, la partida da los mismos resultados.
   * ================================================================= */
  function aleatorio() {
    p.rng = (p.rng + 0x6D2B79F5) >>> 0;
    let t = p.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Elige un elemento de [{ ..., peso }] según su peso (o con la función dada). */
  function elegirPonderado(lista, pesoDe = (x) => x.peso) {
    const total = lista.reduce((s, x) => s + Math.max(0, pesoDe(x)), 0);
    if (total <= 0) return null;
    let r = aleatorio() * total;
    for (const x of lista) {
      r -= Math.max(0, pesoDe(x));
      if (r < 0) return x;
    }
    return lista[lista.length - 1];
  }

  /* =================================================================
   * CREACIÓN Y NORMALIZACIÓN (compatibilidad con guardados antiguos)
   * ================================================================= */
  function porDefecto() {
    const stats = {};
    for (const s of STATS) stats[s.id] = 0;
    return {
      momento: 'manana',
      stats,
      flags: {},
      relaciones: {},
      semilla: null,
      rng: null,
      historial: [],
      eventosVistos: {},
      ultimoEvento: null,
      rolOculto: null,
      rolRevelado: false,
      ventajaAplicada: false,
      puntosVisitados: {},
      eventoPendiente: null,
      tiempoPendiente: 0,
      terminada: false,
    };
  }

  /**
   * Completa la partida con los campos de la fase 2 que falten y la deja
   * lista para jugar. Es seguro llamarla siempre al cargar (idempotente).
   */
  function normalizar(partida, perfilActivo) {
    const d = porDefecto();
    const o = partida;

    if (!Number.isFinite(o.diasTotales) || o.diasTotales < 1) o.diasTotales = Perfiles.DIAS_TOTALES;
    o.dia = Util.limitar(Math.floor(Number(o.dia) || 1), 1, o.diasTotales);
    if (!MOMENTOS.some((m) => m.id === o.momento)) o.momento = d.momento;

    // Objetos y listas: si faltan o tienen un tipo inesperado, valores por defecto
    for (const k of ['flags', 'relaciones', 'eventosVistos', 'puntosVisitados']) {
      if (!esObjeto(o[k])) o[k] = d[k];
    }
    if (!Array.isArray(o.historial)) o.historial = d.historial;
    if (!esObjeto(o.stats)) o.stats = {};
    for (const s of STATS) {
      if (!Number.isFinite(o.stats[s.id])) o.stats[s.id] = 0;
    }
    for (const k of Object.keys(o.relaciones)) {
      if (!Number.isFinite(o.relaciones[k])) delete o.relaciones[k];
    }
    o.rolRevelado = o.rolRevelado === true;
    o.ventajaAplicada = o.ventajaAplicada === true;
    o.terminada = o.terminada === true;
    o.tiempoPendiente = Math.max(0, Math.floor(Number(o.tiempoPendiente) || 0));
    if (!esObjeto(o.eventoPendiente) || typeof o.eventoPendiente.id !== 'string') o.eventoPendiente = null;
    if (typeof o.ultimoEvento !== 'string') o.ultimoEvento = null;

    // Semilla propia de la partida (distinta por perfil y por partida)
    if (!Number.isFinite(o.semilla)) o.semilla = hashTexto(`${perfilActivo.id}:${o.creada || Date.now()}`);
    if (!Number.isFinite(o.rng)) o.rng = o.semilla >>> 0;

    p = o;
    perfil = perfilActivo;

    // Fase 5: guardados del mapa antiguo → mapa grande (posiciones y zonas)
    Viaje.migrar(o);

    // Personajes (fase 3A): estado, memoria, emociones… con valores por defecto
    Mente.normalizar(o);
    // Vida autónoma (fase 3B): agendas, cargos, director y noticias
    Vida.normalizar(o);
    // Fase 4: inventarios, objetos del suelo e investigaciones
    Inventario.normalizar(o);
    Justicia.normalizar(o);
    if (typeof Hotel !== 'undefined') Hotel.normalizar(o);
    if (typeof Guerra !== 'undefined') Guerra.normalizar(o);
    if (typeof Conocimiento !== 'undefined') Conocimiento.normalizar(o);
    if (typeof Espiritu !== 'undefined') Espiritu.normalizar(o);
    if (typeof Banda !== 'undefined') Banda.normalizar(o);
    if (typeof Final !== 'undefined') Final.normalizar(o);
    // Fase 5: zona actual del jugador y viaje a medias
    Viaje.normalizar(o);

    // Rol oculto: se sortea con la semilla la primera vez
    if (!obtenerRol(o.rolOculto)) {
      const rol = elegirPonderado(Contenido.ROLES, (r) => r.peso || 1);
      o.rolOculto = rol ? rol.id : null;
    }

    // Ventaja de especie: pequeños stats iniciales, una sola vez
    if (!o.ventajaAplicada) {
      const v = ventajaEspecie(perfilActivo.especie);
      for (const [k, n] of Object.entries(v.stats || {})) {
        if (k in o.stats) o.stats[k] = limitar(o.stats[k] + n);
      }
      o.ventajaAplicada = true;
    }

    o.version = VERSION;
    return o;
  }

  /** Activa una partida ya normalizada (o null al salir). */
  function activar(partida, perfilActivo) {
    if (!partida) { p = null; perfil = null; return null; }
    return normalizar(partida, perfilActivo);
  }

  /* =================================================================
   * TIEMPO
   * ================================================================= */
  function indiceMomento() {
    return Math.max(0, MOMENTOS.findIndex((m) => m.id === p.momento));
  }

  /**
   * Avanza n momentos del día. Tras la noche llega el día siguiente.
   * La partida termina al acabar la noche del último día.
   * @returns {{ diasPasados: number, terminada: boolean }}
   */
  function avanzarTiempo(n) {
    let diasPasados = 0;
    for (let k = 0; k < n; k++) {
      let i = indiceMomento();
      if (i < MOMENTOS.length - 1) {
        i++;
      } else {
        if (p.dia >= p.diasTotales) { p.terminada = true; break; }
        p.dia++;
        i = 0;
        diasPasados++;
      }
      p.momento = MOMENTOS[i].id;
      // Un "tick" por cada momento: los personajes sienten, olvidan, charlan
      // y (fase 3B) deciden qué hacer, se mueven y se encuentran
      const t0 = ahoraMs();
      for (const fn of oyentesMomento) {
        try { fn(p.dia, p.momento); } catch (err) { console.error(err); }
      }
      Vida.registrarCoste(ahoraMs() - t0);
    }
    return { diasPasados, terminada: p.terminada };
  }

  /** Registra una función a la que se llama en cada momento del día que pasa. */
  function alPasarMomento(fn) {
    if (typeof fn === 'function') oyentesMomento.push(fn);
  }

  /* =================================================================
   * CONDICIONES
   * ================================================================= */
  function cumpleRango(valor, rango) {
    if (rango.min != null && valor < rango.min) return false;
    if (rango.max != null && valor > rango.max) return false;
    return true;
  }

  function textoRango(nombre, rango) {
    if (rango.min != null && rango.max != null) return `${nombre} entre ${rango.min} y ${rango.max}`;
    if (rango.min != null) return `${nombre} ≥ ${rango.min}`;
    return `${nombre} ≤ ${rango.max}`;
  }

  /**
   * Evalúa una condición (formato descrito en events.js).
   * @param {object} cond
   * @param {object} ctx  contexto: { zona, x, y } del lugar y, en eventos con
   *                      personaje, { actor, recuerdoId, recuerdoFalso… }
   * @returns {{ ok: boolean, motivos: string[] }}
   */
  function evaluar(cond, ctx = {}) {
    const motivos = [];
    if (!cond) return { ok: true, motivos };

    if (cond.diaMin != null && p.dia < cond.diaMin) motivos.push(`A partir del día ${cond.diaMin}`);
    if (cond.diaMax != null && p.dia > cond.diaMax) motivos.push(`Solo hasta el día ${cond.diaMax}`);
    if (cond.momentos && !cond.momentos.includes(p.momento)) {
      motivos.push('Solo por la ' + cond.momentos.map((m) => nombreMomento(m).toLowerCase()).join(' o la '));
    }
    if (cond.zonas && !cond.zonas.includes(ctx.zona)) motivos.push('No en este lugar');
    if (cond.puntos && !cond.puntos.includes(ctx.punto)) motivos.push('No en este lugar');
    if (cond.especies && !cond.especies.includes(perfil.especie)) {
      motivos.push('Solo para ' + cond.especies.map((e) => Perfiles.obtenerEspecie(e).nombre.toLowerCase()).join(' o '));
    }
    if (cond.rol !== undefined && p.rolOculto !== cond.rol) motivos.push('Un secreto que no es el tuyo');
    if (cond.rolRevelado !== undefined && p.rolRevelado !== cond.rolRevelado) {
      motivos.push(cond.rolRevelado ? 'Aún no sabes quién eres' : 'Ya sabes quién eres');
    }

    for (const [k, rango] of Object.entries(cond.stats || {})) {
      if (!cumpleRango(p.stats[k] || 0, rango)) motivos.push('Requiere ' + textoRango(nombreStat(k), rango));
    }

    for (const [k, esperado] of Object.entries(cond.flags || {})) {
      const actual = p.flags[k];
      if (esObjeto(esperado)) {
        if (!cumpleRango(Number(actual) || 0, esperado)) {
          const nombre = Contenido.CONTADORES[k] || humanizar(k);
          motivos.push('Requiere ' + textoRango(nombre, esperado));
        }
      } else if (esperado === false) {
        if (actual) motivos.push('No después de lo ocurrido');
      } else if (actual !== esperado) {
        motivos.push('Algo no ha ocurrido todavía');
      }
    }

    for (const [k, rango] of Object.entries(cond.relaciones || {})) {
      if (!cumpleRango(p.relaciones[k] || 0, rango)) {
        motivos.push('Requiere ' + textoRango('relación con ' + nombrePersonaje(k), rango));
      }
    }

    for (const id of cond.eventosVistos || []) {
      if (!p.eventosVistos[id]) motivos.push('Algo no ha ocurrido todavía');
    }
    for (const id of cond.eventosNoVistos || []) {
      if (p.eventosVistos[id]) motivos.push('Ya no es posible');
    }

    // Fase 4: objetos (por etiqueta) y reputación en la zona
    for (const et of cond.objetos || []) {
      if (!Inventario.buscarEtiqueta(et)) motivos.push(`Necesitas algo con «${DatosObjetos.ETIQUETAS[et] || et}»`);
    }
    if (cond.reputacion && !cond.reputacion.includes(Justicia.estadoReputacion(ctx.zona))) motivos.push('No con tu fama aquí');

    // Fase 6B: condiciones de guerra y reputación por bando
    if (typeof Guerra !== 'undefined') {
      if (cond.faseGuerra && !cond.faseGuerra.includes(Guerra.fase())) motivos.push('No en este momento del conflicto');
      if (cond.alistado !== undefined) {
        const al = p.guerra ? p.guerra.alistado : null;
        if (cond.alistado === true && !al) motivos.push('Necesitas estar alistado en un bando');
        else if (cond.alistado === false && al) motivos.push('No estando alistado en un bando');
        else if (typeof cond.alistado === 'string' && al !== cond.alistado) motivos.push('No perteneces a ese bando');
      }
      for (const [b, rango] of Object.entries(cond.reputacionBando || {})) {
        if (!cumpleRango(Guerra.reputacionBando(b), rango)) motivos.push('Por tu reputación con ese bando');
      }
    }

    // Personajes (fase 3A): estado vital, opinión, emociones, recuerdos…
    for (const [ref, c] of Object.entries(cond.personajes || {})) {
      motivos.push(...Mente.evaluarCondicion(ref, c, ctx));
    }
    if (cond.recuerdoFalso !== undefined && !!ctx.recuerdoFalso !== cond.recuerdoFalso) {
      motivos.push(cond.recuerdoFalso ? 'No tienes con qué demostrarlo' : 'No es el caso');
    }

    return { ok: motivos.length === 0, motivos };
  }

  /* =================================================================
   * EFECTOS
   * ================================================================= */

  /**
   * Aplica unos efectos al estado. No gestiona "tiempo" (eso lo hace el flujo).
   * @param {object} ctx contexto del evento (lugar y actor), para "personajes" y "suceso"
   * @returns {Array<{texto: string, signo: number}>} cambios visibles para el jugador
   */
  function aplicarEfectos(ef, ctx = {}) {
    const cambios = [];
    if (!ef) return cambios;
    const firmar = (n) => (n > 0 ? '+' : '') + n;

    for (const [k, n] of Object.entries(ef.stats || {})) {
      if (!(k in p.stats) || !n) continue;
      const antes = p.stats[k];
      p.stats[k] = limitar(antes + n);
      const delta = p.stats[k] - antes;
      if (delta) cambios.push({ texto: `${nombreStat(k)} ${firmar(delta)}`, signo: Math.sign(delta) });
    }

    for (const [k, v] of Object.entries(ef.flags || {})) {
      if (k === 'herido' && v === true && !p.flags.herido) sumarHuella('heridasSufridas', 1);
      p.flags[k] = v;
      if (v === true && k.startsWith('conocimiento_') && typeof Conocimiento !== 'undefined') {
        Conocimiento.descubrir(k.slice(13));
      }
    }

    for (const [k, n] of Object.entries(ef.sumarFlags || {})) {
      const antes = Number(p.flags[k]) || 0;
      p.flags[k] = Math.max(0, antes + n);
      const delta = p.flags[k] - antes;
      if (delta && Contenido.CONTADORES[k]) {
        cambios.push({ texto: `${Contenido.CONTADORES[k]} ${firmar(delta)}`, signo: Math.sign(delta) });
      }
    }

    for (const [k, n] of Object.entries(ef.relaciones || {})) {
      const antes = p.relaciones[k] || 0;
      p.relaciones[k] = limitar(antes + n);
      const delta = p.relaciones[k] - antes;
      if (delta) cambios.push({ texto: `Relación con ${nombrePersonaje(k)} ${firmar(delta)}`, signo: Math.sign(delta) });
    }

    // Personajes (fase 3A): opinión, emociones, estado vital, marcas, recuerdos
    for (const [ref, efp] of Object.entries(ef.personajes || {})) {
      cambios.push(...Mente.aplicarEfecto(ref, efp, ctx));
    }

    // Sucesos: quedan en la memoria de los implicados y de los testigos
    const sucesos = Array.isArray(ef.suceso) ? ef.suceso : ef.suceso ? [ef.suceso] : [];
    for (const s of sucesos) cambios.push(...registrarSuceso(s, ctx));

    // Fase 4: objetos
    if (ef.gastarObjeto) {
      const inst = Inventario.buscarEtiqueta(ef.gastarObjeto);
      if (inst && Inventario.gastar(inst)) cambios.push({ texto: `Se acabó: ${Inventario.nombre(inst.id)}`, signo: -1 });
    }
    for (const id of [].concat(ef.darObjeto || [])) {
      if (Inventario.dar(id)) cambios.push({ texto: `Consigues: ${Inventario.nombre(id)}`, signo: 1 });
      else {
        const j = Jugador.posicion();
        const inst = Inventario.crear(id);
        if (inst) { Inventario.tirar(inst, j.x + 14, j.y); cambios.push({ texto: `No te cabe: ${Inventario.nombre(id)} queda en el suelo`, signo: 0 }); }
      }
    }

    // Fase 5: descubre en el mapa una zona entera (la del evento o la indicada)
    if (ef.revelarMapa) {
      const z = typeof ef.revelarMapa === 'string' ? ef.revelarMapa : ctx.zona;
      if (z && Exploracion.revelarZona(z)) cambios.push({ texto: `Ahora conoces ${DatosBiomas.enFrase(z)} en tu mapa`, signo: 1 });
    }

    if (ef.revelarRol && !p.rolRevelado) {
      p.rolRevelado = true;
      const rol = obtenerRol(p.rolOculto);
      cambios.push({ texto: `Has descubierto quién eres: ${rol ? rol.nombre : '???'}`, signo: 0, especial: true });
    }

    // Fase 6B: efectos de guerra y reputación por bando
    if (typeof Guerra !== 'undefined') {
      if (ef.tensionGuerra) {
        Guerra.sumarTension(ef.tensionGuerra);
        cambios.push({ texto: `Tensión de guerra ${firmar(Math.round(ef.tensionGuerra * 100))} %`, signo: ef.tensionGuerra > 0 ? -1 : 1 });
      }
      for (const [b, n] of Object.entries(ef.reputacionBando || {})) {
        if (!n) continue;
        Guerra.sumarReputacionBando(b, n);
        const nb = b === 'pueblo' ? 'el Pueblo' : 'el Oasis';
        cambios.push({ texto: `Reputación con ${nb} ${firmar(n)}`, signo: Math.sign(n) });
      }
      if (ef.treguaDias && p.guerra) {
        p.guerra.treguaHastaDia = p.dia + ef.treguaDias;
        cambios.push({ texto: `Tregua hasta el día ${p.guerra.treguaHastaDia}`, signo: 1 });
      }
      if (ef.desenlaceGuerra) {
        Guerra.resolverDesenlace(ef.desenlaceGuerra);
        cambios.push({ texto: 'Se decide el desenlace de la guerra', signo: 0, especial: true });
      }
    }
    return cambios;
  }

  /**
   * Efecto "suceso": resuelve '@actor', usa el lugar del contexto para
   * calcular los testigos y avisa al jugador de quién lo ha visto.
   */
  function registrarSuceso(s, ctx) {
    const r = (ref) => (typeof ref === 'string' && ref.charAt(0) === '@' ? ctx[ref.slice(1)] : ref);
    const res = Mente.registrar({
      tipo: s.tipo,
      autor: r(s.autor),
      objetivo: r(s.objetivo),
      lugar: { zona: ctx.zona || null, x: ctx.x, y: ctx.y },
      testigos: Array.isArray(s.testigos) ? s.testigos.map(r) : undefined,
      privado: s.testigos === 'ninguno',
      gravedad: s.gravedad,
    });
    if (!res || !res.testigos.length) return [];
    const nombres = res.testigos.map(nombrePersonaje).join(', ');
    const malo = (Mente.TIPOS[s.tipo].valencia || 0) < 0;
    return [{ texto: `Lo ha${res.testigos.length > 1 ? 'n' : ''} visto: ${nombres}`, signo: malo ? -1 : 1 }];
  }

  /* =================================================================
   * HISTORIAL (diario) Y EVENTOS VISTOS
   * ================================================================= */

  /** Añade una entrada al diario con el día y el momento actuales. */
  function registrar({ tipo = 'sistema', titulo = '', texto = '', eventoId = null }) {
    p.historial.push({ dia: p.dia, momento: p.momento, tipo, titulo, texto, eventoId });
    if (p.historial.length > MAX_HISTORIAL) p.historial.splice(0, p.historial.length - MAX_HISTORIAL);
  }

  function marcarEvento(id) {
    p.eventosVistos[id] = (p.eventosVistos[id] || 0) + 1;
    p.ultimoEvento = id;
  }

  function sumarHuella(clave, n = 1) {
    if (!p) return 0;
    if (!esObjeto(p.huella)) p.huella = {};
    p.huella[clave] = Math.max(0, (Number(p.huella[clave]) || 0) + n);
    return p.huella[clave];
  }

  /* =================================================================
   * VISTAS PARA LA INTERFAZ
   * ================================================================= */

  /** Datos que necesita el HUD (día, momento, stats, contadores, origen). */
  function vistaHUD() {
    const rol = obtenerRol(p.rolOculto);
    return {
      dia: p.dia,
      diasTotales: p.diasTotales,
      momentoId: p.momento,
      momentoNombre: nombreMomento(p.momento),
      stats: STATS.map((s) => ({ id: s.id, nombre: s.corto, nombreLargo: s.nombre, valor: p.stats[s.id] })),
      contadores: Object.entries(Contenido.CONTADORES).map(([k, nombre]) => ({ nombre, valor: Number(p.flags[k]) || 0 })),
      origen: p.rolRevelado && rol ? rol.nombre : '???',
      ventaja: ventajaEspecie().resumen || '',
    };
  }

  /** Resumen completo del estado (pantalla final provisional y depuración). */
  function resumen() {
    const rol = obtenerRol(p.rolOculto);
    return {
      nombre: perfil.nombre,
      especie: Perfiles.obtenerEspecie(perfil.especie).nombre,
      dia: p.dia,
      diasTotales: p.diasTotales,
      rol: rol ? rol.nombre : '—',
      rolRevelado: p.rolRevelado,
      stats: STATS.map((s) => ({ nombre: s.nombre, valor: p.stats[s.id] })),
      flags: Object.entries(p.flags).map(([k, v]) => ({ nombre: k, valor: v })),
      relaciones: Object.entries(p.relaciones).map(([k, v]) => ({ nombre: nombrePersonaje(k), valor: v })),
      habitantes: Mente.resumenFinal(),
      mundo: Vida.resumenFinal()
        .concat(typeof Guerra !== 'undefined' ? Guerra.resumenFinal() : [])
        .concat(typeof Conocimiento !== 'undefined' ? Conocimiento.resumenFinal() : [])
        .concat(typeof Espiritu !== 'undefined' ? Espiritu.resumenFinal() : []),
      eventosVividos: Object.values(p.eventosVistos).reduce((s, n) => s + n, 0),
      semilla: p.semilla,
    };
  }

  return {
    MOMENTOS,
    STATS,
    LIMITE,
    get partida() { return p; },
    get perfil() { return perfil; },
    activar,
    normalizar,
    alPasarMomento,
    hashTexto,
    nombrePersonaje,
    aleatorio,
    elegirPonderado,
    avanzarTiempo,
    evaluar,
    aplicarEfectos,
    registrar,
    marcarEvento,
    sumarHuella,
    obtenerRol,
    ventajaEspecie,
    nombreMomento,
    vistaHUD,
    resumen,
  };
})();
