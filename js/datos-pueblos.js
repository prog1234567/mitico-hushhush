'use strict';
/* =====================================================================
 * datos-pueblos.js — DATOS de los dos pueblos y de sus edificios
 * interactivos (fase de correcciones).
 *
 * Aquí SOLO hay datos. La lógica está en:
 *   pueblos.js    → rótulo al entrar, nombre en el HUD, pista temprana
 *   edificios.js  → ratón sobre un edificio, puerta, menús, interior,
 *                   personajes que entran y salen de sus casas
 *   minimapa.js   → marcas de los pueblos y del camino entre ellos
 * Los números de ajuste están en config-mundo.js (pueblos, edificios).
 *
 * ---------------------------------------------------------------------
 * ASENTAMIENTOS (coordenadas en PÍXELES del mundo)
 *   nombre      nombre propio (rótulos, diario, diálogos)
 *   subtitulo   lo que se lee bajo el nombre al entrar
 *   bioma       bioma en el que está (DatosBiomas.ORDEN)
 *   x, y, radio dónde está y cuánto mide (círculo)
 *   color       color de su marca en el mapa
 *   entrada     punto de la entrada por el camino real (para el viaje)
 *
 * ---------------------------------------------------------------------
 * EDIFICIOS INTERACTIVOS
 * {
 *   id: 'casaTejon',            // único (se usa en depuración y guardados)
 *   decorado: [31, 93],         // casilla de la base del decorado (DatosBiomas.DECORADOS)
 *   nombre: 'Casa Tejón',       // lo que se ve al pasar el ratón
 *   tipo: 'casa' | 'publico',
 *   lugar: 'casaTejon',         // id de DatosVida.LUGARES: sus dueños son los personajes
 *                               //   con casa = lugar (personajes.js); quien está "dentro"
 *                               //   es quien está en ese lugar y no se ve
 *   duenos: ['olmo'],           // opcional: dueños fijos (si no, salen de "lugar")
 *   encargados: ['marta'],      // (públicos) quién atiende; el primero presente atiende
 *   menu: ['comerciar', 'hablar'],  // opciones (ver edificios.js: MENUS)
 *   horario: ['manana', 'tarde'],   // (públicos) cuándo está abierto; fuera de horario se llama
 *   refugio: 'hotel',           // id de DatosRefugios.REFUGIOS si se puede dormir aquí
 *   descripcion: '…',           // texto del interior
 *   vacia: true,                // casa sin dueños (abandonada): nadie abre
 *   radio: 160,                 // opcional: px alrededor del lugar en que alguien «está aquí»
 * }
 *
 * CÓMO AÑADIR UNA CASA INTERACTIVA
 *   1. Coloca el decorado en DatosBiomas.DECORADOS (casa, casaAdobe, cabanaMontana…).
 *   2. Si va a tener dueños, añade su LUGAR en DatosVida.LUGARES (con tipos: [])
 *      y pon casa: '<lugar>' a los personajes que vivan en ella.
 *   3. Añade aquí una entrada con decorado: [x, y] (la casilla del paso 1),
 *      tipo: 'casa' y lugar: '<lugar>'. No hay que tocar código.
 * ===================================================================== */

const DatosPueblos = (() => {

  const ASENTAMIENTOS = {
    robledo: {
      nombre: 'Robledo', titulo: 'Robledo',
      subtitulo: 'El Pueblo · al oeste del valle',
      bioma: 'pueblo', bando: 'pueblo',
      x: 640, y: 1440, radio: 560, color: '#e9b85c',
      entrada: { x: 1072, y: 1352 },
      descripcion: 'Robledo, el pueblo del oeste: casas de tejado rojo, la plaza de la fuente, el Hotel del Cruce y un alguacil que no duerme.',
    },
    qasira: {
      nombre: 'Qasira', titulo: 'Qasira',
      subtitulo: 'La Aldea del Oasis · al este, en el desierto',
      bioma: 'desierto', bando: 'aldea',
      x: 3392, y: 1560, radio: 470, color: '#e07a4a',
      entrada: { x: 3040, y: 1460 },
      descripcion: 'Qasira, la aldea del oasis: casas de adobe, el pozo central, la posada de las caravanas y la tienda roja de la jefa.',
    },
  };

  /* Pista temprana: llega al empezar (diario, noticias y aviso) */
  const PISTA = {
    titulo: 'Dos pueblos, un camino',
    texto: 'Al oeste del bosque está Robledo, el Pueblo, con su hotel y su mercado. Al este, cruzando el desierto, Qasira, la Aldea del Oasis. ' +
      'El camino real los une pasando por aquí. Dicen que entre ambos se está cociendo una guerra.',
    aviso: 'Robledo queda al oeste y Qasira al este: sigue el camino real (mira el mapa, M)',
  };

  const EDIFICIOS = [
    /* ---------------- ROBLEDO (El Pueblo) ---------------- */
    { id: 'hotel', decorado: [54, 76], nombre: 'El Hotel del Cruce', tipo: 'publico', lugar: 'posada',
      encargados: ['hortensia', 'lalo', 'herminia'], menu: ['dormir', 'hotel', 'hablar'], horario: ['manana', 'tarde', 'noche'],
      refugio: 'hotel', descripcion: 'Un comedor con olor a guiso, la escalera de las habitaciones y Doña Hortensia contando llaves.' },
    { id: 'concejo', decorado: [40, 71], nombre: 'La casa del concejo', tipo: 'publico', lugar: 'concejo',
      encargados: ['petra', 'gaspar'], menu: ['tablon', 'hablar'], horario: ['manana', 'tarde'],
      descripcion: 'Bancos de madera, el tablón de bandos y la campana que llama a asamblea.' },
    { id: 'templo', decorado: [30, 71], nombre: 'El templo', tipo: 'publico', lugar: 'templo',
      encargados: ['bruno'], menu: ['rezar', 'hablar'], horario: ['manana', 'tarde', 'noche'],
      descripcion: 'Velas, una vidriera de colores y el silencio de la piedra.' },
    { id: 'botica', decorado: [31, 77], nombre: 'La botica de Salvia', tipo: 'publico', lugar: 'botica',
      encargados: ['salvia'], menu: ['comerciar', 'hablar'], horario: ['manana', 'tarde'],
      descripcion: 'Frascos verdes, manojos de hierbas colgando y un mortero que no descansa.' },
    { id: 'herreria', decorado: [20, 80], nombre: 'La herrería', tipo: 'publico', lugar: 'herreria',
      encargados: ['marta'], menu: ['comerciar', 'hablar'], horario: ['manana', 'tarde'],
      descripcion: 'La fragua ruge. Hay herraduras, cuchillos y una lanza a medio forjar.' },
    { id: 'panaderia', decorado: [44, 95], nombre: 'La panadería', tipo: 'publico', lugar: 'panaderia',
      encargados: ['mateo'], menu: ['comerciar', 'hablar'], horario: ['manana', 'tarde'],
      descripcion: 'Huele a pan caliente. Hogazas en el mostrador y harina por todas partes.' },
    { id: 'taller', decorado: [26, 80], nombre: 'El taller del carretero', tipo: 'publico', lugar: 'taller',
      encargados: [], menu: ['hablar'], horario: ['manana', 'tarde'],
      descripcion: 'Ruedas, ejes y virutas. El carretero ha salido.' },
    { id: 'establo', decorado: [16, 87], nombre: 'El establo', tipo: 'publico', lugar: 'establo',
      encargados: [], menu: ['hablar'], horario: ['manana', 'tarde', 'noche'], refugio: 'establo',
      descripcion: 'Heno, dos mulas y el calor de los animales.' },
    { id: 'guardia', decorado: [62, 92], nombre: 'El puesto de la guardia', tipo: 'publico', lugar: 'puestoGuardia',
      encargados: ['fermin'], menu: ['entregarse', 'hablar'], horario: ['manana', 'tarde', 'noche'],
      descripcion: 'Un calabozo, un catre y la lista de los buscados clavada en la pared.' },
    { id: 'mercado', decorado: [51, 91], nombre: 'El mercado de Robledo', tipo: 'publico', lugar: 'mercado',
      encargados: ['bartolo', 'tobias'], menu: ['comerciar', 'hablar'], horario: ['manana', 'tarde'],
      descripcion: 'Toldos de colores, verduras, telas y el pregón de Bartolo.' },
    // Casas de las familias
    { id: 'casaTejon', decorado: [31, 93], nombre: 'Casa Tejón', tipo: 'casa', lugar: 'casaTejon' },
    { id: 'casaNutria', decorado: [22, 87], nombre: 'Casa Nutria', tipo: 'casa', lugar: 'casaNutria' },
    { id: 'casaZorro', decorado: [26, 93], nombre: 'Casa Zorro', tipo: 'casa', lugar: 'casaZorro' },
    { id: 'casaGata', decorado: [44, 101], nombre: 'Casa Gata', tipo: 'casa', lugar: 'casaGata' },
    { id: 'casaBruno', decorado: [25, 71], nombre: 'Casa del hermano Bruno', tipo: 'casa', lugar: 'casaBruno' },
    { id: 'casaHerminia', decorado: [60, 76], nombre: 'Casa de Herminia', tipo: 'casa', lugar: 'casaHerminia' },
    { id: 'casaSalvia', decorado: [27, 87], nombre: 'Casa de Salvia', tipo: 'casa', lugar: 'casaSalvia' },
    { id: 'casaMateo', decorado: [36, 93], nombre: 'Casa de Mateo', tipo: 'casa', lugar: 'casaMateo' },
    { id: 'casaAnselmo', decorado: [50, 101], nombre: 'Casa de Anselmo', tipo: 'casa', lugar: 'casaAnselmo' },
    { id: 'casaFermin', decorado: [56, 101], nombre: 'Casa de Fermín', tipo: 'casa', lugar: 'casaFermin' },
    { id: 'casaVieja', decorado: [35, 71], nombre: 'La casa del molinero (vacía)', tipo: 'casa', vacia: true,
      descripcion: 'Polvo, una mesa coja y un saco de harina olvidado. Hace años que nadie vive aquí.' },
    { id: 'casaOeste', decorado: [15, 80], nombre: 'Una casa cerrada (vacía)', tipo: 'casa', vacia: true,
      descripcion: 'Contraventanas clavadas y telarañas. Sus dueños se fueron al empezar los rumores de guerra.' },
    { id: 'casaHuertos', decorado: [35, 101], nombre: 'La casa de los huertos (vacía)', tipo: 'casa', vacia: true,
      descripcion: 'Aperos de labranza y un catre de paja. Alguien duerme aquí a veces.' },

    /* ---------------- QASIRA (Aldea del Oasis) ---------------- */
    { id: 'posadaOasis', decorado: [197, 97], nombre: 'La Posada de las Caravanas', tipo: 'publico', lugar: 'caravasar', radio: 160,
      x: 3152, y: 1560, encargados: ['zahira', 'jalil'], menu: ['dormir', 'comerciar', 'hablar'], horario: ['manana', 'tarde', 'noche'],
      refugio: 'posadaOasis', descripcion: 'Alfombras, té con menta y viajeros dormidos sobre sus fardos.' },
    { id: 'tiendaJefa', decorado: [214, 85], nombre: 'La tienda roja de la jefa', tipo: 'publico', lugar: 'tiendaJefa',
      encargados: ['sahira', 'zahir'], menu: ['hablar'], horario: ['manana', 'tarde', 'noche'],
      descripcion: 'Cojines, mapas del desierto y el estandarte de Qasira.' },
    { id: 'cuartelOasis', decorado: [204, 92], nombre: 'El cuartel de Qasira', tipo: 'publico', lugar: 'cuartelOasis',
      encargados: ['zahir', 'tarek', 'kamil'], menu: ['comerciar', 'hablar'], horario: ['manana', 'tarde', 'noche'],
      descripcion: 'Lanzas en hilera, escudos de cuero y el olor del aceite de las armas.' },
    { id: 'almacenAgua', decorado: [224, 92], nombre: 'El almacén de agua', tipo: 'publico', lugar: 'almacenAgua',
      encargados: ['yamila'], menu: ['comerciar', 'hablar'], horario: ['manana', 'tarde'],
      descripcion: 'Tinajas enormes, frescas al tacto. Aquí se guarda la vida de la aldea.' },
    { id: 'mercadoOasis', decorado: [207, 100], nombre: 'El mercado de caravanas', tipo: 'publico', lugar: 'mercadoOasis',
      encargados: ['idris'], menu: ['comerciar', 'hablar'], horario: ['manana', 'tarde'],
      descripcion: 'Especias, alfombras y cuchillos curvos bajo los toldos.' },
    { id: 'casaAgua', decorado: [228, 99], nombre: 'Casa del Agua', tipo: 'casa', lugar: 'casaAdobe1' },
    { id: 'casaComercio', decorado: [227, 94], nombre: 'Casa del Comercio', tipo: 'casa', lugar: 'casaAdobe2' },
    { id: 'casaSabio', decorado: [219, 87], nombre: 'Casa del Sabio', tipo: 'casa', lugar: 'casaAdobe3' },
    { id: 'casaVigia', decorado: [206, 107], nombre: 'El puesto del vigía', tipo: 'casa', lugar: 'casaAdobe4' },
    { id: 'casaTejedores', decorado: [232, 96], nombre: 'Casa de los tejedores (vacía)', tipo: 'casa', vacia: true,
      descripcion: 'Un telar parado y madejas de lana teñida. Los tejedores se marcharon con la última caravana.' },
    { id: 'casaPalmeral', decorado: [231, 102], nombre: 'Casa del palmeral (vacía)', tipo: 'casa', vacia: true,
      descripcion: 'Dátiles secos en un cesto y una estera enrollada.' },
    { id: 'casaSur', decorado: [214, 110], nombre: 'Casa del sur (vacía)', tipo: 'casa', vacia: true,
      descripcion: 'Arena en el suelo: el viento entra por la ventana rota.' },
    { id: 'casaPozo', decorado: [208, 112], nombre: 'Casa del aguador viejo (vacía)', tipo: 'casa', vacia: true,
      descripcion: 'Cántaros vacíos y un retrato borroso de un aguador con su camello.' },

    /* ---------------- MONTAÑA Y RUINAS ---------------- */
    { id: 'refugioMontana', decorado: [122, 20], nombre: 'El refugio de la montaña', tipo: 'publico', lugar: 'refugio',
      encargados: ['toribio'], menu: ['dormir', 'hablar'], horario: ['manana', 'tarde', 'noche'],
      refugio: 'refugioMontana', descripcion: 'Un fuego que no se apaga, mantas raídas y botas secándose.' },
    { id: 'cabanaValle', decorado: [116, 23], nombre: 'La cabaña del valle helado', tipo: 'casa', lugar: 'cabanaMontana1' },
    { id: 'cabanaPaso', decorado: [126, 25], nombre: 'La cabaña del paso', tipo: 'casa', lugar: 'cabanaMontana2' },
    { id: 'santuario', decorado: [132, 13], nombre: 'El santuario antiguo', tipo: 'publico', lugar: 'santuario',
      encargados: ['valeria', 'astrid'], menu: ['rezar', 'hablar'], horario: ['manana', 'tarde', 'noche'],
      descripcion: 'Piedra helada, una llama dorada y runas que nadie sabe leer.' },
    { id: 'tiendaNegra', decorado: [129, 158], nombre: 'La tienda del mercado negro', tipo: 'publico', lugar: 'mercadoNegro',
      encargados: ['malcor', 'fabiola'], menu: ['comerciar', 'hablar'], horario: ['tarde', 'noche'],
      descripcion: 'Lona negra, farolillo morado y cosas que mejor no preguntar de dónde vienen.' },
    // Fase 9B: la guarida tiene puerta (y dentro, su interior)
    { id: 'guarida', decorado: [90, 180], nombre: 'La guarida de los Rotos', tipo: 'casa', lugar: 'guaridaRotos',
      descripcion: 'Una boca de túnel entre escombros. Huele a humo y a botín.' },
  ];

  return Object.freeze({ ASENTAMIENTOS, PISTA, EDIFICIOS });
})();
