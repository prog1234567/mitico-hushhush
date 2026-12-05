'use strict';
/* =====================================================================
 * inicio.js — Entrada al juego: créditos e introducción narrada.
 *
 * Flujo: título → perfiles → crear personaje → introducción → partida.
 * Un perfil ya guardado va directo a la partida.
 *
 * La introducción NO revela nada del rol oculto.
 * ===================================================================== */

const Inicio = (() => {
  const $ = (id) => document.getElementById(id);
  const LETRAS_POR_SEGUNDO = 45;

  const PANTALLAS = [
    'Hay un bosque tan antiguo que nadie recuerda quién plantó el primer árbol. Durante generaciones ha dormido, y por eso lo llaman el Bosque Callado.',
    'Pero algo ha cambiado. Las raíces se mueven de noche, las piedras viejas están tibias y los vecinos hablan de susurros entre las ramas. El bosque se está despertando.',
    'Tú acabas de llegar al camino. Cada vecino tiene su vida, sus amigos y sus rencores, y no te van a esperar para seguir viviéndola.',
    'Tienes treinta días. De ti depende qué pasará.',
  ];

  let indice = 0;
  let alTerminar = null;     // se llama al acabar o saltar la introducción
  let animacion = 0;
  let escribiendo = false;
  let empezadaEn = 0;

  function completar() {
    if (!escribiendo) return false;
    cancelAnimationFrame(animacion);
    escribiendo = false;
    $('intro-texto').textContent = PANTALLAS[indice];
    return true;
  }

  function mostrar(i) {
    indice = i;
    cancelAnimationFrame(animacion);
    const texto = PANTALLAS[i];
    const elem = $('intro-texto');
    elem.textContent = '';
    escribiendo = true;
    let t0 = null;
    const paso = (ahora) => {
      if (t0 === null) t0 = ahora;
      const n = Math.max(0, Math.floor(((ahora - t0) / 1000) * LETRAS_POR_SEGUNDO));
      elem.textContent = texto.slice(0, n);
      if (n >= texto.length) { completar(); return; }
      animacion = requestAnimationFrame(paso);
    };
    animacion = requestAnimationFrame(paso);
    $('intro-pagina').textContent = `${i + 1} / ${PANTALLAS.length}`;
    $('btn-intro-seguir').textContent = i === PANTALLAS.length - 1 ? 'Comenzar ▸' : 'Seguir ▸';
  }

  /** Avanza: primero completa el texto; después, siguiente pantalla. */
  function avanzar() {
    if (!alTerminar || completar()) return;
    if (indice < PANTALLAS.length - 1) mostrar(indice + 1);
    else saltar();
  }

  function saltar() {
    if (!alTerminar) return;
    cancelAnimationFrame(animacion);
    escribiendo = false;
    const fin = alTerminar;
    alTerminar = null;
    fin();
  }

  /** Muestra la introducción y llama a "fin" al acabarla o saltarla. */
  function narrar(fin) {
    alTerminar = fin;
    empezadaEn = performance.now();
    if (document.activeElement) document.activeElement.blur();
    UI.mostrarPantalla('intro');
    mostrar(0);
  }

  function alPulsarTecla(e) {
    // La pulsación que creó el personaje no debe pasar la primera pantalla
    if (UI.pantalla !== 'intro' || !alTerminar || e.repeat || e.timeStamp <= empezadaEn) return;
    if (Ayuda.abierta) return;
    if (e.key === 'Escape') { saltar(); return; }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target instanceof HTMLButtonElement) return; // el botón ya se pulsa solo
    e.preventDefault();
    avanzar();
  }

  const creditosAbiertos = () => !$('panel-creditos').classList.contains('oculta');
  function cerrarCreditos() { $('panel-creditos').classList.add('oculta'); }

  function iniciar() {
    $('btn-jugar').addEventListener('click', () => UI.mostrarPantalla('perfiles'));
    $('btn-como').addEventListener('click', Ayuda.abrir);
    $('btn-creditos').addEventListener('click', () => {
      $('panel-creditos').classList.remove('oculta');
      $('btn-cerrar-creditos').focus();
    });
    $('btn-cerrar-creditos').addEventListener('click', cerrarCreditos);
    $('btn-intro-seguir').addEventListener('click', avanzar);
    $('btn-intro-saltar').addEventListener('click', saltar);
    $('intro-texto').addEventListener('click', avanzar);
    window.addEventListener('keydown', alPulsarTecla);
  }

  return {
    iniciar,
    narrar,
    cerrarCreditos,
    get creditosAbiertos() { return creditosAbiertos(); },
  };
})();
