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
 *   zonas: ['bosque']           solo en puntos de interés de esa zona. Sin "zonas"
 *                               el evento puede salir en cualquier sitio, también
 *                               al empezar el día.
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
    { id: 'lindero', nombre: 'Lindero del oeste', x: 136, y: 384, zona: 'bosque',
      color: '#9fe08a', probabilidad: 1, coste: 1,
      textoTranquilo: 'Los árboles del lindero crujen al viento. Hoy no hay nada más que ver.' },
    { id: 'puente', nombre: 'Puente viejo', x: 584, y: 432, zona: 'camino',
      color: '#ffd27a', probabilidad: 1, coste: 1,
      textoTranquilo: 'El río canta bajo las tablas. Nadie cruza ahora mismo.' },
    { id: 'claroNorte', nombre: 'Claro de los susurros', x: 792, y: 136, zona: 'claro',
      color: '#b9a4ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'El claro está en silencio. Demasiado silencio, quizá.' },
    { id: 'circuloSur', nombre: 'Círculo de piedras', x: 1048, y: 824, zona: 'ruinas',
      color: '#8fd9ff', probabilidad: 1, coste: 1,
      textoTranquilo: 'Las piedras están frías y cubiertas de musgo. Nada se mueve.' },
    { id: 'encrucijada', nombre: 'Encrucijada del este', x: 1384, y: 416, zona: 'camino',
      color: '#ffb07a', probabilidad: 1, coste: 1,
      textoTranquilo: 'Tres caminos, ningún viajero. Solo huellas viejas en el barro.' },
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
      condiciones: { zonas: ['bosque', 'claro'] },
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
      condiciones: { zonas: ['camino'], flags: { ladronaAmiga: false }, personajes: { grisela: { estados: ['vivo'] } } },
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
      condiciones: { diaMin: 3, momentos: ['noche'], zonas: ['claro', 'ruinas', 'bosque'] },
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
          efectos: { sumarFlags: { monedas: 3, provisiones: 1 }, tiempo: 0 },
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
      condiciones: { zonas: ['bosque', 'claro'], momentos: ['manana', 'tarde'] },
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
  ];

  return Object.freeze({ PERSONAJES, CONTADORES, ROLES, VENTAJAS_ESPECIE, PUNTOS_INTERES, EVENTOS });
})();
