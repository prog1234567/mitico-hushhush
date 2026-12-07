'use strict';
/* =====================================================================
 * edificios.js — Casas y edificios interactivos (fase de correcciones).
 *
 *  · Al pasar el ratón sobre una casa se lee de quién es o qué es
 *    («Casa Tejón · de Bartolo, Tobías…», «La herrería · abierta»).
 *  · Al pulsarla, el personaje camina hasta la puerta y se abre un menú:
 *      casas: llamar, esperar, entrar (si te invitan), pedir cobijo,
 *             entrar a escondidas (acción «entrarCasa» de acciones.js,
 *             con sus probabilidades: más fácil de noche);
 *             (fase 9B) «entrar» lleva al interior de verdad: interiores.js.
 *      públicos: entrar, comerciar, dormir, rezar, tablón, hablar con quien
 *             atiende… (conectado con hotel.js, flow.js, conversacion.js).
 *             Dentro, los mismos menús se abren desde el mostrador, el
 *             yunque o el horno (menuDentro).
 *  · Los vecinos entran en sus casas por la puerta (se desvanecen) y
 *    salen de ellas según su rutina: de noche están dentro.
 *
 * Regla de protección: dentro de una casa con un niño solo se ofrecen
 * opciones no violentas con él (Acciones.motivo ya bloquea el resto).
 *
 * Datos: datos-pueblos.js (EDIFICIOS) · Ajustes: ConfigMundo.edificios
 * ===================================================================== */

const Edificios = (() => {
  const C = () => ConfigMundo.edificios;
  const partida = () => Estado.partida;

  let lista = [];                 // instancias { def, id, deco, caja, puerta, lugar }
  let porLugar = {};              // lugar → instancia
  let preparadoCon = null;        // el array de decorados con que se preparó
  const asomados = new Map();     // id → segundos que sigue en la puerta tras llamar
  let jugadorDentro = null;       // { ed, alfa } mientras está dentro (no se le ve)
  let marcarPuertas = false;      // depuración: estado de las puertas sobre el mapa
  let resaltado = null;

  /* =================================================================
   * PREPARAR: une cada ficha con su decorado del mapa
   * ================================================================= */
  function preparar() {
    const decos = Mundo.decoradosMapa();
    if (!decos || preparadoCon === decos) return;
    preparadoCon = decos;
    const indice = new Map();
    for (const d of decos) indice.set(d.tx + ',' + d.ty, d);
    lista = [];
    porLugar = {};
    for (const def of DatosPueblos.EDIFICIOS) {
      const deco = indice.get(def.decorado[0] + ',' + def.decorado[1]);
      if (!deco) { console.warn(`Edificio sin decorado: ${def.id} en ${def.decorado}`); continue; }
      const s = Decorados.obtener(deco.sprite, deco.v);
      const ancho = s ? s.lienzo.width : 48, alto = s ? s.lienzo.height : 48;
      const ax = s ? s.ax : ancho / 2, ay = s ? s.ay : alto;
      const caja = { x0: deco.x - ax, x1: deco.x - ax + ancho, y0: deco.y - ay + 4, y1: deco.y + 2 };
      const L = def.lugar ? DatosVida.LUGARES[def.lugar] : null;
      let puerta;
      if (def.x != null) puerta = { x: def.x, y: def.y };
      else if (L && Math.hypot(L.x - deco.x, L.y - deco.y) < 48) puerta = { x: L.x, y: L.y };
      else puerta = { x: deco.x, y: deco.y + 8 };
      if (!Mundo.puedeEstar(puerta.x, puerta.y)) puerta = Mundo.sueloCercano(puerta.x, puerta.y);
      const ed = { def, id: def.id, deco, caja, puerta, lugar: def.lugar || null };
      lista.push(ed);
      if (ed.lugar) porLugar[ed.lugar] = ed;
    }
  }

  const porId = (id) => { preparar(); return lista.find((e) => e.id === id) || null; };
  const vivo = (id) => { const st = Mente.estado(id); return !!st && st.estado === 'vivo'; };
  const esNoche = () => !!partida() && partida().momento === 'noche';

  /* =================================================================
   * QUIÉN VIVE, QUIÉN ESTÁ, QUIÉN ATIENDE
   * ================================================================= */
  /** Dueños (vivos o no) de una casa. */
  function duenos(ed) {
    if (ed.def.duenos) return ed.def.duenos.slice();
    if (!ed.lugar || ed.def.tipo !== 'casa') return [];
    return Mente.IDS.filter((id) => (Mente.definicion(id) || {}).casa === ed.lugar);
  }

  /** ¿Está la ubicación (lógica) de alguien en un edificio? (junto a su lugar o su puerta) */
  function enEdificio(u, ed) {
    if (!u) return false;
    if (u.lugar && u.lugar === ed.lugar) return true;
    const L = ed.lugar ? DatosVida.LUGARES[ed.lugar] : null;
    const R = ed.def.radio || C().radioLugar;
    return Math.hypot(u.x - ed.puerta.x, u.y - ed.puerta.y) < R || (!!L && Math.hypot(u.x - L.x, u.y - L.y) < R);
  }

  /**
   * ¿Este vecino está dentro de su casa (no se le ve)? Lo usa habitantes.js
   * cada fotograma: quien está junto a su casa y descansa, o es de noche.
   * En un edificio público solo «desaparece» quien vive en él (la posadera).
   */
  function oculto(id) {
    if (asomados.has(id)) return false;
    const st = Mente.estado(id);
    if (!st || st.estado !== 'vivo' || (st.vida && st.vida.viaje)) return false;
    const casa = (Mente.definicion(id) || {}).casa;
    if (!casa) return false;
    preparar();
    const ed = porLugar[casa];
    if (!ed || ed.def.vacia || !enEdificio(st.ubicacion, ed)) return false;
    return (st.vida && st.vida.accion === 'descansar') || esNoche();
  }

  /** Quién está dentro ahora (en ese edificio y sin verse fuera). */
  function dentro(ed) {
    if (!ed.lugar) return [];
    return Mente.IDS.filter((id) => oculto(id) && (Mente.definicion(id) || {}).casa === ed.lugar);
  }

  /** Quién está en el edificio (dentro o en la puerta). */
  function presentes(ed) {
    if (!ed.lugar) return [];
    return Mente.IDS.filter((id) => {
      const st = Mente.estado(id);
      if (!st || st.estado !== 'vivo' || (st.vida && st.vida.viaje)) return false;
      return enEdificio(st.ubicacion, ed);
    });
  }

  /** Quién atiende un edificio público ahora (o null). */
  function encargado(ed) {
    const ids = ed.def.encargados || [];
    const aqui = presentes(ed);
    const despierto = (id) => !Acciones.dormido(id);
    return ids.find((id) => aqui.includes(id) && despierto(id))
      || ids.find((id) => vivo(id) && aqui.includes(id))
      || null;
  }

  function abierto(ed) {
    if (ed.def.tipo !== 'publico') return false;
    const h = ed.def.horario || ['manana', 'tarde'];
    return h.includes(partida().momento) && (!(ed.def.encargados || []).length || !!encargado(ed));
  }

  /** Estado de la puerta: 'abierta', 'cerrada', 'conLlave' (de noche) o 'abandonada'. */
  function estadoPuerta(ed) {
    if (ed.def.vacia) return 'abandonada';
    if (abierto(ed)) return 'abierta';
    return esNoche() ? 'conLlave' : 'cerrada';
  }
  const NOMBRE_PUERTA = { abierta: 'abierta', cerrada: 'cerrada', conLlave: 'cerrada con llave', abandonada: 'abandonada' };

  function listaNombres(ids) {
    const n = ids.map((id) => Mente.nombre(id));
    if (n.length <= 1) return n.join('');
    return n.slice(0, -1).join(', ') + ' y ' + n[n.length - 1];
  }

  /** Lo que se lee al pasar el ratón. */
  function etiqueta(ed) {
    const d = ed.def;
    const partes = [d.nombre];
    if (d.tipo === 'casa' && !d.vacia) {
      const vivos = duenos(ed).filter(vivo);
      if (vivos.length) partes.push('de ' + listaNombres(vivos));
      else partes.push('nadie vive ya aquí');
      if (esNoche() && dentro(ed).length) partes.push('hay luz dentro');
    } else if (d.tipo === 'publico') {
      const enc = encargado(ed);
      partes.push(NOMBRE_PUERTA[estadoPuerta(ed)] + (enc && abierto(ed) ? ` · atiende ${Mente.nombre(enc)}` : ''));
      if (d.refugio) partes.push('se puede dormir');
    }
    return partes.join(' · ');
  }

  /* =================================================================
   * RATÓN
   * ================================================================= */
  function en(x, y) {
    preparar();
    let mejor = null, mejorD = Infinity;
    const m = C().margenRaton;
    for (const ed of lista) {
      const c = ed.caja;
      if (x < c.x0 - m || x > c.x1 + m || y < c.y0 - m || y > c.y1 + m) continue;
      const d = Math.abs(y - ed.deco.y);
      if (d < mejorD) { mejorD = d; mejor = ed; }
    }
    return mejor ? { id: mejor.id, etiqueta: etiqueta(mejor), puerta: mejor.puerta } : null;
  }

  function resaltar(id) { resaltado = id; }

  function cercaDe(id, x, y) {
    const ed = porId(id);
    return !!ed && Math.hypot(x - ed.puerta.x, y - ed.puerta.y) <= C().radioPuerta;
  }

  /* =================================================================
   * CADA FOTOGRAMA
   * ================================================================= */
  function actualizar(dt) {
    for (const [id, t] of asomados) {
      if (t - dt <= 0) asomados.delete(id);
      else asomados.set(id, t - dt);
    }
    if (jugadorDentro) {
      const obj = jugadorDentro.saliendo ? 1 : 0;
      jugadorDentro.alfa += Math.sign(obj - jugadorDentro.alfa) * dt / C().fundido;
      jugadorDentro.alfa = Util.limitar(jugadorDentro.alfa, 0, 1);
      if (jugadorDentro.saliendo && jugadorDentro.alfa >= 1) jugadorDentro = null;
    }
  }

  function alfaJugador() { return jugadorDentro ? jugadorDentro.alfa : 1; }
  function entrarJugador(ed, inmediato = false) { jugadorDentro = { ed, alfa: inmediato ? 0 : jugadorDentro ? jugadorDentro.alfa : 1, saliendo: false }; }
  function salirJugador() { if (jugadorDentro) jugadorDentro.saliendo = true; }

  /** Saca a alguien a la puerta un rato (al llamar). */
  function asomar(id, seg = C().salirAlLlamar) { asomados.set(id, seg); }

  /* ---------- Dibujo encima: estado de puertas (depuración) y ventanas con luz ---------- */
  function dibujarEncima(g, cx, cy) {
    if (!Estado.partida) return;
    preparar();
    const v = Mundo.vistaCamara();
    for (const ed of lista) {
      const px = Math.round(ed.puerta.x - cx), py = Math.round(ed.puerta.y - cy);
      if (px < -40 || py < -60 || px > v.ancho + 40 || py > v.alto + 40) continue;
      // De noche, una ventana encendida si hay gente dentro
      if (esNoche() && ed.def.tipo === 'casa' && !ed.def.vacia && dentro(ed).length) {
        const wx = Math.round(ed.deco.x - cx) + 6, wy = Math.round(ed.deco.y - cy) - 16;
        g.fillStyle = 'rgba(255, 200, 90, 0.85)';
        g.fillRect(wx, wy, 3, 3);
        g.fillStyle = 'rgba(255, 200, 90, 0.18)';
        g.fillRect(wx - 2, wy - 2, 7, 7);
      }
      if (marcarPuertas || resaltado === ed.id) {
        const est = estadoPuerta(ed);
        const color = { abierta: '#7ad66a', cerrada: '#e9b85c', conLlave: '#ff5a43', abandonada: '#8a8a8a' }[est];
        g.fillStyle = '#1a1520'; g.fillRect(px - 3, py - 3, 7, 7);
        g.fillStyle = color; g.fillRect(px - 2, py - 2, 5, 5);
        if (marcarPuertas) {
          g.font = '6px monospace'; g.textAlign = 'center'; g.fillStyle = '#f1e8d0';
          g.fillText(`${ed.id} ${dentro(ed).length}`, px, py - 6);
          g.textAlign = 'start';
        }
      }
    }
  }

  /* =================================================================
   * MENÚS (los abre flow.js al llegar a la puerta)
   * ctx = { esperar, pasarTiempo, actualizarVista, guardar, gen,
   *         conversar(id, gen), menuObjetos(id, modo, gen), menuAcciones(id, sobre, gen),
   *         dormir(refugioId, gen, opciones), hotel(gen, encargado), escena(o) }
   * Devuelven cuando el jugador se marcha.
   * ================================================================= */
  const op = (indice, texto, motivo = '', probabilidad = null, extra = {}) =>
    Object.assign({ indice, texto, disponible: !motivo, motivo, probabilidad }, extra);

  function adultos(ids) { return ids.filter((id) => !Mente.esNino(id)); }

  /** Dueño adulto que está en casa (dentro o en la puerta) o null. */
  function anfitrion(ed) {
    const aqui = presentes(ed);
    return adultos(duenos(ed)).find((id) => aqui.includes(id)) || null;
  }

  async function abrir(id, ctx) {
    const ed = porId(id);
    if (!ed) return;
    Jugador.mirarHacia(ed.deco.x, ed.deco.y - 10);
    if (ed.def.tipo === 'publico') await menuPublico(ed, ctx);
    else await menuCasa(ed, ctx);
  }

  /* ---------------- CASAS ---------------- */
  async function menuCasa(ed, ctx) {
    const d = ed.def;
    let aviso = d.vacia ? (d.descripcion || 'Una casa vacía.') : `La puerta ${esNoche() ? 'está cerrada y las contraventanas echadas' : 'está cerrada'}.`;
    for (;;) {
      const duenosVivos = duenos(ed).filter(vivo);
      const anf = anfitrion(ed);
      const invitado = anf && Mente.estado(anf).opinion >= C().opinionInvitacion;
      const cobijo = anf && Mente.estado(anf).opinion >= C().opinionCobijo && partida().momento !== 'manana';
      const victima = adultos(duenosVivos)[0] || null;
      const filas = [];
      if (!d.vacia) filas.push({ t: 'Llamar a la puerta', hacer: 'llamar' });
      filas.push({ t: `Esperar a que vuelva alguien (${C().esperaMomentos} momento)`, hacer: 'esperar', motivo: d.vacia ? 'Aquí no vive nadie' : '' });
      if (!d.vacia) filas.push({ t: 'Entrar', hacer: 'entrar', motivo: !anf ? 'No hay nadie que te abra' : !invitado ? `${Mente.nombre(anf)} no te invita a pasar` : '' });
      if (!d.vacia && partida().momento !== 'manana') filas.push({ t: 'Pedir cobijo para la noche', hacer: 'cobijo', motivo: !anf ? 'No hay nadie en casa' : !cobijo ? `${Mente.nombre(anf)} no se fía tanto de ti` : '' });
      // Entrar a escondidas: acción de siempre (probabilidad real), o una tirada simple si está vacía
      let prob = null, motivo = '';
      if (d.vacia) prob = probEntrarVacia();
      else if (!victima) motivo = duenosVivos.length ? 'Solo viven niños: no entrarás a escondidas' : 'La puerta está atrancada';
      else { motivo = Acciones.motivo('entrarCasa', victima); prob = Acciones.probabilidades('entrarCasa', victima).exito; }
      filas.push({ t: d.vacia ? 'Entrar (la puerta no tiene cerrojo)' : 'Entrar a escondidas', hacer: 'colarse', motivo, prob });
      filas.push({ t: 'Marcharte', hacer: 'salir' });
      const opciones = filas.map((f, i) => op(i, f.t, f.motivo || '', f.prob != null ? Util.limitar(f.prob, 0.02, 0.98) : null));
      const i = await ctx.esperar(Dialogo.mostrarEvento({
        id: 'casa-' + ed.id, titulo: d.nombre, tipoNombre: 'Casa', tipoColor: '#9a4a3a',
        texto: `${aviso}${duenosVivos.length ? `\nViven aquí: ${listaNombres(duenosVivos)}.` : ''}`, opciones,
      }), ctx.gen);
      const f = filas[i];
      if (!f || f.hacer === 'salir') { Dialogo.cerrarVentana(); return; }
      if (f.hacer === 'llamar') {
        Dialogo.cerrarVentana();
        await ctx.escena({ animacion: 'llamar', actor: 'jugador', punto: { x: ed.puerta.x, y: ed.puerta.y - 14 } });
        const quien = await llamar(ed, ctx);
        if (quien === null) return;
        aviso = quien;
        continue;
      }
      if (f.hacer === 'esperar') {
        Dialogo.cerrarVentana();
        UI.mostrarAviso('Te sientas junto a la puerta a esperar…');
        await ctx.pasarTiempo(C().esperaMomentos, ctx.gen);
        if (!cercaDe(ed.id, Jugador.x, Jugador.y)) return;
        const aqui = presentes(ed).filter((x) => duenos(ed).includes(x));
        aviso = aqui.length ? `${listaNombres(aqui)} ${aqui.length > 1 ? 'están' : 'está'} en casa.` : 'Sigue sin haber nadie.';
        continue;
      }
      // Fase 9B: se entra de verdad (puerta, umbral y la sala por dentro)
      if (f.hacer === 'entrar') { await ctx.entrarInterior(ed.id, 'invitado', { cobijo: null }); return; }
      if (f.hacer === 'cobijo') {
        Dialogo.cerrarVentana();
        await ctx.escena({ animacion: 'hablar', actor: 'jugador', objetivo: anf, resultado: 'exito' });
        // Fase 9B: te hacen pasar y duermes en una de sus camas
        if (await ctx.entrarInterior(ed.id, 'invitado', { cobijo: anf })) { if (await Interiores.dormirAqui(ctx)) return; }
        else await ctx.dormir('amigo', ctx.gen, { anfitrion: anf, edificio: ed.id });
        return;
      }
      if (f.hacer === 'colarse') {
        const r = await colarse(ed, victima, ctx);
        if (r === 'dentro') { await ctx.entrarInterior(ed.id, 'escondido'); return; }
        if (r === 'fin') return;
        aviso = r;
      }
    }
  }

  function probEntrarVacia() {
    return 0.8 + (esNoche() ? 0.1 : 0);
  }

  /** Llama a la puerta. Devuelve un texto para el menú, o null si la secuencia sigue en otra ventana. */
  async function llamar(ed, ctx) {
    const aqui = presentes(ed).filter((id) => duenos(ed).includes(id) || dentro(ed).includes(id));
    if (!aqui.length) {
      Escenas.icono('jugador', 'interrogacion');
      return 'Llamas varias veces. Nadie contesta: no hay nadie en casa.';
    }
    const adulto = adultos(aqui)[0];
    if (!adulto) {
      // Solo hay niños: contestan desde dentro, sin abrir
      const nino = aqui[0];
      Escenas.icono('jugador', 'bocadillo');
      return `Una vocecita desde dentro: «Mis padres no están y no puedo abrir a nadie». Es ${Mente.nombre(nino)}.`;
    }
    const st = Mente.estado(adulto);
    const dormido = Acciones.dormido(adulto);
    if (dormido) { Mente.aplicarEfecto(adulto, { opinion: -2 }); st.marcas.despierto = true; }   // se despierta (vida.js lo borra al amanecer)
    asomar(adulto);
    Habitantes.retener(adulto);
    Escenas.icono(adulto, dormido ? 'ira' : 'interrogacion');
    if (st.opinion <= -50) return `${Mente.nombre(adulto)} entreabre, te ve y vuelve a cerrar de un portazo.`;
    UI.mostrarAviso(dormido ? `${Mente.nombre(adulto)} abre medio dormido…` : `${Mente.nombre(adulto)} sale a la puerta`);
    await ctx.conversar(adulto, ctx.gen);
    return null;
  }

  /** Entrar a escondidas. Devuelve 'dentro', 'fin' o un texto. */
  async function colarse(ed, victima, ctx) {
    Dialogo.cerrarVentana();
    if (ed.def.vacia) {
      const exito = Estado.aleatorio() < probEntrarVacia();
      await ctx.escena({ animacion: 'forzarPuerta', actor: 'jugador', punto: { x: ed.puerta.x, y: ed.puerta.y - 14 }, resultado: exito ? 'exito' : 'fallo', probabilidad: probEntrarVacia() });
      ctx.guardar();
      return exito ? 'dentro' : 'La puerta está hinchada por la humedad y no cede.';
    }
    // La acción de siempre: sus probabilidades, testigos, delito y botín
    const pr = Acciones.probabilidades('entrarCasa', victima).exito;
    // Fase 9B: lo que haya dentro se roba ya dentro (cofres, estantes…), no al cruzar la puerta
    const res = Acciones.intentar('entrarCasa', victima, null, { sinEfecto: true });
    ctx.actualizarVista();
    ctx.guardar();
    await ctx.escena({ animacion: 'forzarPuerta', actor: 'jugador', punto: { x: ed.puerta.x, y: ed.puerta.y - 14 }, resultado: res.exito ? 'exito' : 'fallo', probabilidad: pr });
    await ctx.esperar(Dialogo.mostrarResultado(res), ctx.gen);
    Dialogo.cerrarVentana();
    if (Estado.partida.terminada) return 'fin';
    if (!res.exito || res.descubierto) {
      if (res.tiempo) await ctx.pasarTiempo(res.tiempo, ctx.gen);
      return 'fin';
    }
    return 'dentro';
  }

  /* ---------------- EDIFICIOS PÚBLICOS ---------------- */
  /** El menú de un edificio público. Con «dentro» (fase 9B) se abre desde un mueble del interior. */
  async function menuPublico(ed, ctx, dentro = null) {
    const d = ed.def;
    let aviso = d.descripcion || '';
    for (;;) {
      const ab = abierto(ed);
      const enc = encargado(ed);
      const filas = [];
      const menu = d.menu || ['hablar'];
      // Fase 9B: entrar (abierto, o refugio con alguien que te abra) o colarse si está cerrado
      const entrable = typeof Interiores !== 'undefined' && !!Interiores.plantillaDe(ed.id);
      if (entrable && !dentro) {
        const puedeEntrar = ab || (d.refugio && !!enc) || !(d.encargados || []).length;
        filas.push({ t: 'Entrar', hacer: 'entrar', motivo: puedeEntrar ? '' : 'Está cerrado', destacar: true });
        const vic = (d.encargados || []).find((id) => vivo(id) && !Mente.esNino(id));
        if (!puedeEntrar && vic) filas.push({ t: 'Entrar a escondidas', hacer: 'colarse', id: vic, motivo: Acciones.motivo('entrarCasa', vic), prob: Acciones.probabilidades('entrarCasa', vic).exito });
      }
      if (menu.includes('dormir') && d.refugio) {
        const c = Refugio.comprobar(d.refugio);
        filas.push({ t: `Dormir hasta el amanecer${c.coste ? ` (${c.coste} monedas)` : ''}`, hacer: 'dormir', motivo: c.ok ? '' : c.motivo, destacar: partida().momento !== 'manana' });
      }
      if (menu.includes('hotel')) filas.push({ t: 'Hablar de habitaciones y del cofre', hacer: 'hotel', motivo: enc ? '' : 'No hay nadie en el mostrador' });
      if (menu.includes('comerciar')) filas.push({ t: enc ? `Comerciar con ${Mente.nombre(enc)}` : 'Comerciar', hacer: 'comerciar', id: enc, motivo: !ab ? 'Está cerrado' : !enc ? 'No hay nadie atendiendo' : '' });
      if (menu.includes('rezar')) filas.push({ t: 'Rezar un momento', hacer: 'rezar' });
      if (menu.includes('tablon')) filas.push({ t: 'Leer el tablón de bandos', hacer: 'tablon' });
      if (menu.includes('entregarse')) filas.push({ t: 'Preguntar por la lista de buscados', hacer: 'buscados' });
      for (const id of dentro ? [] : presentes(ed)) {
        if (!Habitantes.visible(id) && !(d.encargados || []).includes(id)) continue;
        if (Acciones.dormido(id)) continue;
        filas.push({ t: `Hablar con ${Mente.nombre(id)}`, hacer: 'hablar', id });
      }
      filas.push({ t: dentro ? 'Volver' : 'Marcharte', hacer: 'salir' });
      // Lo importante de noche, arriba
      filas.sort((a, b) => (b.destacar ? 1 : 0) - (a.destacar ? 1 : 0));
      const i = await ctx.esperar(Dialogo.mostrarEvento({
        id: 'edificio-' + ed.id, titulo: dentro || d.nombre, tipoNombre: ab ? 'Abierto' : 'Cerrado', tipoColor: ab ? '#5d9a4a' : '#8a6a4a',
        texto: `${aviso}${ab ? '' : '\nAhora mismo está cerrado.'}${enc ? `\nAtiende: ${Mente.nombre(enc)}.` : ''}`,
        opciones: filas.map((f, k) => op(k, f.t, f.motivo || '', f.prob != null ? Util.limitar(f.prob, 0.02, 0.98) : null)),
      }), ctx.gen);
      const f = filas[i];
      if (!f || f.hacer === 'salir') { Dialogo.cerrarVentana(); return; }
      if (f.hacer === 'entrar') { await ctx.entrarInterior(ed.id, 'publico'); return; }
      if (f.hacer === 'colarse') {
        const r = await colarse(ed, f.id, ctx);
        if (r === 'dentro') { await ctx.entrarInterior(ed.id, 'escondido'); return; }
        if (r === 'fin') return;
        aviso = r;
        continue;
      }
      if (f.hacer === 'dormir' && dentro) { Dialogo.cerrarVentana(); await Interiores.dormirAqui(ctx); return; }
      if (f.hacer === 'dormir') { Dialogo.cerrarVentana(); entrarJugador(ed); try { await ctx.dormir(d.refugio, ctx.gen, { edificio: ed.id }); } finally { salirJugador(); } return; }
      if (f.hacer === 'hotel') { const m = await ctx.hotel(ctx.gen, enc); if (m === null) return; aviso = m; continue; }
      if (f.hacer === 'comerciar') {
        Dialogo.cerrarVentana();
        await ctx.escena({ animacion: 'comerciar', actor: 'jugador', objetivo: f.id, resultado: 'neutro' });
        aviso = await ctx.menuObjetos(f.id, 'comercio', ctx.gen);
        continue;
      }
      if (f.hacer === 'rezar') {
        // Fase 9B: rezar tiene efecto (tirada, límite diario, karma o afinidad, el hermano Bruno)
        Dialogo.cerrarVentana();
        await ctx.escena({ animacion: 'rezar', actor: 'jugador', punto: { x: ed.deco.x, y: ed.deco.y - 20 }, resultado: 'exito' });
        const res = Interiores.efectoRezo(ed.id, ed.id === 'santuario' ? 'santuario' : ed.id === 'templo' ? 'templo' : 'altar');
        ctx.actualizarVista();
        ctx.guardar();
        await ctx.esperar(Dialogo.mostrarResultado(res), ctx.gen);
        aviso = 'Cierras los ojos. Durante un rato, el valle no pesa tanto.';
        continue;
      }
      if (f.hacer === 'tablon') { aviso = textoTablon(); continue; }
      if (f.hacer === 'buscados') { aviso = textoBuscados(); continue; }
      if (f.hacer === 'hablar') { await ctx.conversar(f.id, ctx.gen); return; }
    }
  }

  function textoTablon() {
    const lineas = ['Bandos clavados con chinchetas:'];
    const n = Vida.vistaNoticias().slice(0, 3);
    for (const x of n) lineas.push(`· Día ${x.dia}: ${x.texto}`);
    if (typeof Guerra !== 'undefined') lineas.push(`· La tensión entre Robledo y Qasira: ${DatosGuerra.FASES[Guerra.fase()].nombre.toLowerCase()}.`);
    if (n.length === 0) lineas.push('· Nada nuevo. Alguien ha dibujado un gato en una esquina.');
    return lineas.join('\n');
  }

  function textoBuscados() {
    const z = Viaje.zonaActual();
    const rep = Justicia.estadoReputacion(z);
    if (rep === 'buscado') return 'Tu nombre está en la lista, con una recompensa al lado. Mejor no quedarse mucho por aquí.';
    if (rep === 'sospechoso') return 'Tu nombre no está, pero hay una nota a lápiz que se parece mucho a ti.';
    return 'Repasas la lista. Tu nombre no está. De momento.';
  }

  /* =================================================================
   * DEPURACIÓN
   * ================================================================= */
  function tabla() {
    preparar();
    return lista.map((ed) => ({
      id: ed.id, nombre: ed.def.nombre, tipo: ed.def.tipo, puerta: NOMBRE_PUERTA[estadoPuerta(ed)],
      dentro: dentro(ed).map(Mente.nombre).join(', '), duenos: duenos(ed).map(Mente.nombre).join(', '),
      encargado: ed.def.tipo === 'publico' ? (encargado(ed) ? Mente.nombre(encargado(ed)) : '—') : '',
      x: Math.round(ed.puerta.x), y: Math.round(ed.puerta.y),
    }));
  }

  return {
    preparar,
    en,
    resaltar,
    cercaDe,
    oculto,
    dentro: (id) => { const ed = porId(id); return ed ? dentro(ed) : []; },
    duenos: (id) => { const ed = porId(id); return ed ? duenos(ed) : []; },
    encargado: (id) => { const ed = porId(id); return ed ? encargado(ed) : null; },
    estadoPuerta: (id) => { const ed = porId(id); return ed ? estadoPuerta(ed) : null; },
    puerta: (id) => { const ed = porId(id); return ed ? { x: ed.puerta.x, y: ed.puerta.y } : null; },
    ficha: (id) => { const ed = porId(id); return ed ? ed.def : null; },
    todos: () => { preparar(); return lista.map((e) => e.id); },
    actualizar,
    abrir,
    asomar,
    alfaJugador,
    // Fase 9B: lo que necesita interiores.js
    presentes: (id) => { const ed = porId(id); return ed ? presentes(ed) : []; },
    decorado: (id) => { const ed = porId(id); return ed ? { x: ed.deco.x, y: ed.deco.y, sprite: ed.deco.sprite } : null; },
    menuDentro: (id, ctx, titulo) => { const ed = porId(id); return ed && ed.def.tipo === 'publico' ? menuPublico(ed, ctx, titulo || ed.def.nombre) : null; },
    entrarJugador: (id, inmediato = false) => { const ed = porId(id); if (ed) entrarJugador(ed, inmediato); },
    salirJugador,
    textoTablon,
    textoBuscados,
    /** (Fase 9C) Edificio de un decorado del mapa (o null), y si hay alguien en casa o abierto. */
    deDecorado: (deco) => { preparar(); const ed = lista.find((e) => e.deco === deco); return ed ? ed.id : null; },
    conGente: (id) => { const ed = porId(id); return !!ed && (dentro(ed).length > 0 || (ed.def.tipo === 'publico' && abierto(ed)) || presentes(ed).length > 0); },
    abierto: (id) => { const ed = porId(id); return !!ed && abierto(ed); },
    dibujarEncima,
    tabla,
    marcarPuertas(v = !marcarPuertas) { marcarPuertas = !!v; return marcarPuertas; },
  };
})();
