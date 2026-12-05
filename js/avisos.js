'use strict';
/* =====================================================================
 * avisos.js — Mensajes breves para lo importante: un suceso nuevo, cae la
 * noche, amanece, alguien muere cerca. Se apilan arriba, bajo el reloj,
 * y desaparecen solos. No bloquean el juego.
 *
 * (El aviso pequeño de abajo a la derecha, UI.mostrarAviso, sigue para
 * el guardado y las notas menores.)
 * ===================================================================== */

const Avisos = (() => {
  const $ = (id) => document.getElementById(id);
  const DURACION = 4200;     // ms en pantalla
  const MAXIMO = 3;          // avisos a la vez
  const CADA_SEG = 0.5;      // cada cuánto se mira si alguien ha muerto

  const TIPOS = {
    suceso: '✦',
    noche: '☾',
    dia: '☀',
    muerte: '✝',
  };

  let reloj = 0;
  let muertos = new Set();   // quién estaba ya muerto la última vez que se miró

  function mostrar(texto, tipo = 'suceso') {
    const pila = $('avisos-hud');
    const a = document.createElement('div');
    a.className = 'aviso-hud aviso-' + tipo;
    const icono = document.createElement('span');
    icono.className = 'aviso-icono';
    icono.textContent = TIPOS[tipo] || TIPOS.suceso;
    const t = document.createElement('span');
    t.textContent = texto;
    a.append(icono, t);
    pila.appendChild(a);
    while (pila.children.length > MAXIMO) pila.firstChild.remove();
    setTimeout(() => {
      a.classList.add('saliendo');
      setTimeout(() => a.remove(), 400);
    }, DURACION);
  }

  const estaMuerto = (id) => Mente.estado(id).estado === 'muerto';

  /** Al entrar en una partida: los muertos de antes no se anuncian. */
  function preparar() {
    $('avisos-hud').innerHTML = '';
    reloj = 0;
    muertos = new Set(Mente.IDS.filter(estaMuerto));
  }

  /** Detecta muertes nuevas cerca del jugador (solo observa, no cambia nada). */
  function actualizar(dt) {
    if (!Estado.partida) return;
    reloj += dt;
    if (reloj < CADA_SEG) return;
    reloj = 0;
    for (const id of Mente.IDS) {
      if (!estaMuerto(id)) { muertos.delete(id); continue; }
      if (muertos.has(id)) continue;
      muertos.add(id);
      const u = Mente.estado(id).ubicacion;
      if (Math.hypot(u.x - Jugador.x, u.y - Jugador.y) <= ConfigMundo.niveles.radioDetalle) {
        mostrar(`${Mente.nombre(id)} ha muerto cerca de ti`, 'muerte');
      }
    }
  }

  return { mostrar, preparar, actualizar };
})();
