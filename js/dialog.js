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

  function el(etiqueta, clase, texto) {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function iniciar() {
    $('dialogo-texto').addEventListener('click', terminarEscritura);
    $('dialogo').addEventListener('click', (e) => { if (e.target === $('dialogo')) terminarEscritura(); });
    $('transicion').addEventListener('click', saltarTransicion);
    $('btn-final-salir').addEventListener('click', () => {
      $('pantalla-final').classList.add('oculta');
      const r = resolverFinal;
      resolverFinal = null;
      if (r) r(true);
    });
    window.addEventListener('keydown', alPulsarTecla);
  }

  /* =================================================================
   * EFECTO DE ESCRITURA
   * ================================================================= */
  function escribir(texto, alTerminar) {
    cancelarEscritura();
    const elem = $('dialogo-texto');
    elem.textContent = '';
    let inicio = null;
    escritura = { elem, texto, alTerminar, id: 0 };
    const paso = (ahora) => {
      if (inicio === null) inicio = ahora;
      const n = Math.min(texto.length, Math.floor(((ahora - inicio) / 1000) * LETRAS_POR_SEGUNDO));
      elem.textContent = texto.slice(0, n);
      if (n >= texto.length) { terminarEscritura(); return; }
      escritura.id = requestAnimationFrame(paso);
    };
    escritura.id = requestAnimationFrame(paso);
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
  function prepararVentana({ titulo, tipoNombre, tipoColor }) {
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
  function mostrarEvento(vista) {
    resolverPendiente(null);
    prepararVentana(vista);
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
  function mostrarResultado(res) {
    resolverPendiente(null);
    prepararVentana(res);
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
    saltarTransicion(true);
    const capa = $('transicion');
    $('transicion-titulo').textContent = `Día ${dia}`;
    const restantes = diasTotales - dia;
    $('transicion-sub').textContent = restantes === 0
      ? 'El último día'
      : `${momentoNombre} · ${restantes} ${restantes === 1 ? 'día' : 'días'} por delante`;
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
   * PANTALLA FINAL (provisional: muestra el estado)
   * ================================================================= */
  function mostrarFinal(r) {
    const cont = $('final-contenido');
    cont.innerHTML = '';
    cont.appendChild(el('p', 'final-quien', `${r.nombre}, ${r.especie.toLowerCase()} · ${r.dia} de ${r.diasTotales} días`));
    cont.appendChild(el('p', 'final-rol',
      `Tu origen: ${r.rol}` + (r.rolRevelado ? '' : ' (nunca llegaste a descubrirlo)')));

    const seccion = (titulo, filas) => {
      cont.appendChild(el('h3', 'final-seccion', titulo));
      const dl = el('dl', 'final-lista');
      if (!filas.length) dl.appendChild(el('dd', 'final-vacio', '—'));
      for (const f of filas) {
        dl.appendChild(el('dt', '', f.nombre));
        dl.appendChild(el('dd', '', String(f.valor)));
      }
      cont.appendChild(dl);
    };
    seccion('Estadísticas', r.stats);
    seccion('Habitantes', r.habitantes || []);
    seccion('El bosque', r.mundo || []);
    seccion('Relaciones', r.relaciones);
    seccion('Marcas (flags)', r.flags);
    seccion('Otros datos', [
      { nombre: 'Eventos vividos', valor: r.eventosVividos },
      { nombre: 'Semilla de la partida', valor: r.semilla },
    ]);

    $('pantalla-final').classList.remove('oculta');
    $('btn-final-salir').focus();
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
    if (!abierto) return;

    if (confirmacion) {
      // Si hay un botón enfocado, el navegador ya lo pulsa: no duplicar
      if (e.target instanceof Element && e.target.closest('#dialogo button')) return;
      e.preventDefault();
      if (terminarEscritura()) return;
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
    $('pantalla-final').classList.add('oculta');
    if (resolverFinal) { const r = resolverFinal; resolverFinal = null; r(null); }
  }

  return {
    iniciar,
    mostrarEvento,
    mostrarResultado,
    mostrarMensaje,
    cerrarVentana: () => cerrar(true),   // cierra la ventana sin esperar a "Continuar"
    transicionDia,
    mostrarFinal,
    cerrarTodo,
    get abierto() { return abierto || !!transicion || !!resolverFinal; },
  };
})();
