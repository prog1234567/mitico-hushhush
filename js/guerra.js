'use strict';
/* =====================================================================
 * guerra.js — Sistema de la guerra entre el Pueblo y la Aldea del Oasis
 * (fase 6B).
 *
 * Usa partida.mundo.tensionGuerra como fuente única de la tensión (0-1)
 * y guarda el resto en partida.guerra para que los guardados antiguos
 * se completen sin romperse y una fase futura pueda generar los finales.
 *
 * REGLA INQUEBRANTABLE: los niños (Mente.esNino) nunca son reclutados,
 * heridos ni muertos por la guerra.
 * ===================================================================== */

const Guerra = (() => {
  const C = () => ConfigMundo.guerra;
  const D = DatosGuerra;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const lim = (v, a = 0, b = 100) => Util.limitar(Math.round(v), a, b);
  const azar = (p) => Estado.aleatorio() < p;
  const elegir = (l) => (l.length ? l[Math.floor(Estado.aleatorio() * l.length)] : null);

  /* =================================================================
   * NORMALIZACIÓN (compatibilidad con guardados anteriores)
   * ================================================================= */
  function crearFaccion(base) {
    return {
      id: base.id,
      nombre: base.nombre,
      fuerza: base.fuerza,
      moral: base.moral,
      apoyo: base.apoyo,
      lideres: [],
      recursos: Object.assign({}, base.recursos),
    };
  }

  function normalizar(p) {
    const g = esObjeto(p.guerra) ? p.guerra : {};
    p.guerra = g;
    if (!D.FASES[g.fase]) g.fase = fasePorTension(p.mundo ? p.mundo.tensionGuerra : C().tensionInicial);
    if (g.desenlace && !D.DESENLACES[g.desenlace]) g.desenlace = null;
    if (!['pueblo', 'aldea', 'paz', null].includes(g.ganador)) g.ganador = null;
    if (typeof g.causa !== 'string') g.causa = null;
    if (!Number.isFinite(g.diaDesenlace)) g.diaDesenlace = null;
    if (!Number.isFinite(g.treguaHastaDia)) g.treguaHastaDia = 0;
    g.cumbreCelebrada = g.cumbreCelebrada === true;
    if (!['pueblo', 'aldea', null].includes(g.alistado)) g.alistado = null;
    if (!['pueblo', 'aldea', null].includes(g.desertorDe)) g.desertorDe = null;
    if (!esObjeto(g.mensajePendiente) || typeof g.mensajePendiente.para !== 'string') g.mensajePendiente = null;

    if (!esObjeto(g.reputacionBando)) g.reputacionBando = {};
    for (const b of ['pueblo', 'aldea']) {
      g.reputacionBando[b] = Number.isFinite(g.reputacionBando[b]) ? lim(g.reputacionBando[b], -100, 100) : 0;
    }

    if (!esObjeto(g.bajas)) g.bajas = { pueblo: [], aldea: [] };
    for (const b of ['pueblo', 'aldea']) if (!Array.isArray(g.bajas[b])) g.bajas[b] = [];
    for (const k of ['reclutas', 'voluntarios', 'desertores', 'refugiados', 'espias', 'traidores']) {
      if (!Array.isArray(g[k])) g[k] = [];
    }

    if (!esObjeto(g.accionesJugador)) g.accionesJugador = {};
    const aj = g.accionesJugador;
    if (!esObjeto(aj.armasEntregadas)) aj.armasEntregadas = { pueblo: 0, aldea: 0 };
    for (const b of ['pueblo', 'aldea']) if (!Number.isFinite(aj.armasEntregadas[b])) aj.armasEntregadas[b] = 0;
    for (const k of ['sabotajes', 'mensajes', 'treguas', 'lideresAsesinados', 'incitaciones']) {
      if (!Number.isFinite(aj[k])) aj[k] = 0;
    }

    if (!esObjeto(g.facciones)) g.facciones = {};
    for (const b of ['pueblo', 'aldea']) {
      const base = D.BANDO_INICIAL[b];
      const f = esObjeto(g.facciones[b]) ? g.facciones[b] : crearFaccion(base);
      f.id = base.id;
      f.nombre = base.nombre;
      if (!Number.isFinite(f.fuerza)) f.fuerza = base.fuerza;
      if (!Number.isFinite(f.moral)) f.moral = base.moral;
      if (!Number.isFinite(f.apoyo)) f.apoyo = base.apoyo;
      if (!esObjeto(f.recursos)) f.recursos = Object.assign({}, base.recursos);
      for (const r of ['agua', 'comida', 'madera', 'armas']) {
        f.recursos[r] = Number.isFinite(f.recursos[r]) ? lim(f.recursos[r], 0, 100) : base.recursos[r];
      }
      g.facciones[b] = f;
    }
    sincronizarLideres(p);
  }

  function datos() {
    const p = partida();
    if (!p) return null;
    if (!p.guerra) normalizar(p);
    return p.guerra;
  }

  /* =================================================================
   * CONSULTAS BÁSICAS
   * ================================================================= */
  function tension() {
    return Inventario.tensionGuerra();
  }

  function fasePorTension(t) {
    const c = C();
    if (t >= c.umbralGuerraAbierta) return 'guerraAbierta';
    if (t >= c.umbralEscaramuzas) return 'escaramuzas';
    return 'pazTensa';
  }

  function fase() {
    const g = datos();
    return g ? g.fase : 'pazTensa';
  }

  function enTregua() {
    const g = datos(), p = partida();
    return !!g && !!p && g.treguaHastaDia >= p.dia && g.fase !== 'desenlace';
  }

  function bandoDeZona(z) {
    if (z === 'pueblo') return 'pueblo';
    if (z === 'desierto') return 'aldea';
    return null;
  }

  function bandoDePersonaje(id) {
    const d = Mente.definicion(id);
    if (!d) return null;
    return bandoDeZona(d.zona);
  }

  function esLider(id) {
    const k = Agendas.cargoDe(id);
    return k === 'alcalde' || k === 'jefaOasis';
  }

  function sincronizarLideres(p = partida()) {
    if (!p || !p.guerra || !p.mundo || !p.mundo.cargos) return;
    const c = p.mundo.cargos;
    p.guerra.facciones.pueblo.lideres = c.alcalde && c.alcalde.titular ? [c.alcalde.titular] : [];
    p.guerra.facciones.aldea.lideres = c.jefaOasis && c.jefaOasis.titular ? [c.jefaOasis.titular] : [];
  }

  function esGuerrero(id) {
    if (Mente.esNino(id)) return false;
    const d = Mente.definicion(id), st = Mente.estado(id);
    if (!d || !st || st.estado !== 'vivo') return false;
    return D.OFICIOS_GUERREROS.has(d.rutina) || st.marcas.rolGuerra === 'reclutado' || st.marcas.rolGuerra === 'voluntario';
  }

  /* =================================================================
   * TENSIÓN, FASES Y REPUTACIÓN POR BANDO
   * ================================================================= */
  function sumarTension(n) {
    const g = datos();
    if (!g || g.fase === 'desenlace') return tension();
    const antes = g.fase;
    const t = Inventario.sumarTensionGuerra(n);
    g.fase = fasePorTension(t);
    if (g.fase !== antes) anunciarCambioFase(antes, g.fase);
    return t;
  }

  function fijarFase(nuevaFase) {
    const g = datos();
    if (!g || !D.FASES[nuevaFase]) return false;
    const antes = g.fase;
    if (nuevaFase === 'pazTensa') Inventario.sumarTensionGuerra(0.15 - tension());
    else if (nuevaFase === 'escaramuzas') Inventario.sumarTensionGuerra(0.45 - tension());
    else if (nuevaFase === 'guerraAbierta') Inventario.sumarTensionGuerra(0.80 - tension());
    g.fase = nuevaFase;
    if (nuevaFase === 'desenlace' && !g.desenlace) resolverDesenlace('forzado');
    else if (antes !== nuevaFase) anunciarCambioFase(antes, nuevaFase);
    return true;
  }

  function anunciarCambioFase(antes, nueva) {
    const titulos = {
      escaramuzas: 'Primeras escaramuzas en el bosque',
      guerraAbierta: 'Estalla la guerra abierta',
      pazTensa: 'La tensión vuelve a una paz tensa',
    };
    const textos = {
      escaramuzas: 'Las patrullas del Pueblo y del Oasis han empezado a chocar entre los árboles del bosque.',
      guerraAbierta: 'Ya no hay vuelta atrás: el Pueblo y la Aldea del Oasis están en guerra abierta.',
      pazTensa: 'Los choques cesan por ahora, aunque el recelo sigue en el aire.',
    };
    if (!titulos[nueva]) return;
    Vida.anadirNoticia({
      texto: textos[nueva], fiabilidad: 0.95, fuente: 'pregon',
      importante: true, titulo: titulos[nueva], clave: `guerra:fase:${nueva}:${partida().dia}`,
    });
    reaccionEmocionalGlobal(nueva === 'guerraAbierta' ? 14 : 7);
  }

  function reputacionBando(bando) {
    const g = datos();
    return g && g.reputacionBando[bando] != null ? g.reputacionBando[bando] : 0;
  }

  function sumarReputacionBando(bando, n) {
    const g = datos();
    if (!g || !(bando in g.reputacionBando) || !n) return 0;
    g.reputacionBando[bando] = lim(g.reputacionBando[bando] + n, -100, 100);
    return g.reputacionBando[bando];
  }

  function estadoReputacionBando(bando) {
    const v = reputacionBando(bando);
    const u = C().umbralReputacionBando;
    if (v >= u.aliado) return 'aliado';
    if (v >= u.bienvenido) return 'bienvenido';
    if (v <= u.enemigo) return 'enemigo';
    if (v <= u.hostil) return 'hostil';
    return 'neutral';
  }

  /* =================================================================
   * REACCIONES DE PERSONAJES (emociones, bajas, sucesión)
   * ================================================================= */
  function reaccionEmocionalGlobal(intensidad) {
    for (const id of Mente.IDS) {
      const st = Mente.estado(id), d = Mente.definicion(id);
      if (!st || st.estado !== 'vivo') continue;
      if (Mente.esNino(id)) {
        Mente.ajustarEmocion(id, 'miedo', Math.round(intensidad * 0.4));
        continue;
      }
      const post = d.posturaGuerra || 'neutral';
      if (post === 'partidario') Mente.ajustarEmocion(id, 'rabia', intensidad);
      else if (post === 'pacifista') Mente.ajustarEmocion(id, 'tristeza', Math.round(intensidad * 0.8));
      else Mente.ajustarEmocion(id, 'miedo', Math.round(intensidad * 0.6));
    }
  }

  /** Protege siempre a los niños (Mente.esNino). */
  function aplicarBajaGuerra(id, bando, motivo) {
    if (Mente.esNino(id)) return false;
    const st = Mente.estado(id);
    if (!st || st.estado !== 'vivo') return false;
    const g = datos();
    const u = st.ubicacion;
    Mente.cambiarEstado(id, 'muerto', { x: u.x, y: u.y, zona: u.zona });
    if (!g.bajas[bando].includes(id)) g.bajas[bando].push(id);
    g.facciones[bando].fuerza = lim(g.facciones[bando].fuerza - 6);
    g.facciones[bando].moral = lim(g.facciones[bando].moral - 8);
    Vida.anadirNoticia({
      texto: `${Mente.nombre(id)} ha caído en ${motivo}.`,
      fiabilidad: 0.9, fuente: 'pregon', importante: true,
      titulo: `Baja en la guerra: ${Mente.nombre(id)}`, clave: `guerra:baja:${id}`,
    });
    return true;
  }

  Mente.alCambiarEstado((id, antes, nuevo) => {
    const p = partida();
    if (!p || !p.guerra || antes === nuevo) return;
    if (nuevo === 'vivo') { sincronizarLideres(p); return; }
    const g = p.guerra;
    const esAlc = p.mundo && p.mundo.cargos && p.mundo.cargos.alcalde && p.mundo.cargos.alcalde.titular === id;
    const esJef = p.mundo && p.mundo.cargos && p.mundo.cargos.jefaOasis && p.mundo.cargos.jefaOasis.titular === id;
    if (!esAlc && !esJef) return;
    const bando = esAlc ? 'pueblo' : 'aldea';
    g.facciones[bando].moral = lim(g.facciones[bando].moral - 18);
    g.facciones[bando].apoyo = lim(g.facciones[bando].apoyo - 10);
    if (nuevo === 'muerto') {
      g.accionesJugador.lideresAsesinados++;
      sumarTension(0.18);
      Vida.anadirNoticia({
        texto: `La pérdida de ${Mente.nombre(id)} sacude a ${g.facciones[bando].nombre} y aviva la tensión de guerra.`,
        fiabilidad: 1, fuente: 'pregon', importante: true,
        titulo: `Golpe al liderazgo de ${g.facciones[bando].nombre}`, clave: `guerra:lider:${id}:${p.dia}`,
      });
    }
    sincronizarLideres(p);
  });

  /* =================================================================
   * EVOLUCIÓN DIARIA AUTÓNOMA
   * ================================================================= */
  function avanzarDia() {
    const p = partida(), g = datos();
    if (!p || !g || g.fase === 'desenlace') return;
    sincronizarLideres(p);
    const c = C();

    // 1) Curva hacia el día 30 + influencia del Director + azar con semilla
    const prog = p.diasTotales > 1 ? Util.limitar((p.dia - 1) / (p.diasTotales - 1), 0, 1) : 1;
    const objetivo = c.tensionInicial + (c.tensionFinal - c.tensionInicial) * Math.pow(prog, c.curva);
    const dir = Director.vista();
    const empujeDirector = dir ? (dir.tension - 0.35) * c.pesoDirector : 0;
    const ruido = (Estado.aleatorio() * 2 - 1) * c.azarDiario;

    if (enTregua()) {
      sumarTension(-c.enfriamientoTregua);
    } else {
      const paso = (objetivo - tension()) * 0.25 + empujeDirector * 0.2 + ruido;
      sumarTension(paso);
    }

    // 2) Recursos diarios según adultos vivos de cada bando
    for (const b of ['pueblo', 'aldea']) {
      const f = g.facciones[b];
      const vivos = Mente.IDS.filter((id) => bandoDePersonaje(id) === b && Mente.estado(id).estado === 'vivo' && !Mente.esNino(id));
      const prod = Math.min(4, Math.floor(vivos.length / 4));
      f.recursos.comida = lim(f.recursos.comida + (prod - 2));
      f.recursos.agua = lim(f.recursos.agua + (b === 'pueblo' ? 1 : -1));
      if (g.fase === 'guerraAbierta') {
        f.recursos.armas = lim(f.recursos.armas - 3);
        f.recursos.comida = lim(f.recursos.comida - 2);
      }
      f.fuerza = lim(f.fuerza + (f.recursos.armas >= 40 ? 1 : -1));
    }

    // 3) Escaramuza autónoma entre bandos
    if (!enTregua() && azar(c.probEscaramuzaDia[g.fase] || 0)) {
      simularChoque();
    }

    // 4) Movimientos de personajes según su postura (reclutas, desertores, espías, refugiados)
    simularPosturas();

    // 5) Comprobar desenlace anticipado o día 30
    if (g.facciones.pueblo.fuerza <= 5 || (g.facciones.pueblo.recursos.comida <= 0 && g.facciones.pueblo.moral <= 15)) {
      resolverDesenlace('colapsoPueblo');
    } else if (g.facciones.aldea.fuerza <= 5 || (g.facciones.aldea.recursos.agua <= 0 && g.facciones.aldea.moral <= 15)) {
      resolverDesenlace('colapsoAldea');
    } else if (p.dia >= p.diasTotales) {
      resolverDesenlace('diaFinal');
    }
  }

  function simularChoque() {
    const g = datos(), c = C(), p = partida();
    const gp = Mente.IDS.filter((id) => bandoDePersonaje(id) === 'pueblo' && esGuerrero(id));
    const ga = Mente.IDS.filter((id) => bandoDePersonaje(id) === 'aldea' && esGuerrero(id));
    const fp = g.facciones.pueblo, fa = g.facciones.aldea;
    const ventaja = (fp.fuerza + fp.moral * 0.3 + Estado.aleatorio() * 25) - (fa.fuerza + fa.moral * 0.3 + Estado.aleatorio() * 25);
    const perdedor = ventaja >= 0 ? 'aldea' : 'pueblo';
    const ganador = perdedor === 'aldea' ? 'pueblo' : 'aldea';
    g.facciones[ganador].moral = lim(g.facciones[ganador].moral + 4);
    g.facciones[perdedor].moral = lim(g.facciones[perdedor].moral - 6);
    g.facciones[perdedor].fuerza = lim(g.facciones[perdedor].fuerza - 4);
    g.facciones.pueblo.recursos.armas = lim(g.facciones.pueblo.recursos.armas - 2);
    g.facciones.aldea.recursos.armas = lim(g.facciones.aldea.recursos.armas - 2);

    const probBaja = c.probBajaEscaramuza[g.fase] || 0;
    const pool = perdedor === 'pueblo' ? gp : ga;
    if (pool.length && azar(probBaja)) {
      const caido = elegir(pool);
      if (caido && !Mente.esNino(caido)) {
        if (azar(0.55)) {
          Mente.cambiarEstado(caido, 'herido', { dias: 3 });
          Vida.anadirNoticia({
            texto: `Rumores del bosque aseguran que ${Mente.nombre(caido)} resultó herido en una escaramuza.`,
            fiabilidad: 0.6, fuente: 'rumor', clave: `guerra:herido:${caido}:${p.dia}`,
          });
        } else {
          aplicarBajaGuerra(caido, perdedor, 'una escaramuza en el bosque');
        }
        return;
      }
    }
    Vida.anadirNoticia({
      texto: `Patrullas de ${g.facciones[ganador].nombre} y ${g.facciones[perdedor].nombre} chocaron en el bosque.`,
      fiabilidad: 0.72, fuente: 'rumor', clave: `guerra:choque:${p.dia}`,
    });
  }

  function simularPosturas() {
    const g = datos(), c = C(), p = partida();
    if (g.fase === 'pazTensa') return;
    const adultos = Mente.IDS.filter((id) => !Mente.esNino(id) && Mente.estado(id).estado === 'vivo' && !esLider(id));

    // Reclutamiento / voluntarios
    if (azar(c.probReclutamientoDia)) {
      const cand = elegir(adultos.filter((id) => {
        const d = Mente.definicion(id), st = Mente.estado(id);
        return bandoDePersonaje(id) && !st.marcas.rolGuerra && (d.posturaGuerra === 'partidario' || d.posturaGuerra === 'neutral');
      }));
      if (cand) {
        const b = bandoDePersonaje(cand);
        const esVol = Mente.definicion(cand).posturaGuerra === 'partidario';
        Mente.estado(cand).marcas.rolGuerra = esVol ? 'voluntario' : 'reclutado';
        (esVol ? g.voluntarios : g.reclutas).push(cand);
        g.facciones[b].fuerza = lim(g.facciones[b].fuerza + 3);
        Vida.anadirNoticia({
          texto: `${Mente.nombre(cand)} se ha sumado a las filas de ${g.facciones[b].nombre}.`,
          fiabilidad: 0.85, fuente: 'pregon', clave: `guerra:rec:${cand}:${p.dia}`,
        });
      }
    }

    // Deserción
    if (azar(c.probDesercionDia)) {
      const cand = elegir(adultos.filter((id) => {
        const st = Mente.estado(id), d = Mente.definicion(id);
        return st.marcas.rolGuerra && st.emociones.miedo >= 55 && d.posturaGuerra !== 'partidario';
      }));
      if (cand) {
        const b = bandoDePersonaje(cand);
        Mente.estado(cand).marcas.rolGuerra = 'desertor';
        g.desertores.push(cand);
        g.facciones[b].moral = lim(g.facciones[b].moral - 4);
        Mente.cambiarEstado(cand, 'huido', { dias: 4 });
        Vida.anadirNoticia({
          texto: `Se murmura que ${Mente.nombre(cand)} ha desertado y ha dejado su puesto.`,
          fiabilidad: 0.55, fuente: 'rumor', clave: `guerra:des:${cand}:${p.dia}`,
        });
      }
    }

    // Refugiados en guerra abierta
    if (g.fase === 'guerraAbierta' && azar(c.probRefugiadoDia)) {
      const cand = elegir(adultos.filter((id) => {
        const d = Mente.definicion(id), st = Mente.estado(id);
        return bandoDePersonaje(id) && d.posturaGuerra === 'pacifista' && st.emociones.miedo >= 60 && !st.marcas.refugiado;
      }));
      if (cand) {
        Mente.estado(cand).marcas.refugiado = true;
        g.refugiados.push(cand);
        Mente.moverA(cand, { zona: 'montana', x: 1960, y: 376 });
        Vida.anadirNoticia({
          texto: `${Mente.nombre(cand)} ha buscado refugio lejos de los combates.`,
          fiabilidad: 0.65, fuente: 'rumor', clave: `guerra:ref:${cand}:${p.dia}`,
        });
      }
    }

    // Espía / traición
    if (azar(c.probEspiaDia)) {
      const cand = elegir(adultos.filter((id) => {
        const d = Mente.definicion(id), st = Mente.estado(id);
        return bandoDePersonaje(id) && d.posturaGuerra === 'provecho' && !st.marcas.espia;
      }));
      if (cand) {
        Mente.estado(cand).marcas.espia = true;
        g.espias.push(cand);
      }
    }
  }

  /* =================================================================
   * DESENLACE (para finales futuros)
   * ================================================================= */
  function resolverDesenlace(causa = 'diaFinal') {
    const g = datos(), p = partida();
    if (!g || g.desenlace) return g ? g.desenlace : null;
    const fp = g.facciones.pueblo, fa = g.facciones.aldea;
    let dId, ganador;

    if (causa === 'cumbrePaz') {
      dId = 'pazFirmada'; ganador = 'paz';
    } else if (causa === 'colapsoPueblo') {
      dId = 'aniquilacionPueblo'; ganador = 'aldea';
    } else if (causa === 'colapsoAldea') {
      dId = 'aniquilacionAldea'; ganador = 'pueblo';
    } else {
      const scoreP = fp.fuerza + fp.moral * 0.6 + fp.recursos.armas * 0.4 + fp.recursos.agua * 0.2;
      const scoreA = fa.fuerza + fa.moral * 0.6 + fa.recursos.armas * 0.4 + fa.recursos.agua * 0.2;
      if (g.fase === 'pazTensa' || enTregua() || Math.abs(scoreP - scoreA) < 10) {
        dId = 'pazFirmada'; ganador = 'paz';
      } else if (scoreP > scoreA) {
        dId = scoreA < 45 ? 'aniquilacionAldea' : 'victoriaPueblo';
        ganador = 'pueblo';
      } else {
        dId = scoreP < 45 ? 'aniquilacionPueblo' : 'victoriaAldea';
        ganador = 'aldea';
      }
    }

    g.fase = 'desenlace';
    g.desenlace = dId;
    g.ganador = ganador;
    g.causa = causa;
    g.diaDesenlace = p.dia;

    const info = D.DESENLACES[dId];
    Vida.anadirNoticia({
      texto: `${info.nombre}: ${info.resumen}`, fiabilidad: 1, fuente: 'pregon',
      importante: true, titulo: info.nombre, clave: `guerra:desenlace:${dId}`,
    });
    return dId;
  }

  Estado.alPasarMomento((dia, momento) => {
    if (momento === 'manana') avanzarDia();
    const p = partida();
    if (p && p.dia >= p.diasTotales && momento === 'noche' && p.guerra && !p.guerra.desenlace) {
      resolverDesenlace('diaFinal');
    }
  });

  /* =================================================================
   * ACCIONES DEL JUGADOR: SABOTAJES EN PUNTOS Y CHARLAS DE GUERRA
   * ================================================================= */
  function sabotajesParaLugar(lugarId) {
    return Object.values(D.SABOTAJES).filter((s) => s.lugares.includes(lugarId));
  }

  function ejecutarSabotaje(sabotajeId) {
    const s = D.SABOTAJES[sabotajeId];
    const g = datos(), p = partida();
    if (!s || !g) return { titulo: 'Sabotaje', texto: 'No es posible ahora.', cambios: [], tiempo: 0 };

    let probExito = s.exitoBase + (p.stats.valentia || 0) * 0.002;
    let probDesc = s.descubrirBase + (p.momento === 'noche' ? -0.12 : 0.08);
    let objUsado = null;
    if (s.etiquetaBonus) {
      objUsado = Inventario.buscarEtiqueta(s.etiquetaBonus);
      if (objUsado) { probExito += 0.2; probDesc -= 0.05; }
    }
    if (Inventario.buscarEtiqueta('sigilo')) probDesc -= 0.1;
    const jPos = Jugador.posicion();
    const lugar = { zona: s.zona, x: jPos.x, y: jPos.y };
    const cerca = Mente.presentes(lugar);
    if (cerca.length) probDesc += Math.min(0.35, cerca.length * 0.1);

    probExito = Util.limitar(probExito, 0.08, 0.95);
    probDesc = Util.limitar(probDesc, 0.05, 0.95);

    const exito = azar(probExito);
    const descubierto = azar(probDesc);
    const cambios = [];

    if (exito) {
      g.accionesJugador.sabotajes++;
      if (s.bandoObjetivo) {
        const f = g.facciones[s.bandoObjetivo];
        for (const [rk, val] of Object.entries(s.recursos || {})) f.recursos[rk] = lim(f.recursos[rk] + val);
        if (s.moral) f.moral = lim(f.moral + s.moral);
        if (s.apoyo) f.apoyo = lim(f.apoyo + s.apoyo);
      }
      if (s.recursosAmbos) {
        for (const b of ['pueblo', 'aldea']) {
          for (const [rk, val] of Object.entries(s.recursosAmbos)) g.facciones[b].recursos[rk] = lim(g.facciones[b].recursos[rk] + val);
          if (s.fuerzaAmbos) g.facciones[b].fuerza = lim(g.facciones[b].fuerza + s.fuerzaAmbos);
        }
      }
      if (s.botin) {
        if (s.botin.provisiones) cambios.push(...Estado.aplicarEfectos({ sumarFlags: { provisiones: s.botin.provisiones } }));
        if (s.botin.monedas) { Inventario.sumarMonedas(s.botin.monedas); cambios.push({ texto: `Monedas +${s.botin.monedas}`, signo: 1 }); }
      }
      if (s.tension) sumarTension(s.tension);
      if (objUsado) Inventario.gastar(objUsado);
      cambios.push({ texto: s.nombre, signo: 1 });
      Vida.anadirNoticia({
        texto: `Alguien ha logrado ${s.nombre.toLowerCase()}.`,
        fiabilidad: 0.8, fuente: 'rumor', importante: true, clave: `guerra:sab:${s.id}:${p.dia}`,
      });
    }

    if (descubierto) {
      if (s.bandoObjetivo && s.repBando) sumarReputacionBando(s.bandoObjetivo, s.repBando);
      Justicia.sumarReputacion(s.zona, -12);
      const victima = cerca[0] || (s.bandoObjetivo === 'aldea' ? 'sahira' : 'petra');
      Justicia.crearDelito({
        tipo: s.delito || 'allanamiento', victima, lugar, visto: true, conocido: true, testigos: cerca.slice(0, 3),
      });
      cambios.push({ texto: 'Te han descubierto', signo: -1 });
    }

    Estado.registrar({ tipo: 'suceso', titulo: s.nombre, texto: exito ? s.textoExito : s.textoFallo });
    return {
      titulo: s.nombre, tipoNombre: 'Guerra', tipoColor: '#c9553f',
      texto: (exito ? s.textoExito : s.textoFallo) + (descubierto ? '\nAlguien te ha visto y dará la alarma.' : '\nNadie sabe que fuiste tú.'),
      cambios, exito, probabilidad: probExito, tiempo: s.tiempo || 1,
    };
  }

  /* ---------- Acciones de guerra en conversación ---------- */
  function opcionesConversacion(id) {
    const g = datos(), d = Mente.definicion(id), bando = bandoDePersonaje(id);
    if (!g || !d || !bando || Mente.esNino(id)) return [];
    const lider = esLider(id);
    const armero = ['marta', 'tarek', 'idris', 'bartolo'].includes(id);
    const diplomatico = lider || ['bruno', 'hakim', 'gaspar', 'kamil'].includes(id);
    const ops = [];

    if (lider && g.alistado !== bando) {
      ops.push({ id: 'alistarse', texto: `Alistarse en ${g.facciones[bando].nombre}`, disponible: estadoReputacionBando(bando) !== 'enemigo', motivo: 'Eres enemigo de este bando' });
    }
    if (lider && g.alistado === bando) {
      ops.push({ id: 'desertar', texto: `Desertar de ${g.facciones[bando].nombre}`, disponible: true, motivo: '' });
    }
    if (armero || lider) {
      const arma = Inventario.buscarEtiqueta('arma');
      ops.push({ id: 'entregarArmas', texto: `Entregar o vender un arma a ${g.facciones[bando].nombre}`, disponible: !!arma, motivo: arma ? '' : 'No llevas ningún arma' });
    }
    if (g.mensajePendiente && g.mensajePendiente.destinoId === id) {
      ops.push({ id: 'entregarMensaje', texto: 'Entregar mensaje de guerra', disponible: true, motivo: '' });
    } else if (lider && !g.mensajePendiente) {
      ops.push({ id: 'pedirMensaje', texto: 'Ofrecerte como mensajero', disponible: true, motivo: '' });
    }
    if (g.mensajePendiente && g.mensajePendiente.de !== bando && lider) {
      ops.push({ id: 'filtrarMensaje', texto: 'Entregar el mensaje interceptado a este bando', disponible: true, motivo: '' });
    }
    if (diplomatico && g.fase !== 'desenlace') {
      ops.push({ id: 'mediarTregua', texto: 'Mediar y proponer una tregua', disponible: !enTregua(), motivo: enTregua() ? 'Ya hay una tregua activa' : '' });
      ops.push({ id: 'incitarBando', texto: 'Incitar al combate', disponible: g.fase !== 'guerraAbierta', motivo: 'Ya están en guerra abierta' });
    }
    if (lider && g.fase !== 'desenlace' && !g.cumbreCelebrada) {
      const puedeCumbre = reputacionBando('pueblo') >= 10 && reputacionBando('aldea') >= 10;
      ops.push({ id: 'cumbrePaz', texto: 'Organizar una cumbre de paz', disponible: puedeCumbre, motivo: puedeCumbre ? '' : 'Necesitas buena fama en ambos bandos (≥ 10)' });
    }
    ops.push({ id: 'espiarPlanes', texto: 'Sonsacar planes militares', disponible: true, motivo: '' });
    return ops;
  }

  function ejecutarConversacion(accionId, id) {
    const g = datos(), p = partida(), bando = bandoDePersonaje(id);
    const otro = bando === 'pueblo' ? 'aldea' : 'pueblo';
    const nombreB = g.facciones[bando].nombre;

    if (accionId === 'alistarse') {
      g.alistado = bando;
      sumarReputacionBando(bando, 15);
      sumarReputacionBando(otro, -10);
      g.facciones[bando].fuerza = lim(g.facciones[bando].fuerza + 4);
      Mente.aplicarEfecto(id, { opinion: 12, emociones: { confianza: 10 } });
      Estado.registrar({ tipo: 'sistema', titulo: `Te alistas en ${nombreB}` });
      return { texto: `${Mente.nombre(id)} asiente con firmeza: «Bienvenido a las filas de ${nombreB}».`, cambios: [{ texto: `Reputación ${nombreB} +15`, signo: 1 }] };
    }
    if (accionId === 'desertar') {
      g.alistado = null;
      g.desertorDe = bando;
      sumarReputacionBando(bando, -30);
      g.facciones[bando].moral = lim(g.facciones[bando].moral - 5);
      Mente.aplicarEfecto(id, { opinion: -25, emociones: { rabia: 20 } });
      Estado.registrar({ tipo: 'suceso', titulo: `Desertas de ${nombreB}` });
      return { texto: `${Mente.nombre(id)} te mira con desprecio: «Un desertor no merece volver aquí».`, cambios: [{ texto: `Reputación ${nombreB} -30`, signo: -1 }] };
    }
    if (accionId === 'entregarArmas') {
      const arma = Inventario.buscarEtiqueta('arma');
      if (!arma) return { texto: 'No llevas ningún arma encima.', cambios: [] };
      Inventario.quitar(arma);
      const pago = C().pagoArma + Math.round(tension() * 6);
      Inventario.sumarMonedas(pago);
      g.facciones[bando].recursos.armas = lim(g.facciones[bando].recursos.armas + 8);
      g.facciones[bando].fuerza = lim(g.facciones[bando].fuerza + 3);
      g.accionesJugador.armasEntregadas[bando]++;
      sumarReputacionBando(bando, 8);
      sumarTension(0.04);
      return { texto: `Entregas ${Inventario.conArticulo(arma.id)} a ${Mente.nombre(id)} y recibes ${pago} monedas.`, cambios: [{ texto: `Monedas +${pago}`, signo: 1 }, { texto: `Armas de ${nombreB} +8`, signo: 1 }] };
    }
    if (accionId === 'pedirMensaje') {
      const dest = bando === 'pueblo' ? 'sahira' : 'petra';
      const vivoDest = Mente.estado(dest) && Mente.estado(dest).estado === 'vivo' ? dest : id;
      g.mensajePendiente = { de: bando, para: otro, destinoId: vivoDest, dia: p.dia };
      return { texto: `${Mente.nombre(id)} sella un pliego y te lo confía: «Llévalo a ${Mente.nombre(vivoDest)} cuanto antes».`, cambios: [] };
    }
    if (accionId === 'entregarMensaje') {
      g.mensajePendiente = null;
      g.accionesJugador.mensajes++;
      const pago = C().pagoMensaje;
      Inventario.sumarMonedas(pago);
      sumarReputacionBando(bando, 10);
      return { texto: `${Mente.nombre(id)} lee el mensaje y te paga ${pago} monedas por la diligencia.`, cambios: [{ texto: `Monedas +${pago}`, signo: 1 }] };
    }
    if (accionId === 'filtrarMensaje') {
      g.mensajePendiente = null;
      g.accionesJugador.mensajes++;
      sumarReputacionBando(bando, 18);
      sumarReputacionBando(otro, -20);
      g.facciones[bando].fuerza = lim(g.facciones[bando].fuerza + 5);
      sumarTension(0.08);
      return { texto: `${Mente.nombre(id)} sonríe al leer los planes del bando contrario. «Esto vale oro».`, cambios: [{ texto: `Reputación ${nombreB} +18`, signo: 1 }] };
    }
    if (accionId === 'mediarTregua') {
      const prob = Util.limitar(0.4 + (p.stats.karma || 0) * 0.005 + reputacionBando(bando) * 0.004, 0.1, 0.9);
      if (azar(prob)) {
        g.treguaHastaDia = p.dia + C().diasTregua;
        g.accionesJugador.treguas++;
        sumarTension(-0.18);
        sumarReputacionBando(bando, 8);
        Vida.anadirNoticia({ texto: `Se ha acordado una tregua temporal hasta el día ${g.treguaHastaDia}.`, fiabilidad: 0.95, fuente: 'pregon', importante: true, clave: `guerra:tregua:${p.dia}` });
        return { texto: `${Mente.nombre(id)} acepta suspender los choques durante ${C().diasTregua} días.`, cambios: [{ texto: 'Tregua acordada', signo: 1 }] };
      }
      return { texto: `${Mente.nombre(id)} niega con la cabeza: «Ahora mismo no podemos bajar la guardia».`, cambios: [] };
    }
    if (accionId === 'incitarBando') {
      g.accionesJugador.incitaciones++;
      g.facciones[bando].moral = lim(g.facciones[bando].moral + 6);
      sumarTension(0.14);
      sumarReputacionBando(bando, 6);
      return { texto: `Tus palabras encienden los ánimos de ${Mente.nombre(id)} y de quienes escuchan alrededor.`, cambios: [{ texto: 'Tensión de guerra +14%', signo: -1 }] };
    }
    if (accionId === 'cumbrePaz') {
      g.cumbreCelebrada = true;
      const prob = Util.limitar(0.45 + (p.stats.fama || 0) * 0.004 + (p.stats.karma || 0) * 0.004, 0.15, 0.92);
      if (azar(prob)) {
        resolverDesenlace('cumbrePaz');
        return { texto: `Tras horas de diálogo entre el Pueblo y el Oasis, ambos bandos firman la paz.`, cambios: [{ texto: '¡Paz firmada!', signo: 1 }] };
      }
      sumarTension(0.1);
      return { texto: `La cumbre se rompe entre reproches mutuos. La tensión vuelve a subir.`, cambios: [{ texto: 'Cumbre fallida', signo: -1 }] };
    }
    if (accionId === 'espiarPlanes') {
      const prob = Util.limitar(0.45 + (p.stats.afinidadBosque || 0) * 0.003 + (Inventario.buscarEtiqueta('sigilo') ? 0.15 : 0), 0.15, 0.9);
      if (azar(prob)) {
        const f = g.facciones[bando];
        return { texto: `Sonsacas datos clave: ${f.nombre} tiene fuerza ${f.fuerza}, moral ${f.moral}, agua ${f.recursos.agua} y armas ${f.recursos.armas}.`, cambios: [] };
      }
      Mente.ajustarEmocion(id, 'confianza', -15);
      return { texto: `${Mente.nombre(id)} corta la charla en seco: «¿Por qué preguntas tanto?».`, cambios: [] };
    }
    return { texto: 'No ocurre nada.', cambios: [] };
  }

  /* =================================================================
   * VISTAS (resumen final y depuración)
   * ================================================================= */
  function vista() {
    const g = datos();
    if (!g) return null;
    return {
      fase: D.FASES[g.fase].nombre,
      faseId: g.fase,
      tension: Math.round(tension() * 100) + ' %',
      treguaHastaDia: enTregua() ? g.treguaHastaDia : '—',
      alistado: g.alistado || 'ninguno',
      reputacionBando: Object.assign({}, g.reputacionBando),
      desenlace: g.desenlace ? D.DESENLACES[g.desenlace].nombre : 'pendiente',
      bajas: { pueblo: g.bajas.pueblo.length, aldea: g.bajas.aldea.length },
      facciones: g.facciones,
    };
  }

  function resumenFinal() {
    const g = datos();
    if (!g) return [];
    const des = g.desenlace ? D.DESENLACES[g.desenlace].nombre : 'Sin resolver';
    return [
      { nombre: 'Estado de la guerra', valor: `${D.FASES[g.fase].nombre} (${Math.round(tension() * 100)} %)` },
      { nombre: 'Desenlace de la guerra', valor: des },
      { nombre: 'Bajas (Pueblo / Oasis)', valor: `${g.bajas.pueblo.length} / ${g.bajas.aldea.length}` },
      { nombre: 'Reputación (Pueblo / Oasis)', valor: `${g.reputacionBando.pueblo} / ${g.reputacionBando.aldea}` },
    ];
  }

  return {
    normalizar,
    tension,
    sumarTension,
    fase,
    fijarFase,
    enTregua,
    bandoDeZona,
    bandoDePersonaje,
    esLider,
    esGuerrero,
    reputacionBando,
    sumarReputacionBando,
    estadoReputacionBando,
    aplicarBajaGuerra,
    resolverDesenlace,
    sabotajesParaLugar,
    ejecutarSabotaje,
    opcionesConversacion,
    ejecutarConversacion,
    vista,
    resumenFinal,
  };
})();
