'use strict';
/* =====================================================================
 * director.js — Director del mundo (fase 3B): una regla discreta que
 * lleva el ritmo del drama.
 *
 *   - Mide la TENSIÓN del mundo (0-1): ánimo general (rabia y miedo de
 *     los vivos por encima de lo normal en cada uno) mezclado con un "pulso" de conflictos recientes que se
 *     va apagando con el tiempo.
 *   - Tiene una tensión OBJETIVO que sube poco a poco hacia el último día.
 *   - Devuelve un MULTIPLICADOR por categoría (DatosVida.CATEGORIAS): si
 *     falta drama, suben conflictos, delitos y violencia y bajan los
 *     encuentros tranquilos; si sobra, al revés.
 *   - Limita las muertes: ninguna antes de diaPrimeraMuerte, un tope por
 *     día y un máximo de muertos que crece con los días.
 *   - Penaliza repetir los mismos mini eventos (que no pase siempre lo mismo).
 *   - Si el mundo lleva demasiado tiempo tranquilo, SIEMBRA un conflicto
 *     nuevo entre dos personajes (DatosVida.SEMILLAS).
 * Todos los números están en ConfigMundo.director.
 *
 * Estado guardado: partida.mundo.director = {
 *   tension, pulso, calma, historial [tensión por momento],
 *   recientes [ids de mini eventos], sembrados [{ dia, momento, semilla, a, b }]
 * }
 * ===================================================================== */

const Director = (() => {
  const C = () => ConfigMundo.director;
  const partida = () => Estado.partida;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  function estado() {
    const p = partida();
    return p && p.mundo ? p.mundo.director : null;
  }

  function normalizar(mundo) {
    const d = esObjeto(mundo.director) ? mundo.director : {};
    if (!Number.isFinite(d.tension)) d.tension = C().tensionInicial;
    if (!Number.isFinite(d.pulso)) d.pulso = 0;
    if (!Number.isFinite(d.calma)) d.calma = 0;
    if (!Array.isArray(d.historial)) d.historial = [];
    if (!Array.isArray(d.recientes)) d.recientes = [];
    if (!Array.isArray(d.sembrados)) d.sembrados = [];
    if (!Array.isArray(d.pulsoMomento)) d.pulsoMomento = [];
    mundo.director = d;
  }

  /* ---------- Progreso de la partida (0 el día 1, 1 el último día) ---------- */
  function progreso() {
    const p = partida();
    return p.diasTotales > 1 ? Util.limitar((p.dia - 1) / (p.diasTotales - 1), 0, 1) : 1;
  }

  function objetivo() {
    const c = C();
    return c.tensionInicial + (c.tensionFinal - c.tensionInicial) * Math.pow(progreso(), c.curva);
  }

  /* =================================================================
   * MULTIPLICADORES
   * ================================================================= */

  /** Multiplicador de una categoría (acciones y mini eventos). */
  function multiplicador(categoria) {
    const d = estado();
    const cat = DatosVida.CATEGORIAS[categoria];
    if (!d || !cat || !cat.signo) return 1;
    const c = C();
    return Util.limitar(1 + c.fuerza * (objetivo() - d.tension) * cat.signo, c.multMin, c.multMax);
  }

  /** Penalización por repetir un mini evento reciente. */
  function repeticion(eventoId) {
    const d = estado();
    if (!d) return 1;
    const n = d.recientes.filter((x) => x === eventoId).length;
    return Math.pow(C().penalizacionRepeticion, n);
  }

  /** Peso de los desenlaces mortales (crece con los días). */
  function letalidad() {
    const [a, b] = C().letalidad;
    return a + (b - a) * progreso();
  }

  /* =================================================================
   * MUERTES
   * ================================================================= */
  function cuentaMuertes() {
    const p = partida();
    let hoy = 0, total = 0;
    for (const id of Mente.IDS) {
      const st = Mente.estado(id);
      if (!st || st.estado !== 'muerto') continue;
      total++;
      if (st.estadoDesde.dia === p.dia) hoy++;
    }
    return { hoy, total };
  }

  function topeHoy() {
    const c = C();
    return partida().dia >= c.diaTopeFinal ? c.topeMuertesDiaFinal : c.topeMuertesDia;
  }

  function maxMuertos() {
    const [a, b] = C().proporcionMuertos;
    return Math.floor(Mente.IDS.length * (a + (b - a) * progreso()));
  }

  /** ¿Puede morir alguien ahora en un mini evento? */
  function permiteMuerte() {
    const p = partida();
    if (p.dia < C().diaPrimeraMuerte) return false;
    const m = cuentaMuertes();
    return m.hoy < topeHoy() && m.total < maxMuertos();
  }

  /* =================================================================
   * REGISTRO Y ACTUALIZACIÓN
   * ================================================================= */

  /** Un mini evento acaba de ocurrir: suma al pulso y a la lista de recientes. */
  function registrarEvento(evento, mortal = false) {
    const d = estado();
    if (!d) return;
    const cat = DatosVida.CATEGORIAS[evento.categoria];
    d.pulso = r3(d.pulso + (cat ? cat.pulso : 0) + (mortal ? 2 : 0));
    d.recientes.push(evento.id);
    const max = C().memoriaRepeticion;
    if (d.recientes.length > max) d.recientes.splice(0, d.recientes.length - max);
  }

  /** Suma tensión por algo que no es un mini evento (una huida, un cargo vacante…). */
  function sumarPulso(n) {
    const d = estado();
    if (d) d.pulso = r3(d.pulso + n);
  }

  /** Una vez por momento (tras los encuentros): mide la tensión y siembra si hace falta. */
  function actualizar() {
    const d = estado();
    if (!d) return;
    const c = C();
    const vivos = Mente.IDS.filter((id) => Mente.estado(id).estado === 'vivo');
    let animo = 0;
    for (const id of vivos) {
      // Lo que importa es cuánto se salen de SU calma habitual (emocionesBase)
      const st = Mente.estado(id), e = st.emociones, base = st.emocionesBase;
      animo += (Math.max(0, e.rabia - base.rabia) + Math.max(0, e.miedo - base.miedo)) / 100;
    }
    animo = vivos.length ? animo / vivos.length : 0;
    const escala = c.escalaConflicto * Math.max(1, vivos.length / c.personasReferencia);
    const conflicto = 1 - Math.exp(-d.pulso / escala);
    d.tension = r3(Util.limitar(c.pesoEmocional * animo * 2 + c.pesoConflicto * conflicto, 0, 1));
    d.historial.push(d.tension);
    if (d.historial.length > 18) d.historial.splice(0, d.historial.length - 18);
    d.pulso = r3(d.pulso * c.olvidoConflicto);

    // ¿Demasiado tranquilo? Al cabo de unos momentos, un conflicto nuevo
    if (d.tension < objetivo() - c.margenCalma) d.calma++;
    else d.calma = 0;
    if (d.calma >= c.momentosCalmaParaSembrar) {
      d.calma = 0;
      sembrar();
    }
  }

  /**
   * Planta un conflicto nuevo (DatosVida.SEMILLAS) entre dos personajes.
   * @param {string} semillaId opcional, para forzar una concreta (depuración)
   * @returns {object|null} lo sembrado
   */
  function sembrar(semillaId = null) {
    const d = estado();
    const libres = Mente.IDS.filter((id) => Agendas.libre(id) && !Mente.esNino(id));
    if (libres.length < 2) return null;
    const a = libres[Math.floor(Estado.aleatorio() * libres.length)];
    // Mejor alguien a quien ya conoce (tiene relación); si no, cualquiera
    const conocidos = libres.filter((o) => o !== a && Mente.estado(a).relaciones[o] !== undefined);
    const pool = conocidos.length ? conocidos : libres.filter((o) => o !== a);
    const b = pool[Math.floor(Estado.aleatorio() * pool.length)];

    const posibles = DatosVida.SEMILLAS.filter((s) =>
      (!semillaId || s.id === semillaId) &&
      !(s.requiere && s.requiere.aMonedas && Mente.estado(a).vida.monedas < s.requiere.aMonedas));
    const s = Estado.elegirPonderado(posibles, (x) => x.peso || 1);
    if (!s) return null;
    const u = Mente.estado(a).ubicacion;
    Encuentros.aplicarConsecuencias(s.consecuencias, { a, b }, { zona: u.zona, x: u.x, y: u.y }, {});
    const reg = { dia: partida().dia, momento: partida().momento, semilla: s.id, a, b,
      texto: Encuentros.formatear(s.texto, { a, b }, {}) };
    d.sembrados.push(reg);
    if (d.sembrados.length > 12) d.sembrados.splice(0, d.sembrados.length - 12);
    return reg;
  }

  /* =================================================================
   * VISTA DE DEPURACIÓN
   * ================================================================= */
  function vista() {
    const d = estado();
    if (!d) return null;
    const m = cuentaMuertes();
    const mult = {};
    for (const k of Object.keys(DatosVida.CATEGORIAS)) mult[k] = Math.round(multiplicador(k) * 100) / 100;
    return {
      tension: d.tension,
      objetivo: r3(objetivo()),
      pulso: d.pulso,
      momentosEnCalma: d.calma,
      multiplicadores: mult,
      letalidad: r3(letalidad()),
      muertesHoy: `${m.hoy} / ${topeHoy()}`,
      muertosTotales: `${m.total} / ${maxMuertos()}`,
      permiteMuerte: permiteMuerte(),
      recientes: d.recientes.slice(),
      historialTension: d.historial.slice(),
      sembrados: d.sembrados.map((s) => `día ${s.dia} (${Estado.nombreMomento(s.momento)}): ${s.texto}`),
    };
  }

  return {
    normalizar,
    objetivo,
    multiplicador,
    repeticion,
    letalidad,
    permiteMuerte,
    registrarEvento,
    sumarPulso,
    actualizar,
    sembrar,
    vista,
  };
})();
