'use strict';
/* =====================================================================
 * encuentros.js — Mini eventos entre personajes (fase 3B).
 *
 * Cada momento del día, después de que todos se hayan movido:
 *   1. Se buscan las parejas de personajes vivos y libres que coinciden
 *      (a menos de ConfigMundo.encuentros.radio).
 *   2. Para cada pareja, en los dos sentidos, se mira qué mini eventos de
 *      DatosVida.MINIEVENTOS cumplen sus condiciones y con qué
 *      probabilidad (relación, emociones, personalidad, memoria, a qué
 *      venía cada uno, director…).
 *   3. Una sola tirada decide si pasa algo y qué.
 *   4. Si el jugador está cerca y el mini evento es "intervenible", queda
 *      PENDIENTE: flow.js abre la ventana de decisión. Si no, se resuelve
 *      ya: se sortea un desenlace y se aplican sus consecuencias.
 *
 * Las consecuencias pasan por Mente.registrar (recuerdos en implicados y
 * testigos → rumores) y por Mente.cambiarEstado / matar (heridas, cárcel,
 * huidas, muertes). Una autoridad que presencie un delito puede encerrar
 * al culpable en el acto.
 *
 * Todo usa el generador con semilla de la partida (Estado.aleatorio).
 * ===================================================================== */

const Encuentros = (() => {
  const C = () => ConfigMundo;
  const partida = () => Estado.partida;
  const mundo = () => Estado.partida.mundo;
  const ROLES = ['a', 'b', 'c'];
  const CLAVES_INTERVENCION = ['ayudarA', 'ayudarB', 'ayudarC', 'mediar', 'aprovecharse', 'ignorar', 'marcharse'];
  const CALMADOS = ['calma', 'romance'];

  const porId = (id) => DatosVida.MINIEVENTOS.find((e) => e.id === id) || null;

  function cumpleRango(v, r) {
    if (!r) return true;
    if (r.min != null && v < r.min) return false;
    if (r.max != null && v > r.max) return false;
    return true;
  }

  function enteroEntre(r) {
    if (!Array.isArray(r)) return Math.round(Number(r) || 0);
    const [a, b] = r;
    return a + Math.floor(Estado.aleatorio() * (b - a + 1));
  }

  /* =================================================================
   * TEXTOS
   * ================================================================= */
  function genero(id) {
    const d = Mente.definicion(id);
    return d && d.genero === 'f' ? 'a' : 'o';
  }

  /** Sustituye {a} {b} {c} {oa} {ob} {oc} {lugar} {monedas} {cargo} y pone mayúscula inicial. */
  function formatear(texto, roles, extra = {}) {
    if (!texto) return '';
    let t = texto;
    for (const k of ROLES) {
      t = t.replace(new RegExp(`\\{${k}\\}`, 'g'), roles[k] ? Mente.nombre(roles[k]) : 'alguien')
        .replace(new RegExp(`\\{o${k}\\}`, 'g'), roles[k] ? genero(roles[k]) : 'o');
    }
    const cargo = extra.cargo && DatosVida.CARGOS[extra.cargo];
    t = t.replace(/\{lugar\}/g, extra.lugar || 'el camino')
      .replace(/\{monedas\}/g, String(extra.monedas || 0))
      .replace(/\{cargo\}/g, cargo ? cargo.titulo : 'el cargo')
      .replace(/\{n\}/g, String(extra.n || 0));
    return Mente.capitalizar(t);
  }

  /* =================================================================
   * CONDICIONES
   * ================================================================= */

  /** Cargo en disputa en el que "id" es candidato (o null). */
  function candidatoDe(id) {
    for (const [k, c] of Object.entries(mundo().cargos)) {
      if (c.disputa && c.disputa.candidatos.includes(id)) return k;
    }
    return null;
  }

  function cumpleRol(id, spec, otro) {
    if (!spec) return true;
    const st = Mente.estado(id), v = st.vida;
    for (const [k, r] of Object.entries(spec.emociones || {})) if (!cumpleRango(st.emociones[k] || 0, r)) return false;
    for (const [k, r] of Object.entries(spec.rasgos || {})) if (!cumpleRango(st.personalidad[k] || 0, r)) return false;
    for (const [k, r] of Object.entries(spec.necesidades || {})) if (!cumpleRango(v.necesidades[k] || 0, r)) return false;
    if (spec.monedas && !cumpleRango(v.monedas, spec.monedas)) return false;
    if (spec.autoridad && !Agendas.esAutoridad(id)) return false;
    if (spec.comerciante && !Agendas.rutinaDe(id).comercia) return false;
    if (spec.pareja === 'libre' && v.pareja && v.pareja !== otro) return false;
    if (spec.apuro && !Agendas.enApuro(id)) return false;
    if (spec.candidato && !candidatoDe(id)) return false;
    return true;
  }

  /** Mejor recuerdo de "a" que encaja con el filtro (roles: 'a', 'b'…). */
  function buscarRecuerdo(a, f, roles) {
    const st = Mente.estado(a);
    let mejor = null, mf = 0;
    for (const r of st.recuerdos) {
      if (f.tipos && !f.tipos.includes(r.tipo)) continue;
      if (f.autor && r.autor !== roles[f.autor]) continue;
      if (f.objetivo && r.objetivo !== roles[f.objetivo]) continue;
      if (f.minIntensidad && r.intensidad < f.minIntensidad) continue;
      const fz = r.gravedad * r.intensidad * r.fiabilidad;
      if (fz > mf) { mf = fz; mejor = r; }
    }
    return mejor ? { rec: mejor, fuerza: Math.min(1, mf * 1.5) } : null;
  }

  /** Para la delación: el autor de un delito que "a" recuerda, vivo y libre. */
  function buscarTercero(a, b, f) {
    const st = Mente.estado(a);
    let mejor = null, mv = 0;
    for (const r of st.recuerdos) {
      if (!f.tipos.includes(r.tipo) || r.marcas.delatado) continue;
      if (f.minFiabilidad && r.fiabilidad < f.minFiabilidad) continue;
      const c = r.autor;
      if (!Mente.definicion(c) || c === a || c === b || !Agendas.libre(c)) continue;
      const v = r.gravedad * r.fiabilidad;
      if (v > mv) { mv = v; mejor = { c, rec: r }; }
    }
    return mejor;
  }

  /**
   * ¿Puede ocurrir el mini evento con a y b? Devuelve los datos del
   * encuentro (roles, recuerdo, cargo…) o null.
   */
  function prepararRoles(ev, a, b) {
    if ((Mente.esNino(a) || Mente.esNino(b)) && (['violencia', 'crimen', 'romance', 'cargo'].includes(ev.categoria) || ev.soloAdultos)) {
      return null;
    }
    const c = ev.condiciones || {};
    const p = partida();
    if (c.momentos && !c.momentos.includes(p.momento)) return null;
    if (!cumpleRol(a, c.a, b) || !cumpleRol(b, c.b, a)) return null;
    if (c.relacion && !cumpleRango(Mente.relacion(a, b), c.relacion)) return null;
    if (c.relacionBA && !cumpleRango(Mente.relacion(b, a), c.relacionBA)) return null;
    if (c.vinculoNo && c.vinculoNo.includes(Agendas.vinculo(a, b))) return null;
    if (c.deuda && Agendas.deuda(a, b) <= 0) return null;

    const info = { roles: { a, b, c: null }, recuerdo: null, fuerza: 0, cargo: null };
    if (c.recuerdo) {
      const r = buscarRecuerdo(a, c.recuerdo, info.roles);
      if (!r) return null;
      info.recuerdo = r.rec;
      info.fuerza = r.fuerza;
    }
    if (c.disputa) {
      const ka = candidatoDe(a), kb = candidatoDe(b);
      if (!ka) return null;
      if (c.disputa === 'ambos' && kb !== ka) return null;
      if (c.disputa === 'a' && kb) return null;
      info.cargo = ka;
    }
    if (c.tercero) {
      const t = buscarTercero(a, b, c.tercero);
      if (!t) return null;
      info.roles.c = t.c;
      info.recuerdo = t.rec;
      info.fuerza = Math.min(1, t.rec.gravedad * t.rec.fiabilidad * 1.5);
    }
    return info;
  }

  /** ¿Hay una autoridad (que no participe) cerca del lugar? */
  function autoridadCerca(lugar, roles) {
    const cerca = Mente.presentes(lugar);
    return Agendas.autoridades().find((id) => cerca.includes(id) && !Object.values(roles).includes(id)) || null;
  }

  /** Probabilidad de que ocurra el mini evento (0-max). */
  function probabilidad(ev, info, lugar) {
    const P = ev.probabilidad || {};
    const { a, b } = info.roles;
    const sa = Mente.estado(a), sb = Mente.estado(b);
    let pr = P.base || 0;
    const va = sa.vida;
    if (P.intencion && P.intencion[va.accion] != null && (!va.objetivo || va.objetivo === b)) pr += P.intencion[va.accion];
    if (P.relacion) pr += Mente.relacion(a, b) * P.relacion;
    if (P.relacionBA) pr += Mente.relacion(b, a) * P.relacionBA;
    for (const [k, f] of Object.entries(P.emocionesA || {})) pr += (sa.emociones[k] || 0) * f;
    for (const [k, f] of Object.entries(P.emocionesB || {})) pr += (sb.emociones[k] || 0) * f;
    for (const [k, f] of Object.entries(P.rasgosA || {})) pr += (sa.personalidad[k] || 0) * f;
    for (const [k, f] of Object.entries(P.rasgosB || {})) pr += (sb.personalidad[k] || 0) * f;
    for (const [k, f] of Object.entries(P.necesidadesA || {})) pr += (va.necesidades[k] || 0) * f;
    for (const [k, f] of Object.entries(P.necesidadesB || {})) pr += (sb.vida.necesidades[k] || 0) * f;
    if (P.recuerdo) pr += info.fuerza * P.recuerdo;
    if (P.deuda) pr += Math.min(2, Agendas.deuda(a, b) / 5) * P.deuda;
    if (pr <= 0) return 0;
    if (P.momentos && P.momentos[partida().momento] != null) pr *= P.momentos[partida().momento];
    if (P.autoridadPresente != null && autoridadCerca(lugar, info.roles)) pr *= P.autoridadPresente;
    pr *= Director.multiplicador(ev.categoria) * Director.repeticion(ev.id) * C().encuentros.factorGlobal;
    return Math.min(pr, P.max != null ? P.max : C().encuentros.probMaxPorEvento);
  }

  /* =================================================================
   * BUSCAR ENCUENTROS (una vez por momento)
   * ================================================================= */
  function lugarDe(id) {
    const u = Mente.estado(id).ubicacion;
    const l = Agendas.lugarCercano(u.x, u.y);
    const cerca = l && Math.hypot(l.x - u.x, l.y - u.y) < 160;
    return { zona: u.zona, x: u.x, y: u.y, nombre: cerca ? l.nombre : 'mitad del camino' };
  }

  function barajar(lista) {
    for (let i = lista.length - 1; i > 0; i--) {
      const j = Math.floor(Estado.aleatorio() * (i + 1));
      [lista[i], lista[j]] = [lista[j], lista[i]];
    }
    return lista;
  }

  /** Parejas que coinciden (rejilla espacial: escala bien con 60 personajes). */
  function parejas(libres) {
    const R = C().encuentros.radio;
    const celdas = new Map();
    for (const id of libres) {
      const u = Mente.estado(id).ubicacion;
      const k = Math.floor(u.x / R) + ',' + Math.floor(u.y / R);
      if (!celdas.has(k)) celdas.set(k, []);
      celdas.get(k).push(id);
    }
    const res = [];
    const orden = new Map(libres.map((id, i) => [id, i]));
    for (const id of libres) {
      const u = Mente.estado(id).ubicacion;
      const cx = Math.floor(u.x / R), cy = Math.floor(u.y / R);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          for (const o of celdas.get((cx + dx) + ',' + (cy + dy)) || []) {
            if (orden.get(o) <= orden.get(id)) continue;
            const v = Mente.estado(o).ubicacion;
            if (Math.hypot(v.x - u.x, v.y - u.y) <= R) res.push([id, o]);
          }
        }
      }
    }
    return res;
  }

  /** Mini evento (o null) que ocurre entre x e y, con una sola tirada. */
  function sortear(x, y, lugar) {
    const cands = [];
    for (const ev of DatosVida.MINIEVENTOS) {
      for (const [a, b] of [[x, y], [y, x]]) {
        const info = prepararRoles(ev, a, b);
        if (!info) continue;
        const pr = probabilidad(ev, info, lugar);
        if (pr > 0) cands.push({ ev, info, p: pr });
      }
    }
    if (!cands.length) return null;
    const total = cands.reduce((s, c) => s + c.p, 0);
    const escala = total > C().encuentros.maxProbPar ? C().encuentros.maxProbPar / total : 1;
    let r = Estado.aleatorio();
    for (const c of cands) {
      r -= c.p * escala;
      if (r < 0) return c;
    }
    return null;
  }

  /**
   * Busca y resuelve los encuentros del momento.
   * @returns {{ parejas, eventos, pendiente }} para medir y depurar
   */
  function procesar() {
    const libres = Mente.IDS.filter(Agendas.libre);
    const lista = barajar(parejas(libres));
    const usados = new Set();
    const intentos = new Map();   // tiradas por personaje (tope: coste estable aunque haya multitudes)
    const tope = C().encuentros.intentosPorPersonaje;
    let graves = 0, eventos = 0, pendiente = false;
    // El director también limita CUÁNTOS conflictos caben en el momento (no solo su probabilidad)
    const maxGraves = Math.max(1, Math.round(C().encuentros.maxPorMomento * Director.multiplicador('conflicto')));
    for (const [x, y] of lista) {
      if (usados.has(x) || usados.has(y)) continue;
      if ((intentos.get(x) || 0) >= tope || (intentos.get(y) || 0) >= tope) continue;
      intentos.set(x, (intentos.get(x) || 0) + 1);
      intentos.set(y, (intentos.get(y) || 0) + 1);
      const lugar = lugarDe(x);
      const c = sortear(x, y, lugar);
      if (!c) continue;
      const tranquilo = CALMADOS.includes(c.ev.categoria);
      if (!tranquilo && graves >= maxGraves) continue;
      for (const id of Object.values(c.info.roles)) if (id) usados.add(id);
      if (!tranquilo) graves++;
      eventos++;
      if (ocurrir(c.ev, c.info, lugar) === 'pendiente') pendiente = true;
    }
    return { parejas: lista.length, eventos, pendiente };
  }

  /** El mini evento ocurre: queda pendiente (jugador cerca) o se resuelve ya. */
  function ocurrir(ev, info, lugar, opciones = {}) {
    const m = mundo(), p = partida();
    const enc = {
      n: ++m.contadorEncuentros, evento: ev.id, roles: info.roles, lugar,
      dia: p.dia, momento: p.momento, cargo: info.cargo,
      recuerdoSuceso: info.recuerdo ? info.recuerdo.suceso : null,
      fiabilidad: info.recuerdo ? info.recuerdo.fiabilidad : 1,
    };
    if (ev.intervenible && (opciones.forzarIntervencion || Vida.puedeIntervenir(lugar))) {
      m.intervencion = enc;
      m.ultimaIntervencion = Vida.indiceMomento();
      Habitantes.senalar(Object.values(info.roles).filter(Boolean), 'pendiente');
      return 'pendiente';
    }
    resolver(enc, { visto: Vida.jugadorVe(lugar) });
    return 'resuelto';
  }

  /* =================================================================
   * RESOLUCIÓN Y CONSECUENCIAS
   * ================================================================= */
  function pesoResultado(res, enc) {
    let w = res.peso != null ? res.peso : 1;
    const { a, b, c } = enc.roles;
    const P = res.pesoPor || {};
    let f = 1;
    const sa = Mente.estado(a), sb = Mente.estado(b);
    for (const [k, x] of Object.entries(P.rasgosA || {})) f += x * ((sa.personalidad[k] || 0) - 0.5);
    for (const [k, x] of Object.entries(P.rasgosB || {})) f += x * ((sb.personalidad[k] || 0) - 0.5);
    for (const [k, x] of Object.entries(P.emocionesA || {})) f += x * ((sa.emociones[k] || 0) - 50);
    for (const [k, x] of Object.entries(P.emocionesB || {})) f += x * ((sb.emociones[k] || 0) - 50);
    if (P.relacionBA) f += P.relacionBA * Mente.relacion(b, a) / 10;
    if (P.relacionBC && c) f += P.relacionBC * Mente.relacion(b, c);
    if (P.fiabilidad) f += P.fiabilidad * ((enc.fiabilidad != null ? enc.fiabilidad : 1) - 0.5);
    w *= Math.max(0.05, f);
    // Fase 4: quien va armado hace más probable el peor desenlace
    if (res.muerte) w *= Director.permiteMuerte() ? Director.letalidad() * (Inventario.lleva(a, 'arma') ? 1.4 : 1) : 0;
    return w;
  }

  function resultadoPosible(res, enc) {
    const si = res.si || {};
    const vb = Mente.estado(enc.roles.b).vida;
    if (si.bMonedas != null && vb.monedas < si.bMonedas) return false;
    if (si.puedePagar && vb.monedas < Agendas.deuda(enc.roles.a, enc.roles.b)) return false;
    // Ningún mini evento puede herir, encarcelar o matar a un niño
    for (const k of ROLES) {
      const id = enc.roles[k];
      if (!id || !Mente.esNino(id)) continue;
      const c = res.consecuencias && res.consecuencias[k];
      if (c && (c.muerte || c.estado === 'herido' || c.estado === 'encarcelado')) return false;
    }
    return true;
  }

  /**
   * Aplica unas consecuencias (formato en datos-vida.js).
   * @param {object} roles { a, b, c } → ids
   * @param {object} lugar { zona, x, y }
   * @param {object} ctx se rellena con { monedas, sucesos, muertes } y puede traer recuerdoSuceso
   */
  function aplicarConsecuencias(cons, roles, lugar, ctx = {}) {
    if (!cons) return ctx;
    ctx.monedas = ctx.monedas || 0;
    ctx.sucesos = ctx.sucesos || [];
    ctx.muertes = ctx.muertes || [];
    const R = (k) => (k && roles[k]) || (k && k !== 'a' && k !== 'b' && k !== 'c' && Mente.definicion(k) ? k : null);
    const vidaDe = (id) => Mente.estado(id).vida;

    if (cons.transferir) {
      const t = cons.transferir, de = R(t.de), a = R(t.a);
      if (de && a) {
        let n = t.cantidad === 'deuda' ? Agendas.deuda(a, de) : t.cantidad === 'transferido' ? ctx.monedas : enteroEntre(t.cantidad);
        n = Math.max(0, Math.min(n, vidaDe(de).monedas));
        vidaDe(de).monedas -= n;
        vidaDe(a).monedas += n;
        ctx.monedas = n;
      }
    }
    if (cons.objeto) {
      const o = cons.objeto, de = R(o.de), a = R(o.a);
      if (de && a && Estado.aleatorio() < (o.prob != null ? o.prob : 1)) {
        const x = Inventario.traspasar(de, a);
        if (x) ctx.objeto = x.id;
      }
    }
    if (cons.deuda) {
      const d = cons.deuda;
      if (d.saldar) {
        if (roles.a && roles.b) delete vidaDe(roles.a).deudas[roles.b];
      } else {
        const deudor = R(d.deudor), acreedor = R(d.acreedor);
        const n = d.cantidad === 'transferido' ? ctx.monedas : enteroEntre(d.cantidad);
        if (deudor && acreedor && n > 0) {
          const dd = vidaDe(acreedor).deudas;
          dd[deudor] = (dd[deudor] || 0) + n;
        }
      }
    }

    for (const k of ROLES) {
      const id = roles[k], c = cons[k];
      if (!id || !c || !Mente.estado(id)) continue;
      const st = Mente.estado(id), v = st.vida;
      for (const [e, n] of Object.entries(c.emociones || {})) Mente.ajustarEmocion(id, e, n);
      for (const [o, n] of Object.entries(c.relaciones || {})) { const oid = R(o); if (oid) Mente.ajustarRelacion(id, oid, n); }
      for (const [n, x] of Object.entries(c.necesidades || {})) v.necesidades[n] = Util.limitar(v.necesidades[n] + x, 0, 100);
      if (c.monedas) v.monedas = Math.max(0, v.monedas + c.monedas);
      for (const [mk, mv] of Object.entries(c.marcas || {})) st.marcas[mk] = mv;
      if (c.pareja) {
        const o = R(c.pareja);
        if (o) { v.pareja = o; vidaDe(o).pareja = id; }
      }
      if (c.apoyo) v.apoyo = R(c.apoyo);
      if (c.votos) v.votos += c.votos;
      if (c.marcarRecuerdo && ctx.recuerdoSuceso) {
        const r = st.recuerdos.find((x) => x.suceso === ctx.recuerdoSuceso);
        if (r) r.marcas[c.marcarRecuerdo] = true;
      }
    }

    for (const s of cons.sucesos || []) {
      const autor = R(s.autor) || s.autor, objetivo = R(s.objetivo);
      const r = Mente.registrar({
        tipo: s.tipo, autor, objetivo, lugar, testigos: testigosDe(lugar, roles),
        privado: !!s.privado, autorOculto: !!s.autorOculto, gravedad: s.gravedad,
      });
      if (r) ctx.sucesos.push({ id: r.id, tipo: s.tipo, autor, objetivo, oculto: !!s.autorOculto || !!s.privado });
    }

    for (const k of ROLES) {
      const id = roles[k], c = cons[k];
      if (!id || !c || !Mente.estado(id)) continue;
      if (c.muerte) {
        const autor = R(c.muerte.autor) || 'desconocido';
        const r = Mente.matar(id, { autor, lugar });
        ctx.muertes.push({ id, autor });
        if (r) ctx.sucesos.push({ id: r.id, tipo: autor !== 'desconocido' ? 'asesinato' : 'muerte', autor, objetivo: id, oculto: false });
      } else if (c.estado) {
        Mente.cambiarEstado(id, c.estado, { dias: enteroEntre(c.dias || [2, 3]) });
        Mente.estado(id).vida.viaje = null;
      }
    }
    return ctx;
  }

  /**
   * Quién ve un mini evento: los más cercanos (como mucho maxTestigos). Sin
   * este tope, en una posada abarrotada cada pelea asustaría a veinte vecinos.
   */
  function testigosDe(lugar, roles) {
    const implicados = Object.values(roles);
    return Mente.presentes(lugar)
      .filter((id) => !implicados.includes(id))
      .map((id) => { const u = Mente.estado(id).ubicacion; return { id, d: Math.hypot(u.x - lugar.x, u.y - lugar.y) }; })
      .sort((x, y) => x.d - y.d || Mente.IDS.indexOf(x.id) - Mente.IDS.indexOf(y.id))
      .slice(0, C().encuentros.maxTestigos)
      .map((x) => x.id);
  }

  /** Una autoridad que presencia un delito puede encerrar al culpable en el acto. */
  function justiciaInmediata(ctx, roles, lugar) {
    const textos = [];
    const vistos = new Set();
    for (const s of ctx.sucesos) {
      if (s.oculto || !DatosVida.DELITOS.includes(s.tipo) || vistos.has(s.autor)) continue;
      const culpable = s.autor;
      const st = Mente.estado(culpable);
      if (!st || st.estado !== 'vivo') continue;
      const cerca = Mente.presentes(lugar);
      const aut = Agendas.autoridades().find((x) => x !== culpable && cerca.includes(x));
      if (!aut) continue;
      vistos.add(culpable);
      const prob = C().justicia.probDetencionInmediata * (0.3 + Mente.estado(aut).personalidad.valentia);
      if (Estado.aleatorio() >= prob) continue;
      const tipo = s.tipo === 'muerte' ? 'asesinato' : s.tipo;
      const dias = enteroEntre(C().justicia.dias[tipo] || [2, 3]);
      Mente.cambiarEstado(culpable, 'encarcelado', { dias });
      st.vida.viaje = null;
      Mente.registrar({ tipo: 'encarcelamiento', autor: aut, objetivo: culpable, lugar, testigos: testigosDe(lugar, roles) });
      Mente.ajustarRelacion(culpable, aut, -20);
      textos.push(`${Mente.nombre(aut)} lo ha visto todo: ${Mente.nombre(culpable)} acaba en el calabozo.`);
    }
    return textos.join(' ');
  }

  /**
   * Resuelve un encuentro: sortea el desenlace y aplica sus consecuencias.
   * @param {object} opciones { favorece: 'a'|'b'|'c', visto: bool }
   * @returns {{ texto, resultado, mortal }}
   */
  function resolver(enc, opciones = {}) {
    const ev = porId(enc.evento);
    let posibles = ev.resultados.filter((r) => resultadoPosible(r, enc));
    if (opciones.favorece) posibles = posibles.filter((r) => r.favorece === opciones.favorece);
    const res = posibles.length ? Estado.elegirPonderado(posibles, (r) => pesoResultado(r, enc)) : null;

    const ctx = { recuerdoSuceso: enc.recuerdoSuceso };
    let texto;
    if (res) {
      aplicarConsecuencias(res.consecuencias, enc.roles, enc.lugar, ctx);
      texto = formatear(res.texto, enc.roles, { lugar: enc.lugar.nombre, monedas: ctx.monedas, cargo: enc.cargo });
      if (ctx.objeto) texto += ` (Cambia de manos: ${Inventario.nombre(ctx.objeto)}.)`;
      const justicia = justiciaInmediata(ctx, enc.roles, enc.lugar);
      if (justicia) texto += ' ' + justicia;
    } else {
      // Nadie se lleva lo que quería: el asunto se queda en nada
      texto = formatear('{a} y {b} se separan sin que la cosa vaya a más.', enc.roles, { lugar: enc.lugar.nombre });
    }
    for (const id of Object.values(enc.roles)) {
      const st = id && Mente.estado(id);
      if (st && st.vida.viaje) st.vida.viaje = null;   // el encuentro interrumpe su viaje
    }
    const mortal = !!(res && res.muerte);
    Director.registrarEvento(ev, mortal);
    Vida.anotarCronica({ enc, texto, sucesos: ctx.sucesos, visto: !!opciones.visto, mortal });
    if (opciones.visto) Habitantes.senalar(Object.values(enc.roles).filter(Boolean), ev.categoria);
    const salida = { texto, resultado: res ? res.id : null, mortal };
    // Correcciones: si pasa cerca del jugador, se ve (gestos, iconos, testigos)
    if (typeof Escenas !== 'undefined') Escenas.encuentro(enc, ev, salida);
    return salida;
  }

  /* =================================================================
   * INTERVENCIÓN DEL JUGADOR
   * ================================================================= */
  function tiradaDe(clave, ev) {
    const T = DatosVida.INTERVENCION.tiradas;
    if (clave.startsWith('ayudar')) return ev.categoria === 'violencia' ? T.ayudarViolencia : T.ayudar;
    if (clave === 'mediar') return T.mediar;
    if (clave === 'aprovecharse') return T.aprovecharse;
    return null;
  }

  function textoOpcion(clave, ev, enc) {
    const propio = ev.intervencion || {};
    if (propio[clave] === null) return null;
    if (clave === 'ayudarC' && !enc.roles.c) return null;
    if (clave === 'ayudarC' && propio.ayudarC === undefined) return null;
    const t = propio[clave] || DatosVida.INTERVENCION.opciones[clave].texto;
    return formatear(t, enc.roles, { lugar: enc.lugar.nombre, cargo: enc.cargo });
  }

  /** Lo que la ventana de decisión debe mostrar (mismo formato que Motor.vistaEvento). */
  function vistaIntervencion(enc) {
    const ev = porId(enc.evento);
    const cat = DatosVida.CATEGORIAS[ev.categoria] || {};
    const opciones = [];
    CLAVES_INTERVENCION.forEach((clave, indice) => {
      const texto = textoOpcion(clave, ev, enc);
      if (!texto) return;
      const t = tiradaDe(clave, ev);
      opciones.push({
        indice, texto, disponible: true, motivo: '',
        probabilidad: t ? Motor.probabilidadTirada(t, { actor: enc.roles.a }) : null,
      });
    });
    const inicio = ev.inicio || '{a} y {b} se encuentran en {lugar}.';
    return {
      id: 'encuentro-' + enc.n,
      titulo: formatear(`${ev.nombre} en ${enc.lugar.nombre}`, enc.roles),
      texto: formatear(inicio, enc.roles, { lugar: enc.lugar.nombre, cargo: enc.cargo }) + '\n¿Qué haces?',
      tipoNombre: cat.nombre || 'Suceso', tipoColor: cat.color || '#777',
      opciones,
    };
  }

  function opinion(id, n, cambios) {
    if (id && Mente.estado(id)) cambios.push(...Mente.aplicarEfecto(id, { opinion: n }));
  }

  /**
   * Aplica lo que el jugador decide hacer ante un encuentro pendiente.
   * @returns resultado para Dialogo.mostrarResultado (+ alejarse: { x, y })
   */
  function intervenir(enc, indice) {
    const m = mundo();
    m.intervencion = null;
    const ev = porId(enc.evento);
    const cat = DatosVida.CATEGORIAS[ev.categoria] || {};
    const T = DatosVida.INTERVENCION.textos, E = DatosVida.INTERVENCION.efectos;
    const titulo = formatear(`${ev.nombre} en ${enc.lugar.nombre}`, enc.roles);
    const base = { titulo, tipoNombre: cat.nombre || 'Suceso', tipoColor: cat.color || '#777', cambios: [] };

    // Si alguno ya no puede (murió mientras tanto…), la escena se deshace
    const presentes = [enc.roles.a, enc.roles.b].every((id) => Mente.estado(id) && Mente.estado(id).estado === 'vivo');
    if (!presentes) return Object.assign(base, { texto: 'Cuando llegas, ya no queda nadie. Lo que fuera a pasar, no ha pasado.' });

    const clave = CLAVES_INTERVENCION[indice] || 'ignorar';
    const t = tiradaDe(clave, ev);
    const probabilidad = t ? Motor.probabilidadTirada(t, { actor: enc.roles.a }) : null;
    const exito = t ? Estado.aleatorio() < probabilidad : null;
    const cambios = [];
    const fmt = (s, extra = {}) => formatear(s, enc.roles, Object.assign({ lugar: enc.lugar.nombre, cargo: enc.cargo }, extra));
    let texto = '';
    let diario = '';

    if (clave.startsWith('ayudar')) {
      const fav = clave.slice(-1).toLowerCase();
      const x = enc.roles[fav];
      const otros = ['a', 'b', 'c'].filter((k) => k !== fav && enc.roles[k]).map((k) => enc.roles[k]);
      const nombreX = Mente.nombre(x);
      if (exito) {
        const r = resolver(enc, { favorece: fav, visto: true });
        texto = T.ayudarExito.replace('{x}', nombreX) + '\n' + r.texto;
        Mente.registrar({ tipo: 'ayuda', autor: 'jugador', objetivo: x, lugar: enc.lugar });
        for (const o of otros) opinion(o, -8, cambios);
        const ef = ev.victima === fav ? E.ayudarVictima : ev.victima && fav === 'a' ? E.ayudarAgresor : E.ayudarOtro;
        cambios.push(...Estado.aplicarEfectos(ef));
      } else {
        const r = resolver(enc, { visto: true });
        texto = T.ayudarFallo.replace('{x}', nombreX) + '\n' + r.texto;
        opinion(x, 3, cambios);
        for (const o of otros) opinion(o, -6, cambios);
        if (ev.categoria === 'violencia' && Estado.aleatorio() < C().intervencion.probHeridaAlFallar) {
          cambios.push(...Estado.aplicarEfectos({ flags: { herido: true } }));
          cambios.push({ texto: 'Te llevas un buen golpe', signo: -1 });
          texto += '\n' + T.heridaFallo;
        }
      }
      diario = `Te pusiste de parte de ${nombreX}${exito ? '' : ', sin éxito'}. `;
    } else if (clave === 'mediar') {
      if (exito) {
        const { a, b } = enc.roles;
        for (const [x, y] of [[a, b], [b, a]]) {
          Mente.ajustarEmocion(x, 'rabia', -15);
          Mente.ajustarRelacion(x, y, 8);
          opinion(x, 6, cambios);
        }
        cambios.push(...Estado.aplicarEfectos(E.mediarExito));
        texto = fmt((ev.intervencion && ev.intervencion.textoMediar) || T.mediarExito);
        Director.registrarEvento({ id: ev.id, categoria: 'calma' });
        Vida.anotarCronica({ enc, texto: fmt(`{a} y {b} estuvieron a punto de tener un problema en {lugar}, pero ${Mente.nombre('jugador')} los calmó.`), sucesos: [], visto: true });
      } else {
        const r = resolver(enc, { visto: true });
        texto = T.mediarFallo + '\n' + r.texto;
        opinion(enc.roles.a, -3, cambios);
        opinion(enc.roles.b, -3, cambios);
      }
      diario = exito ? 'Pusiste paz. ' : 'Intentaste poner paz, sin éxito. ';
    } else if (clave === 'aprovecharse') {
      const r = resolver(enc, { visto: true });
      if (exito) {
        const n = enteroEntre(C().intervencion.monedasAprovechar);
        cambios.push(...Estado.aplicarEfectos(Object.assign({ sumarFlags: { monedas: n } }, E.aprovecharseExito)));
        texto = r.texto + '\n' + fmt(T.aprovecharseExito, { n });
      } else {
        cambios.push(...Estado.aplicarEfectos(E.aprovecharseFallo));
        opinion(enc.roles.a, -10, cambios);
        opinion(enc.roles.b, -10, cambios);
        texto = r.texto + '\n' + fmt(T.aprovecharseFallo);
      }
      diario = exito ? 'Sacaste tajada. ' : 'Intentaste sacar tajada y te pillaron. ';
    } else if (clave === 'ignorar') {
      const r = resolver(enc, { visto: true });
      texto = T.ignorar + '\n' + r.texto;
    } else {
      resolver(enc, { visto: false });
      texto = T.marcharse;
    }

    Estado.registrar({
      tipo: 'suceso', titulo,
      texto: clave === 'marcharse' ? 'Te marchaste antes de ver cómo acababa.' : diario + texto.split('\n').slice(-1)[0],
    });
    return Object.assign(base, {
      texto, cambios, exito, probabilidad,
      alejarse: clave === 'marcharse' ? { x: enc.lugar.x, y: enc.lugar.y } : null,
    });
  }

  /* =================================================================
   * DEPURACIÓN: forzar un mini evento entre dos personajes
   * ================================================================= */
  function forzar(a, b, eventoId = null, opciones = {}) {
    if (!Agendas.libre(a) || !Agendas.libre(b) || a === b) return { error: 'Los dos deben estar vivos, libres y ser distintos' };
    const lugar = lugarDe(a);
    let elegido = null;
    if (eventoId) {
      const ev = porId(eventoId);
      if (!ev) return { error: `No existe el mini evento "${eventoId}". Hay: ${DatosVida.MINIEVENTOS.map((e) => e.id).join(', ')}` };
      const info = prepararRoles(ev, a, b);
      if (!info && ev.condiciones && (ev.condiciones.tercero || ev.condiciones.disputa)) {
        return { error: `"${eventoId}" necesita condiciones que no se cumplen (un tercero o una disputa por un cargo)` };
      }
      elegido = { ev, info: info || { roles: { a, b, c: null }, recuerdo: null, fuerza: 0, cargo: null } };
    } else {
      // La disputa más probable de las que encajan; si ninguna encaja, una discusión
      for (const ev of DatosVida.MINIEVENTOS) {
        if (!['conflicto', 'violencia', 'crimen'].includes(ev.categoria)) continue;
        const info = prepararRoles(ev, a, b);
        if (!info) continue;
        const pr = probabilidad(ev, info, lugar);
        if (!elegido || pr > elegido.p) elegido = { ev, info, p: pr };
      }
      if (!elegido) elegido = { ev: porId('discusion'), info: { roles: { a, b, c: null }, recuerdo: null, fuerza: 0, cargo: null } };
    }
    const r = ocurrir(elegido.ev, elegido.info, lugar, { forzarIntervencion: opciones.intervenir && elegido.ev.intervenible });
    return { evento: elegido.ev.id, estado: r };
  }

  return {
    CLAVES_INTERVENCION,
    porId,
    formatear,
    prepararRoles,
    probabilidad,
    procesar,
    resolver,
    aplicarConsecuencias,
    vistaIntervencion,
    intervenir,
    forzar,
    candidatoDe,
  };
})();
