'use strict';
/* =====================================================================
 * datos-guerra.js — DATOS de la guerra entre el Pueblo y la Aldea del
 * Oasis (fase 6B). Solo datos; la lógica está en guerra.js.
 *
 * Los números de ajuste globales están en ConfigMundo.guerra.
 * ===================================================================== */

const DatosGuerra = (() => {

  const FASES = {
    pazTensa:      { id: 'pazTensa', nombre: 'Paz tensa', orden: 0 },
    escaramuzas:   { id: 'escaramuzas', nombre: 'Escaramuzas', orden: 1 },
    guerraAbierta: { id: 'guerraAbierta', nombre: 'Guerra abierta', orden: 2 },
    desenlace:     { id: 'desenlace', nombre: 'Desenlace', orden: 3 },
  };

  const DESENLACES = {
    pazFirmada: {
      id: 'pazFirmada', nombre: 'Paz firmada',
      resumen: 'El Pueblo y la Aldea del Oasis acordaron compartir el paso del bosque.',
    },
    victoriaPueblo: {
      id: 'victoriaPueblo', nombre: 'Victoria del Pueblo',
      resumen: 'El Pueblo impuso su fuerza sobre el bosque y obligó al Oasis a ceder.',
    },
    victoriaAldea: {
      id: 'victoriaAldea', nombre: 'Victoria de la Aldea del Oasis',
      resumen: 'La Aldea del Oasis aseguró las aguas del bosque y doblegó al Pueblo.',
    },
    aniquilacionPueblo: {
      id: 'aniquilacionPueblo', nombre: 'Desaparición del Pueblo',
      resumen: 'Sin víveres, líderes ni defensores, el Pueblo quedó reducido a cenizas y abandono.',
    },
    aniquilacionAldea: {
      id: 'aniquilacionAldea', nombre: 'Desaparición de la Aldea del Oasis',
      resumen: 'Sin agua ni defensores, la Aldea del Oasis se vació entre las dunas.',
    },
  };

  const BANDO_INICIAL = {
    pueblo: {
      id: 'pueblo', nombre: 'El Pueblo', zona: 'pueblo', cargoLider: 'alcalde',
      fuerza: 55, moral: 60, apoyo: 62,
      recursos: { agua: 75, comida: 70, madera: 80, armas: 50 },
    },
    aldea: {
      id: 'aldea', nombre: 'La Aldea del Oasis', zona: 'desierto', cargoLider: 'jefaOasis',
      fuerza: 50, moral: 65, apoyo: 68,
      recursos: { agua: 42, comida: 55, madera: 30, armas: 48 },
    },
  };

  const OFICIOS_GUERREROS = new Set([
    'guarda', 'alguacil', 'guerreroOasis', 'vigiaOasis', 'cazador',
  ]);

  /* Sabotajes y golpes de mano en puntos estratégicos (datos separados del código) */
  const SABOTAJES = {
    sabotearPozo: {
      id: 'sabotearPozo',
      nombre: 'Sabotear o envenenar el pozo central',
      lugares: ['pozoOasis'],
      bandoObjetivo: 'aldea',
      zona: 'desierto',
      exigeObjeto: null,
      etiquetaBonus: 'veneno',
      exitoBase: 0.55,
      descubrirBase: 0.35,
      delito: 'envenenamiento',
      tiempo: 1,
      recursos: { agua: -22 },
      moral: -14,
      apoyo: -8,
      tension: 0.16,
      repBando: -28,
      textoExito: 'Viertes ceniza y hierba amarga en el brocal del pozo sin que nadie te detenga. El agua del Oasis queda turbia.',
      textoFallo: 'Unos pasos se acercan al pozo antes de que termines. Tienes que apartarte con las manos vacías.',
    },
    sabotearAlmacen: {
      id: 'sabotearAlmacen',
      nombre: 'Sabotear el almacén de agua',
      lugares: ['almacenAgua'],
      bandoObjetivo: 'aldea',
      zona: 'desierto',
      exigeObjeto: null,
      etiquetaBonus: 'fuego',
      exitoBase: 0.52,
      descubrirBase: 0.32,
      delito: 'allanamiento',
      tiempo: 1,
      recursos: { agua: -20, comida: -10 },
      moral: -12,
      apoyo: -6,
      tension: 0.14,
      repBando: -24,
      textoExito: 'Rompes los sellos de las tinajas maestras y abres las espitas en la sombra. El suelo bebe litros preciosos.',
      textoFallo: 'Los cerrojos del almacén resisten más de la cuenta y prefieres retirarte.',
    },
    robarSuministrosOasis: {
      id: 'robarSuministrosOasis',
      nombre: 'Robar suministros del Oasis',
      lugares: ['almacenAgua', 'mercadoOasis'],
      bandoObjetivo: 'aldea',
      zona: 'desierto',
      exigeObjeto: null,
      etiquetaBonus: 'sigilo',
      exitoBase: 0.58,
      descubrirBase: 0.30,
      delito: 'robo',
      tiempo: 1,
      recursos: { comida: -14, armas: -6 },
      moral: -6,
      tension: 0.08,
      repBando: -18,
      botin: { provisiones: 2, monedas: 5 },
      textoExito: 'Sacas un fardo de víveres secos y monedas de la reserva sin hacer ruido.',
      textoFallo: 'La vigilancia del recinto te obliga a dejar el fardo donde estaba.',
    },
    robarSuministrosPueblo: {
      id: 'robarSuministrosPueblo',
      nombre: 'Robar suministros de la milicia del Pueblo',
      lugares: ['mercadoPueblo', 'tablonConcejo'],
      bandoObjetivo: 'pueblo',
      zona: 'pueblo',
      exigeObjeto: null,
      etiquetaBonus: 'sigilo',
      exitoBase: 0.54,
      descubrirBase: 0.34,
      delito: 'robo',
      tiempo: 1,
      recursos: { comida: -14, armas: -8 },
      moral: -6,
      tension: 0.08,
      repBando: -18,
      botin: { provisiones: 2, monedas: 5 },
      textoExito: 'Escamoteas raciones y hierro destinado a la milicia del Pueblo.',
      textoFallo: 'Un guardia pasa demasiado cerca de los carros y abortas el golpe.',
    },
    sabotearPuente: {
      id: 'sabotearPuente',
      nombre: 'Sabotear el puente viejo',
      lugares: ['puente'],
      bandoObjetivo: null,
      zona: 'bosque',
      exigeObjeto: null,
      etiquetaBonus: 'herramienta',
      exitoBase: 0.60,
      descubrirBase: 0.24,
      delito: 'allanamiento',
      tiempo: 1,
      recursosAmbos: { madera: -10 },
      fuerzaAmbos: -6,
      tension: 0.12,
      repBando: 0,
      textoExito: 'Aflojas los tirantes y sierras los tablones maestros. Las patrullas tardarán días en cruzar carros por aquí.',
      textoFallo: 'La madera húmeda está demasiado dura y el ruido amenaza con delatarte.',
    },
  };

  /* Frases de ambiente bélico en las charlas según postura y fase */
  const FRASES_GUERRA = {
    partidario: {
      pazTensa: ['No me fío del otro lado del bosque. Hay que estar preparados.', 'Más vale afilar las lanzas antes de que sea tarde.'],
      escaramuzas: ['Ya han empezado los choques entre los árboles. ¡No podemos ceder!', 'Quien no esté con nosotros, estorba.'],
      guerraAbierta: ['¡Estamos en guerra! Cada brazo cuenta.', 'O vencemos ahora, o nos borrarán del mapa.'],
      desenlace: ['Por fin sabemos cómo acaba esto.'],
    },
    pacifista: {
      pazTensa: ['Ojalá los líderes entren en razón antes de que corra la sangre.', 'El bosque es bastante grande para todos si sabemos escuchar.'],
      escaramuzas: ['Cada día llegan peores noticias del camino. Esto tiene que parar.', 'Solo los necios celebran estas escaramuzas.'],
      guerraAbierta: ['Esta locura va a dejarnos sin nadie. Hay que buscar una tregua.', 'Rezo por que alguien organice una cumbre de paz.'],
      desenlace: ['Que el tiempo cure las heridas que ha dejado esta guerra.'],
    },
    provecho: {
      pazTensa: ['Cuando el río suena, los precios suben.', 'Un poco de miedo siempre viene bien para el negocio.'],
      escaramuzas: ['Las armas y las medicinas valen su peso en oro estos días.', 'Mientras otros pelean, alguien tiene que abastecerlos.'],
      guerraAbierta: ['¡Qué tiempos! El hierro y el pan vuelan de las manos.', 'No me preguntes de qué bando soy: soy del bando de las monedas.'],
      desenlace: ['A ver qué negocio queda en pie después de tanto ruido.'],
    },
    neutral: {
      pazTensa: ['Se nota tensión en el aire, pero yo procuro seguir con lo mío.'],
      escaramuzas: ['Dicen que ya no es seguro cruzar el bosque solo.'],
      guerraAbierta: ['Solo espero que la guerra no llame a mi puerta.'],
      desenlace: ['Por fin se ha decidido el destino del valle.'],
    },
  };

  return Object.freeze({
    FASES,
    DESENLACES,
    BANDO_INICIAL,
    OFICIOS_GUERREROS,
    SABOTAJES,
    FRASES_GUERRA,
  });
})();
