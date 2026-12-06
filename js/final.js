'use strict';
/* =====================================================================
 * final.js — La Noche del Despertar y Crónica Final (fase 7).
 *
 * Sustituye el final provisional por:
 *   1. La escena de decisión final en la noche del día 30 (o decisión
 *      autónoma del bosque si el jugador murió, fue encarcelado o desterrado).
 *   2. Generación de la crónica por capítulos combinando fragmentos según
 *      el estado del bosque, la guerra, los pueblos, los personajes y
 *      los secretos descubiertos.
 *   3. Finales tempranos (muerte, ejecución, destierro permanente, marcha).
 *   4. Guardado del final en el perfil para rejuego y futuro salón de fama.
 * ===================================================================== */

const Final = (() => {
  const D = DatosFinal;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const elegir = (lista, rng = Estado.aleatorio) => lista[Math.floor(rng() * lista.length)];

  function normalizar(p) {
    if (!esObjeto(p.huella)) p.huella = {};
    for (const k of ['robos', 'ayudas', 'delitosDescubiertos', 'muertesCausadas', 'combates', 'heridasSufridas', 'viajes', 'comercios']) {
      if (!Number.isFinite(p.huella[k])) p.huella[k] = 0;
    }
    const f = esObjeto(p.final) ? p.final : {};
    p.final = f;
    if (!['vivo', 'muerto', 'encarcelado', 'desterrado', 'marchado'].includes(f.estadoJugador)) f.estadoJugador = 'vivo';
    if (!['despertar', 'muerte', 'ejecucion', 'destierro', 'marcha', null].includes(f.causaFin)) f.causaFin = null;
    if (typeof f.motivoTemprano !== 'string') f.motivoTemprano = null;
    if (typeof f.decisionBosque !== 'string') f.decisionBosque = null;
    if (f.exitoBosque !== true && f.exitoBosque !== false) f.exitoBosque = null;
    if (!esObjeto(f.generado)) f.generado = null;
  }

  function datos() {
    const p = partida();
    if (!p) return null;
    if (!p.final) normalizar(p);
    return p.final;
  }

  function marcarTemprano(causa, motivo) {
    const f = datos();
    if (!f) return;
    f.causaFin = causa;
    f.motivoTemprano = motivo || '';
    if (causa === 'muerte' || causa === 'ejecucion') f.estadoJugador = 'muerto';
    else if (causa === 'destierro') f.estadoJugador = 'desterrado';
    else if (causa === 'marcha') f.estadoJugador = 'marchado';
  }

  function contextoEvaluacion() {
    const p = partida();
    const f = datos();
    const g = p.guerra || { fase: 'pazTensa', desenlace: null, reputacionBando: { pueblo: 0, aldea: 0 }, accionesJugador: { armasEntregadas: { pueblo: 0, aldea: 0 }, sabotajes: 0, mensajes: 0, treguas: 0, lideresAsesinados: 0, incitaciones: 0 }, bajas: { pueblo: [], aldea: [] }, alistado: null, desertorDe: null };
    const esp = typeof Espiritu !== 'undefined' ? Espiritu.vista() : { emociones: { calma: 50, inquietud: 30, rabia: 15, esperanza: 45 }, opinion: 0, hechos: { talas: 0, ayudas: 0, ofrendas: 0, ignorado: 0 }, emocionDominante: 'calma' };
    const bnd = typeof Banda !== 'undefined' ? Banda.vista() : { reputacion: 0, miembro: false, traicionado: false, traficoCortado: false, estado: 'neutral' };
    const con = {};
    if (typeof DatosConocimiento !== 'undefined') {
      for (const pz of DatosConocimiento.PIEZAS) con[pz.id] = !!p.flags['conocimiento_' + pz.id];
    }
    const repZonas = {};
    for (const z of DatosBiomas.ORDEN) repZonas[z] = Justicia.zona(z).valor;
    const destierrosActivos = Object.values((p.justicia && p.justicia.reputacion) || {}).filter((r) => r.destierro > p.dia).length;
    const valeria = Mente.estado('valeria');
    return {
      dia: p.dia,
      diasTotales: p.diasTotales,
      afinidad: p.stats.afinidadBosque || 0,
      lealtadPueblos: p.stats.lealtadPueblos || 0,
      valentia: p.stats.valentia || 0,
      karma: p.stats.karma || 0,
      fama: p.stats.fama || 0,
      monedas: Number(p.flags.monedas) || 0,
      causaFin: f.causaFin,
      estadoJugador: f.estadoJugador,
      decisionBosque: f.decisionBosque,
      exitoBosque: f.exitoBosque,
      guerra: Object.assign({}, g, { tension: typeof Guerra !== 'undefined' ? Guerra.tension() : 0.15 }),
      repBando: g.reputacionBando || { pueblo: 0, aldea: 0 },
      repZonas,
      destierrosActivos,
      espiritu: esp,
      banda: bnd,
      conocimiento: con,
      piezas: Object.values(con).filter(Boolean).length,
      huella: p.huella || {},
      tieneAmuleto: !!Inventario.buscarEtiqueta('amuleto'),
      tieneMedicina: !!Inventario.buscarEtiqueta('medicina'),
      tieneArma: !!Inventario.buscarEtiqueta('arma'),
      tieneFuego: !!Inventario.buscarEtiqueta('fuego'),
      tieneSigilo: !!Inventario.buscarEtiqueta('sigilo'),
      valeriaViva: !!(valeria && valeria.estado === 'vivo' && valeria.opinion >= 0),
    };
  }

  /* =================================================================
   * 1) LA NOCHE DEL DESPERTAR
   * ================================================================= */
  function puedeElegirDespertar() {
    const f = datos(), p = partida();
    if (!f || !p) return false;
    if (f.causaFin && f.causaFin !== 'despertar') return false;
    if (f.estadoJugador !== 'vivo') return false;
    if (Justicia.zona('bosque').destierro > p.dia) return false;
    return true;
  }

  function opcionesDespertar() {
    const ctx = contextoEvaluacion();
    const res = [];
    D.OPCIONES_BOSQUE.forEach((op, indice) => {
      const motivo = op.requisitos(ctx);
      if (op.oculta && motivo) return;
      res.push({
        id: op.id,
        indice,
        texto: op.texto,
        disponible: !motivo,
        motivo,
        probabilidad: !motivo ? op.probabilidad(ctx) : null,
      });
    });
    if (!res.some((o) => o.disponible)) {
      res.push({ id: 'crecer', indice: -1, texto: 'Observar en silencio lo que decide el bosque', disponible: true, motivo: '', probabilidad: 0.7 });
    }
    return res;
  }

  function vistaDespertar() {
    const ctx = contextoEvaluacion();
    const desp = typeof Mundo !== 'undefined' && Mundo.despertar != null ? Mundo.despertar : 0.6;
    const tono = ctx.espiritu.opinion >= 20
      ? 'El Claro de los susurros resplandece con una luz verde y serena. El Espíritu del Bosque te llama por última vez antes del alba.'
      : ctx.espiritu.opinion <= -15
        ? 'Las raíces golpean la tierra bajo la luna de la trigésima noche. El Espíritu del Bosque aguarda, tenso e implacable.'
        : 'Ha llegado la noche del trigésimo día. Todo el Bosque Callado contiene el aliento bajo un resplandor antiguo.';
    const guerraNota = ctx.guerra.desenlace === 'pazFirmada'
      ? '\nLa paz recién firmada entre los pueblos suaviza el aire.'
      : ctx.guerra.tension >= 0.7
        ? '\nEl eco de la guerra abierta sacude los troncos alrededor del claro.'
        : '';
    return {
      id: 'noche-despertar',
      titulo: 'La Noche del Despertar',
      tipoNombre: 'Decisión final',
      tipoColor: desp >= 0.6 ? '#4f9a6a' : '#8b6fd6',
      texto: tono + guerraNota + `\nHas reunido ${ctx.piezas} de ${DatosConocimiento.PIEZAS.length} secretos del bosque.`,
      opciones: opcionesDespertar(),
    };
  }

  function aplicarDecisionBosque(indiceOId, forzarExito = null) {
    const ctx = contextoEvaluacion();
    const f = datos();
    const op = typeof indiceOId === 'string'
      ? D.OPCIONES_BOSQUE.find((o) => o.id === indiceOId)
      : D.OPCIONES_BOSQUE[indiceOId];
    const elegida = op || D.OPCIONES_BOSQUE.find((o) => o.id === 'crecer');
    const prob = elegida.probabilidad(ctx);
    const exito = forzarExito !== null ? !!forzarExito : Estado.aleatorio() < prob;

    f.causaFin = 'despertar';
    f.decisionBosque = elegida.id;
    f.exitoBosque = exito;

    if (typeof Espiritu !== 'undefined') {
      if (elegida.id === 'destruir') Espiritu.registrarAccionBosque('dano');
      else if (['calmar', 'pacto', 'liberar'].includes(elegida.id)) Espiritu.registrarAccionBosque('ayuda');
    }

    const rama = exito ? elegida.exito : elegida.fallo;
    Estado.registrar({ tipo: 'historia', titulo: `Noche del Despertar: ${rama.titulo}`, texto: rama.texto });
    return {
      titulo: rama.titulo,
      tipoNombre: 'Desenlace',
      tipoColor: exito ? '#4f9a6a' : '#c9553f',
      texto: rama.texto,
      probabilidad: prob,
      exito,
      cambios: [{ texto: `${elegida.id}: ${exito ? 'éxito' : 'desenlace torcido'}`, signo: exito ? 1 : -1, especial: true }],
    };
  }

  function decisionAutonomaBosque() {
    const ctx = contextoEvaluacion();
    const f = datos();
    if (!f.causaFin) f.causaFin = 'despertar';
    if (ctx.espiritu.emociones.rabia >= 60 || ctx.guerra.tension >= 0.72) {
      f.decisionBosque = 'crecer';
      f.exitoBosque = false;
    } else if (ctx.guerra.desenlace === 'pazFirmada' && ctx.espiritu.opinion >= 10) {
      f.decisionBosque = 'calmar';
      f.exitoBosque = true;
    } else {
      f.decisionBosque = 'crecer';
      f.exitoBosque = Estado.aleatorio() < 0.6;
    }
    return f.decisionBosque;
  }

  /* =================================================================
   * 2) TÍTULOS Y GENERADOR DE CRÓNICA POR CAPÍTULOS
   * ================================================================= */
  function evaluarTitulos(ctx = contextoEvaluacion()) {
    return D.TITULOS.map((t) => ({ id: t.id, nombre: t.nombre, desc: t.desc, cumple: !!t.test(ctx) }));
  }

  function elegirTitulo(ctx) {
    return D.TITULOS.find((t) => t.test(ctx)) || D.TITULOS[D.TITULOS.length - 1];
  }

  function nombreFinal(ctx) {
    if (ctx.causaFin && ctx.causaFin !== 'despertar') {
      return D.NOMBRE_TEMPRANO[ctx.causaFin] || 'Un final anticipado';
    }
    const claveB = `${ctx.decisionBosque || 'ausente'}_${ctx.exitoBosque === false ? 'fail' : 'ok'}`;
    const nb = D.NOMBRE_BOSQUE[claveB] || 'El destino del claro';
    const ng = D.NOMBRE_GUERRA[ctx.guerra.desenlace] || 'el valle en suspenso';
    return `${nb}, ${ng}`;
  }

  function bloqueBosque(ctx, rng) {
    const fr = D.FRAGMENTOS;
    const nivel = ctx.afinidad >= 25 ? 'alto' : ctx.afinidad <= -10 ? 'bajo' : 'medio';
    const lineas = [elegir(fr.bosqueIntro[nivel], rng)];

    if (ctx.causaFin && ctx.causaFin !== 'despertar') {
      lineas.push('No estuviste en el claro la trigésima noche; las raíces decidieron su propio rumbo sin tu mano.');
    } else {
      const op = D.OPCIONES_BOSQUE.find((o) => o.id === ctx.decisionBosque);
      if (op) lineas.push((ctx.exitoBosque !== false ? op.exito : op.fallo).texto);
    }

    const dom = ctx.espiritu.emocionDominante || 'calma';
    if (fr.espirituEstado[dom]) lineas.push(fr.espirituEstado[dom]);

    if (ctx.piezas >= 6) {
      lineas.push(`Reuniste ${ctx.piezas} secretos antiguos del bosque y viste las contradicciones entre las viejas versiones.`);
    } else if (ctx.piezas > 0) {
      lineas.push(`Lograste descifrar ${ctx.piezas} de los ${DatosConocimiento.PIEZAS.length} secretos que explican el despertar del claro.`);
    } else {
      lineas.push('Los motivos más profundos del despertar quedaron ocultos entre la corteza y las leyendas.');
    }
    return lineas.join('\n\n');
  }

  function bloqueGuerra(ctx) {
    const g = ctx.guerra;
    const desId = g.desenlace;
    const infoDes = desId && DatosGuerra.DESENLACES[desId];
    const lineas = [];
    if (infoDes) {
      lineas.push(`${infoDes.nombre}. ${infoDes.resumen}`);
    } else {
      lineas.push(`El conflicto quedó en fase de ${DatosGuerra.FASES[g.fase].nombre.toLowerCase()} (tensión al ${Math.round(g.tension * 100)} %).`);
    }

    const aj = g.accionesJugador;
    const fr = D.FRAGMENTOS.guerraInfluencia;
    if (desId === 'pazFirmada' && (aj.treguas > 0 || (ctx.repBando.pueblo >= 15 && ctx.repBando.aldea >= 15))) {
      lineas.push(fr.pazJugador);
    } else if (aj.lideresAsesinados > 0) {
      lineas.push(fr.asesinoLider);
    } else if (aj.sabotajes > 0) {
      lineas.push(fr.saboteador);
    } else if ((aj.armasEntregadas.pueblo + aj.armasEntregadas.aldea) > 0) {
      lineas.push(fr.armador);
    } else {
      lineas.push(fr.espectador);
    }

    const bajasP = (g.bajas.pueblo || []).length;
    const bajasA = (g.bajas.aldea || []).length;
    if (bajasP + bajasA > 0) {
      lineas.push(`La contienda dejó ${bajasP} baja${bajasP === 1 ? '' : 's'} en el Pueblo y ${bajasA} en la Aldea del Oasis. Los niños permanecieron a salvo en ambos lados.`);
    } else {
      lineas.push('El conflicto se resolvió sin grandes listas de caídos en los caminos.');
    }
    return lineas.join('\n\n');
  }

  function bloquePueblos(ctx) {
    const p = partida();
    const cargos = (p.mundo && p.mundo.cargos) || {};
    const nombreTitular = (k, def) => (cargos[k] && cargos[k].titular ? Mente.nombre(cargos[k].titular) : def);

    const alc = nombreTitular('alcalde', 'un concejo provisional');
    const jefa = nombreTitular('jefaOasis', 'un consejo de ancianos');
    const roto = nombreTitular('liderRotos', 'nadie en concreto');

    const puebloTxt = `En el Pueblo, ${alc} quedó al frente del concejo. Tu reputación allí terminó como ${Justicia.estadoReputacion('pueblo')} (fama de bando: ${ctx.repBando.pueblo}).`;
    const aldeaTxt = `En la Aldea del Oasis, ${jefa} sostuvo el rumbo de las caravanas y del agua (reservas de agua al ${ctx.guerra.facciones.aldea.recursos.agua} %, fama de bando: ${ctx.repBando.aldea}).`;
    const ruinasTxt = `En las Ruinas, ${roto} mantuvo a los Rotos entre los muros rotos; tu trato con la banda quedó en estado «${ctx.banda.estado}»${ctx.banda.traficoCortado ? ' tras cortar el tráfico de armas de Malcor' : ''}.`;
    return [puebloTxt, aldeaTxt, ruinasTxt].join('\n\n');
  }

  function bloquePersonajes(rng) {
    const fr = D.FRAGMENTOS;
    const lineas = [];
    for (const d of DatosPersonajes.LISTA) {
      if (d.figurante) continue;
      const st = Mente.estado(d.id);
      if (!st) continue;
      const nombre = d.nombre;
      const zona = DatosPersonajes.ZONAS[d.zona] || 'el valle';
      const oficio = Vida.oficio(d.id);
      if (Mente.esNino(d.id)) {
        const tpl = elegir(fr.epilogosNinos, rng);
        lineas.push(tpl.replace(/\{nombre\}/g, nombre));
        continue;
      }
      if (st.estado !== 'vivo') {
        const tpl = fr.epilogosEstados[st.estado] || fr.epilogosEstados.desaparecido;
        lineas.push(tpl.replace(/\{nombre\}/g, nombre).replace(/\{oficio\}/g, oficio).replace(/\{zona\}/g, zona));
        continue;
      }
      const o = st.opinion;
      const tono = o >= 45 ? 'carino' : o >= 15 ? 'amable' : o <= -45 ? 'odio' : o <= -15 ? 'hostil' : 'neutral';
      let texto = fr.epilogosVivos[tono]
        .replace(/\{nombre\}/g, nombre)
        .replace(/\{oficio\}/g, oficio)
        .replace(/\{zona\}/g, zona);
      if (st.vida && st.vida.pareja && Mente.definicion(st.vida.pareja)) {
        texto += ` Comparte sus días con ${Mente.nombre(st.vida.pareja)}.`;
      }
      lineas.push(texto);
    }
    return lineas.join('\n');
  }

  function bloqueTu(ctx, titulo) {
    const p = partida();
    const rol = Estado.obtenerRol(p.rolOculto);
    const lineas = [];
    if (ctx.causaFin && ctx.causaFin !== 'despertar' && p.final.motivoTemprano) {
      lineas.push(p.final.motivoTemprano);
    }
    lineas.push(`La historia te recordará como ${Estado.perfil.nombre}, ${titulo.nombre}. ${titulo.desc}`);
    if (rol) {
      lineas.push(p.rolRevelado
        ? `Descubriste tu verdadero origen: ${rol.nombre}.`
        : `Nunca llegaste a descubrir tu verdadero origen (${rol.nombre}).`);
    }
    return lineas.join('\n\n');
  }

  function estadisticasHuella(ctx) {
    const h = ctx.huella;
    const g = ctx.guerra;
    const bando = g.alistado ? (g.alistado === 'pueblo' ? 'El Pueblo' : 'La Aldea del Oasis')
      : g.desertorDe ? `Desertor de ${g.desertorDe}` : 'Ninguno';
    return [
      { nombre: 'Días vividos', valor: `${ctx.dia} de ${ctx.diasTotales}` },
      { nombre: 'Secretos del bosque', valor: `${ctx.piezas} de ${DatosConocimiento.PIEZAS.length}` },
      { nombre: 'Muertes causadas', valor: h.muertesCausadas || 0 },
      { nombre: 'Robos logrados', valor: h.robos || 0 },
      { nombre: 'Ayudas prestadas', valor: h.ayudas || 0 },
      { nombre: 'Delitos descubiertos', valor: h.delitosDescubiertos || 0 },
      { nombre: 'Monedas finales', valor: ctx.monedas },
      { nombre: 'Bando servido', valor: bando },
      { nombre: 'Reputación Pueblo / Oasis', valor: `${ctx.repBando.pueblo} / ${ctx.repBando.aldea}` },
      { nombre: 'Reputación con los Rotos', valor: `${ctx.banda.reputacion} (${ctx.banda.estado})` },
      { nombre: 'Semilla de la partida', valor: partida().semilla },
    ];
  }

  function generarCronica(forzarRegenerar = false) {
    const p = partida(), f = datos();
    if (!p || !f) return null;
    if (f.generado && !forzarRegenerar) return f.generado;

    if (!f.causaFin) f.causaFin = 'despertar';
    if (f.causaFin === 'despertar' && !f.decisionBosque) decisionAutonomaBosque();
    if (typeof Guerra !== 'undefined' && p.guerra && !p.guerra.desenlace) {
      Guerra.resolverDesenlace(f.causaFin === 'despertar' ? 'diaFinal' : 'temprano');
    }

    const ctx = contextoEvaluacion();
    const rng = Util.crearRNG(((p.semilla >>> 0) ^ Estado.hashTexto(`final:${f.causaFin}:${f.decisionBosque}:${ctx.dia}`)) >>> 0);
    const titulo = elegirTitulo(ctx);
    const nombre = nombreFinal(ctx);

    const capitulos = [
      { id: 'bosque', titulo: 'El Bosque', texto: bloqueBosque(ctx, rng) },
      { id: 'guerra', titulo: 'La Guerra', texto: bloqueGuerra(ctx) },
      { id: 'pueblos', titulo: 'Los Pueblos', texto: bloquePueblos(ctx) },
      { id: 'personajes', titulo: 'Los Personajes', texto: bloquePersonajes(rng) },
      { id: 'tu', titulo: 'Tú y tu huella', texto: bloqueTu(ctx, titulo) },
    ];

    const stats = estadisticasHuella(ctx);
    f.generado = {
      clave: `${f.causaFin}:${f.decisionBosque || 'none'}:${ctx.guerra.desenlace || 'none'}:${titulo.id}`,
      nombreFinal: nombre,
      tituloId: titulo.id,
      tituloNombre: titulo.nombre,
      causaFin: f.causaFin,
      dia: ctx.dia,
      diasTotales: ctx.diasTotales,
      nombreJugador: Estado.perfil ? Estado.perfil.nombre : 'Viajero',
      especie: Estado.perfil ? Perfiles.obtenerEspecie(Estado.perfil.especie).nombre : '',
      capitulos,
      estadisticas: stats,
      fecha: Date.now(),
    };
    return f.generado;
  }

  /* =================================================================
   * 3) SIMULACIÓN DE N PARTIDAS PARA DEPURACIÓN Y EQUILIBRIO
   * ================================================================= */
  function simularPartidas(n = 20) {
    const pActual = partida();
    const perfilActual = Estado.perfil;
    const copia = JSON.stringify(pActual);
    const resultados = [];

    for (let i = 0; i < n; i++) {
      const semilla = (202600 + i * 7919) >>> 0;
      const especie = Perfiles.ESPECIES[i % Perfiles.ESPECIES.length].id;
      const pf = { id: 'sim' + i, nombre: 'Sim' + i, especie, color: '#b8463c', creada: semilla };
      const sim = { dia: 1, diasTotales: 30, semilla, rng: semilla, jugador: { x: 1568, y: 1376, dir: 'abajo' } };
      Estado.activar(sim, pf);

      // Diferentes estilos de jugador para comprobar variedad
      const perfilEstilo = i % 5;
      if (perfilEstilo === 0) {
        Estado.aplicarEfectos({ stats: { afinidadBosque: 35, karma: 20 } });
        Conocimiento.descubrir('origenDespertar');
        Conocimiento.descubrir('pactoOlvidado');
        Guerra.sumarReputacionBando('pueblo', 25);
        Guerra.sumarReputacionBando('aldea', 25);
      } else if (perfilEstilo === 1) {
        Estado.aplicarEfectos({ stats: { valentia: 30, karma: -25 } });
        Estado.sumarHuella('robos', 4);
        Banda.sumarReputacion(40);
        sim.banda.miembro = true;
      } else if (perfilEstilo === 2) {
        Estado.aplicarEfectos({ stats: { valentia: 35, afinidadBosque: -25 } });
        Inventario.dar('antorcha');
        Guerra.sumarTension(0.45);
        Guerra.sumarReputacionBando('pueblo', 30);
      } else if (perfilEstilo === 3) {
        Conocimiento.descubrir('selloAntiguo');
        Conocimiento.descubrir('vozBosque');
        Conocimiento.descubrir('vinculoRaices');
        Conocimiento.descubrir('profeciaCeniza');
        Estado.aplicarEfectos({ stats: { afinidadBosque: 25 } });
      } else {
        Estado.sumarHuella('ayudas', 4);
        Estado.aplicarEfectos({ stats: { karma: 20 } });
        Guerra.sumarReputacionBando('aldea', 30);
      }

      Vida.simularRapido(90);
      if (puedeElegirDespertar()) {
        const disp = opcionesDespertar().filter((o) => o.disponible);
        const elegida = disp[Math.floor(Estado.aleatorio() * disp.length)];
        aplicarDecisionBosque(elegida.id);
      } else {
        decisionAutonomaBosque();
      }
      const cr = generarCronica(true);
      resultados.push({
        partida: i + 1,
        semilla,
        nombreFinal: cr.nombreFinal,
        titulo: cr.tituloNombre,
        bosque: sim.final.decisionBosque,
        guerra: sim.guerra.desenlace,
      });
    }

    // Restaurar partida real sin alterarla
    Estado.activar(JSON.parse(copia), perfilActual);
    return resultados;
  }

  return {
    normalizar,
    datos,
    marcarTemprano,
    contextoEvaluacion,
    puedeElegirDespertar,
    opcionesDespertar,
    vistaDespertar,
    aplicarDecisionBosque,
    decisionAutonomaBosque,
    evaluarTitulos,
    generarCronica,
    simularPartidas,
  };
})();
