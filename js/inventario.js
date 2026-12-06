'use strict';
/* =====================================================================
 * inventario.js — Objetos y monedas (fase 4): lo que llevas, lo que llevan
 * y guardan los personajes, el suelo, las tiendas y las herencias.
 *
 * Una INSTANCIA de objeto es { id, usos, robadoA?, delito? }.
 * Estado guardado:
 *   partida.inventario            [ instancias ] del jugador
 *   partida.flags.monedas         monedas del jugador (como en fases anteriores)
 *   partida.objetosSuelo          [ { n, id, usos, x, y } ]
 *   partida.personajes[id].inventario / .casa   [ instancias ]
 *   partida.personajes[id].vida.monedas         (ya existía en la 3B)
 * ===================================================================== */

const Inventario = (() => {
  const C = () => ConfigMundo.objetos;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  const def = (id) => DatosObjetos.porId(id);
  const nombre = (id) => { const d = def(id); return d ? d.nombre : id; };
  const ARTICULOS = { m: 'un', f: 'una', fp: 'unas' };
  const conArticulo = (id) => `${ARTICULOS[(def(id) || {}).genero] || 'un'} ${nombre(id)}`;
  const tiene = (inst, etiqueta) => { const d = def(inst.id); return !!d && d.etiquetas.includes(etiqueta); };

  function crear(id) {
    const d = def(id);
    return d ? { id, usos: d.usos } : null;
  }

  const limpiar = (lista) => (Array.isArray(lista) ? lista : [])
    .filter((i) => esObjeto(i) && def(i.id));

  /* =================================================================
   * NORMALIZACIÓN (guardados anteriores → valores por defecto)
   * ================================================================= */
  function normalizar(p) {
    p.inventario = limpiar(p.inventario);
    if (!Array.isArray(p.objetosSuelo)) {
      p.objetosSuelo = DatosObjetos.HALLAZGOS.map((h, i) => ({ n: i + 1, id: h.objeto, usos: def(h.objeto).usos, x: h.x, y: h.y }));
    }
    p.objetosSuelo = limpiar(p.objetosSuelo);
    if (!Number.isFinite(p.contadorSuelo)) p.contadorSuelo = 1000;
    if (!esObjeto(p.mercado)) p.mercado = {};
    if (!esObjeto(p.mercado.vendidos)) p.mercado.vendidos = {};
    if (esObjeto(p.mundo) && !Number.isFinite(p.mundo.tensionGuerra)) p.mundo.tensionGuerra = 0.15;

    const P = DatosObjetos.POSESIONES;
    for (const id of Mente.IDS) {
      const st = p.personajes[id];
      const d = Mente.definicion(id);
      const base = P.porPersonaje[id] || P.porRutina[d.rutina] || P.porRutina.defecto;
      st.inventario = Array.isArray(st.inventario) ? limpiar(st.inventario) : base.encima.map(crear).filter(Boolean);
      st.casa = Array.isArray(st.casa) ? limpiar(st.casa) : base.casa.map(crear).filter(Boolean);
    }
  }

  /* =================================================================
   * JUGADOR
   * ================================================================= */
  const lista = () => partida().inventario;
  const libre = () => lista().length < C().capacidad;
  const monedas = () => Number(partida().flags.monedas) || 0;

  function sumarMonedas(n) {
    partida().flags.monedas = Math.max(0, monedas() + Math.round(n));
    return monedas();
  }

  /** Mete una instancia (o un id). Si no cabe, devuelve false. */
  function dar(obj) {
    const inst = typeof obj === 'string' ? crear(obj) : obj;
    if (!inst || !libre()) return false;
    lista().push(inst);
    const d = def(inst.id);
    if (d && d.conocimiento && typeof Conocimiento !== 'undefined') {
      Conocimiento.descubrir(d.conocimiento, d.nombre);
    }
    return true;
  }

  function quitar(inst) {
    const i = lista().indexOf(inst);
    if (i >= 0) lista().splice(i, 1);
    return i >= 0;
  }

  const buscarEtiqueta = (etiqueta) => lista().find((i) => tiene(i, etiqueta)) || null;
  const buscarId = (id) => lista().find((i) => i.id === id) || null;

  /** Gasta un uso; si se agota, desaparece. @returns {boolean} true si se rompió o acabó */
  function gastar(inst) {
    if (!inst || inst.usos == null) return false;
    inst.usos--;
    if (inst.usos > 0) return false;
    quitar(inst);
    return true;
  }

  /** Usar desde el inventario. @returns {string|null} texto de lo que pasa */
  function usar(inst) {
    const uso = DatosObjetos.USOS.find((u) => tiene(inst, u.etiqueta));
    if (!uso || !uso.texto) return null;
    if (uso.efectos) Estado.aplicarEfectos(uso.efectos);
    if (uso.comida) Estado.aplicarEfectos({ sumarFlags: { provisiones: def(inst.id).daComida || 1 } });
    if (uso.revelarMapa) {
      const r = uso.revelarMapa, j = Jugador.posicion();
      Exploracion.revelar(j.x - r, j.y - r, r * 2, r * 2);
    }
    gastar(inst);
    Estado.registrar({ tipo: 'sistema', titulo: `Usas: ${nombre(inst.id)}` });
    return uso.texto;
  }

  const puedeUsar = (inst) => DatosObjetos.USOS.some((u) => u.texto && tiene(inst, u.etiqueta)) && !tiene(inst, 'veneno');

  /** Con qué se puede combinar: [{ otro, da }] */
  function combinaciones(inst) {
    const res = [];
    for (const otro of lista()) {
      if (otro === inst) continue;
      const c = DatosObjetos.COMBINACIONES.find(({ etiquetas: [a, b], da }) =>
        da !== inst.id && da !== otro.id && tiene(inst, a) && tiene(otro, b));
      if (c && !res.some((r) => r.otro.id === otro.id)) res.push({ otro, da: c.da });
    }
    return res;
  }

  function combinar(a, b) {
    const c = combinaciones(a).find((x) => x.otro === b);
    if (!c) return null;
    quitar(a);
    quitar(b);
    dar(c.da);
    return `Con ${conArticulo(a.id)} y ${conArticulo(b.id)} preparas ${conArticulo(c.da)}.`;
  }

  /* =================================================================
   * SUELO
   * ================================================================= */
  function soltar(inst, x, y) {
    if (!quitar(inst)) return false;
    tirar(inst, x, y);
    return true;
  }

  function tirar(inst, x, y) {
    const s = Mundo.sueloCercano(x, y);
    partida().objetosSuelo.push(Object.assign({}, inst, { n: ++partida().contadorSuelo, x: Math.round(s.x), y: Math.round(s.y) }));
  }

  function recoger(n) {
    const p = partida();
    const o = p.objetosSuelo.find((x) => x.n === n);
    if (!o) return null;
    if (!libre()) return 'No te cabe nada más.';
    p.objetosSuelo.splice(p.objetosSuelo.indexOf(o), 1);
    const inst = { id: o.id, usos: o.usos };
    for (const k of ['robadoA', 'delito']) if (o[k] !== undefined) inst[k] = o[k];
    dar(inst);
    Estado.registrar({ tipo: 'sistema', titulo: `Encuentras ${conArticulo(o.id)}` });
    return `Recoges ${conArticulo(o.id)}.`;
  }

  function sueloEn(x, y) {
    const p = partida();
    if (!p) return null;
    return p.objetosSuelo.find((o) => Math.hypot(x - o.x, y - (o.y - 3)) <= 9) || null;
  }

  /** Entidades dibujables de lo que hay tirado. */
  function entidades() {
    const p = partida();
    if (!p || !p.objetosSuelo) return [];
    return p.objetosSuelo.map((o) => ({
      y: o.y,
      dibujar: (g, cx, cy) => {
        const sx = Math.round(o.x - cx), sy = Math.round(o.y - cy);
        const P = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
        P(sx - 4, sy - 5, 9, 6, '#1a1520');
        P(sx - 3, sy - 4, 7, 4, '#9a6b3c');
        P(sx - 1, sy - 6, 3, 2, '#c99a5a');
        if ((performance.now() / 600 + o.n) % 3 < 1) { P(sx + 3, sy - 8, 1, 3, '#fff6c0'); P(sx + 2, sy - 7, 3, 1, '#fff6c0'); }
      },
    }));
  }

  /* =================================================================
   * PERSONAJES
   * ================================================================= */
  const de = (id) => Mente.estado(id).inventario;

  /** Pasa un objeto de un personaje a otro (al azar si no se indica). */
  function traspasar(origen, destino, inst = null) {
    const a = de(origen);
    if (!a.length) return null;
    const x = inst || a[Math.floor(Estado.aleatorio() * a.length)];
    const i = a.indexOf(x);
    if (i < 0) return null;
    a.splice(i, 1);
    de(destino).push(x);
    return x;
  }

  const lleva = (id, etiqueta) => de(id).some((i) => tiene(i, etiqueta));

  /* =================================================================
   * TIENDAS
   * ================================================================= */
  function catalogo(id) {
    const d = Mente.definicion(id);
    const T = DatosObjetos.TIENDAS;
    return T[id] || (Agendas.rutinaDe(id).comercia ? T[d.rutina] : null) || [];
  }

  /** ¿Se puede comerciar con él? (comerciantes, y cualquiera que te aprecie) */
  function comercia(id) {
    const st = Mente.estado(id);
    return !!Agendas.rutinaDe(id).comercia || !!DatosObjetos.TIENDAS[id] || st.opinion >= C().opinionParaTratar;
  }

  function tensionGuerra() {
    const p = partida();
    return p && p.mundo && Number.isFinite(p.mundo.tensionGuerra) ? Util.limitar(p.mundo.tensionGuerra, 0, 1) : 0.15;
  }

  function sumarTensionGuerra(n) {
    const p = partida();
    if (!p || !p.mundo) return 0;
    p.mundo.tensionGuerra = Util.limitar((p.mundo.tensionGuerra || 0) + n, 0, 1);
    return p.mundo.tensionGuerra;
  }

  /** Lo que ofrece hoy: su género, objetos raros rotatorios y ambulante. */
  function ofrece(id) {
    const st = Mente.estado(id), p = partida();
    if (st.marcas.reposicion !== p.dia) {
      st.marcas.reposicion = p.dia;
      for (const obj of catalogo(id)) if (!st.inventario.some((i) => i.id === obj)) st.inventario.push(crear(obj));
      // Objetos raros que rotan cada pocos días
      const M = ConfigMundo.mercado;
      const raros = DatosObjetos.TIENDAS_RAROS[id] || DatosObjetos.TIENDAS_RAROS[Mente.definicion(id).rutina];
      if (raros && raros.length) {
        const ciclo = Math.floor((p.dia - 1) / M.diasRotacionRaros);
        const rng = Util.crearRNG(((p.semilla >>> 0) ^ Estado.hashTexto(`raros:${id}:${ciclo}`)) >>> 0);
        const elegido = raros[Math.floor(rng() * raros.length)];
        if (elegido && !st.inventario.some((i) => i.id === elegido)) st.inventario.push(crear(elegido));
      }
      // Vendedor ambulante cada pocos días en el mercado
      if ((id === 'bartolo' || id === 'anselmo') && p.dia % M.diasVendedorAmbulante === 0) {
        const amb = DatosObjetos.TIENDAS_RAROS.ambulante || [];
        if (amb.length) {
          const rng = Util.crearRNG(((p.semilla >>> 0) ^ Estado.hashTexto(`amb:${p.dia}`)) >>> 0);
          const esp = amb[Math.floor(rng() * amb.length)];
          if (esp && !st.inventario.some((i) => i.id === esp)) st.inventario.push(crear(esp));
        }
      }
    }
    return st.inventario;
  }

  /** Precio según opinión, zona, reputación, oferta/demanda y tensión de guerra. @param {boolean} compras tú */
  function precio(id, inst, compras) {
    const c = C(), st = Mente.estado(id), d = def(inst.id), p = partida();
    let m = 1 - st.opinion * c.precioPorOpinion;
    const crit = ConfigMundo.zonas[st.ubicacion.zona] || {};
    if (compras) m *= crit.precio || 1;
    m *= c.precioReputacion[Justicia.estadoReputacion(st.ubicacion.zona)] || 1;
    if (typeof Guerra !== 'undefined') {
      const bando = Guerra.bandoDePersonaje(id) || Guerra.bandoDeZona(st.ubicacion.zona);
      if (bando) m *= 1 - Guerra.reputacionBando(bando) * ConfigMundo.guerra.precioPorReputacionBando;
    }
    if (typeof Banda !== 'undefined') m *= Banda.factorPrecio(id);
    if (p.momento === 'noche') m *= c.precioNoche;
    if (st.vida.necesidades.recursos >= 60) m *= 1.15;
    // Tensión de guerra: suben armas y medicinas
    if (tiene(inst, 'arma') || tiene(inst, 'medicina')) {
      m *= 1 + tensionGuerra() * ConfigMundo.mercado.tensionGuerraArmas;
    }
    // Oferta/demanda: si ya se ha vendido mucho de este objeto, baja su precio de venta
    const vendidos = (p.mercado && p.mercado.vendidos && p.mercado.vendidos[inst.id]) || 0;
    if (!compras && vendidos > 0) m *= 1 + vendidos * ConfigMundo.mercado.factorOfertaVenta;
    if (compras && (d.rareza === 'raro' || d.rareza === 'unico')) m *= 1.1;
    m = Util.limitar(m, 0.5, 2.8);
    const desgaste = d.usos ? Math.max(0.3, inst.usos / d.usos) : 1;
    return compras
      ? Math.max(1, Math.round(d.precio * desgaste * m))
      : Math.max(1, Math.round(d.precio * desgaste * c.precioVenta / m * (inst.robadoA ? crit.ventaRobado || 1 : 1)));
  }

  function comprar(id, inst) {
    const n = precio(id, inst, true);
    if (monedas() < n) return 'No te llegan las monedas.';
    if (!libre()) return 'No te cabe nada más.';
    const a = de(id);
    a.splice(a.indexOf(inst), 1);
    dar(inst);
    sumarMonedas(-n);
    Mente.estado(id).vida.monedas += n;
    Estado.sumarHuella('comercios', 1);
    return `Compras ${conArticulo(inst.id)} por ${n} monedas.`;
  }

  function vender(id, inst) {
    const st = Mente.estado(id), p = partida();
    // Los vendedores del pueblo pueden reconocer un objeto robado a otro vecino
    if (inst.robadoA && inst.robadoA !== id && st.ubicacion.zona === 'pueblo') {
      const dueno = Mente.definicion(inst.robadoA);
      if (dueno && dueno.zona === 'pueblo') {
        const prob = ConfigMundo.mercado.probReconocerRobado * (0.5 + st.personalidad.curiosidad * 0.5);
        if (Estado.aleatorio() < prob) {
          Justicia.reconocerRobado(inst.robadoA, inst);
          Mente.ajustarEmocion(id, 'confianza', -15);
          return `${Mente.nombre(id)} examina ${conArticulo(inst.id)} y frunce el ceño: «Esto es de ${dueno.nombre}. No compro género robado».`;
        }
      }
    }
    const n = precio(id, inst, false);
    if (st.vida.monedas < n) return `${Mente.nombre(id)} no tiene tantas monedas.`;
    quitar(inst);
    // Vender algo robado a su dueño tiene premio: lo reconoce
    if (inst.robadoA === id) Justicia.reconocerRobado(id, inst);
    if (p.mercado && p.mercado.vendidos) p.mercado.vendidos[inst.id] = (p.mercado.vendidos[inst.id] || 0) + 1;
    st.inventario.push(inst);
    st.vida.monedas -= n;
    sumarMonedas(n);
    Estado.sumarHuella('comercios', 1);
    return `Vendes ${conArticulo(inst.id)} por ${n} monedas.`;
  }

  Estado.alPasarMomento(() => {
    const p = partida();
    if (!p || p.momento !== 'manana' || !p.mercado || !p.mercado.vendidos) return;
    for (const k of Object.keys(p.mercado.vendidos)) {
      if (--p.mercado.vendidos[k] <= 0) delete p.mercado.vendidos[k];
    }
  });

  function regalar(id, inst) {
    if (!quitar(inst)) return null;
    de(id).push(inst);
    if (inst.robadoA === id) { Justicia.reconocerRobado(id, inst); return `${Mente.nombre(id)} mira lo que le das… y lo reconoce: era suyo.`; }
    const d = def(inst.id);
    if (tiene(inst, 'veneno') && !tiene(inst, 'comida')) {
      Mente.ajustarEmocion(id, 'miedo', 15);
      return `${Mente.nombre(id)} acepta el frasco con mucha desconfianza.`;
    }
    Mente.registrar({ tipo: 'regalo', autor: 'jugador', objetivo: id, privado: true, valor: Math.min(40, 6 + d.precio * 2) });
    // Quien recibe algo envenenado y comestible, antes o después se lo come
    if (tiene(inst, 'veneno')) Justicia.envenenar(id, inst, { visto: false });
    return `${Mente.nombre(id)} acepta ${conArticulo(inst.id)} y te lo agradece.`;
  }

  /* =================================================================
   * HERENCIA (al morir)
   * ================================================================= */
  function heredero(id) {
    const vivos = Mente.IDS.filter((o) => o !== id && ['vivo', 'herido'].includes(Mente.estado(o).estado));
    const peso = (o) => Mente.relacion(id, o) + (Agendas.vinculo(id, o) === 'familia' ? 200 : 0);
    const orden = vivos.sort((a, b) => peso(b) - peso(a));
    return orden.length && peso(orden[0]) > 0 ? orden[0] : null;
  }

  /** Reparte lo que guardaba (casa) o lo que llevaba (encima). */
  function heredar(id, parte) {
    const st = Mente.estado(id), h = heredero(id);
    if (!h) return null;
    const sh = Mente.estado(h);
    if (parte === 'casa') { sh.casa.push(...st.casa.splice(0)); }
    else {
      sh.inventario.push(...st.inventario.splice(0));
      sh.vida.monedas += st.vida.monedas;
      st.vida.monedas = 0;
    }
    return h;
  }

  return {
    def, nombre, conArticulo, tiene, crear, normalizar,
    lista, libre, monedas, sumarMonedas, dar, quitar, buscarEtiqueta, buscarId, gastar,
    usar, puedeUsar, combinaciones, combinar,
    soltar, tirar, recoger, sueloEn, entidades,
    de, lleva, traspasar,
    comercia, ofrece, precio, comprar, vender, regalar, tensionGuerra, sumarTensionGuerra,
    heredero, heredar,
  };
})();
