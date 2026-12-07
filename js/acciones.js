'use strict';
/* =====================================================================
 * acciones.js — Acciones libres del jugador (fase 4).
 *
 * Reglas generales: probabilidad de éxito y de ser descubierto a partir de
 * la acción (datos-acciones.js), las etiquetas del objeto, el estado del
 * objetivo, la hora, la zona, los testigos y guardias, su personalidad,
 * tus stats, tu especie y tu reputación. No hay reglas por objeto.
 * Todo pasa por Mente.registrar y usa el generador de la partida.
 * ===================================================================== */

const Acciones = (() => {
  const D = DatosAcciones;
  const forzado = { exito: null, visto: null };   // depuración

  const casaCercaDe = (id) => {
    const casa = Agendas.casaDe(id), u = Mente.estado(id).ubicacion;
    return Math.hypot(casa.x - u.x, casa.y - u.y) <= ConfigMundo.objetos.radioCasa;
  };

  /** Duerme: de noche y habiendo decidido descansar (datos de rutina de la 3B). */
  function dormido(id) {
    const st = Mente.estado(id), p = Estado.partida;
    return !!st && !!st.vida && st.estado === 'vivo' && p.momento === 'noche' &&
      !st.vida.viaje && st.vida.accion === 'descansar' && !st.marcas.despierto;
  }

  /** Dónde ocurre la acción (la casa, si se trata de entrar en ella). */
  function lugarDe(accionId, id) {
    const u = Mente.estado(id).ubicacion;
    if (accionId !== 'entrarCasa') return { zona: u.zona, x: u.x, y: u.y };
    const c = Agendas.casaDe(id);
    return { zona: c.zona, x: c.x, y: c.y };
  }

  const testigosPosibles = (lugar, id) => Mente.presentes(lugar).filter((x) => x !== id && !dormido(x));

  function estadosDe(accionId, id) {
    const st = Mente.estado(id);
    const duerme = dormido(id);
    const res = [duerme ? 'dormido' : 'despierto'];
    if (Inventario.lleva(id, 'arma') || Agendas.esAutoridad(id)) res.push('armado');
    if (st.emociones.miedo >= 55) res.push('asustado');
    if (st.estado === 'herido') res.push('herido');
    if (testigosPosibles(lugarDe(accionId, id), id).length) res.push('acompanado');
    res.push(st.estado === 'vivo' && casaCercaDe(id) ? 'enCasa' : 'fuera');
    if (Justicia.secreto(id)) res.push('conSecreto');
    return res;
  }

  /** ¿Se puede usar este objeto (o ninguno) en la acción? */
  function sirve(accionId, inst) {
    const a = D.ACCIONES[accionId];
    if (a.objeto === 'no') return !inst;
    if (!inst) return a.objeto !== 'obligatorio';
    return !a.exige || a.exige.some((e) => Inventario.tiene(inst, e));
  }

  /**
   * @returns {{ exito: number, descubrir: number, testigos: number }}
   *   descubrir = que alguien sepa que fuiste tú (testigos o la propia víctima)
   */
  function probabilidades(accionId, id, inst = null) {
    const a = D.ACCIONES[accionId];
    const st = Mente.estado(id), p = Estado.partida;
    let e = a.exito, t = a.descubrir;
    const sumar = (m, k = 1) => { if (m) { e += (m.e || 0) * k; t += (m.d || 0) * k; } };

    // Objeto
    if (inst) {
      const d = Inventario.def(inst.id), calidad = d.calidad || 1;
      let util = !!a.plantado;
      for (const etiqueta of d.etiquetas) {
        const m = a.etiquetas && a.etiquetas[etiqueta];
        if (m) { util = true; e += (m.e || 0) * calidad; t += m.d || 0; }
      }
      if (!util) sumar(a.inadecuado || D.INADECUADO);
    } else sumar(a.sinObjeto);

    // Estado del objetivo, momento, zona y personalidad
    const lugar = lugarDe(accionId, id);
    if (a.sobre === 'vivo') {
      for (const k of estadosDe(accionId, id)) sumar(a.estados && a.estados[k]);
      for (const [r, m] of Object.entries(a.rasgos || {})) sumar(m, (st.personalidad[r] || 0.5) - 0.5);
    }
    sumar(D.MOMENTOS[p.momento]);
    sumar(D.ZONAS[lugar.zona]);

    // Testigos y guardias
    const cerca = testigosPosibles(lugar, id);
    if (cerca.length) t += Math.min(D.TESTIGOS.tope, cerca.length * D.TESTIGOS.porCadaUno);
    else t += D.TESTIGOS.nadie;
    if (cerca.some((x) => Agendas.esAutoridad(x))) sumar(D.TESTIGOS.guardia);

    // Jugador: stats, especie, equipo y reputación
    for (const [k, f] of Object.entries(a.stats || {})) e += (p.stats[k] || 0) * f;
    const esp = D.ESPECIES[Estado.perfil.especie] || {};
    if (a.sigilo) { e += esp.sigiloE || 0; t += esp.sigiloD || 0; }
    if (a.fuerza) e += esp.fuerzaE || 0;
    for (const [etiqueta, m] of Object.entries(D.PASIVAS)) {
      if (!Inventario.buscarEtiqueta(etiqueta) || (inst && Inventario.tiene(inst, etiqueta))) continue;
      if (a.sigilo) sumar(m);
    }
    if (p.flags.herido && a.fuerza) e -= 0.15;
    sumar(D.REPUTACION[Justicia.estadoReputacion(lugar.zona)]);

    e = Util.limitar(e, 0.02, 0.98);
    t = Util.limitar(t, 0.02, 0.98);

    // La propia víctima puede saber que fuiste tú
    const despierta = a.sobre === 'vivo' && !dormido(id) && (accionId !== 'entrarCasa' || casaCercaDe(id));
    const vSabe = {
      siempre: [1, 1], siFalla: [0, despierta ? 0.8 : 0.35], siDespierto: despierta ? [1, 1] : [0, 0.5],
      siFallaDespierto: [0, despierta ? 1 : 0.4],
    }[a.seEntera] || [0, 0];
    const pv = e * vSabe[0] + (1 - e) * vSabe[1];
    // Si la víctima lo sabe por la propia acción (soborno, chantaje), la cifra es la de terceros
    const descubrir = a.seEntera === 'siempre' ? t : Util.limitar(1 - (1 - t) * (1 - pv), 0.02, 0.99);
    return { exito: e, descubrir, testigos: t, victima: vSabe };
  }

  /** Mejor objeto del inventario para una acción (para la lista de acciones). */
  function mejorOpcion(accionId, id) {
    let mejor = null;
    for (const inst of [null, ...Inventario.lista()]) {
      if (!sirve(accionId, inst)) continue;
      const pr = probabilidades(accionId, id, inst);
      const valor = pr.exito - pr.descubrir * 0.5;
      if (!mejor || valor > mejor.valor) mejor = { inst, pr, valor };
    }
    return mejor;
  }

  /** Por qué no se puede intentar ('' = sí se puede). */
  function motivo(accionId, id) {
    const a = D.ACCIONES[accionId];
    const st = Mente.estado(id);
    if (Mente.esNino(id) && (a.delito || a.fuerza || a.plantado || a.noNinos)) return 'Es un niño: no puedes hacerle esto';
    if (!mejorOpcion(accionId, id)) return a.exige ? 'Necesitas veneno' : 'Necesitas un objeto';
    if (accionId === 'robarMonedas' && st.vida.monedas <= 0) return 'No lleva ni una moneda';
    if (accionId === 'robarObjeto' && !st.inventario.length) return 'No lleva nada encima';
    if (accionId === 'sobornar' && Inventario.monedas() < 5 && !Inventario.buscarEtiqueta('valioso')) return 'Necesitas 5 monedas o algo valioso';
    return '';
  }

  /* =================================================================
   * EFECTOS al salir bien (cada uno devuelve texto extra)
   * ================================================================= */
  const enteroEntre = (a, b) => a + Math.floor(Estado.aleatorio() * (b - a + 1));

  function botin(lista, i, victima) {
    const x = lista.splice(i, 1)[0];
    x.robadoA = victima;
    Inventario.dar(x);
    return Inventario.conArticulo(x.id);
  }

  const EFECTOS = {
    robarMonedas({ id }) {
      const v = Mente.estado(id).vida;
      const n = Math.min(v.monedas, enteroEntre(2, 8));
      v.monedas -= n;
      Inventario.sumarMonedas(n);
      return `Te llevas ${n} monedas.`;
    },
    robarObjeto({ id }) {
      const lista = Inventario.de(id);
      if (!lista.length) return 'Pero no lleva nada.';
      if (!Inventario.libre()) return 'Pero no te cabe nada más.';
      return `Te llevas ${botin(lista, Math.floor(Estado.aleatorio() * lista.length), id)}.`;
    },
    sobornar({ id, inst }) {
      const st = Mente.estado(id);
      if (inst && Inventario.tiene(inst, 'valioso')) { Inventario.quitar(inst); st.inventario.push(inst); }
      else { Inventario.sumarMonedas(-5); st.vida.monedas += 5; }
      Mente.aplicarEfecto(id, { opinion: 20, emociones: { confianza: 10 } });
      st.marcas.sobornado = true;
      if (Agendas.esAutoridad(id)) {
        for (const d of Estado.partida.justicia.delitos) if (!d.cerrado && d.sospechas.jugador) Justicia.sospechar(d, 'jugador', -40);
        for (const z of Object.values(Estado.partida.justicia.reputacion)) z.recompensa = 0;
        return 'De lo tuyo, la guardia mirará hacia otro lado.';
      }
      for (const d of Estado.partida.justicia.delitos) {
        const i = d.testigos.indexOf(id);
        if (i >= 0) d.testigos.splice(i, 1);
      }
      return 'Si sabía algo de ti, ya no lo sabe.';
    },
    chantajear({ id }) {
      const v = Mente.estado(id).vida;
      const n = Math.min(v.monedas, enteroEntre(4, 10));
      v.monedas -= n;
      Inventario.sumarMonedas(n);
      Mente.ajustarEmocion(id, 'miedo', 25);
      return `Sacas ${n} monedas.`;
    },
    espiar({ id }) {
      const st = Mente.estado(id);
      Justicia.apuntarSecreto(id);
      const rec = Mente.rumorParaJugador(id);
      let texto = `Lleva encima: ${st.inventario.map((i) => Inventario.nombre(i.id)).join(', ') || 'nada'}; unas ${st.vida.monedas} monedas.`;
      if (rec) {
        Mente.marcarContado(id, rec);
        const que = Mente.capitalizar(Mente.describir(rec, { hablante: id }));
        Mente.apuntarRumor(rec, `Escuchas a ${Mente.nombre(id)}`, `«${que}».`);
        texto += ` Y le oyes murmurar: «${que}».`;
      }
      return texto;
    },
    registrar({ id }) {
      const st = Mente.estado(id);
      Justicia.apuntarSecreto(id);
      return `Encuentras: ${st.inventario.map((i) => Inventario.nombre(i.id)).join(', ') || 'nada'}; ${st.vida.monedas} monedas.`;
    },
    envenenar({ id, inst, delito }) {
      Justicia.envenenar(id, inst, { delito });
      return '';
    },
    herir({ id }) {
      Mente.cambiarEstado(id, 'herido', { dias: enteroEntre(2, 4) });
      Mente.ajustarEmocion(id, 'miedo', 35);
      return '';
    },
    matar({ id, lugar, delito }) {
      Justicia.dejarCuerpo(id, delito);
      // El suceso ya lo ha registrado "intentar" (con sus testigos)
      Mente.cambiarEstado(id, 'muerto', { x: lugar.x, y: lugar.y, zona: lugar.zona });
      return '';
    },
    saquearCasa({ id }) {
      const st = Mente.estado(id);
      const partes = [];
      if (st.casa.length && Inventario.libre()) partes.push(botin(st.casa, Math.floor(Estado.aleatorio() * st.casa.length), id));
      const n = Math.min(st.vida.monedas, enteroEntre(0, 6));
      if (n) { st.vida.monedas -= n; Inventario.sumarMonedas(n); partes.push(`${n} monedas`); }
      return partes.length ? `Sales con ${partes.join(' y ')}.` : 'No encuentras nada que valga la pena.';
    },
    plantar({ id, inst }) {
      Inventario.quitar(inst);
      Inventario.de(id).push(inst);
      Justicia.plantarObjeto(id, inst);
      return '';
    },
    saquearCuerpo({ id }) {
      const st = Mente.estado(id);
      const partes = [];
      while (st.inventario.length && Inventario.libre()) partes.push(botin(st.inventario, 0, id));
      if (st.vida.monedas) { partes.push(`${st.vida.monedas} monedas`); Inventario.sumarMonedas(st.vida.monedas); st.vida.monedas = 0; }
      return partes.length ? `Te llevas ${partes.join(', ')}.` : 'No llevaba nada.';
    },
    esconderCuerpo({ id }) {
      const c = Justicia.cuerpo(id);
      c.estado = 'oculto';
      const d = Estado.partida.justicia.delitos.find((x) => x.n === c.delito);
      // Sin cuerpo, las pruebas del lugar se enfrían
      if (d) d.pruebas = d.pruebas.filter((x) => x.hallada || x.tipo === 'plantado' || Estado.aleatorio() < 0.4);
      return '';
    },
  };

  /* =================================================================
   * INTENTAR
   * ================================================================= */
  function testigosReales(lugar, id) {
    const res = testigosPosibles(lugar, id);
    if (res.length) return res;
    // Alguien que pasaba más lejos
    const lejos = Mente.presentes({ x: lugar.x, y: lugar.y, radio: 360 }).filter((x) => x !== id && !dormido(x));
    return lejos.slice(0, 1);
  }

  /**
   * Intenta una acción.
   * @returns resultado para Dialogo.mostrarResultado (+ tiempo)
   */
  function intentar(accionId, id, inst = null, opciones = {}) {
    // opciones.sinEfecto (fase 9B): la tirada y sus consecuencias, sin el efecto
    // (al colarse en una casa, lo que se roba se roba ya dentro)
    const a = D.ACCIONES[accionId];
    const pr = probabilidades(accionId, id, inst);
    const lugar = lugarDe(accionId, id);
    const duerme = a.sobre === 'vivo' && dormido(id);
    const exito = forzado.exito != null ? forzado.exito : Estado.aleatorio() < pr.exito;
    const porTestigo = Estado.aleatorio() < pr.testigos;
    const porVictima = Estado.aleatorio() < pr.victima[exito ? 0 : 1];
    let testigos = porTestigo ? testigosReales(lugar, id) : [];
    let victimaSabe = porVictima && !(exito && (accionId === 'asesinar'));
    // Si te han visto pero no había nadie más, es la propia víctima quien abre los ojos
    if (porTestigo && !testigos.length && a.sobre === 'vivo' && !(exito && accionId === 'asesinar')) victimaSabe = true;
    if (forzado.visto === false) { testigos = []; victimaSabe = false; }
    if (forzado.visto === true && !testigos.length) testigos = testigosReales(lugar, id);

    let visto = testigos.length > 0 || victimaSabe;
    let anonimo = false;
    if (visto && forzado.visto !== true && Inventario.buscarEtiqueta('disfraz')) {
      anonimo = Estado.aleatorio() < D.PASIVAS.disfraz.anonimo;
      Inventario.gastar(Inventario.buscarEtiqueta('disfraz'));
    }

    // Memoria: quién se entera de qué
    const tipo = accionId === 'envenenar' && !visto ? null
      : accionId === 'asesinar' && !exito ? 'agresion'
      : a.delito;
    let suceso = null;
    const callado = !visto && (a.delito === 'soborno' || a.sobre === 'cuerpo' || (!exito && a.efecto !== 'herir' && a.efecto !== 'matar'));
    if (tipo && !callado) {
      const saben = [...testigos];
      if (victimaSabe) saben.push(id);
      const r = Mente.registrar({
        tipo, autor: 'jugador', objetivo: id, lugar, testigos: saben,
        privado: !visto,                      // si nadie lo ve, nadie lo sabe
        autorOculto: !visto || anonimo,
      });
      suceso = r && r.id;
    }

    // Delito, pruebas y sospechas
    let delito = null;
    const dejaHuella = a.delito && a.sobre === 'vivo' && a.delito !== 'soborno' && (exito || visto);
    if (dejaHuella) {
      delito = Justicia.crearDelito({
        tipo: accionId === 'asesinar' && !exito ? 'agresion' : a.delito,
        victima: id, lugar, suceso, objeto: inst,
        visto: visto && !anonimo, testigos: victimaSabe ? [...testigos, id] : testigos,
        // Lo que se nota enseguida
        conocido: visto || accionId === 'herir',
      });
    }
    if (a.sobre === 'cuerpo' && visto && !anonimo) {
      const c = Justicia.cuerpo(id);
      const d = c && Estado.partida.justicia.delitos.find((x) => x.n === c.delito);
      if (d) { d.testigos.push(...testigos); Justicia.conocer(d); Justicia.sospechar(d, 'jugador', 60); }
    }

    let extra = '';
    const yaHerido = !!Estado.partida.flags.herido;
    if (exito) {
      extra = opciones.sinEfecto ? '' : EFECTOS[a.efecto]({ id, inst, lugar, delito }) || '';
      if (['robarMonedas', 'robarObjeto', 'saquearCasa'].includes(a.efecto)) Estado.sumarHuella('robos', 1);
      if (a.efecto === 'matar') Estado.sumarHuella('muertesCausadas', 1);
      if (a.fuerza) Estado.sumarHuella('combates', 1);
    } else if (a.fuerza && !duerme && Estado.aleatorio() < ConfigMundo.objetos.probHeridaAlFallar) {
      Estado.sumarHuella('combates', 1);
      if (yaHerido && Estado.aleatorio() < ConfigMundo.finales.probMuerteHeridoEnPelea && typeof Final !== 'undefined') {
        Final.marcarTemprano('muerte', `No sobreviviste al forcejeo con ${Mente.nombre(id)} cuando ya estabas malherido.`);
        Estado.partida.terminada = true;
        extra = 'Ya estabas herido y el último golpe resulta fatal.';
      } else {
        Estado.aplicarEfectos({ flags: { herido: true } });
        extra = yaHerido
          ? 'Ya estabas herido y el golpe te deja al límite: otro enfrentamiento así podría matarte.'
          : 'En el forcejeo sales herido (cúrate antes de volver a pelear).';
      }
    }
    if (!exito && visto && Mente.estado(id).estado === 'vivo') {
      Mente.ajustarEmocion(id, 'miedo', 15);
      Mente.estado(id).marcas.despierto = true;
    }

    // Desgaste del objeto
    if (inst && a.objeto !== 'no' && !a.plantado && a.efecto !== 'sobornar' && Inventario.lista().includes(inst)) {
      if (Inventario.gastar(inst)) extra += ` Se te acaba o se rompe: ${Inventario.nombre(inst.id)}.`;
    }

    if (a.delito) Estado.aplicarEfectos({ stats: { karma: -Math.round(a.gravedad * 10) } });

    const nombres = testigos.map(Mente.nombre);
    let nota;
    if (anonimo) nota = 'Te han visto, pero la máscara no deja que sepan quién eres.';
    else if (nombres.length) nota = `Te ha${nombres.length > 1 ? 'n' : ''} visto: ${nombres.join(', ')}.`;
    else if (victimaSabe) nota = `${Mente.nombre(id)} sabe que has sido tú.`;
    else nota = 'Parece que nadie te ha visto.';

    const base = (exito ? a.textos.exito : a.textos.fallo).replace(/\{o\}/g, Mente.nombre(id));
    const texto = [base, extra.trim(), nota].filter(Boolean).join('\n');
    Estado.registrar({ tipo: 'suceso', titulo: `${a.nombre}: ${Mente.nombre(id)}`, texto: texto.replace(/\n/g, ' ') });
    return {
      titulo: a.nombre, tipoNombre: 'Acción', tipoColor: '#8b6fd6', texto,
      probabilidad: pr.exito, exito, descubierto: visto && !anonimo, tiempo: a.tiempo || 0,
      cambios: [{ texto: visto && !anonimo ? 'Descubierto' : 'Sin descubrir', signo: visto && !anonimo ? -1 : 1 }],
    };
  }

  /* =================================================================
   * VISTAS (mismo formato que Motor.vistaEvento)
   * ================================================================= */
  const marco = (titulo, texto, opciones) => ({ titulo, texto, tipoNombre: 'Acciones', tipoColor: '#8b6fd6', opciones });

  /** Lista de acciones sobre un objetivo; "ids" en el mismo orden que las opciones. */
  function vistaAcciones(id, sobre = 'vivo') {
    const ids = Object.keys(D.ACCIONES).filter((k) => D.ACCIONES[k].sobre === sobre);
    const opciones = ids.map((k, indice) => {
      const no = motivo(k, id);
      const m = !no && mejorOpcion(k, id);
      return {
        indice, texto: D.ACCIONES[k].nombre, disponible: !no, motivo: no,
        probabilidad: m ? m.pr.exito : null, descubrir: m ? m.pr.descubrir : null,
      };
    });
    opciones.push({ indice: ids.length, texto: 'Volver', disponible: true, motivo: '', probabilidad: null });
    const estado = sobre === 'vivo'
      ? (dormido(id) ? `${Mente.nombre(id)} duerme.` : `${Mente.nombre(id)} está despiert${Mente.definicion(id).genero === 'f' ? 'a' : 'o'}.`) +
        (testigosPosibles(lugarDe(null, id), id).length ? ' Hay más gente cerca.' : ' No se ve a nadie más.')
      : `El cuerpo de ${Mente.nombre(id)}.`;
    return { ids, vista: marco(`¿Qué haces? · ${Mente.nombre(id)}`, estado + '\nLas cifras suponen que usas lo mejor que llevas.', opciones) };
  }

  function vistaObjetos(accionId, id) {
    const lista = [null, ...Inventario.lista()].filter((i) => sirve(accionId, i));
    const opciones = lista.map((inst, indice) => {
      const pr = probabilidades(accionId, id, inst);
      return {
        indice, texto: inst ? `Con: ${Inventario.nombre(inst.id)}` : 'Sin ningún objeto',
        disponible: true, motivo: '', probabilidad: pr.exito, descubrir: pr.descubrir,
      };
    });
    opciones.push({ indice: lista.length, texto: 'Volver', disponible: true, motivo: '', probabilidad: null });
    return { lista, vista: marco(D.ACCIONES[accionId].nombre, '¿Con qué?', opciones) };
  }

  return {
    forzado, dormido, estadosDe, sirve, probabilidades, mejorOpcion, motivo,
    intentar, vistaAcciones, vistaObjetos, EFECTOS,
  };
})();
