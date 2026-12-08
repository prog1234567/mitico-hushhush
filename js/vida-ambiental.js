'use strict';
/* =====================================================================
 * vida-ambiental.js — Vida ambiental y dinamismo (fase 9C).
 *
 * Lo que se VE cuando no pasa ningún evento. Todo es PRESENTACIÓN: no
 * cambia nada de la partida (no usa Estado.aleatorio; lo que tiene que
 * ser igual cada vez se saca de la semilla con Util.hash2 / crearRNG).
 *
 *  · OFICIOS VISIBLES: quien trabaja en su sitio hace su oficio con su
 *    herramienta, su gesto y sus efectos (chispas, astillas, humo…).
 *    Datos: DatosVidaAmbiental.OFICIOS y POR_RUTINA.
 *  · VIDA SOCIAL: corros con burbujas cortas (según relaciones, emociones,
 *    guerra, rumores, el bosque, el clima y lo que piensan de ti), niños
 *    que juegan (siempre amable: nunca hay daño), gente que se sienta,
 *    come, regatea, reza o bebe en la posada, día de mercado, luto y
 *    funerales, fiestas, miedo y refugio, protestas y asambleas.
 *  · FIGURANTES: gente sin ficha (forasteros, soldados, dolientes,
 *    manifestantes, colas en el pozo, guardias que te buscan…). No se
 *    pueden pulsar, no bloquean el paso y solo existen cerca de la cámara.
 *  · EL ESTADO DEL MUNDO SE VE: farolas, ventanas encendidas, humo solo si
 *    hay alguien en casa, precios en un tablón, carteles de «se busca»,
 *    presos tras la reja, campamentos, banderas, barricadas, humo de la
 *    guerra, flores en las tumbas, casas tapiadas y restos de peleas.
 *
 * Cómo se engancha (todo con «typeof VidaAmbiental !== 'undefined'»):
 *   habitantes.js  actividad(h, u, dt, jugador) cuando el vecino ya ha
 *                  llegado a su sitio; pose(id), apariencia(h) y
 *                  dibujarMano(…) al dibujarle; factor de velocidad
 *   world.js       dibujarSuelo / dibujarMundo; chimeneaEncendida(deco)
 *   main.js        actualizar, entidades, luces y la capa de encima
 *
 * RENDIMIENTO: solo se anima lo cercano a la cámara (ConfigMundo
 * .vidaAmbiental.radio) y hay un presupuesto de figurantes, animales,
 * partículas y burbujas por calidad (completo · medio · mínimo, en el
 * menú). Si un fotograma cuesta más de msMax, se recorta solo.
 * ===================================================================== */

const VidaAmbiental = (() => {
  const C = () => ConfigMundo.vidaAmbiental;
  const D = () => DatosVidaAmbiental;
  const CONTORNO = '#1a1520';
  const PIXELES_POR_PASO = 7;
  const NIVELES = ['completo', 'medio', 'minimo'];
  const ROPA = ['#7a5a3a', '#5a6e4a', '#8a4a3a', '#4a5a7a', '#9a7a4a', '#6a4a6a', '#3a6a6a', '#a8784a', '#5a4a3a', '#7a7a6a'];

  let calidadElegida = leerCalidad();
  let recorte = 0;                   // escalones de calidad que se bajan solos si va lento
  let relojLento = 0, relojRapido = 0;
  let tiempo = 0, relojRefresco = 0;
  let ctx = null;                    // lo que pasa en el mundo (se refresca cada C().refresco s)
  let jugador = { x: -9999, y: -9999 };
  const acts = new Map();            // id del vecino → actividad
  const burbujas = [];
  const particulas = [];
  const figurantes = new Map();      // clave → figurante
  let props = [];                    // mobiliario y escenografía (entidades)
  let suelo = [];                    // cosas planas (surcos, rayuela, restos…)
  const grupos = new Map();          // juegos de niños: clave → { juego, centro, miembros }
  let forzadoMercado = null;         // depuración: true / false / null
  const forzadoOficio = new Map();   // depuración: id → oficio
  let funeralForzado = null;
  const coste = { ms: 0, max: 0, msDibujo: 0, ultimo: 0 };
  const rng = Util.crearRNG(90210);  // solo para el dibujo (no toca la partida)
  let registrado = false;
  const pastoresAhora = [];         // pastores trabajando (el rebaño les sigue)
  const cacheAp = new Map();         // apariencias de luto
  const cacheCara = new Map();

  /* =================================================================
   * CALIDAD
   * ================================================================= */
  function leerCalidad() {
    try {
      const v = localStorage.getItem(ConfigMundo.vidaAmbiental.claveCalidad);
      if (v && ConfigMundo.vidaAmbiental.presupuesto[v]) return v;
    } catch (e) { /* sin almacenamiento */ }
    return ConfigMundo.vidaAmbiental.calidadPorDefecto;
  }
  function fijarCalidad(nivel) {
    if (!C().presupuesto[nivel]) return calidadElegida;
    calidadElegida = nivel;
    recorte = 0;
    try { localStorage.setItem(C().claveCalidad, nivel); } catch (e) { /* nada */ }
    if (nivel === 'minimo') { for (const f of figurantes.values()) f.irse = true; }
    return calidadElegida;
  }
  function alternarCalidad() {
    return fijarCalidad(NIVELES[(NIVELES.indexOf(calidadElegida) + 1) % NIVELES.length]);
  }
  /** Calidad con el recorte automático aplicado. */
  function calidadEfectiva() {
    return NIVELES[Math.min(NIVELES.length - 1, NIVELES.indexOf(calidadElegida) + recorte)];
  }
  const presupuesto = () => C().presupuesto[calidadEfectiva()];

  /* =================================================================
   * UTILIDADES
   * ================================================================= */
  function hashTexto(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  /** 0..1 fijo para una clave (misma partida → mismo valor). */
  function azar(clave, n = 0) {
    const p = Estado.partida;
    return Util.hash2(hashTexto(String(clave)) ^ ((p ? p.semilla : 1) >>> 0), n * 7919 + 13);
  }
  const elegirDe = (lista, r) => lista[Math.floor(r * lista.length) % lista.length];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const vivo = (id) => { const st = Mente.estado(id); return !!st && st.estado === 'vivo'; };
  const DIRV = { izquierda: { x: -1, y: 0 }, derecha: { x: 1, y: 0 }, arriba: { x: 0, y: -1 }, abajo: { x: 0, y: 1 } };
  const ladoDe = (dir) => (dir === 'izquierda' ? -1 : 1);

  function enVista(x, y, margen = 40) {
    const v = ctx && ctx.vista;
    if (!v) return false;
    return x > v.x - margen && x < v.x + v.ancho + margen && y > v.y - margen && y < v.y + v.alto + margen + 30;
  }
  function cercaCamara(x, y, factor = 1) {
    return !!ctx && Math.hypot(x - ctx.centro.x, y - ctx.centro.y) <= C().radio * factor;
  }
  function vinculo(a, b) {
    const da = Mente.definicion(a), db = Mente.definicion(b);
    const ra = da && da.relaciones && da.relaciones[b];
    const rb = db && db.relaciones && db.relaciones[a];
    return (ra && ra.vinculo) || (rb && rb.vinculo) || null;
  }
  function puebloDeZona(z) {
    for (const k in D().PUEBLOS) if (D().PUEBLOS[k].zona === z) return k;
    return null;
  }
  function nombreJugador() {
    const pf = Estado.perfil;
    return (pf && pf.nombre) || 'el forastero';
  }

  /* =================================================================
   * QUÉ PASA EN EL MUNDO (cada C().refresco segundos)
   * ================================================================= */
  function esDiaMercado(pueblo) {
    const p = Estado.partida;
    if (!p) return false;
    if (forzadoMercado != null) return forzadoMercado && p.momento !== 'noche';
    const m = C().mercado;
    const des = m.desfase[pueblo] || 0;
    return (p.dia + des) % m.cadaDias === 0 && p.momento !== 'noche';
  }

  function refrescar() {
    const p = Estado.partida;
    if (!p || !Mundo.generado) { ctx = null; return; }
    const v = Mundo.vistaCamara();
    const centro = { x: v.x + v.ancho / 2, y: v.y + v.alto / 2 };
    const fase = typeof Guerra !== 'undefined' ? Guerra.fase() : 'pazTensa';
    const orden = (typeof DatosGuerra !== 'undefined' && DatosGuerra.FASES[fase]) ? DatosGuerra.FASES[fase].orden : 0;
    const tension = typeof Guerra !== 'undefined' ? Guerra.tension() : 0;
    const c = {
      dia: p.dia, momento: p.momento, noche: p.momento === 'noche',
      vista: v, centro, zona: Mundo.biomaEn(centro.x, centro.y),
      fase, orden, tension, ordenDe: (f) => (DatosGuerra.FASES[f] ? DatosGuerra.FASES[f].orden : 99),
      mercado: {}, fiesta: {}, protesta: {}, disputa: {}, escasez: {}, amenaza: {},
      luto: new Map(), funerales: [], buscado: {}, encarcelados: {}, abandonadas: [],
      pastores: [], restosDia: p.dia,
    };
    // Recursos de cada bando (escasez)
    const fac = p.guerra && p.guerra.facciones;
    for (const b of ['pueblo', 'aldea']) {
      const r = fac && fac[b] && fac[b].recursos;
      c.escasez[b] = { agua: !!r && r.agua < C().escasez, comida: !!r && r.comida < C().escasez };
    }
    // Pueblos: mercado, fiesta, protesta, asamblea
    for (const k in D().PUEBLOS) {
      const P = D().PUEBLOS[k];
      c.mercado[k] = esDiaMercado(k);
      const vecinos = Mente.IDS.filter((id) => vivo(id) && (Mente.definicion(id) || {}).zona === P.zona);
      const alegria = vecinos.length ? vecinos.reduce((s, id) => s + Mente.estado(id).emociones.alegria, 0) / vecinos.length : 0;
      const dia = c.momento !== 'noche';
      c.fiesta[k] = dia && ((c.mercado[k] && c.momento === 'tarde') || alegria > C().alegriaFiesta || (fase === 'desenlace' && c.momento === 'tarde'));
      const esc = c.escasez[P.bando] || {};
      let protesta = null;
      if (dia && (esc.agua || esc.comida) && azar('protestaE' + k + p.dia) < 0.6) protesta = 'escasez';
      else if (dia && tension >= C().tensionProtesta && (fase === 'escaramuzas' || fase === 'guerraAbierta') && azar('protestaP' + k + p.dia) < 0.5) protesta = 'paz';
      c.protesta[k] = c.fiesta[k] ? null : protesta;
      const cargo = p.mundo && p.mundo.cargos && p.mundo.cargos[P.concejo.cargo];
      c.disputa[k] = dia && cargo && cargo.disputa ? cargo.disputa.candidatos || [] : null;
    }
    // Amenaza: guerra abierta de noche, o algo grave hoy en la zona
    const hoy = (p.sucesos || []).filter((s) => s.dia === p.dia && (s.tipo === 'agresion' || s.tipo === 'asesinato'));
    for (const z of DatosBiomas.ORDEN) {
      c.amenaza[z] = (fase === 'guerraAbierta' && c.noche && (z === 'pueblo' || z === 'desierto')) || hoy.some((s) => s.zona === z);
    }
    // Luto y funerales
    for (const id of Mente.IDS) {
      const st = Mente.estado(id);
      if (!st || st.estado !== 'muerto') continue;
      const desde = (st.estadoDesde && st.estadoDesde.dia) || p.dia;
      const dias = p.dia - desde;
      if (dias > C().lutoDias && funeralForzado !== id) continue;
      const cuerpo = typeof Justicia !== 'undefined' ? Justicia.cuerpo(id) : null;
      const visible = !cuerpo || cuerpo.estado === 'enterrado';
      const dolientes = [];
      for (const o of Mente.IDS) {
        if (o === id || !vivo(o)) continue;
        if (vinculo(o, id) === 'familia' || Mente.relacion(o, id) >= C().relacionDuelo) {
          dolientes.push(o);
          const prev = c.luto.get(o);
          if (!prev || prev.dias > dias) c.luto.set(o, { muerto: id, dias });
        }
      }
      if (visible && ((dias <= C().funeralDias && !c.noche) || funeralForzado === id)) {
        c.funerales.push({ id, x: st.ubicacion.x, y: st.ubicacion.y, zona: st.ubicacion.zona, dolientes });
      }
    }
    // Justicia visible
    if (typeof Justicia !== 'undefined') {
      for (const z in D().CARTELES) {
        if (Justicia.estadoReputacion(z) === 'buscado') {
          const zj = Justicia.zona(z) || {};
          c.buscado[z] = Math.round(zj.recompensa || 0);
        }
      }
    }
    for (const id of Mente.IDS) {
      const st = Mente.estado(id);
      if (st && st.estado === 'encarcelado') {
        const z = (Mente.definicion(id) || {}).zona || 'pueblo';
        (c.encarcelados[z] = c.encarcelados[z] || []).push(id);
      }
    }
    // Casas abandonadas (nadie vive ya)
    if (typeof Edificios !== 'undefined') {
      for (const id of Edificios.todos()) {
        const f = Edificios.ficha(id);
        if (!f || f.tipo !== 'casa') continue;
        const d = Edificios.duenos(id);
        if (f.vacia || (d.length && !d.some(vivo))) c.abandonadas.push(id);
      }
    }
    // Restos que caducan
    const A = p.ambiente;
    if (A && A.restos.length) A.restos = A.restos.filter((r) => p.dia - r.dia <= C().restosDias);

    ctx = c;
    montarEscena();
    sincronizarFigurantes();
  }

  /* =================================================================
   * ACTIVIDADES DE LOS VECINOS
   * ================================================================= */
  function oficioDe(id) {
    if (forzadoOficio.has(id)) return forzadoOficio.get(id);
    const d = Mente.definicion(id);
    if (!d) return null;
    const porZona = D().POR_RUTINA_ZONA[d.zona];
    return (porZona && porZona[d.rutina]) || D().POR_RUTINA[d.rutina] || null;
  }

  /** Sitio de trabajo de un oficio (o null: donde ya está). */
  function calcPuesto(def, u, id) {
    const pu = def.puesto;
    if (!pu) return null;
    let base = null;
    if (pu.edificio && typeof Edificios !== 'undefined') {
      const d = Edificios.decorado(pu.edificio);
      if (d) base = { x: d.x + (pu.dx || 0), y: d.y + (pu.dy || 0) };
    } else if (pu.decorado) {
      const tipos = [pu.decorado].concat(pu.otros || []);
      let mejor = null, md = pu.max || 200;
      for (const d of Mundo.decoradosMapa()) {
        if (!tipos.includes(d.sprite)) continue;
        const k = Math.hypot(d.x - u.x, d.y - u.y);
        if (k < md) { md = k; mejor = d; }
      }
      if (mejor) base = { x: mejor.x + (pu.dx || 0), y: mejor.y + (pu.dy || 0) };
    }
    if (!base) return null;
    // Si trabajan dos en el mismo sitio, uno a cada lado
    const lado = (azar(id, 3) - 0.5) * 12;
    let p = { x: base.x + lado, y: base.y };
    if (Math.hypot(p.x - u.x, p.y - u.y) > 150) return null;
    if (!Mundo.puedeEstar(p.x, p.y)) p = Mundo.sueloCercano(p.x, p.y);
    if (!Mundo.puedeEstar(p.x, p.y) || Math.hypot(p.x - base.x, p.y - base.y) > 26) return null;
    return p;
  }

  function puntoLibre(x, y, radio, clave) {
    for (let k = 0; k < 6; k++) {
      const a = azar(clave, k) * Util.TAU, r = radio * (0.4 + azar(clave, k + 10) * 0.6);
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.6;
      if (Mundo.puedeEstar(px, py)) return { x: px, y: py };
    }
    return Mundo.puedeEstar(x, y) ? { x, y } : null;
  }

  function cercano(lista, u, max) {
    let mejor = null, md = max;
    for (const b of lista) {
      const k = Math.hypot(b.x - u.x, b.y - u.y);
      if (k < md) { md = k; mejor = b; }
    }
    return mejor;
  }

  /** La actividad que toca ahora (sin estado: se recalcula cada poco). */
  function elegirTipo(h, u, st) {
    const id = h.id;
    const c = ctx;
    const acc = st.vida && st.vida.accion;
    const nino = Mente.esNino(id);
    const zona = u.zona || Mundo.biomaEn(u.x, u.y);
    const pueblo = puebloDeZona(zona);
    const P = pueblo ? D().PUEBLOS[pueblo] : null;
    const oficio = oficioDe(id);
    const def = oficio ? D().OFICIOS[oficio] : null;
    const guardian = def && (def.gesto === 'patrulla' || def.gesto === 'vigia');
    if (forzadoOficio.has(id)) return { tipo: 'oficio', oficio };
    // Miedo: a casa (o a cubierto)
    if (!guardian && (c.amenaza[zona] || st.emociones.miedo >= C().miedoRefugio) && acc !== 'pelear' && acc !== 'huir') return { tipo: 'refugio' };
    // Duelo y funerales
    const luto = c.luto.get(id);
    if (luto) {
      const fun = c.funerales.find((f) => f.id === luto.muerto);
      if (fun && Math.hypot(fun.x - u.x, fun.y - u.y) < 320) return { tipo: 'duelo', funeral: fun };
    }
    // Cobijo si llueve fuerte (quien no trabaja)
    if (acc !== 'trabajar' && acc !== 'vigilar' && typeof Clima !== 'undefined' && Clima.refugio(u.x, u.y)) return { tipo: 'cobijo' };
    if (nino) return c.noche ? null : { tipo: 'jugar' };
    if (P && c.fiesta[pueblo] && (acc === 'pasear' || acc === 'socializar' || acc === 'descansar' || acc === 'comer') && Math.hypot(P.plaza.x - u.x, P.plaza.y - u.y) < 320) return { tipo: 'bailar', pueblo };
    if (P && c.protesta[pueblo] && (acc === 'pasear' || acc === 'socializar' || acc === 'discutir') && Math.hypot(P.plaza.x - u.x, P.plaza.y - u.y) < 320) {
      const postura = (Mente.definicion(id) || {}).posturaGuerra;
      if (c.protesta[pueblo] === 'escasez' || postura === 'pacifista' || azar(id + c.dia, 4) < 0.4) return { tipo: 'protestar', pueblo, motivo: c.protesta[pueblo] };
    }
    if (P && c.disputa[pueblo] && (acc === 'socializar' || acc === 'pasear') && Math.hypot(P.concejo.x - u.x, P.concejo.y - u.y) < 320) return { tipo: 'asamblea', pueblo };
    if ((acc === 'trabajar' || acc === 'vigilar') && def) {
      if (c.noche && !def.noche) return null;
      return { tipo: 'oficio', oficio };
    }
    if (acc === 'comer') return { tipo: 'comer' };
    if (acc === 'socializar') return { tipo: c.noche && P ? 'beber' : 'charlar' };
    if (acc === 'comerciar') return { tipo: 'regatear' };
    if (acc === 'pasear' || acc === 'descansar') {
      const r = azar(id + ':' + c.dia + c.momento, 5);
      if (!c.noche && r < 0.25) return { tipo: 'rezar' };
      if (r < 0.6) return { tipo: 'sentarse' };
      if (P && c.mercado[pueblo]) return { tipo: 'mercado', pueblo };
    }
    return null;
  }

  /** Crea la actividad (con su sitio) para un tipo. */
  function crearActividad(h, u, t) {
    const id = h.id;
    const a = { tipo: t.tipo, u, clave: claveTipo(t), t: 0, fase: azar(id, 1) * 10, frase: 2 + azar(id, 2) * 4, ir: null, en: null, pose: null };
    switch (t.tipo) {
      case 'oficio': {
        const def = D().OFICIOS[t.oficio];
        a.oficio = t.oficio;
        a.base = t.oficio;
        a.en = calcPuesto(def, u, id) || { x: h.pos.x, y: h.pos.y };
        if (def.gesto === 'vaiven' || def.gesto === 'patrulla') {
          const r = def.vaiven || 30;
          const s = azar(id, 6) < 0.5 ? -1 : 1;
          let b = { x: a.en.x + s * r, y: a.en.y };
          if (!Mundo.puedeEstar(b.x, b.y)) b = { x: a.en.x - s * r, y: a.en.y };
          if (!Mundo.puedeEstar(b.x, b.y)) b = { x: a.en.x, y: a.en.y + r * 0.5 };
          a.b = Mundo.puedeEstar(b.x, b.y) ? b : { x: a.en.x, y: a.en.y };
        }
        if (def.prop) a.prop = { tipo: def.prop, x: a.en.x + (DIRV[def.dir || 'derecha'] || DIRV.derecha).x * 11, y: a.en.y + (def.dir === 'abajo' ? 6 : 1) };
        if (def.prop === 'surcos') a.prop.x = a.en.x + 12;
        break;
      }
      case 'refugio': {
        const casa = (Mente.definicion(id) || {}).casa;
        const L = casa && DatosVida.LUGARES[casa];
        const ed = typeof Edificios !== 'undefined' ? Edificios.todos().find((e) => (Edificios.ficha(e) || {}).lugar === casa) : null;
        const pu = ed ? Edificios.puerta(ed) : (L ? { x: L.x, y: L.y } : null);
        a.en = pu && Math.hypot(pu.x - u.x, pu.y - u.y) < 260 ? pu : { x: h.pos.x, y: h.pos.y };
        break;
      }
      case 'cobijo': {
        // Bajo el alero de la casa más cercana (o bajo un árbol)
        let mejor = null, md = 170;
        for (const d of Mundo.decoradosMapa()) {
          if (!d.info || !(d.info.ventanas || d.info.arbol)) continue;
          const k = Math.hypot(d.x - u.x, d.y - u.y);
          if (k < md) { md = k; mejor = d; }
        }
        if (mejor) {
          const p = puntoLibre(mejor.x + (azar(id, 7) - 0.5) * 20, mejor.y + 6, 10, id + 'cob');
          a.en = p || { x: h.pos.x, y: h.pos.y };
        } else a.en = { x: h.pos.x, y: h.pos.y };
        break;
      }
      case 'duelo': {
        const f = t.funeral;
        const i = Math.max(0, f.dolientes.indexOf(id));
        const ang = Math.PI * (0.15 + 0.7 * ((i % 6) / 5));
        const p = { x: f.x + Math.cos(ang) * (16 + (i >= 6 ? 10 : 0)) * (i % 2 ? -1 : 1), y: f.y + Math.sin(ang) * 9 + 4 };
        a.en = Mundo.puedeEstar(p.x, p.y) ? p : (puntoLibre(f.x, f.y + 8, 20, id + 'duelo') || { x: h.pos.x, y: h.pos.y });
        a.funeral = f;
        break;
      }
      case 'bailar': case 'protestar': case 'asamblea': {
        const P = D().PUEBLOS[t.pueblo];
        const centro = t.tipo === 'asamblea' ? { x: P.concejo.x, y: P.concejo.y + 22 } : P.plaza;
        a.centro = centro;
        a.pueblo = t.pueblo;
        a.motivo = t.motivo;
        a.en = puntoLibre(centro.x, centro.y, t.tipo === 'bailar' ? 34 : 26, id + t.tipo + ctx.dia) || { x: h.pos.x, y: h.pos.y };
        break;
      }
      case 'jugar': a.en = { x: h.pos.x, y: h.pos.y }; break;
      case 'comer': case 'sentarse': {
        const b = cercano(D().BANCOS, u, t.tipo === 'comer' ? 140 : 110);
        if (b) { a.banco = b; a.en = { x: b.x + (azar(id, 8) < 0.5 ? -5 : 5), y: b.y + 1 }; if (!Mundo.puedeEstar(a.en.x, a.en.y)) a.en = Mundo.sueloCercano(a.en.x, a.en.y); }
        else if (t.tipo === 'sentarse') return null;
        else a.en = { x: h.pos.x, y: h.pos.y };
        break;
      }
      case 'rezar': {
        if (typeof Edificios === 'undefined') return null;
        const tem = Edificios.decorado('templo');
        if (!tem || Math.hypot(tem.x - u.x, tem.y - u.y) > 170) return null;
        a.en = puntoLibre(tem.x, tem.y + 14, 16, id + 'rezo');
        if (!a.en) return null;
        break;
      }
      case 'regatear': {
        let mejor = null, md = 130;
        for (const d of Mundo.decoradosMapa()) {
          if (d.sprite !== 'puesto' && d.sprite !== 'tienda') continue;
          const k = Math.hypot(d.x - u.x, d.y - u.y);
          if (k < md) { md = k; mejor = d; }
        }
        if (!mejor) return null;
        a.puesto = mejor;
        a.en = puntoLibre(mejor.x + (azar(id, 9) - 0.5) * 20, mejor.y + 20, 6, id + 'regateo') || { x: h.pos.x, y: h.pos.y };
        break;
      }
      case 'charlar': case 'beber': {
        a.en = { x: h.pos.x, y: h.pos.y };
        if (t.tipo === 'beber' && typeof Edificios !== 'undefined') {
          const pos = Edificios.decorado(ctx.zona === 'desierto' ? 'posadaOasis' : 'hotel');
          if (pos && Math.hypot(pos.x - u.x, pos.y - u.y) < 140) a.en = puntoLibre(pos.x, pos.y + 24, 24, id + 'beber') || a.en;
        }
        break;
      }
      case 'mercado': {
        a.pueblo = t.pueblo;
        a.en = { x: h.pos.x, y: h.pos.y };
        break;
      }
      default: return null;
    }
    return a;
  }

  const claveTipo = (t) => (t ? t.tipo + ':' + (t.oficio || t.pueblo || (t.funeral && t.funeral.id) || '') + ':' + (t.motivo || '') : '');

  /**
   * (Lo llama habitantes.js) El vecino ya está en su sitio lógico.
   * @returns null (paseo normal) · 'quieto' · 'propio' (ya le he movido yo)
   *          · { ir: {x, y} } (que camine hasta ahí)
   */
  function actividad(h, u, dt, posJugador) {
    if (!ctx || !h.pos) return null;
    const id = h.id;
    const st = Mente.estado(id);
    if (!st || (typeof Escenas !== 'undefined' && Escenas.pose(id))) { acts.delete(id); return null; }
    let a = acts.get(id);
    if (!a || a.u !== u || (a.revisar -= dt) <= 0) {
      const t = elegirTipo(h, u, st);
      const clave = claveTipo(t);
      if (!a || a.u !== u || a.clave !== clave) {
        a = t ? crearActividad(h, u, t) : null;
        if (a) acts.set(id, a); else { acts.set(id, { tipo: null, u, clave, revisar: 2 }); return null; }
      }
      a.revisar = 2;
    }
    if (!a.tipo) return null;
    a.visto = tiempo;
    // Si el jugador se le acerca mucho, se para (para hablar con él)
    if (posJugador && Math.hypot(posJugador.x - h.pos.x, posJugador.y - h.pos.y) < 20 && a.tipo !== 'jugar') { a.pose = null; h.dirMov = null; h.frame = 0; return 'quieto'; }
    // Primero, llegar a su sitio
    if (a.en && !a.llegado) {
      if (Math.hypot(a.en.x - h.pos.x, a.en.y - h.pos.y) > 3 && !a.pedido) return { ir: a.en, aceptar: () => { a.pedido = true; } };
      a.llegado = true;
      a.en = { x: h.pos.x, y: h.pos.y };
    }
    return ejecutar(h, a, dt);
  }

  /** Mueve al vecino (o figurante) hacia un punto. @returns true si ha llegado */
  function moverHacia(h, x, y, vel, dt) {
    const p = h.pos;
    const dx = x - p.x, dy = y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.6) { h.dirMov = null; h.frame = 0; return true; }
    const paso = Math.min(d, vel * dt * (typeof Clima !== 'undefined' ? Clima.factorVelocidad(p.x, p.y) : 1));
    const nx = p.x + (dx / d) * paso, ny = p.y + (dy / d) * paso;
    if (!Mundo.puedeEstar(nx, ny)) { h.dirMov = null; h.frame = 0; return true; }
    p.x = nx; p.y = ny;
    h.distancia = (h.distancia || 0) + paso;
    h.dirMov = Jugador.direccionHacia(dx, dy);
    h.frame = Math.floor(h.distancia / PIXELES_POR_PASO) % 4;
    return false;
  }

  const poseBase = () => ({ dx: 0, dy: 0, rot: 0, alfa: 1, escalaY: 1, dir: null, frame: 0 });

  function ejecutar(h, a, dt) {
    a.t += dt;
    const T = tiempo + a.fase;
    const p = poseBase();
    a.pose = p;
    a.herramienta = null;
    a.alto = 0;
    a.extra = null;
    switch (a.tipo) {
      case 'oficio': return ejecutarOficio(h, a, dt, p);
      case 'refugio': {
        // Tiembla junto a su puerta y avisa
        p.dx = Math.sin(T * 30) > 0.6 ? 1 : 0;
        p.dir = 'abajo';
        if ((a.frase -= dt) <= 0) { a.frase = 5 + rng() * 5; decir(h.id, h.pos, frase('refugio', h.id)); }
        return 'propio';
      }
      case 'cobijo': {
        p.dir = 'abajo';
        a.herramienta = 'paraguas';
        if ((a.frase -= dt) <= 0) { a.frase = 9 + rng() * 8; decir(h.id, h.pos, frase('clima', h.id)); }
        return 'propio';
      }
      case 'duelo': {
        const f = a.funeral;
        p.dir = Jugador.direccionHacia(f.x - h.pos.x, f.y - h.pos.y);
        p.escalaY = 0.94;
        p.dy = Math.sin(T * 0.8) > 0.7 ? 1 : 0;
        a.herramienta = 'flores';
        if ((a.frase -= dt) <= 0) { a.frase = 7 + rng() * 7; decir(h.id, h.pos, frase('duelo', h.id, { muerto: f.id })); }
        return 'propio';
      }
      case 'jugar': return ejecutarJuego(h, a, dt, p);
      case 'bailar': {
        const ang = T * 1.4;
        const r = 4;
        const x = a.en.x + Math.cos(ang) * r, y = a.en.y + Math.sin(ang) * r * 0.5;
        if (Mundo.puedeEstar(x, y)) { h.pos.x = x; h.pos.y = y; }
        p.dy = -Math.abs(Math.round(Math.sin(T * 6) * 2));
        p.dir = ['abajo', 'derecha', 'arriba', 'izquierda'][Math.floor(T * 1.5) % 4];
        p.frame = Math.floor(T * 6) % 4;
        if (rng() < dt * 0.6) emitir('notas', h.pos.x, h.pos.y - 26);
        if ((a.frase -= dt) <= 0) { a.frase = 6 + rng() * 6; decir(h.id, h.pos, frase('fiesta', h.id)); }
        return 'propio';
      }
      case 'protestar': {
        p.dir = Jugador.direccionHacia(a.centro.x - h.pos.x, a.centro.y - 30 - h.pos.y);
        p.dy = Math.sin(T * 4) > 0.5 ? -1 : 0;
        a.herramienta = 'pancarta';
        a.alto = Math.sin(T * 4) > 0 ? 1 : 0.6;
        if ((a.frase -= dt) <= 0) { a.frase = 4 + rng() * 5; decir(h.id, h.pos, frase(a.motivo === 'escasez' ? 'protestaEscasez' : 'protestaPaz', h.id)); }
        return 'propio';
      }
      case 'asamblea': {
        p.dir = 'arriba';
        if (Math.sin(T * 0.7) > 0.8) { p.dy = -1; a.herramienta = 'mano'; a.alto = 1; }
        if ((a.frase -= dt) <= 0) {
          a.frase = 6 + rng() * 6;
          const cand = (ctx.disputa[a.pueblo] || []);
          const nom = cand.length ? Mente.nombre(elegirDe(cand, rng())) : 'nadie';
          decir(h.id, h.pos, frase('concejo', h.id, { a: nom }));
        }
        return 'propio';
      }
      case 'comer': {
        if (a.banco) { p.escalaY = 0.86; p.dir = 'abajo'; }
        a.herramienta = 'cuenco';
        a.alto = Math.sin(T * 1.6) > 0.6 ? 1 : 0;
        if ((a.frase -= dt) <= 0) { a.frase = 8 + rng() * 8; charla(h, a); }
        return 'propio';
      }
      case 'sentarse': {
        p.escalaY = 0.86; p.dir = 'abajo';
        if ((a.frase -= dt) <= 0) { a.frase = 10 + rng() * 10; charla(h, a); }
        return 'propio';
      }
      case 'rezar': {
        p.escalaY = 0.8; p.dir = 'arriba';
        p.dy = Math.sin(T * 0.9) > 0.85 ? 1 : 0;
        if (rng() < dt * 0.3) emitir('luz', h.pos.x, h.pos.y - 18);
        return 'propio';
      }
      case 'regatear': {
        p.dir = Jugador.direccionHacia(a.puesto.x - h.pos.x, a.puesto.y - h.pos.y);
        if (Math.sin(T * 2) > 0.7) p.dy = -1;
        if ((a.frase -= dt) <= 0) {
          a.frase = 5 + rng() * 5;
          decir(h.id, h.pos, frase('regateoCliente', h.id));
          const vend = { x: a.puesto.x, y: a.puesto.y + 2 };
          setTimeoutBurbuja(C().respuestaSeg, null, vend, frase('regateoVendedor', h.id));
        }
        return 'propio';
      }
      case 'charlar': case 'beber': {
        // Mira al corro (los vecinos que charlan cerca)
        const otro = vecinoCercano(h, C().radioGrupo);
        if (otro) p.dir = Jugador.direccionHacia(otro.pos.x - h.pos.x, otro.pos.y - h.pos.y);
        if (a.tipo === 'beber') { a.herramienta = 'jarra'; a.alto = Math.sin(T * 0.9) > 0.75 ? 1 : 0; }
        else if (Math.sin(T * 2.3) > 0.8) p.dy = -1;
        if ((a.frase -= dt) <= 0) {
          const [m, n] = C().charlaCada;
          a.frase = m + rng() * (n - m) + 2;
          charla(h, a, otro);
        }
        return 'propio';
      }
      case 'mercado': {
        // Va de puesto en puesto
        if (!a.destino || moverHacia(h, a.destino.x, a.destino.y, C().velocidadFigurante * 0.8, dt)) {
          a.espera = (a.espera || 0) - dt;
          p.dir = 'arriba';
          if (a.espera <= 0) {
            const P = D().PUEBLOS[a.pueblo];
            a.destino = puntoLibre(P.mercado.x, P.mercado.y, 70, h.id + 'm' + Math.floor(a.t)) || a.en;
            a.espera = 2 + rng() * 4;
          }
          if (h.dirMov) p.dir = null;
        } else p.dir = null;
        if ((a.frase -= dt) <= 0) { a.frase = 10 + rng() * 8; decir(h.id, h.pos, frase('mercado', h.id)); }
        if (h.dirMov) { a.pose = null; }
        return 'propio';
      }
      default: return null;
    }
  }

  function ejecutarOficio(h, a, dt, p) {
    // Turnos (amasar ↔ sacar pan, regar ↔ cosechar)
    let def = D().OFICIOS[a.oficio];
    if (def.alterna && a.t > 14) { a.t = 0; a.oficio = a.oficio === a.base ? def.alterna : a.base; def = D().OFICIOS[a.oficio] || def; }
    const ciclo = def.ciclo || 1;
    const T = tiempo + a.fase;
    const f = (T % ciclo) / ciclo;
    p.dir = def.dir || null;
    a.herramienta = def.herramienta;
    if (def.farolNoche && ctx.noche) a.extra = 'farol';
    const prev = a.fPrev == null ? f : a.fPrev;
    a.fPrev = f;
    const golpe = prev < 0.55 && f >= 0.55;
    const enPantalla = enVista(h.pos.x, h.pos.y);
    const s = ladoDe(def.dir);
    switch (def.gesto) {
      case 'golpe':
        a.alto = f < 0.55 ? Util.limitar(f / 0.4, 0, 1) : Util.limitar(1 - (f - 0.55) / 0.12, 0, 1);
        p.rot = (f < 0.55 ? -0.05 : 0.07) * s;
        p.dy = f >= 0.55 && f < 0.65 ? 1 : 0;
        if (golpe && enPantalla && def.efecto) emitir(def.efecto, h.pos.x + s * 9, h.pos.y - 4);
        break;
      case 'agacharse':
        p.escalaY = f < 0.5 ? 0.8 : 0.92;
        if (golpe && enPantalla && def.efecto) emitir(def.efecto, h.pos.x + 3, h.pos.y - 2);
        break;
      case 'arrodillarse':
        p.escalaY = 0.78; p.dy = f > 0.8 ? 1 : 0;
        if (golpe && enPantalla && def.efecto) emitir(def.efecto, h.pos.x, h.pos.y - 16);
        break;
      case 'remover':
        p.dx = Math.round(Math.sin(f * Util.TAU));
        a.alto = (Math.sin(f * Util.TAU) + 1) / 2;
        if (golpe && enPantalla && def.efecto) emitir(def.efecto, h.pos.x + (p.dir === 'abajo' ? 0 : s * 8), h.pos.y - (p.dir === 'abajo' ? -2 : 6));
        break;
      case 'balanceo':
        p.rot = Math.sin(f * Util.TAU) * 0.07;
        a.alto = (Math.sin(f * Util.TAU) + 1) / 2;
        if (golpe && enPantalla && def.efecto) emitir(def.efecto, h.pos.x + s * 9, h.pos.y - 3);
        break;
      case 'sentado':
        p.escalaY = 0.84;
        a.alto = 0.5 + Math.sin(T * 0.7) * 0.2;
        if (golpe && enPantalla && def.efecto) emitir(def.efecto, h.pos.x + s * 22, h.pos.y + 6);
        break;
      case 'pregonar':
        p.dy = f < 0.1 ? -1 : 0;
        if ((a.frase -= dt) <= 0) {
          const [m, n] = C().pregonCada;
          a.frase = m + rng() * (n - m);
          const z = Mundo.biomaEn(h.pos.x, h.pos.y);
          const id = def.frases === 'pregon' && z === 'desierto' ? 'pregonDesierto' : (def.frases || 'pregon');
          decir(h.id, h.pos, frase(id, h.id));
          a.alto = 1;
        }
        break;
      case 'vigia': {
        const k = Math.floor(T / ciclo) % 4;
        p.dir = ['izquierda', 'abajo', 'derecha', 'abajo'][k];
        if (def.herramienta === 'libro' && ctx.noche) p.dir = 'arriba';
        break;
      }
      case 'patrulla': case 'vaiven': {
        // Va y viene entre dos puntos, con una pausa en cada extremo
        const B = a.b || a.en;
        if (a.haciaB == null) a.haciaB = true;
        const obj = a.haciaB ? B : a.en;
        if (a.pausa > 0) {
          a.pausa -= dt;
          p.dir = def.gesto === 'patrulla' ? (Math.floor(T) % 2 ? 'izquierda' : 'derecha') : 'abajo';
          a.alto = def.camello && !a.haciaB ? 1 : 0;
          if (a.pausa <= 0) a.haciaB = !a.haciaB;
        } else {
          const vel = def.gesto === 'patrulla' ? C().velocidadFigurante * 0.8 : C().velocidadFigurante;
          if (moverHacia(h, obj.x, obj.y, vel, dt)) a.pausa = ciclo / 2;
          a.pose = null;
          a.alto = def.camello && a.haciaB ? 0 : 0;
        }
        if (def.frases && (a.frase -= dt) <= 0) { a.frase = 6 + rng() * 6; decir(h.id, h.pos, frase(def.frases, h.id)); }
        break;
      }
      default: break;
    }
    if (def.frases && def.gesto !== 'pregonar' && def.gesto !== 'vaiven' && def.gesto !== 'patrulla' && (a.frase -= dt) <= 0) {
      a.frase = 7 + rng() * 6; decir(h.id, h.pos, frase(def.frases, h.id));
    }
    // Rebaño, camello de la caravana
    if (def.rebano && pastoresAhora.length < 8) pastoresAhora.push({ x: h.pos.x, y: h.pos.y });
    if (def.rebano && typeof Animales !== 'undefined') {
      for (let k = 0; k < 3; k++) Animales.acompanante('rebano:' + h.id + k, def.rebano, a.en.x + 16 + k * 9, a.en.y + 8 + (k % 2) * 6);
    }
    if (def.camello && typeof Animales !== 'undefined' && a.b) {
      Animales.acompanante('caravana:' + h.id, 'camello', a.b.x + (a.b.x >= a.en.x ? 14 : -14), a.b.y + 2);
    }
    return 'propio';
  }

  /* ---------- Niños que juegan (siempre amable) ---------- */
  function ejecutarJuego(h, a, dt, p) {
    const g = grupoDe(h.id);
    if (!g) { p.dir = 'abajo'; return 'propio'; }
    const i = g.miembros.indexOf(h.id), n = g.miembros.length;
    const T = tiempo;
    let obj = null;
    switch (g.juego) {
      case 'corretear': case 'pillar': {
        const ang = T * (g.juego === 'pillar' ? 1.6 : 1.1) + (i / n) * Util.TAU + (g.juego === 'pillar' && i === g.quien ? -0.6 : 0);
        obj = { x: g.centro.x + Math.cos(ang) * 22, y: g.centro.y + Math.sin(ang) * 12 };
        if (g.juego === 'pillar' && (g.cambio -= dt / Math.max(1, n)) <= 0) {
          g.cambio = 5 + rng() * 3;
          const nuevo = (g.quien + 1) % n;
          if (g.miembros[g.quien] === h.id) decir(h.id, h.pos, '¡Te pillé!');
          g.quien = nuevo;
        }
        break;
      }
      case 'comba': {
        if (n >= 3 && i < 2) { obj = { x: g.centro.x + (i ? 14 : -14), y: g.centro.y }; p.dir = i ? 'izquierda' : 'derecha'; }
        else { obj = { x: g.centro.x + (i - 2) * 4, y: g.centro.y + 1 }; p.dy = -Math.round(Math.abs(Math.sin(T * Math.PI * 1.25)) * 4); }
        g.comba = true;
        break;
      }
      case 'pelota': {
        const ang = (i / n) * Util.TAU;
        obj = { x: g.centro.x + Math.cos(ang) * 20, y: g.centro.y + Math.sin(ang) * 10 };
        p.dir = Jugador.direccionHacia(g.centro.x - h.pos.x, g.centro.y - h.pos.y);
        break;
      }
      case 'rayuela': {
        const k = Math.floor(T * 1.2 + i * 3) % 10;
        const paso = k < 5 ? k : 9 - k;
        obj = i === Math.floor(T / 8) % n ? { x: g.centro.x - 10 + paso * 5, y: g.centro.y } : { x: g.centro.x - 18, y: g.centro.y + 8 + i * 3 };
        if (i === Math.floor(T / 8) % n) { p.dy = -Math.round(Math.abs(Math.sin(T * Math.PI * 1.2)) * 3); p.dir = 'derecha'; }
        break;
      }
      default: break;
    }
    if (obj && Mundo.puedeEstar(obj.x, obj.y)) {
      const llegado = moverHacia(h, obj.x, obj.y, C().velocidadNino, dt);
      if (!llegado) { a.pose = null; }
    }
    if (!h.dirMov && !p.dir) p.dir = Jugador.direccionHacia(g.centro.x - h.pos.x, g.centro.y - h.pos.y);
    if ((a.frase -= dt) <= 0) { a.frase = 5 + rng() * 7; if (rng() < 0.6) decir(h.id, h.pos, frase('ninos', h.id)); }
    return 'propio';
  }

  /** Grupos de niños que juegan (vecinos y figurantes), cada pocos segundos. */
  function rehacerGrupos() {
    const ninos = [];
    for (const [id, a] of acts) if (a.tipo === 'jugar' && tiempo - a.visto < 1 && vivo(id)) {
      const pos = Habitantes.dondeEsta(id);
      if (pos) ninos.push({ id, x: a.u.x, y: a.u.y });
    }
    for (const f of figurantes.values()) if (f.tipo === 'nino' && !f.irse) ninos.push({ id: f.clave, x: f.casa.x, y: f.casa.y });
    const usados = new Set();
    const previos = new Map(grupos);
    grupos.clear();
    for (const n of ninos) {
      if (usados.has(n.id)) continue;
      const miembros = ninos.filter((o) => !usados.has(o.id) && Math.hypot(o.x - n.x, o.y - n.y) < 110);
      miembros.forEach((o) => usados.add(o.id));
      const ids = miembros.map((o) => o.id).sort();
      const clave = ids[0];
      const prev = previos.get(clave);
      let centro = prev ? prev.centro : null;
      if (!centro) {
        const cx = miembros.reduce((s, o) => s + o.x, 0) / miembros.length, cy = miembros.reduce((s, o) => s + o.y, 0) / miembros.length + 10;
        centro = Mundo.puedeEstar(cx, cy) ? { x: cx, y: cy } : Mundo.sueloCercano(cx, cy);
      }
      const p = Estado.partida;
      const juego = ids.length === 1 ? 'corretear' : D().JUEGOS[Math.floor(azar(clave + (p ? p.dia + p.momento : ''), 11) * D().JUEGOS.length)];
      grupos.set(clave, { clave, juego: juego === 'comba' && ids.length < 3 ? 'pelota' : juego, centro, miembros: ids, quien: prev ? prev.quien % ids.length : 0, cambio: prev ? prev.cambio : 4 });
    }
  }
  function grupoDe(id) {
    for (const g of grupos.values()) if (g.miembros.includes(id)) return g;
    return null;
  }

  function vecinoCercano(h, radio) {
    let mejor = null, md = radio;
    for (const [id, a] of acts) {
      if (id === h.id || !a.tipo || tiempo - (a.visto || -9) > 1) continue;
      const pos = Habitantes.dondeEsta(id);
      if (!pos) continue;
      const d = Math.hypot(pos.x - h.pos.x, pos.y - h.pos.y);
      if (d < md && d > 2) { md = d; mejor = { id, pos }; }
    }
    return mejor;
  }

  /* =================================================================
   * FRASES Y BURBUJAS
   * ================================================================= */
  function frase(clave, id, extra = {}) {
    let lista = D().FRASES[clave];
    if (clave === 'clima') {
      const tipo = typeof Clima !== 'undefined' ? Clima.actual(Mundo.biomaEn(ctx.centro.x, ctx.centro.y)) : 'despejado';
      lista = D().FRASES.clima[tipo] || D().FRASES.saludo;
    }
    if (!Array.isArray(lista)) lista = D().FRASES.saludo;
    return rellenar(elegirDe(lista, rng()), id, extra);
  }

  function rellenar(texto, id, extra = {}) {
    const d = Mente.definicion(id) || {};
    const pueblo = d.zona === 'desierto' ? 'Qasira' : 'Robledo';
    return texto
      .replace(/\{jugador\}/g, nombreJugador())
      .replace(/\{otro\}/g, extra.otro ? Mente.nombre(extra.otro) : 'tú')
      .replace(/\{muerto\}/g, extra.muerto ? Mente.nombre(extra.muerto) : 'él')
      .replace(/\{a\}/g, extra.a || 'alguien')
      .replace(/\{b\}/g, extra.b || 'otro')
      .replace(/\{pueblo\}/g, pueblo)
      .replace(/\{otroPueblo\}/g, pueblo === 'Robledo' ? 'Qasira' : 'Robledo');
  }

  /** Lo que dice alguien en un corro: según con quién, cómo está y lo que pasa. */
  function elegirFrase(id, otro) {
    const F = D().FRASES;
    const st = Mente.estado(id);
    const cand = [];   // [peso, texto]
    const add = (peso, lista, extra) => { if (lista && lista.length) cand.push([peso, rellenar(elegirDe(lista, rng()), id, extra)]); };
    if (otro) {
      const v = vinculo(id, otro), r = Mente.relacion(id, otro);
      if (v === 'familia') add(3, F.familia, { otro });
      else if (r >= 40) add(3, F.amigos, { otro });
      else if (r <= -30) add(4, F.roces, { otro });
    }
    if (ctx.orden > 0 || ctx.tension > 0.3) add(2 + ctx.orden, F.guerra[ctx.fase]);
    const luto = ctx.luto.get(id);
    if (luto) add(6, F.luto, { muerto: luto.muerto });
    const p = Estado.partida;
    const sucesos = (p.sucesos || []).filter((s) => p.dia - s.dia <= 3 && s.autor && s.autor !== 'desconocido' && Mente.definicion(s.autor) && s.tipo !== 'saludo');
    if (sucesos.length) {
      const s = elegirDe(sucesos, rng());
      add(2, F.rumor, { a: Mente.nombre(s.autor), b: s.objetivo && Mente.definicion(s.objetivo) ? Mente.nombre(s.objetivo) : 'alguien' });
    }
    if (Mundo.despertar > 0.3) add(1.5, F.bosque.despierto); else add(0.6, F.bosque.dormido);
    if (st.opinion > 25) add(1.5, F.jugador.bien); else if (st.opinion < -25) add(2, F.jugador.mal); else add(0.7, F.jugador.neutro);
    const z = (st.ubicacion && st.ubicacion.zona) || ctx.zona;
    const clima = typeof Clima !== 'undefined' ? Clima.actual(z) : 'despejado';
    if (F.clima[clima]) add(2, F.clima[clima]);
    const pueblo = puebloDeZona(z);
    if (pueblo && ctx.mercado[pueblo]) add(2, F.mercado);
    const e = st.emociones;
    for (const k of ['miedo', 'rabia', 'tristeza', 'alegria']) if (e[k] >= 60) add(2 + (e[k] - 60) / 10, F.emocion[k]);
    const bando = z === 'desierto' ? 'aldea' : 'pueblo';
    const esc = ctx.escasez[bando];
    if (esc && (esc.agua || esc.comida)) add(3, F.escasez);
    if (ctx.noche) add(2, F.noche);
    add(1, F.saludo);
    let total = 0;
    for (const c of cand) total += c[0];
    let x = rng() * total;
    for (const c of cand) { x -= c[0]; if (x <= 0) return c[1]; }
    return cand.length ? cand[0][1] : '…';
  }

  function charla(h, a, otro) {
    if (!enVista(h.pos.x, h.pos.y, 0)) return;
    const o = otro || vecinoCercano(h, C().radioGrupo);
    decir(h.id, h.pos, elegirFrase(h.id, o && o.id));
    if (o && rng() < 0.75) {
      setTimeoutBurbuja(C().respuestaSeg, o.id, null, rng() < 0.5 ? frase('respuesta', o.id) : elegirFrase(o.id, h.id));
    }
  }

  const pendientes = [];
  function setTimeoutBurbuja(seg, id, pos, texto) { pendientes.push({ t: seg, id, pos, texto }); }

  /** Una burbuja sobre la cabeza (id de vecino, o una posición fija). */
  function decir(id, pos, texto) {
    if (!texto || !pos) return;
    if (!enVista(pos.x, pos.y, 0)) return;
    if (typeof EscenasEvento !== 'undefined' && EscenasEvento.activa) return;
    const max = presupuesto().burbujas;
    for (let i = burbujas.length - 1; i >= 0; i--) if (burbujas[i].id && burbujas[i].id === id) burbujas.splice(i, 1);
    if (burbujas.length >= max) {
      if (!max) return;
      burbujas.shift();
    }
    const L = C().burbujaLetras;
    const t = texto.length > L ? texto.slice(0, L - 1) + '…' : texto;
    burbujas.push({ id, pos, texto: t, t: 0, dur: C().burbujaSeg + t.length * 0.03 });
  }

  /* =================================================================
   * FIGURANTES (gente sin ficha)
   * ================================================================= */
  function aparienciaFigurante(clave, especies, ropa, nino) {
    const r1 = azar(clave, 21), r2 = azar(clave, 22);
    const lista = especies || ['tejon', 'zorro', 'lobo', 'nutria', 'gato', 'oso', 'fenec', 'chacal', 'lagarto', 'caracal'];
    return { especie: elegirDe(lista, r1), color: elegirDe(ropa || ROPA, r2), pelaje: null, nino: !!nino };
  }

  /** Lo que debería haber ahora: [{ clave, tipo, x, y, prio, … }] */
  function figurantesDeseados() {
    const c = ctx;
    const res = [];
    const add = (o) => { if (cercaCamara(o.x, o.y, 1.1)) res.push(o); };
    const G = D().GUERRA;
    for (const k in D().PUEBLOS) {
      const P = D().PUEBLOS[k];
      const fz = P.forasteros;
      // Día de mercado: forasteros y vendedores de cosas raras
      if (c.mercado[k]) {
        P.puestosExtra.forEach((pe, i) => add({ clave: `vend:${k}:${i}`, tipo: 'vendedor', x: pe.x, y: pe.y + 14, prio: 6, ap: aparienciaFigurante(`vend:${k}:${i}:${c.dia}`, fz.especies), acc: fz.accesorios[i % fz.accesorios.length] }));
        for (let i = 0; i < 6; i++) add({ clave: `foras:${k}:${i}`, tipo: 'paseante', x: P.mercado.x + (azar(k + i, 31) - 0.5) * 120, y: P.mercado.y + (azar(k + i, 32) - 0.5) * 50, radio: 70, prio: 5, ap: aparienciaFigurante(`foras:${k}:${i}:${c.dia}`, fz.especies), acc: fz.accesorios[i % fz.accesorios.length] });
      }
      // Gente que pasea por la plaza de día
      if (!c.noche) for (let i = 0; i < 3; i++) add({ clave: `paseo:${k}:${i}`, tipo: 'paseante', x: P.plaza.x + (azar(k + i, 33) - 0.5) * 160, y: P.plaza.y + (azar(k + i, 34) - 0.5) * 70, radio: 60, prio: 1, ap: aparienciaFigurante(`paseo:${k}:${i}:${c.dia}`), acc: i === 1 ? ['cantaro'] : [] });
      // Niños del pueblo (si hay pocos de verdad jugando)
      if (!c.noche && !c.amenaza[P.zona]) for (let i = 0; i < 2; i++) add({ clave: `nino:${k}:${i}`, tipo: 'nino', x: P.plaza.x + 30 + i * 8, y: P.plaza.y + 40, prio: 4, ap: aparienciaFigurante(`nino:${k}:${i}`, null, null, true) });
      // Fiesta: juerguistas y un músico
      if (c.fiesta[k]) {
        for (let i = 0; i < 4; i++) add({ clave: `fiesta:${k}:${i}`, tipo: 'bailarin', x: P.plaza.x + Math.cos(i * 1.6) * 30, y: P.plaza.y + Math.sin(i * 1.6) * 14, prio: 6, ap: aparienciaFigurante(`fiesta:${k}:${i}`) });
        add({ clave: `musico:${k}`, tipo: 'musico', x: P.plaza.x - 44, y: P.plaza.y - 6, prio: 7, ap: aparienciaFigurante(`musico:${k}`) });
      }
      // Protesta
      if (c.protesta[k]) for (let i = 0; i < 5; i++) add({ clave: `prot:${k}:${i}`, tipo: 'manifestante', x: P.plaza.x - 24 + i * 12, y: P.plaza.y + 8 + (i % 2) * 6, prio: 7, ap: aparienciaFigurante(`prot:${k}:${i}`), motivo: c.protesta[k] });
      // Asamblea del concejo
      if (c.disputa[k]) for (let i = 0; i < 4; i++) add({ clave: `asam:${k}:${i}`, tipo: 'concejal', x: P.concejo.x - 18 + i * 12, y: P.concejo.y + 28 + (i % 2) * 5, prio: 5, ap: aparienciaFigurante(`asam:${k}:${i}`), pueblo: k });
      // Cola en el pozo si falta agua
      const esc = c.escasez[P.bando];
      if (esc && esc.agua && !c.noche) for (let i = 0; i < 5; i++) add({ clave: `cola:${k}:${i}`, tipo: 'cola', x: P.pozo.x + P.pozo.dx * (i + 1), y: P.pozo.y + P.pozo.dy * (i + 1) + (P.pozo.dx ? 0 : 0), prio: 6, ap: aparienciaFigurante(`cola:${k}:${i}`), acc: ['cantaro'] });
    }
    // Guerra: campamentos (soldados que entrenan, guardias, vigías)
    for (let ci = 0; ci < G.campamentos.length; ci++) {
      const cm = G.campamentos[ci];
      if (c.orden < c.ordenDe(cm.desde) || c.fase === 'desenlace') continue;
      const col = G.colores[cm.bando];
      for (let i = 0; i < cm.soldados; i++) {
        const tipo = i < 2 ? 'entrenar' : i === 2 ? 'guardia' : c.noche ? 'guardia' : 'patrulla';
        add({ clave: `sold:${ci}:${i}`, tipo, x: cm.x - 26 + (i % 3) * 20, y: cm.y + 18 + Math.floor(i / 3) * 14, prio: 6, ap: aparienciaFigurante(`sold:${ci}:${i}`, col.especies, col.ropa), acc: col.accesorios, bando: cm.bando, muneco: { x: cm.x - 26 + (i % 3) * 20 + 12, y: cm.y + 18 + Math.floor(i / 3) * 14 } });
      }
    }
    if (c.orden >= c.ordenDe('escaramuzas') && c.fase !== 'desenlace') {
      G.atalayas.forEach((at, i) => {
        const col = G.colores[at.bando];
        add({ clave: `vigia:${i}`, tipo: 'vigiaAtalaya', x: at.x, y: at.y, prio: 5, ap: aparienciaFigurante(`vigia:${i}`, col.especies, col.ropa), acc: col.accesorios, altura: at.garita ? 0 : 1 });
      });
    }
    // Funerales: dolientes sin ficha
    for (const f of c.funerales) for (let i = 0; i < 3; i++) {
      const ang = Math.PI * (0.25 + i * 0.25);
      add({ clave: `dol:${f.id}:${i}`, tipo: 'doliente', x: f.x + Math.cos(ang) * 26, y: f.y + Math.sin(ang) * 12 + 6, prio: 8, ap: Object.assign(aparienciaFigurante(`dol:${f.id}:${i}`), { color: '#2e2a33' }), acc: ['flores'], funeral: f });
    }
    // Te buscan: guardias por las calles
    for (const z in c.buscado) {
      const pueblo = puebloDeZona(z);
      if (!pueblo) continue;
      const P = D().PUEBLOS[pueblo];
      const col = D().GUERRA.colores[P.bando];
      for (let i = 0; i < 2; i++) add({ clave: `busca:${z}:${i}`, tipo: 'buscador', x: P.plaza.x + (i ? 80 : -60), y: P.plaza.y + 20, radio: 110, prio: 7, ap: aparienciaFigurante(`busca:${z}:${i}`, col.especies, col.ropa), acc: ['casco', 'lanza'] });
    }
    return res;
  }

  function sincronizarFigurantes() {
    const max = presupuesto().figurantes;
    const deseados = max > 0 ? figurantesDeseados().sort((a, b) => b.prio - a.prio).slice(0, max) : [];
    const claves = new Set(deseados.map((d) => d.clave));
    for (const f of figurantes.values()) if (!claves.has(f.clave)) f.irse = true;
    for (const d of deseados) {
      const f = figurantes.get(d.clave);
      if (f) { f.irse = false; Object.assign(f.datos, d); continue; }
      crearFigurante(d);
    }
  }

  function crearFigurante(d) {
    let x = d.x, y = d.y;
    if (d.tipo !== 'vigiaAtalaya' && !Mundo.puedeEstar(x, y)) { const s = Mundo.sueloCercano(x, y); x = s.x; y = s.y; }
    const f = {
      clave: d.clave, tipo: d.tipo, datos: d, casa: { x, y }, pos: { x, y }, alfa: 0, irse: false,
      dirMov: null, frame: 0, distancia: 0, fase: azar(d.clave, 40) * 10, frase: 2 + azar(d.clave, 41) * 6,
      destino: null, espera: azar(d.clave, 42) * 3, pose: null, herramienta: null, alto: 0,
    };
    f.entidad = { get y() { return f.pos.y + (f.tipo === 'vigiaAtalaya' && f.datos.altura ? 30 : 0); }, dibujar: (g, cx, cy) => dibujarFigurante(g, f, cx, cy) };
    figurantes.set(d.clave, f);
    return f;
  }

  function actualizarFigurante(f, dt) {
    f.alfa = f.irse ? Math.max(0, f.alfa - dt * 1.2) : Math.min(1, f.alfa + dt * 1.2);
    const d = f.datos;
    const T = tiempo + f.fase;
    const p = poseBase();
    f.pose = p; f.herramienta = null; f.alto = 0;
    const dj = Math.hypot(jugador.x - f.pos.x, jugador.y - f.pos.y);
    const pasear = (radio, vel) => {
      if (dj < 18) { f.dirMov = null; f.frame = 0; p.dir = Jugador.direccionHacia(jugador.x - f.pos.x, jugador.y - f.pos.y); return; }
      if (f.espera > 0) { f.espera -= dt; f.dirMov = null; f.frame = 0; p.dir = f.mira || null; return; }
      if (!f.destino) f.destino = puntoLibre(f.casa.x, f.casa.y, radio, f.clave + Math.floor(T)) || f.casa;
      if (moverHacia(f, f.destino.x, f.destino.y, vel, dt)) {
        f.destino = null; f.espera = 1.5 + rng() * 4; f.mira = elegirDe(['abajo', 'izquierda', 'derecha', 'arriba'], rng());
      }
      f.pose = null;
    };
    switch (f.tipo) {
      case 'paseante': case 'buscador': {
        pasear(d.radio || 50, C().velocidadFigurante * (f.tipo === 'buscador' ? 1.1 : 0.85));
        if (f.tipo === 'buscador') f.herramienta = 'lanza';
        if ((f.frase -= dt) <= 0) {
          f.frase = 9 + rng() * 9;
          if (f.tipo === 'buscador') decir(f.clave, f.pos, frase('buscado', null));
          else if (rng() < 0.5) decir(f.clave, f.pos, frase(ctx.mercado[puebloDeZona(Mundo.biomaEn(f.pos.x, f.pos.y))] ? 'mercado' : 'saludo', null));
        }
        break;
      }
      case 'vendedor':
        p.dir = 'abajo'; p.dy = Math.sin(T * 2.5) > 0.85 ? -1 : 0;
        if ((f.frase -= dt) <= 0) { f.frase = 6 + rng() * 7; decir(f.clave, f.pos, frase(rng() < 0.5 ? 'raros' : 'pregon', null)); }
        break;
      case 'nino': {
        const g = grupoDe(f.clave);
        const h = f;
        const a = { pose: p, frase: f.frase };
        if (g) ejecutarJuego(h, a, dt, p); else pasear(20, C().velocidadNino * 0.6);
        f.frase = a.frase;
        if (a.pose === null) f.pose = null;
        break;
      }
      case 'bailarin':
        p.dy = -Math.abs(Math.round(Math.sin(T * 6) * 2));
        p.dir = ['abajo', 'derecha', 'arriba', 'izquierda'][Math.floor(T * 1.5) % 4];
        p.frame = Math.floor(T * 6) % 4;
        if ((f.frase -= dt) <= 0) { f.frase = 7 + rng() * 6; decir(f.clave, f.pos, frase('fiesta', null)); }
        break;
      case 'musico':
        p.dir = 'abajo'; f.herramienta = 'laud'; f.alto = Math.sin(T * 8) > 0 ? 1 : 0;
        if (rng() < dt * 2) emitir('notas', f.pos.x + 4, f.pos.y - 20);
        break;
      case 'manifestante':
        p.dir = 'arriba'; p.dy = Math.sin(T * 4) > 0.5 ? -1 : 0;
        f.herramienta = 'pancarta'; f.alto = 1;
        if ((f.frase -= dt) <= 0) { f.frase = 5 + rng() * 6; decir(f.clave, f.pos, frase(d.motivo === 'escasez' ? 'protestaEscasez' : 'protestaPaz', null)); }
        break;
      case 'concejal':
        p.dir = 'arriba';
        if (Math.sin(T * 0.8) > 0.8) { f.herramienta = 'mano'; f.alto = 1; p.dy = -1; }
        if ((f.frase -= dt) <= 0) {
          f.frase = 7 + rng() * 6;
          const cand = ctx.disputa[d.pueblo] || [];
          decir(f.clave, f.pos, frase('concejo', null, { a: cand.length ? Mente.nombre(elegirDe(cand, rng())) : 'nadie' }));
        }
        break;
      case 'cola':
        p.dir = 'izquierda'; f.herramienta = 'cantaro';
        if (Math.sin(T * 0.5) > 0.9) p.dir = 'abajo';
        if ((f.frase -= dt) <= 0) { f.frase = 12 + rng() * 10; if (rng() < 0.5) decir(f.clave, f.pos, frase('escasez', null)); }
        break;
      case 'entrenar': {
        const ciclo = 0.9, k = (T % ciclo) / ciclo;
        p.dir = 'derecha'; f.herramienta = 'lanza';
        f.alto = k < 0.5 ? 0 : 1; f.empuje = k >= 0.5 && k < 0.7;
        p.dx = f.empuje ? 1 : 0;
        if ((f.frase -= dt) <= 0) { f.frase = 6 + rng() * 6; decir(f.clave, f.pos, frase('soldados', null)); }
        break;
      }
      case 'guardia':
        f.herramienta = 'lanza';
        p.dir = ['abajo', 'izquierda', 'abajo', 'derecha'][Math.floor(T / 3) % 4];
        if (ctx.noche) f.extra = 'farol';
        break;
      case 'patrulla':
        f.herramienta = 'lanza';
        pasear(40, C().velocidadFigurante * 0.7);
        break;
      case 'vigiaAtalaya':
        f.herramienta = 'lanza';
        p.dir = ['izquierda', 'abajo', 'derecha', 'abajo'][Math.floor(T / 2.5) % 4];
        if (ctx.noche) f.extra = 'farol';
        break;
      case 'doliente':
        p.dir = Jugador.direccionHacia(d.funeral.x - f.pos.x, d.funeral.y - f.pos.y);
        p.escalaY = Math.sin(T * 0.4) > 0.3 ? 0.8 : 0.95;
        f.herramienta = 'flores';
        if ((f.frase -= dt) <= 0) { f.frase = 9 + rng() * 9; decir(f.clave, f.pos, frase('duelo', null, { muerto: d.funeral.id })); }
        break;
      default: break;
    }
    if (f.pose && f.dirMov) f.pose = null;
  }

  /* =================================================================
   * ESCENOGRAFÍA (props y suelo), se monta en cada refresco
   * ================================================================= */
  function prop(x, y, dibujar, extra) {
    const o = Object.assign({ x, y, dibujar: null }, extra || {});
    o.dibujar = (g, cx, cy) => dibujar(g, Math.round(x - cx), Math.round(y - cy), o);
    return o;
  }

  function montarEscena() {
    const c = ctx;
    const res = [], planos = [];
    const R = C().radio * 1.2;
    const cerca = (x, y) => Math.hypot(x - c.centro.x, y - c.centro.y) < R;
    const luzFarola = !c.noche && c.momento !== 'tarde' ? 0 : c.noche ? 1 : 0.4;
    for (const f of D().FAROLAS) if (cerca(f.x, f.y)) res.push(prop(f.x, f.y, dibujarFarola, { tipo: f.tipo || 'farola', luz: luzFarola }));
    for (const b of D().BANCOS) if (cerca(b.x, b.y)) res.push(prop(b.x, b.y, dibujarBanco));
    for (const m of D().MESAS) if (cerca(m.x, m.y)) res.push(prop(m.x, m.y, dibujarMesa));
    for (const r of D().ROPA_TENDIDA) if (cerca(r.x, r.y) && !c.noche) res.push(prop(r.x, r.y, dibujarRopa, { semilla: hashTexto(r.x + ':' + r.y) }));
    // Tablón de precios
    for (const t of D().PRECIOS) if (cerca(t.x, t.y)) res.push(prop(t.x, t.y, dibujarPrecios, { zona: t.zona, objetos: t.objetos }));
    // Se busca
    for (const z in c.buscado) for (const k of D().CARTELES[z] || []) if (cerca(k.x, k.y)) res.push(prop(k.x, k.y, dibujarSeBusca, { recompensa: c.buscado[z] }));
    // Celdas
    for (const cel of D().CELDAS) if (cerca(cel.x, cel.y)) res.push(prop(cel.x, cel.y, dibujarCelda, { presos: c.encarcelados[cel.zona] || [] }));
    // Día de mercado: puestos y banderines
    for (const k in D().PUEBLOS) {
      const P = D().PUEBLOS[k];
      if (!c.mercado[k] && !c.fiesta[k]) continue;
      if (c.mercado[k]) for (const pe of P.puestosExtra) if (cerca(pe.x, pe.y)) res.push(prop(pe.x, pe.y, dibujarPuestoExtra, { v: pe.v, raro: true }));
      for (const b of P.banderines) if (cerca((b[0] + b[2]) / 2, b[1])) res.push(prop(b[0], b[1] + 30, dibujarBanderines, { x2: b[2], y2: b[3] + 30, alto: 30 }));
    }
    // Puestos del mapa: llenos o vacíos
    const vistos = c.vista;
    for (const d of Mundo.decoradosMapa()) {
      if (d.sprite !== 'puesto' && d.sprite !== 'tienda') continue;
      if (d.x < vistos.x - 60 || d.x > vistos.x + vistos.ancho + 60 || d.y < vistos.y - 40 || d.y > vistos.y + vistos.alto + 60) continue;
      const bando = Mundo.biomaEn(d.x, d.y) === 'desierto' ? 'aldea' : 'pueblo';
      const vacio = c.escasez[bando] && c.escasez[bando].comida;
      res.push(prop(d.x, d.y + 1, dibujarGenero, { vacio, sprite: d.sprite, semilla: hashTexto(d.x + ',' + d.y) }));
    }
    // Guerra
    const G = D().GUERRA;
    const enGuerra = c.orden >= c.ordenDe('escaramuzas') && c.fase !== 'desenlace';
    G.campamentos.forEach((cm) => {
      if (c.orden < c.ordenDe(cm.desde) || c.fase === 'desenlace' || !cerca(cm.x, cm.y)) return;
      const col = G.colores[cm.bando];
      res.push(prop(cm.x - 30, cm.y, dibujarTienda, { col }));
      res.push(prop(cm.x + 20, cm.y - 4, dibujarTienda, { col }));
      res.push(prop(cm.x, cm.y + 6, dibujarHoguera, { luz: 1 }));
      res.push(prop(cm.x + 44, cm.y + 2, dibujarBandera, { col }));
      for (let i = 0; i < 2; i++) res.push(prop(cm.x - 26 + i * 20 + 12, cm.y + 18, dibujarMuneco));
    });
    const control = bandoQueControla();
    G.banderas.forEach((b) => {
      if (b.frente && !enGuerra && !(c.fase === 'desenlace' && control)) return;
      const bando = b.frente ? control : b.bando;
      if (!bando || !cerca(b.x, b.y)) return;
      res.push(prop(b.x, b.y, dibujarBandera, { col: G.colores[bando] }));
    });
    if (c.fase === 'guerraAbierta') G.barricadas.forEach((b) => { if (cerca(b.x, b.y)) res.push(prop(b.x, b.y, dibujarBarricada)); });
    if (enGuerra) {
      const n = c.fase === 'guerraAbierta' ? G.humo.length : 2;
      G.humo.slice(0, n).forEach((hm) => { if (Math.hypot(hm.x - c.centro.x, hm.y - c.centro.y) < R * 2) planos.push({ tipo: 'humoGuerra', x: hm.x, y: hm.y }); });
    }
    // Tumbas con flores
    for (const id of Mente.IDS) {
      const st = Mente.estado(id);
      if (!st || st.estado !== 'muerto') continue;
      const u = st.ubicacion;
      if (!cerca(u.x, u.y)) continue;
      const cuerpo = typeof Justicia !== 'undefined' ? Justicia.cuerpo(id) : null;
      if (cuerpo && cuerpo.estado !== 'enterrado') continue;
      const dias = c.dia - ((st.estadoDesde && st.estadoDesde.dia) || c.dia);
      const amigos = Mente.IDS.filter((o) => o !== id && vivo(o) && (vinculo(o, id) === 'familia' || Mente.relacion(o, id) >= C().relacionDuelo)).length;
      const flores = Math.max(0, Math.min(6, amigos + (dias <= C().lutoDias ? 2 : 0) - Math.floor(dias / 4)));
      if (flores) planos.push({ tipo: 'flores', x: u.x, y: u.y, n: flores, semilla: hashTexto(id) });
    }
    // Casas abandonadas: tablones en la puerta y las ventanas
    for (const e of c.abandonadas) {
      const dd = Edificios.decorado(e);
      if (dd && cerca(dd.x, dd.y)) res.push(prop(dd.x, dd.y + 1, dibujarTapiado, { sprite: dd.sprite }));
    }
    // Puertas cerradas de noche de los públicos (una tranca)
    // Restos de peleas y objetos tirados
    const A = Estado.partida.ambiente;
    if (A) for (const r of A.restos) if (cerca(r.x, r.y)) planos.push(Object.assign({ tipo: 'resto' }, r));
    props = res;
    suelo = planos;
  }

  /** Bando que controla el frente (más fuerza y moral; o quien ganó). */
  function bandoQueControla() {
    const p = Estado.partida;
    const g = p && p.guerra;
    if (!g) return null;
    if (g.ganador === 'pueblo' || g.ganador === 'aldea') return g.ganador;
    const f = g.facciones;
    if (!f || !f.pueblo || !f.aldea) return null;
    const v = (b) => (f[b].fuerza || 0) + (f[b].moral || 0);
    return v('pueblo') >= v('aldea') ? 'pueblo' : 'aldea';
  }

  /* =================================================================
   * PARTÍCULAS DE LOS OFICIOS
   * ================================================================= */
  const EFECTOS = {
    chispas: { n: 5, colores: ['#ffd84a', '#ff9a3a', '#fff1a8'], vx: 40, vy: [-60, -20], g: 160, dur: [0.25, 0.5] },
    chispasPiedra: { n: 4, colores: ['#d8d0c0', '#fff1a8', '#a8a098'], vx: 30, vy: [-50, -15], g: 160, dur: [0.2, 0.4] },
    astillas: { n: 4, colores: ['#c89a5a', '#8a5a32', '#e0b878'], vx: 34, vy: [-50, -20], g: 180, dur: [0.4, 0.7] },
    agua: { n: 4, colores: ['#8fd0ff', '#d8f0ff', '#5aa0e0'], vx: 14, vy: [-20, 5], g: 120, dur: [0.3, 0.6] },
    hierbas: { n: 3, colores: ['#7ac45a', '#a8e07a', '#c0d870'], vx: 10, vy: [-24, -8], g: 20, dur: [0.6, 1.1] },
    polvo: { n: 3, colores: ['#e8dcc0', '#d8c8a0'], vx: 10, vy: [-10, -2], g: 0, dur: [0.5, 0.9] },
    humo: { n: 3, colores: ['#b8b0a8', '#d0c8c0', '#908880'], vx: 6, vy: [-22, -12], g: -4, dur: [0.9, 1.6] },
    serrin: { n: 3, colores: ['#e0c088', '#c8a060'], vx: 12, vy: [-10, 5], g: 90, dur: [0.3, 0.6] },
    magia: { n: 3, colores: ['#c08aff', '#8fd0ff', '#f4c0ff'], vx: 10, vy: [-30, -12], g: -6, dur: [0.7, 1.2] },
    notas: { n: 1, colores: ['#ffe07a', '#f4f0e6'], vx: 8, vy: [-20, -14], g: 0, dur: [1, 1.4], nota: true },
    luz: { n: 1, colores: ['#fff1a8', '#ffe07a'], vx: 4, vy: [-14, -8], g: 0, dur: [0.9, 1.4] },
    ondas: { n: 1, colores: ['#d8f0ff'], vx: 0, vy: [0, 0], g: 0, dur: [1, 1.2], onda: true },
    vapor: { n: 2, colores: ['#e8e8e8'], vx: 4, vy: [-14, -8], g: 0, dur: [0.6, 1] },
  };

  function emitir(tipo, x, y) {
    const e = EFECTOS[tipo];
    if (!e) return;
    const max = presupuesto().particulas;
    for (let i = 0; i < e.n; i++) {
      if (particulas.length >= max) return;
      particulas.push({
        x: x + (rng() - 0.5) * 2, y: y + (rng() - 0.5) * 2,
        vx: (rng() - 0.5) * 2 * e.vx, vy: e.vy[0] + rng() * (e.vy[1] - e.vy[0]), g: e.g,
        t: 0, dur: e.dur[0] + rng() * (e.dur[1] - e.dur[0]), color: elegirDe(e.colores, rng()), nota: !!e.nota, onda: !!e.onda,
      });
    }
  }

  /* =================================================================
   * ACTUALIZAR (cada fotograma)
   * ================================================================= */
  function actualizar(dt, foco) {
    const t0 = performance.now();
    tiempo += dt;
    if (foco) jugador = foco;
    const p = Estado.partida;
    if (!p) return;
    relojRefresco -= dt;
    if (relojRefresco <= 0 || !ctx) {
      relojRefresco = C().refresco;
      refrescar();
      rehacerGrupos();
    }
    if (!ctx) return;
    // Las actividades que nadie ha pedido en un rato se olvidan
    for (const [id, a] of acts) if (a.tipo && tiempo - (a.visto || 0) > 3) acts.delete(id);
    // Figurantes
    for (const [k, f] of figurantes) {
      actualizarFigurante(f, dt);
      if (f.irse && f.alfa <= 0) figurantes.delete(k);
    }
    // Burbujas
    for (let i = pendientes.length - 1; i >= 0; i--) {
      const q = pendientes[i];
      if ((q.t -= dt) > 0) continue;
      pendientes.splice(i, 1);
      const pos = q.id ? Habitantes.dondeEsta(q.id) : q.pos;
      if (pos) decir(q.id, pos, q.texto);
    }
    for (let i = burbujas.length - 1; i >= 0; i--) if ((burbujas[i].t += dt) >= burbujas[i].dur) burbujas.splice(i, 1);
    for (const b of burbujas) if (b.id && Mente.definicion(b.id)) { const pos = Habitantes.dondeEsta(b.id); if (pos) b.pos = pos; }
    else if (b.id && figurantes.has(b.id)) b.pos = figurantes.get(b.id).pos;
    // Partículas
    const viento = typeof Clima !== 'undefined' ? Clima.viento : 0;
    for (let i = particulas.length - 1; i >= 0; i--) {
      const q = particulas[i];
      q.t += dt;
      if (q.t >= q.dur) { particulas.splice(i, 1); continue; }
      q.x += (q.vx + viento * 12) * dt; q.y += q.vy * dt; q.vy += q.g * dt;
    }
    // Humo de la guerra (columnas)
    for (const s of suelo) if (s.tipo === 'humoGuerra' && rng() < dt * 6) {
      if (particulas.length < presupuesto().particulas) particulas.push({ x: s.x + (rng() - 0.5) * 8, y: s.y, vx: (rng() - 0.5) * 6, vy: -18 - rng() * 10, g: -2, t: 0, dur: 4 + rng() * 2, color: rng() < 0.5 ? '#4a4440' : '#6a625a', grande: true });
    }
    // Animales
    if (typeof Animales !== 'undefined') {
      const pr = presupuesto();
      Animales.actualizar(dt, {
        x: ctx.centro.x, y: ctx.centro.y, radio: C().radio, vista: ctx.vista, jugador, noche: ctx.noche,
        max: pr.animales, factor: pr.animales / C().presupuesto.completo.animales, pastores: pastoresAhora.slice(),
      });
    }
    pastoresAhora.length = 0;
    medir(performance.now() - t0, 'ms');
  }

  function medir(ms, clave) {
    coste[clave] = coste[clave] * 0.9 + ms * 0.1;
    coste.max = Math.max(coste.max * 0.998, ms);
    const total = coste.ms + coste.msDibujo;
    // Recorte automático si va lento (y vuelta atrás si sobra)
    if (clave !== 'ms') return;
    if (total > C().msMax) { relojLento += 1 / 60; relojRapido = 0; if (relojLento > 3 && recorte < 2) { recorte++; relojLento = 0; } }
    else if (total < C().msMax * 0.35) { relojRapido += 1 / 60; relojLento = 0; if (relojRapido > 12 && recorte > 0) { recorte--; relojRapido = 0; } }
  }

  /* =================================================================
   * DIBUJO
   * ================================================================= */
  function entidades() {
    const res = [];
    if (!ctx) return res;
    for (const o of props) if (enVista(o.x, o.y, 50)) res.push(o);
    for (const f of figurantes.values()) if (f.alfa > 0 && enVista(f.pos.x, f.pos.y, 30)) res.push(f.entidad);
    // Props de los oficios (yunque, mesa, tocón…)
    for (const a of acts.values()) if (a.tipo === 'oficio' && a.prop && a.prop.tipo !== 'surcos' && tiempo - a.visto < 1 && enVista(a.prop.x, a.prop.y)) {
      if (!a.prop.entidad) { const pp = a.prop; pp.entidad = prop(pp.x, pp.y, dibujarPropOficio, { tipo: pp.tipo }); }
      res.push(a.prop.entidad);
    }
    if (typeof Animales !== 'undefined') for (const e of Animales.entidades()) res.push(e);
    return res;
  }

  /** Pose de un vecino mientras hace algo (habitantes.js). */
  function pose(id) {
    const a = acts.get(id);
    if (!a || !a.tipo || !a.pose || tiempo - a.visto > 0.3) return null;
    const p = a.pose;
    if (!p.dir && !p.dy && !p.dx && !p.rot && p.escalaY === 1 && !p.frame) return null;
    return p;
  }

  /** Aspecto con ropa oscura si está de luto (habitantes.js). */
  function apariencia(h) {
    if (!ctx || !ctx.luto.has(h.id)) return null;
    let ap = cacheAp.get(h.id);
    if (!ap || ap.base !== h.apariencia.color) {
      ap = { base: h.apariencia.color, ap: Object.assign({}, h.apariencia, { color: Util.mezclar(h.apariencia.color || '#5a4a3a', '#24202a', 0.75) }) };
      cacheAp.set(h.id, ap);
    }
    return ap.ap;
  }

  /** Herramienta en la mano de un vecino (habitantes.js, después del cuerpo). */
  function dibujarMano(g, id, sx, sy, dir, alfa = 1) {
    const a = acts.get(id);
    if (!a || !a.tipo || tiempo - a.visto > 0.3) {
      if (typeof Clima !== 'undefined') { const pos = Habitantes.dondeEsta(id); if (pos && Clima.capucha(pos.x, pos.y)) capucha(g, sx, sy, Mente.esNino(id), pos); }
      return;
    }
    const p = a.pose || poseBase();
    const ox = Math.round(p.dx || 0), oy = Math.round(p.dy || 0) + (p.escalaY < 0.9 ? 4 : 0);
    const d = (a.pose && a.pose.dir) || dir;
    g.globalAlpha = alfa;
    if (a.herramienta) herramienta(g, a.herramienta, sx + ox, sy + oy, d, a.alto, Mente.esNino(id));
    if (a.extra === 'farol') herramienta(g, 'farol', sx + ox, sy + oy, d === 'izquierda' ? 'derecha' : 'izquierda', 0, false);
    if (typeof Clima !== 'undefined' && a.herramienta !== 'paraguas') { const pos = Habitantes.dondeEsta(id); if (pos && Clima.capucha(pos.x, pos.y)) capucha(g, sx + ox, sy + oy, Mente.esNino(id), pos); }
    g.globalAlpha = 1;
  }

  /** Pañuelo o capucha si llueve, nieva o hay arena (se tapan la cabeza). */
  function capucha(g, sx, sy, nino, pos) {
    const top = sy - (nino ? 20 : 25);
    const tipo = typeof Clima !== 'undefined' ? Clima.actual(Mundo.biomaEn(pos.x, pos.y)) : '';
    const color = tipo === 'arena' ? '#d8c090' : tipo === 'nevada' || tipo === 'ventisca' ? '#a83a3a' : '#5a6a4a';
    g.fillStyle = CONTORNO;
    g.fillRect(sx - 6, top - 1, 13, 4);
    g.fillStyle = color;
    g.fillRect(sx - 5, top, 11, 2);
    g.fillStyle = Util.ajustar(color, 0.25);
    g.fillRect(sx - 4, top, 6, 1);
  }

  function dibujarFigurante(g, f, cx, cy) {
    const sx = Math.round(f.pos.x - cx), sy = Math.round(f.pos.y - cy) - (f.tipo === 'vigiaAtalaya' && f.datos.altura ? 0 : 0);
    if (sx < -24 || sx > g.canvas.width + 24 || sy < -10 || sy > g.canvas.height + 36) return;
    const p = f.pose;
    const dir = (p && p.dir) || f.dirMov || 'abajo';
    if (!(f.tipo === 'vigiaAtalaya' && f.datos.altura)) {
      g.globalAlpha = f.alfa;
      g.fillStyle = 'rgba(10, 20, 15, 0.3)';
      g.beginPath(); g.ellipse(sx, sy, 6, 2.5, 0, 0, Util.TAU); g.fill();
      g.globalAlpha = 1;
    }
    const pz = p || poseBase();
    Escenas.dibujarCuerpo(g, f.datos.ap, dir, p && !f.dirMov && p.frame ? p.frame : f.frame, sx, sy, pz, f.alfa);
    g.globalAlpha = f.alfa;
    const ox = Math.round(pz.dx || 0), oy = Math.round(pz.dy || 0) + (pz.escalaY < 0.9 ? 4 : 0);
    for (const acc of f.datos.acc || []) accesorio(g, acc, sx + ox, sy + oy, dir, f.datos.ap.nino);
    if (f.herramienta) herramienta(g, f.herramienta, sx + ox, sy + oy, dir, f.alto, f.datos.ap.nino);
    else if ((f.datos.acc || []).includes('lanza')) herramienta(g, 'lanza', sx + ox, sy + oy, dir, 0, false);
    if (f.extra === 'farol') herramienta(g, 'farol', sx, sy, dir === 'izquierda' ? 'derecha' : 'izquierda', 0, false);
    if (typeof Clima !== 'undefined' && Clima.capucha(f.pos.x, f.pos.y) && !(f.datos.acc || []).some((x) => x === 'casco' || x === 'turbante' || x === 'capucha')) capucha(g, sx + ox, sy + oy, f.datos.ap.nino, f.pos);
    g.globalAlpha = 1;
  }

  /* ---------- Accesorios de figurantes ---------- */
  function accesorio(g, tipo, sx, sy, dir, nino) {
    const top = sy - (nino ? 20 : 25);
    const P = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    switch (tipo) {
      case 'sombrero': P(sx - 7, top + 1, 15, 3, CONTORNO); P(sx - 6, top + 2, 13, 1, '#a8844a'); P(sx - 3, top - 2, 7, 4, CONTORNO); P(sx - 2, top - 1, 5, 3, '#c8a060'); break;
      case 'turbante': P(sx - 5, top - 1, 11, 5, CONTORNO); P(sx - 4, top, 9, 3, '#f1e8d0'); P(sx - 3, top + 1, 7, 1, '#d8ccb0'); break;
      case 'capucha': P(sx - 6, top - 1, 13, 6, CONTORNO); P(sx - 5, top, 11, 4, '#5a4a6a'); break;
      case 'casco': P(sx - 5, top - 1, 11, 4, CONTORNO); P(sx - 4, top, 9, 2, '#a8acb4'); P(sx - 3, top, 3, 1, '#e0e4ea'); break;
      case 'mochila': if (dir !== 'abajo') { const x = dir === 'izquierda' ? sx + 3 : dir === 'derecha' ? sx - 7 : sx - 3; P(x - 1, sy - 17, 6, 8, CONTORNO); P(x, sy - 16, 4, 6, '#8a5a32'); } break;
      case 'cantaro': break;
      case 'flores': break;
      default: break;
    }
  }

  /* ---------- Herramientas ---------- */
  function palo(g, x0, y0, ang, L, color) {
    const cx = Math.cos(ang), cy = Math.sin(ang);
    let px = null, py = null;
    for (let i = 0; i <= L; i++) {
      const x = Math.round(x0 + cx * i), y = Math.round(y0 + cy * i);
      if (x === px && y === py) continue;
      px = x; py = y;
      g.fillStyle = color;
      g.fillRect(x, y, 1, 1);
    }
    return { x: Math.round(x0 + cx * L), y: Math.round(y0 + cy * L) };
  }

  function herramienta(g, tipo, sx, sy, dir, alto, nino) {
    const s = dir === 'izquierda' ? -1 : 1;
    const frente = dir === 'abajo' || dir === 'arriba';
    const hx = frente ? sx + 5 : sx + s * 4, hy = sy - (nino ? 8 : 10);
    const P = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const ang = frente ? Util.lerp(-0.3, -1.4, alto) : (s > 0 ? Util.lerp(0.35, -1.5, alto) : Math.PI - Util.lerp(0.35, -1.5, alto));
    const caja = (x, y, w, h, c) => { P(x - 1, y - 1, w + 2, h + 2, CONTORNO); P(x, y, w, h, c); };
    switch (tipo) {
      case 'martillo': { const e = palo(g, hx, hy, ang, 5, '#8a5a32'); caja(e.x - 1, e.y - 1, 3, 3, '#8a8e96'); break; }
      case 'hacha': { const e = palo(g, hx, hy, ang, 7, '#8a5a32'); caja(e.x - 1, e.y - 1, 2, 3, '#c8ccd4'); break; }
      case 'pico': { const e = palo(g, hx, hy, ang, 6, '#8a5a32'); caja(e.x - 2, e.y, 5, 1, '#8a8e96'); break; }
      case 'pala': { const e = palo(g, hx, hy + 2, frente ? -0.2 : (s > 0 ? -0.2 : Math.PI + 0.2), 9, '#a8784a'); caja(e.x - 1, e.y - 1, 3, 2, '#c8a060'); if (alto > 0.5) P(e.x - 1, e.y - 2, 3, 1, '#7a4a22'); break; }
      case 'regadera': { const x = hx + (frente ? 0 : s * 1); caja(x - 1, hy - 1, 4, 3, '#6a8a8a'); const e = palo(g, x + (s > 0 ? 3 : -1), hy, alto > 0.5 ? (s > 0 ? 0.7 : Math.PI - 0.7) : (s > 0 ? -0.4 : Math.PI + 0.4), 3, '#4a6a6a'); if (alto > 0.5) P(e.x, e.y + 1, 1, 2, '#8fd0ff'); break; }
      case 'cubo': caja(hx - 1, hy + 2 - Math.round(alto * 6), 3, 3, '#8a6a4a'); if (alto > 0.3) P(hx, hy - 6, 1, 8 - Math.round(alto * 6), '#c8b090'); break;
      case 'cayado': { P(hx, hy - 10, 1, 14, '#7a5a32'); P(hx + 1, hy - 11, 2, 1, '#7a5a32'); P(hx + 3, hy - 10, 1, 2, '#7a5a32'); break; }
      case 'mortero': caja(hx - 2, hy + 1, 4, 2, '#a8a098'); palo(g, hx, hy + 1, -1.2 - alto * 0.6, 3, '#d8d0c0'); break;
      case 'bandeja': caja(hx - 3, hy - 2, 6, 1, '#a8784a'); P(hx - 2, hy - 4, 2, 2, '#e9b85c'); P(hx + 1, hy - 4, 1, 2, '#f1e8d0'); break;
      case 'lanza': { const x = frente ? sx + 6 : sx + s * 5; const top = hy - 13 + (alto > 0.5 ? 0 : 0); P(x, top, 1, 18, '#8a6a4a'); P(x - 1, top - 2, 3, 2, CONTORNO); P(x, top - 3, 1, 3, '#d8dce4'); if (alto > 0.5 && !frente) { P(x, top, 1, 18, 'rgba(0,0,0,0)'); palo(g, sx, hy, s > 0 ? 0 : Math.PI, 12, '#8a6a4a'); P(sx + s * 12 + (s > 0 ? 0 : -2), hy - 1, 3, 1, '#d8dce4'); } break; }
      case 'saco': caja(sx - 3 + (frente ? 0 : -s * 1), hy - 9, 6, 5, '#c8b080'); P(sx - 2, hy - 9, 2, 1, '#e0d0a8'); break;
      case 'cana': { const e = palo(g, hx, hy, frente ? 0.5 : (s > 0 ? -0.5 : Math.PI + 0.5), 13, '#8a6a4a'); g.fillStyle = 'rgba(230,230,230,0.7)'; for (let i = 1; i < 12; i++) g.fillRect(e.x + (frente ? 0 : s) * Math.floor(i / 4), e.y + i, 1, 1); break; }
      case 'sierra': { const o = Math.round((alto - 0.5) * 4); caja(hx + s * 1 + o, hy - 1, 6 * (s > 0 ? 1 : 1), 2, '#c8ccd4'); P(hx + o, hy - 1, 2, 2, '#8a5a32'); break; }
      case 'escoba': { const e = palo(g, hx, hy - 4, frente ? 1.3 : (s > 0 ? 1.1 - alto * 0.4 : Math.PI - 1.1 + alto * 0.4), 9, '#8a6a4a'); caja(e.x - 1, e.y, 3, 2, '#c8a060'); break; }
      case 'libro': caja(sx - 2 + (frente ? 0 : s * 3), hy - 3, 4, 3, '#8a3a3a'); P(sx - 1 + (frente ? 0 : s * 3), hy - 3, 2, 1, '#f1e8d0'); break;
      case 'huso': palo(g, hx, hy, -1.2, 4, '#c8a060'); P(hx - 1, hy - 2, 3, 2, '#f1e8d0'); break;
      case 'cuenco': caja(sx - 2 + (frente ? 0 : s * 3), hy - 2 - Math.round(alto * 5), 4, 2, '#a8784a'); P(sx - 1 + (frente ? 0 : s * 3), hy - 3 - Math.round(alto * 5), 2, 1, '#e0c088'); break;
      case 'jarra': caja(hx - 1, hy - 3 - Math.round(alto * 6), 2, 3, '#c8a060'); P(hx - 1, hy - 3 - Math.round(alto * 6), 2, 1, '#f4f0e6'); break;
      case 'pancarta': {
        const y0 = hy - 14 - Math.round(alto * 2);
        P(sx - 7, y0, 1, 16, '#8a6a4a'); P(sx + 7, y0, 1, 16, '#8a6a4a');
        caja(sx - 7, y0 - 1, 15, 6, '#f1e8d0'); P(sx - 5, y0 + 1, 11, 1, '#b8463c'); P(sx - 4, y0 + 3, 9, 1, '#b8463c');
        break;
      }
      case 'flores': P(hx, hy - 2, 1, 4, '#4a8a3a'); P(hx - 1, hy - 4, 1, 1, '#f4f0e6'); P(hx + 1, hy - 4, 1, 1, '#f48ab0'); P(hx, hy - 5, 1, 1, '#ffd84a'); P(hx, hy - 3, 1, 1, '#f4f0e6'); break;
      case 'paraguas': {
        const top = sy - (nino ? 26 : 31);
        P(sx, top, 1, (nino ? 18 : 22), '#5a4a3a');
        P(sx - 7, top - 1, 15, 3, CONTORNO); P(sx - 5, top - 2, 11, 1, CONTORNO);
        P(sx - 6, top, 13, 1, '#4a8a5a'); P(sx - 4, top - 1, 9, 1, '#6aa87a');
        break;
      }
      case 'farol': { const x = hx + s * 1; P(x, hy - 1, 1, 2, '#3a3430'); caja(x - 1, hy + 1, 3, 3, '#ffd884'); P(x, hy + 2, 1, 1, '#fff6d0'); break; }
      case 'cantaro': caja(sx - 2 + (frente ? 4 : s * 4), hy - 1, 3, 4, '#c0703a'); P(sx - 1 + (frente ? 4 : s * 4), hy - 2, 1, 1, '#c0703a'); break;
      case 'laud': caja(sx - 3, hy - 2, 5, 4, '#a8682a'); palo(g, sx + 2, hy - 1, -0.5, 6, '#7a4a22'); if (alto > 0.5) P(sx - 1, hy - 1, 1, 1, '#f4f0e6'); break;
      case 'mano': P(hx - 1, hy - 10, 3, 3, CONTORNO); P(hx, hy - 9, 1, 1, '#f1e8d0'); break;
      default: break;
    }
  }

  /* ---------- Mobiliario y escenografía ---------- */
  function dibujarFarola(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    const t = tiempo * 9 + x;
    if (o.tipo === 'brasero') {
      P(x - 4, y - 6, 9, 5, CONTORNO); P(x - 3, y - 5, 7, 3, '#5a4a3a'); P(x - 1, y - 1, 3, 2, '#3a3430');
      if (o.luz > 0) { P(x - 2, y - 8, 5, 2, '#ff9a3a'); P(x - 1, y - 10 - (Math.sin(t) > 0 ? 1 : 0), 3, 2, '#ffd84a'); P(x, y - 11, 1, 1, '#fff1a8'); }
      return;
    }
    if (o.tipo === 'antorcha') {
      P(x - 1, y - 12, 3, 13, CONTORNO); P(x, y - 11, 1, 11, '#7a5a32');
      if (o.luz > 0) { P(x - 1, y - 15, 3, 3, '#ff9a3a'); P(x, y - 16 - (Math.sin(t) > 0 ? 1 : 0), 1, 2, '#ffd84a'); }
      return;
    }
    P(x - 1, y - 17, 3, 18, CONTORNO); P(x, y - 16, 1, 16, '#3a3a44');
    P(x - 2, y - 21, 5, 5, CONTORNO); P(x - 1, y - 20, 3, 3, o.luz > 0 ? '#ffe7a0' : '#5a5a64');
    if (o.luz > 0) P(x, y - 19, 1, 1, '#fffbe8');
    P(x - 2, y - 22, 5, 1, '#2a2a34');
  }
  function dibujarBanco(g, x, y) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 10, y - 6, 21, 4, CONTORNO); P(x - 9, y - 5, 19, 2, '#9a6a3a'); P(x - 9, y - 5, 19, 1, '#b8844a');
    P(x - 8, y - 2, 2, 3, CONTORNO); P(x + 6, y - 2, 2, 3, CONTORNO);
  }
  function dibujarMesa(g, x, y) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 7, y - 8, 15, 4, CONTORNO); P(x - 6, y - 7, 13, 2, '#a8784a');
    P(x - 1, y - 4, 3, 5, CONTORNO); P(x, y - 4, 1, 4, '#7a5a32');
    P(x - 4, y - 10, 2, 2, '#e9b85c'); P(x + 3, y - 10, 2, 2, '#f1e8d0');
    P(x - 10, y - 4, 3, 4, '#7a5a32'); P(x + 8, y - 4, 3, 4, '#7a5a32');
  }
  function dibujarRopa(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 13, y - 16, 2, 17, CONTORNO); P(x + 12, y - 16, 2, 17, CONTORNO);
    P(x - 12, y - 15, 1, 15, '#7a5a32'); P(x + 13, y - 15, 1, 15, '#7a5a32');
    P(x - 12, y - 15, 25, 1, '#d8ccb0');
    const colores = ['#c84a3a', '#f1e8d0', '#4a6a9a', '#e0c060'];
    const v = typeof Clima !== 'undefined' ? Clima.viento : 0.2;
    for (let i = 0; i < 4; i++) {
      const cx = x - 9 + i * 6;
      const m = typeof Clima !== 'undefined' ? Clima.mecer(cx, i + (o.semilla % 7)) : 0;
      const off = Math.round(m * 3 * v);
      const c = colores[(i + o.semilla) % colores.length];
      g.fillStyle = CONTORNO;
      g.fillRect(cx - 1, y - 15, 6, 1);
      for (let k = 0; k < 6; k++) {
        const d = Math.round((k / 5) * off);
        g.fillStyle = CONTORNO; g.fillRect(cx - 1 + d, y - 14 + k, 6, 1);
        g.fillStyle = c; g.fillRect(cx + d, y - 14 + k, 4, 1);
      }
    }
  }
  /** Pequeña fuente de 3×5 para los números y rótulos de los carteles. */
  const GLIFOS = {
    0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
    5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111',
    A: '010101111101101', B: '110101110101110', C: '111100100100111', D: '110101101101110', E: '111100111100111',
    H: '101101111101101', I: '111010010010111', J: '001001001101111', L: '100100100100111', N: '110101101101101',
    O: '111101101101111', P: '111101111100100', Q: '111101101111001', R: '110101110101101', S: '111100111001111',
    U: '101101101101111', V: '101101101101010', Z: '111001010100111', G: '111100101101111', M: '101111111101101',
    '$': '010111110011111', ' ': '000000000000000',
  };
  function texto3x5(g, t, x, y, color) {
    g.fillStyle = color;
    for (let i = 0; i < t.length; i++) {
      const gl = GLIFOS[t[i]] || GLIFOS[' '];
      for (let k = 0; k < 15; k++) if (gl[k] === '1') g.fillRect(x + i * 4 + (k % 3), y + Math.floor(k / 3), 1, 1);
    }
  }
  function precioDe(idObj, zona) {
    const d = DatosObjetos.porId(idObj);
    if (!d) return 0;
    let m = (ConfigMundo.zonas[zona] || {}).precio || 1;
    const bando = zona === 'desierto' ? 'aldea' : 'pueblo';
    const esc = ctx && ctx.escasez[bando];
    if (esc && esc.comida && (d.etiquetas || []).includes('comida')) m *= 1.6;
    if ((d.etiquetas || []).includes('arma') || (d.etiquetas || []).includes('medicina')) m *= 1 + (ctx ? ctx.tension : 0) * ConfigMundo.mercado.tensionGuerraArmas;
    return Math.max(1, Math.round(d.precio * m));
  }
  function dibujarPrecios(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    const w = 42, h = o.objetos.length * 7 + 4;
    P(x - 1, y - h - 6, 2, h + 7, CONTORNO); P(x, y - h - 5, 1, h + 5, '#7a5a32');
    P(x - w / 2 - 1, y - h - 9, w + 2, h + 2, CONTORNO);
    P(x - w / 2, y - h - 8, w, h, '#4a3a2a');
    P(x - w / 2 + 1, y - h - 7, w - 2, h - 2, '#5a4a36');
    o.objetos.forEach(([id, rot], i) => {
      const yy = y - h - 6 + i * 7;
      texto3x5(g, rot, x - w / 2 + 2, yy, '#f1e8d0');
      const n = String(precioDe(id, o.zona));
      texto3x5(g, n, x + w / 2 - 2 - n.length * 4, yy, '#ffd84a');
    });
  }
  const caraCache = { clave: '', lz: null };
  function caraJugador() {
    const ap = Jugador.apariencia;
    if (!ap) return null;
    const clave = ap.especie + ap.color;
    if (caraCache.clave === clave) return caraCache.lz;
    const lz = Util.crearLienzo(Jugador.ANCHO_FRAME, Jugador.ALTO_FRAME);
    Jugador.dibujarEn(lz.getContext('2d'), ap, 'abajo', 0, Jugador.ANCLA_X, Jugador.ANCLA_Y);
    caraCache.clave = clave; caraCache.lz = lz;
    return lz;
  }
  function dibujarSeBusca(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 1, y - 14, 3, 15, CONTORNO); P(x, y - 13, 1, 13, '#7a5a32');
    P(x - 9, y - 34, 19, 23, CONTORNO);
    P(x - 8, y - 33, 17, 21, '#e8d8b0');
    texto3x5(g, 'SE', x - 7, y - 32, '#8a2a2a');
    texto3x5(g, 'BUSCA', x - 8, y - 32 + 0, 'rgba(0,0,0,0)');
    P(x + 2, y - 32, 6, 1, '#8a2a2a'); P(x + 2, y - 30, 6, 1, '#8a2a2a');
    const cara = caraJugador();
    if (cara) {
      g.imageSmoothingEnabled = false;
      g.drawImage(cara, 2, 1, 14, 12, x - 5, y - 26, 10, 8);
    }
    const n = String(o.recompensa || 0);
    texto3x5(g, n + '$', x - Math.floor((n.length + 1) * 2), y - 17, '#3a2a1a');
  }
  function dibujarCelda(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 11, y - 20, 23, 16, CONTORNO);
    P(x - 10, y - 19, 21, 14, '#1e1a22');
    // Presos detrás de la reja
    o.presos.slice(0, 2).forEach((id, i) => {
      const ap = Habitantes.apariencia(id);
      if (!ap) return;
      g.save();
      g.beginPath(); g.rect(x - 10, y - 19, 21, 14); g.clip();
      Jugador.dibujarEn(g, ap, 'abajo', 0, x - 4 + i * 9, y + 4);
      g.restore();
    });
    for (let k = 0; k < 6; k++) P(x - 9 + k * 4, y - 19, 1, 14, '#8a8e96');
    P(x - 10, y - 13, 21, 1, '#8a8e96');
  }
  function dibujarPuestoExtra(g, x, y, o) {
    const s = Decorados.obtener('puesto', o.v || 0);
    if (s) g.drawImage(s.lienzo, x - s.ax, y - s.ay);
    dibujarGenero(g, x, y + 1, { vacio: false, raro: true, semilla: o.v * 31 + 7, sprite: 'puesto' });
  }
  function dibujarGenero(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    const yy = y - (o.sprite === 'tienda' ? 9 : 12);
    if (o.vacio) {
      // Cajas vacías y volcadas
      P(x - 8, yy, 5, 3, CONTORNO); P(x - 7, yy + 1, 3, 1, '#7a5a32');
      P(x + 3, yy + 1, 4, 2, '#5a4632');
      return;
    }
    const colores = o.raro ? ['#c08aff', '#4ad0c0', '#ffd84a', '#f48ab0'] : ['#d84a3a', '#e0a030', '#7ac45a', '#c0703a', '#f1e8d0'];
    for (let i = 0; i < 6; i++) {
      const c = colores[(o.semilla + i * 3) % colores.length];
      P(x - 9 + i * 3, yy - (i % 2), 2, 2, c);
    }
    if (o.raro && Math.sin(tiempo * 3 + o.semilla) > 0.8) P(x - 6 + (o.semilla % 9), yy - 3, 1, 1, '#ffffff');
  }
  function dibujarBanderines(g, x, y, o) {
    const x2 = o.x2, y1 = y - o.alto, y2 = o.y2 - o.alto;
    const colores = ['#d84a3a', '#ffd84a', '#4a8ad8', '#7ac45a', '#f48ab0'];
    const n = Math.max(2, Math.floor((x2 - x) / 7));
    const v = typeof Clima !== 'undefined' ? Clima.viento : 0.2;
    g.fillStyle = '#3a3430';
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const px = Math.round(Util.lerp(x, x2, t)), py = Math.round(Util.lerp(y1, y2, t) + Math.sin(t * Math.PI) * 5);
      g.fillStyle = '#3a3430'; g.fillRect(px, py, 2, 1);
      if (i === n) break;
      const m = typeof Clima !== 'undefined' ? Clima.mecer(px, i) : 0;
      const off = Math.round(m * v * 1.5);
      g.fillStyle = colores[i % colores.length];
      g.fillRect(px + 1, py + 1, 3, 2); g.fillRect(px + 2 + off, py + 3, 1, 2);
    }
  }
  function dibujarTienda(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    for (let k = 0; k < 14; k++) {
      const w = Math.round(2 + k * 1.1);
      P(x - w - 1, y - 15 + k, w * 2 + 3, 1, CONTORNO);
      P(x - w, y - 15 + k, w * 2 + 1, 1, k % 4 === 0 ? o.col.borde : o.col.tela);
    }
    P(x - 2, y - 7, 5, 6, '#1e1a22');
  }
  function dibujarHoguera(g, x, y) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 6, y - 2, 13, 3, '#4a3a2a'); P(x - 5, y - 3, 3, 2, '#6a5a4a'); P(x + 3, y - 3, 3, 2, '#6a5a4a');
    const f = Math.floor(tiempo * 10) % 3;
    P(x - 3, y - 6, 7, 4, '#ff7a2a'); P(x - 2, y - 9 - f, 5, 4, '#ffb84a'); P(x - 1, y - 11 - f, 3, 3, '#fff1a8');
    if (rng() < 0.08) emitir('chispas', x, y - 8);
  }
  function dibujarBandera(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 1, y - 30, 3, 31, CONTORNO); P(x, y - 29, 1, 29, '#7a6a5a');
    P(x - 1, y - 31, 3, 1, '#d8c060');
    const v = typeof Clima !== 'undefined' ? Clima.viento : 0.2;
    for (let k = 0; k < 11; k++) {
      const m = typeof Clima !== 'undefined' ? Clima.mecer(x + k * 9, k * 0.5) : Math.sin(tiempo * 2 + k);
      const off = Math.round(m * (0.5 + v * 2) * (k / 10));
      g.fillStyle = CONTORNO; g.fillRect(x + 1 + k, y - 29 + off, 1, 9);
      g.fillStyle = k === 10 ? o.col.borde : o.col.tela; g.fillRect(x + 1 + k, y - 28 + off, 1, 7);
      if (k > 2 && k < 8) { g.fillStyle = o.col.borde; g.fillRect(x + 1 + k, y - 25 + off, 1, 1); }
    }
  }
  function dibujarBarricada(g, x, y) {
    const s = Decorados.obtener('barricada', 0);
    if (s) { g.drawImage(s.lienzo, x - s.ax, y - s.ay); return; }
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 12, y - 8, 25, 8, CONTORNO); P(x - 11, y - 7, 23, 6, '#7a5a32');
  }
  function dibujarMuneco(g, x, y) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    P(x - 1, y - 16, 3, 17, CONTORNO); P(x, y - 15, 1, 15, '#7a5a32');
    P(x - 4, y - 13, 9, 3, CONTORNO); P(x - 3, y - 12, 7, 1, '#7a5a32');
    P(x - 3, y - 20, 7, 6, CONTORNO); P(x - 2, y - 19, 5, 4, '#d8c090');
  }
  function dibujarTapiado(g, x, y, o) {
    const info = Decorados.SPRITES ? Decorados.SPRITES[o.sprite] : null;
    if (!info) return;
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    const tablas = (r) => {
      const [dx, dy, w, h] = r;
      P(x + dx - 1, y + dy + 1, w + 2, 2, CONTORNO); P(x + dx, y + dy + 1, w, 1, '#8a6a42');
      P(x + dx - 1, y + dy + h - 4, w + 2, 2, CONTORNO); P(x + dx, y + dy + h - 4, w, 1, '#8a6a42');
    };
    if (info.puerta) tablas(info.puerta);
    for (const v of info.ventanas || []) tablas(v);
  }
  function dibujarPropOficio(g, x, y, o) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    switch (o.tipo) {
      case 'yunque': P(x - 4, y - 6, 9, 3, CONTORNO); P(x - 3, y - 5, 7, 1, '#6a6e76'); P(x - 2, y - 3, 5, 4, CONTORNO); P(x - 1, y - 3, 3, 3, '#4a4e56'); break;
      case 'mesa': P(x - 6, y - 7, 13, 3, CONTORNO); P(x - 5, y - 6, 11, 1, '#b8844a'); P(x - 5, y - 4, 1, 4, '#7a5a32'); P(x + 5, y - 4, 1, 4, '#7a5a32'); P(x - 2, y - 8, 4, 1, '#f1e0b0'); break;
      case 'tocon': P(x - 4, y - 4, 9, 5, CONTORNO); P(x - 3, y - 3, 7, 3, '#8a5a32'); P(x - 3, y - 4, 7, 1, '#c8a060'); P(x - 1, y - 7, 3, 3, '#a8784a'); break;
      case 'caldero': P(x - 4, y - 6, 9, 6, CONTORNO); P(x - 3, y - 5, 7, 4, '#3a3a44'); P(x - 2, y - 5, 5, 1, ctx && Math.sin(tiempo * 4) > 0 ? '#7ac45a' : '#5aa04a'); if (rng() < 0.04) emitir('vapor', x, y - 7); break;
      case 'cesta': P(x - 3, y - 4, 7, 4, CONTORNO); P(x - 2, y - 3, 5, 2, '#c8a060'); P(x - 1, y - 4, 1, 1, '#d84a3a'); P(x + 1, y - 4, 1, 1, '#7ac45a'); break;
      case 'atril': P(x - 1, y - 8, 3, 9, CONTORNO); P(x - 4, y - 10, 9, 3, CONTORNO); P(x - 3, y - 9, 7, 1, '#f1e8d0'); break;
      case 'sacos': P(x - 6, y - 5, 6, 5, CONTORNO); P(x - 5, y - 4, 4, 3, '#c8b080'); P(x, y - 6, 6, 6, CONTORNO); P(x + 1, y - 5, 4, 4, '#d8c090'); break;
      case 'tablas': P(x - 7, y - 3, 15, 3, CONTORNO); P(x - 6, y - 2, 13, 1, '#c8a060'); P(x - 6, y - 5, 13, 2, CONTORNO); P(x - 5, y - 4, 11, 1, '#e0c088'); break;
      case 'muneco': dibujarMuneco(g, x, y); break;
      default: break;
    }
  }

  /** Capa de suelo (antes que las entidades): surcos, rayuela, flores, restos, hierba. */
  function dibujarSuelo(g, cx, cy) {
    if (!ctx) return;
    const t0 = performance.now();
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    if (presupuesto().hierba) dibujarHierba(g, cx, cy);
    for (const a of acts.values()) {
      if (a.tipo !== 'oficio' || !a.prop || a.prop.tipo !== 'surcos' || tiempo - a.visto > 1) continue;
      const x = Math.round(a.prop.x - cx), y = Math.round(a.prop.y - cy);
      for (let k = 0; k < 3; k++) { P(x - 8, y - 6 + k * 4, 18, 2, '#5a4632'); P(x - 7, y - 6 + k * 4, 2, 1, '#7ac45a'); P(x - 1, y - 6 + k * 4, 2, 1, '#7ac45a'); P(x + 5, y - 6 + k * 4, 2, 1, '#7ac45a'); }
    }
    for (const gr of grupos.values()) {
      const x = Math.round(gr.centro.x - cx), y = Math.round(gr.centro.y - cy);
      if (gr.juego === 'rayuela') {
        g.fillStyle = 'rgba(240, 232, 208, 0.55)';
        for (let k = 0; k < 5; k++) { g.fillRect(x - 12 + k * 5, y - 3, 4, 1); g.fillRect(x - 12 + k * 5, y + 1, 4, 1); g.fillRect(x - 12 + k * 5, y - 3, 1, 5); }
      }
      if (gr.juego === 'pelota' && gr.miembros.length > 1) {
        const n = gr.miembros.length;
        const ciclo = 1.4, k = Math.floor(tiempo / ciclo), f = (tiempo % ciclo) / ciclo;
        const a0 = ((k % n) / n) * Util.TAU, a1 = (((k + 1) % n) / n) * Util.TAU;
        const bx = Util.lerp(Math.cos(a0) * 20, Math.cos(a1) * 20, f), by = Util.lerp(Math.sin(a0) * 10, Math.sin(a1) * 10, f);
        const alto = Math.sin(f * Math.PI) * 9;
        P(Math.round(x + bx) - 1, Math.round(y + by), 3, 1, 'rgba(0,0,0,0.3)');
        gr.pelota = { x: x + bx, y: y + by - alto - 6 };
      }
    }
    for (const s of suelo) {
      const x = Math.round(s.x - cx), y = Math.round(s.y - cy);
      if (x < -30 || y < -30 || x > g.canvas.width + 30 || y > g.canvas.height + 30) continue;
      if (s.tipo === 'flores') {
        const cols = ['#f4f0e6', '#f48ab0', '#ffd84a', '#c08aff', '#d84a3a'];
        for (let i = 0; i < s.n; i++) {
          const fx = x - 7 + ((s.semilla >> (i * 2)) & 7) * 2 - (i % 2) * 2, fy = y - 2 + (i % 3);
          P(fx, fy, 1, 2, '#4a8a3a');
          P(fx - 1, fy - 1, 3, 1, cols[(s.semilla + i) % cols.length]);
          P(fx, fy - 2, 1, 1, cols[(s.semilla + i) % cols.length]);
        }
      } else if (s.tipo === 'resto') dibujarResto(g, x, y, s);
    }
    coste.msDibujo = coste.msDibujo * 0.9 + (performance.now() - t0) * 0.1;
  }

  function dibujarResto(g, x, y, r) {
    const P = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
    const v = Util.limitar(1 - (ctx.dia - r.dia) / (C().restosDias + 1), 0.3, 1);
    g.globalAlpha = v;
    const s = r.s || 0;
    switch (r.forma) {
      case 'pelea':
        for (let k = 0; k < 5; k++) P(x - 8 + ((s >> k) & 7) * 2, y - 2 + ((s >> (k + 3)) & 3), 3, 1, '#6a5238');
        P(x + 3, y + 1, 2, 1, '#7a2a2a'); P(x - 2, y + 2, 1, 1, '#7a2a2a');
        P(x - 5, y - 4, 3, 2, '#c8a060');
        break;
      case 'robo':
        P(x - 4, y - 3, 6, 4, CONTORNO); P(x - 3, y - 2, 4, 2, '#c8a060');
        P(x + 4, y, 2, 2, '#d84a3a'); P(x + 7, y - 1, 2, 2, '#7ac45a'); P(x - 7, y + 1, 2, 1, '#e9b85c');
        break;
      case 'sangre':
        P(x - 4, y - 1, 8, 3, 'rgba(90, 20, 24, 0.7)'); P(x - 2, y - 2, 4, 1, 'rgba(90, 20, 24, 0.7)');
        P(x + 6, y - 3, 4, 2, '#8a8e96');
        break;
      default:
        P(x - 3, y - 2, 5, 3, '#a85a3a'); P(x + 2, y, 3, 2, '#c0703a'); P(x - 5, y + 1, 2, 1, '#c0703a');
        break;
    }
    g.globalAlpha = 1;
  }

  /** Briznas de hierba que se mecen con el viento (calidad completa). */
  function dibujarHierba(g, cx, cy) {
    const TS = Mundo.TS;
    const W = g.canvas.width, H = g.canvas.height;
    const tx0 = Math.floor(cx / TS), ty0 = Math.floor(cy / TS);
    const tx1 = Math.floor((cx + W) / TS), ty1 = Math.floor((cy + H) / TS);
    const viento = typeof Clima !== 'undefined' ? Clima.viento : 0.2;
    const t = typeof Clima !== 'undefined' ? Clima.tiempo : tiempo;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (Mundo.tipoEn(tx, ty) !== Mundo.T.HIERBA) continue;
        const h = Util.hash2(tx * 3 + 1, ty * 5 + 2);
        if (h > 0.5) continue;
        const b = Mundo.biomaCasilla(tx, ty);
        const color = b === 0 ? '#3f7a3a' : b === 1 ? '#5a8a3a' : '#6a7a4a';
        for (let k = 0; k < 2; k++) {
          const hx = tx * TS + Math.floor(Util.hash2(tx + k * 17, ty) * 14) + 1, hy = ty * TS + Math.floor(Util.hash2(ty + k * 13, tx) * 14) + 2;
          const sw = Math.sin(t * (1.4 + viento * 2) + hx * 0.09 + hy * 0.03) * (0.4 + viento * 1.4) + viento * 0.8;
          const o = Math.round(sw);
          const x = hx - cx, y = hy - cy;
          g.fillStyle = color;
          g.fillRect(x, y - 1, 1, 2);
          g.fillRect(x + o, y - 3, 1, 2);
          g.fillStyle = '#8ac46a';
          g.fillRect(x + o, y - 3, 1, 1);
        }
      }
    }
  }

  /** Capa del mundo (tras las entidades, antes del tinte): partículas. */
  function dibujarMundo(g, cx, cy) {
    if (!ctx) return;
    const t0 = performance.now();
    for (const q of particulas) {
      const x = Math.round(q.x - cx), y = Math.round(q.y - cy);
      const a = 1 - q.t / q.dur;
      if (q.onda) {
        g.globalAlpha = a * 0.7;
        g.strokeStyle = q.color; g.lineWidth = 1;
        g.beginPath(); g.ellipse(x + 0.5, y + 0.5, 2 + (1 - a) * 6, 1 + (1 - a) * 2, 0, 0, Util.TAU); g.stroke();
        continue;
      }
      g.globalAlpha = q.grande ? a * 0.55 : a;
      g.fillStyle = q.color;
      if (q.grande) { const r = Math.round(2 + (q.t / q.dur) * 6); g.fillRect(x - r, y - r, r * 2, r * 2); }
      else if (q.nota) { g.fillRect(x, y, 2, 2); g.fillRect(x + 1, y - 3, 1, 3); }
      else g.fillRect(x, y, 1, 1);
    }
    g.globalAlpha = 1;
    // Pelotas de los juegos
    for (const gr of grupos.values()) if (gr.pelota) {
      g.fillStyle = CONTORNO; g.fillRect(Math.round(gr.pelota.x) - 2, Math.round(gr.pelota.y) - 2, 4, 4);
      g.fillStyle = '#d84a3a'; g.fillRect(Math.round(gr.pelota.x) - 1, Math.round(gr.pelota.y) - 1, 2, 2);
      gr.pelota = null;
    }
    // Comba: la cuerda que gira
    for (const gr of grupos.values()) if (gr.juego === 'comba' && gr.miembros.length >= 3) {
      const x = gr.centro.x - cx, y = gr.centro.y - cy - 10;
      const f = Math.cos(tiempo * Math.PI * 2.5);
      g.fillStyle = '#e0c088';
      for (let k = -12; k <= 12; k++) {
        const curva = (1 - (k * k) / 144) * 12 * f;
        g.fillRect(Math.round(x + k), Math.round(y + curva), 1, 1);
      }
    }
    if (typeof Animales !== 'undefined') Animales.dibujarParticulas(g, cx, cy);
    // Humo de la guerra en el horizonte (borde de arriba de la pantalla)
    if (ctx.orden >= ctx.ordenDe('escaramuzas') && ctx.fase !== 'desenlace') {
      const n = ctx.fase === 'guerraAbierta' ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const x = ((i * 113 + 40 - cx * 0.1) % (g.canvas.width + 60) + g.canvas.width + 60) % (g.canvas.width + 60) - 30;
        for (let k = 0; k < 6; k++) {
          const yy = 30 - k * 6;
          const xx = x + Math.sin(tiempo * 0.5 + k + i) * 3 + k * (typeof Clima !== 'undefined' ? Clima.viento * 3 : 1);
          g.fillStyle = `rgba(60, 54, 50, ${(0.18 - k * 0.02).toFixed(2)})`;
          g.fillRect(Math.round(xx - 4 - k), Math.round(yy), 8 + k * 2, 6);
        }
      }
    }
    coste.msDibujo = coste.msDibujo * 0.9 + (performance.now() - t0) * 0.1;
  }

  /** Capa de encima (sobre la noche): ventanas encendidas, ojos de lobo, burbujas. */
  function dibujarEncima(g, cx, cy) {
    if (!ctx) return;
    const t0 = performance.now();
    const W = g.canvas.width;
    const luz = Mundo.luz ? Mundo.luz() : { noche: ctx.noche ? 1 : 0, tarde: 0 };
    const enciende = Math.max(luz.noche, luz.tarde * 0.35);
    if (enciende > 0.05 && presupuesto().ventanas && Mundo.decoradosVisibles) {
      for (const d of Mundo.decoradosVisibles()) {
        const info = d.info;
        if (!info || !info.ventanas) continue;
        if (!casaConLuz(d)) continue;
        const x0 = Math.round(d.x - cx), y0 = Math.round(d.y - cy);
        for (const [dx, dy, w, h] of info.ventanas) {
          const parpadeo = 0.85 + 0.15 * Math.sin(tiempo * 3 + d.x * 0.1 + dx);
          g.globalAlpha = enciende * parpadeo;
          g.fillStyle = '#ffc860';
          g.fillRect(x0 + dx, y0 + dy, w, h);
          g.fillStyle = '#fff0b0';
          g.fillRect(x0 + dx + 1, y0 + dy + 1, Math.max(1, w - 2), Math.max(1, Math.floor(h / 2)));
          // Cruz de la ventana
          g.fillStyle = '#5a3a2a';
          if (w >= 5) g.fillRect(x0 + dx + Math.floor(w / 2), y0 + dy, 1, h);
          if (h >= 5) g.fillRect(x0 + dx, y0 + dy + Math.floor(h / 2), w, 1);
        }
      }
      g.globalAlpha = 1;
    }
    if (typeof Animales !== 'undefined') Animales.dibujarEncima(g, cx, cy, ctx.noche);
    // Burbujas
    const ocupado = (typeof EscenasEvento !== 'undefined' && EscenasEvento.activa) || (typeof Escenas !== 'undefined' && Escenas.activa);
    if (!ocupado) {
      const puestas = [];
      g.font = '7px monospace';
      g.textBaseline = 'top';
      for (const b of burbujas) {
        const nino = b.id && Mente.definicion(b.id) ? Mente.esNino(b.id) : false;
        const sx = Math.round(b.pos.x - cx), sy = Math.round(b.pos.y - cy) - (nino ? 30 : 36);
        const lineas = partirTexto(b.texto, 22);
        const w = Math.max(...lineas.map((l) => Math.ceil(g.measureText(l).width))) + 6, h = lineas.length * 8 + 3;
        let x = Util.limitar(sx - Math.floor(w / 2), 2, W - w - 2), y = sy - h;
        for (const q of puestas) if (x < q.x + q.w && x + w > q.x && y < q.y + q.h && y + h > q.y) y = q.y - h - 2;
        puestas.push({ x, y, w, h });
        const a = Math.min(1, b.t * 6, (b.dur - b.t) * 3);
        g.globalAlpha = Util.limitar(a, 0, 1);
        g.fillStyle = CONTORNO;
        g.fillRect(x - 1, y, w + 2, h); g.fillRect(x, y - 1, w, h + 2);
        g.fillStyle = '#f4ecd6';
        g.fillRect(x, y, w, h);
        // Pico hacia quien habla
        const px = Util.limitar(sx, x + 3, x + w - 4);
        g.fillStyle = CONTORNO; g.fillRect(px - 1, y + h, 3, 2); g.fillRect(px, y + h + 2, 1, 1);
        g.fillStyle = '#f4ecd6'; g.fillRect(px, y + h, 1, 1);
        g.fillStyle = '#2a2230';
        lineas.forEach((l, i) => g.fillText(l, x + 3, y + 2 + i * 8));
      }
      g.globalAlpha = 1;
    }
    coste.msDibujo = coste.msDibujo * 0.9 + (performance.now() - t0) * 0.1;
  }

  function partirTexto(t, max) {
    if (t.length <= max) return [t];
    const palabras = t.split(' ');
    const res = [''];
    for (const p of palabras) {
      const l = res[res.length - 1];
      if ((l + ' ' + p).trim().length > max && l) res.push(p); else res[res.length - 1] = (l + ' ' + p).trim();
    }
    return res.slice(0, 2);
  }

  /** ¿Hay alguien en esta casa? (ventanas encendidas y humo de chimenea) */
  function casaConLuz(d) {
    if (typeof Edificios === 'undefined') return true;
    const id = Edificios.deDecorado(d);
    if (id) return !ctx.abandonadas.includes(id) && Edificios.conGente(id);
    // Casas sin ficha: unas sí y otras no (fijo para la partida)
    return Util.hash2(d.tx * 7 + 3, d.ty * 11 + (ctx ? ctx.dia : 0)) < 0.6;
  }

  /** world.js: ¿sale humo de esta chimenea? */
  function chimeneaEncendida(d) {
    if (!ctx) return true;
    return casaConLuz(d);
  }

  /** Luces de color para Mundo.dibujar (farolas, hogueras, forjas, faroles, ventanas). */
  function luces() {
    const res = [];
    if (!ctx) return res;
    for (const o of props) {
      if (o.luz > 0) res.push({ x: o.x, y: o.y - 14, radio: o.tipo === 'brasero' ? 38 : 32, rgb: [255, 190, 110] });
    }
    for (const a of acts.values()) {
      if (a.tipo !== 'oficio' || tiempo - a.visto > 1) continue;
      const def = D().OFICIOS[a.oficio];
      if (def && def.luz && a.en) res.push({ x: a.en.x, y: a.en.y - 10, radio: 34, rgb: def.luz });
      if (a.extra === 'farol' && a.en) { const pos = a.en; res.push({ x: pos.x, y: pos.y - 8, radio: 28, rgb: [255, 210, 130] }); }
    }
    for (const f of figurantes.values()) if (f.extra === 'farol') res.push({ x: f.pos.x, y: f.pos.y - 8, radio: 28, rgb: [255, 210, 130] });
    if (ctx.noche && Mundo.decoradosVisibles && presupuesto().ventanas) {
      for (const d of Mundo.decoradosVisibles()) if (d.info && d.info.ventanas && casaConLuz(d)) res.push({ x: d.x, y: d.y - 14, radio: 30, rgb: [255, 190, 100] });
    }
    return res;
  }

  /* =================================================================
   * PREPARAR, GUARDAR, LIMPIAR
   * ================================================================= */
  function normalizar(p) {
    if (!p) return;
    if (!p.ambiente || typeof p.ambiente !== 'object') p.ambiente = { restos: [] };
    if (!Array.isArray(p.ambiente.restos)) p.ambiente.restos = [];
    p.ambiente.restos = p.ambiente.restos.filter((r) => r && Number.isFinite(r.x) && Number.isFinite(r.y) && Number.isFinite(r.dia));
  }

  function preparar(p) {
    normalizar(p);
    limpiar();
    if (!registrado && typeof Mente !== 'undefined') {
      registrado = true;
      // Restos de peleas y objetos tirados donde pasa algo feo
      Mente.alRegistrar((s, quienes, datos) => {
        const pp = Estado.partida;
        const T = Mente.TIPOS[s.tipo];
        if (!pp || !pp.ambiente || !T) return;
        const l = datos && datos.lugar;
        if (!l || !Number.isFinite(l.x) || !Number.isFinite(l.y)) return;
        const malo = (T.valencia || 0) <= -25 || s.tipo === 'muerte' || s.tipo === 'allanamiento';
        if (!malo) return;
        const forma = s.tipo === 'robo' || s.tipo === 'allanamiento' ? 'robo' : s.tipo === 'asesinato' || s.tipo === 'muerte' ? 'sangre' : s.tipo === 'agresion' ? 'pelea' : 'roto';
        pp.ambiente.restos.push({ x: Math.round(l.x + 6), y: Math.round(l.y + 4), dia: pp.dia, forma, s: hashTexto(s.id || String(pp.dia)) & 0xffff });
        if (pp.ambiente.restos.length > C().maxRestos) pp.ambiente.restos.splice(0, pp.ambiente.restos.length - C().maxRestos);
      });
    }
  }

  function limpiar() {
    acts.clear(); burbujas.length = 0; particulas.length = 0; figurantes.clear(); pendientes.length = 0;
    grupos.clear(); props = []; suelo = []; ctx = null; relojRefresco = 0; cacheAp.clear();
    if (typeof Animales !== 'undefined') Animales.limpiar();
  }

  /* =================================================================
   * DEPURACIÓN
   * ================================================================= */
  function tablaOficios() {
    return Mente.IDS.map((id) => {
      const st = Mente.estado(id), a = acts.get(id), of = oficioDe(id);
      return {
        id, nombre: Mente.nombre(id), rutina: (Mente.definicion(id) || {}).rutina, oficio: of || '—',
        accion: st && st.vida ? st.vida.accion : '—', estado: st ? st.estado : '—',
        ahora: a && a.tipo && tiempo - a.visto < 1 ? a.tipo + (a.oficio ? ' · ' + D().OFICIOS[a.oficio].nombre : '') : '—',
      };
    });
  }

  function estadisticas() {
    return {
      calidad: calidadElegida, efectiva: calidadEfectiva(), recorte,
      ms: +coste.ms.toFixed(3), msDibujo: +coste.msDibujo.toFixed(3), msMax: +coste.max.toFixed(3),
      figurantes: figurantes.size, actividades: [...acts.values()].filter((a) => a.tipo && tiempo - a.visto < 1).length,
      particulas: particulas.length, burbujas: burbujas.length, props: props.length,
      animales: typeof Animales !== 'undefined' ? Animales.estadisticas() : null,
      clima: typeof Clima !== 'undefined' ? Clima.estadisticas() : null,
    };
  }

  function resumen() {
    if (!ctx) refrescar();
    if (!ctx) return null;
    const c = ctx;
    return {
      dia: c.dia, momento: c.momento, zona: c.zona, fase: c.fase,
      mercado: c.mercado, fiesta: c.fiesta, protesta: c.protesta, disputa: Object.fromEntries(Object.entries(c.disputa).map(([k, v]) => [k, v ? v.map((id) => Mente.nombre(id)) : null])),
      escasez: c.escasez, amenaza: Object.keys(c.amenaza).filter((z) => c.amenaza[z]),
      luto: [...c.luto].map(([id, l]) => `${Mente.nombre(id)} (por ${Mente.nombre(l.muerto)})`),
      funerales: c.funerales.map((f) => Mente.nombre(f.id)), buscado: c.buscado,
      encarcelados: Object.fromEntries(Object.entries(c.encarcelados).map(([z, l]) => [z, l.map((id) => Mente.nombre(id))])),
      abandonadas: c.abandonadas, restos: (Estado.partida.ambiente || { restos: [] }).restos.length,
      figurantes: [...figurantes.values()].map((f) => f.tipo).reduce((o, t) => { o[t] = (o[t] || 0) + 1; return o; }, {}),
      ninosJugando: [...grupos.values()].map((g) => `${g.juego}: ${g.miembros.length}`),
    };
  }

  return {
    preparar, normalizar, limpiar, actualizar, actividad, pose, apariencia, dibujarMano,
    entidades, dibujarSuelo, dibujarMundo, dibujarEncima, luces, chimeneaEncendida,
    calidad: () => calidadElegida, calidadEfectiva, fijarCalidad, alternarCalidad, presupuesto,
    esDiaMercado,
    /** Depuración */
    forzarMercado(v) { forzadoMercado = v == null ? null : !!v; relojRefresco = 0; return forzadoMercado; },
    forzarOficio(id, oficio) {
      if (!oficio) forzadoOficio.delete(id);
      else if (D().OFICIOS[oficio]) forzadoOficio.set(id, oficio);
      acts.delete(id);
      return forzadoOficio.get(id) || null;
    },
    forzarFuneral(id) { funeralForzado = id || null; relojRefresco = 0; return funeralForzado; },
    refrescar: () => { relojRefresco = 0; },
    tablaOficios, estadisticas, resumen,
    actividadDe: (id) => { const a = acts.get(id); return a && a.tipo ? { tipo: a.tipo, oficio: a.oficio || null, en: a.en, herramienta: a.herramienta } : null; },
    get figurantes() { return [...figurantes.values()].map((f) => ({ tipo: f.tipo, x: Math.round(f.pos.x), y: Math.round(f.pos.y) })); },
  };
})();
