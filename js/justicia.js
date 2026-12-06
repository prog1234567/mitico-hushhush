'use strict';
/* =====================================================================
 * justicia.js — Consecuencias (fase 4): muerte y cuerpos, venenos,
 * pruebas, investigaciones, sospechas, reputación por zona, detenciones,
 * recompensas, chantajes y venganzas.
 *
 * Estado guardado: partida.justicia = {
 *   delitos [ { n, tipo, victima, zona, x, y, dia, autor, suceso,
 *               conocido, cerrado, culpable, sospechas { quien: 0-100 },
 *               pruebas [ { tipo, apunta, peso, objeto, hallada } ],
 *               delatores {}, interrogado } ],
 *   cuerpos { id: { estado: 'expuesto'|'oculto'|'enterrado', desde, delito } },
 *   reputacion { zona: { valor, recompensa, destierro (día hasta) } },
 *   venenos [ { objetivo, momentos, letal, delito } ],
 *   secretos { id: true }, pendiente (algo que debes decidir), contador
 * }
 * Todos los números están en ConfigMundo.justicia4.
 * ===================================================================== */

const Justicia = (() => {
  const C = () => ConfigMundo.justicia4;
  const partida = () => Estado.partida;
  const datos = () => (partida() ? partida().justicia : null);
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const azar = (p) => Estado.aleatorio() < p;
  const elegir = (lista) => lista[Math.floor(Estado.aleatorio() * lista.length)];
  const vivo = (id) => { const st = Mente.estado(id); return !!st && st.estado === 'vivo'; };
  let reloj = 0;

  function normalizar(p) {
    const j = esObjeto(p.justicia) ? p.justicia : {};
    p.justicia = j;
    if (!Array.isArray(j.delitos)) j.delitos = [];
    if (!Array.isArray(j.venenos)) j.venenos = [];
    for (const k of ['cuerpos', 'reputacion', 'secretos']) if (!esObjeto(j[k])) j[k] = {};
    if (!Number.isFinite(j.contador)) j.contador = 0;
    if (!esObjeto(j.pendiente)) j.pendiente = null;
    if (!Number.isFinite(j.calma)) j.calma = 0;
    // Muertos de guardados anteriores: ya enterrados y sin herencia pendiente
    for (const id of Mente.IDS) {
      if (p.personajes[id].estado === 'muerto' && !j.cuerpos[id]) {
        j.cuerpos[id] = { estado: 'enterrado', desde: p.dia, delito: null };
      }
    }
  }

  /* =================================================================
   * REPUTACIÓN POR ZONA
   * ================================================================= */
  function zona(z) {
    const r = datos().reputacion;
    if (!r[z]) r[z] = { valor: 0, recompensa: 0, destierro: 0 };
    return r[z];
  }

  /** Criterio de la zona (config-mundo.js → zonas) */
  const criterio = (z) => ConfigMundo.zonas[z] || {};

  function sumarReputacion(z, n) {
    if (!datos() || !z) return;
    const r = zona(z);
    // Cada zona juzga distinto: en las ruinas se perdona casi todo, en el pueblo nada
    if (n < 0) n *= criterio(z).reputacion || 1;
    r.valor = Util.limitar(Math.round(r.valor + n), -100, 100);
  }

  /** 'heroe' | 'desconocido' | 'sospechoso' | 'buscado' */
  function estadoReputacion(z) {
    if (!datos() || !z) return 'desconocido';
    const r = datos().reputacion[z];
    if (!r) return 'desconocido';
    if (r.recompensa > 0 || r.destierro > partida().dia) return 'buscado';
    if (r.valor <= C().reputacionSospechoso) return 'sospechoso';
    if (r.valor >= C().reputacionHeroe) return 'heroe';
    return 'desconocido';
  }

  // Todo lo que se registra en la memoria mueve la reputación de la zona
  Mente.alRegistrar((suceso, quien, s) => {
    if (!datos() || suceso.autor !== 'jugador' || s.privado || s.autorOculto) return;
    if (!quien.some((id) => id !== 'jugador')) return;
    const v = Mente.TIPOS[suceso.tipo].valencia || 0;
    sumarReputacion(suceso.zona, v * C().reputacionPorValencia);
  });

  /* =================================================================
   * MUERTE: cuerpo, herencia, duelo
   * ================================================================= */
  Mente.alCambiarEstado((id, antes, nuevo) => {
    const j = datos();
    if (!j) return;
    if (antes === 'muerto' && nuevo !== 'muerto') { delete j.cuerpos[id]; return; }
    if (nuevo !== 'muerto' || antes === 'muerto') return;
    if (!j.cuerpos[id]) j.cuerpos[id] = { estado: 'enterrado', desde: partida().dia, delito: null };
    Inventario.heredar(id, 'casa');
    // Muerte entre ellos (tumba directa): también hereda lo que llevaba encima
    if (j.cuerpos[id].estado === 'enterrado') Inventario.heredar(id, 'encima');
    j.venenos = j.venenos.filter((v) => v.objetivo !== id);
  });

  const cuerpo = (id) => (datos() ? datos().cuerpos[id] || null : null);

  /** Muerte a manos del jugador (o por su veneno): queda el cuerpo. */
  function dejarCuerpo(id, delito) {
    datos().cuerpos[id] = { estado: 'expuesto', desde: partida().dia, delito: delito ? delito.n : null, momentos: 0 };
  }

  /** El cuerpo aparece: duelo, rumores, investigación y entierro. */
  function descubrirCuerpo(id, hallador) {
    const c = datos().cuerpos[id];
    const u = Mente.estado(id).ubicacion;
    const lugar = { zona: u.zona, x: u.x, y: u.y };
    const delito = datos().delitos.find((d) => d.n === c.delito) || null;
    c.estado = 'enterrado';
    const testigos = [...new Set([hallador, ...Mente.presentes(lugar)].filter((x) => x && vivo(x)))];
    Mente.registrar({ tipo: 'muerte', autor: 'desconocido', objetivo: id, lugar, testigos });
    for (const o of Mente.IDS) {
      if (o === id || Mente.estado(o).estado === 'muerto') continue;
      const r = Mente.relacion(o, id), familia = Agendas.vinculo(o, id) === 'familia';
      if (r < 20 && !familia) continue;
      Mente.ajustarEmocion(o, 'tristeza', familia ? 45 : 25);
      Mente.ajustarEmocion(o, 'rabia', familia ? 30 : 15);
    }
    Inventario.heredar(id, 'encima');
    if (delito) conocer(delito);
    Director.sumarPulso(1.5);
    Vida.anadirNoticia({
      texto: `${hallador ? Mente.nombre(hallador) : 'Alguien'} ha encontrado el cuerpo de ${Mente.nombre(id)}. No parece una muerte natural.`,
      fiabilidad: 0.9, fuente: 'pregon', importante: true, titulo: `Ha muerto ${Mente.nombre(id)}`, clave: `cuerpo:${id}`,
    });
  }

  /* =================================================================
   * VENENOS
   * ================================================================= */
  function envenenar(id, inst, { visto = false, delito = null } = {}) {
    const d = delito || crearDelito({
      tipo: 'envenenamiento', victima: id, visto, conocido: visto, objeto: inst,
      lugar: Mente.estado(id).ubicacion,
    });
    datos().venenos.push({ objetivo: id, momentos: C().momentosVeneno, letal: Inventario.def(inst.id).letal || 0.4, delito: d.n });
  }

  function actuarVenenos() {
    const j = datos();
    for (const v of j.venenos.slice()) {
      if (--v.momentos > 0) continue;
      j.venenos.splice(j.venenos.indexOf(v), 1);
      const st = Mente.estado(v.objetivo);
      if (!st || st.estado === 'muerto') continue;
      const delito = j.delitos.find((d) => d.n === v.delito);
      const lugar = { zona: st.ubicacion.zona, x: st.ubicacion.x, y: st.ubicacion.y };
      // Las hierbas curativas que lleve encima pueden salvarle
      const cura = Inventario.de(v.objetivo).find((i) => Inventario.tiene(i, 'medicina'));
      let letal = v.letal;
      if (cura) { letal *= 0.5; Inventario.de(v.objetivo).splice(Inventario.de(v.objetivo).indexOf(cura), 1); }
      if (azar(letal)) {
        if (delito) delito.tipo = 'asesinato';
        dejarCuerpo(v.objetivo, delito);
        Mente.matar(v.objetivo, { autor: 'jugador', lugar, privado: true });
        Estado.sumarHuella('muertesCausadas', 1);
      } else {
        Mente.cambiarEstado(v.objetivo, 'herido', { dias: 3 });
        if (delito) conocer(delito);
      }
    }
  }

  /* =================================================================
   * DELITOS, PRUEBAS Y SOSPECHAS
   * ================================================================= */
  function sospechar(delito, quien, puntos) {
    if (!quien || quien === delito.victima || delito.cerrado) return;
    delito.sospechas[quien] = Util.limitar(Math.round((delito.sospechas[quien] || 0) + puntos), 0, 100);
  }

  /**
   * Apunta un delito del jugador con las pruebas que deja.
   * @param {object} o { tipo, victima, lugar, visto, conocido, objeto (instancia), suceso, testigos }
   */
  function crearDelito({ tipo, victima, lugar, visto = false, conocido = false, objeto = null, suceso = null, testigos = [] }) {
    const j = datos(), p = partida();
    const d = {
      n: ++j.contador, tipo, victima, zona: lugar.zona, x: Math.round(lugar.x), y: Math.round(lugar.y),
      dia: p.dia, autor: 'jugador', suceso, conocido: false, cerrado: false, culpable: null,
      sospechas: {}, pruebas: [], delatores: {}, interrogado: false,
      testigos: visto ? testigos.slice() : [],
    };
    if (azar(C().probRastro)) d.pruebas.push({ tipo: 'rastro', apunta: 'jugador', peso: C().peso.rastro, hallada: false });
    if (objeto) {
      objeto.delito = d.n;
      if (azar(C().probArmaOlvidada)) d.pruebas.push({ tipo: 'arma', apunta: null, objeto: objeto.id, peso: C().peso.arma, hallada: false });
    }
    // Móvil: quien se llevaba mal con la víctima, culpable o no
    const st = Mente.estado(victima);
    if (st && st.opinion <= -25) d.sospechas.jugador = C().peso.movil;
    for (const o of Mente.IDS) {
      if (o !== victima && vivo(o) && Mente.relacion(o, victima) <= -30) d.sospechas[o] = C().peso.movil;
    }
    j.delitos.push(d);
    if (j.delitos.length > C().maxDelitos) j.delitos.splice(0, j.delitos.length - C().maxDelitos);
    if (visto) {
      // La autoridad que lo ve no necesita investigar
      if (d.testigos.some((t) => Agendas.esAutoridad(t))) sospechar(d, 'jugador', 100);
      else sospechar(d, 'jugador', C().peso.testigo);
    }
    if (conocido) conocer(d);
    Director.sumarPulso(DatosAcciones.CASTIGOS[tipo] && tipo === 'asesinato' ? 1.5 : 0.5);
    return d;
  }

  function conocer(d) {
    if (d.conocido) return;
    d.conocido = true;
    Estado.sumarHuella('delitosDescubiertos', 1);
    sumarReputacion(d.zona, -3);
  }

  /** Algo robado vuelve a manos de su dueño (o lo ve en las tuyas). */
  function reconocerRobado(id, inst) {
    const d = datos().delitos.find((x) => x.victima === id && !x.cerrado);
    if (d) { conocer(d); sospechar(d, 'jugador', C().peso.objetoRobado); }
    Mente.ajustarEmocion(id, 'rabia', 20);
    Mente.ajustarEmocion(id, 'confianza', -20);
    delete inst.robadoA;
  }

  /** Un objeto manchado por un delito aparece entre las cosas de otro. */
  function plantarObjeto(id, inst) {
    const j = datos();
    const delito = j.delitos.find((d) => !d.cerrado && (d.n === inst.delito || (inst.robadoA && d.victima === inst.robadoA)));
    const d = delito || j.delitos.slice().reverse().find((x) => !x.cerrado && x.victima !== id);
    if (!d) return;
    d.pruebas.push({ tipo: 'plantado', apunta: id, objeto: inst.id, peso: delito ? C().peso.plantado : C().peso.plantado / 3, hallada: false });
  }

  const investigadores = (d) => {
    const res = Agendas.autoridades().filter((a) => a !== d.victima);
    for (const o of Mente.IDS) {
      if (res.length >= 4) break;
      if (o !== d.victima && vivo(o) && !res.includes(o) &&
          (Agendas.vinculo(o, d.victima) === 'familia' || Mente.relacion(o, d.victima) >= 50)) res.push(o);
    }
    return res;
  };

  function investigar(d) {
    const c = C(), p = partida();
    const celo = criterio(d.zona).investigacion || 1;   // guardias del pueblo vs. ruinas sin ley
    if (!d.conocido) {
      // Nadie ha denunciado nada: quizá alguien se dé cuenta
      if (d.testigos.length || azar(c.probNotarDelito * celo)) conocer(d);
      return;
    }
    const inv = investigadores(d);
    if (!inv.length) return;
    // Pruebas del lugar
    const prueba = d.pruebas.find((x) => !x.hallada);
    if (prueba && azar(Math.min(0.95, c.probHallarPrueba * celo))) {
      prueba.hallada = true;
      if (prueba.apunta) sospechar(d, prueba.apunta, prueba.peso);
      else sospechar(d, 'jugador', Inventario.buscarId(prueba.objeto) ? prueba.peso : 0);
    }
    // Testigos que se deciden a hablar (el miedo les frena)
    for (const t of d.testigos) {
      if (d.delatores[t] || !vivo(t)) continue;
      const st = Mente.estado(t);
      if (!azar(celo * c.probDelatar * (0.5 + st.personalidad.lealtad) * (1 - st.emociones.miedo / 150))) continue;
      d.delatores[t] = true;
      sospechar(d, 'jugador', c.peso.testimonio);
    }
    // Rumores que llegan a quien investiga (pueden señalar a un inocente)
    for (const a of inv) {
      const r = Mente.estado(a).recuerdos.find((x) => x.suceso === d.suceso && x.autor !== 'desconocido');
      if (r && !d.delatores['r' + a]) { d.delatores['r' + a] = true; sospechar(d, r.autor, c.peso.rumor * r.fiabilidad * (r.directo ? 2 : 1)); }
    }
    if (p.momento === 'manana' && azar(c.probConjetura)) {
      const a = elegir(inv);
      const peores = Mente.IDS.concat('jugador')
        .filter((o) => o !== d.victima && o !== a && (o === 'jugador' || vivo(o)))
        .map((o) => ({ id: o, peso: o === 'jugador'
          ? Math.max(1, 20 - Mente.estado(a).opinion + (estadoReputacion(d.zona) === 'sospechoso' ? 60 : 0))
          : Math.max(1, 20 - Mente.relacion(a, o)) }));
      const x = Estado.elegirPonderado(peores);
      if (x) sospechar(d, x.id, c.peso.conjetura);
    }
    resolverSospechas(d, inv);
    if (p.dia - d.dia >= c.diasArchivar && !d.cerrado) d.cerrado = true;
  }

  function resolverSospechas(d, inv) {
    const c = C();
    const aut = inv.find((a) => Agendas.esAutoridad(a));
    if (!aut || d.cerrado) return;
    const orden = Object.entries(d.sospechas).sort((a, b) => b[1] - a[1]);
    if (!orden.length) return;
    const [quien, puntos] = orden[0];
    if (quien === 'jugador') {
      if (puntos >= c.umbralDetener) {
        const r = zona(d.zona);
        if (!d.buscado) {
          d.buscado = true;
          r.recompensa += Math.max(1, Math.round((DatosAcciones.CASTIGOS[d.tipo] || { recompensa: 5 }).recompensa * (criterio(d.zona).recompensa || 1)));
          Vida.anadirNoticia({
            texto: `Te buscan por ${nombreDelito(d.tipo)} en ${DatosPersonajes.ZONAS[d.zona]}. Ofrecen ${r.recompensa} monedas de recompensa.`,
            fuente: 'pregon', importante: true, titulo: 'Se busca', clave: `buscado:${d.n}`,
          });
        }
      } else if (puntos >= c.umbralInterrogar && !d.interrogado) {
        pedir({ tipo: 'interrogatorio', delito: d.n, quien: aut });
      }
    } else if (puntos >= c.umbralDetener && vivo(quien)) {
      // Otro (culpable o no) paga por ello
      const st = Mente.estado(quien);
      const lugar = { zona: st.ubicacion.zona, x: st.ubicacion.x, y: st.ubicacion.y };
      const castigo = DatosAcciones.CASTIGOS[d.tipo] || { dias: 2 };
      Mente.cambiarEstado(quien, 'encarcelado', { dias: castigo.dias });
      Mente.registrar({ tipo: 'encarcelamiento', autor: aut, objetivo: quien, lugar });
      d.cerrado = true;
      d.culpable = quien;
      Vida.anadirNoticia({
        texto: `${Mente.nombre(aut)} ha encerrado a ${Mente.nombre(quien)} por ${nombreDelito(d.tipo)}.`,
        fuente: 'pregon', importante: true, titulo: 'Detenido un sospechoso', clave: `culpa:${d.n}`,
      });
    }
  }

  const nombreDelito = (tipo) => (Mente.TIPOS[tipo] ? `un caso de ${Mente.TIPOS[tipo].nombre}` : 'un delito');

  /* =================================================================
   * LO QUE TE PUEDE PASAR (queda "pendiente" hasta que decides)
   * ================================================================= */
  function pedir(asunto) {
    const j = datos();
    if (j.pendiente || Vida.modoRapido || j.calma > 0) return false;
    j.pendiente = asunto;
    return true;
  }

  const pendiente = () => (datos() ? datos().pendiente : null);

  function buscarPerseguidor(pos) {
    const j = datos();
    const cerca = Mente.presentes({ x: pos.x, y: pos.y, radio: C().radioPersecucion });
    const z = Agendas.zonaDe(pos.x, pos.y);
    if (estadoReputacion(z) === 'buscado') {
      const d = j.delitos.find((x) => x.zona === z && x.buscado && !x.cerrado);
      const aut = cerca.find((id) => Agendas.esAutoridad(id));
      if (aut) return pedir({ tipo: 'arresto', quien: aut, delito: d ? d.n : null, zona: z });
    }
    // Familia y amigos de tu víctima que saben que fuiste tú
    for (const id of cerca) {
      const st = Mente.estado(id);
      if (st.emociones.rabia < 40) continue;
      const r = st.recuerdos.find((x) => x.autor === 'jugador' && (x.tipo === 'asesinato' || x.tipo === 'agresion') &&
        x.objetivo !== id && Mente.definicion(x.objetivo) &&
        (Agendas.vinculo(id, x.objetivo) === 'familia' || Mente.relacion(id, x.objetivo) >= 40) && !x.marcas.vengado);
      if (r) return pedir({ tipo: 'venganza', quien: id, suceso: r.suceso, victima: r.objetivo });
    }
    return false;
  }

  /** Cada fotograma: si te buscan y te ven, te paran. */
  function actualizar(dt) {
    reloj += dt;
    if (reloj < 1 || !datos()) return;
    reloj = 0;
    buscarPerseguidor(Jugador.posicion());
  }

  function quizaChantaje() {
    const d = datos().delitos.find((x) => !x.cerrado && !x.chantajeado && !x.testigos.length && DatosAcciones.CASTIGOS[x.tipo]);
    if (!d || !azar(C().probChantaje)) return;
    const posibles = Mente.IDS.filter((id) => id !== d.victima && vivo(id) && !Agendas.esAutoridad(id) &&
      Mente.estado(id).personalidad.codicia >= 0.55 && Mente.estado(id).personalidad.curiosidad >= 0.45);
    if (!posibles.length) return;
    const quien = elegir(posibles);
    if (pedir({ tipo: 'chantaje', quien, delito: d.n, monedas: C().monedasChantaje })) d.chantajeado = true;
  }

  const delitoPorN = (n) => datos().delitos.find((d) => d.n === n) || null;

  /** Ventana de lo pendiente (mismo formato que Motor.vistaEvento). */
  function vista() {
    const a = pendiente();
    const R = RESPUESTAS[a.tipo];
    const d = a.delito != null ? delitoPorN(a.delito) : null;
    return {
      titulo: R.titulo, tipoNombre: 'Justicia', tipoColor: '#4f86c6',
      texto: R.texto(a, d),
      opciones: R.opciones.map((o, indice) => {
        const motivo = o.requiere ? o.requiere(a, d) : '';
        return { indice, texto: o.texto(a, d), disponible: !motivo, motivo, probabilidad: o.prob && !motivo ? o.prob(a, d) : null };
      }),
    };
  }

  /** @returns resultado para Dialogo.mostrarResultado (+ carcel: días) */
  function responder(indice) {
    const a = pendiente();
    const R = RESPUESTAS[a.tipo];
    const d = a.delito != null ? delitoPorN(a.delito) : null;
    const op = R.opciones[indice] || R.opciones[0];
    const probabilidad = op.prob ? op.prob(a, d) : null;
    const exito = probabilidad == null ? null : azar(probabilidad);
    datos().pendiente = null;
    datos().calma = C().momentosDeCalma;
    const r = op.hacer(a, d, exito) || {};
    Estado.registrar({ tipo: 'suceso', titulo: R.titulo, texto: r.texto });
    return Object.assign({ titulo: R.titulo, tipoNombre: 'Justicia', tipoColor: '#4f86c6', cambios: [], probabilidad, exito }, r);
  }

  const nombrar = (id) => Mente.nombre(id);
  const probHuir = () => Motor.probabilidadTirada({ etiqueta: 'huir', base: 0.45, stats: { valentia: 0.004 }, flags: { herido: -0.2 } });
  const castigoDe = (d) => DatosAcciones.CASTIGOS[d ? d.tipo : 'robo'] || DatosAcciones.CASTIGOS.robo;
  const coste = (a) => (estadoReputacion(a.zona) === 'buscado' ? C().sobornoGuardia * 2 : C().sobornoGuardia);

  /** Cárcel: pierdes días, te quitan armas y botín, y la cuenta queda saldada. */
  function encarcelar(a, d) {
    const castigo = castigoDe(d);
    const gravesPrevios = datos().delitos.filter((x) => x.culpable === 'jugador' && (x.tipo === 'asesinato' || x.tipo === 'envenenamiento')).length;
    const recompensaZona = d ? zona(d.zona).recompensa : 0;
    for (const inst of Inventario.lista().slice()) {
      if (inst.robadoA || inst.delito != null || Inventario.tiene(inst, 'arma') || Inventario.tiene(inst, 'veneno')) Inventario.quitar(inst);
    }
    for (const z of Object.values(datos().reputacion)) z.recompensa = 0;
    for (const x of datos().delitos) if (!x.cerrado && (x === d || x.buscado)) { x.cerrado = true; x.culpable = 'jugador'; }

    // Ejecución si reincide en crímenes capitales o acumula enorme recompensa
    if (d && (d.tipo === 'asesinato' || d.tipo === 'envenenamiento') &&
        (gravesPrevios >= 1 || recompensaZona >= ConfigMundo.finales.umbralRecompensaEjecucion) &&
        azar(ConfigMundo.finales.probEjecucionGrave) && typeof Final !== 'undefined') {
      Final.marcarTemprano('ejecucion', `Tras tantos crímenes graves, la justicia ${DatosBiomas.conPreposicion('de', d.zona)} dictó sentencia definitiva.`);
      partida().terminada = true;
      return { carcel: 0, texto: 'El tribunal no concede clemencia tras tus crímenes repetidos. Tu camino termina aquí.' };
    }

    if (d && (d.tipo === 'asesinato' || d.tipo === 'envenenamiento')) zona(d.zona).destierro = partida().dia + castigo.dias + C().diasDestierro;
    const destierrosActivos = Object.values(datos().reputacion).filter((r) => r.destierro > partida().dia).length;
    if (destierrosActivos >= ConfigMundo.finales.destierrosPermanentes && typeof Final !== 'undefined') {
      Final.marcarTemprano('destierro', 'Te han cerrado las puertas de las tierras habitadas para siempre.');
      partida().terminada = true;
      return { carcel: 0, texto: 'Ya no eres bienvenido en ninguna comarca del valle. Quedas desterrado para siempre.' };
    }
    const avisoGrave = d && (d.tipo === 'asesinato' || d.tipo === 'envenenamiento')
      ? ' (Aviso: un crimen grave más podría costarte la ejecución o el destierro permanente.)' : '';
    return {
      carcel: castigo.dias,
      texto: `La puerta del calabozo se cierra. Pasarás ${castigo.dias} días a la sombra y se quedan con tus armas.` +
        (d && zona(d.zona).destierro > partida().dia ? ` Después quedas desterrado ${DatosBiomas.conPreposicion('de', d.zona)}.` : '') + avisoGrave,
    };
  }

  function huir(a, d) {
    const z = a.zona || (d && d.zona);
    if (z) {
      zona(z).recompensa += Math.max(1, Math.round(castigoDe(d).recompensa * (criterio(z).recompensa || 1)));
      zona(z).destierro = partida().dia + C().diasDestierro;
      sumarReputacion(z, -10);
    }
    return { texto: 'Corres sin mirar atrás. Desde hoy tu cabeza tiene precio y no eres bienvenido allí.', alejarse: Jugador.posicion() };
  }

  const otroSospechoso = (d) => d && Object.entries(d.sospechas)
    .filter(([k, v]) => k !== 'jugador' && vivo(k) && v > 0).sort((a, b) => b[1] - a[1])[0];

  /* Respuestas posibles a cada asunto: añade aquí nuevas consecuencias */
  const RESPUESTAS = {
    interrogatorio: {
      titulo: 'Unas preguntas',
      texto: (a, d) => `${nombrar(a.quien)} te corta el paso. «Estoy mirando lo de ${nombrar(d.victima)}. ¿Dónde estabas el día ${d.dia}?».`,
      opciones: [
        {
          texto: () => 'Responder con calma',
          prob: (a, d) => Util.limitar(0.55 - (d.sospechas.jugador || 0) / 250 + Mente.estado(a.quien).opinion / 250, 0.05, 0.9),
          hacer: (a, d, ok) => {
            d.interrogado = true;
            sospechar(d, 'jugador', ok ? -30 : 20);
            return { texto: ok ? 'Parece convencido. Te deja marchar.' : 'No le cuadra lo que dices. Apunta algo y te mira largo rato.' };
          },
        },
        {
          texto: (a, d) => (otroSospechoso(d) ? `Señalar a ${nombrar(otroSospechoso(d)[0])}` : 'Señalar a otro'),
          requiere: (a, d) => (otroSospechoso(d) ? '' : 'No tienes a quién señalar'),
          prob: (a) => Util.limitar(0.4 + Mente.estado(a.quien).opinion / 200, 0.05, 0.85),
          hacer: (a, d, ok) => {
            d.interrogado = true;
            const otro = otroSospechoso(d)[0];
            Mente.registrar({ tipo: 'acusacion', autor: 'jugador', objetivo: otro, testigos: [a.quien], lugar: { zona: d.zona } });
            if (ok) { sospechar(d, otro, 35); sospechar(d, 'jugador', -20); } else sospechar(d, 'jugador', 15);
            return { texto: ok ? `Sigue esa pista y se olvida de ti por ahora.` : 'Demasiadas ganas de señalar a otros, piensa.' };
          },
        },
        {
          texto: () => `Ofrecerle ${C().sobornoGuardia} monedas`,
          requiere: () => (Inventario.monedas() >= C().sobornoGuardia ? '' : 'No te llegan las monedas'),
          prob: (a) => Util.limitar(0.2 + Mente.estado(a.quien).personalidad.codicia * 0.8 - Mente.estado(a.quien).personalidad.lealtad * 0.3, 0.05, 0.9),
          hacer: (a, d, ok) => {
            d.interrogado = true;
            if (ok) {
              Inventario.sumarMonedas(-C().sobornoGuardia);
              Mente.estado(a.quien).vida.monedas += C().sobornoGuardia;
              d.cerrado = true;
              return { texto: '«No he visto nada», dice, guardando las monedas.' };
            }
            sospechar(d, 'jugador', 30);
            Mente.registrar({ tipo: 'soborno', autor: 'jugador', objetivo: a.quien, lugar: { zona: d.zona } });
            return { texto: '«Eso es casi una confesión».' };
          },
        },
      ],
    },
    arresto: {
      titulo: '¡Alto ahí!',
      texto: (a, d) => `${nombrar(a.quien)} te ha reconocido. «Quedas detenido${d ? ` por lo de ${nombrar(d.victima)}` : ''}».`,
      opciones: [
        { texto: () => 'Entregarte', hacer: encarcelar },
        { texto: () => 'Huir', prob: probHuir, hacer: (a, d, ok) => (ok ? huir(a, d) : encarcelar(a, d)) },
        {
          texto: (a) => `Sobornarle (${coste(a)} monedas)`,
          requiere: (a) => (Inventario.monedas() >= coste(a) ? '' : 'No te llegan las monedas'),
          prob: (a) => Util.limitar(0.1 + Mente.estado(a.quien).personalidad.codicia * 0.75 - Mente.estado(a.quien).personalidad.lealtad * 0.3, 0.05, 0.85),
          hacer: (a, d, ok) => {
            if (!ok) return encarcelar(a, d);
            const n = coste(a);
            Inventario.sumarMonedas(-n);
            Mente.estado(a.quien).vida.monedas += n;
            zona(a.zona).recompensa = 0;
            zona(a.zona).destierro = 0;
            if (d) d.cerrado = true;
            return { texto: 'Mira a los lados, coge la bolsa y se da la vuelta. «Que no te vuelva a ver hoy».' };
          },
        },
      ],
    },
    venganza: {
      titulo: 'Sangre por sangre',
      texto: (a) => `${nombrar(a.quien)} te cierra el paso. «Sé lo que le hiciste a ${nombrar(a.victima)}».`,
      opciones: [
        {
          texto: () => 'Plantarle cara',
          prob: () => Motor.probabilidadTirada({ etiqueta: 'luchar', base: 0.45, stats: { valentia: 0.006 }, flags: { herido: -0.2 } }),
          hacer: (a, d, ok) => {
            marcarVengado(a);
            if (ok) { Mente.ajustarEmocion(a.quien, 'miedo', 30); return { texto: 'Se retira, de momento. No lo olvidará.' }; }
            Estado.aplicarEfectos({ flags: { herido: true }, sumarFlags: { monedas: -5 } });
            Mente.ajustarEmocion(a.quien, 'rabia', -30);
            return { texto: 'Te deja en el suelo, sin aliento y sin parte de tu dinero.' };
          },
        },
        {
          texto: () => 'Huir',
          prob: probHuir,
          hacer: (a, d, ok) => {
            if (ok) return { texto: 'Le das esquinazo entre los árboles.', alejarse: Jugador.posicion() };
            marcarVengado(a);
            Estado.aplicarEfectos({ flags: { herido: true } });
            return { texto: 'Te alcanza. El golpe te dolerá varios días.' };
          },
        },
        {
          texto: () => 'Ofrecer 10 monedas de reparación',
          requiere: () => (Inventario.monedas() >= 10 ? '' : 'No te llegan las monedas'),
          prob: (a) => Util.limitar(0.15 + Mente.estado(a.quien).personalidad.codicia * 0.6 - Mente.estado(a.quien).personalidad.rencor * 0.3, 0.05, 0.8),
          hacer: (a, d, ok) => {
            if (!ok) return { texto: '«¿Crees que eso se paga?». Se marcha, pero volverá.' };
            marcarVengado(a);
            Inventario.sumarMonedas(-10);
            Mente.estado(a.quien).vida.monedas += 10;
            Mente.ajustarEmocion(a.quien, 'rabia', -40);
            return { texto: 'Coge las monedas sin mirarte. No es perdón, pero hoy basta.' };
          },
        },
      ],
    },
    chantaje: {
      titulo: 'Alguien sabe algo',
      texto: (a, d) => `${nombrar(a.quien)} se te acerca y baja la voz. «Sé lo de ${nombrar(d.victima)}. ${a.monedas} monedas y se me olvida».`,
      opciones: [
        {
          texto: (a) => `Pagar ${a.monedas} monedas`,
          requiere: (a) => (Inventario.monedas() >= a.monedas ? '' : 'No te llegan las monedas'),
          hacer: (a) => {
            Inventario.sumarMonedas(-a.monedas);
            Mente.estado(a.quien).vida.monedas += a.monedas;
            return { texto: 'Cuenta las monedas despacio. «Un placer».' };
          },
        },
        {
          texto: () => 'Negarte',
          hacer: (a, d) => {
            conocer(d);
            d.testigos.push(a.quien);
            sospechar(d, 'jugador', C().peso.testimonio / 2);
            return { texto: '«Tú sabrás». No tardará en hablar.' };
          },
        },
        {
          texto: () => 'Amenazarle',
          prob: (a) => Util.limitar(0.75 - Mente.estado(a.quien).personalidad.valentia * 0.7, 0.1, 0.85),
          hacer: (a, d, ok) => {
            Mente.registrar({ tipo: 'amenaza', autor: 'jugador', objetivo: a.quien, privado: true });
            if (ok) { Mente.ajustarEmocion(a.quien, 'miedo', 30); return { texto: 'Traga saliva y asegura que no ha visto nada.' }; }
            conocer(d);
            d.testigos.push(a.quien);
            sospechar(d, 'jugador', C().peso.testimonio);
            return { texto: 'No se asusta. Sale derecho a contarlo.' };
          },
        },
      ],
    },
  };

  function marcarVengado(a) {
    const r = Mente.estado(a.quien).recuerdos.find((x) => x.suceso === a.suceso);
    if (r) r.marcas.vengado = true;
  }

  /* =================================================================
   * TICK (después de la mente y la vida)
   * ================================================================= */
  function alPasarMomento() {
    const j = datos();
    if (!j) return;
    if (j.calma > 0) j.calma--;
    actuarVenenos();
    for (const [id, c] of Object.entries(j.cuerpos)) {
      if (c.estado === 'enterrado' || !Mente.estado(id)) continue;
      c.momentos = (c.momentos || 0) + 1;
      const u = Mente.estado(id).ubicacion;
      const cerca = Mente.presentes({ x: u.x, y: u.y });
      const prob = c.estado === 'oculto' ? C().probHallarOculto
        : Math.min(0.9, C().probHallarCuerpo * c.momentos + (cerca.length ? 0.4 : 0));
      if (!azar(prob)) continue;
      const hallador = cerca[0] || elegir(Mente.IDS.filter(vivo));
      if (hallador) descubrirCuerpo(id, hallador);
    }
    for (const d of j.delitos) if (!d.cerrado) investigar(d);
    if (partida().momento === 'manana') {
      for (const r of Object.values(j.reputacion)) {
        if (r.valor) r.valor -= Math.sign(r.valor);   // el tiempo suaviza la fama
      }
    }
    quizaChantaje();
    if (!Vida.modoRapido) buscarPerseguidor(Jugador.posicion());
  }
  Estado.alPasarMomento(alPasarMomento);

  /* ---------- Depuración ---------- */
  function vistaSospechas() {
    return datos().delitos.map((d) => ({
      n: d.n, delito: d.tipo, victima: Mente.nombre(d.victima), dia: d.dia, zona: d.zona,
      conocido: d.conocido, cerrado: d.cerrado, culpable: d.culpable ? Mente.nombre(d.culpable) : '—',
      sospechas: Object.entries(d.sospechas).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${Mente.nombre(k)} ${v}`).join(', '),
      pruebas: d.pruebas.map((x) => x.tipo + (x.hallada ? '✓' : '')).join(', '),
    }));
  }

  function vistaReputacion() {
    return Object.keys(DatosPersonajes.ZONAS).map((z) => {
      const r = datos().reputacion[z] || { valor: 0, recompensa: 0, destierro: 0 };
      return { zona: z, estado: estadoReputacion(z), valor: r.valor, recompensa: r.recompensa, destierroHastaDia: r.destierro || '—' };
    });
  }

  return {
    normalizar, zona, sumarReputacion, estadoReputacion,
    cuerpo, dejarCuerpo, descubrirCuerpo, envenenar,
    crearDelito, conocer, sospechar, reconocerRobado, plantarObjeto,
    pendiente, pedir, vista, responder, actualizar,
    vistaSospechas, vistaReputacion, RESPUESTAS,
    secreto: (id) => !!datos().secretos[id],
    apuntarSecreto: (id) => { datos().secretos[id] = true; },
  };
})();
