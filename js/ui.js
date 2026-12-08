'use strict';
/* =====================================================================
 * ui.js — Menús y pantallas: perfiles, creación de personaje, HUD
 * (día, momento y panel de estado), diario (tecla J), menú de pausa,
 * confirmaciones, avisos y fondo animado de los menús.
 *
 * Las ventanas de eventos y la transición de día están en dialog.js.
 *
 * La UI no conoce la lógica del juego: avisa a main.js mediante las
 * "acciones" (callbacks) que recibe en UI.iniciar().
 * ===================================================================== */

const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const ORDEN_VISTA = ['abajo', 'derecha', 'arriba', 'izquierda'];

  let acciones = {};
  let pantalla = null;
  let resolverConfirmacion = null;
  let temporizadorAviso = null;

  // Estado del formulario de creación
  const creacion = { especie: 'zorro', color: '#b8463c', tiempo: 0, giro: 0 };

  // Estado del fondo animado
  const fondo = { g: null, capa: null, estrellas: [], luciernagas: [], t: 0 };

  /* ---------- Utilidades DOM ---------- */
  function el(etiqueta, clase, texto) {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function formatearFecha(ms) {
    if (!ms) return '—';
    return new Date(ms).toLocaleString('es-ES', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  }

  /** Dibuja un retrato (cuerpo entero) centrado en un canvas pequeño. */
  function pintarRetrato(canvas, apariencia) {
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, canvas.width, canvas.height);
    Jugador.dibujarEn(g, apariencia, 'abajo', 0, canvas.width / 2, canvas.height - 1);
  }

  /* =================================================================
   * INICIO
   * ================================================================= */
  function iniciar(callbacks) {
    acciones = callbacks;
    creacion.color = Perfiles.PALETA[0].valor;
    construirEspecies();
    construirPaleta();
    pintarIconosAcceso();
    enlazarEventos();
    iniciarFondo();
    if (!Perfiles.almacenamientoDisponible) $('aviso-almacen').classList.remove('oculta');
  }

  function mostrarPantalla(nombre) {
    pantalla = nombre;
    for (const n of ['titulo', 'perfiles', 'crear', 'intro', 'juego']) {
      $('pantalla-' + n).classList.toggle('oculta', n !== nombre);
    }
    $('fondo').classList.toggle('oculta', nombre === 'juego');
    if (nombre === 'perfiles') renderizarPerfiles();
    if (nombre === 'crear') prepararCreacion();
    if (nombre !== 'juego') {
      cerrarMenuPausa();
      cerrarDiario();
      Minimapa.cerrar();
      PanelInventario.cerrar();
      etiquetaPunto(null);
    }
  }

  /** ¿Hay un panel informativo encima (ayuda, mapa o créditos)? */
  function panelAbierto() {
    return Ayuda.abierta || Minimapa.abierto || Inicio.creditosAbiertos || PanelInventario.abierto;
  }

  function alternarInventario() {
    if (PanelInventario.abierto) { PanelInventario.cerrar(); return; }
    if (pantalla !== 'juego' || Dialogo.abierto || menuAbierto() || Ayuda.abierta || Flujo.ocupado) return;
    Minimapa.cerrar();
    PanelInventario.abrir();
  }

  function alternarAyuda() {
    cerrarDiario();
    Minimapa.cerrar();
    Ayuda.alternar();
  }

  function alternarMapa() {
    if (Minimapa.abierto) { Minimapa.cerrar(); return; }
    if (Dialogo.abierto || menuAbierto() || Ayuda.abierta) return;
    cerrarDiario();
    Minimapa.abrir();
  }

  /** Botón del menú que activa o desactiva las pistas. */
  function rotularPistas() {
    $('btn-pistas').textContent = 'Pistas: ' + (Tutorial.activo() ? 'activadas' : 'desactivadas');
    // Fase 9A: cómo se ven los eventos (completas, reducidas o desactivadas)
    if ($('btn-escenas')) $('btn-escenas').textContent = 'Escenas: ' + EscenasEvento.modo();
    // Fase 9C: calidad de la vida ambiental (completo · medio · mínimo)
    if ($('btn-calidad') && typeof VidaAmbiental !== 'undefined') $('btn-calidad').textContent = 'Ambiente: ' + ({ completo: 'completo', medio: 'medio', minimo: 'mínimo' }[VidaAmbiental.calidad()] || VidaAmbiental.calidad());
  }

  /** Número de noticias sin leer sobre el icono del diario. */
  function marcarDiario(n) {
    const m = $('diario-marca');
    m.textContent = n > 9 ? '9+' : String(n);
    m.classList.toggle('oculta', !n);
  }

  /** Iconos de la barra de accesos (pixel art de 13×13). */
  function pintarIconosAcceso() {
    for (const c of document.querySelectorAll('.acceso canvas')) {
      const g = c.getContext('2d');
      const P = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
      const claro = '#f1e8d0', oro = '#e9b85c', oscuro = '#5b3a22';
      switch (c.dataset.icono) {
        case 'diario':
          P(2, 1, 9, 11, oscuro); P(3, 2, 7, 9, claro); P(2, 1, 2, 11, oro);
          P(5, 4, 4, 1, oscuro); P(5, 6, 4, 1, oscuro); P(5, 8, 3, 1, oscuro);
          break;
        case 'estado':
          P(1, 8, 3, 4, '#7cb257'); P(5, 4, 3, 8, oro); P(9, 1, 3, 11, '#8fd9ff');
          break;
        case 'mapa':
          P(1, 2, 4, 10, claro); P(5, 1, 4, 10, '#cdbf98'); P(9, 2, 3, 10, claro);
          P(2, 8, 2, 1, '#c9553f'); P(4, 7, 2, 1, '#c9553f'); P(6, 6, 2, 1, '#c9553f');
          P(9, 4, 1, 1, '#c9553f'); P(11, 4, 1, 1, '#c9553f'); P(10, 5, 1, 1, '#c9553f');
          P(9, 6, 1, 1, '#c9553f'); P(11, 6, 1, 1, '#c9553f');
          break;
        case 'inventario':
          P(4, 1, 5, 2, oscuro); P(2, 3, 9, 9, oscuro); P(3, 4, 7, 7, '#9a6b3c'); P(3, 4, 7, 3, '#c99a5a'); P(6, 6, 1, 2, oro);
          break;
        case 'ayuda':
          P(4, 1, 5, 2, oro); P(3, 2, 2, 2, oro); P(8, 2, 2, 4, oro);
          P(6, 5, 3, 2, oro); P(5, 6, 2, 3, oro); P(5, 10, 2, 2, oro);
          break;
        default: // menú
          P(2, 2, 9, 2, claro); P(2, 6, 9, 2, claro); P(2, 10, 9, 2, claro);
      }
    }
  }

  function enlazarEventos() {
    // Perfiles
    $('btn-nuevo-perfil').addEventListener('click', () => mostrarPantalla('crear'));
    $('btn-titulo').addEventListener('click', () => mostrarPantalla('titulo'));

    // Accesos del HUD y ayuda
    $('btn-diario-hud').addEventListener('click', () => {
      if (diarioAbierto()) cerrarDiario();
      else if (!panelAbierto() && acciones.alPulsarDiario) acciones.alPulsarDiario();
    });
    $('btn-mapa').addEventListener('click', alternarMapa);
    $('btn-inventario').addEventListener('click', alternarInventario);
    $('btn-ayuda').addEventListener('click', alternarAyuda);
    $('btn-menu-ayuda').addEventListener('click', () => { cerrarMenuPausa(); alternarAyuda(); });
    $('btn-pistas').addEventListener('click', () => {
      Tutorial.fijarActivo(!Tutorial.activo());
      rotularPistas();
    });
    $('btn-escenas').addEventListener('click', () => {
      EscenasEvento.alternarModo();
      rotularPistas();
    });
    if ($('btn-calidad')) $('btn-calidad').addEventListener('click', () => {
      VidaAmbiental.alternarCalidad();
      rotularPistas();
    });
    // Tras usar un acceso se le quita el foco: Espacio no debe volver a pulsarlo
    for (const b of document.querySelectorAll('.acceso')) {
      b.addEventListener('click', () => { if (document.activeElement === b) b.blur(); });
    }

    // Creación
    $('btn-volver').addEventListener('click', () => mostrarPantalla('perfiles'));
    $('btn-crear').addEventListener('click', enviarCreacion);
    $('campo-nombre').addEventListener('input', () => {
      $('vista-nombre').textContent = $('campo-nombre').value.trim() || 'Sin nombre';
      $('crear-error').textContent = '';
    });
    $('campo-nombre').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') enviarCreacion();
    });
    $('vista-personaje').addEventListener('click', () => { creacion.giro++; });

    // Juego
    $('btn-menu').addEventListener('click', () => alternarMenuPausa());
    $('btn-continuar').addEventListener('click', cerrarMenuPausa);
    $('btn-guardar').addEventListener('click', () => acciones.alGuardar && acciones.alGuardar());
    if ($('btn-marcharse')) $('btn-marcharse').addEventListener('click', () => {
      cerrarMenuPausa();
      if (acciones.alMarcharse) acciones.alMarcharse();
    });
    $('btn-salir').addEventListener('click', () => acciones.alGuardarYSalir && acciones.alGuardarYSalir());
    $('btn-descansar').addEventListener('click', () => {
      cerrarMenuPausa();
      if (acciones.alDescansar) acciones.alDescansar();
    });
    $('btn-abrir-diario').addEventListener('click', () => {
      cerrarMenuPausa();
      if (acciones.alPulsarDiario) acciones.alPulsarDiario();
    });
    $('btn-cerrar-diario').addEventListener('click', cerrarDiario);
    $('pestana-diario').addEventListener('click', () => pestanaDiario('diario'));
    $('pestana-noticias').addEventListener('click', () => pestanaDiario('noticias'));
    if ($('pestana-secretos')) $('pestana-secretos').addEventListener('click', () => pestanaDiario('secretos'));
    $('btn-stats').addEventListener('click', alternarPanelStats);

    // Confirmación
    $('confirmar-si').addEventListener('click', () => cerrarConfirmacion(true));
    $('confirmar-no').addEventListener('click', () => cerrarConfirmacion(false));

    // Teclado
    window.addEventListener('keydown', (e) => {
      const escribiendo = e.target instanceof HTMLInputElement;
      const atajo = !escribiendo && !e.repeat && !e.ctrlKey && !e.metaKey && !resolverConfirmacion;
      if (atajo && (e.key === 'h' || e.key === 'H' || e.key === '?')) { alternarAyuda(); return; }
      if (atajo && (e.key === 'm' || e.key === 'M') && pantalla === 'juego') { alternarMapa(); return; }
      if (atajo && (e.key === 'i' || e.key === 'I') && pantalla === 'juego') { alternarInventario(); return; }
      if ((e.key === 'j' || e.key === 'J') && pantalla === 'juego' && !escribiendo && !e.repeat && !panelAbierto()) {
        if (diarioAbierto()) cerrarDiario();
        else if (acciones.alPulsarDiario) acciones.alPulsarDiario();
        return;
      }
      if (e.key !== 'Escape') return;
      if (resolverConfirmacion) cerrarConfirmacion(false);
      else if (Ayuda.abierta) Ayuda.cerrar();
      else if (Inicio.creditosAbiertos) Inicio.cerrarCreditos();
      else if (Minimapa.abierto) Minimapa.cerrar();
      else if (PanelInventario.abierto) PanelInventario.cerrar();
      else if (diarioAbierto()) cerrarDiario();
      else if (pantalla === 'juego') alternarMenuPausa();
      else if (pantalla === 'perfiles') mostrarPantalla('titulo');
      else if (pantalla === 'crear') mostrarPantalla('perfiles');
    });
  }

  /* =================================================================
   * PANTALLA DE PERFILES
   * ================================================================= */
  function renderizarPerfiles() {
    const cont = $('lista-perfiles');
    cont.innerHTML = '';
    const lista = Perfiles.listar();

    if (!lista.length) {
      const vacio = el('div', 'perfiles-vacio');
      vacio.appendChild(el('p', '', 'Aún no hay ninguna historia escrita.'));
      vacio.appendChild(el('p', 'suave', 'Crea un perfil para comenzar tu viaje.'));
      cont.appendChild(vacio);
    }
    for (const p of lista) cont.appendChild(crearTarjeta(p));

    const btn = $('btn-nuevo-perfil');
    const puede = Perfiles.puedeCrear();
    btn.disabled = !puede;
    btn.title = puede ? '' : `Máximo ${Perfiles.MAX_PERFILES} perfiles`;
  }

  function crearTarjeta(p) {
    const esp = Perfiles.obtenerEspecie(p.especie);
    const tarjeta = el('div', 'tarjeta-perfil');
    tarjeta.tabIndex = 0;
    tarjeta.setAttribute('role', 'button');
    tarjeta.setAttribute('aria-label', `Jugar como ${p.nombre}`);
    tarjeta.style.setProperty('--color-perfil', p.color);

    const retrato = el('canvas', 'retrato');
    retrato.width = 22;
    retrato.height = 30;
    pintarRetrato(retrato, p);

    const info = el('div', 'tarjeta-info');
    info.appendChild(el('span', 'tarjeta-nombre', p.nombre));
    const progreso = p.terminada ? 'Viaje terminado' : `Día ${p.dia || 1} / ${Perfiles.DIAS_TOTALES}`;
    info.appendChild(el('span', 'tarjeta-detalle', `${esp.nombre} · ${progreso}`));
    const finales = Array.isArray(p.finales) ? p.finales : [];
    if (finales.length) {
      const ult = p.ultimoFinal || finales[finales.length - 1];
      info.appendChild(el('span', 'tarjeta-finales',
        `Finales: ${finales.length} · ${ult.tituloNombre} («${ult.nombreFinal}»)`));
    }
    info.appendChild(el('span', 'tarjeta-fecha', 'Última vez: ' + formatearFecha(p.actualizado)));

    const borrar = el('button', 'tarjeta-borrar', '✕');
    borrar.type = 'button';
    borrar.title = 'Borrar perfil';
    borrar.setAttribute('aria-label', `Borrar el perfil ${p.nombre}`);
    borrar.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ok = await confirmar(
        `¿Borrar el perfil «${p.nombre}»? Su partida se perderá para siempre.`, 'Borrar');
      if (ok) {
        Perfiles.borrar(p.id);
        renderizarPerfiles();
      }
    });

    const elegir = () => acciones.alElegirPerfil(p.id);
    tarjeta.addEventListener('click', elegir);
    tarjeta.addEventListener('keydown', (e) => {
      if (e.target === tarjeta && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); elegir(); }
    });

    tarjeta.append(retrato, info, borrar);
    return tarjeta;
  }

  /* =================================================================
   * PANTALLA DE CREACIÓN DE PERSONAJE
   * ================================================================= */
  function construirEspecies() {
    const cont = $('lista-especies');
    for (const esp of Perfiles.ESPECIES) {
      const b = el('button', 'especie-opcion');
      b.type = 'button';
      b.dataset.especie = esp.id;
      b.setAttribute('role', 'radio');
      const lz = el('canvas');
      lz.width = 22;
      lz.height = 30;
      b.append(lz, el('span', '', esp.nombre));
      b.addEventListener('click', () => { creacion.especie = esp.id; actualizarSeleccion(); });
      cont.appendChild(b);
    }
  }

  function construirPaleta() {
    const cont = $('paleta-colores');
    for (const c of Perfiles.PALETA) {
      const b = el('button', 'color-opcion');
      b.type = 'button';
      b.dataset.color = c.valor;
      b.title = c.nombre;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', c.nombre);
      b.style.background = c.valor;
      b.addEventListener('click', () => { creacion.color = c.valor; actualizarSeleccion(); });
      cont.appendChild(b);
    }
  }

  function prepararCreacion() {
    creacion.especie = Perfiles.ESPECIES[0].id;
    creacion.color = Perfiles.PALETA[0].valor;
    creacion.tiempo = 0;
    creacion.giro = 0;
    $('campo-nombre').value = '';
    $('vista-nombre').textContent = 'Sin nombre';
    $('crear-error').textContent = '';
    actualizarSeleccion();
    setTimeout(() => $('campo-nombre').focus(), 50);
  }

  /** Marca la especie y el color elegidos y repinta los iconos. */
  function actualizarSeleccion() {
    for (const b of document.querySelectorAll('.especie-opcion')) {
      const activa = b.dataset.especie === creacion.especie;
      b.classList.toggle('seleccionada', activa);
      b.setAttribute('aria-checked', activa);
      pintarRetrato(b.querySelector('canvas'), { especie: b.dataset.especie, color: creacion.color });
    }
    for (const b of document.querySelectorAll('.color-opcion')) {
      const activo = b.dataset.color === creacion.color;
      b.classList.toggle('seleccionado', activo);
      b.setAttribute('aria-checked', activo);
    }
    const esp = Perfiles.obtenerEspecie(creacion.especie);
    $('vista-especie').textContent = esp.nombre;
    $('vista-descripcion').textContent = esp.descripcion;
  }

  function enviarCreacion() {
    const nombre = $('campo-nombre').value.trim();
    if (!nombre) {
      $('crear-error').textContent = 'Escribe un nombre para tu personaje.';
      $('campo-nombre').focus();
      return;
    }
    try {
      acciones.alCrearPerfil({ nombre, especie: creacion.especie, color: creacion.color });
    } catch (err) {
      $('crear-error').textContent = err.message;
    }
  }

  /** Vista previa animada: camina en el sitio y va girando. */
  function dibujarVistaPrevia(dt) {
    creacion.tiempo += dt;
    const lz = $('vista-personaje');
    const g = lz.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, lz.width, lz.height);

    const cx = lz.width / 2, suelo = 40;
    // Pequeña isla de hierba
    Util.elipsePixel(g, cx, suelo + 1, 19, 5, '#2f5a2b');
    Util.elipsePixel(g, cx, suelo, 18, 4, '#4a843c');
    Util.elipsePixel(g, cx - 2, suelo - 1, 12, 2, '#5c9a48');
    Util.elipsePixel(g, cx, suelo, 6, 1, 'rgba(10, 20, 15, 0.35)');

    const dir = ORDEN_VISTA[(Math.floor(creacion.tiempo / 2.2) + creacion.giro) % 4];
    const frame = Math.floor(creacion.tiempo * 7) % 4;
    Jugador.dibujarEn(g, { especie: creacion.especie, color: creacion.color }, dir, frame, cx, suelo);

    // Destellos alrededor
    for (let k = 0; k < 5; k++) {
      const a = creacion.tiempo * 0.6 + k * 1.26;
      const brillo = 0.5 + 0.5 * Math.sin(creacion.tiempo * 3 + k * 2);
      g.fillStyle = `rgba(255, 236, 170, ${(brillo * 0.8).toFixed(2)})`;
      g.fillRect(Math.round(cx + Math.cos(a) * 22), Math.round(22 + Math.sin(a) * 12), 1, 1);
    }
  }

  /* =================================================================
   * HUD Y MENÚ DE PAUSA
   * ================================================================= */
  function prepararHUD(perfil, partida) {
    $('hud-nombre').textContent = perfil.nombre;
    $('hud-especie').textContent = Perfiles.obtenerEspecie(perfil.especie).nombre;
    $('hud-dia-texto').textContent = `Día ${partida.dia} / ${partida.diasTotales}`;
    cerrarDiario();

    // Retrato: recorte de la cabeza del fotograma de frente
    const c = $('hud-retrato');
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(Jugador.obtenerFrame(perfil, 'abajo', 0), 0, 1, 18, 16, 0, 0, 18, 16);
    cerrarMenuPausa();
  }

  function menuAbierto() {
    return !$('menu-pausa').classList.contains('oculta');
  }

  function alternarMenuPausa() {
    if (menuAbierto()) cerrarMenuPausa();
    else {
      Minimapa.cerrar();
      rotularPistas();
      $('menu-pausa').classList.remove('oculta');
      $('btn-continuar').focus();
    }
  }

  function cerrarMenuPausa() {
    $('menu-pausa').classList.add('oculta');
  }

  /* =================================================================
   * HUD DEL TIEMPO Y PANEL DE ESTADO (stats)
   * ================================================================= */

  /**
   * Refresca día, momento y panel de estado.
   * @param {object} v datos de Estado.vistaHUD()
   */
  function actualizarJuego(v) {
    $('hud-dia-texto').textContent = `Día ${v.dia} / ${v.diasTotales}`;
    $('hud-momento').textContent = v.momentoNombre;
    $('hud-dia').dataset.momento = v.momentoId;
    $('hud-dia').title = `Día ${v.dia} de ${v.diasTotales}, ${v.momentoNombre.toLowerCase()}. Cada día tiene mañana, tarde y noche.`;
    pintarIconoMomento($('hud-momento-icono'), v.momentoId);

    // Barras de stats (de -100 a 100, centradas)
    const cont = $('stats-lista');
    cont.innerHTML = '';
    for (const s of v.stats) {
      const fila = el('div', 'stat-fila');
      fila.title = `${s.nombreLargo}: ${s.valor}`;
      const barra = el('span', 'stat-barra');
      const relleno = el('span', 'stat-relleno ' + (s.valor >= 0 ? 'positivo' : 'negativo'));
      relleno.style.width = (Math.min(100, Math.abs(s.valor)) / 2) + '%';
      barra.appendChild(relleno);
      fila.append(el('span', 'stat-nombre', s.nombre), barra, el('span', 'stat-valor', String(s.valor)));
      cont.appendChild(fila);
    }
    $('stats-contadores').textContent = v.contadores.map((c) => `${c.nombre}: ${c.valor}`).join(' · ');
    $('stats-origen').textContent = 'Origen: ' + v.origen;
    $('stats-ventaja').textContent = v.ventaja;
  }

  function alternarPanelStats() {
    const panel = $('panel-stats');
    const abrir = panel.classList.contains('oculta');
    panel.classList.toggle('oculta', !abrir);
    $('btn-stats').setAttribute('aria-expanded', abrir);
  }

  /** Icono de 11×11 píxeles: sol pálido, sol de tarde o luna. */
  function pintarIconoMomento(canvas, momento) {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    const P = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    if (momento === 'noche') {
      Util.elipsePixel(g, 5, 5, 4, 4, '#efe6c4');
      g.globalCompositeOperation = 'destination-out'; // recorta la luna creciente
      Util.elipsePixel(g, 7, 4, 3, 3, '#000');
      g.globalCompositeOperation = 'source-over';
      P(9, 8, 1, 1, '#fff6c8'); P(1, 1, 1, 1, '#c9c3ff');
    } else if (momento === 'tarde') {
      Util.elipsePixel(g, 5, 7, 4, 4, '#f29a4a');
      Util.elipsePixel(g, 5, 7, 2, 2, '#ffd07a');
      g.clearRect(0, 8, 11, 3);
      P(0, 8, 11, 1, '#c05a3a');
      P(1, 10, 3, 1, '#c05a3a'); P(6, 10, 4, 1, '#c05a3a');
    } else {
      Util.elipsePixel(g, 5, 5, 3, 3, '#ffe9a0');
      P(5, 0, 1, 1, '#ffe9a0'); P(5, 10, 1, 1, '#ffe9a0');
      P(0, 5, 1, 1, '#ffe9a0'); P(10, 5, 1, 1, '#ffe9a0');
      P(1, 1, 1, 1, '#fff6d0'); P(9, 1, 1, 1, '#fff6d0'); P(1, 9, 1, 1, '#fff6d0'); P(9, 9, 1, 1, '#fff6d0');
      P(4, 4, 1, 1, '#ffffff');
    }
  }

  /** Etiqueta flotante con el nombre de un punto de interés (o null para ocultarla). */
  function etiquetaPunto(info) {
    const e = $('etiqueta-punto');
    if (!info) { e.classList.add('oculta'); return; }
    e.textContent = info.texto;
    e.style.left = info.x + 'px';
    e.style.top = info.y + 'px';
    e.classList.remove('oculta');
  }

  /* =================================================================
   * DIARIO (tecla J)
   * ================================================================= */
  function diarioAbierto() {
    return !$('panel-diario').classList.contains('oculta');
  }

  function cerrarDiario() {
    $('panel-diario').classList.add('oculta');
  }

  /** Muestra una de las pestañas del diario: 'diario', 'noticias' o 'secretos'. */
  function pestanaDiario(cual) {
    const noticias = cual === 'noticias';
    const secretos = cual === 'secretos';
    const diario = !noticias && !secretos;
    $('pestana-diario').classList.toggle('activa', diario);
    $('pestana-noticias').classList.toggle('activa', noticias);
    if ($('pestana-secretos')) $('pestana-secretos').classList.toggle('activa', secretos);
    $('diario-lista').classList.toggle('oculta', !diario);
    $('noticias-lista').classList.toggle('oculta', !noticias);
    if ($('secretos-lista')) $('secretos-lista').classList.toggle('oculta', !secretos);
    const cont = $(secretos ? 'secretos-lista' : noticias ? 'noticias-lista' : 'diario-lista');
    if (cont) cont.scrollTop = diario ? cont.scrollHeight : 0;
  }

  function pintarSecretos() {
    const cont = $('secretos-lista');
    if (!cont) return;
    cont.innerHTML = '';
    if (typeof Conocimiento === 'undefined') return;
    const lista = Conocimiento.listaDescubiertas();
    $('pestana-secretos').textContent = `Secretos (${lista.length}/${DatosConocimiento.PIEZAS.length})`;
    if (!lista.length) {
      cont.appendChild(el('p', 'diario-vacio', 'Aún no has descubierto ningún secreto sobre el despertar del bosque. Habla con los sabios, explora las ruinas y escucha al claro.'));
      return;
    }
    for (const s of lista) {
      const item = el('div', 'diario-entrada entrada-historia');
      const cab = el('div', 'diario-cabecera');
      cab.append(el('span', 'diario-momento', `Día ${s.dia}`), el('span', 'diario-titulo', s.titulo));
      item.appendChild(cab);
      item.appendChild(el('p', 'diario-texto', s.texto));
      const pie = s.contradiccionDescubierta
        ? `Fuente: ${s.fuenteReal} · Contradice a otra pieza descubierta.`
        : `Fuente: ${s.fuenteReal}`;
      item.appendChild(el('p', 'diario-texto', pie));
      cont.appendChild(item);
    }
  }

  /**
   * Noticias del día (fase 3B): lo que ha llegado a oídos del jugador, de
   * lo más reciente a lo más antiguo, con su fiabilidad y de dónde viene.
   * @param {Array} noticias Vida.vistaNoticias()
   */
  function pintarNoticias(noticias) {
    const cont = $('noticias-lista');
    cont.innerHTML = '';
    if (!noticias.length) {
      cont.appendChild(el('p', 'diario-vacio', 'Todavía no te ha llegado ninguna noticia. Habla con la gente, pasea… el bosque acaba contándolo todo.'));
      return 0;
    }
    let dia = null, nuevas = 0;
    for (const n of noticias) {
      if (n.dia !== dia) {
        dia = n.dia;
        cont.appendChild(el('h3', 'diario-dia', `Día ${dia}`));
      }
      if (n.nueva) nuevas++;
      const item = el('div', 'diario-entrada entrada-noticia fiabilidad-' + n.etiqueta.replace(/[^a-z]/g, '') + (n.nueva ? ' noticia-nueva' : ''));
      const cab = el('div', 'diario-cabecera');
      const sello = el('span', 'noticia-fiabilidad', `${n.etiqueta} · ${Math.round(n.fiabilidad * 100)} %`);
      sello.title = 'Fiabilidad: cuánto puedes creerte esta noticia';
      cab.append(el('span', 'diario-momento', Estado.nombreMomento(n.momento)), el('span', 'noticia-fuente', n.fuente), sello);
      item.appendChild(cab);
      item.appendChild(el('p', 'diario-texto', n.texto));
      cont.appendChild(item);
    }
    return nuevas;
  }

  /** Abre el diario con el historial dado (o lo cierra si ya estaba abierto). */
  function alternarDiario(historial, noticias = []) {
    if (diarioAbierto()) { cerrarDiario(); return; }
    const nuevas = pintarNoticias(noticias);
    pintarSecretos();
    $('pestana-noticias').textContent = nuevas ? `Noticias del día (${nuevas})` : 'Noticias del día';
    const cont = $('diario-lista');
    cont.innerHTML = '';
    if (!historial.length) cont.appendChild(el('p', 'diario-vacio', 'Aún no has escrito nada en tu diario.'));

    let dia = null;
    for (const e of historial) {
      if (e.dia !== dia) {
        dia = e.dia;
        cont.appendChild(el('h3', 'diario-dia', `Día ${dia}`));
      }
      const item = el('div', 'diario-entrada entrada-' + e.tipo);
      const cab = el('div', 'diario-cabecera');
      cab.append(el('span', 'diario-momento', Estado.nombreMomento(e.momento)), el('span', 'diario-titulo', e.titulo));
      item.appendChild(cab);
      if (e.texto) item.appendChild(el('p', 'diario-texto', e.texto));
      cont.appendChild(item);
    }
    $('panel-diario').classList.remove('oculta');
    pestanaDiario(nuevas ? 'noticias' : 'diario'); // si hay noticias nuevas, se abren ellas
    $('btn-cerrar-diario').focus();
  }

  /* =================================================================
   * CONFIRMACIÓN, CARGA Y AVISOS
   * ================================================================= */

  /** Muestra una pregunta y resuelve la promesa con true/false. */
  function confirmar(texto, textoSi = 'Aceptar') {
    $('confirmar-texto').textContent = texto;
    $('confirmar-si').textContent = textoSi;
    $('modal-confirmar').classList.remove('oculta');
    $('confirmar-no').focus();
    return new Promise((resolver) => { resolverConfirmacion = resolver; });
  }

  function cerrarConfirmacion(valor) {
    $('modal-confirmar').classList.add('oculta');
    if (resolverConfirmacion) {
      const r = resolverConfirmacion;
      resolverConfirmacion = null;
      r(valor);
    }
  }

  function mostrarCarga(visible, texto) {
    if (texto) $('carga-texto').textContent = texto;
    $('pantalla-carga').classList.toggle('oculta', !visible);
  }

  /** Aviso flotante breve. "discreto" se usa para el autoguardado. */
  function mostrarAviso(texto, discreto = false) {
    const a = $('aviso');
    a.textContent = texto;
    a.classList.toggle('discreto', discreto);
    a.classList.add('visible');
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => a.classList.remove('visible'), discreto ? 1100 : 1800);
  }

  /* =================================================================
   * FONDO ANIMADO DE LOS MENÚS (pixel art de atardecer)
   * ================================================================= */
  function iniciarFondo() {
    const c = $('fondo');
    c.width = 240;
    c.height = 135;
    fondo.g = c.getContext('2d');
    fondo.g.imageSmoothingEnabled = false;
    fondo.capa = crearCapaFondo(c.width, c.height);

    const rng = Util.crearRNG(4321);
    for (let k = 0; k < 50; k++) {
      fondo.estrellas.push({ x: Math.floor(rng() * c.width), y: Math.floor(rng() * 55), fase: rng() * Util.TAU });
    }
    for (let k = 0; k < 22; k++) {
      fondo.luciernagas.push({
        x: rng() * c.width, y: 80 + rng() * 55,
        vx: (rng() - 0.5) * 6, vy: (rng() - 0.5) * 3, fase: rng() * Util.TAU,
      });
    }
  }

  function crearCapaFondo(W, H) {
    const lz = Util.crearLienzo(W, H);
    const g = lz.getContext('2d');
    const rng = Util.crearRNG(8);

    // Cielo en bandas con tramado entre ellas
    const bandas = ['#121a2e', '#17213a', '#1e2944', '#27304d', '#343552', '#463a56', '#5e4357', '#7c4e55', '#a35f52', '#c9784f'];
    const altoBanda = Math.ceil(100 / bandas.length);
    bandas.forEach((col, i) => {
      g.fillStyle = col;
      g.fillRect(0, i * altoBanda, W, altoBanda);
      if (i > 0) {
        for (let x = 0; x < W; x += 2) g.fillRect(x + (i % 2), i * altoBanda - 1, 1, 1);
      }
    });
    g.fillStyle = bandas[bandas.length - 1];
    g.fillRect(0, bandas.length * altoBanda, W, H);

    // Luna
    Util.elipsePixel(g, 188, 26, 9, 9, '#3b3c5a');
    Util.elipsePixel(g, 188, 26, 8, 8, '#f3e9c8');
    g.fillStyle = '#ddd0a8';
    g.fillRect(184, 23, 2, 2); g.fillRect(190, 29, 3, 2); g.fillRect(191, 21, 1, 1);

    // Colinas en capas con siluetas de pinos
    const ruido = Util.crearRuido(7);
    const capas = [
      { base: 88, amp: 16, color: '#2b2d48', f: 0.02, pinos: 0 },
      { base: 102, amp: 12, color: '#1d2135', f: 0.035, pinos: 0.1 },
      { base: 118, amp: 9, color: '#0f141f', f: 0.05, pinos: 0.18 },
    ];
    capas.forEach((c, n) => {
      g.fillStyle = c.color;
      for (let x = 0; x < W; x++) {
        const h = Math.round(c.base - ruido(x * c.f, n * 10) * c.amp);
        g.fillRect(x, h, 1, H - h);
        if (rng() < c.pinos) {
          const alto = 6 + Math.floor(rng() * 10);
          for (let r = 0; r < alto; r++) {
            const hw = Math.floor((r / alto) * (alto / 3));
            g.fillRect(x - hw, h - alto + r, hw * 2 + 1, 1);
          }
        }
      }
    });

    // Pinos grandes a los lados: enmarcan el título y los menús
    const pinoCerca = (x, base, alto) => {
      g.fillStyle = '#080d12';
      for (let r = 0; r < alto; r++) {
        const hw = Math.floor((r % 12 + r * 0.6) * 0.34);
        g.fillRect(x - hw, base - alto + r, hw * 2 + 1, 1);
      }
      g.fillRect(x - 1, base, 3, H - base);
    };
    for (const [x, base, alto] of [[8, 128, 78], [27, 134, 52], [214, 132, 60], [234, 128, 84]]) pinoCerca(x, base, alto);

    // Neblina sobre el valle
    g.fillStyle = 'rgba(200, 170, 190, 0.08)';
    g.fillRect(0, 96, W, 6);
    g.fillRect(0, 108, W, 3);
    return lz;
  }

  function dibujarFondo(dt) {
    const g = fondo.g;
    if (!g) return;
    fondo.t += dt;
    const W = g.canvas.width, H = g.canvas.height;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(fondo.capa, 0, 0);

    for (const e of fondo.estrellas) {
      const a = 0.3 + 0.7 * Math.abs(Math.sin(fondo.t * 0.8 + e.fase));
      g.fillStyle = `rgba(232, 228, 255, ${a.toFixed(2)})`;
      g.fillRect(e.x, e.y, 1, 1);
    }

    g.globalCompositeOperation = 'lighter';
    for (const l of fondo.luciernagas) {
      l.x += (l.vx + Math.sin(fondo.t + l.fase) * 3) * dt;
      l.y += (l.vy + Math.cos(fondo.t * 0.7 + l.fase) * 2) * dt;
      if (l.x < -4) l.x = W + 4; else if (l.x > W + 4) l.x = -4;
      if (l.y < 70) l.y = H; else if (l.y > H + 4) l.y = 72;
      const a = Math.max(0, Math.sin(fondo.t * 1.4 + l.fase));
      const x = Math.round(l.x), y = Math.round(l.y);
      // Halo en cruz (más suave que un cuadrado) y núcleo brillante
      g.fillStyle = `rgba(255, 214, 100, ${(a * 0.18).toFixed(2)})`;
      g.fillRect(x - 1, y, 3, 1);
      g.fillRect(x, y - 1, 1, 3);
      g.fillStyle = `rgba(255, 248, 190, ${a.toFixed(2)})`;
      g.fillRect(x, y, 1, 1);
    }
    g.globalCompositeOperation = 'source-over';
  }

  /** Se llama en cada fotograma desde el bucle principal. */
  function actualizar(dt) {
    if (pantalla !== 'juego') dibujarFondo(dt);
    if (pantalla === 'crear') dibujarVistaPrevia(dt);
  }

  return {
    iniciar,
    mostrarPantalla,
    prepararHUD,
    menuAbierto,
    alternarMenuPausa,
    cerrarMenuPausa,
    actualizarJuego,
    etiquetaPunto,
    alternarDiario,
    cerrarDiario,
    diarioAbierto,
    confirmar,
    mostrarCarga,
    mostrarAviso,
    actualizar,
    panelAbierto,
    marcarDiario,
    get pantalla() { return pantalla; },
  };
})();
