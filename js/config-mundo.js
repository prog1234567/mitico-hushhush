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
 *   "px"       = píxeles del mundo (el mapa mide 4096 × 3072 desde la fase 5)
 *   "casillas" = 16 px
 *   necesidades y emociones van de 0 a 100; rasgos de 0 a 1.
 *
 * Los DATOS (lugares, rutinas, acciones, mini eventos, cargos…) están en
 * datos-vida.js; la lógica, en agendas.js, encuentros.js, director.js y
 * vida.js.
 *
 * Fase 5 (mapa grande): mapa, render, rutas, viaje, zonas, despertar y
 * ambiente. Los DATOS de los biomas están en datos-biomas.js.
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
    distanciaPorMomento: 1000,      // px de CAMINO REAL que se recorren en un momento (jugador y personajes)
    minMomentos: 1,                 // cruzar de una zona a otra cuesta al menos esto (jugador)
    velocidadJugador: 4,            // el jugador recorre el viaje así de deprisa (× su paso normal)
    probEvento: {                   // posibilidad de un suceso en el camino, según la zona donde ocurre…
      bosque: 0.22, pueblo: 0.18, desierto: 0.35, montana: 0.35, ruinas: 0.45,
    },
    porMomento: { manana: 0.8, tarde: 1, noche: 1.6 },   // …× el momento del día…
    porMomentoExtra: 0.15,          // …y + 15 % por cada momento más que dure el viaje
    maxProbEvento: 0.85,
    puntoEvento: [0.35, 0.7],       // en qué tramo del recorrido salta el suceso (fracción)
    riesgo: [0.25, 0.45],           // umbrales para avisar de riesgo «medio» y «alto»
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
   * OBJETOS, INVENTARIO Y PRECIOS (fase 4)
   * --------------------------------------------------------------- */
  objetos: {
    capacidad: 10,                  // huecos del inventario
    opinionParaTratar: 15,          // quien no es comerciante trata contigo desde esta opinión
    precioPorOpinion: 0.004,        // cada punto de opinión abarata (o encarece) un 0,4 %
    precioReputacion: { heroe: 0.85, desconocido: 1, sospechoso: 1.25, buscado: 1.6 },
    precioNoche: 1.15,
    precioVenta: 0.5,               // fracción del valor que te pagan al vender
    radioCasa: 60,                  // px: está "en casa" si está así de cerca de ella
    probHeridaAlFallar: 0.35,       // al fallar un ataque contra alguien despierto
  },

  /* ---------------------------------------------------------------
   * INVESTIGACIÓN Y CASTIGO de TUS delitos (justicia.js, fase 4).
   * Las sospechas van de 0 a 100. Días de cárcel y recompensas:
   * DatosAcciones.CASTIGOS.
   * --------------------------------------------------------------- */
  justicia4: {
    umbralInterrogar: 35,
    umbralDetener: 70,
    peso: {                         // cuánto sube la sospecha cada cosa
      rastro: 15, arma: 30, movil: 12, testigo: 25, testimonio: 55,
      rumor: 20, conjetura: 10, objetoRobado: 50, plantado: 60,
    },
    probRastro: 0.55,               // un delito deja huellas
    probArmaOlvidada: 0.35,         // el objeto usado deja una pista en el lugar
    probNotarDelito: 0.3,           // por momento, si nadie lo vio
    probHallarPrueba: 0.3,
    probDelatar: 0.3,               // un testigo se decide a hablar
    probConjetura: 0.5,             // cada mañana, quien investiga sospecha de alguien
    probHallarCuerpo: 0.2,          // crece cada momento; más si hay alguien cerca
    probHallarOculto: 0.015,
    probChantaje: 0.03,
    monedasChantaje: 6,
    momentosVeneno: 1,
    sobornoGuardia: 12,
    diasDestierro: 5,
    diasArchivar: 8,                // sin resolver, el caso se olvida
    momentosDeCalma: 2,             // tras un encontronazo no te molestan
    radioPersecucion: 90,
    maxDelitos: 60,
    reputacionPorValencia: 0.25,    // × valencia del suceso visto
    reputacionHeroe: 30,
    reputacionSospechoso: -15,
  },

  /* ---------------------------------------------------------------
   * FASE 5: MAPA GRANDE
   * --------------------------------------------------------------- */
  mapa: {
    ancho: 256, alto: 192,          // casillas (× 16 px)
    semilla: 20261205,              // el mapa es igual para todos los perfiles
    deformacion: 12,                // casillas: cuánto se retuercen los bordes entre biomas
    escalaDeformacion: 0.03,        // tamaño de esas curvas (menor = curvas más amplias)
    bandaMezcla: 7,                 // casillas en las que se mezclan los colores de dos biomas
    murallaRuinas: 2,               // grosor (casillas) del muro que rodea las ruinas
  },
  render: {
    trozo: 256,                     // px: el terreno se pinta y se guarda en trozos de este lado
    maxTrozos: 90,                  // trozos en memoria (≈ 256 KB cada uno); los más viejos se tiran
    precargaPorFotograma: 1,        // trozos cercanos (aún no visibles) que se pintan por fotograma
    margenPrecarga: 1,              // trozos de margen alrededor de la pantalla que se precargan
    msPrecarga: 10,                 // si el fotograma ya ha gastado más, no se precarga nada
  },
  rutas: {
    sector: 16,                     // casillas por lado de cada sector (búsqueda jerárquica)
    distanciaDirecta: 40,           // casillas: por debajo se busca directamente (A* normal)
    maxNodosDirecta: 5000,          // casillas que puede explorar una búsqueda directa
    maxNodosPasillo: 40000,         // … y una búsqueda por el pasillo de sectores
    anchoPasillo: 1,                // sectores vecinos que se añaden a cada lado del pasillo
  },

  /* ---------------------------------------------------------------
   * ZONAS (= biomas): cada una con su criterio
   *   precio        multiplica lo que pagas al comprar
   *   ventaRobado   multiplica lo que te pagan por algo robado
   *   reputacion    multiplica lo que BAJA tu fama por malas acciones
   *   investigacion multiplica las tiradas de la investigación
   *   recompensa    multiplica la recompensa por tu cabeza
   *   trato         se suma a la posibilidad de que te hagan un favor
   *   guardia       hay autoridades que patrullan (texto de aviso al viajar)
   * --------------------------------------------------------------- */
  zonas: {
    bosque:   { precio: 1.1, ventaRobado: 1, reputacion: 1, investigacion: 0.8, recompensa: 1, trato: 0, guardia: false },
    pueblo:   { precio: 1, ventaRobado: 0.8, reputacion: 1.3, investigacion: 1.5, recompensa: 1.5, trato: 0.05, guardia: true },
    desierto: { precio: 1.35, ventaRobado: 1, reputacion: 0.8, investigacion: 0.6, recompensa: 0.8, trato: 0.08, guardia: false },
    montana:  { precio: 1.25, ventaRobado: 1, reputacion: 1.2, investigacion: 0.9, recompensa: 1, trato: -0.06, guardia: false },
    ruinas:   { precio: 0.9, ventaRobado: 1.6, reputacion: 0.35, investigacion: 0.3, recompensa: 0.5, trato: 0, guardia: false },
  },

  /* ---------------------------------------------------------------
   * EL BOSQUE DESPIERTA con los días y con tu afinidad (0 → 1)
   * --------------------------------------------------------------- */
  despertar: {
    porDia: 0.6,                    // peso de los días transcurridos (día final = este valor)
    porAfinidad: 0.5,               // + afinidad con el bosque / 100 × esto (si es positiva)
    niveles: 5,                     // escalones con los que se repinta el terreno
    alcanceRaices: 8,               // casillas que avanzan las raíces sobre otros biomas (al máximo)
    luciernagas: 2.5,               // multiplicador extra de luciérnagas al máximo
    arbolesBrillo: 0.35,            // fracción de árboles del bosque que brillan al máximo
  },

  /* ---------------------------------------------------------------
   * AMBIENTE por bioma (ambiente.js): cantidad de partículas
   * --------------------------------------------------------------- */
  ambiente: {
    motas: 45,                      // polen, luciérnagas, nieve, polvo… en pantalla
    transicion: 1.2,                // s que tarda el ambiente en cambiar al cruzar de bioma
    calorOndulante: 1,              // px de ondulación del aire en el desierto (0 = sin efecto)
    alientoCada: 1.4,               // s entre bocanadas de aliento helado en la montaña
    humoCada: 0.35,                 // s entre bocanadas de humo de cada chimenea visible
  },

  /* ---------------------------------------------------------------
   * ECONOMÍA SENCILLA de los personajes
   * --------------------------------------------------------------- */
  economia: {
    monedasPorDefecto: 6,
    variacionInicial: 0.4,          // ± 40 % de las monedas iniciales según la semilla
  },

  /* ---------------------------------------------------------------
   * EL HOTEL DEL PUEBLO (fase 6A)
   * --------------------------------------------------------------- */
  hotel: {
    precioNoche: 4,                 // monedas por noche (ajustable)
    capacidadCofre: 6,              // huecos del cofre de tu habitación
    recargoSospechoso: 1.5,         // multiplicador si eres sospechoso o tienes mala opinión
    probRoboSiDescuido: 0.12,       // posibilidad de que roben/registren tu cuarto si dejas cosas sin pagar o lejos
    probDelacionPosadera: 0.35,     // posibilidad de que Hortensia/Lalo te delaten si eres buscado
    factorEventoNoche: 0.25,        // riesgo reducido de evento nocturno al dormir en el hotel
  },

  /* ---------------------------------------------------------------
   * EL MERCADO DEL PUEBLO (fase 6A)
   * --------------------------------------------------------------- */
  mercado: {
    diasRotacionRaros: 3,           // cada cuántos días cambian los objetos raros
    diasVendedorAmbulante: 3,       // cada cuántos días visita el mercado el vendedor ambulante
    tensionGuerraArmas: 0.5,        // subida máxima de armas y medicinas con la tensión de guerra
    factorOfertaVenta: 0.08,        // bajada de precio por cada unidad vendida del mismo objeto
    probReconocerRobado: 0.45,      // probabilidad de que un vendedor del pueblo reconozca algo robado
  },

  /* ---------------------------------------------------------------
   * LA GUERRA: Pueblo vs Aldea del Oasis (fase 6B)
   * --------------------------------------------------------------- */
  guerra: {
    tensionInicial: 0.15,           // tensión inicial (usa partida.mundo.tensionGuerra)
    tensionFinal: 0.85,             // tensión objetivo hacia el día 30 si nadie la frena
    curva: 1.35,                    // >1: sube despacio al inicio y se acelera al final
    umbralEscaramuzas: 0.35,        // tensión desde la que empiezan las escaramuzas
    umbralGuerraAbierta: 0.70,      // tensión desde la que estalla la guerra abierta
    azarDiario: 0.05,               // variación diaria con la semilla de la partida
    pesoDirector: 0.12,             // cuánto empuja la tensión del director del mundo
    enfriamientoTregua: 0.04,       // bajada diaria de tensión durante una tregua
    diasTregua: 4,                  // duración por defecto de una tregua
    probEscaramuzaDia: { pazTensa: 0.03, escaramuzas: 0.34, guerraAbierta: 0.68 },
    probBajaEscaramuza: { escaramuzas: 0.14, guerraAbierta: 0.30 },
    probReclutamientoDia: 0.18,
    probDesercionDia: 0.12,
    probEspiaDia: 0.08,
    probRefugiadoDia: 0.12,
    pagoArma: 8,                    // monedas base por entregar un arma a un bando
    pagoMensaje: 6,                 // monedas por entregar un mensaje de guerra
    umbralReputacionBando: { aliado: 40, bienvenido: 15, hostil: -15, enemigo: -40 },
    precioPorReputacionBando: 0.002, // cada punto de reputación de bando ajusta un 0,2 % el precio
    viajeRiesgoGuerra: { pazTensa: 1, escaramuzas: 1.25, guerraAbierta: 1.6, desenlace: 1 },
  },

  /* ---------------------------------------------------------------
   * BANDA DE LOS ROTOS (Ruinas) Y MONTAÑA (fase 6C)
   * --------------------------------------------------------------- */
  banda: {
    umbralAliado: 35,
    umbralHostil: -20,
    descuentoMiembro: 0.2,          // 20 % más barato en el mercado negro
    recargoHostil: 1.35,
    pagoTrafico: 10,                // monedas por aprovechar el tráfico de armas
  },

  /* ---------------------------------------------------------------
   * ESPÍRITU DEL BOSQUE Y ENTRENAMIENTO (fase 6C)
   * --------------------------------------------------------------- */
  espiritu: {
    x: 2064, y: 1084,               // Claro de los susurros
    radio: 32,                      // distancia para hablar con él
    cambioPorTala: -12,             // opinión si se daña el bosque
    cambioPorAyuda: 10,             // opinión si se ayuda al bosque
  },
  entrenamiento: {
    costeMonedas: 4,
    subidaStat: 4,
    tiempo: 1,
  },

  /* ---------------------------------------------------------------
   * FINALES Y FINALES TEMPRANOS (fase 7)
   * --------------------------------------------------------------- */
  finales: {
    probMuerteHeridoEnPelea: 0.25,  // si ya estás herido y fallas un ataque violento
    probMuerteHeridoEnEvento: 0.22, // si ya estás herido y sufres otra herida en amenaza/emboscada
    probEjecucionGrave: 0.45,       // si te arrestan por asesinato/veneno con historial grave
    umbralRecompensaEjecucion: 40,  // recompensa mínima para arriesgarte a ejecución al ser detenido
    destierrosPermanentes: 2,       // zonas con destierro activo simultáneo → destierro permanente
    velocidadEscritura: 95,         // letras por segundo al mostrar la crónica final
  },

  /* ---------------------------------------------------------------
   * FASE DE CORRECCIONES: PUEBLOS, EDIFICIOS, ESCENAS Y REFUGIOS
   * Los DATOS están en datos-pueblos.js, datos-escenas.js y datos-refugios.js;
   * la lógica, en pueblos.js, edificios.js, escenas.js y refugio.js.
   * --------------------------------------------------------------- */
  pueblos: {
    rotuloSeg: 3.2,                 // s que se ve el rótulo grande al entrar en un pueblo
    margenSalida: 1.25,             // × radio: hay que alejarse esto para que vuelva a salir el rótulo
    diaPista: 1,                    // día en que llega la pista sobre el otro pueblo (al amanecer o al entrar)
  },
  edificios: {
    radioPuerta: 22,                // px: a esta distancia de la puerta se abre su menú
    radioLugar: 44,                 // px: quien está así de cerca de su casa «está en casa»
    margenRaton: 2,                 // px de margen al pasar el ratón sobre un edificio
    fundido: 0.45,                  // s que tarda un personaje en desvanecerse al cruzar la puerta
    radioPuertaPersonaje: 10,       // px: un personaje "cruza" la puerta si llega así de cerca
    salirAlLlamar: 6,               // s que se queda en la puerta quien sale a abrirte
    esperaMomentos: 1,              // momentos que gasta "esperar" a que vuelva el dueño
    opinionInvitacion: 25,          // opinión mínima para que te inviten a pasar
    opinionCobijo: 40,              // opinión mínima para que te den cobijo una noche
    probRegistrarDentro: 0.75,      // éxito base de registrar una casa vacía estando dentro
    descubrirRegistrar: 0.18,       // descubrimiento base de registrar dentro (sube si hay alguien)
    probVerteEscondido: 0.2,        // por momento, posibilidad de que los dueños te encuentren escondido
    esconderMomentos: 1,            // momentos que pasas escondido
  },
  escenas: {
    radioVer: 260,                  // px: las escenas entre vecinos se ven si ocurren así de cerca
    radioTestigos: 90,              // px: los vecinos a esta distancia reaccionan (se giran, se asustan…)
    probHuirTestigo: 0.45,          // posibilidad de que un testigo asustado se aparte corriendo
    camaraSuave: 3.2,               // velocidad con la que la cámara se centra en la acción
    maxCola: 4,                     // escenas en espera como mucho (las demás se descartan)
    tensionSeg: 0.9,                // s de tensión antes de ver el resultado de una tirada
    textoFlotanteSeg: 1.6,          // s que dura un texto flotante («−2 monedas»)
    maxParticulas: 120,             // tope de partículas propias de las escenas
    bloquearSeg: 1.2,               // s como mucho que el control queda bloqueado (luego un click la salta)
  },

  /* ---------------------------------------------------------------
   * FASE 9A: ESCENAS DE EVENTO (escenas-evento.js). Lo que se VE antes,
   * durante y después de cada evento. Los DATOS (elenco, guiones,
   * plantillas) están en datos-escenas-evento.js. Nada de esto cambia el
   * resultado de un evento: solo cómo se enseña.
   * --------------------------------------------------------------- */
  escenasEvento: {
    modoPorDefecto: 'completas',    // completas | reducidas | desactivadas (se cambia en el menú)
    maxEntradaSeg: 4.6,             // s como mucho de la escena de entrada (luego se adelanta sola)
    maxResultadoSeg: 4,           // s como mucho de la escena de resultado
    velocidadReducidas: 2.2,        // con «escenas reducidas» todo va así de rápido…
    maxReducidasSeg: 1.4,           //   …y ninguna fase dura más que esto
    vigilanteSeg: 9,                // red de seguridad: una escena colgada se cierra sola a los N s
    salidaSeg: 1.4,                 // s que tardan los actores en marcharse al cerrar el evento
    maxActores: 12,                 // actores temporales a la vez como mucho
    maxParticulas: 220,             // partículas propias de las escenas de evento
    maxBurbujas: 6,                 // burbujas de frase a la vez
    burbujaSeg: 2.2,                // s que dura una burbuja de frase
    burbujaLetras: 46,              // letras como mucho en una burbuja (el resto se corta con «…»)
    velocidadAndar: 42,             // px/s de un actor que camina
    velocidadCorrer: 88,            // px/s de un actor que corre
    distanciaEntrada: 84,           // px: desde dónde suele aparecer un actor que llega
    radioPersonajeReal: 190,        // px: si el personaje real está así de cerca, sale de su sitio
    camaraSuave: 3.6,               // velocidad de la cámara al enfocar la acción
    desplazarPorBarra: 0.16,        // fracción del alto de pantalla que sube la acción con la barra de opciones
    zoomMax: 1.35,                  // zoom máximo de una escena
    huellasDias: 1,                 // días que quedan las huellas en el suelo (rastro, tumba, ceniza…)
    maxHuellas: 24,                 // huellas guardadas como mucho (las más viejas se borran)
    letrasPorParte: 170,            // texto largo en la barra: se parte en trozos de unas N letras
    radioMiniEvento: 220,           // px: mini eventos entre vecinos con burbujas si están así de cerca
  },
  refugio: {
    avisoTarde: true,               // al empezar la tarde, aviso de que se acerca la noche
    probNocheRaso: 0.55,            // posibilidad de una amenaza nocturna si duermes a la intemperie…
    probNocheCamino: 0.7,           //   …y si estás en mitad de un camino
    probNocheZona: { bosque: 1, pueblo: 0.55, desierto: 1.15, montana: 1.2, ruinas: 1.4 },
    radioRefugio: 140,              // px: a esta distancia de un refugio puedes usarlo
    radioCamino: 24,                // px: "en el camino" si hay una casilla de camino tan cerca
    curaDormir: true,               // dormir bajo techo cura las heridas
    momentosHastaAmanecer: { manana: 3, tarde: 2, noche: 1 },
    factorAmanecer: 0.35,           // el riesgo del evento al amanecer, multiplicado si duermes a cubierto
    probRiesgoBuscado: 0.35,        // a cubierto pero buscado: posibilidad de que vengan a por ti
  },

  /* ---------------------------------------------------------------
   * FASE 9B: INTERIORES (interiores.js). Los DATOS (plantillas, muebles,
   * rezos) están en datos-interiores.js.
   * --------------------------------------------------------------- */
  interiores: {
    velocidad: 56,                  // px/s del jugador dentro
    velocidadSigilo: 32,            // px/s si ha entrado a escondidas
    velocidadVecino: 34,            // px/s de quien anda por dentro
    puertaSeg: 0.45,                // s que tarda la puerta en abrirse (o cerrarse)
    cruzarSeg: 0.5,                 // s que tarda en cruzar el umbral
    fundidoSeg: 0.4,                // s del fundido a negro (y otro tanto de vuelta)
    telonSeg: 0.55,                 // s del telón (al entrar a escondidas)
    oscuridad: { manana: 0.22, tarde: 0.36, noche: 0.86 },   // penumbra de una sala sin luces
    oscuridadSigilo: 0.08,          // un poco más oscuro si has entrado a escondidas
    luzAmbiente: { manana: 0.75, tarde: 0.6, noche: 0.12 },  // luz «base» para el sigilo (0..1)
    radioOir: 74,                   // px: quien está despierto te puede notar así de cerca…
    probNotarSeg: 0.1,              //   …con esta probabilidad por segundo (× luz × cercanía)
    factorQuieto: 0.35,             //   …y menos si estás quieto
    radioDespertar: 28,             // px: quien duerme puede despertarse si pasas tan cerca…
    probDespertarSeg: 0.03,         //   …con esta probabilidad por segundo
    graciaSeg: 3,                   // s tras entrar (o esconderte) sin que te noten
    probHuir: 0.55,                 // huir al ser descubierto: base…
    probEsconder: 0.35,             // esconderse: base…
    bonoOscuridad: 0.3,             //   …+ esto × (1 − luz) en ambos casos
    bonoEscondite: 0.2,             //   …+ esto si hay un armario, biombo o trampilla cerca
    radioEscondite: 60,             // px hasta el escondite más cercano
    opinionDescubierto: -20,        // opinión del dueño si te pilla dentro
    opinionHuido: -10,              // …y si te ve escapar
    probLlamarGuardia: 0.6,         // si se asusta, posibilidad de que avise a la guardia
    probCofre: 0.7,                 // abrir un cofre ajeno sin hacer ruido
    probRebuscar: 0.6,              // rebuscar en estantes, sacos y alacenas
    probValioso: 0.55,              // coger algo valioso sin que se note
    probLeer: 0.75,                 // encontrar algo útil en libros, legajos y runas
    probSecreto: 0.5,               // …y que sea un Secreto del Bosque (si el mueble lo guarda)
    ruidoAlFallar: 2.5,             // fallar una tirada hace ruido: × probabilidad de que te noten
    cambiarPuestoSeg: [7, 16],      // s entre cambios de sitio de quien está dentro
    sucesoSeg: [24, 48],            // s entre pequeños sucesos dentro (charla, pelea, inspección)
    probSuceso: 0.45,               // posibilidad de que pase algo cada vez
    cacheMax: 6,                    // salas generadas guardadas en memoria (las demás se descartan)
    categoriasEscena: ['personal', 'historia', 'justicia', 'revelacion', 'suerte', 'social'],   // eventos que se escenifican dentro
    pasosSeg: 0.32,                 // s entre huellas de pasos (a escondidas)
  },

  /* ---------------------------------------------------------------
   * FASE 9C: VIDA AMBIENTAL Y DINAMISMO (vida-ambiental.js, animales.js).
   * Es PRESENTACIÓN: nada de esto cambia el resultado de la partida (no
   * usa el azar de la partida ni toca su estado). Los DATOS (oficios,
   * frases, animales, puestos, campamentos…) están en datos-vida-ambiental.js.
   * --------------------------------------------------------------- */
  vidaAmbiental: {
    calidadPorDefecto: 'completo',  // completo | medio | minimo (se cambia en el menú; se guarda en este navegador)
    claveCalidad: 'mitico.calidadAmbiente',
    radio: 380,                     // px alrededor de la cámara en que se anima la vida (fuera, nada gasta)
    refresco: 0.5,                  // s entre repasos del contexto (mercado, guerra, luto, quién trabaja…)
    presupuesto: {                  // por calidad: lo que puede haber a la vez como mucho
      completo: { figurantes: 34, animales: 42, particulas: 260, burbujas: 5, viento: true, hierba: true, ventanas: true, nubes: true },
      medio:    { figurantes: 16, animales: 20, particulas: 110, burbujas: 3, viento: true, hierba: false, ventanas: true, nubes: false },
      minimo:   { figurantes: 0, animales: 6, particulas: 24, burbujas: 1, viento: false, hierba: false, ventanas: false, nubes: false },
    },
    msMax: 3.5,                     // ms medios por fotograma: si se pasa, recorta figurantes y animales solo
    radioPuesto: 70,                // px: el puesto de trabajo como mucho así de lejos de su sitio (salvo que el oficio diga otro)
    radioGrupo: 46,                 // px: vecinos así de cerca forman un corro y charlan
    charlaCada: [2.5, 6],           // s entre frases de los corros que se ven
    respuestaSeg: 1.3,              // s hasta que contesta el otro
    pregonCada: [5, 11],            // s entre pregones de un mercader
    burbujaSeg: 2.6,                // s que dura una burbuja
    burbujaLetras: 40,              // letras como mucho por burbuja
    velocidadFigurante: 30,         // px/s de los figurantes al andar
    velocidadNino: 54,              // px/s de los niños al jugar
    mercado: { cadaDias: 3, desfase: { robledo: 0, qasira: 1 } },   // día de mercado: dia % cadaDias === desfase
    lutoDias: 3,                    // días de ropa oscura tras la muerte de alguien cercano
    funeralDias: 1,                 // días (contando el de la muerte) en que se le vela junto a la tumba
    relacionDuelo: 45,              // relación mínima para guardar luto (la familia siempre)
    escasez: 38,                    // agua o comida de un bando por debajo de esto: colas y puestos vacíos
    alegriaFiesta: 64,              // alegría media de un pueblo para que haya fiesta en la plaza
    miedoRefugio: 68,               // miedo a partir del cual un vecino se mete en casa al verse amenazado
    tensionProtesta: 0.55,          // tensión de guerra desde la que hay protestas en la plaza
    restosDias: 2,                  // días que quedan objetos tirados tras una pelea o un robo
    maxRestos: 24,
    huirAnimal: 1,                  // multiplica la distancia a la que huyen los animales
  },
  clima: {
    cambio: 0.4,                    // posibilidad de que el tiempo cambie de un momento al siguiente
    transicion: 5,                  // s que tarda un clima nuevo en llegar del todo
    relampagoCada: [3.5, 10],       // s entre relámpagos en una tormenta
    amanecerSeg: 45,                // s que duran los colores del amanecer al empezar la mañana
    atardecerSeg: 80,               // s que tarda la tarde en teñirse del todo de atardecer
    lunaDias: 8,                    // días de un ciclo de la luna (más luz de noche con luna llena)
    efectoVelocidad: true,          // el clima frena un poco al jugador (lluvia, nieve, arena)
  },
});
