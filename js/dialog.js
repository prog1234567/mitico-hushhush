'use strict';
/* =====================================================================
 * dialog.js — Ventanas narrativas en el estilo pixel del juego:
 *   - ventana de evento: título, texto con efecto de escritura y botones
 *     de opción (las bloqueadas, en gris con su motivo),
 *   - resultado de la decisión (texto, tirada y cambios),
 *   - transición al empezar cada día,
 *   - pantalla final provisional.
 *
 * Todas las funciones devuelven PROMESAS: flow.js hace
 *   const indice = await Dialogo.mostrarEvento(vista);
 * Si la partida se cierra a medias, cerrarTodo() las resuelve con null.
 *
 * Teclado: Espacio/Enter acelera el texto o continúa; 1-9 elige opción.
 *
 * Modo «barra» (fase 9A, eventos escenificados): mostrarEvento(vista,
 * { barra: true }) pone la ventana como una barra compacta abajo, con la
 * escena viva detrás (sin oscurecer la pantalla); el texto largo se
 * muestra por partes (clic o Espacio para la siguiente) y las opciones
 * aparecen al final.
 * ===================================================================== */

const Dialogo = (() => {
  const $ = (id) => document.getElementById(id);
  const LETRAS_POR_SEGUNDO = 60;
  const DURACION_TRANSICION = 1800;  // ms que se ve el número del día
  const FUNDIDO = 450;               // ms del fundido (igual que en el CSS)

  let abierto = false;
  let modo = null;          // 'eleccion' | 'continuar'
  let resolver = null;      // resuelve la promesa de la ventana abierta
  let escritura = null;     // { elem, texto, alTerminar, id }
  let transicion = null;    // { resolver, temporizador, saliendo }
  let resolverFinal = null;
  let cronicaActual = null;
  let capituloActual = 0;
  let lectura = null;       // modo barra: { partes, i, alTerminar }
  let enBarra = false;

  function el(etiqueta, clase, texto) {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function iniciar() {
    $('dialogo-texto').addEventListener('click', avanzarLectura);
    $('dialogo').addEventListener('click', (e) => { if (e.target === $('dialogo')) avanzarLectura(); });
    $('transicion').addEventListener('click', saltarTransicion);
    if ($('final-texto')) $('final-texto').addEventListener('click', terminarEscritura);
    if ($('btn-final-anterior')) $('btn-final-anterior').addEventListener('click', () => cambiarCapituloFinal(capituloActual - 1));
    if ($('btn-final-siguiente')) $('btn-final-siguiente').addEventListener('click', () => cambiarCapituloFinal(capituloActual + 1));
    if ($('btn-final-releer')) $('btn-final-releer').addEventListener('click', () => cambiarCapituloFinal(0));
    if ($('btn-final-nueva')) $('btn-final-nueva').addEventListener('click', () => cerrarFinal('nueva'));
    $('btn-final-salir').addEventListener('click', () => cerrarFinal('salir'));
    window.addEventListener('keydown', alPulsarTecla);
  }

  function cerrarFinal(accion) {
    cancelarEscritura();
    $('pantalla-final').classList.add('oculta');
    cronicaActual = null;
    const r = resolverFinal;
    resolverFinal = null;
    if (r) r({ accion });
  }

  /* =================================================================
   * EFECTO DE ESCRITURA
   * ================================================================= */
  function escribirEn(elem, texto, alTerminar, velocidad = LETRAS_POR_SEGUNDO) {
    cancelarEscritura();
    elem.textContent = '';
    let inicio = null;
    escritura = { elem, texto, alTerminar, id: 0 };
    const paso = (ahora) => {
      if (inicio === null) inicio = ahora;
      const n = Math.min(texto.length, Math.floor(((ahora - inicio) / 1000) * velocidad));
      elem.textContent = texto.slice(0, n);
      if (n >= texto.length) { terminarEscritura(); return; }
      escritura.id = requestAnimationFrame(paso);
    };
    escritura.id = requestAnimationFrame(paso);
  }

  function escribir(texto, alTerminar) {
    lectura = null;
    if (enBarra) {
      const partes = partirTexto(texto);
      if (partes.length > 1) {
        lectura = { partes, i: 0, alTerminar };
        escribirParte();
        return;
      }
    }
    escribirEn($('dialogo-texto'), texto, alTerminar, LETRAS_POR_SEGUNDO);
  }

  /* ---------- Texto por partes (modo barra) ---------- */
  function partirTexto(texto) {
    const max = ConfigMundo.escenasEvento.letrasPorParte;
    const trozos = [];
    for (const parrafo of String(texto || '').split(/\n+/)) {
      if (parrafo.length <= max) { if (parrafo.trim()) trozos.push(parrafo.trim()); continue; }
      // Un párrafo largo: por frases
      const frases = parrafo.match(/[^.!?…»]+[.!?…»]+[»"]?\s*|[^.!?…»]+$/g) || [parrafo];
      let actual = '';
      for (const fr of frases) {
        if (actual && (actual + fr).length > max) { trozos.push(actual.trim()); actual = ''; }
        actual += fr;
      }
      if (actual.trim()) trozos.push(actual.trim());
    }
    // Junta trozos cortos seguidos
    const partes = [];
    for (const t of trozos) {
      const ult = partes[partes.length - 1];
      if (ult != null && (ult + ' ' + t).length <= max) partes[partes.length - 1] = ult + '\n' + t;
      else partes.push(t);
    }
    return partes.length ? partes : [''];
  }

  function escribirParte() {
    const l = lectura;
    const ultima = l.i >= l.partes.length - 1;
    pista(`Parte ${l.i + 1} de ${l.partes.length}`);
    escribirEn($('dialogo-texto'), l.partes[l.i], () => {
      if (lectura !== l) return;
      if (ultima) { lectura = null; if (l.alTerminar) l.alTerminar(); }
      else pista(`Parte ${l.i + 1} de ${l.partes.length} · clic o Espacio para seguir ▸`);
    }, LETRAS_POR_SEGUNDO);
  }

  /** Clic o Espacio: acaba la escritura o pasa a la siguiente parte. */
  function avanzarLectura() {
    if (terminarEscritura()) return true;
    if (lectura && lectura.i < lectura.partes.length - 1) {
      lectura.i++;
      escribirParte();
      return true;
    }
    return false;
  }

  /** Muestra el texto completo de golpe. Devuelve true si estaba escribiendo. */
  function terminarEscritura() {
    if (!escritura) return false;
    cancelAnimationFrame(escritura.id);
    const { elem, texto, alTerminar } = escritura;
    escritura = null;
    elem.textContent = texto;
    if (alTerminar) alTerminar();
    return true;
  }

  function cancelarEscritura() {
    if (!escritura) return;
    cancelAnimationFrame(escritura.id);
    escritura = null;
  }

  /* =================================================================
   * VENTANA DE EVENTO
   * ================================================================= */
  function prepararVentana({ titulo, tipoNombre, tipoColor }, opciones = {}) {
    enBarra = !!opciones.barra;
    $('dialogo').classList.toggle('barra', enBarra);
    $('dialogo-titulo').textContent = titulo || '';
    const etiqueta = $('dialogo-tipo');
    etiqueta.textContent = tipoNombre || '';
    etiqueta.style.background = tipoColor || '';
    etiqueta.classList.toggle('oculta', !tipoNombre);

    const p = Estado.partida;
    $('dialogo-cuando').textContent = p ? `Día ${p.dia} · ${Estado.nombreMomento(p.momento)}` : '';
    $('dialogo-opciones').innerHTML = '';
    $('dialogo-cambios').innerHTML = '';
    $('dialogo-tirada').classList.add('oculta');
    pista('Haz clic en el texto o pulsa Espacio para leer más rápido');

    $('dialogo').classList.remove('oculta');
    abierto = true;
  }

  function pista(texto) { $('dialogo-pista').textContent = texto; }

  /**
   * Muestra un evento y espera a que el jugador elija.
   * @param {object} vista de Motor.vistaEvento()
   * @returns {Promise<number|null>} índice de la opción elegida
   */
  function mostrarEvento(vista, opciones = {}) {
    resolverPendiente(null);
    prepararVentana(vista, opciones);
    modo = 'eleccion';
    return new Promise((res) => {
      resolver = res;
      escribir(vista.texto, () => {
        const n = pintarOpciones(vista.opciones);
        pista(n > 1 ? `Elige con el ratón o con las teclas 1–${Math.min(n, 9)}` : 'Elige con el ratón o con la tecla 1');
      });
    });
  }

  function pintarOpciones(opciones) {
    const cont = $('dialogo-opciones');
    cont.innerHTML = '';
    let n = 0;
    for (const op of opciones) {
      const b = el('button', 'boton opcion');
      b.type = 'button';
      if (op.disponible) {
        n++;
        b.dataset.tecla = n;
        b.append(el('span', 'opcion-tecla', n + '.'));
      } else {
        b.append(el('span', 'opcion-tecla', '✕'));
      }
      const cuerpo = el('span', 'opcion-cuerpo');
      cuerpo.append(el('span', 'opcion-texto', op.texto));
      if (!op.disponible) cuerpo.append(el('span', 'opcion-motivo', op.motivo));
      b.append(cuerpo);
      if (op.probabilidad != null) {
        const separadas = op.descubrir != null;   // fase 4: éxito y descubrimiento
        const pr = el('span', 'opcion-prob', (separadas ? 'Éxito ' : '') + Math.round(op.probabilidad * 100) + ' %');
        pr.title = 'Probabilidad de que salga bien';
        b.append(pr);
        if (separadas) {
          const r = el('span', 'opcion-prob opcion-riesgo', 'Te descubren ' + Math.round(op.descubrir * 100) + ' %');
          r.title = 'Probabilidad de que alguien sepa que fuiste tú';
          b.append(r);
        }
      }
      if (op.disponible) {
        b.addEventListener('click', () => elegir(op.indice));
      } else {
        b.disabled = true;
        b.classList.add('bloqueada');
      }
      cont.appendChild(b);
    }
    return n;
  }

  function elegir(indice) {
    if (modo !== 'eleccion' || !resolver) return;
    modo = null;
    $('dialogo-opciones').innerHTML = '';
    const r = resolver;
    resolver = null;
    r(indice);
  }

  /**
   * Muestra el resultado de una decisión (o un mensaje) y espera a "Continuar".
   * @param {{titulo, texto, cambios?, probabilidad?, exito?, tipoNombre?, tipoColor?}} res
   * @returns {Promise<true|null>}
   */
  function mostrarResultado(res, opciones = {}) {
    resolverPendiente(null);
    prepararVentana(res, opciones);
    modo = 'continuar';
    return new Promise((resolverPromesa) => {
      resolver = resolverPromesa;
      escribir(res.texto || '', () => {
        if (res.probabilidad != null) {
          const t = $('dialogo-tirada');
          t.textContent = `Tirada (${Math.round(res.probabilidad * 100)} %): ${res.exito ? '¡salió bien!' : 'salió mal…'}`;
          t.classList.toggle('exito', !!res.exito);
          t.classList.toggle('fallo', !res.exito);
          t.classList.remove('oculta');
        }
        const lista = $('dialogo-cambios');
        for (const c of res.cambios || []) {
          const li = el('li', c.especial ? 'especial' : c.signo > 0 ? 'positivo' : 'negativo', c.texto);
          lista.appendChild(li);
        }
        const b = el('button', 'boton boton-principal opcion-continuar', 'Continuar ▸');
        b.type = 'button';
        b.addEventListener('click', () => cerrar(true));
        $('dialogo-opciones').appendChild(b);
        pista('Pulsa Espacio para continuar');
      });
    });
  }

  /** Mensaje sencillo sin opciones (p. ej. "no pasa nada"). */
  function mostrarMensaje({ titulo, texto }) {
    return mostrarResultado({ titulo, texto, cambios: [] });
  }

  function cerrar(valor) {
    cancelarEscritura();
    lectura = null;
    $('dialogo').classList.add('oculta');
    abierto = false;
    modo = null;
    resolverPendiente(valor);
  }

  function resolverPendiente(valor) {
    if (!resolver) return;
    const r = resolver;
    resolver = null;
    r(valor);
  }

  /* =================================================================
   * TRANSICIÓN DE DÍA
   * ================================================================= */
  function transicionDia({ dia, diasTotales, momentoNombre }) {
    const restantes = diasTotales - dia;
    return transicionTexto(`Día ${dia}`, restantes === 0
      ? 'El último día'
      : `${momentoNombre} · ${restantes} ${restantes === 1 ? 'día' : 'días'} por delante`);
  }

  /** Fundido a negro con un título y un subtítulo (también al dormir). */
  function transicionTexto(titulo, sub) {
    saltarTransicion(true);
    const capa = $('transicion');
    $('transicion-titulo').textContent = titulo;
    $('transicion-sub').textContent = sub || '';
    capa.classList.remove('oculta');
    void capa.offsetWidth; // fuerza el reflujo para que el fundido se anime
    capa.classList.add('visible');
    return new Promise((res) => {
      transicion = { resolver: res, temporizador: setTimeout(saltarTransicion, DURACION_TRANSICION), saliendo: false };
    });
  }

  /** Termina la transición (al acabar el tiempo o al hacer clic). */
  function saltarTransicion(inmediato = false) {
    if (!transicion) return;
    const capa = $('transicion');
    const acabar = (valor) => {
      capa.classList.add('oculta');
      capa.classList.remove('visible');
      const t = transicion;
      transicion = null;
      if (t) t.resolver(valor);
    };
    if (inmediato === true) { clearTimeout(transicion.temporizador); acabar(null); return; }
    if (transicion.saliendo) return; // ya se está desvaneciendo: clics extra no hacen nada
    clearTimeout(transicion.temporizador);
    transicion.saliendo = true;
    capa.classList.remove('visible');
    transicion.temporizador = setTimeout(() => acabar(true), FUNDIDO);
  }

  /* =================================================================
   * CRÓNICA FINAL POR CAPÍTULOS (fase 7)
   * ================================================================= */
  function pintarEstadisticasFinal(stats) {
    const est = $('final-estadisticas');
    if (!est) return;
    est.innerHTML = '';
    est.appendChild(el('h3', 'final-seccion', 'Estadísticas de tu huella'));
    const dl = el('dl', 'final-lista');
    for (const f of stats || []) {
      dl.appendChild(el('dt', '', f.nombre));
      dl.appendChild(el('dd', '', String(f.valor)));
    }
    est.appendChild(dl);
  }

  function cambiarCapituloFinal(idx) {
    if (!cronicaActual || !cronicaActual.capitulos.length) return;
    const caps = cronicaActual.capitulos;
    capituloActual = Math.max(0, Math.min(caps.length - 1, idx));
    const cap = caps[capituloActual];
    const botones = $('final-capitulos').querySelectorAll('button');
    botones.forEach((b, i) => b.classList.toggle('activa', i === capituloActual));
    if ($('btn-final-anterior')) $('btn-final-anterior').disabled = capituloActual <= 0;
    if ($('btn-final-siguiente')) $('btn-final-siguiente').disabled = capituloActual >= caps.length - 1;
    const esUltimo = cap.id === 'tu';
    const est = $('final-estadisticas');
    if (est) est.classList.toggle('oculta', !esUltimo);
    const vel = (typeof ConfigMundo !== 'undefined' && ConfigMundo.finales && ConfigMundo.finales.velocidadEscritura) || 95;
    escribirEn($('final-texto'), cap.texto, null, vel);
  }

  function mostrarFinal(cronica) {
    cronicaActual = cronica;
    capituloActual = 0;
    $('final-titulo').textContent = cronica.nombreFinal || 'Crónica final';
    $('final-subtitulo').textContent = `${cronica.nombreJugador}, ${cronica.especie.toLowerCase()} · ${cronica.tituloNombre} · Día ${cronica.dia} de ${cronica.diasTotales}`;

    const nav = $('final-capitulos');
    nav.innerHTML = '';
    cronica.capitulos.forEach((c, i) => {
      const b = el('button', 'final-capitulo-btn' + (i === 0 ? ' activa' : ''), c.titulo);
      b.type = 'button';
      b.addEventListener('click', () => cambiarCapituloFinal(i));
      nav.appendChild(b);
    });

    pintarEstadisticasFinal(cronica.estadisticas);
    $('pantalla-final').classList.remove('oculta');
    cambiarCapituloFinal(0);
    $('btn-final-siguiente').focus();
    return new Promise((res) => { resolverFinal = res; });
  }

  /* =================================================================
   * TECLADO Y CIERRE
   * ================================================================= */
  function alPulsarTecla(e) {
    if (UI.menuAbierto() || UI.panelAbierto()) return;
    const confirmacion = e.key === 'Enter' || e.key === ' ';

    if (transicion && confirmacion) {
      e.preventDefault();
      saltarTransicion();
      return;
    }
    if (!abierto) {
      if (cronicaActual && confirmacion) {
        e.preventDefault();
        if (terminarEscritura()) return;
        if (capituloActual < cronicaActual.capitulos.length - 1) cambiarCapituloFinal(capituloActual + 1);
      }
      return;
    }

    if (confirmacion) {
      // Si hay un botón enfocado, el navegador ya lo pulsa: no duplicar
      if (e.target instanceof Element && e.target.closest('#dialogo button')) return;
      e.preventDefault();
      if (avanzarLectura()) return;
      if (modo === 'continuar') cerrar(true);
      return;
    }
    if (modo === 'eleccion' && !escritura && /^[1-9]$/.test(e.key)) {
      const b = $('dialogo-opciones').querySelector(`button[data-tecla="${e.key}"]`);
      if (b) { e.preventDefault(); b.click(); }
    }
  }

  /** Cierra todas las ventanas y resuelve con null lo pendiente (al salir de la partida). */
  function cerrarTodo() {
    cerrar(null);
    saltarTransicion(true);
    cronicaActual = null;
    $('pantalla-final').classList.add('oculta');
    if (resolverFinal) { const r = resolverFinal; resolverFinal = null; r(null); }
  }

  return {
    iniciar,
    mostrarEvento,
    mostrarResultado,
    mostrarMensaje,
    cerrarVentana: () => cerrar(true),   // cierra la ventana sin esperar a "Continuar"
    /** Esconde la ventana un momento (mientras se ve el resultado de una escena). */
    ocultar() {
      if (resolver) return;
      cancelarEscritura();
      lectura = null;
      $('dialogo').classList.add('oculta');
      abierto = false;
    },
    /** ¿Está abierta como barra (con la escena viva detrás)? */
    get barra() { return abierto && enBarra; },
    transicionDia,
    transicionTexto,
    mostrarFinal,
    cerrarTodo,
    get abierto() { return abierto || !!transicion || !!resolverFinal; },
  };
})();
