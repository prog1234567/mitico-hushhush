'use strict';
/* =====================================================================
 * pueblos.js — Los dos pueblos, bien visibles (fase de correcciones).
 *
 *  · Robledo (el Pueblo, al oeste) y Qasira (la Aldea del Oasis, al
 *    este, en el desierto) tienen nombre propio: al entrar aparece un
 *    rótulo grande con el nombre, el HUD lo muestra y la primera visita
 *    queda en el diario.
 *  · Al poco de empezar, una pista te cuenta que hay DOS pueblos y que
 *    el camino real los une (diario, aviso y noticia).
 *  · El botón «Dormir hasta el amanecer» aparece al caer la tarde.
 *
 * Datos: datos-pueblos.js · Ajustes: ConfigMundo.pueblos
 * ===================================================================== */

const Pueblos = (() => {
  const C = () => ConfigMundo.pueblos;
  const A = () => DatosPueblos.ASENTAMIENTOS;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  let actualId = null;
  let rotuloT = 0;
  let relojPista = 0;
  let relojBoton = 0;

  /** Guardados antiguos: completa partida.pueblos. */
  function normalizar(p) {
    const d = esObjeto(p.pueblos) ? p.pueblos : {};
    if (!esObjeto(d.visitados)) d.visitados = {};   // id → día de la primera visita
    if (typeof d.pista !== 'boolean') d.pista = false;
    p.pueblos = d;
    return d;
  }

  /** En qué pueblo está un punto (con margen al salir para que no parpadee). */
  function en(x, y, margen = 1) {
    for (const [id, a] of Object.entries(A())) {
      const r = a.radio * (id === actualId ? margen : 1);
      if (Math.hypot(x - a.x, y - a.y) <= r) return id;
    }
    return null;
  }

  function actual() { return actualId ? Object.assign({ id: actualId }, A()[actualId]) : null; }

  /** Reinicia al cargar otra partida (sin rótulo de bienvenida si ya estás dentro). */
  function preparar() {
    actualId = en(Jugador.x, Jugador.y);
    rotuloT = 0;
    relojPista = 0;
    ocultarRotulo(true);
    if (partida()) normalizar(partida());
  }

  /* ---------- El rótulo grande al entrar ---------- */
  function mostrarRotulo(a) {
    const el = document.getElementById('rotulo-pueblo');
    if (!el) return;
    el.querySelector('.rotulo-nombre').textContent = a.nombre;
    el.querySelector('.rotulo-sub').textContent = a.subtitulo;
    el.style.setProperty('--color-pueblo', a.color);
    el.classList.remove('oculta');
    void el.offsetWidth;
    el.classList.add('visible');
    rotuloT = C().rotuloSeg;
  }

  function ocultarRotulo(inmediato = false) {
    const el = document.getElementById('rotulo-pueblo');
    if (!el) return;
    el.classList.remove('visible');
    if (inmediato) el.classList.add('oculta');
    else setTimeout(() => { if (!el.classList.contains('visible')) el.classList.add('oculta'); }, 700);
  }

  function entrar(id) {
    const a = A()[id];
    const d = normalizar(partida());
    mostrarRotulo(a);
    if (!d.visitados[id]) {
      d.visitados[id] = partida().dia;
      Estado.registrar({ tipo: 'viaje', titulo: `Llegas a ${a.nombre}`, texto: a.descripcion });
    }
    Viaje.actualizarHUD();
  }

  /* ---------- La pista temprana sobre los dos pueblos ---------- */
  function darPista() {
    const d = normalizar(partida());
    if (d.pista) return;
    d.pista = true;
    const P = DatosPueblos.PISTA;
    Estado.registrar({ tipo: 'noticia', titulo: P.titulo, texto: P.texto });
    Vida.anadirNoticia({ texto: P.texto, fuente: 'rumor', fiabilidad: 1, clave: 'dosPueblos' });
    Avisos.mostrar(P.aviso, 'viaje');
  }

  /* ---------- Cada fotograma ---------- */
  function actualizar(dt, libre) {
    const p = partida();
    if (!p) return;
    const id = en(Jugador.x, Jugador.y, C().margenSalida);
    if (id !== actualId) {
      actualId = id;
      if (id) entrar(id);
      else Viaje.actualizarHUD();
    }
    if (rotuloT > 0 && (rotuloT -= dt) <= 0) ocultarRotulo();
    // La pista: a los pocos segundos de jugar, si no hay ventanas abiertas
    if (!normalizar(p).pista && p.dia >= C().diaPista && libre) {
      relojPista += dt;
      if (relojPista > 6) darPista();
    }
    // El botón de dormir (tarde y noche), cada medio segundo
    if ((relojBoton -= dt) <= 0) {
      relojBoton = 0.5;
      actualizarBoton();
    }
  }

  function actualizarBoton() {
    const b = document.getElementById('btn-dormir');
    if (!b) return;
    const p = partida();
    // Fase 9A: no asoma bajo la barra de un evento ni durante su escena
    const ver = !!p && !p.terminada && p.momento !== 'manana' && !Dialogo.abierto &&
      !(typeof EscenasEvento !== 'undefined' && EscenasEvento.activa);
    b.classList.toggle('oculta', !ver);
    if (!ver) return;
    const aqui = Refugio.aqui();
    b.classList.toggle('urgente', p.momento === 'noche' && !aqui);
    b.querySelector('span').textContent = aqui ? 'Dormir hasta el amanecer' : p.momento === 'noche' ? 'Buscar dónde dormir' : 'Dormir hasta el amanecer';
  }

  return { normalizar, preparar, actualizar, actual, en, darPista };
})();
