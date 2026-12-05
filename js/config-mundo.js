'use strict';
/* =====================================================================
 * config-mundo.js — TODOS los valores de ajuste de la vida autónoma
 * (fase 3B): necesidades, decisiones, movimiento, encuentros, justicia,
 * huidas, director del mundo, cargos y noticias.
 *
 * Aquí no hay lógica: solo números. Cambia un valor, recarga la página
 * y el mundo se comporta distinto. Las unidades se indican en cada
 * comentario:
 *   "momento"  = mañana, tarde o noche (3 por día)
 *   "px"       = píxeles del mundo (el mapa mide 1536 × 1152)
 *   necesidades y emociones van de 0 a 100; rasgos de 0 a 1.
 *
 * Los DATOS (lugares, rutinas, acciones, mini eventos, cargos…) están en
 * datos-vida.js; la lógica, en agendas.js, encuentros.js, director.js y
 * vida.js.
 * ===================================================================== */

const ConfigMundo = Object.freeze({

  /* ---------------------------------------------------------------
   * NECESIDADES: suben cada momento del día y empujan las decisiones.
   * 0 = satisfecha, 100 = desesperada.
   * --------------------------------------------------------------- */
  necesidades: {
    inicial: 25,                    // valor al empezar (o en guardados antiguos)
    subida: {
      descanso: 11,                 // cansancio por momento…
      compania: 7,                  // …soledad (× 0,5 + sociabilidad)…
      recursos: 6,                  // …y hambre / falta de dinero
    },
    extraNoche: { descanso: 8 },    // de noche el cansancio sube más
  },

  /* ---------------------------------------------------------------
   * DECISIONES (agendas.js): cada personaje puntúa todas las acciones
   * y se queda con la de más puntos.
   * --------------------------------------------------------------- */
  decision: {
    pesoRutina: 1.4,                // puntos extra si la acción encaja con su rutina de este momento
    azar: 0.25,                     // ± 25 % de ruido en cada puntuación (con la semilla de la partida)
    candidatosObjetivo: 60,         // máximo de personajes que mira al buscar a quién dirigirse
    guardarRanking: 4,              // cuántas acciones de su última decisión se guardan (depuración)
  },

  /* ---------------------------------------------------------------
   * MOVIMIENTO visible (habitantes.js) y viajes entre zonas
   * --------------------------------------------------------------- */
  movimiento: {
    dispersion: 20,                 // px: separación alrededor de un lugar para no amontonarse
    velocidad: 40,                  // px por segundo al caminar (el jugador va a 62)
    rutasPorFotograma: 2,           // cálculos de ruta (A*) como mucho por fotograma: evita tirones
    paseoRadio: 16,                 // px: pequeños paseos al estar quieto cerca del jugador
    paseoCada: [3, 8],              // segundos entre esos pequeños paseos
    retenerAlHablar: 8,             // s que un personaje espera quieto si vas a hablar con él
  },
  viaje: {
    distanciaPorMomento: 650,       // px que se recorren en un momento: más lejos = viaje de varios momentos
  },

  /* ---------------------------------------------------------------
   * SIMULACIÓN POR NIVELES
   * Todos los personajes deciden y actúan igual (mismos resultados);
   * los cercanos además se ven caminar y moverse.
   * --------------------------------------------------------------- */
  niveles: {
    radioDetalle: 360,              // px alrededor del jugador: se ven caminar (fuera, aparecen en su sitio)
  },

  /* ---------------------------------------------------------------
   * ENCUENTROS Y MINI EVENTOS (encuentros.js)
   * --------------------------------------------------------------- */
  encuentros: {
    radio: 56,                      // px: dos personajes "coinciden" si están así de cerca
    maxPorMomento: 6,               // mini eventos (no tranquilos) como mucho por momento en todo el mundo
                                    //   (el director lo multiplica: menos si sobra tensión, más si falta)
    maxProbPar: 0.65,               // probabilidad máxima de que pase ALGO entre una pareja
    factorGlobal: 1,                // multiplica todas las probabilidades (0,5 = mundo más tranquilo)
    probMaxPorEvento: 0.8,          // tope de cada mini evento si el suyo no indica "max"
    maxTestigos: 6,                 // como mucho, los N vecinos más cercanos ven cada mini evento
    intentosPorPersonaje: 3,        // con cuántos vecinos (como mucho) se tira por encuentro cada momento:
                                    //   limita el coste cuando hay mucha gente junta (posada, plaza…)
  },

  /* ---------------------------------------------------------------
   * EL JUGADOR ANTE LA VIDA DEL MUNDO
   * --------------------------------------------------------------- */
  intervencion: {
    radio: 150,                     // px: si un mini evento ocurre así de cerca, puedes intervenir
    esperaMs: 1200,                 // ms que ves la escena en el mapa antes de que se abra la ventana
    momentosEntre: 1,               // momentos mínimos entre dos ventanas de intervención
    probHeridaAlFallar: 0.4,        // si fallas al meterte en una pelea, posibilidad de salir herido
    monedasAprovechar: [2, 4],      // monedas que sacas si te aprovechas con éxito
  },

  /* ---------------------------------------------------------------
   * JUSTICIA: autoridades (cargos con autoridad) que ven un delito
   * --------------------------------------------------------------- */
  justicia: {
    probDetencionInmediata: 0.5,    // × valentía de la autoridad (+0,3) si presencia el delito
    dias: {                         // días de calabozo por tipo de delito [mín, máx]
      robo: [2, 4],
      agresion: [3, 5],
      asesinato: [10, 14],
      traicion: [2, 3],
      chantaje: [2, 4],
      soborno: [1, 2],
    },
  },

  /* ---------------------------------------------------------------
   * HUIDAS: quien elige "huir" con muchísimo miedo puede marcharse del bosque
   * --------------------------------------------------------------- */
  huida: {
    umbralMiedo: 78,                // miedo mínimo para plantearse marcharse de verdad
    probabilidad: 0.22,             // posibilidad cada vez que huye con ese miedo (× director)
    permanente: 0.3,                // de esas, cuántas son para siempre
    dias: [3, 7],                   // si vuelve: tras cuántos días
    maxHuidos: 0.2,                 // proporción máxima de huidos a la vez
  },

  /* ---------------------------------------------------------------
   * DIRECTOR DEL MUNDO (director.js): lleva el ritmo del drama
   * --------------------------------------------------------------- */
  director: {
    tensionInicial: 0.15,           // tensión deseada el día 1 (0 = paz total, 1 = caos)
    tensionFinal: 0.75,             // tensión deseada el último día
    curva: 1.4,                     // >1: el drama sube despacio al principio y deprisa al final
    fuerza: 1.8,                    // cuánto corrige el director la diferencia (0 = no hace nada)
    multMin: 0.3,                   // límites del multiplicador que aplica a cada categoría
    multMax: 2.6,
    pesoEmocional: 0.45,            // la tensión mezcla el ánimo general (rabia + miedo)…
    pesoConflicto: 0.55,            // …con los conflictos recientes
    olvidoConflicto: 0.82,          // cada momento el "pulso" de conflictos se multiplica por esto
    escalaConflicto: 3,             // pulso con el que la tensión por conflictos llega al 63 %…
    personasReferencia: 8,          // …con este número de personajes vivos (con más, se escala:
                                    //   60 vecinos generan más conflictos sin que el mundo esté más tenso)
    diaPrimeraMuerte: 3,            // antes de este día nadie muere en mini eventos
    topeMuertesDia: 1,              // muertes como mucho por día…
    topeMuertesDiaFinal: 2,         // …y a partir de diaTopeFinal
    diaTopeFinal: 20,
    proporcionMuertos: [0.12, 0.5], // máximo de muertos (proporción de habitantes) el día 1 → último día
    letalidad: [0.3, 1.3],          // peso de los desenlaces mortales el día 1 → último día
    memoriaRepeticion: 12,          // cuántos mini eventos recientes recuerda…
    penalizacionRepeticion: 0.65,   // …y cuánto baja la probabilidad de repetir cada uno (por vez)
    margenCalma: 0.12,              // si la tensión queda tan por debajo del objetivo…
    momentosCalmaParaSembrar: 4,    // …durante estos momentos, siembra un conflicto nuevo
  },

  /* ---------------------------------------------------------------
   * CARGOS Y SUCESIÓN
   * --------------------------------------------------------------- */
  cargos: {
    pierdenCargo: ['muerto', 'huido', 'encarcelado', 'desaparecido'],
    candidatos: 3,                  // cuántos aspirantes se disputan un cargo vacante
    diasDisputa: [2, 3],            // días que dura la disputa antes de la elección
    votosApoyoJugador: 1,           // votos que da tu apoyo (+ fama / 20)
    rencorPerdedor: -15,            // relación de los perdedores con el ganador
  },

  /* ---------------------------------------------------------------
   * NOTICIAS (lo que el jugador llega a saber del mundo)
   * --------------------------------------------------------------- */
  noticias: {
    fiabilidadRumor: 0.85,          // tope de fiabilidad de lo que te llega de oídas
    max: 150,                       // noticias que se conservan
    probPorConocedor: 0.12,         // cada vecino que lo sabe aumenta la posibilidad de que te llegue
    diasAusencia: 2,                // días sin ver a alguien hasta que se nota su ausencia
    fiabilidadAusencia: 0.35,
    radioTumba: 70,                 // px: a esta distancia descubres una tumba nueva
    maxRumoresDia: 4,               // noticias por rumor como mucho cada mañana
  },

  /* ---------------------------------------------------------------
   * ECONOMÍA SENCILLA de los personajes (no hay objetos todavía)
   * --------------------------------------------------------------- */
  economia: {
    monedasPorDefecto: 6,
    variacionInicial: 0.4,          // ± 40 % de las monedas iniciales según la semilla
  },
});
