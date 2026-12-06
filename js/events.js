'use strict';
/* =====================================================================
 * events.js — CONTENIDO narrativo: eventos, roles ocultos, ventajas de
 * especie, personajes y puntos de interés.
 *
 * Aquí SOLO hay datos. La lógica que los interpreta está en:
 *   state.js  → estado de la partida, condiciones y efectos
 *   engine.js → elegibilidad, pesos, sorteo y tiradas
 *
 * ---------------------------------------------------------------------
 * FORMATO DE UN EVENTO
 * ---------------------------------------------------------------------
 * {
 *   id: 'osoHostil',              // único, sin espacios
 *   titulo: 'Un oso…',
 *   texto: '…',                   // admite {nombre} y {especie}; \n = salto de línea
 *   tipo: 'amenaza',              // amenaza | sobrenatural | suerte | personal | historia
 *   probabilidadBase: 0.5,        // peso base (0-1) frente a los demás eventos elegibles
 *   unaSolaVez: true,             // si es true, no vuelve a salir tras ocurrir
 *   prioritario: false,           // true = evento de historia (p. ej. revelaciones): se
 *                                 //   comprueba al EMPEZAR EL DÍA, antes que los
 *                                 //   aleatorios, tirando su propia probabilidad
 *                                 //   (probabilidadBase + pesoPorContexto, de 0 a 1)
 *   garantizarAlFinal: false,     // (prioritarios) si llega su diaMax sin salir, sale seguro
 *   condiciones: { …CONDICIÓN… }, // cuándo puede ocurrir (ver abajo)
 *   pesoPorContexto: [            // se aplican EN ORDEN sobre el peso base
 *     { si: { momentos: ['noche'] }, multiplicar: 1.5 },
 *     { si: { flags: { robasteAlViajero: true } }, sumar: 0.4 },
 *     { porDia: 0.02 },             // + 0.02 por cada día transcurrido
 *     { porStat: { karma: 0.01 } }, // + valor del stat × factor
 *   ],
 *   opciones: [ …OPCIÓN… ],
 * }
 *
 * CONDICIÓN (todas las claves son opcionales; deben cumplirse todas):
 *   diaMin, diaMax              número de día
 *   momentos: ['manana', 'tarde', 'noche']
 *   zonas: ['bosque']           solo en puntos de interés de esa zona (= bioma:
 *                               bosque, pueblo, desierto, montana, ruinas). Sin
 *                               "zonas" el evento puede salir en cualquier sitio,
 *                               también al empezar el día.
 *   puntos: ['fuentePlaza']     (fase 5) solo en ese punto de interés
 *   especies: ['cuervo']        especie del jugador
 *   rol: 'exiliado'             rol oculto (el jugador no lo ve)
 *   rolRevelado: true | false
 *   stats: { valentia: { min: 10, max: 50 } }
 *   flags: { ayudasteAlZorro: true, monedas: { min: 2 }, robaste: false }
 *          (false también se cumple si la marca no existe)
 *   relaciones: { viajero: { min: 20 } }
 *   eventosVistos: ['id'], eventosNoVistos: ['id']
 *   personajes: {                 (fase 3A) condiciones sobre personajes reales;
 *     grisela: {                  la clave puede ser un id o '@actor'
 *       estados: ['vivo'],        vivo | herido | encarcelado | huido | desaparecido | muerto
 *       opinion: { min: 20 },     lo que piensa del jugador (-100…100)
 *       emociones: { rabia: { min: 50 } },   miedo, rabia, tristeza, alegria, confianza
 *       relaciones: { bartolo: { max: -20 } },
 *       recuerda: { …FILTRO DE RECUERDO… },  ver abajo
 *       marcas: { teDenuncio: false },
 *       presente: true,           está cerca del lugar del evento
 *     },
 *   }
 *   recuerdoFalso: true           el recuerdo del actor no es lo que pasó (rumor deformado)
 *
 * FILTRO DE RECUERDO (todo opcional):
 *   { tipos: ['robo', 'agresion'], autor: 'jugador', objetivo: 'bartolo',
 *     directo: false (solo rumores) | true (solo lo que vio),
 *     minIntensidad: 0.2, minFiabilidad: 0.3, sinMarca: 'agradecido' }
 *   Tipos: saludo, ayuda, favor, regalo, elogio, desaire, acusacion, amenaza,
 *          robo, agresion, asesinato, muerte; desde la fase 3B también cortejo,
 *          reconciliacion, deuda, traicion, chantaje, soborno, encarcelamiento,
 *          huida, nombramiento (ver TIPOS en mente.js)
 *
 * PERSONAJE DEL EVENTO (actor), opcional (fase 3A):
 *   actor: 'grisela'              personaje fijo (debe estar vivo)
 *   actor: {                      o el que mejor encaje:
 *     ids: ['a', 'b'],            solo entre estos (por defecto, todos)
 *     estados: ['vivo'],          (por defecto, solo vivos)
 *     opinion: { max: -35 }, emociones: { rabia: { min: 35 } },
 *     recuerda: { …FILTRO… },     elige al que tenga el recuerdo más vivo
 *     sinMarcas: ['x'],           que NO tenga estas marcas
 *     conMarcas: ['candidato'],   (fase 3B) que SÍ las tenga todas
 *     cercaDe: true,             solo quien esté cerca del lugar del evento
 *     orden: 'odio' | 'aprecio',  si hay varios: el que más te odia / aprecia
 *   }
 *   En los textos: {actor} {actorEspecie} {actorOficio} {recuerdo} {fuente}
 *   En pesoPorContexto: { porActor: { rabia: 0.01, opinion: -0.005 } }
 *   En tiradas: actor: { opinion: 0.004 } (suma valor × factor)
 *   efectosComunes: { …EFECTOS… } se aplican elijas la opción que elijas
 *

 * FASE 4 (objetos):
 *   en CONDICIÓN:  objetos: ['fuego']        llevas algo con esa etiqueta
 *                  reputacion: ['buscado']   cómo te conoce la zona (heroe, desconocido, sospechoso, buscado)
 *   en EFECTOS:    gastarObjeto: 'fuego'     gasta un uso del primero con esa etiqueta
 *                  darObjeto: 'pan' | [ids]  recibes objetos (DatosObjetos)
 *   en OPCIÓN:     oculta: true              si no cumple los requisitos, no aparece
 *   en el evento:  variantes: [{ si: CONDICIÓN, actor, titulo, texto, opciones… }]
 *                  otra versión cuando alguien de quien depende ya no está
 *
 * OPCIÓN:
 * {
 *   texto: 'Huir',
 *   requisitos: { …CONDICIÓN… },  // si no se cumple, el botón sale en gris…
 *   motivo: 'Necesitas provisiones', // …con este motivo (si falta, se genera solo)
 *   oculta: true,                 // …o directamente NO aparece (opciones secretas)
 *   efectos: { …EFECTOS… },       // se aplican siempre al elegirla
 *   resultado: 'Texto tras elegir',
 *   tirada: {                     // opcional: la opción puede salir bien o mal
 *     etiqueta: 'huir',           // la especie puede dar bonus a esta etiqueta
 *     base: 0.6,                  // 60 % de éxito
 *     stats: { valentia: 0.01 },  // +1 % por cada punto de valentía
 *     flags: { herido: -0.15 },   // -15 % si la marca está activa
 *     min: 0.05, max: 0.95,       // límites (por defecto 5 % y 95 %)
 *     exito: { resultado: '…', efectos: { … } },
 *     fallo: { resultado: '…', efectos: { … } },
 *   },
 * }
 *
 * FASE 5 (viajes):
 *   en el evento:  viaje: true    evento de CAMINO: solo sale al viajar de una zona
 *                                 a otra (y nunca en otro sitio). Su ctx.zona es la
 *                                 zona que se está cruzando; ctx.desde / ctx.hacia
 *                                 son la de salida y la de llegada.
 *   en EFECTOS:    revelarMapa: true | 'desierto'   descubre en el mapa la zona
 *                                 del evento (o la indicada)
 *
 * EFECTOS:
 *   stats: { valentia: 5, karma: -3 }  suma (límites -100…100)
 *   flags: { ayudasteAlZorro: true }   asigna el valor
 *   sumarFlags: { monedas: 2 }         suma a una marca numérica (nunca baja de 0)
 *   relaciones: { viajero: 20 }        suma (límites -100…100)
 *   tiempo: 1                          momentos del día que gasta la opción
 *                                      (por defecto 1; dentro de exito/fallo se SUMA)
 *   revelarRol: true                   el jugador descubre su rol oculto
 *   personajes: {                      (fase 3A) la clave puede ser un id o '@actor'
 *     grisela: {
 *       opinion: 10,                   cambia lo que piensa de ti (queda en su memoria)
 *       emociones: { miedo: 20 },      suma a sus emociones (0-100)
 *       relaciones: { bartolo: -10 },  suma a su relación con otro personaje
 *       estado: 'encarcelado', dias: 3,   cambia su estado vital (dias: hasta cuándo)
 *       marcas: { teDenuncio: true },
 *       recuerdo: { fiabilidad: -0.5, marcar: 'agradecido' }, el recuerdo del evento
 *     },
 *   }
 *   suceso: {                          algo que los personajes RECORDARÁN (o una lista)
 *     tipo: 'robo', autor: 'jugador', objetivo: '@actor',
 *     testigos: 'ninguno' | ['petra'] (por defecto: quien esté cerca del lugar),
 *   }
 * ===================================================================== */

const Contenido = (() => {

  /* -------------------------------------------------------------------
   * Relaciones ABSTRACTAS del jugador (-100…100): grupos y seres que no
   * son personajes del mapa. Los personajes reales están en personajes.js
   * y su relación contigo es su "opinión". Viajero y ladrona se mantienen
   * para mostrar bien los guardados de la fase 2.
   * ------------------------------------------------------------------- */
  const PERSONAJES = {
    viajero:  { nombre: 'el viajero del camino' },
    ladrona:  { nombre: 'la ladrona de capucha gris' },
    zorro:    { nombre: 'el zorrito del cepo' },
    espiritu: { nombre: 'el espíritu del claro' },
    pueblos:  { nombre: 'la gente de los pueblos' },
  };

  /* Marcas numéricas que el jugador SÍ ve (panel de estado y resultados).
     El resto de flags son internas y no se muestran. */
  const CONTADORES = {
    monedas: 'Monedas',
    provisiones: 'Provisiones',
  };

  /* -------------------------------------------------------------------
   * Roles ocultos: se sortea uno al empezar la partida. El jugador no lo
   * ve hasta que un evento de revelación se lo cuenta.
   * efectosOcultos.pesoTipo multiplica el peso de los eventos de ese tipo
   * desde el primer día (influencia sutil, aún sin revelar).
   * ------------------------------------------------------------------- */
  const ROLES = [
    {
      id: 'forastero', nombre: 'Forastero sin pasado', peso: 1,
      descripcion: 'Nadie recuerda de dónde vienes. Ni siquiera tú.',
      efectosOcultos: { pesoTipo: { personal: 1.2 } },
    },
    {
      id: 'vinculoBosque', nombre: 'Vínculo secreto con el bosque', peso: 1,
      descripcion: 'Las raíces te conocen desde antes de que nacieras.',
      efectosOcultos: { pesoTipo: { sobrenatural: 1.3 } },
    },
    {
      id: 'exiliado', nombre: 'Exiliado', peso: 1,
      descripcion: 'Te expulsaron de un pueblo por algo que no recuerdas haber hecho.',
      efectosOcultos: { pesoTipo: { amenaza: 1.2 } },
    },
    {
      id: 'heredero', nombre: 'Heredero de una promesa antigua', peso: 1,
      descripcion: 'Alguien de tu sangre juró algo al bosque, y el bosque aún espera.',
      efectosOcultos: { pesoTipo: { historia: 1.2, suerte: 1.1 } },
    },
  ];

  /* -------------------------------------------------------------------
   * Ventaja de cada especie:
   *   stats    → se suman UNA vez al empezar la partida
   *   tiradas  → bonus a las tiradas con esa etiqueta (0.1 = +10 %)
   *   pesoTipo → multiplica el peso de los eventos de ese tipo
   * ------------------------------------------------------------------- */
  const VENTAJAS_ESPECIE = {
    zorro:  { resumen: 'Astuto: huye y engaña con más facilidad.',
              stats: { valentia: 1 }, tiradas: { huir: 0.12, enganar: 0.15 } },
    lobo:   { resumen: 'Leal: los pueblos confían en ti y no te achicas.',
              stats: { lealtadPueblos: 4, valentia: 3 }, tiradas: { luchar: 0.08, perseguir: 0.1 } },
    nutria: { resumen: 'Simpática: caes bien y la suerte te sonríe.',
              stats: { fama: 4, lealtadPueblos: 3 }, tiradas: { convencer: 0.15 }, pesoTipo: { suerte: 1.25 } },
    cuervo: { resumen: 'Observador: ves cosas que otros no ven.',
              stats: { afinidadBosque: 4 }, tiradas: { percibir: 0.15 }, pesoTipo: { sobrenatural: 1.5 } },
    gato:   { resumen: 'Sigiloso: escapas sin que nadie lo note.',
              stats: { afinidadBosque: 2 }, tiradas: { huir: 0.1, destreza: 0.12 } },
    oso:    { resumen: 'Fuerte pero temido: ganas peleas, no amigos.',
              stats: { valentia: 6, lealtadPueblos: -4 }, tiradas: { luchar: 0.2 }, pesoTipo: { amenaza: 0.8 } },
  };

  /* -------------------------------------------------------------------
   * Puntos de interés de PRUEBA (coordenadas del mundo en píxeles; si
   * caen en un sitio no transitable, poi.js los acerca al suelo libre).
   *   zona         → qué eventos con "zonas" pueden salir aquí
   *   probabilidad → posibilidad de que ocurra algo al llegar (0-1)
   *   coste        → momentos del día que cuesta el viaje
   * ------------------------------------------------------------------- */
  const PUNTOS_INTERES = [
    // --- Bosque (los de las fases 1-4, desplazados al centro del mapa) ---
    { id: 'lindero', nombre: 'Lindero del oeste', x: 1416, y: 1344, zona: 'bosque',
      color: '#9fe08a', probabilidad: 1, coste: 1,
      textoTranquilo: 'Los árboles del lindero crujen al viento. Hoy no hay nada más que ver.' },
    { id: 'puente', nombre: 'Puente viejo', x: 1864, y: 1392, zona: 'bosque',
      color: '#ffd27a', probabilidad: 1, coste: 1,
      textoTranquilo: 'El río canta bajo las tablas. Nadie cruza ahora mismo.' },
    { id: 'claroNorte', nombre: 'Claro de los susurros', x: 2072, y: 1096, zona: 'bosque',
      color: '#b9a4ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'El claro está en silencio. Demasiado silencio, quizá.' },
    { id: 'espirituBosque', nombre: 'El Espíritu del Bosque', x: 2064, y: 1084, zona: 'bosque',
      color: '#9cf5c6', probabilidad: 0, coste: 0,
      textoTranquilo: 'Una luz verde y serena late entre las raíces del claro.' },
    { id: 'circuloSur', nombre: 'Círculo de piedras', x: 2328, y: 1784, zona: 'bosque',
      color: '#8fd9ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'Las piedras están frías y cubiertas de musgo. Nada se mueve.' },
    { id: 'encrucijada', nombre: 'Encrucijada del este', x: 2664, y: 1376, zona: 'bosque',
      color: '#ffb07a', probabilidad: 1, coste: 1,
      textoTranquilo: 'Tres caminos, ningún viajero. Solo huellas viejas en el barro.' },
    // --- Pueblo ---
    { id: 'fuentePlaza', nombre: 'Fuente de la plaza', x: 600, y: 1400, zona: 'pueblo',
      color: '#7ad0ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'El agua de la fuente cae sin prisa. Unos niños se salpican y salen corriendo.' },
    { id: 'tablonConcejo', nombre: 'Tablón del concejo', x: 696, y: 1192, zona: 'pueblo',
      color: '#f2d27a', probabilidad: 1, coste: 1,
      textoTranquilo: 'Avisos de siempre: se vende un burro, se busca aprendiz, prohibido pescar en la charca.' },
    { id: 'mercadoPueblo', nombre: 'Mercado del pueblo', x: 824, y: 1496, zona: 'pueblo',
      color: '#ffd27a', probabilidad: 1, coste: 1,
      textoTranquilo: 'Los toldos del mercado ondean al viento. Hoy los puestos están en calma.' },
    { id: 'hotelPueblo', nombre: 'El Hotel del Cruce', x: 872, y: 1272, zona: 'pueblo',
      color: '#e08d9b', probabilidad: 0, coste: 0,
      textoTranquilo: 'El farol del hotel alumbra la entrada.' },
    { id: 'temploPueblo', nombre: 'Templo del pueblo', x: 488, y: 1176, zona: 'pueblo',
      color: '#b9c8ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'Dentro del templo solo se oye el crepitar de las velas y el eco de la campana.' },
    // --- Desierto ---
    { id: 'oasisPalmeras', nombre: 'Palmeras del oasis', x: 3368, y: 1592, zona: 'desierto',
      color: '#8ff0c8', probabilidad: 1, coste: 1,
      textoTranquilo: 'El agua del oasis está tibia. Una lagartija te mira desde una palmera.' },
    { id: 'pozoOasis', nombre: 'Pozo central del Oasis', x: 3376, y: 1648, zona: 'desierto',
      color: '#6fd0c8', probabilidad: 1, coste: 1,
      textoTranquilo: 'Los cántaros tintinean junto al brocal del pozo mientras corre la brisa seca.' },
    { id: 'mercadoOasis', nombre: 'Mercado de caravanas', x: 3344, y: 1616, zona: 'desierto',
      color: '#ffd27a', probabilidad: 1, coste: 1,
      textoTranquilo: 'Especias, telas y odres de agua se apilan bajo los toldos del mercado.' },
    { id: 'almacenAgua', nombre: 'Almacén de agua', x: 3568, y: 1536, zona: 'desierto',
      color: '#5aaabb', probabilidad: 0.7, coste: 1,
      textoTranquilo: 'Las grandes tinajas de barro guardan el agua fresca a la sombra de la cúpula.' },
    { id: 'tiendaJefa', nombre: 'Tienda de la jefa', x: 3424, y: 1424, zona: 'desierto',
      color: '#c9553f', probabilidad: 0.8, coste: 1,
      textoTranquilo: 'El estandarte del Oasis ondea sobre la jaima principal.' },
    { id: 'costillarDuna', nombre: 'Costillar de la duna', x: 3688, y: 1352, zona: 'desierto',
      color: '#f0e0b0', probabilidad: 1, coste: 1,
      textoTranquilo: 'Los huesos de la bestia blanquean al sol. El viento silba entre las costillas.' },
    // --- Montaña ---
    { id: 'cuevaHelada', nombre: 'Boca de la cueva helada', x: 2488, y: 360, zona: 'montana',
      color: '#a8e0ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'De la cueva sale un aire que corta. Los carámbanos gotean despacio.' },
    { id: 'mojonCumbre', nombre: 'Mojón de la cumbre', x: 2824, y: 552, zona: 'montana',
      color: '#ffffff', probabilidad: 1, coste: 1,
      textoTranquilo: 'Desde el mojón se ve medio mundo: el bosque, las dunas, el humo del pueblo.' },
    { id: 'santuarioMontana', nombre: 'Santuario antiguo', x: 2112, y: 240, zona: 'montana',
      color: '#c8d6ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'Las losas grabadas del observatorio antiguo guardan silencio bajo la escarcha.' },
    // --- Ruinas ---
    { id: 'arcoRuinas', nombre: 'Arco de la entrada', x: 2216, y: 2408, zona: 'ruinas',
      color: '#c8c0b0', probabilidad: 1, coste: 1,
      textoTranquilo: 'Bajo el arco hay inscripciones gastadas que nadie sabe leer.' },
    { id: 'mercadoNegro', nombre: 'Mercado negro', x: 2048, y: 2592, zona: 'ruinas',
      color: '#8b6fd6', probabilidad: 0.9, coste: 1,
      textoTranquilo: 'Faroles bajos y lonas oscuras cubren los puestos del mercado negro.' },
    { id: 'bibliotecaHundida', nombre: 'Biblioteca hundida', x: 1608, y: 2664, zona: 'ruinas',
      color: '#d0a8ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'Estantes podridos y legajos mojados. Huele a moho y a siglos.' },
  ];

  /* -------------------------------------------------------------------
   * EVENTOS DE PRUEBA (10 aleatorios + 3 de memoria y rumores + 2 de revelación)
   * Con personajes reales (fase 3A): ladrona, venganzaViajero, viajeroHerido,
   * mercader, gratitud, reprocheRumor y rencor.
   * ------------------------------------------------------------------- */
  const EVENTOS = [
    /* ---------- 1. Amenaza: oso hostil ---------- */
    {
      id: 'osoHostil',
      titulo: 'Un oso entre los helechos',
      tipo: 'amenaza',
      texto: 'Un gruñido sacude los helechos. Un oso enorme, con una cicatriz cruzándole el hocico, te cierra el paso.\nNo parece tener ganas de charlar.',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: { zonas: ['bosque', 'montana'] },
      pesoPorContexto: [
        { si: { momentos: ['noche'] }, multiplicar: 1.4 },
        { si: { stats: { afinidadBosque: { min: 25 } } }, multiplicar: 0.5 }, // el bosque te protege
      ],
      opciones: [
        {
          texto: 'Plantarle cara',
          tirada: {
            etiqueta: 'luchar', base: 0.35, stats: { valentia: 0.012 }, flags: { herido: -0.15 },
            exito: { resultado: 'Te yergues, rugues y no retrocedes ni un paso. El oso duda… y se marcha entre los árboles.',
                     efectos: { stats: { valentia: 6, fama: 4 } } },
            fallo: { resultado: 'Un zarpazo te lanza contra un tronco. Escapas a rastras, con el costado ardiendo.',
                     efectos: { stats: { valentia: -2 }, flags: { herido: true } } },
          },
        },
        {
          texto: 'Huir entre los árboles',
          tirada: {
            etiqueta: 'huir', base: 0.6, stats: { afinidadBosque: 0.01 }, flags: { herido: -0.2 },
            exito: { resultado: 'Zigzagueas entre raíces y rocas hasta que los gruñidos se pierden a lo lejos.',
                     efectos: { stats: { valentia: -1 } } },
            fallo: { resultado: 'Tropiezas con una raíz. El oso te alcanza antes de perder el interés.',
                     efectos: { flags: { herido: true }, tiempo: 1 } },
          },
        },
        {
          texto: 'Ofrecerle tus provisiones',
          requisitos: { flags: { provisiones: { min: 1 } } },
          motivo: 'Necesitas al menos 1 provisión',
          efectos: { stats: { afinidadBosque: 6, karma: 3 }, sumarFlags: { provisiones: -1 } },
          resultado: 'Dejas la comida en el suelo y retrocedes despacio. El oso olfatea, come… y te deja pasar.',
        },
        {
          texto: 'Espantarlo con fuego',
          requisitos: { objetos: ['fuego'] },
          efectos: { gastarObjeto: 'fuego', stats: { valentia: 4, afinidadBosque: -2 } },
          resultado: 'Agitas la llama delante de su hocico. El oso retrocede, gruñe y se pierde entre los helechos.',
        },
        {
          texto: 'Hablarle de oso a oso',
          requisitos: { especies: ['oso'] },
          oculta: true,
          efectos: { stats: { afinidadBosque: 8 }, flags: { amigoDelOso: true } },
          resultado: 'Le hablas en el idioma de los osos. Bufa, se sienta y acaba compartiendo contigo una colmena.',
        },
      ],
    },

    /* ---------- 2. Amenaza: la ladrona (fase 3A: es Grisela, un personaje real) ----------
       Si Grisela muere, huye o está en prisión, este evento deja de ocurrir. */
    {
      id: 'ladrona',
      titulo: 'Una mano en tu bolsa',
      tipo: 'amenaza',
      actor: 'grisela',
      texto: 'Una figura de capucha gris te roza al pasar. Cuando te das cuenta, tu bolsa ya no pesa lo mismo.\nBajo la capucha asoman unos bigotes que conoces: es {actor}, la {actorEspecie} {actorOficio}.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo', 'ruinas'], flags: { ladronaAmiga: false }, personajes: { grisela: { estados: ['vivo'] } } },
      pesoPorContexto: [
        { si: { momentos: ['noche'] }, multiplicar: 1.6 },
        { si: { stats: { fama: { min: 15 } } }, sumar: 0.2 },             // la fama atrae miradas
        { si: { flags: { robasteAlViajero: true } }, multiplicar: 1.5 },   // corre la voz
        { si: { personajes: { grisela: { emociones: { rabia: { min: 40 } } } } }, multiplicar: 1.5 }, // va a por ti
        { porActor: { opinion: -0.004 } },                                 // cuanto peor le caes, más te roba
      ],
      // El robo ocurre elijas lo que elijas: quien esté cerca lo verá
      efectosComunes: { suceso: { tipo: 'robo', autor: 'grisela', objetivo: 'jugador' } },
      opciones: [
        {
          texto: 'Perseguirla',
          tirada: {
            etiqueta: 'perseguir', base: 0.45, stats: { valentia: 0.01 }, flags: { herido: -0.2 },
            exito: { resultado: 'La alcanzas junto al barro. Te devuelve la bolsa con una mueca: «Tienes buenas piernas».',
                     efectos: { stats: { fama: 3, valentia: 2 }, personajes: { grisela: { opinion: -8, emociones: { rabia: 15, miedo: 10 } } } } },
            fallo: { resultado: 'Se escurre por un hueco entre zarzas. Te quedas con las manos vacías y arañazos.',
                     efectos: { sumarFlags: { monedas: -2 }, stats: { valentia: -1 }, personajes: { grisela: { emociones: { alegria: 10 } } } } },
          },
        },
        {
          texto: 'Dejarla ir',
          efectos: { stats: { karma: 2 }, sumarFlags: { monedas: -2 }, personajes: { grisela: { opinion: 4 } }, tiempo: 0 },
          resultado: 'Suspiras. Quizá lo necesite más que tú.',
        },
        {
          texto: 'Convencerla de compartir el camino',
          tirada: {
            etiqueta: 'convencer', base: 0.35, stats: { karma: 0.01, fama: 0.005 }, actor: { opinion: 0.004 },
            exito: { resultado: 'Se ríe, te devuelve la bolsa y te enseña un atajo. «Puede que nos volvamos a ver».',
                     efectos: { personajes: { grisela: { opinion: 25, emociones: { confianza: 10 } } }, flags: { ladronaAmiga: true }, stats: { karma: 3 } } },
            fallo: { resultado: 'No le interesan tus palabras. Desaparece entre la gente con tus monedas.',
                     efectos: { sumarFlags: { monedas: -2 } } },
          },
        },
        {
          texto: 'Gritar «¡Al ladrón!» y llamar a la alcaldesa',
          requisitos: { personajes: { petra: { estados: ['vivo'] } } },
          oculta: true,
          tirada: {
            etiqueta: 'convencer', base: 0.4, stats: { lealtadPueblos: 0.01 },
            exito: { resultado: 'Petra llega resoplando y agarra a Grisela por la capucha. «Tres días a la sombra, a ver si aprendes».\nRecuperas tus monedas. Grisela te mira como solo se mira a quien no se olvida.',
                     efectos: { stats: { lealtadPueblos: 3, karma: -1 },
                                personajes: { grisela: { estado: 'encarcelado', dias: 3, emociones: { rabia: 30 }, marcas: { teDenuncio: true } } },
                                suceso: { tipo: 'acusacion', autor: 'jugador', objetivo: 'grisela' } } },
            fallo: { resultado: 'Para cuando la alcaldesa llega, Grisela ya es una sombra entre los árboles. Y tus monedas, con ella.',
                     efectos: { sumarFlags: { monedas: -2 }, personajes: { grisela: { opinion: -5 } } } },
          },
        },
      ],
    },

    /* ---------- 3. Amenaza: venganza (consecuencia de robar) — fase 3A: Anselmo ----------
       Depende de lo que Anselmo RECUERDA y de su rabia, no solo de una marca. */
    {
      id: 'venganzaViajero',
      titulo: 'El viajero no olvida',
      tipo: 'amenaza',
      actor: { ids: ['anselmo'], recuerda: { tipo: 'robo', autor: 'jugador' } },
      texto: 'Unos pasos te siguen desde hace rato. Cuando te giras, ves a {actor}, el {actorEspecie} al que robaste, con dos amigos y un bastón nudoso.\n«Creo que tienes algo mío».',
      probabilidadBase: 0.6,
      unaSolaVez: true,
      condiciones: { diaMin: 2 },
      pesoPorContexto: [
        { porDia: 0.05 },                                   // cuanto más tarde, más le busca
        { si: { stats: { fama: { min: 10 } } }, multiplicar: 1.5 },
        { porActor: { rabia: 0.012 } },                     // cuanta más rabia, antes viene
      ],
      opciones: [
        {
          texto: 'Devolverle lo robado',
          requisitos: { flags: { monedas: { min: 3 } } },
          motivo: 'Necesitas 3 monedas',
          efectos: { sumarFlags: { monedas: -3 }, stats: { karma: 10 }, personajes: { '@actor': { opinion: 30, emociones: { rabia: -30 } } } },
          resultado: 'Le das las monedas sin mirarle a los ojos. Asiente despacio. «Aún hay algo bueno en ti».',
        },
        {
          texto: 'Pelear',
          tirada: {
            etiqueta: 'luchar', base: 0.3, stats: { valentia: 0.012 }, flags: { herido: -0.15 },
            exito: { resultado: 'Los ahuyentas a golpes. {actor} acaba en el suelo, sangrando. Ganas la pelea, pero la historia correrá por los pueblos.',
                     efectos: { stats: { fama: 5, lealtadPueblos: -6, karma: -4 },
                                suceso: { tipo: 'agresion', autor: 'jugador', objetivo: '@actor' },
                                personajes: { '@actor': { estado: 'herido', dias: 3 } } } },
            fallo: { resultado: 'Te dejan en el suelo y se llevan todo lo que llevabas encima.',
                     efectos: { flags: { herido: true }, sumarFlags: { monedas: -10, provisiones: -10 },
                                suceso: { tipo: 'agresion', autor: '@actor', objetivo: 'jugador' },
                                personajes: { '@actor': { emociones: { rabia: -40, alegria: 15 } } } } },
          },
        },
        {
          texto: 'Pedirle perdón',
          tirada: {
            etiqueta: 'convencer', base: 0.3, stats: { karma: 0.015 }, actor: { confianza: 0.004, rabia: -0.003 },
            exito: { resultado: 'Algo en tu voz le convence. Se marcha murmurando, pero sin levantar el bastón.',
                     efectos: { personajes: { '@actor': { opinion: 10, emociones: { rabia: -20 } } }, stats: { karma: 4 } } },
            fallo: { resultado: '«Las palabras no pagan nada». El bastón te alcanza en el hombro antes de que se vayan.',
                     efectos: { flags: { herido: true }, suceso: { tipo: 'agresion', autor: '@actor', objetivo: 'jugador' } } },
          },
        },
      ],
    },

    /* ---------- 4. Sobrenatural: el fantasma ---------- */
    {
      id: 'fantasma',
      titulo: 'Una silueta sin sombra',
      tipo: 'sobrenatural',
      texto: 'Entre la niebla flota una figura pálida, de ojos como brasas apagadas. No toca el suelo. Te mira como si te conociera.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { diaMin: 3, momentos: ['noche'], zonas: ['bosque', 'ruinas'] },
      pesoPorContexto: [
        { porDia: 0.03 },
        { si: { flags: { hablasteConFantasma: true } }, multiplicar: 0.5 },
      ],
      opciones: [
        {
          texto: 'Preguntarle quién es',
          requisitos: { stats: { valentia: { min: 5 } } },
          efectos: { stats: { afinidadBosque: 5 }, relaciones: { espiritu: 15 }, flags: { hablasteConFantasma: true } },
          resultado: '«Fui como tú, hace mucho», susurra. «El bosque no olvida a quien lo escucha». Luego se deshace en niebla.',
        },
        {
          texto: 'Huir sin mirar atrás',
          tirada: {
            etiqueta: 'huir', base: 0.7,
            exito: { resultado: 'Corres hasta que la niebla se aclara. Cuando miras atrás, no hay nadie.',
                     efectos: { stats: { valentia: -1 } } },
            fallo: { resultado: 'La niebla te envuelve y pierdes el sentido del tiempo. Despiertas helado, mucho después.',
                     efectos: { stats: { valentia: -3 }, flags: { marcadoPorLaNiebla: true }, tiempo: 1 } },
          },
        },
        {
          texto: 'Seguir el rastro de plumas que solo tú ves',
          requisitos: { especies: ['cuervo'] },
          oculta: true,
          efectos: { stats: { afinidadBosque: 8 }, flags: { rastroDelCuervo: true } },
          resultado: 'Hay plumas negras flotando donde estuvo la figura. Te llevan hasta una piedra con tu nombre grabado.',
        },
        {
          texto: 'Responderle en la lengua de las raíces',
          requisitos: { rol: 'vinculoBosque', rolRevelado: true },
          oculta: true,
          efectos: { relaciones: { espiritu: 40 }, flags: { pactoConEspiritu: true }, stats: { afinidadBosque: 10 } },
          resultado: 'Las palabras te salen solas. La figura sonríe por primera vez en siglos y te ofrece su protección.',
        },
      ],
    },

    /* ---------- 5. Sobrenatural: luces errantes ---------- */
    {
      id: 'lucesErrantes',
      titulo: 'Luces que caminan',
      tipo: 'sobrenatural',
      texto: 'Tres lucecitas azules bailan entre los troncos, a la altura de tus ojos. Se alejan un poco… y esperan.',
      probabilidadBase: 0.2,
      unaSolaVez: false,
      condiciones: { diaMin: 6, momentos: ['tarde', 'noche'] },
      pesoPorContexto: [
        { porDia: 0.01 },
        { si: { stats: { afinidadBosque: { min: 15 } } }, multiplicar: 1.5 },
      ],
      opciones: [
        {
          texto: 'Seguirlas',
          tirada: {
            etiqueta: 'percibir', base: 0.4, stats: { afinidadBosque: 0.015 },
            exito: { resultado: 'Te guían hasta un hueco en un roble viejo, lleno de monedas antiguas.',
                     efectos: { sumarFlags: { monedas: 3 }, stats: { afinidadBosque: 4 } } },
            fallo: { resultado: 'Las luces se apagan de golpe. Tardas horas en encontrar el camino de vuelta.',
                     efectos: { stats: { valentia: -1 }, tiempo: 1 } },
          },
        },
        {
          texto: 'Ignorarlas',
          efectos: { tiempo: 0 },
          resultado: 'Sigues tu camino. Las luces te observan marchar, un poco decepcionadas.',
        },
        {
          texto: 'Alzar el amuleto',
          requisitos: { objetos: ['amuleto'] },
          efectos: { stats: { afinidadBosque: 8 }, sumarFlags: { monedas: 4 }, darObjeto: 'hierbas' },
          resultado: 'El amuleto late y las luces se acercan, mansas. Te dejan a los pies un regalo del bosque.',
        },
        {
          texto: 'Soplar para apagarlas',
          efectos: { stats: { karma: -4, afinidadBosque: -6 } },
          resultado: 'Se apagan con un chasquido triste. El bosque entero parece contener la respiración.',
        },
      ],
    },

    /* ---------- 6. Suerte: hallazgo afortunado ---------- */
    {
      id: 'hallazgo',
      titulo: 'Algo brilla en el barro',
      tipo: 'suerte',
      texto: 'Al apartar unas hojas encuentras un hatillo olvidado: unas monedas y un poco de pan todavía tierno.',
      probabilidadBase: 0.3,
      unaSolaVez: false,
      condiciones: { momentos: ['manana', 'tarde'] },
      pesoPorContexto: [
        { porStat: { karma: 0.005 } },   // el buen karma atrae la buena suerte
      ],
      opciones: [
        {
          texto: 'Quedártelo',
          efectos: { sumarFlags: { monedas: 3 }, darObjeto: 'pan', tiempo: 0 },
          resultado: 'Lo guardas en tu bolsa. Hoy el bosque es generoso.',
        },
        {
          texto: 'Dejarlo para quien lo necesite',
          efectos: { stats: { karma: 5 }, tiempo: 0 },
          resultado: 'Lo cuelgas de una rama, bien visible. Alguien lo encontrará.',
        },
        {
          texto: 'Buscar a su dueño',
          tirada: {
            etiqueta: 'percibir', base: 0.5, stats: { lealtadPueblos: 0.01 },
            exito: { resultado: 'Una anciana del pueblo cercano llora al verlo. Pronto todo el mundo habla de ti.',
                     efectos: { stats: { lealtadPueblos: 6, fama: 3, karma: 3 }, relaciones: { pueblos: 15 } } },
            fallo: { resultado: 'Preguntas y preguntas, pero nadie lo reclama. Al final te lo quedas.',
                     efectos: { sumarFlags: { monedas: 3 }, tiempo: 1 } },
          },
        },
      ],
    },

    /* ---------- 7. Personal: el viajero herido — fase 3A: es Anselmo ----------
       Lo que hagas queda en su memoria (y en la de quien lo vea). */
    {
      id: 'viajeroHerido',
      titulo: 'Un viajero en la cuneta',
      tipo: 'personal',
      actor: 'anselmo',
      texto: 'Junto al camino está {actor}, un {actorEspecie} {actorOficio}, con la pierna vendada a toda prisa. Su bolsa, abultada, descansa a su lado.\n«¿Me ayudas a llegar al próximo pueblo?»',
      probabilidadBase: 0.55,
      unaSolaVez: true,
      condiciones: {},
      pesoPorContexto: [
        { si: { stats: { karma: { min: 10 } } }, multiplicar: 1.3 },
      ],
      opciones: [
        {
          texto: 'Ayudarle a caminar',
          efectos: { stats: { karma: 8, lealtadPueblos: 3 }, flags: { ayudasteAlViajero: true },
                     suceso: { tipo: 'favor', autor: 'jugador', objetivo: '@actor' } },
          resultado: 'Le sostienes durante horas. Al llegar, te estrecha la mano: «No olvidaré tu nombre, {nombre}».',
        },
        {
          texto: 'Seguir tu camino',
          efectos: { stats: { karma: -2 }, personajes: { '@actor': { opinion: -5, emociones: { tristeza: 10 } } }, tiempo: 0 },
          resultado: 'Miras al frente y apuras el paso. Sus quejidos te acompañan un buen rato.',
        },
        {
          texto: 'Robarle mientras descansa',
          efectos: { stats: { karma: -12 }, sumarFlags: { monedas: 4 }, flags: { robasteAlViajero: true },
                     suceso: { tipo: 'robo', autor: 'jugador', objetivo: '@actor' } },
          resultado: 'Esperas a que cierre los ojos y te llevas la bolsa. Pesa bastante… y la conciencia, más.',
        },
        {
          texto: 'Mostrarle el sello de tu linaje',
          requisitos: { rol: 'heredero', rolRevelado: true },
          oculta: true,
          efectos: { stats: { fama: 8 }, flags: { aliadoDelViajero: true },
                     personajes: { '@actor': { opinion: 40 } },
                     suceso: { tipo: 'elogio', autor: '@actor', objetivo: 'jugador' } },
          resultado: 'Palidece al ver el sello. «Mi abuelo sirvió a los tuyos». Promete correr la voz de tu regreso.',
        },
      ],
    },

    /* ---------- 8. Personal: el zorro en el cepo ---------- */
    {
      id: 'zorroAtrapado',
      titulo: 'Un gemido en la maleza',
      tipo: 'personal',
      texto: 'Un zorrito muy joven tiene la pata atrapada en un cepo oxidado. Te enseña los dientes, temblando.',
      probabilidadBase: 0.5,
      unaSolaVez: true,
      condiciones: { zonas: ['bosque'], momentos: ['manana', 'tarde'] },
      pesoPorContexto: [],
      opciones: [
        {
          texto: 'Abrir el cepo con cuidado',
          tirada: {
            etiqueta: 'destreza', base: 0.55, stats: { afinidadBosque: 0.01 },
            exito: { resultado: 'El cepo cede. El zorrito te mira un instante antes de desaparecer cojeando.',
                     efectos: { flags: { ayudasteAlZorro: true }, stats: { afinidadBosque: 8, karma: 4 }, relaciones: { zorro: 30 } } },
            fallo: { resultado: 'El cepo salta y te muerde la mano. Aun así, el zorrito consigue soltarse.',
                     efectos: { flags: { ayudasteAlZorro: true, herido: true }, stats: { afinidadBosque: 5 }, relaciones: { zorro: 15 } } },
          },
        },
        {
          texto: 'Forzar el cepo con una herramienta',
          requisitos: { objetos: ['herramienta'] },
          efectos: { gastarObjeto: 'herramienta', flags: { ayudasteAlZorro: true }, stats: { afinidadBosque: 8, karma: 4 }, relaciones: { zorro: 30 } },
          resultado: 'Haces palanca con cuidado y el muelle cede sin morder. El zorrito sale cojeando y vuelve la cabeza antes de irse.',
        },
        {
          texto: 'Dejarlo estar',
          efectos: { stats: { karma: -3, afinidadBosque: -4 }, tiempo: 0 },
          resultado: 'No es asunto tuyo. El gemido se apaga a tu espalda.',
        },
        {
          texto: 'Llevártelo para venderlo',
          efectos: { stats: { karma: -8, afinidadBosque: -10 }, sumarFlags: { monedas: 2 }, flags: { traicionasteAlZorro: true }, relaciones: { zorro: -60 } },
          resultado: 'Un comerciante te da dos monedas por él. Esa noche, el bosque suena distinto.',
        },
      ],
    },

    /* ---------- 9. Suerte: mercader ambulante — fase 3A: es Bartolo ---------- */
    {
      id: 'mercader',
      titulo: 'El carro de {actor}',
      tipo: 'suerte',
      actor: 'bartolo',
      // Fase 4: sin Bartolo, su hijo se queda con el carro
      variantes: [{
        si: { personajes: { bartolo: { estados: ['muerto', 'huido', 'desaparecido'] } } },
        actor: 'tobias',
        titulo: 'El carro sin su dueño',
        texto: 'El carro de colores avanza despacio. Quien lo guía es {actor}, que no sonríe como antes.\n«Alguien tiene que seguir con esto. ¿Necesitas provisiones?»',
        pesoPorContexto: [],
        opciones: [
          { texto: 'Comprar provisiones (2 monedas)', requisitos: { flags: { monedas: { min: 2 } } }, motivo: 'Necesitas 2 monedas',
            efectos: { sumarFlags: { monedas: -2, provisiones: 1 }, personajes: { '@actor': { opinion: 3 } }, tiempo: 0 },
            resultado: 'Cuenta las monedas dos veces, como hacía su padre.' },
          { texto: 'Despedirte', efectos: { tiempo: 0 }, resultado: 'El carro se aleja en silencio.' },
        ],
      }],
      texto: 'Un carro pintado de colores chirría por el camino. {actor}, el {actorEspecie} {actorOficio}, te saluda con el sombrero.\n«¡Provisiones frescas, a buen precio!»',
      probabilidadBase: 0.25,
      unaSolaVez: false,
      condiciones: { momentos: ['manana', 'tarde'] },
      pesoPorContexto: [
        { si: { flags: { monedas: { min: 2 } } }, multiplicar: 1.3 },
        { si: { personajes: { bartolo: { opinion: { max: -40 } } } }, multiplicar: 0.2 }, // te evita
        { si: { personajes: { bartolo: { opinion: { min: 30 } } } }, multiplicar: 1.4 },  // te busca
      ],
      opciones: [
        {
          texto: 'Comprar provisiones (2 monedas)',
          requisitos: { flags: { monedas: { min: 2 } } },
          motivo: 'Necesitas 2 monedas',
          efectos: { sumarFlags: { monedas: -2, provisiones: 1 }, personajes: { '@actor': { opinion: 3, emociones: { alegria: 6 } } }, tiempo: 0 },
          resultado: 'Te llevas un saquito de nueces, queso y pan duro. Huele a gloria.',
        },
        {
          texto: 'Regatear',
          tirada: {
            etiqueta: 'convencer', base: 0.45, stats: { fama: 0.01 }, actor: { opinion: 0.003 },
            exito: { resultado: '«¡Me arruinas!», protesta riendo. Te da provisiones casi regaladas.',
                     efectos: { sumarFlags: { provisiones: 1, monedas: -1 } } },
            fallo: { resultado: 'Se ofende y sigue su camino. Oyes cómo se queja de ti en el siguiente pueblo.',
                     efectos: { stats: { lealtadPueblos: -2 }, suceso: { tipo: 'desaire', autor: 'jugador', objetivo: '@actor' } } },
          },
        },
        {
          texto: 'Pedirle fiado',
          requisitos: { personajes: { bartolo: { opinion: { min: 35 } } } },
          efectos: { sumarFlags: { provisiones: 1 }, personajes: { '@actor': { emociones: { confianza: -3 } } }, tiempo: 0 },
          resultado: '«Por ser tú…», gruñe, y apunta tu nombre en una libreta grasienta. «Pero no me hagas perseguirte».',
        },
        {
          texto: 'Despedirte',
          efectos: { tiempo: 0 },
          resultado: 'El carro se aleja traqueteando y cantando.',
        },
      ],
    },

    /* ---------- 10. Personal: el regalo del zorro (consecuencia) ---------- */
    {
      id: 'regaloDelZorro',
      titulo: 'Huellas pequeñas',
      tipo: 'personal',
      texto: 'Al despertar encuentras huellas pequeñas alrededor de ti… y el zorrito del cepo, ya curado, sentado a tu lado con algo en la boca.',
      probabilidadBase: 0.5,
      unaSolaVez: true,
      condiciones: { flags: { ayudasteAlZorro: true } },
      pesoPorContexto: [
        { porDia: 0.03 },
        { si: { relaciones: { zorro: { min: 25 } } }, multiplicar: 1.5 },
      ],
      opciones: [
        {
          texto: 'Aceptar su regalo',
          efectos: { sumarFlags: { provisiones: 2 }, relaciones: { zorro: 10 }, stats: { afinidadBosque: 5 }, tiempo: 0 },
          resultado: 'Deja a tus pies un panal de miel silvestre y se marcha moviendo la cola.',
        },
        {
          texto: 'Pedirle que te enseñe el bosque',
          efectos: { flags: { guiaDelZorro: true }, relaciones: { zorro: 20 }, stats: { afinidadBosque: 8 } },
          resultado: 'Pasáis la mañana juntos. Te enseña senderos que ningún mapa recoge.',
        },
      ],
    },

    /* =================================================================
     * EVENTOS QUE NACEN DE LA MEMORIA Y LOS RUMORES (fase 3A)
     * Su protagonista no es fijo: es quien recuerda (o ha oído) algo.
     * ================================================================= */

    /* ---------- 13. Personal: alguien te agradece algo ---------- */
    {
      id: 'gratitud',
      titulo: '{actor} no lo ha olvidado',
      tipo: 'personal',
      // Quien recuerde con fuerza algo bueno que hiciste (a él o delante de él)
      actor: {
        recuerda: { tipos: ['ayuda', 'favor', 'regalo'], autor: 'jugador', minIntensidad: 0.25, sinMarca: 'agradecido' },
        opinion: { min: 15 },
      },
      texto: '{actor} te sale al paso con una sonrisa que no le conocías.\n«No he olvidado que {recuerdo}. Toma, es poco, pero es de corazón».',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { diaMin: 2 },
      pesoPorContexto: [
        { porActor: { opinion: 0.006 } },   // cuanto más te aprecia, antes viene a darte las gracias
      ],
      opciones: [
        {
          texto: 'Aceptar su regalo',
          efectos: { sumarFlags: { provisiones: 1, monedas: 1 }, tiempo: 0,
                     personajes: { '@actor': { recuerdo: { marcar: 'agradecido' }, emociones: { alegria: 10 } } } },
          resultado: 'Te deja en las manos un pañuelo atado con frutos secos y un par de monedas. «Que te aproveche, {nombre}».',
        },
        {
          texto: 'Decirle que no hace falta',
          efectos: { stats: { karma: 3 }, tiempo: 0,
                     personajes: { '@actor': { recuerdo: { marcar: 'agradecido' }, opinion: 8, emociones: { confianza: 8 } } } },
          resultado: '«Pues entonces te debo una», insiste. Y por cómo lo dice, va en serio.',
        },
        {
          texto: 'Pedirle que hable bien de ti',
          efectos: { stats: { fama: 3 }, tiempo: 0,
                     personajes: { '@actor': { recuerdo: { marcar: 'agradecido' } } },
                     suceso: { tipo: 'elogio', autor: '@actor', objetivo: 'jugador' } },
          resultado: '«Eso está hecho». Y lo cumple: desde hoy cuenta a quien quiera oírle lo buena gente que eres.',
        },
      ],
    },

    /* ---------- 14. Personal: alguien te reprocha un rumor ---------- */
    {
      id: 'reprocheRumor',
      titulo: 'Lo que se dice de ti',
      tipo: 'personal',
      // Quien haya OÍDO (no visto) algo feo sobre ti y se lo crea un poco
      actor: {
        recuerda: { tipos: ['robo', 'agresion', 'amenaza', 'desaire', 'acusacion', 'asesinato'], autor: 'jugador',
                    directo: false, minFiabilidad: 0.2, sinMarca: 'reprochado' },
      },
      texto: '{actor} se planta delante de ti con los brazos cruzados.\n«{fuente} me ha contado que {recuerdo}. ¿Es eso verdad?»',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: {},
      pesoPorContexto: [
        { porActor: { rabia: 0.008 } },
      ],
      opciones: [
        {
          texto: 'Negarlo todo',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'convencer', base: 0.35, stats: { karma: 0.01 }, actor: { confianza: 0.005 },
            exito: { resultado: 'Te mira largo rato… y acaba encogiéndose de hombros. «Ya decía yo que {fuente} exageraba».',
                     efectos: { personajes: { '@actor': { recuerdo: { fiabilidad: -0.6, marcar: 'reprochado' }, emociones: { confianza: 4 } } } } },
            fallo: { resultado: '«Mientes fatal, {nombre}». Se da media vuelta sin despedirse.',
                     efectos: { personajes: { '@actor': { recuerdo: { fiabilidad: 0.3, marcar: 'reprochado' }, opinion: -8, emociones: { rabia: 10 } } } } },
          },
        },
        {
          texto: 'Demostrar que no fue así',
          requisitos: { recuerdoFalso: true },
          oculta: true,   // solo aparece si el rumor está deformado
          efectos: { tiempo: 0,
                     personajes: { '@actor': { recuerdo: { fiabilidad: -1, marcar: 'reprochado' }, opinion: 10,
                                               emociones: { confianza: 8 }, relaciones: { '@fuenteId': -15 } } } },
          resultado: 'Le cuentas cómo fue de verdad, con detalles que nadie se inventaría. Se le encienden las orejas.\n«No volveré a creer a {fuente} tan deprisa».',
        },
        {
          texto: 'Admitirlo',
          efectos: { stats: { karma: 2 }, tiempo: 0,
                     personajes: { '@actor': { recuerdo: { fiabilidad: 1, marcar: 'reprochado' }, emociones: { confianza: 6, rabia: 5 } } } },
          resultado: '«Al menos no me mientes a la cara». No te perdona, pero algo ha cambiado en su forma de mirarte.',
        },
        {
          texto: 'Amenazarle para que no lo vaya contando',
          efectos: { stats: { karma: -4 }, tiempo: 0,
                     personajes: { '@actor': { recuerdo: { marcar: 'reprochado' } } },
                     suceso: { tipo: 'amenaza', autor: 'jugador', objetivo: '@actor' } },
          resultado: 'Le hablas muy bajo y muy cerca. Retrocede, sin color en la cara. Callará… al menos delante de ti.',
        },
      ],
    },

    /* ---------- 15. Amenaza: alguien que te odia viene a por ti ---------- */
    {
      id: 'rencor',
      titulo: 'Cuentas pendientes',
      tipo: 'amenaza',
      // El que más te odie de entre los que te odian con rabia
      actor: { opinion: { max: -35 }, emociones: { rabia: { min: 32 } }, orden: 'odio' },
      texto: '{actor} te cierra el paso. Le tiembla la voz de pura rabia.\n«Sé lo que hiciste: {recuerdo}. Y vas a pagarlo».',
      probabilidadBase: 0.3,
      unaSolaVez: false,
      condiciones: {},
      pesoPorContexto: [
        { porActor: { rabia: 0.01, opinion: -0.006 } },   // si te odia, la venganza es más probable
        { si: { momentos: ['noche'] }, multiplicar: 1.3 },
      ],
      opciones: [
        {
          texto: 'Plantarle cara',
          tirada: {
            etiqueta: 'luchar', base: 0.45, stats: { valentia: 0.012 }, flags: { herido: -0.15 }, actor: { valentia: -0.3 },
            exito: { resultado: 'Forcejeáis en el barro. Al final es {actor} quien acaba en el suelo, sin aliento, y se aleja cojeando.',
                     efectos: { stats: { valentia: 4, karma: -3 },
                                suceso: { tipo: 'agresion', autor: 'jugador', objetivo: '@actor' },
                                personajes: { '@actor': { estado: 'herido', dias: 2, emociones: { miedo: 20, rabia: -20 } } } } },
            fallo: { resultado: 'Te pilla por sorpresa. Cuando por fin te levantas, ya se ha ido, y te duele hasta el orgullo.',
                     efectos: { flags: { herido: true },
                                suceso: { tipo: 'agresion', autor: '@actor', objetivo: 'jugador' },
                                personajes: { '@actor': { emociones: { rabia: -35, alegria: 10 } } } } },
          },
        },
        {
          texto: 'Pedirle perdón',
          tirada: {
            etiqueta: 'convencer', base: 0.25, stats: { karma: 0.01 }, actor: { confianza: 0.005, rencor: -0.25 },
            exito: { resultado: 'No te perdona del todo, pero baja los puños. «No vuelvas a cruzarte en mi camino».',
                     efectos: { personajes: { '@actor': { opinion: 20, emociones: { rabia: -30 } } } } },
            fallo: { resultado: '«¿Perdón?». Te escupe a los pies y se marcha dando zancadas.',
                     efectos: { personajes: { '@actor': { opinion: -5, emociones: { rabia: 10 } } } } },
          },
        },
        {
          texto: 'Huir',
          tirada: {
            etiqueta: 'huir', base: 0.65, stats: { afinidadBosque: 0.005 },
            exito: { resultado: 'Echas a correr y no paras hasta dejar de oír sus pasos. Esto no ha terminado.',
                     efectos: { stats: { valentia: -2 } } },
            fallo: { resultado: 'Te alcanza a los pocos pasos. Un empujón, un golpe, y te deja en el suelo.',
                     efectos: { flags: { herido: true },
                                suceso: { tipo: 'agresion', autor: '@actor', objetivo: 'jugador' },
                                personajes: { '@actor': { emociones: { rabia: -30 } } } } },
          },
        },
      ],
    },

    /* ---------- 11. Revelación: el exiliado ---------- */
    {
      id: 'revelacionExiliado',
      titulo: 'El estandarte de Valdehondo',
      tipo: 'historia',
      texto: 'Un mensajero con el estandarte de Valdehondo se detiene en seco al verte. Su cara pasa del asombro al desprecio.\n«Tú… Te desterraron hace tres inviernos. ¿Cómo te atreves a volver?»\nDe golpe, recuerdas el portón cerrándose a tu espalda.',
      probabilidadBase: 0.25,
      prioritario: true,
      garantizarAlFinal: true,
      unaSolaVez: true,
      condiciones: { rol: 'exiliado', rolRevelado: false, diaMin: 5, diaMax: 9 },
      pesoPorContexto: [
        { porDia: 0.06 },
      ],
      opciones: [
        {
          texto: 'Admitirlo con la cabeza alta',
          efectos: { revelarRol: true, stats: { valentia: 6, lealtadPueblos: -8 }, relaciones: { pueblos: -20 }, flags: { exilioAceptado: true } },
          resultado: '«Sí. Soy yo. Y no he vuelto a pedir perdón». El mensajero escupe al suelo y se marcha.\nYa no hay vuelta atrás: eres un exiliado.',
        },
        {
          texto: 'Negarlo todo',
          efectos: { revelarRol: true, stats: { karma: -3 }, flags: { exilioNegado: true } },
          resultado: 'Le dices que se confunde. No te cree, pero se va.\nTú sí sabes la verdad: eres un exiliado.',
        },
      ],
    },

    /* ---------- 12. Revelación: vínculo con el bosque ---------- */
    {
      id: 'revelacionVinculo',
      titulo: 'Las raíces te llaman',
      tipo: 'historia',
      texto: 'Al amanecer, las raíces del suelo se mueven bajo tus patas, suaves como dedos. Una voz antigua, hecha de hojas, pronuncia un nombre que no es el tuyo… y que, sin embargo, reconoces.\n«Criatura del bosque. Por fin despiertas».',
      probabilidadBase: 0.3,
      prioritario: true,
      garantizarAlFinal: true,
      unaSolaVez: true,
      condiciones: { rol: 'vinculoBosque', rolRevelado: false, diaMin: 4, diaMax: 10 },
      pesoPorContexto: [
        { porDia: 0.06 },
        { porStat: { afinidadBosque: 0.01 } },
      ],
      opciones: [
        {
          texto: 'Escuchar a la voz',
          efectos: { revelarRol: true, stats: { afinidadBosque: 15 }, relaciones: { espiritu: 20 }, flags: { escuchasteAlBosque: true } },
          resultado: 'Te habla de un pacto sellado antes de tu nacimiento. Tu sangre y el bosque son una sola cosa.\nTienes un vínculo secreto con el bosque.',
        },
        {
          texto: 'Resistirte',
          efectos: { revelarRol: true, stats: { valentia: 5, afinidadBosque: -5 }, flags: { rechazasteAlBosque: true } },
          resultado: 'Arrancas las patas de entre las raíces. La voz calla, paciente. Sabes que volverá.\nTienes un vínculo secreto con el bosque, lo quieras o no.',
        },
      ],
    },

    /* =================================================================
     * EVENTOS DE LA VIDA AUTÓNOMA (fase 3B)
     * ================================================================= */

    /* ---------- 17. Personal: un candidato a un cargo vacante pide tu apoyo ---------- */
    {
      id: 'campanaCandidato',
      titulo: '{actor} quiere tu apoyo',
      tipo: 'personal',
      // vida.js marca a los aspirantes con "candidato" mientras dura la disputa
      actor: { conMarcas: ['candidato'], sinMarcas: ['pidioApoyo'], orden: 'aprecio' },
      texto: '{actor}, el {actorEspecie} {actorOficio}, te sale al paso con el pecho hinchado.\n«Ya sabrás que hay un puesto vacante y que me presento. Los vecinos te escuchan, {nombre}. Si hablas bien de mí, no lo olvidaré».',
      probabilidadBase: 0.6,
      unaSolaVez: false,
      condiciones: { momentos: ['manana', 'tarde'] },
      pesoPorContexto: [
        { porStat: { fama: 0.01 } },          // cuanto más famoso, más te buscan
      ],
      opciones: [
        {
          texto: 'Darle tu apoyo',
          efectos: { stats: { fama: 2 }, tiempo: 0,
                     personajes: { '@actor': { opinion: 12, emociones: { alegria: 10 }, marcas: { apoyoJugador: true, pidioApoyo: true } } } },
          resultado: '«¡Así me gusta!». Esa misma tarde le oyes repetir tu nombre en cada corrillo.',
        },
        {
          texto: 'Pedirle algo a cambio',
          tirada: {
            etiqueta: 'convencer', base: 0.45, stats: { fama: 0.01 }, actor: { opinion: 0.004 },
            exito: { resultado: 'Te mira de arriba abajo y te pone tres monedas en la mano. «Ni una palabra de esto».',
                     efectos: { sumarFlags: { monedas: 3 }, stats: { karma: -3 },
                                personajes: { '@actor': { marcas: { apoyoJugador: true, pidioApoyo: true } } } } },
            fallo: { resultado: '«¿Me tomas por tonto?». Se marcha muy ofendido y no se calla lo que le has pedido.',
                     efectos: { stats: { fama: -2 },
                                personajes: { '@actor': { opinion: -10, marcas: { pidioApoyo: true } } },
                                suceso: { tipo: 'desaire', autor: 'jugador', objetivo: '@actor' } } },
          },
        },
        {
          texto: 'No meterte en política',
          efectos: { tiempo: 0, personajes: { '@actor': { opinion: -4, marcas: { pidioApoyo: true } } } },
          resultado: '«Tú te lo pierdes», gruñe. Y se va a buscar votos a otra parte.',
        },
      ],
    },

    /* =================================================================
     * FASE 5: EVENTOS DE PRUEBA DE LOS PUNTOS DE INTERÉS NUEVOS
     * (uno por punto; "puntos" hace que solo salgan allí)
     * ================================================================= */
    {
      id: 'pozoDeseos',
      titulo: 'La fuente de los deseos',
      tipo: 'suerte',
      texto: 'Al fondo de la fuente brillan decenas de monedas. Dicen en el pueblo que, si tiras una y pides algo de corazón, la fuente escucha.',
      probabilidadBase: 0.6,
      condiciones: { puntos: ['fuentePlaza'] },
      opciones: [
        {
          texto: 'Tirar una moneda y pedir un deseo',
          requisitos: { flags: { monedas: { min: 1 } } },
          motivo: 'Necesitas 1 moneda',
          efectos: { sumarFlags: { monedas: -1 }, tiempo: 0 },
          tirada: {
            etiqueta: 'suerte', base: 0.5, stats: { karma: 0.005 },
            exito: { resultado: 'La moneda cae girando… y al tocar el fondo, la superficie se queda quieta como un espejo. Te sientes ligero.',
                     efectos: { stats: { karma: 3, fama: 1 }, flags: { deseoPedido: true } } },
            fallo: { resultado: 'Plof. Nada. Un niño se ríe de ti desde el borde de la plaza.',
                     efectos: { stats: { fama: -1 } } },
          },
        },
        {
          texto: 'Pescar alguna moneda cuando nadie mire',
          tirada: {
            etiqueta: 'destreza', base: 0.5, flags: { herido: -0.1 },
            exito: { resultado: 'Metes la mano rápido y sacas tres monedas mojadas. Nadie lo ha visto. Eso crees.',
                     efectos: { sumarFlags: { monedas: 3 }, stats: { karma: -4 } } },
            fallo: { resultado: '«¡Eh, tú!». Una vecina te ha visto con el brazo en el agua. Esto se va a saber.',
                     efectos: { stats: { karma: -3, fama: -4 }, relaciones: { pueblos: -5 } } },
          },
        },
        { texto: 'Seguir tu camino', efectos: { tiempo: 0 }, resultado: 'Los deseos, mejor guardárselos.' },
      ],
    },
    {
      id: 'pregonPueblo',
      titulo: 'Un pregón en el tablón',
      tipo: 'personal',
      texto: 'Un pregonero clava un pergamino nuevo en el tablón y lo lee a voz en grito: el concejo busca a alguien de fiar para un recado al otro lado del bosque.',
      probabilidadBase: 0.6,
      condiciones: { puntos: ['tablonConcejo'] },
      variantes: [
        {
          si: { reputacion: ['buscado', 'sospechoso'] },
          titulo: 'Tu cara en el tablón',
          texto: 'Entre los avisos hay un dibujo a carboncillo que se te parece demasiado. Debajo pone «SE BUSCA». El pregonero aún no te ha mirado.',
          opciones: [
            {
              texto: 'Arrancar el aviso',
              tirada: {
                etiqueta: 'destreza', base: 0.55,
                exito: { resultado: 'Lo arrugas y te lo guardas antes de que nadie se dé cuenta.', efectos: { stats: { karma: -1 } } },
                fallo: { resultado: 'El pregonero te ve hacerlo y empieza a gritar. Sales de la plaza a toda prisa.',
                         efectos: { stats: { fama: -5 }, relaciones: { pueblos: -6 } } },
              },
            },
            { texto: 'Bajar la cabeza y marcharte', efectos: { tiempo: 0 }, resultado: 'Te alejas con la capucha calada. Por ahora.' },
          ],
        },
      ],
      opciones: [
        {
          texto: 'Ofrecerte para el recado',
          efectos: { stats: { fama: 3, lealtadPueblos: 3 }, sumarFlags: { monedas: 2 }, flags: { recadoConcejo: true } },
          resultado: 'El pregonero te apunta en su lista y te adelanta dos monedas. «Que no se diga que el concejo es tacaño».',
        },
        {
          texto: 'Leer los demás avisos',
          efectos: { tiempo: 0, revelarMapa: 'pueblo' },
          resultado: 'Entre avisos y rumores, alguien ha dibujado un plano del pueblo con todas sus calles. Ya no te perderás.',
        },
        { texto: 'Ignorarlo', efectos: { tiempo: 0 }, resultado: 'Recados, pregones… Que lo haga otro.' },
      ],
    },
    {
      id: 'espejismo',
      titulo: 'Un oasis dentro del oasis',
      tipo: 'sobrenatural',
      texto: 'Al otro lado del agua ves otro oasis, más verde, con una figura que te saluda. Parpadeas y sigue ahí. Parpadeas otra vez y la figura se ha acercado.',
      probabilidadBase: 0.6,
      condiciones: { puntos: ['oasisPalmeras'] },
      opciones: [
        {
          texto: 'Mirar con atención',
          tirada: {
            etiqueta: 'percibir', base: 0.45, stats: { afinidadBosque: 0.008 },
            exito: { resultado: 'Es un espejismo… pero señala hacia el este, a unas dunas donde el viento ha destapado algo brillante. Allí encuentras una bolsita.',
                     efectos: { sumarFlags: { monedas: 4 }, stats: { valentia: 1 } } },
            fallo: { resultado: 'Caminas hacia la figura un buen rato. Cuando te das cuenta estás lejos del agua y con la boca seca.',
                     efectos: { tiempo: 1, sumarFlags: { provisiones: -1 } } },
          },
        },
        {
          texto: 'Saludar a la figura',
          efectos: { stats: { afinidadBosque: 3, karma: 1 } },
          resultado: 'La figura inclina la cabeza y se deshace en el aire caliente. Te queda una sensación extraña de haber sido reconocido.',
        },
        { texto: 'Mojarte la cara y no hacer caso', efectos: { tiempo: 0 }, resultado: 'Con el agua fresca en la cara, el espejismo desaparece.' },
      ],
    },
    {
      id: 'huesosAntiguos',
      titulo: 'Entre las costillas',
      tipo: 'suerte',
      texto: 'La arena se ha movido durante la noche y entre las costillas de la bestia asoma el borde de un cofre pequeño.',
      probabilidadBase: 0.6,
      condiciones: { puntos: ['costillarDuna'] },
      opciones: [
        {
          texto: 'Cavar con la pala',
          requisitos: { objetos: ['cavar'] },
          efectos: { gastarObjeto: 'cavar', darObjeto: 'anillo' },
          resultado: 'Desentierras el cofre en un momento. Dentro, envuelto en un trapo, hay un anillo de plata.',
        },
        {
          texto: 'Cavar con las manos',
          tirada: {
            etiqueta: 'destreza', base: 0.4, stats: { valentia: 0.005 },
            exito: { resultado: 'Te sangran los dedos, pero el cofre sale. Dentro hay unas monedas antiguas.', efectos: { sumarFlags: { monedas: 3 } } },
            fallo: { resultado: 'La arena se desmorona y el cofre se hunde más. Algo te pica en la mano.', efectos: { flags: { herido: true } } },
          },
        },
        { texto: 'Dejarlo estar', efectos: { tiempo: 0 }, resultado: 'Hay cosas que el desierto esconde por algo.' },
      ],
    },
    {
      id: 'ecoCueva',
      titulo: 'El eco que contesta',
      tipo: 'sobrenatural',
      texto: 'Gritas un «¿hola?» hacia la cueva. El eco tarda en volver… y cuando vuelve, no dice «hola»: dice tu nombre, {nombre}.',
      probabilidadBase: 0.6,
      condiciones: { puntos: ['cuevaHelada'] },
      opciones: [
        {
          texto: 'Entrar con una antorcha',
          requisitos: { objetos: ['fuego'] },
          efectos: { gastarObjeto: 'fuego', stats: { valentia: 5, afinidadBosque: 4 }, darObjeto: 'amuleto' },
          resultado: 'Al fondo, sobre una piedra helada, hay un amuleto de madera viva. Late un poco, como si te hubiera esperado.',
        },
        {
          texto: 'Contestar al eco',
          tirada: {
            etiqueta: 'convencer', base: 0.5, stats: { afinidadBosque: 0.01 },
            exito: { resultado: 'Hablas un rato con el eco. Te cuenta cosas de la montaña que nadie más sabe.', efectos: { stats: { afinidadBosque: 5 }, revelarMapa: 'montana' } },
            fallo: { resultado: 'El eco se ríe con tu voz. Sales de allí con escalofríos.', efectos: { stats: { valentia: -3 } } },
          },
        },
        { texto: 'Alejarte despacio', efectos: { tiempo: 0 }, resultado: 'Mejor no responder a las cuevas que saben tu nombre.' },
      ],
    },
    {
      id: 'aludMontana',
      titulo: '¡Alud!',
      tipo: 'amenaza',
      texto: 'Un crujido sordo, arriba. La nieve de la ladera se despega como una sábana y empieza a bajar hacia el mojón.',
      probabilidadBase: 0.6,
      condiciones: { puntos: ['mojonCumbre'] },
      opciones: [
        {
          texto: 'Correr hacia las rocas',
          tirada: {
            etiqueta: 'huir', base: 0.55, flags: { herido: -0.2 },
            exito: { resultado: 'Te pegas a una roca justo a tiempo. El alud pasa rugiendo a un palmo.', efectos: { stats: { valentia: 3 } } },
            fallo: { resultado: 'La nieve te alcanza y te arrastra ladera abajo. Sales a rastras, magullado y helado.', efectos: { flags: { herido: true }, tiempo: 1 } },
          },
        },
        {
          texto: 'Agarrarte al mojón con la cuerda',
          requisitos: { objetos: ['cuerda'] },
          efectos: { gastarObjeto: 'cuerda', stats: { valentia: 4, fama: 2 } },
          resultado: 'Te atas al mojón y aguantas. Cuando pasa el alud, la montaña está en silencio y tú sigues allí.',
        },
      ],
    },
    {
      id: 'guardianPiedra',
      titulo: 'El guardián del arco',
      tipo: 'sobrenatural',
      texto: 'Una de las estatuas del arco gira la cabeza con un chirrido de piedra. «Nadie entra sin contestar», dice. «¿Qué es lo que se rompe al nombrarlo?».',
      probabilidadBase: 0.6,
      condiciones: { puntos: ['arcoRuinas'] },
      opciones: [
        {
          texto: '«El silencio»',
          efectos: { stats: { afinidadBosque: 3, fama: 2 }, sumarFlags: { monedas: 3 } },
          resultado: 'La estatua asiente. A sus pies se abre una losa con unas monedas viejas. «Pasa, sabio».',
        },
        {
          texto: '«Una promesa»',
          tirada: {
            etiqueta: 'convencer', base: 0.4, stats: { karma: 0.006 },
            exito: { resultado: 'La estatua duda. «No es la respuesta… pero es verdad». Te deja pasar.', efectos: { stats: { karma: 2 } } },
            fallo: { resultado: 'La estatua ruge y te empuja con un viento helado. Caes de espaldas entre los escombros.', efectos: { flags: { herido: true } } },
          },
        },
        { texto: 'Salir corriendo', efectos: { stats: { valentia: -2 }, tiempo: 0 }, resultado: 'Oyes reírse a la piedra a tu espalda.' },
      ],
    },
    {
      id: 'tesoroRuinas',
      titulo: 'Un legajo seco',
      tipo: 'suerte',
      texto: 'Entre estantes podridos encuentras un cofre de cuero que el agua no ha tocado. Tiene un cierre viejo.',
      probabilidadBase: 0.6,
      condiciones: { puntos: ['bibliotecaHundida'] },
      opciones: [
        {
          texto: 'Forzar el cierre con la ganzúa',
          requisitos: { objetos: ['ganzua'] },
          efectos: { gastarObjeto: 'ganzua', darObjeto: 'mapaViejo', revelarMapa: 'ruinas' },
          resultado: 'Clic. Dentro hay un mapa viejo de las ruinas, con pasadizos que no conocías.',
        },
        {
          texto: 'Romperlo a golpes',
          tirada: {
            etiqueta: 'luchar', base: 0.5,
            exito: { resultado: 'El cuero cede. Hay un fajo de cartas y unas monedas.', efectos: { darObjeto: 'cartas', sumarFlags: { monedas: 2 } } },
            fallo: { resultado: 'Con el estruendo se te cae encima medio estante. Nada grave… casi.', efectos: { flags: { herido: true } } },
          },
        },
        { texto: 'Dejarlo donde estaba', efectos: { tiempo: 0 }, resultado: 'Ya habrá otro que se atreva.' },
      ],
    },

    /* =================================================================
     * FASE 5: EVENTOS DE CAMINO (solo al viajar entre zonas)
     * ctx.zona = la zona que se cruza; la probabilidad de que pase algo la
     * ponen ConfigMundo.viaje.probEvento (por zona) y porMomento.
     * ================================================================= */
    {
      id: 'viajeBandidos',
      titulo: 'Bandidos en el camino',
      tipo: 'amenaza',
      viaje: true,
      texto: 'Dos figuras con pañuelos en la cara salen de detrás de unas rocas. «La bolsa o el pellejo, viajero».',
      probabilidadBase: 0.5,
      pesoPorContexto: [
        { si: { momentos: ['noche'] }, multiplicar: 1.8 },
        { si: { zonas: ['ruinas'] }, multiplicar: 1.7 },
        { si: { zonas: ['desierto'] }, multiplicar: 1.2 },
        { si: { zonas: ['pueblo'] }, multiplicar: 0.4 },   // cerca del pueblo hay guardias
      ],
      opciones: [
        {
          texto: 'Pelear',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'luchar', base: 0.4, stats: { valentia: 0.012 }, flags: { herido: -0.2 },
            exito: { resultado: 'Te lanzas contra el primero y el segundo sale corriendo. El camino es tuyo.', efectos: { stats: { valentia: 5, fama: 3 }, tiempo: 0 } },
            fallo: { resultado: 'Te dan una paliza y te vacían los bolsillos.', efectos: { flags: { herido: true }, sumarFlags: { monedas: -4 }, tiempo: 0 } },
          },
        },
        {
          texto: 'Huir campo a través',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'huir', base: 0.55, flags: { herido: -0.2 },
            exito: { resultado: 'Te pierdes entre los matorrales. Cuando dejas de oírlos, retomas el camino.', efectos: { tiempo: 0 } },
            fallo: { resultado: 'Te alcanzan. Se llevan lo que llevas encima y te dejan tirado.', efectos: { sumarFlags: { monedas: -3 }, tiempo: 0 } },
          },
        },
        {
          texto: 'Pagar (2 monedas)',
          requisitos: { flags: { monedas: { min: 2 } } },
          efectos: { sumarFlags: { monedas: -2 }, stats: { valentia: -2 }, tiempo: 0 },
          resultado: 'Cuentan las monedas, se ríen y te dejan pasar.',
        },
      ],
    },
    {
      id: 'viajeTormenta',
      titulo: 'Se echa encima una tormenta',
      tipo: 'amenaza',
      viaje: true,
      texto: 'El cielo se pone negro de golpe. Empieza a llover con tanta fuerza que no ves el camino.',
      probabilidadBase: 0.45,
      pesoPorContexto: [
        { si: { zonas: ['desierto', 'montana'] }, multiplicar: 1.8 },
      ],
      variantes: [
        { si: { zonas: ['desierto'] }, titulo: 'Tormenta de arena',
          texto: 'Una pared de arena avanza por el horizonte. En un momento el sol desaparece y el viento te arranca la capucha.' },
        { si: { zonas: ['montana'] }, titulo: 'Ventisca',
          texto: 'La nieve empieza a caer de lado. El viento aúlla entre los riscos y ya no sabes dónde está el camino.' },
        { si: { zonas: ['ruinas'] }, titulo: 'Niebla espesa',
          texto: 'Una niebla blanca sube de entre las piedras. Las ruinas desaparecen a tu alrededor; solo oyes tus pasos… y alguno más.' },
      ],
      opciones: [
        {
          texto: 'Refugiarte y esperar',
          efectos: { tiempo: 1, stats: { valentia: -1 } },
          resultado: 'Te acurrucas hasta que pasa lo peor. Has perdido un buen rato, pero sigues entero.',
        },
        {
          texto: 'Seguir adelante',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'huir', base: 0.5, stats: { valentia: 0.008 }, flags: { herido: -0.15 },
            exito: { resultado: 'Avanzas a ciegas, pero sin perder el rumbo. Llegas empapado y orgulloso.', efectos: { stats: { valentia: 3 }, tiempo: 0 } },
            fallo: { resultado: 'Te pierdes, caes y das vueltas durante horas.', efectos: { flags: { herido: true }, tiempo: 1 } },
          },
        },
      ],
    },
    {
      id: 'viajeViajero',
      titulo: 'Otro viajero',
      tipo: 'personal',
      viaje: true,
      texto: 'Un viajero con la mochila llena de cacharros se sienta a descansar junto al camino y te hace sitio. «¿Hacia dónde vas?».',
      probabilidadBase: 0.5,
      pesoPorContexto: [
        { si: { momentos: ['noche'] }, multiplicar: 0.5 },
      ],
      opciones: [
        {
          texto: 'Compartir tus provisiones',
          requisitos: { flags: { provisiones: { min: 1 } } },
          efectos: { sumarFlags: { provisiones: -1 }, stats: { karma: 4, fama: 2 }, relaciones: { pueblos: 4 }, revelarMapa: true, tiempo: 0 },
          resultado: 'Coméis juntos. Antes de irse, te dibuja en el polvo cómo es la zona a la que vas.',
        },
        {
          texto: 'Charlar un rato',
          efectos: { revelarMapa: true, tiempo: 0 },
          resultado: 'Te cuenta por dónde ha venido y qué hay más adelante. Ahora sabes mejor dónde pisas.',
        },
        {
          texto: 'Seguir sin pararte',
          efectos: { tiempo: 0 },
          resultado: 'Le saludas con la cabeza y sigues tu camino.',
        },
      ],
    },
    {
      id: 'viajeHallazgo',
      titulo: 'Algo junto al camino',
      tipo: 'suerte',
      viaje: true,
      texto: 'En la cuneta, medio tapado por el polvo, hay un fardo que alguien perdió.',
      probabilidadBase: 0.4,
      pesoPorContexto: [
        { si: { momentos: ['manana'] }, multiplicar: 1.3 },
      ],
      opciones: [
        {
          texto: 'Abrirlo',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'percibir', base: 0.6,
            exito: { resultado: 'Dentro hay comida y una antorcha. ¡Qué suerte!', efectos: { darObjeto: ['pan', 'antorcha'], tiempo: 0 } },
            fallo: { resultado: 'Solo trapos viejos… y una avispa muy enfadada.', efectos: { stats: { valentia: -1 }, tiempo: 0 } },
          },
        },
        {
          texto: 'Dejarlo por si vuelve su dueño',
          efectos: { stats: { karma: 3 }, tiempo: 0 },
          resultado: 'Lo apartas del camino para que no se pise. Ojalá alguien haga lo mismo por ti algún día.',
        },
      ],
    },
    /* =================================================================
     * FASE 6A: EVENTOS DEL PUEBLO
     * ================================================================= */
    {
      id: 'disputaFamilias',
      titulo: 'Rencillas entre familias',
      tipo: 'personal',
      actor: 'bartolo',
      texto: 'En mitad de la plaza, {actor} y Marta la herrera discuten a voces por el sitio de los carros. La abuela Ágata intenta poner calma mientras unos cuantos vecinos miran de reojo.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo'], personajes: { bartolo: { estados: ['vivo'] }, marta: { estados: ['vivo'] } } },
      opciones: [
        {
          texto: 'Dar la razón a Casa Tejón (Bartolo)',
          efectos: {
            stats: { fama: 2 },
            personajes: { bartolo: { opinion: 12, relaciones: { marta: -8 } }, marta: { opinion: -10, emociones: { rabia: 15 } } },
          },
          resultado: 'Bartolo asiente satisfecho. Marta aprieta el martillo y se vuelve a su fragua sin despedirse.',
        },
        {
          texto: 'Dar la razón a Casa Zorro (Marta)',
          efectos: {
            stats: { fama: 2 },
            personajes: { marta: { opinion: 12, relaciones: { bartolo: -8 } }, bartolo: { opinion: -10, emociones: { rabia: 15 } } },
          },
          resultado: 'Marta suelta una risa seca y agradece el apoyo. Bartolo refunfuña entre dientes.',
        },
        {
          texto: 'Proponer un reparto justo del espacio',
          tirada: {
            etiqueta: 'convencer', base: 0.55, stats: { fama: 0.008, lealtadPueblos: 0.008 },
            exito: {
              resultado: 'Los dos bajan el tono. Ágata te sonríe agradecida por evitar que la sangre llegue al río.',
              efectos: { stats: { karma: 3, lealtadPueblos: 3 }, personajes: { bartolo: { opinion: 6 }, marta: { opinion: 6 }, agata: { opinion: 10 } } },
            },
            fallo: {
              resultado: 'Nadie quiere ceder hoy. Acaban marchándose cada uno por su lado, más enfadados que antes.',
              efectos: { personajes: { bartolo: { emociones: { rabia: 8 } }, marta: { emociones: { rabia: 8 } } } },
            },
          },
        },
      ],
    },
    {
      id: 'roboMercado',
      titulo: '¡Al ladrón en el mercado!',
      tipo: 'amenaza',
      actor: 'mateo',
      texto: 'Un grito recorre los puestos: a {actor} el panadero le acaban de birlar una bolsa de monedas del mostrador. Alguien señala una sombra que se cuela hacia el callejón.',
      probabilidadBase: 0.4,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo'], momentos: ['manana', 'tarde'], personajes: { mateo: { estados: ['vivo'] } } },
      opciones: [
        {
          texto: 'Salir corriendo tras el ladrón',
          tirada: {
            etiqueta: 'perseguir', base: 0.5, stats: { valentia: 0.01 },
            exito: {
              resultado: 'Alcanzas al ratero junto a la garita y recuperas la bolsa. Mateo te recompensa con pan recién hecho y unas monedas.',
              efectos: { stats: { fama: 4, karma: 3 }, sumarFlags: { monedas: 3 }, darObjeto: 'pan', personajes: { mateo: { opinion: 15 } } },
            },
            fallo: {
              resultado: 'Se te escapa entre los carros. Mateo suspira y recoge los cestos caídos.',
              efectos: { stats: { valentia: 1 }, personajes: { mateo: { opinion: 4, emociones: { rabia: 10 } } } },
            },
          },
        },
        {
          texto: 'Aprovechar el alboroto y recoger lo que cayó',
          efectos: { stats: { karma: -3 }, sumarFlags: { monedas: 2 }, darObjeto: 'queso' },
          resultado: 'Mientras todos miran hacia el callejón, te guardas un par de monedas y un queso.',
        },
        {
          texto: 'Ayudar a calmar a los tenderos',
          efectos: { stats: { lealtadPueblos: 2 }, personajes: { mateo: { opinion: 6 }, bartolo: { opinion: 4 } } },
          resultado: 'Echas una mano a recolocar el puesto antes de que cunda el pánico.',
        },
      ],
    },
    {
      id: 'enfermedadPueblo',
      titulo: 'Fiebre en las casas bajas',
      tipo: 'personal',
      actor: 'salvia',
      texto: '{actor} la boticaria sale deprisa con un cesto de frascos. «Varios vecinos han caído con fiebre desde anoche, y Pipo también está destemplado. Hacen falta hierbas frescas del lindero».',
      probabilidadBase: 0.4,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo'], personajes: { salvia: { estados: ['vivo'] } } },
      opciones: [
        {
          texto: 'Entregarle hierbas curativas de tu morral',
          requisitos: { objetos: ['medicina'] },
          motivo: 'Necesitas hierbas curativas',
          efectos: {
            gastarObjeto: 'medicina',
            stats: { karma: 6, fama: 4, lealtadPueblos: 4 },
            personajes: { salvia: { opinion: 18, emociones: { alegria: 15 } }, lucia: { opinion: 15 } },
          },
          resultado: 'Salvia prepara la infusión al instante. En unas horas la fiebre empieza a ceder.',
        },
        {
          texto: 'Ayudarla a hervir agua y cuidar a los enfermos',
          efectos: {
            stats: { karma: 3, lealtadPueblos: 2 },
            personajes: { salvia: { opinion: 10 }, lucia: { opinion: 8 } },
          },
          resultado: 'Pasas el rato cargando cubos de agua y cambiando paños fríos.',
        },
        {
          texto: 'Mantenerte lejos por si es contagioso',
          efectos: { personajes: { salvia: { opinion: -4 } } },
          resultado: 'Prefieres no acercarte demasiado y sigues tu camino.',
        },
      ],
    },
    {
      id: 'discusionConcejo',
      titulo: 'Voces en el Concejo',
      tipo: 'historia',
      actor: 'petra',
      texto: 'Al pasar junto al concejo oyes discutir a {actor} y a su hermano Gaspar. «¡Hay que reforzar la guardia y preparar armas antes de que el Oasis mueva ficha!», insiste Gaspar.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo'], personajes: { petra: { estados: ['vivo'] }, gaspar: { estados: ['vivo'] } } },
      opciones: [
        {
          texto: 'Apoyar la postura firme de Gaspar',
          efectos: {
            stats: { valentia: 2 },
            personajes: { gaspar: { opinion: 12 }, petra: { opinion: 4 } },
          },
          resultado: 'Gaspar asiente con una sonrisa fría: «Por fin alguien con sentido común».',
        },
        {
          texto: 'Pedir prudencia y diálogo con el Oasis',
          efectos: {
            stats: { karma: 3, lealtadPueblos: 2 },
            personajes: { petra: { opinion: 8 }, gaspar: { opinion: -8, emociones: { rabia: 10 } } },
          },
          resultado: 'Petra escucha en silencio y asiente despacio. Gaspar cierra su cuaderno de golpe.',
        },
        {
          texto: 'Escuchar desde la ventana sin entrar',
          efectos: { stats: { fama: 0 } },
          resultado: 'Anotan la hora del relevo de la guardia antes de que ambos salgan al porche.',
        },
      ],
    },
    {
      id: 'peleaHotel',
      titulo: 'Jaleo en El Hotel',
      tipo: 'amenaza',
      actor: 'hortensia',
      texto: 'De la puerta de El Hotel del Cruce salen gritos y el ruido de una silla rota. Lalo intenta sujetar a dos parroquianos pasados de vino mientras {actor} busca una escoba.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo'], momentos: ['tarde', 'noche'], personajes: { hortensia: { estados: ['vivo'] } } },
      opciones: [
        {
          texto: 'Ayudar a Lalo y Hortensia a sacarlos a la calle',
          tirada: {
            etiqueta: 'luchar', base: 0.55, stats: { valentia: 0.01 }, flags: { herido: -0.15 },
            exito: {
              resultado: 'Entre Lalo y tú los ponéis en el empedrado sin que rompan más jarras. Hortensia te invita a un trago.',
              efectos: { stats: { fama: 3, valentia: 2 }, darObjeto: 'vino', personajes: { hortensia: { opinion: 14 }, lalo: { opinion: 12 } } },
            },
            fallo: {
              resultado: 'Te llevas un codazo en el forcejeo, aunque al final la calma vuelve al salón.',
              efectos: { flags: { herido: true }, personajes: { hortensia: { opinion: 6 }, lalo: { opinion: 6 } } },
            },
          },
        },
        {
          texto: 'Invitarles a una ronda para calmarlos (2 monedas)',
          requisitos: { flags: { monedas: { min: 2 } } },
          motivo: 'Necesitas 2 monedas',
          efectos: { sumarFlags: { monedas: -2 }, stats: { karma: 2, fama: 3 }, personajes: { hortensia: { opinion: 8 }, lalo: { opinion: 10 } } },
          resultado: 'El vino amansa a las fieras. En cinco minutos brindan todos juntos.',
        },
        {
          texto: 'Dar un rodeo y evitar el lío',
          efectos: {},
          resultado: 'Dejas que el hotel resuelva sus propios asuntos.',
        },
      ],
    },
    {
      id: 'rumorBosquePueblo',
      titulo: 'Susurros desde el lindero',
      tipo: 'sobrenatural',
      actor: 'bruno',
      texto: 'Junto al templo, {actor} conversa en voz baja con Olmo y varios vecinos. «Anoche los árboles del lindero brillaron sin fuego alguno. Algunos dicen que el bosque está recordando cosas viejas».',
      probabilidadBase: 0.4,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo'], personajes: { bruno: { estados: ['vivo'] } } },
      opciones: [
        {
          texto: 'Escuchar con respeto y preguntar por el bosque',
          efectos: { stats: { afinidadBosque: 4, karma: 2 }, personajes: { bruno: { opinion: 12 }, olmo: { opinion: 6 } } },
          resultado: 'El Hermano Bruno te mira largo rato: «El bosque nunca olvida a quien camina en paz por él».',
        },
        {
          texto: 'Decir que son supersticiones y que el peligro real es el Oasis',
          efectos: { stats: { valentia: 2, afinidadBosque: -3 }, personajes: { bruno: { opinion: -6 }, gaspar: { opinion: 6 } } },
          resultado: 'Algunos asienten nerviosos; Bruno baja la cabeza y vuelve a sus velas.',
        },
      ],
    },

    /* =================================================================
     * FASE 6B: EVENTOS DE GUERRA Y DESIERTO
     * ================================================================= */
    {
      id: 'escaramuzaBosque',
      titulo: 'Escaramuza en el bosque',
      tipo: 'amenaza',
      texto: 'Entre los troncos del bosque resuena el choque de lanzas y escudos. Una patrulla del Pueblo y otra del Oasis se han topado en la senda.',
      probabilidadBase: 0.65,
      unaSolaVez: false,
      condiciones: { zonas: ['bosque'], faseGuerra: ['escaramuzas', 'guerraAbierta'] },
      opciones: [
        {
          texto: 'Apoyar a la patrulla del Pueblo',
          tirada: {
            etiqueta: 'luchar', base: 0.5, stats: { valentia: 0.01 },
            exito: {
              resultado: 'Ayudas a rechazar a los exploradores del Oasis. La patrulla del Pueblo te lo agradece.',
              efectos: { reputacionBando: { pueblo: 12, aldea: -12 }, tensionGuerra: 0.06, stats: { valentia: 3 } },
            },
            fallo: {
              resultado: 'En el cruce de golpes sales malparado y ambos grupos se repliegan.',
              efectos: { flags: { herido: true }, reputacionBando: { pueblo: 4, aldea: -6 } },
            },
          },
        },
        {
          texto: 'Apoyar a los guerreros del Oasis',
          tirada: {
            etiqueta: 'luchar', base: 0.5, stats: { valentia: 0.01 },
            exito: {
              resultado: 'Cubres el flanco de los del Oasis y obligan al Pueblo a retroceder.',
              efectos: { reputacionBando: { aldea: 12, pueblo: -12 }, tensionGuerra: 0.06, stats: { valentia: 3 } },
            },
            fallo: {
              resultado: 'Recibes un golpe en el hombro antes de poder abrirte paso.',
              efectos: { flags: { herido: true }, reputacionBando: { aldea: 4, pueblo: -6 } },
            },
          },
        },
        {
          texto: 'Interponerte para frenar el choque',
          tirada: {
            etiqueta: 'convencer', base: 0.42, stats: { karma: 0.008, fama: 0.005 },
            exito: {
              resultado: 'Tu voz firme hace bajar las armas antes de que haya muertos.',
              efectos: { tensionGuerra: -0.08, stats: { karma: 4, fama: 3 }, reputacionBando: { pueblo: 4, aldea: 4 } },
            },
            fallo: {
              resultado: 'Nadie te escucha en medio del griterío y tienes que apartarte.',
              efectos: { tensionGuerra: 0.04 },
            },
          },
        },
      ],
    },
    {
      id: 'emboscadaCamino',
      titulo: 'Emboscada en el camino',
      tipo: 'amenaza',
      viaje: true,
      texto: 'Un tronco atravesado corta el sendero. Tres figuras armadas salen de detrás de unas rocas pidiendo que te identifiques.',
      probabilidadBase: 0.55,
      unaSolaVez: false,
      condiciones: { zonas: ['bosque', 'desierto'], faseGuerra: ['escaramuzas', 'guerraAbierta'] },
      opciones: [
        {
          texto: 'Abrirte paso por la fuerza',
          tirada: {
            etiqueta: 'luchar', base: 0.45, stats: { valentia: 0.012 }, flags: { herido: -0.15 },
            exito: {
              resultado: 'Rompes el cerco a golpes y sigues tu camino sin mirar atrás.',
              efectos: { stats: { valentia: 4 } },
            },
            fallo: {
              resultado: 'Te alcanzan al escapar y pierdes parte de tus monedas.',
              efectos: { flags: { herido: true }, sumarFlags: { monedas: -4 } },
            },
          },
        },
        {
          texto: 'Pagar paso franco (4 monedas)',
          requisitos: { flags: { monedas: { min: 4 } } },
          motivo: 'Necesitas 4 monedas',
          efectos: { sumarFlags: { monedas: -4 } },
          resultado: 'Toman las monedas sin decir palabra y apartan el tronco.',
        },
        {
          texto: 'Escabullirte aprovechando el terreno',
          tirada: {
            etiqueta: 'huir', base: 0.55, stats: { afinidadBosque: 0.008 },
            exito: { resultado: 'Desapareces entre la maleza y las sombras antes de que reaccionen.', efectos: {} },
            fallo: { resultado: 'Te descubren y te llevas una pedrada al correr.', efectos: { flags: { herido: true } } },
          },
        },
      ],
    },
    {
      id: 'ultimatumGuerra',
      titulo: 'El ultimátum',
      tipo: 'historia',
      prioritario: true,
      unaSolaVez: true,
      texto: 'Los tambores y las campanas suenan al unísono a ambos lados del valle. El Pueblo exige que el Oasis se retire del lindero; la Aldea del Oasis responde que no renunciará al agua del bosque.',
      probabilidadBase: 0.75,
      condiciones: { faseGuerra: ['escaramuzas', 'guerraAbierta'], diaMin: 6 },
      opciones: [
        {
          texto: 'Llevar un mensaje de moderación a los líderes',
          efectos: { tensionGuerra: -0.06, stats: { karma: 3 }, reputacionBando: { pueblo: 5, aldea: 5 } },
          resultado: 'Tu postura templada recuerda a ambos bandos el precio de una guerra total.',
        },
        {
          texto: 'Aprovechar el pánico para hacer negocio',
          efectos: { sumarFlags: { monedas: 6 }, tensionGuerra: 0.05, stats: { karma: -2 } },
          resultado: 'La incertidumbre abre bolsas rápidas entre quienes compran provisiones.',
        },
      ],
    },
    {
      id: 'mensajeroHerido',
      titulo: 'Mensajero herido',
      tipo: 'personal',
      viaje: true,
      texto: 'Junto a una piedra del camino yace un correo con el brazo vendado y un pliego sellado en la mano. «No puedo seguir… lleva esto a su destino o quédatelo».',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: { zonas: ['bosque', 'desierto'], faseGuerra: ['escaramuzas', 'guerraAbierta'] },
      opciones: [
        {
          texto: 'Ayudarle y entregar el pliego a su bando',
          efectos: { stats: { karma: 3 }, sumarFlags: { monedas: 5 }, reputacionBando: { pueblo: 6, aldea: 6 } },
          resultado: 'Curas su brazo con agua limpia y aseguras que el mensaje llegue a salvo.',
        },
        {
          texto: 'Leer el pliego en secreto antes de seguir',
          efectos: { darObjeto: 'cartas', tensionGuerra: 0.04, stats: { karma: -2 } },
          resultado: 'Guardas las cartas con información de movimientos de tropas.',
        },
      ],
    },
    {
      id: 'reclutamientoForzoso',
      titulo: 'Leva en la plaza',
      tipo: 'amenaza',
      texto: 'Un oficial golpea un tambor en la plaza mientras apunta nombres en una lista. «Todo brazo útil hace falta ahora mismo».',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo', 'desierto'], faseGuerra: ['escaramuzas', 'guerraAbierta'] },
      opciones: [
        {
          texto: 'Ofrecer provisiones en lugar de servicio',
          requisitos: { flags: { provisiones: { min: 1 } } },
          motivo: 'Necesitas 1 provisión',
          efectos: { sumarFlags: { provisiones: -1 }, stats: { fama: 2 } },
          resultado: 'Aceptan el fardo de comida y tachan tu nombre de la lista.',
        },
        {
          texto: 'Responder con firmeza que eres un viajero libre',
          tirada: {
            etiqueta: 'convencer', base: 0.55, stats: { fama: 0.008, valentia: 0.005 },
            exito: { resultado: 'El oficial resopla y pasa de largo hacia otra puerta.', efectos: {} },
            fallo: { resultado: 'Te miran con hostilidad por negarte a colaborar.', efectos: { reputacionBando: { pueblo: -6, aldea: -6 } } },
          },
        },
      ],
    },
    {
      id: 'treguaFragil',
      titulo: 'Una tregua frágil',
      tipo: 'personal',
      texto: 'Dos emisarios con banderas blancas se reúnen en terreno neutral para intercambiar heridos y hablar de una tregua.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { faseGuerra: ['escaramuzas', 'guerraAbierta'] },
      opciones: [
        {
          texto: 'Respaldar la tregua con tu palabra',
          efectos: { treguaDias: 3, tensionGuerra: -0.1, stats: { karma: 4 }, reputacionBando: { pueblo: 6, aldea: 6 } },
          resultado: 'Ambos emisarios firman una pausa de tres días en los choques.',
        },
        {
          texto: 'Sembrar dudas sobre la buena fe del contrario',
          efectos: { tensionGuerra: 0.12, stats: { karma: -4 } },
          resultado: 'La desconfianza estalla y los emisarios se marchan sin acuerdo.',
        },
      ],
    },
    {
      id: 'cumbrePazEvento',
      titulo: 'Voces para una cumbre',
      tipo: 'historia',
      prioritario: true,
      unaSolaVez: true,
      texto: 'Los ancianos de ambos lados —el Hermano Bruno y Hakim— han hecho correr la voz de que aún es posible celebrar una cumbre de paz si alguien de confianza media entre Petra y Sahira.',
      probabilidadBase: 0.5,
      condiciones: { faseGuerra: ['escaramuzas', 'guerraAbierta'], diaMin: 14 },
      opciones: [
        {
          texto: 'Comprometerte a mediar por la paz',
          efectos: { tensionGuerra: -0.1, reputacionBando: { pueblo: 10, aldea: 10 }, stats: { karma: 5 } },
          resultado: 'Tu nombre empieza a sonar como garante de un posible acuerdo.',
        },
        {
          texto: 'Ignorar la propuesta: la guerra seguirá su curso',
          efectos: { tensionGuerra: 0.05 },
          resultado: 'Dejas que las armas decidan.',
        },
      ],
    },
    {
      id: 'espiaDescubierto',
      titulo: 'Espía descubierto',
      tipo: 'amenaza',
      texto: 'Un grito rompe la calma: alguien ha sorprendido a un informante escondido tras unas tinajas con notas cifradas.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['pueblo', 'desierto'], faseGuerra: ['escaramuzas', 'guerraAbierta'] },
      opciones: [
        {
          texto: 'Entregar al sospechoso a la guardia local',
          efectos: { reputacionBando: { pueblo: 6, aldea: 6 }, tensionGuerra: 0.05, stats: { fama: 2 } },
          resultado: 'La guardia se lo lleva entre murmullos de alarma.',
        },
        {
          texto: 'Ayudarle a escapar a cambio de sus notas',
          efectos: { darObjeto: 'cartas', stats: { karma: -2 } },
          resultado: 'Te desliza un fajo de cartas antes de perderse por la callejuela.',
        },
      ],
    },
    {
      id: 'sabotajePozoEvento',
      titulo: 'Sombras junto al pozo',
      tipo: 'amenaza',
      texto: 'De madrugada ves a una silueta inclinada sobre el brocal del pozo central con un frasco oscuro en la mano.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['desierto'], momentos: ['noche'], faseGuerra: ['escaramuzas', 'guerraAbierta'] },
      opciones: [
        {
          texto: 'Dar la voz de alarma y detenerle',
          tirada: {
            etiqueta: 'luchar', base: 0.55, stats: { valentia: 0.01 },
            exito: { resultado: 'Evitas el sabotaje; toda la Aldea del Oasis te queda agradecida.', efectos: { reputacionBando: { aldea: 16 }, stats: { fama: 4, karma: 3 } } },
            fallo: { resultado: 'Huye en la oscuridad, aunque al menos no llegó a vaciar el frasco.', efectos: { reputacionBando: { aldea: 6 } } },
          },
        },
        {
          texto: 'Mirar hacia otro lado',
          efectos: { tensionGuerra: 0.08, stats: { karma: -4 } },
          resultado: 'Al amanecer el agua sabe amarga y cunde la rabia en el Oasis.',
        },
      ],
    },
    {
      id: 'caravanaAtacada',
      titulo: 'Caravana atacada',
      tipo: 'amenaza',
      viaje: true,
      texto: 'Dos camellos sueltos y fardos abiertos bloquean la pista arenosa: una caravana acaba de sufrir un asalto.',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: { zonas: ['desierto'], faseGuerra: ['escaramuzas', 'guerraAbierta'] },
      opciones: [
        {
          texto: 'Ayudar a recoger la carga y escoltar a los mercaderes',
          efectos: { sumarFlags: { monedas: 5 }, reputacionBando: { aldea: 10 }, stats: { karma: 3 } },
          resultado: 'Los caravaneros te recompensan por tu ayuda hasta el caravasar.',
        },
        {
          texto: 'Quedarte con lo que cayó de las alforjas',
          efectos: { darObjeto: 'queso', sumarFlags: { monedas: 4 }, stats: { karma: -4 } },
          resultado: 'Recoges víveres y monedas antes de que llegue la patrulla.',
        },
      ],
    },
    {
      id: 'refugiadosCamino',
      titulo: 'Familias en el camino',
      tipo: 'personal',
      texto: 'Un grupo de familias carga hatillos de ropa hacia las montañas huyendo del ruido de los combates.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { faseGuerra: ['guerraAbierta'] },
      opciones: [
        {
          texto: 'Compartir tus provisiones con ellos',
          requisitos: { flags: { provisiones: { min: 1 } } },
          motivo: 'Necesitas 1 provisión',
          efectos: { sumarFlags: { provisiones: -1 }, stats: { karma: 5, fama: 2 } },
          resultado: 'Te bendicen con lágrimas en los ojos antes de seguir subiendo.',
        },
        {
          texto: 'Indicarles los senderos más seguros',
          efectos: { stats: { karma: 2 } },
          resultado: 'Les marcas en el polvo los pasos menos vigilados.',
        },
      ],
    },
    {
      id: 'traicionEnFilas',
      titulo: 'Sospechas en las filas',
      tipo: 'personal',
      texto: 'Un centinela te aparta a un lado y te enseña un mensaje interceptado: «Alguien de dentro está pasando mapas al enemigo».',
      probabilidadBase: 0.4,
      unaSolaVez: false,
      condiciones: { faseGuerra: ['escaramuzas', 'guerraAbierta'], alistado: true },
      opciones: [
        {
          texto: 'Ayudar a reforzar las guardias',
          efectos: { reputacionBando: { pueblo: 5, aldea: 5 }, stats: { valentia: 2 } },
          resultado: 'Doblas los turnos nocturnos y la filtración se detiene.',
        },
        {
          texto: 'Restarle importancia para no sembrar pánico',
          efectos: { tensionGuerra: -0.03 },
          resultado: 'Calmas los ánimos, aunque la duda sigue ahí.',
        },
      ],
    },

    /* ---------- Eventos propios del desierto (fase 6B) ---------- */
    {
      id: 'tormentaArena',
      titulo: 'Tormenta de arena',
      tipo: 'amenaza',
      texto: 'El horizonte se tiñe de ocre y un viento ardiente levanta muros de arena que borran las huellas en segundos.',
      probabilidadBase: 0.55,
      unaSolaVez: false,
      condiciones: { zonas: ['desierto'] },
      opciones: [
        {
          texto: 'Buscar refugio tras una roca y esperar',
          efectos: { tiempo: 1 },
          resultado: 'Te cubres la cara con la capa hasta que amaina el vendaval.',
        },
        {
          texto: 'Seguir avanzando guiándote por el sol',
          tirada: {
            etiqueta: 'percibir', base: 0.5, stats: { valentia: 0.008 },
            exito: { resultado: 'Consigues cruzar el frente de arena y encuentras una pieza perdida en la duna.', efectos: { darObjeto: 'cuchilloOxidado' } },
            fallo: { resultado: 'La arena te azota y pierdes fuerzas antes de salir.', efectos: { flags: { herido: true }, tiempo: 1 } },
          },
        },
      ],
    },
    {
      id: 'caravanaDesierto',
      titulo: 'Caravana del este',
      tipo: 'suerte',
      texto: 'Una fila de camellos cargados de telas y especias avanza tintineando hacia el caravasar.',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: { zonas: ['desierto'] },
      opciones: [
        {
          texto: 'Cambiar historias del bosque por víveres',
          efectos: { sumarFlags: { provisiones: 1 }, stats: { fama: 2 }, reputacionBando: { aldea: 4 } },
          resultado: 'Los caravaneros te ofrecen dátiles y agua fresca a cambio de noticias del oeste.',
        },
        {
          texto: 'Comprar un objeto raro de paso (6 monedas)',
          requisitos: { flags: { monedas: { min: 6 } } },
          motivo: 'Necesitas 6 monedas',
          efectos: { sumarFlags: { monedas: -6 }, darObjeto: 'mapaViejo' },
          resultado: 'Te hacen un hueco en su fardo y te entregan un viejo mapa del desierto.',
        },
      ],
    },
    {
      id: 'hallazgoOasis',
      titulo: 'Hallazgo en el oasis',
      tipo: 'suerte',
      texto: 'Junto a las raíces de una palmera del oasis asoma una caja de latón medio enterrada en el barro húmedo.',
      probabilidadBase: 0.45,
      unaSolaVez: true,
      condiciones: { zonas: ['desierto'], puntos: ['oasisPalmeras', 'pozoOasis'] },
      opciones: [
        {
          texto: 'Abrirlo con cuidado',
          efectos: { darObjeto: 'anillo', sumarFlags: { monedas: 4 }, stats: { afinidadBosque: 2 } },
          resultado: 'Dentro hay un anillo de plata y monedas antiguas de cuando el Pueblo y el Oasis comerciaban en paz.',
        },
        {
          texto: 'Entregarlo a Hakim o Yamila para la aldea',
          efectos: { reputacionBando: { aldea: 12 }, stats: { karma: 5 } },
          resultado: 'Agradecen tu honradez: el hallazgo servirá para reparar las acequias.',
        },
      ],
    },

    /* =================================================================
     * FASE 6C: MONTAÑA NEVADA, RUINAS Y BOSQUE
     * ================================================================= */
    {
      id: 'ventiscaMontana',
      titulo: 'Ventisca en la cumbre',
      tipo: 'amenaza',
      texto: 'Un viento helado levanta la nieve de golpe y borra el sendero. Apenas ves dos pasos por delante.',
      probabilidadBase: 0.55,
      unaSolaVez: false,
      condiciones: { zonas: ['montana'] },
      opciones: [
        {
          texto: 'Refugiarte tras un saliente hasta que pase',
          efectos: { tiempo: 2 },
          resultado: 'Pierdes dos momentos esperando bajo la capa a que amaine el vendaval.',
        },
        {
          texto: 'Seguir avanzando a tientas',
          tirada: {
            etiqueta: 'percibir', base: 0.45, stats: { valentia: 0.008 },
            exito: { resultado: 'Encuentras las estacas de Rodrigo y sales del paso a salvo.', efectos: { stats: { valentia: 2 } } },
            fallo: { resultado: 'El frío cala hasta los huesos y resbalas en el hielo.', efectos: { flags: { herido: true }, tiempo: 1 } },
          },
        },
      ],
    },
    {
      id: 'aludMontana',
      titulo: 'Alud en la ladera',
      tipo: 'amenaza',
      viaje: true,
      texto: 'Un crujido seco retumba arriba. Una masa de nieve y piedras se desprende hacia el camino.',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: { zonas: ['montana'] },
      opciones: [
        {
          texto: 'Saltar hacia la pared de roca',
          tirada: {
            etiqueta: 'huir', base: 0.55, stats: { valentia: 0.008 },
            exito: { resultado: 'Te pegas al risco justo a tiempo mientras la nieve pasa rugiendo.', efectos: {} },
            fallo: { resultado: 'Un golpe de nieve te arrastra varios metros y te deja magullado.', efectos: { flags: { herido: true }, tiempo: 1 } },
          },
        },
        {
          texto: 'Despejar luego el paso con una pala',
          requisitos: { objetos: ['cavar'] },
          efectos: { stats: { fama: 3, karma: 2 } },
          resultado: 'Abres paso para los siguientes viajeros de la montaña.',
        },
      ],
    },
    {
      id: 'hallazgoCueva',
      titulo: 'Hallazgo en la cueva helada',
      tipo: 'suerte',
      texto: 'Entre los carámbanos del fondo de la cueva asoma un cofre antiguo medio cubierto de hielo.',
      probabilidadBase: 0.45,
      unaSolaVez: true,
      condiciones: { zonas: ['montana'], puntos: ['cuevaHelada'] },
      opciones: [
        {
          texto: 'Romper el hielo y recoger el contenido',
          efectos: { darObjeto: 'pergaminoAntiguo', sumarFlags: { monedas: 6 } },
          resultado: 'Rescatas un pergamino antiguo intacto y varias monedas de plata.',
        },
        {
          texto: 'Dejarlo en paz y anotar dónde está',
          efectos: { stats: { afinidadBosque: 3 } },
          resultado: 'Prefieres no alterar lo que lleva siglos dormido en el hielo.',
        },
      ],
    },
    {
      id: 'viajeroPerdidoMontana',
      titulo: 'Viajero perdido en la nieve',
      tipo: 'personal',
      texto: 'Oyes una voz débil junto a un pino nevado: un caminante se ha desorientado y tiene las manos amoratadas.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['montana'] },
      opciones: [
        {
          texto: 'Compartir provisiones y guiarle al refugio',
          requisitos: { flags: { provisiones: { min: 1 } } },
          motivo: 'Necesitas 1 provisión',
          efectos: { sumarFlags: { provisiones: -1 }, stats: { karma: 5, fama: 3 }, tiempo: 1 },
          resultado: 'Le acompañas hasta el calor del refugio; te lo agradece de corazón.',
        },
        {
          texto: 'Señalarle el humo de las cabañas',
          efectos: { stats: { karma: 1 } },
          resultado: 'Le orientas hacia la luz del valle.',
        },
      ],
    },
    {
      id: 'criaturaMontana',
      titulo: 'Sombra blanca entre los riscos',
      tipo: 'sobrenatural',
      texto: 'Un ciervo enorme de cornamenta helada te observa desde lo alto de una peña sin parpadear. Sus pasos no dejan huella en la nieve.',
      probabilidadBase: 0.4,
      unaSolaVez: false,
      condiciones: { zonas: ['montana'] },
      opciones: [
        {
          texto: 'Inclinar la cabeza en silencio',
          efectos: { stats: { afinidadBosque: 5 }, flags: { conocimiento_profeciaCeniza: true } },
          resultado: 'La criatura exhala una nube tibia y desaparece entre la niebla. Sientes una certeza extraña sobre el valle.',
        },
        {
          texto: 'Intentar acercarte deprisa',
          efectos: { stats: { valentia: 2 } },
          resultado: 'Apenas das dos pasos, el ciervo se desvanece en un remolino de escarcha.',
        },
      ],
    },

    /* ---------- Las Ruinas ---------- */
    {
      id: 'atracoRuinas',
      titulo: 'Atraco entre los muros',
      tipo: 'amenaza',
      texto: 'Dos siluetas con pañuelos oscuros te cierran la esquina de la plaza rota: «Peaje de los Rotos, forastero».',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: { zonas: ['ruinas'] },
      opciones: [
        {
          texto: 'Pagar el peaje (3 monedas)',
          requisitos: { flags: { monedas: { min: 3 } } },
          motivo: 'Necesitas 3 monedas',
          efectos: { sumarFlags: { monedas: -3 } },
          resultado: 'Cogen las monedas y se apartan con una reverencia burlona.',
        },
        {
          texto: 'Plantarles cara',
          tirada: {
            etiqueta: 'luchar', base: 0.45, stats: { valentia: 0.012 },
            exito: { resultado: 'Los haces retroceder entre los escombros.', efectos: { stats: { valentia: 3 } } },
            fallo: { resultado: 'Te derriban y se llevan parte de tu bolsa.', efectos: { flags: { herido: true }, sumarFlags: { monedas: -4 } } },
          },
        },
      ],
    },
    {
      id: 'emboscadaRuinas',
      titulo: 'Emboscada en los túneles',
      tipo: 'amenaza',
      viaje: true,
      texto: 'Al cruzar un tramo hundido caen piedras desde arriba y alguien intenta arrebatarte el morral.',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: { zonas: ['ruinas'] },
      opciones: [
        {
          texto: 'Escapar por un arco lateral',
          tirada: {
            etiqueta: 'huir', base: 0.55,
            exito: { resultado: 'Te escurres entre columnas rotas antes de que bajen.', efectos: {} },
            fallo: { resultado: 'Te golpeas contra un muro caído al salir.', efectos: { flags: { herido: true } } },
          },
        },
        {
          texto: 'Mostrar un salvoconducto o disfraz',
          requisitos: { objetos: ['disfraz'] },
          efectos: { gastarObjeto: 'disfraz' },
          resultado: 'Creen que eres de los suyos y detienen la emboscada.',
        },
      ],
    },
    {
      id: 'ajusteCuentasRuinas',
      titulo: 'Ajuste de cuentas',
      tipo: 'personal',
      texto: 'Dos miembros de los Rotos discuten a gritos junto a la estatua caída por el reparto de un robo reciente.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['ruinas'] },
      opciones: [
        {
          texto: 'Mediar para que repartan a medias',
          efectos: { stats: { karma: 2, fama: 2 } },
          resultado: 'Aceptan tu arbitraje a regañadientes y guardan los cuchillos.',
        },
        {
          texto: 'Aprovechar la distracción para coger un fardo suelto',
          efectos: { sumarFlags: { monedas: 4 }, stats: { karma: -3 } },
          resultado: 'Te alejas con cuatro monedas sin que se den cuenta.',
        },
      ],
    },
    {
      id: 'reclutamientoRotos',
      titulo: 'La prueba de los Rotos',
      tipo: 'personal',
      actor: 'reinaldo',
      texto: '{actor} te observa desde las sombras de la plaza rota: «Si quieres moverte tranquilo por las ruinas, demuestra que no trabajas para el alguacil».',
      probabilidadBase: 0.45,
      unaSolaVez: true,
      condiciones: { zonas: ['ruinas'], personajes: { reinaldo: { estados: ['vivo'] } } },
      opciones: [
        {
          texto: 'Aceptar llevar un paquete sellado al mercado negro',
          efectos: { sumarFlags: { monedas: 5 }, stats: { karma: -2 } },
          resultado: 'Entregas el paquete a Malcor y ganas cinco monedas y respeto en las ruinas.',
        },
        {
          texto: 'Rechazar el encargo',
          efectos: {},
          resultado: 'Reinaldo asiente despacio: «Cada cual elige su calle».',
        },
      ],
    },
    {
      id: 'redadaGuardiaRuinas',
      titulo: 'Redada en el arco',
      tipo: 'amenaza',
      texto: 'Antorchas y silbatos de la guardia del Pueblo irrumpen por la entrada de las ruinas. Los puestos del mercado negro se recogen a toda prisa.',
      probabilidadBase: 0.4,
      unaSolaVez: false,
      condiciones: { zonas: ['ruinas'] },
      opciones: [
        {
          texto: 'Avisar a los del mercado negro para que escondan la mercancía',
          efectos: { stats: { fama: 2 }, personajes: { reinaldo: { opinion: 10 }, malcor: { opinion: 8 } } },
          resultado: 'Llegan a tiempo a los túneles y recuerdan que les cubriste la espalda.',
        },
        {
          texto: 'Apartarte y dejar actuar a los guardias',
          efectos: { reputacionBando: { pueblo: 5 } },
          resultado: 'Los guardias registran la plaza vacía y se retiran sin incidentes.',
        },
      ],
    },

    /* ---------- El Bosque (sobrenaturales ligados al despertar) ---------- */
    {
      id: 'vocesRaices',
      titulo: 'Voces entre las raíces',
      tipo: 'sobrenatural',
      texto: 'El suelo del bosque vibra con un murmullo profundo. Las raíces brillan con un pulso verdoso bajo tus botas.',
      probabilidadBase: 0.5,
      unaSolaVez: false,
      condiciones: { zonas: ['bosque'] },
      opciones: [
        {
          texto: 'Arrodillarte y escuchar el pulso del bosque',
          efectos: { stats: { afinidadBosque: 5 } },
          resultado: 'El zumbido se vuelve sereno, como una respiración lenta.',
        },
        {
          texto: 'Apartarte deprisa del claro',
          efectos: { stats: { valentia: -1 } },
          resultado: 'Dejas atrás las luces verdes sin mirar atrás.',
        },
      ],
    },
    {
      id: 'senderoLuminoso',
      titulo: 'El sendero de luciérnagas',
      tipo: 'sobrenatural',
      texto: 'Una nube de luciérnagas dibuja un camino dorado entre los árboles antiguos, señalando hacia el claro.',
      probabilidadBase: 0.45,
      unaSolaVez: false,
      condiciones: { zonas: ['bosque'], momentos: ['tarde', 'noche'] },
      opciones: [
        {
          texto: 'Seguir las luces hasta donde llevan',
          efectos: { stats: { afinidadBosque: 4 }, darObjeto: 'hierbas' },
          resultado: 'Te guían hasta un brote de hierbas curativas intactas.',
        },
        {
          texto: 'Quedarte en la senda principal',
          efectos: {},
          resultado: 'Prefieres no desviarte de noche.',
        },
      ],
    },
    {
      id: 'suenoBosque',
      titulo: 'Sueño del Bosque Callado',
      tipo: 'historia',
      prioritario: true,
      unaSolaVez: true,
      texto: 'Despiertas con el eco de un sueño nítido: viste raíces verdes extendiéndose hacia el desierto mientras dos banderas ardían en el centro.',
      probabilidadBase: 0.6,
      condiciones: { diaMin: 10 },
      opciones: [
        {
          texto: 'Anotar la visión en tu diario',
          efectos: { stats: { afinidadBosque: 3 }, flags: { conocimiento_profeciaCeniza: true } },
          resultado: 'Comprendes que el destino del bosque y el de la guerra están atados.',
        },
      ],
    },
  ];

  return Object.freeze({ PERSONAJES, CONTADORES, ROLES, VENTAJAS_ESPECIE, PUNTOS_INTERES, EVENTOS });
})();
