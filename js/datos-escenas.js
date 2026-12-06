'use strict';
/* =====================================================================
 * datos-escenas.js — DATOS de las animaciones de acción en el mapa
 * (fase de correcciones): lo que se VE cuando alguien habla, roba,
 * golpea, ayuda, corteja… El tono es sobrio, de cuento oscuro, y sin
 * gore: golpes, sacudidas, caídas y desvanecimientos.
 *
 * Aquí SOLO hay datos. La lógica (poses, partículas, iconos, cámara,
 * testigos) está en escenas.js. Ajustes: ConfigMundo.escenas.
 *
 * ---------------------------------------------------------------------
 * FORMATO DE UNA ANIMACIÓN
 * {
 *   duracion: 1.2,              // s de la acción (sin contar la tensión)
 *   violenta: true,             // nunca se usa con un niño como objetivo (se cambia por "hablar")
 *   camara: true,               // la cámara se acerca a la acción
 *   acercar: 12,                // px: el actor se acerca hasta esta distancia del objetivo
 *   impacto: 0.45,              // fracción de la duración en que "pasa" (partículas, texto, reacción)
 *   actor: 'golpe',             // GESTO del actor (ver abajo)
 *   objetivo: 'escuchar',       // GESTO del objetivo antes del impacto
 *   testigos: 'alarma',         // cómo reaccionan los que miran: mirar | alarma | miedo | alegria
 *   tension: true,              // si la acción tiene tirada, instante de tensión antes
 *   // Variantes según el resultado (exito | fallo | neutro | muerte); lo que
 *   // no pongan lo heredan de la base:
 *   exito: {
 *     reaccion: 'retroceso',    // GESTO del objetivo tras el impacto
 *     iconoActor: 'moneda', iconoObjetivo: 'exclamacion',   // ICONOS sobre la cabeza
 *     particulas: 'chispas',    // PARTÍCULAS en el punto del impacto
 *     sacudida: 2,              // px de sacudida de cámara
 *     texto: { en: 'actor', texto: '+{monedas} monedas', color: '#ffd27a' },
 *   },
 * }
 *
 * GESTOS: hablar · escuchar · mano (alarga la mano) · entrega (pasa un
 *   objeto) · golpe · forcejeo · empujon · retroceso · sobresalto · caida ·
 *   desvanecer · agacharse · temblar · alegria · reverencia · amenaza ·
 *   llamar (a una puerta) · dormir · ninguno
 * ICONOS: bocadillo · exclamacion · interrogacion · corazon · corazonRoto ·
 *   ira · moneda · gota · estrella · zzz · nota · lagrima · destello
 * PARTÍCULAS: monedas · polvo · destello · corazones · chispas · veneno ·
 *   lagrimas · luz
 *
 * CÓMO AÑADIR UNA ANIMACIÓN DE ACCIÓN
 *   1. Añade aquí una entrada en ANIMACIONES (copia una parecida).
 *   2. Enlázala con lo que la dispara: ACCION (acciones del jugador,
 *      datos-acciones.js), CONVERSACION (opciones de charla), MINIEVENTO
 *      (mini eventos entre vecinos, datos-vida.js) o úsala desde código con
 *      Escenas.reproducir({ animacion: 'mia', actor, objetivo, resultado }).
 *   3. Pruébala: Depuracion.animacion('mia', 'bartolo', 'exito').
 * ===================================================================== */

const DatosEscenas = (() => {

  const ANIMACIONES = {
    hablar: {
      duracion: 1.1, camara: false, acercar: 16, impacto: 0.3,
      actor: 'hablar', objetivo: 'escuchar', testigos: 'mirar',
      neutro: { iconoActor: 'bocadillo' }, exito: { iconoActor: 'bocadillo', iconoObjetivo: 'nota' },
      fallo: { iconoActor: 'bocadillo', iconoObjetivo: 'ira' },
    },
    ayudar: {
      duracion: 1.4, camara: true, acercar: 12, impacto: 0.5,
      actor: 'agacharse', objetivo: 'escuchar', testigos: 'alegria',
      exito: { reaccion: 'alegria', iconoObjetivo: 'corazon', particulas: 'luz' },
      neutro: { reaccion: 'alegria', iconoObjetivo: 'nota', particulas: 'luz' },
      fallo: { reaccion: 'ninguno', iconoObjetivo: 'gota' },
    },
    entrega: {
      duracion: 1.2, camara: false, acercar: 12, impacto: 0.55,
      actor: 'entrega', objetivo: 'escuchar', testigos: 'mirar',
      exito: { reaccion: 'alegria', iconoObjetivo: 'corazon', particulas: 'destello' },
      neutro: { reaccion: 'reverencia', particulas: 'destello' },
      fallo: { reaccion: 'ninguno', iconoObjetivo: 'ira' },
    },
    comerciar: {
      duracion: 1.1, camara: false, acercar: 14, impacto: 0.5,
      actor: 'entrega', objetivo: 'entrega', testigos: 'mirar',
      neutro: { particulas: 'monedas', iconoActor: 'moneda' },
      exito: { particulas: 'monedas', iconoActor: 'moneda', iconoObjetivo: 'nota' },
      fallo: { iconoObjetivo: 'ira', iconoActor: 'gota' },
    },
    sobornar: {
      duracion: 1.4, camara: true, acercar: 9, impacto: 0.55, tension: true,
      actor: 'entrega', objetivo: 'escuchar', testigos: 'mirar',
      exito: { reaccion: 'reverencia', particulas: 'monedas', iconoObjetivo: 'moneda', texto: { en: 'actor', texto: '−5 monedas', color: '#ffb0a0' } },
      fallo: { reaccion: 'empujon', iconoObjetivo: 'ira' },
    },
    robar: {
      duracion: 1.3, camara: true, acercar: 8, impacto: 0.5, tension: true,
      actor: 'mano', objetivo: 'escuchar', testigos: 'alarma',
      exito: { reaccion: 'ninguno', particulas: 'monedas', iconoActor: 'moneda' },
      fallo: { reaccion: 'sobresalto', iconoObjetivo: 'exclamacion', particulas: 'polvo' },
      neutro: { reaccion: 'ninguno', particulas: 'monedas' },
    },
    espiar: {
      duracion: 1.6, camara: true, acercar: 30, impacto: 0.6, tension: true,
      actor: 'agacharse', objetivo: 'hablar', testigos: 'mirar',
      exito: { iconoActor: 'interrogacion', particulas: 'destello' },
      fallo: { reaccion: 'sobresalto', iconoObjetivo: 'exclamacion' },
    },
    registrar: {
      duracion: 1.5, camara: true, acercar: 8, impacto: 0.6, tension: true,
      actor: 'agacharse', objetivo: 'escuchar', testigos: 'alarma',
      exito: { iconoActor: 'interrogacion', particulas: 'polvo' },
      fallo: { reaccion: 'sobresalto', iconoObjetivo: 'exclamacion' },
    },
    plantar: {
      duracion: 1.3, camara: true, acercar: 8, impacto: 0.55, tension: true,
      actor: 'mano', objetivo: 'escuchar', testigos: 'mirar',
      exito: { particulas: 'destello' },
      fallo: { reaccion: 'sobresalto', iconoObjetivo: 'exclamacion' },
    },
    envenenar: {
      duracion: 1.6, camara: true, acercar: 10, impacto: 0.55, tension: true,
      actor: 'mano', objetivo: 'escuchar', testigos: 'mirar',
      exito: { particulas: 'veneno' },
      fallo: { reaccion: 'sobresalto', iconoObjetivo: 'exclamacion', particulas: 'veneno' },
    },
    amenazar: {
      duracion: 1.3, camara: true, acercar: 10, impacto: 0.5,
      actor: 'amenaza', objetivo: 'escuchar', testigos: 'miedo',
      exito: { reaccion: 'temblar', iconoObjetivo: 'gota', iconoActor: 'ira', particulas: 'monedas' },
      fallo: { reaccion: 'amenaza', iconoObjetivo: 'ira', iconoActor: 'gota' },
      neutro: { reaccion: 'temblar', iconoActor: 'ira' },
    },
    discutir: {
      duracion: 1.7, camara: true, acercar: 13, impacto: 0.45,
      actor: 'amenaza', objetivo: 'amenaza', testigos: 'mirar',
      neutro: { iconoActor: 'ira', iconoObjetivo: 'ira', sacudida: 0 },
      exito: { iconoActor: 'ira', reaccion: 'temblar', iconoObjetivo: 'lagrima' },
      fallo: { iconoActor: 'lagrima', iconoObjetivo: 'ira', reaccion: 'alegria' },
    },
    forcejeo: {
      violenta: true, duracion: 1.5, camara: true, acercar: 7, impacto: 0.6, tension: true,
      actor: 'forcejeo', objetivo: 'forcejeo', testigos: 'alarma',
      exito: { reaccion: 'retroceso', particulas: 'polvo', sacudida: 1.5, iconoObjetivo: 'estrella' },
      fallo: { reaccion: 'ninguno', particulas: 'polvo', sacudida: 1, iconoActor: 'estrella' },
      neutro: { reaccion: 'retroceso', particulas: 'polvo', sacudida: 1 },
    },
    golpe: {
      violenta: true, duracion: 1.3, camara: true, acercar: 8, impacto: 0.4, tension: true,
      actor: 'golpe', objetivo: 'escuchar', testigos: 'miedo',
      exito: { reaccion: 'caida', particulas: 'chispas', sacudida: 2.5, iconoObjetivo: 'estrella' },
      fallo: { reaccion: 'empujon', particulas: 'polvo', sacudida: 1, iconoActor: 'estrella' },
    },
    pelea: {
      violenta: true, duracion: 1.9, camara: true, acercar: 7, impacto: 0.6,
      actor: 'forcejeo', objetivo: 'forcejeo', testigos: 'miedo',
      exito: { reaccion: 'caida', particulas: 'chispas', sacudida: 2.5, iconoObjetivo: 'estrella' },
      fallo: { reaccion: 'ninguno', particulas: 'chispas', sacudida: 2, iconoActor: 'estrella', actorFinal: 'caida' },
      neutro: { reaccion: 'retroceso', particulas: 'polvo', sacudida: 2, iconoActor: 'estrella', iconoObjetivo: 'estrella' },
      muerte: { reaccion: 'desvanecer', particulas: 'polvo', sacudida: 3, iconoActor: 'exclamacion' },
    },
    asesinar: {
      violenta: true, duracion: 1.7, camara: true, acercar: 7, impacto: 0.45, tension: true,
      actor: 'golpe', objetivo: 'escuchar', testigos: 'miedo',
      exito: { reaccion: 'desvanecer', particulas: 'polvo', sacudida: 3 },
      fallo: { reaccion: 'empujon', particulas: 'polvo', sacudida: 1.5, iconoObjetivo: 'exclamacion' },
    },
    cortejar: {
      duracion: 1.6, camara: true, acercar: 11, impacto: 0.5,
      actor: 'reverencia', objetivo: 'escuchar', testigos: 'alegria',
      exito: { reaccion: 'alegria', particulas: 'corazones', iconoActor: 'corazon', iconoObjetivo: 'corazon' },
      fallo: { reaccion: 'empujon', iconoActor: 'corazonRoto', particulas: 'lagrimas' },
      neutro: { reaccion: 'escuchar', iconoActor: 'corazon' },
    },
    reconciliar: {
      duracion: 1.5, camara: true, acercar: 11, impacto: 0.55,
      actor: 'reverencia', objetivo: 'escuchar', testigos: 'mirar',
      exito: { reaccion: 'alegria', iconoActor: 'nota', iconoObjetivo: 'nota', particulas: 'luz' },
      fallo: { reaccion: 'empujon', iconoObjetivo: 'ira', iconoActor: 'lagrima' },
    },
    arresto: {
      duracion: 1.5, camara: true, acercar: 8, impacto: 0.5,
      actor: 'mano', objetivo: 'escuchar', testigos: 'alarma',
      neutro: { reaccion: 'temblar', iconoActor: 'exclamacion', iconoObjetivo: 'gota', particulas: 'polvo' },
      exito: { reaccion: 'temblar', iconoActor: 'exclamacion', iconoObjetivo: 'gota', particulas: 'polvo' },
      fallo: { reaccion: 'retroceso', iconoObjetivo: 'exclamacion', particulas: 'polvo' },
    },
    huida: {
      duracion: 1.0, camara: false, acercar: 0, impacto: 0.2,
      actor: 'temblar', objetivo: 'ninguno', testigos: 'mirar',
      neutro: { iconoActor: 'gota', particulas: 'polvo' },
    },
    // Puertas y edificios (no hay objetivo: el "objetivo" es la puerta)
    llamar: {
      duracion: 1.1, camara: false, acercar: 0, impacto: 0.35,
      actor: 'llamar', objetivo: 'ninguno', testigos: 'mirar',
      neutro: { texto: { en: 'actor', texto: '¡toc, toc!', color: '#f1e8d0' } },
    },
    forzarPuerta: {
      duracion: 1.5, camara: true, acercar: 0, impacto: 0.6, tension: true,
      actor: 'mano', objetivo: 'ninguno', testigos: 'alarma',
      exito: { particulas: 'destello', texto: { en: 'actor', texto: 'clic', color: '#d8f0ff' } },
      fallo: { particulas: 'polvo', iconoActor: 'gota', texto: { en: 'actor', texto: '¡crac!', color: '#ffb0a0' } },
    },
    rezar: {
      duracion: 1.6, camara: false, acercar: 0, impacto: 0.6,
      actor: 'reverencia', objetivo: 'ninguno', testigos: 'mirar',
      neutro: { particulas: 'luz', iconoActor: 'destello' },
    },
    dormir: {
      duracion: 1.2, camara: false, acercar: 0, impacto: 0.4,
      actor: 'dormir', objetivo: 'ninguno', testigos: 'mirar',
      neutro: { iconoActor: 'zzz' },
    },
  };

  /* Acciones del jugador (datos-acciones.js) → animación */
  const ACCION = {
    robarMonedas: 'robar', robarObjeto: 'robar', sobornar: 'sobornar', chantajear: 'amenazar',
    espiar: 'espiar', envenenar: 'envenenar', herir: 'golpe', asesinar: 'asesinar',
    entrarCasa: 'forzarPuerta', registrar: 'registrar', plantar: 'plantar',
    registrarCuerpo: 'registrar', esconderCuerpo: 'registrar',
  };

  /* Opciones de la conversación (conversacion.js) → animación */
  const CONVERSACION = {
    saludar: 'hablar', rumores: 'hablar', ayudar: 'ayudar', favor: 'entrega',
    amenazar: 'amenazar', comercio: 'comerciar', regalo: 'entrega',
  };

  /* Mini eventos entre vecinos (datos-vida.js) → animación.
     Los de guerra (discusionGuerra, reclutamientoVecino, espionajeSospechoso)
     también pasan por aquí. Si un mini evento no está, se usa su categoría. */
  const MINIEVENTO = {
    charlaAmigos: 'hablar', comercio: 'comerciar', ayudaApuro: 'ayudar', cortejo: 'cortejar',
    reconciliacion: 'reconciliar', discusion: 'discutir', deudaImpagada: 'discutir',
    roboVecinos: 'robar', pelea: 'pelea', venganza: 'pelea', traicion: 'hablar',
    delacion: 'hablar', chantaje: 'amenazar', campanaCargo: 'discutir', sobornoCargo: 'sobornar',
    discusionGuerra: 'discutir', reclutamientoVecino: 'hablar', espionajeSospechoso: 'discutir',
  };
  const CATEGORIA = {
    calma: 'hablar', romance: 'cortejar', conflicto: 'discutir', crimen: 'robar',
    justicia: 'arresto', violencia: 'pelea', huida: 'huida', cargo: 'discutir', rutina: 'hablar',
  };
  /* Resultados concretos de un mini evento que cambian la animación */
  const RESULTADO = {
    'deudaImpagada.empujones': 'forcejeo', 'roboVecinos.forcejeo': 'forcejeo', 'delacion.encierro': 'arresto',
  };

  /* Cómo reaccionan los testigos (icono y si se apartan) */
  const TESTIGOS = {
    mirar: { icono: 'interrogacion', huyen: false },
    alarma: { icono: 'exclamacion', huyen: false },
    miedo: { icono: 'gota', huyen: true },
    alegria: { icono: 'nota', huyen: false },
  };

  return Object.freeze({ ANIMACIONES, ACCION, CONVERSACION, MINIEVENTO, CATEGORIA, RESULTADO, TESTIGOS });
})();
