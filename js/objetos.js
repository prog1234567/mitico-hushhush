'use strict';
/* =====================================================================
 * objetos.js — DATOS de los objetos (fase 4). Solo datos.
 *
 * La lógica está en inventario.js (llevar, usar, comerciar, heredar) y en
 * acciones.js (cómo influye cada etiqueta en cada acción).
 *
 * ---------------------------------------------------------------------
 * FORMATO DE UN OBJETO
 * ---------------------------------------------------------------------
 * {
 *   id: 'cuchillo',                 // único, sin espacios (se guarda en la partida)
 *   nombre: 'cuchillo',             // en minúscula
 *   genero: 'm',                    // 'm' | 'f' | 'fp' ("un cuchillo", "una cuerda", "unas hierbas")
 *   descripcion: '…',
 *   etiquetas: ['afilado'],         // LAS REGLAS MIRAN SOLO ESTO (ver ETIQUETAS)
 *   precio: 6,                      // monedas (valor de referencia)
 *   usos: 8,                        // usos o durabilidad; null = no se gasta
 *   rareza: 'comun',                // comun | raro | unico
 *   calidad: 1,                     // opcional: multiplica lo que aportan sus etiquetas
 *   letal: 0.7,                     // opcional (veneno): probabilidad de que mate
 *   daComida: 2,                    // opcional: provisiones que da al comerlo (1)
 * }
 *
 * CÓMO AÑADIR UN OBJETO: copia una entrada de LISTA y cambia sus datos.
 * Con sus etiquetas ya sirve para las acciones, los eventos y las tiendas.
 * Para que aparezca en la partida, añádelo a TIENDAS, POSESIONES,
 * HALLAZGOS o al efecto "darObjeto" de un evento (events.js).
 * ===================================================================== */

const DatosObjetos = (() => {

  /* Etiquetas conocidas: id → cómo se nombra en la interfaz */
  const ETIQUETAS = {
    afilado: 'afilado', contundente: 'contundente', arma: 'arma', veneno: 'veneno', fuego: 'fuego',
    sigilo: 'sigilo', ganzua: 'ganzúa', cuerda: 'cuerda', cavar: 'sirve para cavar', herramienta: 'herramienta',
    comida: 'comida', bebida: 'bebida', medicina: 'medicina', amuleto: 'amuleto', disfraz: 'disfraz',
    valioso: 'valioso', pesado: 'pesado', cierre: 'cierre', mapa: 'mapa', carta: 'escrito',
  };

  const LISTA = [
    { id: 'cuchillo', nombre: 'cuchillo', genero: 'm', descripcion: 'Hoja corta y bien cuidada.', etiquetas: ['afilado', 'arma', 'herramienta'], precio: 7, usos: 10, rareza: 'comun' },
    { id: 'lanza', nombre: 'lanza del desierto', genero: 'f', descripcion: 'Asta ligera con punta de bronce templado.', etiquetas: ['afilado', 'arma'], precio: 11, usos: 12, rareza: 'comun', calidad: 1.2 },
    { id: 'cuchilloOxidado', nombre: 'cuchillo oxidado', genero: 'm', descripcion: 'Corta mal y mancha las manos de naranja.', etiquetas: ['afilado', 'arma'], precio: 2, usos: 3, rareza: 'comun', calidad: 0.5 },
    { id: 'hacha', nombre: 'hacha de leñador', genero: 'f', descripcion: 'Pesa, pero parte lo que le pongan delante.', etiquetas: ['afilado', 'arma', 'pesado', 'herramienta'], precio: 10, usos: 12, rareza: 'comun', calidad: 1.2 },
    { id: 'garrote', nombre: 'garrote', genero: 'm', descripcion: 'Una rama gruesa de encina.', etiquetas: ['contundente', 'arma', 'pesado'], precio: 3, usos: 15, rareza: 'comun' },
    { id: 'veneno', nombre: 'frasco de veneno', genero: 'm', descripcion: 'Un líquido sin color. Mejor no olerlo.', etiquetas: ['veneno'], precio: 14, usos: 1, rareza: 'raro', letal: 0.75 },
    { id: 'setaMortal', nombre: 'seta pálida', genero: 'f', descripcion: 'Bonita. Demasiado bonita.', etiquetas: ['veneno', 'comida'], precio: 4, usos: 1, rareza: 'comun', letal: 0.35 },
    { id: 'panEnvenenado', nombre: 'pan envenenado', genero: 'm', descripcion: 'Huele a pan. Esa es la idea.', etiquetas: ['veneno', 'comida'], precio: 10, usos: 1, rareza: 'raro', letal: 0.7, calidad: 1.4 },
    { id: 'ganzua', nombre: 'ganzúa', genero: 'f', descripcion: 'Un alambre doblado con mucho oficio.', etiquetas: ['ganzua', 'herramienta'], precio: 8, usos: 4, rareza: 'raro' },
    { id: 'cuerda', nombre: 'cuerda', genero: 'f', descripcion: 'Cáñamo trenzado, varias brazas.', etiquetas: ['cuerda'], precio: 4, usos: 6, rareza: 'comun' },
    { id: 'garfio', nombre: 'cuerda con garfio', genero: 'f', descripcion: 'Para trepar donde no te han invitado.', etiquetas: ['cuerda', 'ganzua', 'herramienta'], precio: 12, usos: 5, rareza: 'raro' },
    { id: 'antorcha', nombre: 'antorcha', genero: 'f', descripcion: 'Resina y trapo. Alumbra y espanta.', etiquetas: ['fuego', 'contundente'], precio: 2, usos: 3, rareza: 'comun' },
    { id: 'capaOscura', nombre: 'capa oscura', genero: 'f', descripcion: 'De noche eres una sombra más.', etiquetas: ['sigilo'], precio: 12, usos: null, rareza: 'raro' },
    { id: 'mascara', nombre: 'máscara de corteza', genero: 'f', descripcion: 'Con ella cuesta saber quién eres.', etiquetas: ['disfraz'], precio: 9, usos: 5, rareza: 'raro' },
    { id: 'pala', nombre: 'pala', genero: 'f', descripcion: 'Mango gastado, hoja ancha.', etiquetas: ['cavar', 'contundente', 'herramienta', 'pesado'], precio: 6, usos: 8, rareza: 'comun' },
    { id: 'pan', nombre: 'hogaza de pan', genero: 'f', descripcion: 'Del día. O casi.', etiquetas: ['comida'], precio: 2, usos: 1, rareza: 'comun' },
    { id: 'queso', nombre: 'queso curado', genero: 'm', descripcion: 'Aguanta semanas en el morral.', etiquetas: ['comida'], precio: 4, usos: 1, rareza: 'comun', daComida: 2 },
    { id: 'vino', nombre: 'bota de vino', genero: 'f', descripcion: 'Suelta las lenguas y cierra los ojos.', etiquetas: ['bebida'], precio: 5, usos: 2, rareza: 'comun' },
    { id: 'hierbas', nombre: 'hierbas curativas', genero: 'fp', descripcion: 'Un manojo que huele a monte.', etiquetas: ['medicina'], precio: 5, usos: 1, rareza: 'comun' },
    { id: 'amuleto', nombre: 'amuleto del bosque', genero: 'm', descripcion: 'Madera viva atada con crin. Late un poco.', etiquetas: ['amuleto', 'valioso'], precio: 18, usos: null, rareza: 'unico' },
    { id: 'candado', nombre: 'candado', genero: 'm', descripcion: 'Hierro frío y una sola llave.', etiquetas: ['cierre', 'pesado'], precio: 5, usos: null, rareza: 'comun' },
    { id: 'soborno', nombre: 'bolsita de monedas viejas', genero: 'f', descripcion: 'Tintinea de una manera muy persuasiva.', etiquetas: ['valioso'], precio: 12, usos: 1, rareza: 'raro' },
    { id: 'anillo', nombre: 'anillo de plata', genero: 'm', descripcion: 'Tiene unas iniciales medio borradas.', etiquetas: ['valioso'], precio: 16, usos: null, rareza: 'raro' },
    { id: 'mapaViejo', nombre: 'mapa viejo', genero: 'm', descripcion: 'Dibujado por alguien que anduvo mucho.', etiquetas: ['mapa', 'carta'], precio: 8, usos: 1, rareza: 'raro' },
    { id: 'cartas', nombre: 'fajo de cartas', genero: 'm', descripcion: 'Letra apretada y nombres conocidos.', etiquetas: ['carta'], precio: 3, usos: null, rareza: 'raro' },
    { id: 'pergaminoAntiguo', nombre: 'pergamino antiguo', genero: 'm', descripcion: 'Tinta vegetal sobre corteza seca: habla del rito del bosque.', etiquetas: ['carta', 'amuleto'], precio: 16, usos: null, rareza: 'unico', conocimiento: 'pergaminoSagrado' },
    { id: 'salvoconducto', nombre: 'salvoconducto sellado', genero: 'm', descripcion: 'Un permiso con sello de cera casi indistinguible del real.', etiquetas: ['carta', 'disfraz'], precio: 11, usos: 3, rareza: 'raro' },
    { id: 'martillo', nombre: 'martillo', genero: 'm', descripcion: 'De carretero.', etiquetas: ['contundente', 'herramienta', 'arma'], precio: 5, usos: 12, rareza: 'comun' },
  ];

  /* Qué pasa al USAR un objeto desde el inventario, según sus etiquetas.
     efectos: como en events.js · revelarMapa: px alrededor del jugador */
  const USOS = [
    { etiqueta: 'veneno', texto: null },   // un veneno no se usa en uno mismo
    { etiqueta: 'medicina', texto: 'Te aplicas las hierbas. El dolor afloja.', efectos: { flags: { herido: false } } },
    { etiqueta: 'comida', texto: 'Lo guardas como provisiones para el camino.', comida: true },
    { etiqueta: 'bebida', texto: 'Un trago largo. Te sientes un poco más valiente.', efectos: { stats: { valentia: 2 } } },
    { etiqueta: 'mapa', texto: 'El mapa te enseña sendas que no conocías.', revelarMapa: 560 },
  ];

  /* Combinar dos objetos (por etiquetas): uno debe tener la primera y otro la segunda */
  const COMBINACIONES = [
    { etiquetas: ['veneno', 'comida'], da: 'panEnvenenado' },
    { etiquetas: ['cuerda', 'herramienta'], da: 'garfio' },
  ];

  /* Lo que lleva encima y guarda en casa cada personaje al empezar.
     POR_PERSONAJE tiene prioridad sobre POR_RUTINA. */
  const POSESIONES = {
    porPersonaje: {
      bartolo: { encima: ['pan', 'queso', 'cuerda', 'ganzua'], casa: ['anillo', 'candado', 'vino'] },
      tobias: { encima: ['pan'], casa: ['cartas'] },
      grisela: { encima: ['ganzua', 'cuchilloOxidado'], casa: ['mascara', 'anillo'] },
      anselmo: { encima: ['cuchillo', 'mapaViejo'], casa: ['vino'] },
      petra: { encima: ['candado'], casa: ['soborno', 'cartas'] },
      lucia: { encima: ['hierbas', 'hierbas'], casa: ['veneno', 'hierbas'] },
      corvino: { encima: ['setaMortal'], casa: ['amuleto', 'capaOscura'] },
      romero: { encima: ['garrote', 'antorcha'], casa: ['cuchillo', 'cuerda'] },
      herminia: { encima: ['pan', 'vino'], casa: ['queso', 'vino', 'cartas'] },
      fermin: { encima: ['garrote', 'candado'], casa: ['soborno'] },
      zahira: { encima: ['mapaViejo', 'cuchillo'], casa: ['anillo', 'vino'] },
      jalil: { encima: ['cuerda', 'pan'], casa: ['mapaViejo'] },
      brunilda: { encima: ['hacha', 'cuerda'], casa: ['queso'] },
      eloy: { encima: ['pala', 'antorcha'], casa: ['martillo'] },
      ciro: { encima: ['ganzua', 'garfio'], casa: ['mascara', 'anillo'] },
      mirta: { encima: ['capaOscura', 'veneno'], casa: ['soborno', 'cartas'] },
      // Fase 6A: nuevos vecinos del Pueblo
      agata: { encima: ['pan'], casa: ['cartas', 'amuleto'] },
      nina: { encima: [], casa: [] },
      rufo: { encima: ['hacha', 'cuerda'], casa: ['pan'] },
      pipo: { encima: [], casa: [] },
      gaspar: { encima: ['cartas', 'soborno'], casa: ['anillo'] },
      marta: { encima: ['martillo', 'cuchillo'], casa: ['hacha', 'candado'] },
      zuri: { encima: [], casa: [] },
      olmo: { encima: ['garrote'], casa: ['cuchillo', 'mapaViejo'] },
      hortensia: { encima: ['vino', 'candado'], casa: ['soborno', 'queso'] },
      lalo: { encima: ['vino'], casa: ['ganzua'] },
      salvia: { encima: ['hierbas', 'hierbas'], casa: ['veneno', 'vino'] },
      bruno: { encima: ['antorcha', 'pan'], casa: ['cartas', 'hierbas'] },
      mateo: { encima: ['pan', 'queso'], casa: ['vino', 'candado'] },
      // Fase 6B: habitantes de la Aldea del Oasis
      sahira: { encima: ['lanza', 'cartas'], casa: ['soborno', 'anillo'] },
      zahir: { encima: ['lanza', 'cuchillo'], casa: ['antorcha'] },
      yamila: { encima: ['pan'], casa: ['hierbas', 'cuerda'] },
      laila: { encima: ['hierbas', 'hierbas'], casa: ['veneno', 'vino'] },
      omar: { encima: [], casa: [] },
      idris: { encima: ['mapaViejo', 'soborno'], casa: ['anillo', 'vino'] },
      tarek: { encima: ['martillo', 'cuchillo'], casa: ['lanza', 'candado'] },
      hakim: { encima: ['cartas', 'amuleto'], casa: ['mapaViejo'] },
      nadia: { encima: ['pan', 'hierbas'], casa: ['pala'] },
      kamil: { encima: ['cuchillo', 'antorcha'], casa: ['cuerda'] },
      // Fase 6C: Montaña, Bosque y Ruinas
      basilio: { encima: ['hierbas'], casa: ['amuleto', 'queso'] },
      valeria: { encima: ['lanza'], casa: ['pergaminoAntiguo', 'cartas'] },
      toribio: { encima: ['hacha', 'vino'], casa: ['cuchillo', 'soborno'] },
      matea: { encima: ['queso', 'cuerda'], casa: ['pan'] },
      astrid: { encima: ['mapaViejo'], casa: ['cartas'] },
      rodrigo: { encima: ['cuerda', 'antorcha'], casa: ['pala'] },
      silvana: { encima: ['cuchillo', 'hierbas'], casa: ['mapaViejo'] },
      morgana: { encima: ['amuleto'], casa: ['veneno', 'hierbas'] },
      baldo: { encima: [], casa: ['queso'] },
      reinaldo: { encima: ['cuchillo', 'soborno'], casa: ['capaOscura', 'anillo'] },
      malcor: { encima: ['lanza', 'veneno'], casa: ['soborno', 'ganzua'] },
      fabiola: { encima: ['salvoconducto', 'cartas'], casa: ['ganzua', 'mascara'] },
      severo: { encima: ['hierbas', 'veneno'], casa: ['vino', 'hierbas'] },
      pica: { encima: ['ganzua'], casa: ['anillo'] },
      nico: { encima: ['cuchilloOxidado'], casa: ['pan'] },
      silvio: { encima: ['cartas'], casa: ['soborno'] },
      dalia: { encima: ['garrote', 'antorcha'], casa: ['cuerda'] },
    },
    porRutina: {
      lenador: { encima: ['hacha'], casa: ['pan'] },
      pescador: { encima: ['cuchillo'], casa: ['cuerda'] },
      artesano: { encima: ['martillo'], casa: ['pala'] },
      campesino: { encima: ['pan'], casa: ['pala'] },
      defecto: { encima: ['pan'], casa: [] },
    },
  };

  /* Quién tiene género a la venta (además de lo que lleve). Se repone cada mañana.
     Las claves son ids de personaje o de rutina (comerciantes). */
  const TIENDAS = {
    bartolo: ['cuchillo', 'cuerda', 'antorcha', 'pan', 'queso', 'pala', 'candado'],
    lucia: ['hierbas'],
    salvia: ['hierbas', 'vino', 'setaMortal'],
    marta: ['cuchillo', 'hacha', 'martillo', 'pala', 'candado'],
    mateo: ['pan', 'queso', 'vino'],
    hortensia: ['pan', 'queso', 'vino'],
    mercader: ['pan', 'cuerda', 'antorcha'],
    posadero: ['pan', 'queso', 'vino'],
    panadero: ['pan', 'queso'],
    boticaria: ['hierbas'],
    herrero: ['cuchillo', 'martillo', 'hacha'],
    buhonero: ['cuchilloOxidado', 'cuerda', 'antorcha', 'mapaViejo'],
    caravanero: ['vino', 'mapaViejo', 'cuerda', 'anillo'],
    contrabandista: ['ganzua', 'capaOscura', 'mascara', 'veneno', 'garfio'],
    minero: ['pala', 'antorcha', 'martillo'],
    // Fase 6B: tiendas del Oasis
    idris: ['queso', 'vino', 'cuerda', 'mapaViejo', 'anillo'],
    tarek: ['cuchillo', 'lanza', 'martillo', 'candado'],
    laila: ['hierbas', 'vino'],
    nadia: ['pan', 'queso', 'hierbas'],
    armeroOasis: ['cuchillo', 'lanza', 'martillo'],
    curanderaOasis: ['hierbas'],
    hortelana: ['pan', 'queso'],
    // Fase 6C: mercado negro y montaña
    malcor: ['cuchillo', 'lanza', 'hacha', 'veneno', 'capaOscura'],
    fabiola: ['salvoconducto', 'mapaViejo', 'cartas', 'ganzua'],
    severo: ['hierbas', 'veneno', 'vino'],
    traficante: ['cuchillo', 'lanza', 'veneno', 'capaOscura'],
    falsificador: ['salvoconducto', 'cartas', 'ganzua'],
    curanderoClandestino: ['hierbas', 'veneno'],
    pastor: ['queso', 'pan', 'cuerda'],
  };

  /* Objetos raros que rotan cada pocos días y género del vendedor ambulante */
  const TIENDAS_RAROS = {
    bartolo: ['capaOscura', 'ganzua', 'anillo', 'mapaViejo'],
    marta: ['hacha', 'garfio', 'cuchillo'],
    salvia: ['veneno', 'amuleto', 'hierbas'],
    mateo: ['queso', 'vino'],
    idris: ['soborno', 'capaOscura', 'mapaViejo'],
    tarek: ['lanza', 'garfio', 'cuchillo'],
    malcor: ['garfio', 'mascara', 'veneno', 'soborno'],
    fabiola: ['salvoconducto', 'pergaminoAntiguo', 'mapaViejo'],
    ambulante: ['capaOscura', 'mascara', 'mapaViejo', 'soborno', 'anillo', 'garfio'],
  };

  /* Objetos tirados por el mapa al empezar la partida */
  const HALLAZGOS = [
    { objeto: 'cuchilloOxidado', x: 1512, y: 1412 },
    { objeto: 'cuerda', x: 1908, y: 1716 },
    { objeto: 'setaMortal', x: 1460, y: 1624 },
    { objeto: 'antorcha', x: 2296, y: 1600 },
    { objeto: 'pala', x: 1956, y: 1428 },
    { objeto: 'hierbas', x: 2032, y: 1150 },
    { objeto: 'mapaViejo', x: 2408, y: 1800 },
    // Fase 5: uno por bioma nuevo
    { objeto: 'candado', x: 616, y: 1720 },          // pueblo, junto a los huertos
    { objeto: 'cuchilloOxidado', x: 3320, y: 1784 }, // desierto, entre las dunas
    { objeto: 'garfio', x: 1856, y: 520 },            // montaña, cerca del refugio
    { objeto: 'amuleto', x: 2360, y: 2520 },          // ruinas, bajo los escombros
  ];

  const porIndice = new Map(LISTA.map((o) => [o.id, o]));
  const porId = (id) => porIndice.get(id) || null;

  return Object.freeze({ ETIQUETAS, LISTA, USOS, COMBINACIONES, POSESIONES, TIENDAS, TIENDAS_RAROS, HALLAZGOS, porId });
})();
