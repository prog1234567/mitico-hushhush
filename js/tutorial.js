'use strict';
/* =====================================================================
 * tutorial.js — Pistas de la primera partida: una a una, sin bloquear el
 * juego, con una flecha hacia aquello de lo que hablan.
 *
 * Se cierran con un clic o con una tecla (el clic o la tecla siguen
 * funcionando en el juego). Cada pista sale una vez por perfil
 * (partida.interfaz.tutorial) y pueden desactivarse en el menú.
 * Mientras hay una ventana abierta, la pista se esconde y vuelve luego.
 * ===================================================================== */

const Tutorial = (() => {
  const $ = (id) => document.getElementById(id);
  const PAUSA = 1.5;          // s entre pistas
  const MINIMO_MS = 900;      // un clic antes de esto no la cierra (evita cierres sin leer)

  /* objetivo(): punto de la pantalla al que señala la flecha, o null */
  const PISTAS = [
    {
      id: 'moverse', texto: 'Haz click en el mapa para moverte.',
      objetivo: () => enPantalla(Jugador.x + 60, Jugador.y),
    },
    {
      id: 'cristales', texto: 'Los cristales brillantes son puntos de interés: ve a ellos para que ocurra algo.',
      objetivo: () => masCercano(PuntosInteres.lista.map((p) => ({ x: p.x, y: p.y - 24 }))),
    },
    {
      id: 'animales', texto: 'Los animales del mapa tienen vida propia: acércate y habla con ellos.',
      objetivo: () => masCercano(Mente.IDS
        .filter((id) => Mente.estado(id).estado === 'vivo')
        .map((id) => Habitantes.dondeEsta(id))
        .map((p) => ({ x: p.x, y: p.y - 28 }))),
    },
    {
      id: 'tiempo', texto: 'El tiempo pasa: mañana, tarde y noche. Tienes 30 días.',
      objetivo: () => deElemento('hud-dia'),
    },
    {
      id: 'diario', texto: 'J abre el diario, y el panel de estado muestra tus valores.',
      objetivo: () => deElemento('hud-accesos'),
    },
  ];

  let acciones = {};          // { bloqueado(), guardar() }
  let actual = null;          // pista en pantalla
  let mostradaEn = 0;
  let espera = PAUSA;

  const datos = () => (Estado.partida ? Estado.partida.interfaz.tutorial : null);

  /* ---------- Dónde señalar ---------- */
  function enPantalla(x, y) {
    const p = Mundo.mundoAPantalla(x, y);
    const dentro = p.x > 20 && p.y > 90 && p.x < window.innerWidth - 20 && p.y < window.innerHeight - 20;
    return dentro ? p : null;
  }

  /** El más cercano al jugador de los que se ven; si no se ve ninguno, el minimapa. */
  function masCercano(lista) {
    const orden = lista.slice().sort((a, b) =>
      Math.hypot(a.x - Jugador.x, a.y - Jugador.y) - Math.hypot(b.x - Jugador.x, b.y - Jugador.y));
    for (const o of orden) {
      const p = enPantalla(o.x, o.y);
      if (p) return p;
    }
    return deElemento('minimapa');
  }

  function deElemento(id) {
    const r = $(id).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.bottom + 4, abajo: true };
  }

  /* ---------- Colocación ---------- */
  function colocar() {
    const caja = $('pista'), obj = actual.objetivo();
    const flecha = $('pista-flecha');
    const W = window.innerWidth, H = window.innerHeight;
    const ancho = caja.offsetWidth, alto = caja.offsetHeight;
    if (!obj) {
      caja.style.left = (W - ancho) / 2 + 'px';
      caja.style.top = H - alto - 60 + 'px';
      flecha.classList.add('oculta');
      return;
    }
    // Debajo del objetivo si es del HUD o está muy arriba; si no, encima
    const debajo = obj.abajo ? obj.y + alto + 20 < H : obj.y - alto - 20 < 0;
    const x = Util.limitar(obj.x - ancho / 2, 8, W - ancho - 8);
    const y = Util.limitar(debajo ? obj.y + 14 : obj.y - alto - 14, 8, H - alto - 8);
    caja.style.left = x + 'px';
    caja.style.top = y + 'px';
    flecha.classList.remove('oculta');
    flecha.classList.toggle('arriba', debajo);
    flecha.style.left = Util.limitar(obj.x - x, 14, ancho - 14) + 'px';
  }

  function esconder() { $('pista').classList.add('oculta'); }

  /** Da por leída la pista actual. */
  function cerrar() {
    const d = datos();
    if (!actual || !d) return;
    d.vistas[actual.id] = true;
    actual = null;
    espera = PAUSA;
    esconder();
    if (acciones.guardar) acciones.guardar();
  }

  function alInteractuar(e) {
    if (!actual || e.repeat || $('pista').classList.contains('oculta')) return;
    const sobreLaPista = e.target instanceof Node && $('pista').contains(e.target);
    if (!sobreLaPista && performance.now() - mostradaEn < MINIMO_MS) return;
    cerrar();
  }

  function iniciar(callbacks) {
    acciones = callbacks;
    window.addEventListener('pointerdown', alInteractuar, true);
    window.addEventListener('keydown', alInteractuar, true);
  }

  function preparar() {
    actual = null;
    espera = PAUSA;
    esconder();
  }

  function actualizar(dt) {
    const d = datos();
    if (!d || !d.activo || acciones.bloqueado()) {
      esconder();
      return;
    }
    if (!actual) {
      espera -= dt;
      if (espera > 0) return;
      actual = PISTAS.find((p) => !d.vistas[p.id]) || null;
      if (!actual) return;
      $('pista-texto').textContent = actual.texto;
      $('pista-numero').textContent = `Pista ${PISTAS.indexOf(actual) + 1} / ${PISTAS.length}`;
      mostradaEn = performance.now();
    }
    if ($('pista').classList.contains('oculta')) {
      $('pista').classList.remove('oculta');
      mostradaEn = performance.now();
    }
    colocar();
  }

  function activo() { const d = datos(); return !!d && d.activo; }

  function fijarActivo(si) {
    const d = datos();
    if (!d) return;
    d.activo = !!si;
    if (!si) preparar();
    if (acciones.guardar) acciones.guardar();
  }

  return { PISTAS, iniciar, preparar, actualizar, activo, fijarActivo };
})();
