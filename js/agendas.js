'use strict';
/* =====================================================================
 * agendas.js — Agendas, necesidades y decisiones de los personajes
 * (fase 3B).
 *
 * Cada momento del día, cada personaje vivo y libre:
 *   1. ve subir sus necesidades (descanso, compañía, recursos),
 *   2. puntúa TODAS las acciones de DatosVida.ACCIONES con su rutina,
 *      necesidades, emociones, personalidad, memoria y relaciones, más
 *      un poco de azar con la semilla de la partida,
 *   3. se queda con la mejor (y, si la acción va dirigida a alguien, con
 *      su objetivo).
 * El movimiento y las consecuencias los aplica vida.js después, cuando
 * todos han decidido (así el orden de los personajes no importa).
 *
 * Estado propio de cada personaje: partida.personajes[id].vida = {
 *   necesidades { descanso, compania, recursos }   0-100 (100 = desesperado)
 *   monedas      dinero propio
 *   accion       última acción decidida · objetivo: id al que se dirige
 *   objetivoExtra  p. ej. la autoridad a la que va a delatar
 *   destino      { lugar, zona, x, y } a dónde va
 *   viaje        { destino, restantes, accion, objetivo } si cruza de zona
 *   deudas       { deudorId: monedas que le debe }
 *   pareja       id o null
 *   apoyo        candidato al que apoya en una disputa por un cargo
 *   votos        votos extra conseguidos en una disputa
 *   decision     las mejores acciones de su última decisión (depuración)
 * }
 * ===================================================================== */

const Agendas = (() => {
  const C = ConfigMundo;
  const NECESIDADES = ['descanso', 'compania', 'recursos'];

  const partida = () => Estado.partida;
  const lim = (v, a, b) => Util.limitar(v, a, b);
  const r1 = (v) => Math.round(v * 10) / 10;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /* =================================================================
   * CONSULTAS
   * ================================================================= */
  function vida(id) {
    const st = Mente.estado(id);
    return st ? st.vida : null;
  }

  function lugar(id) {
    const l = DatosVida.LUGARES[id];
    return l ? Object.assign({ id }, l) : null;
  }

  /** Zona de un punto: el bioma del mapa (fase 5); sin mapa, la del lugar más cercano. */
  function zonaDe(x, y) {
    if (Mundo.generado) return Mundo.biomaEn(x, y);
    let mejor = null, md = Infinity;
    for (const [id, l] of Object.entries(DatosVida.LUGARES)) {
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < md) { md = d; mejor = l; }
    }
    return mejor ? mejor.zona : DatosBiomas.ORDEN[0];
  }

  /** Lugar con nombre más cercano a un punto (para los textos). */
  function lugarCercano(x, y) {
    let mejor = null, md = Infinity;
    for (const id of Object.keys(DatosVida.LUGARES)) {
      const l = DatosVida.LUGARES[id];
      const d = Math.hypot(l.x - x, l.y - y);
      if (d < md) { md = d; mejor = id; }
    }
    return lugar(mejor);
  }

  function rutinaDe(id) {
    const d = Mente.definicion(id);
    return DatosVida.RUTINAS[d && d.rutina] || DatosVida.RUTINAS[DatosVida.RUTINA_POR_DEFECTO];
  }

  /** Cargo que ocupa ahora (o null). La verdad está en partida.mundo.cargos. */
  function cargoDe(id) {
    const p = partida();
    if (!p || !p.mundo) return null;
    for (const [k, c] of Object.entries(p.mundo.cargos)) if (c.titular === id) return k;
    return null;
  }

  function esAutoridad(id) {
    const k = cargoDe(id);
    return !!k && !!DatosVida.CARGOS[k] && DatosVida.CARGOS[k].autoridad === true;
  }

  /** ¿Está implicado en una intervención del jugador sin resolver? */
  function ocupado(id) {
    const p = partida();
    const it = p && p.mundo && p.mundo.intervencion;
    return !!it && Object.values(it.roles).includes(id);
  }

  function libre(id) {
    const st = Mente.estado(id);
    return !!st && st.estado === 'vivo' && !ocupado(id);
  }

  /** Autoridades vivas y libres (pueden encarcelar). */
  function autoridades() {
    return Mente.IDS.filter((id) => esAutoridad(id) && libre(id));
  }

  /** Vínculo de personajes.js entre dos personajes (familia, amigo, rival…). */
  function vinculo(a, b) {
    const da = Mente.definicion(a), db = Mente.definicion(b);
    const ra = da && da.relaciones && da.relaciones[b];
    const rb = db && db.relaciones && db.relaciones[a];
    return (ra && ra.vinculo) || (rb && rb.vinculo) || null;
  }

  function deuda(acreedor, deudor) {
    const v = vida(acreedor);
    return v ? (v.deudas[deudor] || 0) : 0;
  }

  /** ¿Lo está pasando mal? (para ayudar en un apuro) */
  function enApuro(id) {
    const st = Mente.estado(id);
    if (!st) return false;
    return st.vida.necesidades.recursos >= 60 || st.emociones.tristeza >= 60 || st.emociones.miedo >= 65;
  }

  /* =================================================================
   * LUGARES DE CADA PERSONAJE
   * ================================================================= */

  /** Su casa: el lugar "casa" de personajes.js o su posición inicial. */
  function casaDe(id) {
    const d = Mente.definicion(id);
    if (d.casa && DatosVida.LUGARES[d.casa]) return lugar(d.casa);
    return { id: null, nombre: 'su casa', zona: d.zona, x: d.x, y: d.y };
  }

  function lugarTrabajo(id) {
    const cargo = cargoDe(id);
    if (cargo && DatosVida.CARGOS[cargo].lugar) return lugar(DatosVida.CARGOS[cargo].lugar);
    const d = Mente.definicion(id);
    const t = d.trabajo || rutinaDe(id).trabajo;
    return t && t !== 'casa' && DatosVida.LUGARES[t] ? lugar(t) : casaDe(id);
  }

  /**
   * Dónde se reúne: el de su ficha (personajes.js "reunion"), el de su
   * rutina si está en su bioma, o el sitio de reunión más cercano de su bioma.
   */
  function lugarReunion(id) {
    const d = Mente.definicion(id);
    if (d.reunion && DatosVida.LUGARES[d.reunion]) return lugar(d.reunion);
    const casa = casaDe(id);
    const r = rutinaDe(id).reunion;
    if (r && DatosVida.LUGARES[r] && DatosVida.LUGARES[r].zona === casa.zona) return lugar(r);
    const cerca = lugaresConTipo('reunion').filter((l) => l.zona === casa.zona).sort((a, b) => dist(a, casa) - dist(b, casa));
    if (cerca.length) return cerca[0];
    return lugar(r && DatosVida.LUGARES[r] ? r : 'posada');
  }

  /* =================================================================
   * NORMALIZACIÓN (guardados antiguos → valores por defecto)
   * ================================================================= */
  function normalizarPersonaje(id, st, p) {
    const v = esObjeto(st.vida) ? st.vida : {};
    if (!esObjeto(v.necesidades)) v.necesidades = {};
    for (const n of NECESIDADES) {
      v.necesidades[n] = Number.isFinite(v.necesidades[n]) ? lim(v.necesidades[n], 0, 100) : C.necesidades.inicial;
    }
    if (!Number.isFinite(v.monedas)) {
      // Monedas iniciales según el oficio, con una variación fija por partida
      const rng = Util.crearRNG(((p.semilla >>> 0) ^ Estado.hashTexto('vida:' + id)) >>> 0);
      const base = rutinaDe(id).monedas != null ? rutinaDe(id).monedas : C.economia.monedasPorDefecto;
      v.monedas = Math.max(0, Math.round(base * (1 + (rng() * 2 - 1) * C.economia.variacionInicial)));
    }
    v.monedas = Math.max(0, Math.floor(v.monedas));
    if (typeof v.accion !== 'string') v.accion = null;
    if (typeof v.objetivo !== 'string') v.objetivo = null;
    if (typeof v.objetivoExtra !== 'string') v.objetivoExtra = null;
    if (!esObjeto(v.destino) || !Number.isFinite(v.destino.x)) v.destino = null;
    if (!esObjeto(v.viaje) || !esObjeto(v.viaje.destino)) v.viaje = null;
    if (!esObjeto(v.deudas)) v.deudas = {};
    for (const k of Object.keys(v.deudas)) {
      if (!Number.isFinite(v.deudas[k]) || v.deudas[k] <= 0 || !Mente.definicion(k)) delete v.deudas[k];
    }
    if (typeof v.pareja !== 'string' || !Mente.definicion(v.pareja)) v.pareja = null;
    if (typeof v.apoyo !== 'string') v.apoyo = null;
    if (!Number.isFinite(v.votos)) v.votos = 0;
    if (!Array.isArray(v.decision)) v.decision = [];
    st.vida = v;
  }

  function normalizar(p) {
    for (const id of Mente.IDS) normalizarPersonaje(id, p.personajes[id], p);
  }

  /* =================================================================
   * NECESIDADES
   * ================================================================= */
  function subirNecesidades(id) {
    const st = Mente.estado(id), v = st.vida, pe = st.personalidad;
    const noche = partida().momento === 'noche';
    const s = C.necesidades.subida;
    const extra = noche ? C.necesidades.extraNoche : {};
    v.necesidades.descanso = r1(lim(v.necesidades.descanso + s.descanso + (extra.descanso || 0), 0, 100));
    v.necesidades.compania = r1(lim(v.necesidades.compania + s.compania * (0.5 + pe.sociabilidad), 0, 100));
    // Sin dinero, la falta de recursos aprieta más
    const pobre = v.monedas <= 1 ? 1.5 : 1;
    v.necesidades.recursos = r1(lim(v.necesidades.recursos + s.recursos * pobre, 0, 100));
  }

  /* =================================================================
   * OBJETIVOS: a quién se dirige una acción. Cada función devuelve
   * { id, valor (≈0-1,5), extra? } con el mejor candidato, o null.
   * ================================================================= */
  const TIPOS_DELITO = DatosVida.DELITOS;

  /* Durante una decisión se reutilizan los candidatos y la memoria por autor:
     con 60 personajes, recalcularlos para cada acción costaba la mitad del tiempo. */
  let cache = null;

  /** Otros personajes vivos y libres (hasta el máximo configurado). */
  function candidatos(id) {
    if (cache && cache.id === id && cache.candidatos) return cache.candidatos;
    const res = [];
    for (const o of Mente.IDS) {
      if (o === id || !libre(o)) continue;
      res.push(o);
      if (res.length >= C.decision.candidatosObjetivo) break;
    }
    if (cache && cache.id === id) cache.candidatos = res;
    return res;
  }

  function mejor(id, lista, valorar) {
    let m = null;
    for (const o of lista) {
      const v = valorar(o);
      if (v == null || v <= 0) continue;
      if (!m || v > m.valor) m = { id: o, valor: v };
    }
    return m;
  }

  /** Cuánto pesan (0-1,5) los recuerdos de "id" con el rol dado. */
  function fuerzaMemoria(id, { tipos, rol, de }) {
    // Caso frecuente ("lo que me ha hecho fulano"): mapa autor → fuerza, una vez por decisión
    if (de && rol === 'victima' && cache && cache.id === id) {
      const k = (tipos || []).join(',');
      if (!cache.porAutor[k]) cache.porAutor[k] = sumarPorAutor(id, tipos);
      return Math.min(1.5, cache.porAutor[k].get(de) || 0);
    }
    const st = Mente.estado(id);
    let s = 0;
    for (const r of st.recuerdos) {
      if (tipos && !tipos.includes(r.tipo)) continue;
      if (rol === 'autor' && r.autor !== id) continue;
      if (rol === 'victima' && r.objetivo !== id) continue;
      if (de && r.autor !== de) continue;
      s += r.gravedad * r.intensidad * r.fiabilidad * (r.directo ? 1 : 0.6);
    }
    return Math.min(1.5, s);
  }

  function sumarPorAutor(id, tipos) {
    const m = new Map();
    for (const r of Mente.estado(id).recuerdos) {
      if (tipos && !tipos.includes(r.tipo)) continue;
      if (r.objetivo !== id) continue;
      m.set(r.autor, (m.get(r.autor) || 0) + r.gravedad * r.intensidad * r.fiabilidad * (r.directo ? 1 : 0.6));
    }
    return m;
  }

  const OBJETIVOS = {
    enemigo(id, spec) {
      const max = spec.max != null ? spec.max : -20;
      const pe = Mente.estado(id).personalidad;
      return mejor(id, candidatos(id), (o) => {
        if (Mente.esNino(o)) return null;
        const r = Mente.relacion(id, o);
        if (r > max) return null;
        return -r / 100 + pe.rencor * 0.2 + fuerzaMemoria(id, { tipos: DatosVida.OFENSAS, rol: 'victima', de: o }) * 0.3;
      });
    },
    amigo(id, spec) {
      const min = spec.min != null ? spec.min : 15;
      const z = Mente.estado(id).ubicacion.zona;
      return mejor(id, candidatos(id), (o) => {
        const r = Mente.relacion(id, o);
        if (r < min) return null;
        return r / 100 + (Mente.estado(o).ubicacion.zona === z ? 0.1 : 0);
      });
    },
    amado(id, spec) {
      if (Mente.esNino(id)) return null;
      const min = spec.min != null ? spec.min : 35;
      const v = vida(id);
      return mejor(id, candidatos(id), (o) => {
        if (Mente.esNino(o)) return null;
        const r = Mente.relacion(id, o);
        if (r < min || vinculo(id, o) === 'familia') return null;
        const vo = vida(o);
        if ((v.pareja && v.pareja !== o) || (vo.pareja && vo.pareja !== id)) return null;
        return r / 100 + (v.pareja === o ? 0.3 : 0);
      });
    },
    rico(id, spec) {
      const minM = spec.minMonedas || 4, maxR = spec.maxRelacion != null ? spec.maxRelacion : 30;
      const z = Mente.estado(id).ubicacion.zona;
      return mejor(id, candidatos(id), (o) => {
        if (Mente.esNino(o)) return null;
        const vo = vida(o), r = Mente.relacion(id, o);
        if (vo.monedas < minM || r > maxR || vinculo(id, o) === 'familia') return null;
        return Math.min(1, vo.monedas / 20) * (1 - Math.max(0, r) / 100) + (Mente.estado(o).ubicacion.zona === z ? 0.2 : 0);
      });
    },
    necesitado(id) {
      if (vida(id).monedas < 1) return null;
      return mejor(id, candidatos(id), (o) => {
        const r = Mente.relacion(id, o);
        if (r < -10 || !enApuro(o)) return null;
        const so = Mente.estado(o);
        const apuro = Math.max(so.vida.necesidades.recursos, so.emociones.tristeza, so.emociones.miedo) / 100;
        return apuro * (0.6 + r / 200);
      });
    },
    agravio(id) {
      return mejor(id, candidatos(id), (o) => {
        const r = Mente.relacion(id, o), d = deuda(id, o);
        if (r > -10 && d <= 0) return null;
        return Math.max(0, -r) / 100 + Math.min(1, d / 6) * 0.8;
      });
    },
    agresor(id, spec) {
      const min = spec.min || 0.15;
      return mejor(id, candidatos(id), (o) => {
        const f = fuerzaMemoria(id, { tipos: DatosVida.OFENSAS, rol: 'victima', de: o });
        if (f < min) return null;
        return f + Math.max(0, -Mente.relacion(id, o)) / 200;
      });
    },
    culpable(id) {
      if (esAutoridad(id)) return null;
      const auts = autoridades().filter((a) => a !== id);
      if (!auts.length) return null;
      const st = Mente.estado(id), pe = st.personalidad;
      let m = null;
      for (const r of st.recuerdos) {
        if (!TIPOS_DELITO.includes(r.tipo) || r.marcas.delatado || r.fiabilidad < 0.4) continue;
        const c = r.autor;
        if (!Mente.definicion(c) || c === id || !libre(c)) continue;
        const aut = auts.find((a) => a !== c);
        if (!aut) continue;
        let valor = r.gravedad * r.fiabilidad * (0.5 + pe.lealtad);
        if (Mente.relacion(id, c) < 0) valor += 0.2;
        if (Mente.definicion(r.objetivo) && Mente.relacion(id, r.objetivo) > 30) valor += 0.2;
        if (!m || valor > m.valor) m = { id: c, valor, extra: aut };
      }
      return m;
    },
    distanciado(id) {
      return mejor(id, candidatos(id), (o) => {
        const r = Mente.relacion(id, o);
        if (r < -70 || r > -5) return null;
        return 0.3 + (vinculo(id, o) ? 0.4 : 0) + (1 - Math.abs(r) / 70) * 0.3;
      });
    },
    amenaza(id) {
      return mejor(id, candidatos(id), (o) => {
        const so = Mente.estado(o);
        const odio = Mente.relacion(o, id) <= -40 && so.emociones.rabia >= 50 ? 0.6 : 0;
        const herido = fuerzaMemoria(id, { tipos: ['agresion', 'amenaza', 'asesinato'], rol: 'victima', de: o });
        const v = odio + herido;
        return v > 0.1 ? v : null;
      });
    },
  };

  /* =================================================================
   * PUNTUACIÓN Y DECISIÓN
   * ================================================================= */

  /** ¿Puede plantearse la acción? (requisitos de dinero, cargo…) */
  function cumpleRequisitos(id, acc) {
    if (Mente.esNino(id) && ['crimen', 'violencia', 'romance', 'cargo'].includes(acc.categoria)) return false;
    const q = acc.requiere;
    if (!q) return true;
    if (q.monedas != null && vida(id).monedas < q.monedas) return false;
    if (q.cargo && !cargoDe(id)) return false;
    return true;
  }

  /**
   * Puntúa todas las acciones para un personaje.
   * @param {object} opciones { azar: false } para depuración (no gasta tiradas)
   * @returns {Array<{ accion, puntos, objetivo, extra, desglose }>} de mejor a peor
   */
  function puntuar(id, opciones = {}) {
    const azar = opciones.azar !== false;
    const st = Mente.estado(id), v = st.vida, pe = st.personalidad, emo = st.emociones;
    const momento = partida().momento;
    const tipoRutina = rutinaDe(id)[momento];
    const lista = [];
    cache = { id, candidatos: null, porAutor: {} };

    for (const [clave, acc] of Object.entries(DatosVida.ACCIONES)) {
      const mom = acc.momentos && acc.momentos[momento] != null ? acc.momentos[momento] : 1;
      if (mom <= 0 || !cumpleRequisitos(id, acc)) continue;
      const d = { base: acc.base || 0 };
      let pts = d.base;
      if (acc.rutina && acc.rutina.includes(tipoRutina)) {
        d.rutina = C.decision.pesoRutina * (acc.pesoRutina != null ? acc.pesoRutina : 1);
        pts += d.rutina;
      }
      let s = 0;
      for (const [k, f] of Object.entries(acc.necesidades || {})) s += (v.necesidades[k] || 0) / 100 * f;
      d.necesidades = s; pts += s;
      s = 0;
      for (const [k, f] of Object.entries(acc.emociones || {})) s += (emo[k] || 0) / 100 * f;
      d.emociones = s; pts += s;
      s = 0;
      for (const [k, f] of Object.entries(acc.rasgos || {})) s += (pe[k] || 0) * f;
      d.rasgos = s; pts += s;

      let objetivo = null, extra = null;
      if (acc.objetivo) {
        const fn = OBJETIVOS[acc.objetivo.tipo];
        const o = fn ? fn(id, acc.objetivo) : null;
        if (!o && !acc.objetivo.opcional) continue;
        if (o) {
          objetivo = o.id; extra = o.extra || null;
          d.objetivo = o.valor * (acc.objetivo.peso || 1);
          pts += d.objetivo;
        }
      }
      if (acc.memoria) {
        d.memoria = fuerzaMemoria(id, acc.memoria) * (acc.memoria.peso || 1);
        pts += d.memoria;
      }
      pts *= mom;
      const dir = Director.multiplicador(acc.categoria);
      pts *= pts > 0 ? dir : 1 / dir;  // el director empuja (o frena) cada categoría
      if (azar) pts *= 1 + (Estado.aleatorio() * 2 - 1) * C.decision.azar;
      lista.push({ accion: clave, puntos: Math.round(pts * 1000) / 1000, objetivo, extra, desglose: d });
    }
    cache = null;
    lista.sort((a, b) => b.puntos - a.puntos);
    return lista;
  }

  /**
   * Decide qué hace "id" este momento (lo llama vida.js desde Mente.alDecidir).
   * Si está de viaje, sigue viajando salvo que el miedo le haga cambiar de planes.
   */
  function decidir(id) {
    const st = Mente.estado(id);
    if (!st || st.estado !== 'vivo') return null;
    const v = st.vida;
    subirNecesidades(id);
    if (ocupado(id)) return v.accion;   // está en mitad de una escena con el jugador

    if (v.viaje && st.emociones.miedo < C.huida.umbralMiedo) {
      v.accion = v.viaje.accion;
      v.objetivo = v.viaje.objetivo || null;
      return v.accion;
    }
    v.viaje = null;

    const ranking = puntuar(id);
    const elegida = ranking[0] || { accion: 'descansar', objetivo: null, extra: null, puntos: 0 };
    v.accion = elegida.accion;
    v.objetivo = elegida.objetivo;
    v.objetivoExtra = elegida.extra;
    v.decision = ranking.slice(0, C.decision.guardarRanking).map((r) => ({
      accion: r.accion, puntos: r.puntos, objetivo: r.objetivo,
    }));
    return v.accion;
  }

  /* =================================================================
   * DESTINOS
   * ================================================================= */

  /** Punto alrededor de un lugar, distinto para cada personaje (no se amontonan). */
  function alrededor(id, l, radio = C.movimiento.dispersion) {
    const i = Mente.IDS.indexOf(id) + 1;
    const h1 = Util.hash2(i * 31 + 7, (l.x | 0) + (l.y | 0) * 3);
    const h2 = Util.hash2((l.y | 0) + i * 17, i * 13 + 5);
    const a = h1 * Util.TAU, r = radio * (0.35 + 0.65 * h2);
    return { lugar: l.id || null, zona: l.zona, x: Math.round(l.x + Math.cos(a) * r), y: Math.round(l.y + Math.sin(a) * r * 0.6) };
  }

  function elegir(lista) {
    return lista[Math.floor(Estado.aleatorio() * lista.length)];
  }

  function lugaresConTipo(tipo) {
    return Object.keys(DatosVida.LUGARES).filter((k) => DatosVida.LUGARES[k].tipos.includes(tipo)).map(lugar);
  }

  /** Destino de la acción decidida (sin los que siguen a otro personaje). */
  function destinoBase(id) {
    const st = Mente.estado(id), v = st.vida, u = st.ubicacion;
    const acc = DatosVida.ACCIONES[v.accion] || DatosVida.ACCIONES.descansar;
    let l;
    switch (acc.destino) {
      case 'trabajo': l = lugarTrabajo(id); break;
      case 'casa': l = casaDe(id); break;
      case 'reunion': l = v.accion === 'comer' && v.monedas < 1 ? casaDe(id) : lugarReunion(id); break;
      case 'mercado': {
        // El sitio de comercio de su zona (mercado, caravasar, mercado negro…)
        const tiendas = lugaresConTipo('comercio').sort((a, b) => (a.zona !== u.zona) - (b.zona !== u.zona) || dist(a, u) - dist(b, u));
        l = tiendas[0] || lugar('mercado');
        break;
      }
      case 'paseo': {
        const cerca = lugaresConTipo('paseo').filter((x) => x.zona === u.zona);
        l = elegir(cerca.length ? cerca : lugaresConTipo('paseo'));
        break;
      }
      case 'otraZona': {
        // Otra zona: las cercanas son mucho más probables que las lejanas
        const lejos = Object.keys(DatosVida.LUGARES).map(lugar)
          .filter((x) => x.zona !== u.zona && !x.tipos.includes('escondite'));
        let total = 0;
        const pesos = lejos.map((x) => { const w = 1 / (1 + (dist(x, u) / 900) ** 2); total += w; return w; });
        let r = Estado.aleatorio() * total;
        l = lejos[lejos.length - 1];
        for (let k = 0; k < lejos.length; k++) { r -= pesos[k]; if (r <= 0) { l = lejos[k]; break; } }
        break;
      }
      case 'escondite': {
        const esc = lugaresConTipo('escondite').sort((a, b) => dist(a, u) - dist(b, u));
        l = esc[0];
        break;
      }
      case 'lejos': {
        // Se aleja de la amenaza, pero sin cruzar el mundo entero (como mucho, la zona vecina)
        const amenaza = v.objetivo && Mente.estado(v.objetivo) ? Mente.estado(v.objetivo).ubicacion : u;
        const alcance = Object.keys(DatosVida.LUGARES).map(lugar).filter((x) => dist(x, u) < 2200);
        l = alcance.sort((a, b) => dist(b, amenaza) - dist(a, amenaza))[0];
        break;
      }
      case 'vigilancia': {
        const p = partida();
        const caliente = p.mundo && p.mundo.zonaCaliente;
        l = caliente && DatosVida.LUGARES[caliente] ? lugar(caliente) : lugarTrabajo(id);
        break;
      }
      default: return null; // 'objetivo' y 'autoridad': se resuelven en una segunda pasada
    }
    return alrededor(id, l || casaDe(id));
  }

  /* =================================================================
   * VISTA DE DEPURACIÓN
   * ================================================================= */
  function vista(id) {
    const st = Mente.estado(id);
    if (!st) return null;
    const v = st.vida, rut = rutinaDe(id), d = Mente.definicion(id);
    const sitio = (tipo) => {
      if (tipo === 'trabajo') return lugarTrabajo(id).nombre;
      if (tipo === 'casa') return casaDe(id).nombre;
      if (tipo === 'reunion') return lugarReunion(id).nombre;
      if (tipo === 'vigilar') return 'vigilar (' + lugarTrabajo(id).nombre + ')';
      return tipo;
    };
    return {
      id, nombre: d.nombre, rutina: d.rutina || DatosVida.RUTINA_POR_DEFECTO, cargo: cargoDe(id),
      estado: st.estado,
      agenda: Estado.MOMENTOS.map((m) => ({ momento: m.nombre, suele: rut[m.id], donde: sitio(rut[m.id]) })),
      necesidades: Object.assign({}, v.necesidades),
      monedas: v.monedas, pareja: v.pareja ? Mente.nombre(v.pareja) : '—',
      deudas: Object.entries(v.deudas).map(([k, n]) => `${Mente.nombre(k)} le debe ${n}`).join(', ') || '—',
      ahora: {
        accion: v.accion, objetivo: v.objetivo ? Mente.nombre(v.objetivo) : '—',
        destino: v.destino ? (v.destino.lugar ? lugar(v.destino.lugar).nombre : `(${v.destino.x}, ${v.destino.y})`) : '—',
        viaje: v.viaje ? `de camino (${v.viaje.restantes} momento/s)` : 'no',
      },
      ultimaDecision: v.decision,
    };
  }

  return {
    NECESIDADES,
    OBJETIVOS,
    normalizar,
    lugar,
    lugarCercano,
    zonaDe,
    rutinaDe,
    cargoDe,
    esAutoridad,
    autoridades,
    ocupado,
    libre,
    vinculo,
    deuda,
    enApuro,
    casaDe,
    lugarTrabajo,
    lugarReunion,
    fuerzaMemoria,
    puntuar,
    decidir,
    destinoBase,
    alrededor,
    vista,
  };
})();
