'use strict';
/* =====================================================================
 * refugio.js — Dormir y pasar la noche (fase de correcciones).
 *
 *  · «Dormir hasta el amanecer»: en tu habitación del Hotel del Cruce
 *    (o pagando solo esta noche), en la Posada de las Caravanas de
 *    Qasira, en el refugio de la montaña, en el establo, en casa de
 *    alguien que te aprecia… Cada refugio tiene coste, seguridad y
 *    riesgos (DatosRefugios.REFUGIOS). Se funde a negro, se salta el
 *    resto de la noche, se curan las heridas y el amanecer trae pocos
 *    sobresaltos.
 *  · A la intemperie, la noche es peligrosa: bandidos, lobos, rateros,
 *    cazarrecompensas (eventos con nocturno: true, que solo salen así).
 *  · Avisos: al caer la tarde te dice dónde está el refugio más cercano;
 *    al empezar la noche sin techo, que tengas cuidado.
 *
 * Todo el azar usa Estado.aleatorio() (semilla de la partida).
 * Datos: datos-refugios.js · Ajustes: ConfigMundo.refugio
 * ===================================================================== */

const Refugio = (() => {
  const C = () => ConfigMundo.refugio;
  const R = () => DatosRefugios.REFUGIOS;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  /** Guardados antiguos: completa partida.refugio. */
  function normalizar(p) {
    const r = esObjeto(p.refugio) ? p.refugio : {};
    if (!Number.isFinite(r.nocheTirada)) r.nocheTirada = 0;    // día de la última noche ya «tirada»
    if (!Number.isFinite(r.avisoTarde)) r.avisoTarde = 0;      // día del último aviso de la tarde
    if (!Number.isFinite(r.noches)) r.noches = 0;              // noches dormidas a cubierto
    if (typeof r.ultimo !== 'string') r.ultimo = '';
    p.refugio = r;
    return r;
  }
  const datos = () => normalizar(partida());

  /* =================================================================
   * ¿SE PUEDE DORMIR AQUÍ?
   * ================================================================= */
  /**
   * @param {string} id refugio · @param {{anfitrion}} [o]
   * @returns {{ ok, motivo, coste, encargado, hotel }}
   */
  function comprobar(id, o = {}) {
    const r = R()[id];
    if (!r) return { ok: false, motivo: 'No hay sitio para dormir aquí.' };
    const req = r.requiere || {};
    let enc = null;
    if (r.coste === 'hotel') {
      if (Hotel.tieneHabitacion()) return { ok: true, coste: 0, hotel: true, motivo: '' };
      const t = Hotel.comprobarTrato();
      if (!t.ok) return { ok: false, motivo: t.motivo, delata: t.delata, enc: t.enc };
      const coste = t.precio + (t.deuda || 0);
      if (Inventario.monedas() < coste) return { ok: false, motivo: `Una noche cuesta ${coste} monedas y no te llegan`, coste };
      return { ok: true, coste, hotel: true, encargado: t.enc, motivo: '' };
    }
    if (req.encargado) {
      enc = Edificios.encargado(r.edificio);
      if (!enc) return { ok: false, motivo: 'No hay nadie que te dé sitio ahora mismo.' };
      if (Mente.estado(enc).opinion <= -50) return { ok: false, motivo: `${Mente.nombre(enc)} no quiere verte por aquí.` };
    }
    if (req.noBuscado && Justicia.estadoReputacion(req.noBuscado) === 'buscado') return { ok: false, motivo: 'Aquí te buscan: no te darán cama.' };
    if (req.bando && typeof Guerra !== 'undefined' && Guerra.estadoReputacionBando(req.bando) === 'enemigo') {
      return { ok: false, motivo: 'Te tienen por enemigo: no te dejarán dormir aquí.' };
    }
    const coste = Number.isFinite(r.coste) ? r.coste : 0;
    if (coste > Inventario.monedas()) return { ok: false, motivo: `Cuesta ${coste} monedas y no te llegan`, coste };
    return { ok: true, coste, encargado: enc || o.anfitrion || null, motivo: '' };
  }

  /** Refugios con edificio en el mapa, con distancia al jugador y si se puede. */
  function disponibles() {
    const j = Jugador.posicion();
    const res = [];
    for (const [id, r] of Object.entries(R())) {
      const puerta = Edificios.puerta(r.edificio);
      if (!puerta) continue;
      res.push({ id, nombre: r.nombre, edificio: r.edificio, zona: r.zona, puerta, distancia: Math.hypot(puerta.x - j.x, puerta.y - j.y), estado: comprobar(id) });
    }
    return res.sort((a, b) => a.distancia - b.distancia);
  }

  /** El refugio cuya puerta está al lado (o null). */
  function aqui() {
    return disponibles().find((d) => d.distancia <= C().radioRefugio) || null;
  }

  /** El más cercano en la zona actual (o en cualquiera). */
  function masCercano() {
    const lista = disponibles();
    const z = Viaje.zonaActual();
    return lista.find((d) => d.zona === z && d.estado.ok) || lista.find((d) => d.zona === z) || lista[0] || null;
  }

  /* =================================================================
   * DORMIR
   * ctx = { esperar, pasarTiempo, actualizarVista, guardar, gen }
   * ================================================================= */
  function momentosHastaAmanecer() {
    return C().momentosHastaAmanecer[partida().momento] || 1;
  }

  async function dormir(id, ctx, o = {}) {
    const r = R()[id];
    const c = comprobar(id, o);
    if (!c.ok) {
      if (c.delata && c.enc) Hotel.alquilar(1, c.enc);    // la delación de hotel.js
      UI.mostrarAviso(c.motivo);
      return false;
    }
    // Pagar
    if (c.hotel && !Hotel.tieneHabitacion()) {
      const a = Hotel.alquilar(1, c.encargado);
      if (!a.ok) { UI.mostrarAviso(a.texto); return false; }
      Avisos.mostrar('Pagas solo esta noche en el Hotel del Cruce');
    } else if (c.coste > 0) {
      Inventario.sumarMonedas(-c.coste);
      if (c.encargado && Mente.estado(c.encargado)) Mente.estado(c.encargado).vida.monedas += c.coste;
      Escenas.flotanteJugador(`−${c.coste} monedas`, '#e9b85c');
    }
    if (o.anfitrion) Mente.registrar({ tipo: 'ayuda', autor: o.anfitrion, objetivo: 'jugador' });

    // Se acuesta (pose «dormir»), fundido a negro y amanece
    ctx.actualizarVista();
    await Escenas.reproducir({ animacion: 'dormir', actor: 'jugador', resultado: 'neutro' });
    const n = momentosHastaAmanecer();
    const curado = !!partida().flags.herido && r.cura && C().curaDormir;
    if (curado) Estado.aplicarEfectos({ flags: { herido: false } });
    const d = datos();
    d.noches++;
    d.ultimo = id;
    d.nocheTirada = partida().dia;   // esta noche ya no hay intemperie
    const sucesos = riesgos(r, id, o);
    Estado.registrar({
      tipo: 'sistema', titulo: `Duermes: ${r.nombre}`,
      texto: [r.texto, curado ? 'Tus heridas se cierran mientras duermes.' : '', ...sucesos].filter(Boolean).join(' '),
    });
    ctx.guardar();
    await ctx.esperar(Dialogo.transicionTexto('Duermes…', r.nombre), ctx.gen);
    await ctx.pasarTiempo(n, ctx.gen, { hotel: id === 'hotel', refugio: id });
    if (sucesos.length) Avisos.mostrar(sucesos[0], 'noche');
    return true;
  }

  /** Lo excepcional que pasa aunque duermas a cubierto. Devuelve textos para el diario. */
  function riesgos(r, id, o) {
    const textos = [];
    const zona = r.zona || Viaje.zonaActual();
    for (const x of r.riesgos || []) {
      const tirada = Estado.aleatorio();
      if (x.tipo === 'buscado') {
        if (Justicia.estadoReputacion(zona) !== 'buscado' || tirada >= (x.prob != null ? x.prob : C().probRiesgoBuscado)) continue;
        const alguacil = Agendas.autoridades().find((a) => vivo(a) && Mente.definicion(a).zona === zona) || null;
        if (alguacil && Justicia.pedir({ tipo: 'arresto', quien: alguacil, zona })) textos.push(`Antes del alba, unos golpes en la puerta: ${Mente.nombre(alguacil)} sabe dónde duermes.`);
      } else if (x.tipo === 'robo') {
        if (tirada >= x.prob) continue;
        const [a, b] = x.monedas || [1, 2];
        const n = Math.min(Inventario.monedas(), a + Math.floor(Estado.aleatorio() * (b - a + 1)));
        if (n <= 0) continue;
        Inventario.sumarMonedas(-n);
        textos.push(`Al despertar te faltan ${n} monedas de la bolsa.`);
      } else if (x.tipo === 'descubierto') {
        if (tirada >= x.prob) continue;
        const ed = o.edificio;
        const quien = ed ? Edificios.duenos(ed).filter((d) => vivo(d) && !Mente.esNino(d))[0] : null;
        if (quien) {
          Mente.aplicarEfecto(quien, { opinion: -25 });
          Mente.registrar({ tipo: 'desaire', autor: 'jugador', objetivo: quien });
          textos.push(`Al amanecer ${Mente.nombre(quien)} te encuentra dormido en su casa y te echa a gritos.`);
        }
      }
      // 'cofre': lo resuelve hotel.js al pasar cada momento
    }
    return textos;
  }

  const vivo = (id) => { const st = Mente.estado(id); return !!st && st.estado === 'vivo'; };

  /* =================================================================
   * LA NOCHE A LA INTEMPERIE (la llama flow.js en pasarTiempo)
   * ================================================================= */
  /** ¿Está el jugador en un camino? */
  function enCamino() {
    const j = Jugador.posicion();
    const r = C().radioCamino;
    for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const t = Mundo.tipoEnPixel(j.x + dx, j.y + dy);
      if (t === Mundo.T.CAMINO || t === Mundo.T.PUENTE) return true;
    }
    return false;
  }

  /**
   * Tras pasar el tiempo: si ha pasado (o empieza) la noche y no estás a
   * cubierto, devuelve el contexto para sortear una amenaza nocturna.
   * @param {string} antes momento antes de avanzar · @param {{diasPasados}} r
   */
  function contextoNoche(antes, r, opciones = {}) {
    const p = partida();
    if (!p || opciones.refugio || opciones.hotel || p.viaje.enCurso) return null;
    // Fase 9B: dentro de un edificio no estás a la intemperie
    if (typeof Interiores !== 'undefined' && Interiores.activo) return null;
    const d = datos();
    let dia = null;
    if (r.diasPasados > 0) dia = p.dia - 1;                    // ha pasado una noche entera
    else if (p.momento === 'noche' && antes !== 'noche') dia = p.dia;   // empieza la noche
    if (dia == null || d.nocheTirada >= dia) return null;
    d.nocheTirada = dia;
    const zona = Viaje.zonaActual();
    const base = enCamino() ? C().probNocheCamino : C().probNocheRaso;
    const prob = Util.limitar(base * (C().probNocheZona[zona] != null ? C().probNocheZona[zona] : 1), 0, 1);
    return { origen: 'noche', zona, x: Jugador.x, y: Jugador.y, probabilidad: prob };
  }

  /** Avisos al cambiar de momento (tarde: dónde dormir; noche: peligro). */
  function avisar(antes) {
    const p = partida();
    if (!p || p.momento === antes) return;
    const cerca = masCercano();
    if (p.momento === 'tarde' && C().avisoTarde && datos().avisoTarde !== p.dia) {
      datos().avisoTarde = p.dia;
      if (cerca) Avisos.mostrar(`Cae la tarde. Para pasar la noche: ${nombreCorto(cerca)} (${rumbo(cerca)}). Pulsa «Dormir» al llegar.`, 'noche');
    }
    if (p.momento === 'noche') {
      const a = aqui();
      if (!a && !(typeof Interiores !== 'undefined' && Interiores.activo)) Avisos.mostrar('Es de noche y estás a la intemperie: bandidos y alimañas rondan. Busca refugio o duerme con un ojo abierto.', 'noche');
    }
  }

  function nombreCorto(d) {
    const f = Edificios.ficha(d.edificio);
    return f ? f.nombre : d.nombre;
  }

  function rumbo(d) {
    const j = Jugador.posicion();
    const dx = d.puerta.x - j.x, dy = d.puerta.y - j.y;
    if (Math.hypot(dx, dy) < C().radioRefugio) return 'aquí mismo';
    const h = Math.abs(dx) > Math.abs(dy) * 0.5 ? (dx > 0 ? 'este' : 'oeste') : '';
    const v = Math.abs(dy) > Math.abs(dx) * 0.5 ? (dy > 0 ? 'sur' : 'norte') : '';
    return `al ${v && h ? v + h : v || h}`;
  }

  /* =================================================================
   * EL BOTÓN «DORMIR HASTA EL AMANECER»
   * ================================================================= */
  /** Opciones del botón según dónde estás (las muestra flow.js). */
  function opcionesDormir() {
    const filas = [];
    const a = aqui();
    if (a) {
      const c = a.estado;
      const precio = c.hotel && !Hotel.tieneHabitacion() ? ` — pagar solo esta noche (${c.coste} monedas)` : c.coste ? ` (${c.coste} monedas)` : '';
      filas.push({ texto: `Dormir en ${nombreCorto(a)}${precio}`, motivo: c.ok ? '' : c.motivo, refugio: a.id, edificio: a.edificio });
    } else {
      const m = masCercano();
      if (m) filas.push({ texto: `Ir a ${nombreCorto(m)} (${rumbo(m)})`, motivo: '', ir: m });
    }
    filas.push({ texto: 'Dormir al raso (peligroso de noche)', motivo: '', raso: true });
    return filas;
  }

  /** Para el mapa y el minimapa: los refugios con su puerta. */
  function marcas() {
    const res = [];
    for (const [id, r] of Object.entries(R())) {
      const p = Edificios.puerta(r.edificio);
      if (p) res.push({ id, x: p.x, y: p.y, nombre: r.nombre, hotel: id === 'hotel' });
    }
    return res;
  }

  return {
    normalizar,
    comprobar,
    disponibles,
    aqui,
    masCercano,
    dormir,
    contextoNoche,
    avisar,
    opcionesDormir,
    marcas,
    momentosHastaAmanecer,
    rumbo,
  };
})();
