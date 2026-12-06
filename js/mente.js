'use strict';
/* =====================================================================
 * mente.js — Mente de los personajes (fase 3A): estado, emociones,
 * memoria, opiniones y rumores.
 *
 * Los DATOS fijos de cada personaje están en personajes.js. Lo que
 * cambia durante la partida vive en el gameState, en
 *   partida.personajes[id] = {
 *     estado          'vivo' | 'herido' | 'encarcelado' | 'huido' | 'desaparecido' | 'muerto'
 *     estadoDesde     { dia, momento }   cuándo cambió por última vez
 *     estadoHasta     día en que se recupera / sale (o null = indefinido)
 *     ubicacion       { zona, x, y, desde: { dia, momento } }
 *     personalidad    rasgos 0-1 (base de la definición ± variación con la semilla)
 *     emocionesBase   miedo, rabia, tristeza, alegria, confianza (0-100)
 *     emociones       valores actuales (vuelven poco a poco a la base)
 *     opinion         -100…100: qué piensa del jugador (memoria + confianza)
 *     relaciones      { otroId: -100…100 }
 *     recuerdos       [ RECUERDO ]  (máximo MAX_RECUERDOS)
 *     marcas          { clave: valor }   marcas propias (eventos, fases futuras)
 *     charla          control de conversaciones con el jugador
 *   }
 *   partida.sucesos         registro de lo que pasó DE VERDAD (los rumores se deforman)
 *   partida.rumoresOidos    versiones de rumores que el jugador ya conoce
 *
 * RECUERDO:
 *   { suceso: 's12', tipo: 'robo', autor: 'jugador', objetivo: 'bartolo',
 *     zona: 'pueblo', dia: 4, momento: 'tarde',
 *     gravedad: 0.5,          0-1 (según el tipo; un rumor exagerado la sube)
 *     intensidad: 0.8,        0-1, se apaga con el tiempo (lo grave dura más)
 *     directo: true,          true = lo vio / lo vivió; false = se lo contaron
 *     fiabilidad: 1,          0-1, cuánto se lo cree
 *     fuente: null,           quién se lo contó
 *     cadena: [],             cadena completa: ['tobias', 'petra'] = Tobías → Petra → él
 *     valor: -45,             cuánto pesa en su opinión del jugador
 *     marcas: {} }            p. ej. { agradecido: true } (lo usan los eventos)
 *
 * TICK: Estado avisa en cada momento del día. Entonces se acercan las
 * emociones a su base, se apagan los recuerdos, se cuentan rumores y se
 * llama a los "comportamientos" registrados con alDecidir() — punto de
 * enganche de la FASE 3B (vida autónoma). En la 3A no hay ninguno.
 *
 * Escala: todo es O(personajes × recuerdos) por momento del día y los
 * rumores usan una rejilla espacial, así que 60 personajes no pesan.
 * ===================================================================== */

const Mente = (() => {
  /* ---------- Ajustes ---------- */
  const MAX_RECUERDOS = 20;      // por personaje: se olvidan antes los más débiles
  const MAX_SUCESOS = 150;       // registro de la verdad (solo para comparar y depurar)
  const MAX_OIDOS = 300;         // rumores que el jugador recuerda haber oído
  const MAX_CONTADOS = 30;       // rumores que cada personaje recuerda haberte contado
  const VARIACION = 0.08;        // variación de la personalidad con la semilla (±)
  const RADIO_TESTIGO = 160;     // px: quién ve un suceso
  const RADIO_CHARLA = 260;      // px: quién "coincide" para contarse rumores
  const RADIO_ESCUCHA = 110;     // px: el jugador oye charlas así de cerca
  const OLVIDO = 0.03;           // por debajo de esta intensidad, el recuerdo se borra
  const INTERES_MINIMO = 0.1;    // un recuerdo menos interesante no se cuenta

  const EMOCIONES = ['miedo', 'rabia', 'tristeza', 'alegria', 'confianza'];
  const RASGOS = ['valentia', 'codicia', 'lealtad', 'rencor', 'curiosidad', 'supersticion', 'sociabilidad'];

  /* Estados vitales: nombre (masculino / femenino) y frase para motivos */
  const ESTADOS = {
    vivo:         { m: 'vivo', f: 'viva', frase: 'está bien' },
    herido:       { m: 'herido', f: 'herida', frase: 'está malherid{o}' },
    encarcelado:  { m: 'encarcelado', f: 'encarcelada', frase: 'está en prisión' },
    huido:        { m: 'huido', f: 'huida', frase: 'ha huido' },
    desaparecido: { m: 'desaparecido', f: 'desaparecida', frase: 'ha desaparecido' },
    muerto:       { m: 'muerto', f: 'muerta', frase: 'ha muerto' },
  };

  /* -------------------------------------------------------------------
   * TIPOS DE SUCESO (vocabulario de la memoria)
   *   gravedad          0-1: cuánto se recuerda y cuánto interesa contarlo
   *   valencia          efecto en la opinión sobre el AUTOR (si es el jugador)
   *   valenciaObjetivo  efecto en la opinión sobre el OBJETIVO (elogios…)
   *   victima / testigo cambios de emociones (la personalidad los modula;
   *                     "confianza" solo cuenta si el autor es el jugador)
   *   rumoreable: false nunca se cuenta como rumor
   * ------------------------------------------------------------------- */
  const TIPOS = {
    saludo:    { nombre: 'saludo', gravedad: 0.05, valencia: 3, rumoreable: false,
                 victima: { alegria: 3, confianza: 2 } },
    trato:     { nombre: 'trato', gravedad: 0.3, valencia: 0, rumoreable: false },
    ayuda:     { nombre: 'ayuda', gravedad: 0.35, valencia: 20,
                 victima: { alegria: 10, confianza: 8, tristeza: -5 }, testigo: { confianza: 3 } },
    favor:     { nombre: 'gran favor', gravedad: 0.7, valencia: 40,
                 victima: { alegria: 20, confianza: 15, tristeza: -10, miedo: -5 }, testigo: { confianza: 6 } },
    regalo:    { nombre: 'regalo', gravedad: 0.4, valencia: 25,
                 victima: { alegria: 15, confianza: 6 } },
    elogio:    { nombre: 'elogio', gravedad: 0.3, valencia: 0, valenciaObjetivo: 15,
                 victima: { alegria: 8 } },
    desaire:   { nombre: 'desaire', gravedad: 0.2, valencia: -10,
                 victima: { rabia: 8, alegria: -5, confianza: -4 } },
    acusacion: { nombre: 'acusación', gravedad: 0.4, valencia: 0, valenciaObjetivo: -15,
                 victima: { rabia: 20, miedo: 10 } },
    amenaza:   { nombre: 'amenaza', gravedad: 0.45, valencia: -25,
                 victima: { miedo: 25, rabia: 10, confianza: -15 }, testigo: { miedo: 8, confianza: -4 } },
    robo:      { nombre: 'robo', gravedad: 0.5, valencia: -30,
                 victima: { rabia: 25, tristeza: 10, confianza: -20 }, testigo: { rabia: 6, confianza: -5 } },
    agresion:  { nombre: 'agresión', gravedad: 0.8, valencia: -55,
                 victima: { miedo: 35, rabia: 30, confianza: -35 }, testigo: { miedo: 20, rabia: 12, confianza: -12 } },
    asesinato: { nombre: 'asesinato', gravedad: 1, valencia: -90,
                 testigo: { miedo: 40, tristeza: 25, rabia: 15, confianza: -30 } },
    muerte:    { nombre: 'muerte', gravedad: 0.9, valencia: 0,
                 testigo: { tristeza: 25 } },
    /* FASE 3B: lo que se hacen los personajes entre ellos (datos-vida.js).
       Las consecuencias de los mini eventos ya ajustan relaciones: por eso
       aquí las valencias son moderadas. */
    cortejo:        { nombre: 'cortejo', gravedad: 0.25, valencia: 5,
                      victima: { alegria: 8 } },
    reconciliacion: { nombre: 'reconciliación', gravedad: 0.3, valencia: 10,
                      victima: { alegria: 8, rabia: -10 }, testigo: { alegria: 3 } },
    deuda:          { nombre: 'deuda sin pagar', gravedad: 0.3, valencia: -12,
                      victima: { rabia: 10, tristeza: 5 } },
    traicion:       { nombre: 'traición', gravedad: 0.6, valencia: -30,
                      victima: { rabia: 20, tristeza: 20, confianza: -20 }, testigo: { confianza: -5 } },
    chantaje:       { nombre: 'chantaje', gravedad: 0.55, valencia: -30,
                      victima: { miedo: 20, rabia: 15, confianza: -20 }, testigo: { miedo: 5 } },
    soborno:        { nombre: 'soborno', gravedad: 0.45, valencia: -8,
                      testigo: { rabia: 5, confianza: -5 } },
    encarcelamiento:{ nombre: 'encarcelamiento', gravedad: 0.7, valencia: -8,
                      victima: { rabia: 20, tristeza: 15, miedo: 10 }, testigo: { miedo: 5 } },
    huida:          { nombre: 'huida', gravedad: 0.5, valencia: 0,
                      testigo: { tristeza: 8, miedo: 5 } },
    nombramiento:   { nombre: 'nombramiento', gravedad: 0.5, valencia: 0,
                      testigo: { alegria: 3 } },
    /* FASE 4 */
    allanamiento:   { nombre: 'allanamiento', gravedad: 0.45, valencia: -25,
                      victima: { miedo: 20, rabia: 20, confianza: -20 }, testigo: { confianza: -6 } },
    envenenamiento: { nombre: 'envenenamiento', gravedad: 0.9, valencia: -70,
                      victima: { miedo: 40, rabia: 30, confianza: -40 }, testigo: { miedo: 25, confianza: -15 } },
  };

  /* Al exagerar un rumor, el suceso "sube" de tipo */
  const ESCALADA = { desaire: 'amenaza', amenaza: 'agresion', ayuda: 'favor', regalo: 'favor' };

  /* -------------------------------------------------------------------
   * FRASES para contar un recuerdo. {A} = autor, {O} = objetivo.
   *   el   → tercera persona (siempre debe existir)
   *   tu   → el autor es el jugador ("le robaste a Bartolo")
   *   tuMe → el autor es el jugador y el objetivo quien habla
   *   te   → el objetivo es el jugador
   *   me   → el objetivo es quien habla
   * ------------------------------------------------------------------- */
  const FRASES = {
    saludo:    { el: '{A} saludó a {O}', tu: 'saludaste a {O}', tuMe: 'me saludaste' },
    trato:     { el: '{A} tuvo tratos con {O}', tu: 'tuviste tratos con {O}', tuMe: 'tuvimos nuestros tratos' },
    ayuda:     { el: '{A} ayudó a {O}', tu: 'ayudaste a {O}', tuMe: 'me ayudaste', te: '{A} te ayudó', me: '{A} me ayudó' },
    favor:     { el: '{A} le hizo un gran favor a {O}', tu: 'le hiciste un gran favor a {O}', tuMe: 'me hiciste un gran favor',
                 te: '{A} te hizo un gran favor', me: '{A} me hizo un gran favor' },
    regalo:    { el: '{A} le dio algo a {O}', tu: 'le diste algo a {O}', tuMe: 'me diste algo', te: '{A} te dio algo', me: '{A} me dio algo' },
    elogio:    { el: '{A} habló maravillas de {O}', tu: 'hablaste maravillas de {O}', tuMe: 'hablaste bien de mí',
                 te: '{A} habla maravillas de ti', me: '{A} habló bien de mí' },
    desaire:   { el: '{A} ofendió a {O}', tu: 'ofendiste a {O}', tuMe: 'me ofendiste', te: '{A} te ofendió', me: '{A} me ofendió' },
    acusacion: { el: '{A} acusó a {O} delante de todos', tu: 'acusaste a {O} delante de todos', tuMe: 'me acusaste delante de todos',
                 te: '{A} te acusó delante de todos', me: '{A} me acusó delante de todos' },
    amenaza:   { el: '{A} amenazó a {O}', tu: 'amenazaste a {O}', tuMe: 'me amenazaste', te: '{A} te amenazó', me: '{A} me amenazó' },
    robo:      { el: '{A} le robó a {O}', tu: 'le robaste a {O}', tuMe: 'me robaste', te: '{A} te robó', me: '{A} me robó' },
    agresion:  { el: '{A} atacó a {O}', tu: 'atacaste a {O}', tuMe: 'me atacaste', te: '{A} te atacó', me: '{A} me atacó' },
    asesinato: { el: '{A} mató a {O}', tu: 'mataste a {O}', te: '{A} quiso matarte' },
    muerte:    { el: '{O} murió' },
    cortejo:   { el: '{A} cortejó a {O}', tu: 'cortejaste a {O}', tuMe: 'me cortejaste', te: '{A} te cortejó', me: '{A} me cortejó' },
    reconciliacion: { el: '{A} hizo las paces con {O}', tu: 'hiciste las paces con {O}', tuMe: 'hicimos las paces',
                      te: '{A} hizo las paces contigo', me: '{A} hizo las paces conmigo' },
    deuda:     { el: '{A} no le pagó lo que le debía a {O}', tu: 'no le pagaste a {O} lo que le debías', tuMe: 'no me pagaste lo que me debías',
                 te: '{A} no te pagó lo que te debía', me: '{A} no me pagó lo que me debía' },
    traicion:  { el: '{A} traicionó a {O}', tu: 'traicionaste a {O}', tuMe: 'me traicionaste', te: '{A} te traicionó', me: '{A} me traicionó' },
    chantaje:  { el: '{A} chantajeó a {O}', tu: 'chantajeaste a {O}', tuMe: 'me chantajeaste', te: '{A} te chantajeó', me: '{A} me chantajeó' },
    soborno:   { el: '{A} intentó sobornar a {O}', tu: 'intentaste sobornar a {O}', tuMe: 'intentaste sobornarme',
                 te: '{A} intentó sobornarte', me: '{A} intentó sobornarme' },
    encarcelamiento: { el: '{A} hizo encerrar a {O}', tu: 'hiciste encerrar a {O}', tuMe: 'me hiciste encerrar',
                       te: '{A} te hizo encerrar', me: '{A} me hizo encerrar' },
    huida:     { el: '{O} huyó del bosque', me: 'tuve que huir' },
    nombramiento: { el: '{O} ocupó un cargo' },
    allanamiento: { el: '{A} anduvo en las cosas de {O}', tu: 'anduviste en las cosas de {O}', tuMe: 'anduviste en mis cosas',
                    te: '{A} anduvo en tus cosas', me: '{A} anduvo en mis cosas' },
    envenenamiento: { el: '{A} quiso envenenar a {O}', tu: 'quisiste envenenar a {O}', tuMe: 'quisiste envenenarme',
                      te: '{A} quiso envenenarte', me: '{A} quiso envenenarme' },
  };

  /* ---------- Configuración externa (main.js) ---------- */
  const config = {
    posicionJugador: null,   // () => { x, y }: para saber si el jugador oye una charla
    ajustarPosicion: null,   // (x, y) => { x, y }: lleva una posición a suelo transitable
  };
  function configurar(c) { Object.assign(config, c); }

  /* ---------- Ganchos de la FASE 3B ---------- */
  const comportamientos = [];
  /**
   * FASE 3B: registra una función de comportamiento. En cada momento del
   * día se llamará como fn(id, info) por cada personaje vivo y libre;
   * info = { dia, momento, estado, definicion }. Podrá usar moverA(),
   * registrar(), transmitir()… para que el personaje actúe por su cuenta.
   * En la fase 3A no se registra ninguna: los personajes no se mueven solos.
   */
  function alDecidir(fn) { if (typeof fn === 'function') comportamientos.push(fn); }

  /* ---------- Ganchos de la FASE 4 (justicia.js) ---------- */
  const oyentesSuceso = [];
  const oyentesEstado = [];
  const alRegistrar = (fn) => oyentesSuceso.push(fn);        // fn(suceso, quienes, datos)
  const alCambiarEstado = (fn) => oyentesEstado.push(fn);    // fn(id, antes, nuevo)

  /* ---------- Utilidades ---------- */
  const IDS = DatosPersonajes.LISTA.map((d) => d.id);
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const lim100 = (v) => Util.limitar(Math.round(v), -100, 100);
  const lim01 = (v) => Util.limitar(v, 0, 1);
  const r1 = (v) => Math.round(v * 10) / 10;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const esMomento = (m) => esObjeto(m) && Number.isFinite(m.dia) && typeof m.momento === 'string';
  const partida = () => Estado.partida;
  const ahora = () => ({ dia: partida().dia, momento: partida().momento });

  function cumpleRango(v, r) {
    if (r.min != null && v < r.min) return false;
    if (r.max != null && v > r.max) return false;
    return true;
  }

  function capitalizar(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }

  /* =================================================================
   * CONSULTAS BÁSICAS
   * ================================================================= */
  const definicion = (id) => DatosPersonajes.porId(id);
  const etapa = (id) => (definicion(id) && definicion(id).etapa) || 'adulto';
  const esNino = (id) => etapa(id) === 'nino';

  /** Estado guardado de un personaje (null si no existe o no hay partida). */
  function estado(id) {
    const p = partida();
    if (!p || !p.personajes || !definicion(id)) return null;
    return p.personajes[id] || null;
  }

  function nombre(id) {
    if (id === 'jugador') return Estado.perfil ? Estado.perfil.nombre : 'el viajero';
    if (!id || id === 'desconocido') return 'alguien';
    const d = definicion(id);
    return d ? d.nombre : Estado.nombrePersonaje(id);
  }

  function nombreEspecie(id) {
    const d = definicion(id);
    if (!d) return '';
    if (d.especieNombre) return d.especieNombre;
    const e = DatosPersonajes.ESPECIES[d.especie] || Perfiles.obtenerEspecie(d.especie);
    return e.nombre.toLowerCase();
  }

  function nombreEstado(est, genero = 'm') {
    const e = ESTADOS[est];
    return e ? e[genero === 'f' ? 'f' : 'm'] : est;
  }

  /** "Bartolo ha muerto", "Grisela está en prisión"… */
  function fraseEstado(id) {
    const st = estado(id), d = definicion(id);
    if (!st) return `${nombre(id)} no está`;
    return `${nombre(id)} ${ESTADOS[st.estado].frase.replace('{o}', d.genero === 'f' ? 'a' : 'o')}`;
  }

  function relacion(a, b) {
    if (a === b) return 100;
    const st = estado(a);
    return st ? (st.relaciones[b] || 0) : 0;
  }

  /** Valor numérico para pesos y tiradas: 'opinion', una emoción o un rasgo (0-1). */
  function valorDe(id, clave) {
    const st = estado(id);
    if (!st) return 0;
    if (clave === 'opinion') return st.opinion;
    if (clave in st.emociones) return st.emociones[clave];
    if (clave in st.personalidad) return st.personalidad[clave];
    return 0;
  }

  /** ¿Puede formarse recuerdos? (los muertos y desaparecidos, no) */
  function puedeRecordar(id) {
    const st = estado(id);
    return !!st && st.estado !== 'muerto' && st.estado !== 'desaparecido';
  }

  /** Personajes vivos y libres cerca de un lugar { zona, x, y, radio }. */
  function presentes(lugar = {}) {
    const res = [];
    const conPos = Number.isFinite(lugar.x) && Number.isFinite(lugar.y);
    if (!conPos && !lugar.zona) return res;
    const radio = lugar.radio || RADIO_TESTIGO;
    for (const id of IDS) {
      const st = estado(id);
      if (!st || st.estado !== 'vivo') continue;
      const u = st.ubicacion;
      if (conPos ? Math.hypot(u.x - lugar.x, u.y - lugar.y) <= radio : u.zona === lugar.zona) res.push(id);
    }
    return res;
  }

  /** '@actor' (o '@clave' del contexto) → id real. */
  function resolver(ref, ctx = {}) {
    if (typeof ref !== 'string') return null;
    if (ref.charAt(0) === '@') return ctx[ref.slice(1)] || null;
    return ref;
  }

  const lugarDe = (ctx = {}) => ({ zona: ctx.zona || null, x: ctx.x, y: ctx.y });

  /* =================================================================
   * CREACIÓN Y NORMALIZACIÓN (guardados antiguos → valores por defecto)
   * ================================================================= */

  /** Personalidad: base de la definición ± VARIACION, sorteada con la semilla. */
  function generarPersonalidad(d, semilla) {
    // Generador propio por personaje: no consume el aleatorio de la partida
    const rng = Util.crearRNG(((semilla >>> 0) ^ Estado.hashTexto(d.id)) >>> 0);
    const res = {};
    for (const r of RASGOS) {
      const base = d.personalidad && Number.isFinite(d.personalidad[r]) ? d.personalidad[r] : 0.5;
      res[r] = Math.round(lim01(base + (rng() - 0.5) * 2 * VARIACION) * 100) / 100;
    }
    return res;
  }

  /** Emociones base según la personalidad (la definición puede fijar alguna). */
  function calcularBase(pe, d) {
    const b = {
      miedo: 10 + (1 - pe.valentia) * 35 + pe.supersticion * 10,
      rabia: 5 + pe.rencor * 25,
      tristeza: 10 + (1 - pe.sociabilidad) * 10,
      alegria: 25 + pe.sociabilidad * 35,
      confianza: 30 + pe.lealtad * 15 + pe.sociabilidad * 15 - pe.codicia * 10,
    };
    const fijas = (d && d.emocionesBase) || {};
    for (const e of EMOCIONES) {
      const v = Number.isFinite(fijas[e]) ? fijas[e] : b[e];
      b[e] = Util.limitar(Math.round(v), 0, 100);
    }
    return b;
  }

  function normalizarRecuerdo(r) {
    if (!esObjeto(r) || !TIPOS[r.tipo] || r.suceso == null) return null;
    r.intensidad = lim01(Number(r.intensidad) || 0);
    r.fiabilidad = lim01(Number.isFinite(r.fiabilidad) ? r.fiabilidad : 1);
    r.gravedad = lim01(Number.isFinite(r.gravedad) ? r.gravedad : TIPOS[r.tipo].gravedad);
    r.directo = r.directo !== false;
    if (!Array.isArray(r.cadena)) r.cadena = [];
    if (!esObjeto(r.marcas)) r.marcas = {};
    if (!Number.isFinite(r.valor)) r.valor = 0;
    return r.intensidad >= OLVIDO ? r : null;
  }

  function normalizarPersonaje(o, d, p) {
    if (!esObjeto(o)) o = {};
    const inicio = { dia: 1, momento: 'manana' };

    if (!ESTADOS[o.estado]) o.estado = 'vivo';
    if (!esMomento(o.estadoDesde)) o.estadoDesde = { ...inicio };
    o.estadoHasta = Number.isFinite(o.estadoHasta) ? o.estadoHasta : null;

    // Personalidad: lo que falte se sortea (siempre igual para la misma semilla)
    const sorteada = generarPersonalidad(d, p.semilla);
    if (!esObjeto(o.personalidad)) o.personalidad = {};
    for (const r of RASGOS) {
      o.personalidad[r] = Number.isFinite(o.personalidad[r]) ? lim01(o.personalidad[r]) : sorteada[r];
    }
    o.emocionesBase = calcularBase(o.personalidad, d);
    if (!esObjeto(o.emociones)) o.emociones = {};
    for (const e of EMOCIONES) {
      const v = o.emociones[e];
      o.emociones[e] = Number.isFinite(v) ? Util.limitar(v, 0, 100) : o.emocionesBase[e];
    }

    const u = o.ubicacion;
    if (!esObjeto(u) || !Number.isFinite(u.x) || !Number.isFinite(u.y)) {
      o.ubicacion = { zona: d.zona, x: d.x, y: d.y, desde: { ...inicio } };
    } else {
      if (typeof u.zona !== 'string') u.zona = d.zona;
      if (!esMomento(u.desde)) u.desde = { ...inicio };
    }

    if (!esObjeto(o.relaciones)) o.relaciones = {};
    for (const k of Object.keys(o.relaciones)) {
      if (!Number.isFinite(o.relaciones[k])) delete o.relaciones[k];
    }

    o.recuerdos = (Array.isArray(o.recuerdos) ? o.recuerdos : []).map(normalizarRecuerdo).filter(Boolean);
    if (!esObjeto(o.marcas)) o.marcas = {};
    if (!esObjeto(o.charla)) o.charla = {};
    if (!Array.isArray(o.charla.contados)) o.charla.contados = [];
    if (!Number.isFinite(o.opinion)) o.opinion = 0;
    return o;
  }

  /**
   * Completa partida.personajes y compañía. La llama Estado.normalizar()
   * con la partida ya activa. Es idempotente: se puede llamar siempre.
   */
  function normalizar(p) {
    if (!esObjeto(p.personajes)) p.personajes = {};
    if (!Array.isArray(p.sucesos)) p.sucesos = [];
    if (!Number.isFinite(p.contadorSucesos)) p.contadorSucesos = p.sucesos.length;
    if (!esObjeto(p.rumoresOidos)) p.rumoresOidos = {};
    if (!esObjeto(p.migraciones)) p.migraciones = {};

    // Figurantes de depuración (fase 3B) que ya no existen: fuera
    for (const id of Object.keys(p.personajes)) {
      if (!definicion(id) && id.startsWith('fig')) delete p.personajes[id];
    }
    for (const d of DatosPersonajes.LISTA) p.personajes[d.id] = normalizarPersonaje(p.personajes[d.id], d, p);
    for (const id of IDS) {
      const rel = p.personajes[id].relaciones;
      for (const k of Object.keys(rel)) if (!definicion(k) && k.startsWith('fig')) delete rel[k];
    }

    // Relaciones iniciales: lo que falte se toma de las definiciones, en ambos sentidos
    for (const d of DatosPersonajes.LISTA) {
      for (const [otro, r] of Object.entries(d.relaciones || {})) {
        if (!definicion(otro)) continue;
        const valor = lim100(typeof r === 'number' ? r : (r && r.valor) || 0);
        const a = p.personajes[d.id].relaciones, b = p.personajes[otro].relaciones;
        if (!(otro in a)) a[otro] = valor;
        if (!(d.id in b)) b[d.id] = valor;
      }
    }

    migrar(p);
    for (const id of IDS) p.personajes[id].opinion = calcularOpinion(id);
  }

  /** Guardados de la fase 2: lo que ya hiciste a los personajes provisionales pasa a su memoria. */
  function migrar(p) {
    if (p.migraciones.personajes) return;
    p.migraciones.personajes = true;
    const f = p.flags || {};
    if (f.robasteAlViajero) registrar({ tipo: 'robo', autor: 'jugador', objetivo: 'anselmo', privado: true });
    if (f.ayudasteAlViajero) registrar({ tipo: 'favor', autor: 'jugador', objetivo: 'anselmo', privado: true });
    if (f.ladronaAmiga) aplicarEfecto('grisela', { opinion: 25 });
  }

  /* =================================================================
   * OPINIÓN DEL JUGADOR
   * ================================================================= */

  /** Cuánto pesa un recuerdo en la opinión que "id" tiene del jugador. */
  function calcularValor(rec, id) {
    const T = TIPOS[rec.tipo];
    if (rec.tipo === 'trato') return Math.round(rec.valorBase || 0);
    let v = 0;
    if (rec.autor === 'jugador') {
      const base = Number.isFinite(rec.valorBase) ? rec.valorBase : T.valencia;
      if (rec.objetivo === id) v += base * 1.5;                       // me lo hizo a mí
      else if (definicion(rec.objetivo)) v += base * (0.5 + relacion(id, rec.objetivo) / 100); // según lo que aprecie a la víctima
      else v += base * 0.5;
    }
    if (rec.objetivo === 'jugador' && T.valenciaObjetivo) v += T.valenciaObjetivo;
    return Math.round(v);
  }

  /** Opinión = suma de recuerdos (por intensidad y fiabilidad) + confianza. */
  function calcularOpinion(id) {
    const st = estado(id);
    if (!st) return 0;
    let suma = 0;
    for (const r of st.recuerdos) suma += r.valor * r.intensidad * r.fiabilidad * (r.directo ? 1 : 0.7);
    return lim100(suma + (st.emociones.confianza - 50) * 0.5);
  }

  /* =================================================================
   * MEMORIA: REGISTRAR SUCESOS
   * ================================================================= */

  /** Fuerza de un recuerdo para decidir cuál se olvida antes. */
  const fuerza = (r) => r.intensidad * r.fiabilidad * (0.5 + r.gravedad);
  /** Interés de un recuerdo como rumor (lo del forastero interesa más). */
  const interes = (r) => r.gravedad * r.intensidad * r.fiabilidad *
    (r.autor === 'jugador' || r.objetivo === 'jugador' ? 1.3 : 1);

  function podar(st) {
    while (st.recuerdos.length > MAX_RECUERDOS) {
      let peor = 0;
      for (let i = 1; i < st.recuerdos.length; i++) {
        if (fuerza(st.recuerdos[i]) < fuerza(st.recuerdos[peor])) peor = i;
      }
      st.recuerdos.splice(peor, 1);
    }
  }

  const mismaVersion = (a, b) => a.tipo === b.tipo && a.autor === b.autor && a.objetivo === b.objetivo && a.zona === b.zona;

  /**
   * Mete un recuerdo en la memoria de "id" y reacciona a él.
   * Si ya conocía el suceso: la misma versión lo refuerza; una distinta
   * solo sustituye a la suya si es más fiable (lo visto nunca se sustituye).
   * @returns {boolean} true si el recuerdo es nuevo para él
   */
  function incorporar(id, rec, peso = 1) {
    const st = estado(id);
    if (!st) return false;
    rec.valor = calcularValor(rec, id);
    const previo = st.recuerdos.find((r) => r.suceso === rec.suceso);
    if (previo) {
      if (mismaVersion(previo, rec)) {
        if (!previo.directo) previo.fiabilidad = r3(Math.min(1, previo.fiabilidad + rec.fiabilidad * 0.15));
        previo.intensidad = Math.max(previo.intensidad, rec.intensidad);
        st.opinion = calcularOpinion(id);
        return false;
      }
      if (previo.directo || previo.fiabilidad >= rec.fiabilidad) return false;
      st.recuerdos.splice(st.recuerdos.indexOf(previo), 1);
    }
    st.recuerdos.push(rec);
    reaccionar(id, rec, peso);
    podar(st);
    st.opinion = calcularOpinion(id);
    return true;
  }

  /** Emociones y relaciones que despierta un recuerdo, según la personalidad. */
  function reaccionar(id, rec, peso) {
    const st = estado(id), T = TIPOS[rec.tipo], pe = st.personalidad;
    const k = peso * (rec.directo ? 1 : 0.5 * rec.fiabilidad);   // lo contado afecta menos
    const esVictima = rec.objetivo === id;
    const cambios = esVictima ? T.victima : (rec.autor === id ? null : T.testigo);
    // Afecto por la víctima: los testigos se indignan más si la aprecian
    const afecto = rec.objetivo === 'jugador' ? st.opinion / 100
      : (rec.objetivo && !esVictima ? relacion(id, rec.objetivo) / 100 : 1);

    for (const [e, n] of Object.entries(cambios || {})) {
      if (e === 'confianza' && rec.autor !== 'jugador') continue; // la confianza es hacia el jugador
      let d = n;
      if (d > 0) {
        if (e === 'miedo') d *= 1.3 - pe.valentia;
        if (e === 'rabia') d *= 0.6 + pe.rencor * 0.8;
        if (e === 'tristeza') d *= 0.7 + pe.lealtad * 0.6;
        if (e === 'alegria') d *= rec.tipo === 'regalo' ? 0.6 + pe.codicia : 0.8 + pe.sociabilidad * 0.4;
      }
      if (!esVictima && (e === 'rabia' || e === 'tristeza')) d *= Math.max(0, 0.3 + afecto);
      if (!esVictima && e === 'confianza') d *= Math.max(0, 0.5 + afecto);
      st.emociones[e] = r1(Util.limitar(st.emociones[e] + d * k, 0, 100));
    }
    // Desgracias de alguien a quien detesta: una alegría pequeña y mezquina
    if (!esVictima && afecto < -0.3 && T.valencia < -40) {
      st.emociones.alegria = r1(Util.limitar(st.emociones.alegria + 5 * k, 0, 100));
    }

    // Relación con el autor (si es otro personaje)
    if (rec.autor !== id && definicion(rec.autor) && T.valencia) {
      const factor = esVictima ? 1.5 : definicion(rec.objetivo) ? 0.5 + relacion(id, rec.objetivo) / 100 : 0.3;
      ajustarRelacion(id, rec.autor, T.valencia * 0.4 * factor * k);
    }
    // Elogios y acusaciones cambian lo que piensa del objetivo
    if (T.valenciaObjetivo && rec.objetivo !== id && definicion(rec.objetivo)) {
      ajustarRelacion(id, rec.objetivo, T.valenciaObjetivo * 0.5 * k);
    }
  }

  /**
   * Registra un suceso: crea los recuerdos de los implicados y de los
   * testigos y actualiza sus emociones y opiniones.
   * @param {object} s {
   *   tipo: 'agresion',                 clave de TIPOS
   *   autor: 'jugador' | id | 'desconocido',
   *   objetivo: id | 'jugador' | null,
   *   lugar: { zona, x, y },            dónde (para calcular los testigos)
   *   testigos: [ids],                  opcional: si falta, los presentes en el lugar
   *   privado: true,                    solo lo recuerdan autor y objetivo
   *   autorOculto: true,                (3B) nadie salvo el autor sabe quién fue:
   *                                     los demás lo recuerdan con autor 'desconocido'
   *   gravedad, valor                   opcionales (valor: para 'trato')
   * }
   * @returns {{ id, testigos: string[], recuerdan: string[] } | null}
   */
  function registrar(s) {
    const p = partida();
    if (!p || !s || !TIPOS[s.tipo]) return null;
    const T = TIPOS[s.tipo];
    const lugar = s.lugar || {};
    const valor = Number.isFinite(s.valor) ? s.valor : null;
    let gravedad = Number.isFinite(s.gravedad) ? s.gravedad : T.gravedad;
    if (s.tipo === 'trato' && valor != null && !Number.isFinite(s.gravedad)) gravedad = Math.min(1, Math.abs(valor) / 50);

    const suceso = {
      id: 's' + (++p.contadorSucesos),
      tipo: s.tipo,
      autor: s.autor || 'desconocido',
      objetivo: s.objetivo || null,
      zona: lugar.zona || null,
      dia: p.dia, momento: p.momento,
      gravedad: r3(lim01(gravedad)),
    };
    if (s.tipo !== 'trato') { // los tratos son privados y no hace falta guardarlos
      p.sucesos.push(suceso);
      if (p.sucesos.length > MAX_SUCESOS) p.sucesos.splice(0, p.sucesos.length - MAX_SUCESOS);
    }

    // Quién lo recuerda: implicados + presentes (o los testigos indicados)
    const quien = new Set();
    for (const k of [suceso.autor, suceso.objetivo]) if (puedeRecordar(k)) quien.add(k);
    if (!s.privado) {
      for (const t of (Array.isArray(s.testigos) ? s.testigos : presentes(lugar))) {
        if (puedeRecordar(t)) quien.add(t);
      }
    }

    const nocturno = p.momento === 'noche';
    for (const id of quien) {
      const participa = id === suceso.autor || id === suceso.objetivo;
      const rec = {
        suceso: suceso.id, tipo: suceso.tipo,
        autor: s.autorOculto && id !== suceso.autor ? 'desconocido' : suceso.autor, objetivo: suceso.objetivo,
        zona: suceso.zona, dia: suceso.dia, momento: suceso.momento, gravedad: suceso.gravedad,
        intensidad: s.tipo === 'trato' ? 1 : r3(Math.min(1, 0.4 + 0.6 * suceso.gravedad + (id === suceso.objetivo ? 0.2 : 0))),
        directo: true,
        fiabilidad: participa || !nocturno ? 1 : 0.8,   // de noche se ve peor
        fuente: null, cadena: [], marcas: {},
      };
      if (valor != null) rec.valorBase = valor;
      incorporar(id, rec, 1);
    }
    const lista = [...quien];
    for (const fn of oyentesSuceso) fn(suceso, lista, s);
    return {
      id: suceso.id,
      recuerdan: lista,
      testigos: lista.filter((t) => t !== suceso.autor && t !== suceso.objetivo),
    };
  }

  /* =================================================================
   * EMOCIONES Y RELACIONES
   * ================================================================= */
  function ajustarEmocion(id, emocion, n) {
    const st = estado(id);
    if (!st || !(emocion in st.emociones) || !Number.isFinite(n)) return;
    st.emociones[emocion] = r1(Util.limitar(st.emociones[emocion] + n, 0, 100));
    if (emocion === 'confianza') st.opinion = calcularOpinion(id);
  }

  function fijarEmocion(id, emocion, v) {
    const st = estado(id);
    if (!st || !(emocion in st.emociones)) return false;
    st.emociones[emocion] = Util.limitar(Number(v) || 0, 0, 100);
    st.opinion = calcularOpinion(id);
    return true;
  }

  function ajustarRelacion(a, b, n) {
    const st = estado(a);
    if (!st || !definicion(b) || a === b || !Number.isFinite(n)) return;
    st.relaciones[b] = lim100((st.relaciones[b] || 0) + n);
  }

  /**
   * Hacia dónde tienden las emociones ahora: la base, pero los recuerdos
   * dolorosos que siguen vivos mantienen la rabia (rencor) y el miedo
   * (violencia sufrida o vista) por encima mientras no se olviden.
   */
  function objetivoEmociones(st) {
    const pe = st.personalidad;
    const obj = Object.assign({}, st.emocionesBase);
    let resentimiento = 0, susto = 0;
    for (const r of st.recuerdos) {
      const peso = r.intensidad * r.fiabilidad * (r.directo ? 1 : 0.6);
      if (r.valor < 0) resentimiento += -r.valor * peso;
      if (r.tipo === 'agresion' || r.tipo === 'asesinato' || r.tipo === 'amenaza') susto += r.gravedad * 30 * peso;
    }
    obj.rabia = Math.min(100, obj.rabia + Math.min(45, resentimiento * 0.5 * (0.5 + pe.rencor)));
    obj.miedo = Math.min(100, obj.miedo + Math.min(35, susto * (1.3 - pe.valentia)));
    return obj;
  }

  /** Cada momento del día las emociones se acercan a su objetivo (ritmo según personalidad). */
  function acercarEmociones(st) {
    const pe = st.personalidad, b = objetivoEmociones(st);
    const ritmo = {
      miedo: 0.12 * (0.6 + pe.valentia * 0.8),      // los valientes se reponen antes
      rabia: 0.10 * (1.3 - pe.rencor),              // los rencorosos tardan en calmarse
      tristeza: 0.06 * (0.7 + pe.sociabilidad * 0.6),
      alegria: 0.10,
      confianza: 0.025 * (1.2 - pe.rencor * 0.5),   // la confianza cambia despacio
    };
    for (const e of EMOCIONES) st.emociones[e] = r1(st.emociones[e] + (b[e] - st.emociones[e]) * ritmo[e]);
  }

  /** Vida media de un recuerdo en días: lo grave dura mucho; el rencor alarga lo malo. */
  function vidaMedia(r, pe) {
    const base = 1.5 + 50 * r.gravedad * r.gravedad;
    const malo = r.valor < 0 || (TIPOS[r.tipo].valencia < 0);
    return base * (malo ? 1 + pe.rencor : 1 + pe.lealtad * 0.5);
  }

  function envejecerRecuerdos(st) {
    for (let i = st.recuerdos.length - 1; i >= 0; i--) {
      const r = st.recuerdos[i];
      r.intensidad = r3(r.intensidad * Math.pow(0.5, 1 / (3 * vidaMedia(r, st.personalidad))));
      if (r.intensidad < OLVIDO) st.recuerdos.splice(i, 1);
    }
  }

  /* =================================================================
   * ESTADO VITAL Y UBICACIÓN
   * ================================================================= */

  /** Cambia la ubicación (punto de enganche de la fase 3B para moverse). */
  function moverA(id, { zona, x, y }) {
    const st = estado(id);
    if (!st || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const pos = config.ajustarPosicion ? config.ajustarPosicion(x, y) : { x, y };
    st.ubicacion = { zona: zona || st.ubicacion.zona, x: Math.round(pos.x), y: Math.round(pos.y), desde: ahora() };
  }

  function volverACasa(id) {
    const d = definicion(id);
    if (d) moverA(id, { zona: d.zona, x: d.x, y: d.y });
  }

  /**
   * Cambia el estado vital.
   * @param {object} opciones { dias: n (se recupera / sale pasado ese tiempo), x, y, zona }
   */
  function cambiarEstado(id, nuevo, opciones = {}) {
    const st = estado(id);
    if (!st || !ESTADOS[nuevo]) return false;
    // Regla general: los niños no pueden morir, ser heridos ni encarcelados
    if (esNino(id) && (nuevo === 'muerto' || nuevo === 'herido' || nuevo === 'encarcelado')) return false;
    const antes = st.estado;
    st.estado = nuevo;
    st.estadoDesde = ahora();
    st.estadoHasta = Number.isFinite(opciones.dias) && opciones.dias > 0 ? partida().dia + opciones.dias : null;
    if (Number.isFinite(opciones.x) && Number.isFinite(opciones.y)) moverA(id, opciones);
    else if (nuevo === 'vivo' && antes !== 'vivo' && antes !== 'muerto') volverACasa(id);
    if (antes !== nuevo) {
      for (const fn of oyentesEstado) fn(id, antes, nuevo);
      reaccionFamiliarNinos(id, nuevo);
    }
    return antes !== nuevo;
  }

  /** Los niños sienten el golpe si hieren, encierran o matan a alguien de su familia. */
  function reaccionFamiliarNinos(victimaId, nuevo) {
    if (nuevo !== 'muerto' && nuevo !== 'herido' && nuevo !== 'encarcelado' && nuevo !== 'huido') return;
    const dv = definicion(victimaId);
    if (!dv) return;
    for (const ninoId of IDS) {
      if (!esNino(ninoId) || ninoId === victimaId) continue;
      const sn = estado(ninoId);
      if (!sn || sn.estado === 'muerto') continue;
      const dn = definicion(ninoId);
      const r = (dn && dn.relaciones && dn.relaciones[victimaId]) || (dv.relaciones && dv.relaciones[ninoId]);
      if (!r || r.vinculo !== 'familia') continue;
      ajustarEmocion(ninoId, 'miedo', nuevo === 'muerto' ? 35 : 22);
      ajustarEmocion(ninoId, 'tristeza', nuevo === 'muerto' ? 45 : 25);
      // ¿Se queda huérfano? (sin ningún adulto/anciano de su familia vivo)
      if (nuevo === 'muerto' && !sn.marcas.huerfano) {
        const tieneMayorVivo = IDS.some((o) => {
          if (o === ninoId || esNino(o)) return false;
          const so = estado(o);
          if (!so || so.estado === 'muerto') return false;
          const do_ = definicion(o);
          const rel = (dn && dn.relaciones && dn.relaciones[o]) || (do_ && do_.relaciones && do_.relaciones[ninoId]);
          return rel && rel.vinculo === 'familia';
        });
        if (!tieneMayorVivo) {
          sn.marcas.huerfano = true;
          ajustarEmocion(ninoId, 'tristeza', 25);
          ajustarEmocion(ninoId, 'miedo', 20);
        }
      }
    }
  }

  /** Muerte: deja el cuerpo donde estaba (o en lugar) y los testigos lo recuerdan. */
  function matar(id, { autor = 'desconocido', lugar = null, privado = false } = {}) {
    if (esNino(id)) return null;
    const st = estado(id);
    if (!st || st.estado === 'muerto') return null;
    const u = st.ubicacion;
    const sitio = lugar && Number.isFinite(lugar.x) ? lugar : { zona: u.zona, x: u.x, y: u.y };
    cambiarEstado(id, 'muerto', { x: sitio.x, y: sitio.y, zona: sitio.zona || u.zona });
    return registrar({ tipo: autor && autor !== 'desconocido' ? 'asesinato' : 'muerte', autor, objetivo: id, lugar: sitio, privado });
  }

  /** Herida: el personaje desaparece de su sitio unos días. Con autor, cuenta como agresión. */
  function herir(id, dias = 3, { autor = null, lugar = null } = {}) {
    if (esNino(id)) return null;
    const st = estado(id);
    if (!st || st.estado === 'muerto') return null;
    const u = st.ubicacion;
    cambiarEstado(id, 'herido', { dias });
    if (!autor) return { id: null, testigos: [], recuerdan: [] };
    return registrar({ tipo: 'agresion', autor, objetivo: id, lugar: lugar || { zona: u.zona, x: u.x, y: u.y } });
  }

  /* =================================================================
   * RUMORES
   * ================================================================= */

  /** Qué recuerdo le cuenta "de" a "a": interesante, nuevo para él y que no le delate. */
  function elegirParaContar(de, a) {
    const sd = estado(de), sa = estado(a);
    const conocidos = new Set(sa.recuerdos.map((r) => r.suceso));
    const candidatos = sd.recuerdos.filter((r) =>
      TIPOS[r.tipo].rumoreable !== false &&
      !conocidos.has(r.suceso) &&
      !(r.autor === de && TIPOS[r.tipo].valencia < 0) &&   // nadie va contando sus fechorías
      interes(r) >= INTERES_MINIMO);
    return Estado.elegirPonderado(candidatos, interes);
  }

  function exagerar(rec) {
    const sube = ESCALADA[rec.tipo];
    if (sube) rec.tipo = sube;
    rec.gravedad = r3(Math.min(1, Math.max(rec.gravedad * 1.2, TIPOS[rec.tipo].gravedad)));
    rec.intensidad = r3(Math.min(1, rec.intensidad * 1.25));
    rec.exagerado = (rec.exagerado || 0) + 1;
  }

  /** Cambia un detalle del rumor: el lugar, el culpable o la víctima. */
  function cambiarDetalle(rec) {
    const r = Estado.aleatorio();
    const elegir = (lista) => lista[Math.floor(Estado.aleatorio() * lista.length)];
    if (r < 0.5 || rec.tipo === 'muerte' || !rec.objetivo) {
      const zonas = Object.keys(DatosPersonajes.ZONAS).filter((z) => z !== rec.zona);
      if (!zonas.length) return null;
      rec.zona = elegir(zonas);
      return 'lugar';
    }
    if (r < 0.8) {
      const otros = IDS.concat('jugador').filter((k) => k !== rec.autor && k !== rec.objetivo);
      rec.autor = elegir(otros);
      return 'autor';
    }
    const otros = IDS.filter((k) => k !== rec.autor && k !== rec.objetivo);
    if (!otros.length) return null;
    rec.objetivo = elegir(otros);
    return 'objetivo';
  }

  /**
   * "de" le cuenta un recuerdo a "a". El rumor pierde fiabilidad y puede
   * exagerarse o cambiar un detalle (según la personalidad de quien lo cuenta).
   * @param {object} opciones { suceso: 's12' } para forzar un recuerdo concreto
   * @returns {{ de, a, recuerdo, nuevo, deformaciones } | null}
   */
  function transmitir(de, a, opciones = {}) {
    const sd = estado(de), sa = estado(a);
    if (!sd || !sa || de === a || !puedeRecordar(a)) return null;
    const original = opciones.suceso
      ? sd.recuerdos.find((r) => r.suceso === opciones.suceso)
      : elegirParaContar(de, a);
    if (!original) return null;

    const rec = Object.assign({}, original, {
      directo: false,
      fuente: de,
      cadena: original.cadena.concat(de),
      marcas: {},
      oido: partida().dia,
    });
    // Se cree más lo que cuenta alguien a quien aprecia (y el supersticioso, casi todo)
    const credito = Util.limitar(0.5 + relacion(a, de) / 250, 0.1, 0.9);
    rec.fiabilidad = r3(lim01(original.fiabilidad * (0.6 + 0.35 * credito) + sa.personalidad.supersticion * 0.03));
    rec.intensidad = r3(Math.max(0.2, original.intensidad * 0.75));

    const pe = sd.personalidad, deformaciones = [];
    if (Estado.aleatorio() < 0.08 + 0.2 * pe.supersticion + 0.1 * pe.sociabilidad) {
      exagerar(rec);
      deformaciones.push('exagera');
    }
    if (Estado.aleatorio() < 0.05 + 0.25 * (1 - original.fiabilidad)) {
      const d = cambiarDetalle(rec);
      if (d) deformaciones.push('cambia ' + d);
    }
    const nuevo = incorporar(a, rec, 1);
    return { de, a, recuerdo: rec, nuevo, deformaciones };
  }

  /** Personajes vivos y libres a menos de RADIO_CHARLA (rejilla espacial: escala bien). */
  function construirRejilla(libres) {
    const rejilla = new Map();
    for (const id of libres) {
      const u = estado(id).ubicacion;
      const k = Math.floor(u.x / RADIO_CHARLA) + ',' + Math.floor(u.y / RADIO_CHARLA);
      if (!rejilla.has(k)) rejilla.set(k, []);
      rejilla.get(k).push(id);
    }
    return rejilla;
  }

  function vecinosDe(id, rejilla) {
    const u = estado(id).ubicacion;
    const cx = Math.floor(u.x / RADIO_CHARLA), cy = Math.floor(u.y / RADIO_CHARLA);
    const res = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const otro of rejilla.get((cx + dx) + ',' + (cy + dy)) || []) {
          if (otro === id) continue;
          const v = estado(otro).ubicacion;
          if (Math.hypot(v.x - u.x, v.y - u.y) <= RADIO_CHARLA) res.push(otro);
        }
      }
    }
    return res;
  }

  /** En cada momento del día, quienes coinciden pueden contarse rumores. */
  function propagarRumores() {
    const libres = IDS.filter((id) => { const st = estado(id); return st && st.estado === 'vivo'; });
    if (libres.length < 2) return;
    const rejilla = construirRejilla(libres);
    for (const a of libres) {
      const pe = estado(a).personalidad;
      if (Estado.aleatorio() >= 0.08 + 0.3 * pe.sociabilidad) continue;   // los sociables hablan más
      const vecinos = vecinosDe(a, rejilla).filter((b) => relacion(a, b) > -40); // con los enemigos, no
      if (!vecinos.length) continue;
      const b = Estado.elegirPonderado(vecinos,
        (o) => 1 + Math.max(0, relacion(a, o)) / 50 + estado(o).personalidad.curiosidad);
      const r = b && transmitir(a, b);
      if (r && r.nuevo) quizaLoOye(r);
    }
  }

  /* ---------- El jugador se entera de rumores ---------- */
  const claveVersion = (r) => `${r.suceso}|${r.tipo}|${r.autor}|${r.objetivo}|${r.zona}`;

  /** Apunta un rumor en el diario si el jugador no conocía ESA versión. */
  function apuntarRumor(rec, titulo, texto) {
    const p = partida();
    const k = claveVersion(rec);
    if (p.rumoresOidos[k]) return false;
    p.rumoresOidos[k] = p.dia;
    const claves = Object.keys(p.rumoresOidos);
    if (claves.length > MAX_OIDOS) delete p.rumoresOidos[claves[0]];
    Estado.registrar({ tipo: 'rumor', titulo, texto });
    return true;
  }

  /** Si el jugador está cerca de dos personajes que charlan, puede oírles. */
  function quizaLoOye(r) {
    if (!config.posicionJugador) return;
    const j = config.posicionJugador();
    const cerca = [r.de, r.a].some((id) => {
      const u = estado(id).ubicacion;
      return Math.hypot(u.x - j.x, u.y - j.y) <= RADIO_ESCUCHA;
    });
    if (!cerca || Estado.aleatorio() >= 0.7) return;
    apuntarRumor(r.recuerdo, `Oyes a ${nombre(r.de)} hablar con ${nombre(r.a)}`,
      `«…y dicen que ${describir(r.recuerdo, { hablante: r.de })}…»`);
  }

  /** Al empezar el día: los rumores sobre ti que ya conoce medio bosque llegan a tus oídos. */
  function alEmpezarDia() {
    const cuenta = new Map();
    for (const id of IDS) {
      const st = estado(id);
      if (!st || st.estado === 'muerto') continue;
      for (const r of st.recuerdos) {
        if (TIPOS[r.tipo].rumoreable === false) continue;
        if (r.autor !== 'jugador' && r.objetivo !== 'jugador') continue;
        const k = claveVersion(r);
        const e = cuenta.get(k) || { n: 0, rec: r };
        e.n++;
        cuenta.set(k, e);
      }
    }
    let anotados = 0;
    for (const e of [...cuenta.values()].sort((a, b) => b.n - a.n)) {
      if (e.n < 3 || anotados >= 2) break;
      if (apuntarRumor(e.rec, 'Corre la voz', `Se comenta por ahí que ${describir(e.rec)}. Lo saben al menos ${e.n} vecinos.`)) anotados++;
    }
  }

  /** Recuerdo que un personaje te contaría si le preguntas (o null). */
  function rumorParaJugador(id) {
    const st = estado(id);
    if (!st) return null;
    const contados = new Set(st.charla.contados);
    let mejor = null, mp = 0.04;
    for (const r of st.recuerdos) {
      if (TIPOS[r.tipo].rumoreable === false || contados.has(r.suceso)) continue;
      if (r.autor === id && TIPOS[r.tipo].valencia < 0) continue;
      const pts = interes(r);
      if (pts > mp) { mp = pts; mejor = r; }
    }
    return mejor;
  }

  function marcarContado(id, rec) {
    const c = estado(id).charla;
    c.contados.push(rec.suceso);
    if (c.contados.length > MAX_CONTADOS) c.contados.splice(0, c.contados.length - MAX_CONTADOS);
  }

  /* =================================================================
   * DESCRIBIR RECUERDOS CON PALABRAS
   * ================================================================= */

  /**
   * Frase que cuenta un recuerdo: "le robaste a Bartolo en el camino, ayer".
   * @param {object} opciones { hablante: id de quien lo cuenta (para "me…"), sinCuando }
   */
  function describir(rec, opciones = {}) {
    const hablante = opciones.hablante || null;
    const F = FRASES[rec.tipo] || FRASES.trato;
    const A = rec.autor, O = rec.objetivo;
    let forma = 'el';
    if (A === 'jugador' && O && O === hablante && F.tuMe) forma = 'tuMe';
    else if (A === 'jugador' && F.tu) forma = 'tu';
    else if (O === 'jugador' && F.te) forma = 'te';
    else if (O && O === hablante && F.me) forma = 'me';
    let texto = F[forma].replace('{A}', nombre(A)).replace('{O}', nombre(O));
    if (rec.zona && DatosPersonajes.ZONAS[rec.zona]) texto += ' en ' + DatosPersonajes.ZONAS[rec.zona];
    if (!opciones.sinCuando && partida()) {
      const n = partida().dia - rec.dia;
      if (n === 1) texto += ', ayer';
      else if (n > 1) texto += `, hace ${n} días`;
    }
    return texto;
  }

  /* =================================================================
   * CONSULTAS PARA EVENTOS Y CONVERSACIONES
   * ================================================================= */

  /** El recuerdo más interesante que cumpla el filtro (ver "recuerda" en events.js). */
  function mejorRecuerdo(st, f = {}) {
    let mejor = null, mp = -1;
    for (const r of st.recuerdos) {
      if (f.tipos && !f.tipos.includes(r.tipo)) continue;
      if (f.tipo && r.tipo !== f.tipo) continue;
      if (f.autor && r.autor !== f.autor) continue;
      if (f.objetivo && r.objetivo !== f.objetivo) continue;
      if (f.directo !== undefined && r.directo !== f.directo) continue;
      if (f.minIntensidad && r.intensidad < f.minIntensidad) continue;
      if (f.minFiabilidad && r.fiabilidad < f.minFiabilidad) continue;
      if (f.sinMarca && r.marcas[f.sinMarca]) continue;
      const pts = interes(r) + 0.001;
      if (pts > mp) { mp = pts; mejor = r; }
    }
    return mejor;
  }

  /** El recuerdo que más pesa en su opinión de ti (signo: 1 bueno, -1 malo, 0 cualquiera). */
  function recuerdoDestacado(id, signo = 0, minimo = 0) {
    const st = estado(id);
    if (!st) return null;
    let mejor = null, mp = minimo;
    for (const r of st.recuerdos) {
      if (!r.valor || r.tipo === 'trato' || r.tipo === 'saludo') continue;
      if (signo && Math.sign(r.valor) !== signo) continue;
      const pts = Math.abs(r.valor) * r.intensidad * r.fiabilidad;
      if (pts > mp) { mp = pts; mejor = r; }
    }
    return mejor;
  }

  /** ¿La versión que recuerda difiere de lo que pasó de verdad? */
  function esFalso(rec) {
    const s = partida().sucesos.find((x) => x.id === rec.suceso);
    return !!s && (s.tipo !== rec.tipo || s.autor !== rec.autor || s.objetivo !== rec.objetivo);
  }

  /**
   * Busca el personaje que protagoniza un evento (ver "actor" en events.js).
   * Es determinista (no gasta tiradas): elige al que mejor encaja.
   * @returns {object|null} campos para el contexto del evento
   */
  function buscarActor(criterio, ctx = {}) {
    const crit = typeof criterio === 'string' ? { ids: [criterio] } : (criterio || {});
    const estados = crit.estados || ['vivo'];
    let mejor = null;
    for (const id of crit.ids || IDS) {
      const st = estado(id);
      if (!st || !estados.includes(st.estado)) continue;
      if (crit.cercaDe && !presentes(lugarDe(ctx)).includes(id)) continue;
      if (crit.opinion && !cumpleRango(st.opinion, crit.opinion)) continue;
      if (crit.emociones && Object.entries(crit.emociones).some(([e, r]) => !cumpleRango(st.emociones[e] || 0, r))) continue;
      if (crit.sinMarcas && crit.sinMarcas.some((m) => st.marcas[m])) continue;
      if (crit.conMarcas && !crit.conMarcas.every((m) => st.marcas[m])) continue;

      let rec = null, puntos = 0;
      if (crit.recuerda) {
        rec = mejorRecuerdo(st, crit.recuerda);
        if (!rec) continue;
        puntos = interes(rec);
      } else {
        rec = recuerdoDestacado(id, crit.orden === 'odio' ? -1 : crit.orden === 'aprecio' ? 1 : 0);
      }
      if (crit.orden === 'odio') puntos = -st.opinion;
      else if (crit.orden === 'aprecio') puntos = st.opinion;
      if (!mejor || puntos > mejor.puntos) mejor = { id, rec, puntos };
    }
    if (!mejor) return null;
    const r = mejor.rec;
    return {
      actor: mejor.id,
      recuerdoId: r ? r.suceso : null,
      recuerdoTexto: r ? describir(r, { hablante: mejor.id })
        : (crit.orden === 'aprecio' ? 'te has portado bien' : 'ya sabes lo que hiciste'),
      fuente: r && r.fuente ? nombre(r.fuente) : 'Alguien',
      fuenteId: r && r.fuente ? r.fuente : null,
      recuerdoFalso: r ? esFalso(r) : false,
    };
  }

  /**
   * Condición sobre un personaje (clave "personajes" en events.js).
   * @returns {string[]} motivos por los que NO se cumple (vacío = se cumple)
   */
  function evaluarCondicion(ref, c, ctx = {}) {
    const id = resolver(ref, ctx);
    const st = id && estado(id);
    if (!st) return ['No hay nadie a quien acudir'];
    const n = nombre(id);
    const m = [];
    if (c.estados && !c.estados.includes(st.estado)) m.push(fraseEstado(id));
    if (c.opinion && !cumpleRango(st.opinion, c.opinion)) {
      m.push(c.opinion.min != null && st.opinion < c.opinion.min ? `${n} no te aprecia lo bastante` : `${n} te tiene demasiado aprecio`);
    }
    for (const [e, r] of Object.entries(c.emociones || {})) {
      if (!cumpleRango(st.emociones[e] || 0, r)) { m.push(`Depende del ánimo de ${n}`); break; }
    }
    for (const [o, r] of Object.entries(c.relaciones || {})) {
      if (!cumpleRango(relacion(id, o), r)) m.push(`Depende de lo que ${n} piense de ${nombre(o)}`);
    }
    if (c.recuerda && !mejorRecuerdo(st, c.recuerda)) m.push(`${n} no sabe nada de eso`);
    for (const [k, v] of Object.entries(c.marcas || {})) {
      if (!!st.marcas[k] !== !!v) m.push(v ? 'Algo no ha ocurrido todavía' : 'Ya no es posible');
    }
    if (c.presente !== undefined && presentes(lugarDe(ctx)).includes(id) !== c.presente) {
      m.push(c.presente ? `${n} no está aquí` : `${n} está delante`);
    }
    return m;
  }

  /**
   * Efecto sobre un personaje (clave "personajes" de los efectos).
   * @returns {Array<{texto, signo}>} cambios visibles para el jugador
   */
  function aplicarEfecto(ref, ef, ctx = {}) {
    const id = resolver(ref, ctx);
    const st = id && estado(id);
    const cambios = [];
    if (!st || !ef) return cambios;
    const n = nombre(id);

    if (ef.opinion) {
      const antes = st.opinion;
      registrar({ tipo: 'trato', autor: 'jugador', objetivo: id, valor: ef.opinion, privado: true });
      const d = st.opinion - antes;
      if (d) cambios.push({ texto: d > 0 ? `${n} te aprecia más` : `${n} te aprecia menos`, signo: Math.sign(d) });
    }
    for (const [e, v] of Object.entries(ef.emociones || {})) ajustarEmocion(id, e, v);
    for (const [o, v] of Object.entries(ef.relaciones || {})) ajustarRelacion(id, resolver(o, ctx), v);
    for (const [k, v] of Object.entries(ef.marcas || {})) st.marcas[k] = v;

    if (ef.recuerdo && ctx.recuerdoId) {
      const r = st.recuerdos.find((x) => x.suceso === ctx.recuerdoId);
      if (r) {
        if (Number.isFinite(ef.recuerdo.fiabilidad)) r.fiabilidad = r3(Util.limitar(r.fiabilidad + ef.recuerdo.fiabilidad, 0.05, 1));
        if (Number.isFinite(ef.recuerdo.intensidad)) r.intensidad = r3(lim01(r.intensidad + ef.recuerdo.intensidad));
        if (ef.recuerdo.marcar) r.marcas[ef.recuerdo.marcar] = true;
        st.opinion = calcularOpinion(id);
      }
    }

    if (ef.estado && ESTADOS[ef.estado] && ef.estado !== st.estado) {
      if (ef.estado === 'muerto') {
        matar(id, { autor: resolver(ef.autor, ctx) || 'desconocido', lugar: Number.isFinite(ctx.x) ? lugarDe(ctx) : null });
      } else {
        cambiarEstado(id, ef.estado, { dias: ef.dias });
      }
      const d = definicion(id);
      cambios.push({ texto: `${n}: ${nombreEstado(ef.estado, d.genero)}`, signo: ef.estado === 'vivo' ? 1 : -1 });
    }
    return cambios;
  }

  /** Datos de la charla de hoy con el jugador (qué se ha hecho ya hoy). */
  function charlaDeHoy(id) {
    const st = estado(id);
    const c = st.charla;
    if (c.dia !== partida().dia) {
      c.dia = partida().dia;
      c.saludo = c.ayuda = c.favor = c.rumorNegado = false;
    }
    return c;
  }

  /* =================================================================
   * TICK: un momento del día
   * ================================================================= */
  function tick() {
    const p = partida();
    if (!p || !p.personajes) return;
    const amanece = p.momento === 'manana';

    for (const id of IDS) {
      const st = estado(id);
      if (!st || st.estado === 'muerto') continue;
      // Heridas que sanan, condenas que terminan
      if (amanece && st.estadoHasta != null && p.dia >= st.estadoHasta) cambiarEstado(id, 'vivo');
      acercarEmociones(st);
      envejecerRecuerdos(st);
      st.opinion = calcularOpinion(id);
    }

    propagarRumores();

    // FASE 3B: aquí decidirán qué hacer. Sin comportamientos registrados, no hacen nada.
    if (comportamientos.length) {
      for (const id of IDS) {
        const st = estado(id);
        if (!st || st.estado !== 'vivo') continue;
        const info = { dia: p.dia, momento: p.momento, estado: st, definicion: definicion(id) };
        for (const fn of comportamientos) {
          try { fn(id, info); } catch (err) { console.error(err); }
        }
      }
    }
  }

  // Estado nos avisa en cada momento del día
  Estado.alPasarMomento(tick);

  /* =================================================================
   * VISTAS (resumen final y depuración)
   * ================================================================= */
  function ficha(id) {
    const st = estado(id), d = definicion(id);
    if (!st) return null;
    return {
      id, nombre: d.nombre, especie: nombreEspecie(id), oficio: d.oficio, cargo: d.cargo || null,
      estado: st.estado, estadoDesde: st.estadoDesde, estadoHasta: st.estadoHasta,
      ubicacion: st.ubicacion, opinion: st.opinion,
      emociones: st.emociones, emocionesBase: st.emocionesBase,
      personalidad: st.personalidad, relaciones: st.relaciones, marcas: st.marcas,
      recuerdos: st.recuerdos.length,
    };
  }

  function tablaRecuerdos(id) {
    const st = estado(id);
    if (!st) return [];
    return st.recuerdos.map((r) => ({
      suceso: r.suceso,
      que: capitalizar(describir(r, { hablante: id })),
      dia: r.dia,
      visto: r.directo ? 'sí' : 'rumor',
      cadena: r.cadena.map(nombre).join(' → ') || '—',
      intensidad: r.intensidad,
      fiabilidad: r.fiabilidad,
      valor: r.valor,
      falso: esFalso(r) ? 'sí' : '',
    }));
  }

  /** Una línea por personaje para el final provisional. */
  function resumenFinal() {
    return IDS.map((id) => {
      const st = estado(id), d = definicion(id);
      const o = st.opinion;
      const trato = o >= 50 ? 'te adora' : o >= 15 ? 'te aprecia' : o <= -50 ? 'te odia' : o <= -15 ? 'desconfía de ti' : 'indiferente';
      return { nombre: `${d.nombre} (${nombreEspecie(id)} · ${d.oficio})`, valor: `${nombreEstado(st.estado, d.genero)} · ${trato} (${o})` };
    });
  }

  return {
    TIPOS,
    ESTADOS,
    EMOCIONES,
    RASGOS,
    IDS,
    configurar,
    alDecidir,
    alRegistrar,
    alCambiarEstado,
    normalizar,
    definicion,
    etapa,
    esNino,
    estado,
    nombre,
    nombreEspecie,
    nombreEstado,
    fraseEstado,
    relacion,
    valorDe,
    presentes,
    registrar,
    transmitir,
    ajustarEmocion,
    fijarEmocion,
    ajustarRelacion,
    cambiarEstado,
    moverA,
    matar,
    herir,
    describir,
    capitalizar,
    recuerdoDestacado,
    rumorParaJugador,
    marcarContado,
    apuntarRumor,
    alEmpezarDia,
    buscarActor,
    evaluarCondicion,
    aplicarEfecto,
    charlaDeHoy,
    tick,
    ficha,
    tablaRecuerdos,
    resumenFinal,
  };
})();
