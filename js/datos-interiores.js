'use strict';
/* =====================================================================
 * datos-interiores.js — DATOS de los interiores de los edificios (fase 9B).
 *
 * Aquí SOLO hay datos. La lógica que los interpreta está en interiores.js
 * (generar la sala, dibujarla, luz, ocupantes, objetos y transiciones).
 * Los números de ajuste (velocidades, tiradas, luz) están en
 * ConfigMundo.interiores.
 *
 * ---------------------------------------------------------------------
 * CÓMO SE DIBUJA UN MUEBLE
 * ---------------------------------------------------------------------
 * Cada mueble ocupa w×h casillas de 16 px. Su dibujo son «capas»: una
 * lista de rectángulos [x, y, ancho, alto, color] en píxeles, relativos
 * a la esquina superior izquierda de su casilla. Pueden salirse hacia
 * arriba (y negativa): así una chimenea o un armario suben por la pared.
 * El color es una clave de la paleta de la sala (abajo) o un '#rrggbb':
 *   K contorno · M madera · MO madera oscura · MC madera clara
 *   T tela · TC tela clara · TO tela oscura · ME metal · MEO metal oscuro
 *   P piedra · PO piedra oscura · PC piedra clara · PA papel · J paja
 *   V verde · VO verde oscuro · O oro · C cera · B blanco · R rojo
 *   N negro · A agua · @vidrio (cristal según la hora) · @runa (brillo)
 *
 * FORMATO DE UN MUEBLE (MUEBLES)
 * {
 *   nombre: 'Cama',            // lo que se lee al pasar el ratón
 *   w: 1, h: 2,                // casillas que ocupa
 *   bloquea: true,             // no se puede pasar por encima (por defecto sí)
 *   pared: true,               // va colgado en la pared (filas 0-1): no estorba
 *   plano: true,               // está en el suelo (alfombra): se dibuja debajo de todo
 *   capas: [[x, y, w, h, 'M'], …],
 *   encima: […],               // (camas) lo que tapa a quien duerme en ella
 *   capasLuz: […],             // lo que se ve encendido cuando da luz
 *   adornos: { comida: […] },  // variantes de lo que hay encima (opción «adorno»)
 *   llamas: [[x, y, tam], …],  // fuego animado
 *   luz: { dx, dy, radio, rgb, siempre | hogar | noche },
 *                              //   siempre: luce siempre · hogar: si hay alguien
 *                              //   noche: de noche, si hay alguien o está abierto
 *   dormir: { x, y },          // (camas) dónde quedan los pies de quien duerme
 *   puestos: [[dx, dy, dir, actividad], …],   // dónde se pone quien lo usa
 *   uso: 'dormir',             // qué pasa al pulsarlo (ver USOS)
 *   texto: '…',                // descripción al mirarlo
 * }
 *
 * USOS (interiores.js → flow.js): dormir · cofre · rebuscar · leer ·
 *   ventana · esconderse · paso (otra sala) · menu (el menú del edificio) ·
 *   rezar · tablon · buscados · valioso · calentarse · mesa · mirar
 *
 * FORMATO DE UNA PLANTILLA (PLANTILLAS)
 * {
 *   nombre: 'Casa pequeña',
 *   paleta: 'robledo', suelo: 'tablas', pared: 'yeso',
 *   cama: 'cama',              // cama de los dueños (cama, estera, catre, petate)
 *   alfombra: 'alfombra',      // la de los huecos «alfombra»
 *   trabajo: ['atender'],      // actividades preferidas de quien atiende
 *   salas: {
 *     principal: {
 *       ancho: 12, alto: 9,    // casillas (las filas 0-1 son la pared del fondo)
 *       puerta: 6,             // columna de la puerta (en la pared de abajo)
 *       salida: 'vestibulo',   // opcional: la puerta lleva a otra sala, no a la calle
 *       ventanas: [4, 9],      // columnas de las ventanas (pared del fondo)
 *       muebles: [['mesa', 5, 4], ['cofre', 8, 2, { uso: 'cofre' }], …],
 *       huecos: {              // se rellenan según quién vive aquí (semilla de la partida)
 *         camas: [[9, 2], …],  //   una cama por persona de la familia
 *         pared: [[6, 0], …],  //   retratos, tapices, trofeos, amuletos…
 *         oficio: [[6, 0]],    //   2 casillas de pared: lo de su oficio
 *         suelo: [[1, 6], …],  //   juguetes, sacos, trastos, un joyero…
 *         alfombra: [[4, 6]],  //   alfombra si la casa es acomodada
 *       },
 *     },
 *   },
 * }
 *
 * CÓMO AÑADIR UNA PLANTILLA: copia una de PLANTILLAS, cambia el id y
 * la distribución y asígnala en INTERIOR_DE (por id de edificio) o en
 * POR_SPRITE (por decorado). Un edificio también puede llevar
 * «interior: 'plantilla'» en datos-pueblos.js.
 * CÓMO AÑADIR UN MUEBLE: añade una entrada a MUEBLES con sus capas y
 * úsalo en una plantilla. Si es interactivo, ponle «uso».
 * ===================================================================== */

const DatosInteriores = (() => {

  /* -------------------------------------------------------------------
   * PALETAS (se completan con BASE)
   * ------------------------------------------------------------------- */
  const BASE = {
    K: '#1a1520', N: '#0e0c14', B: '#efe6d2', R: '#c0392b', A: '#5a9ac8',
    M: '#8a5a34', MO: '#5e3a22', MC: '#b07a48',
    T: '#a8463c', TC: '#d9784e', TO: '#6e2a26',
    ME: '#8a929c', MEO: '#4a505a',
    P: '#8d8a82', PO: '#5f5c57', PC: '#b4b0a6',
    PA: '#e8dcb8', J: '#d8b56a', V: '#5c8a4a', VO: '#3a5e34', O: '#e9b85c', C: '#f1e6c8',
  };
  const PALETAS = {
    robledo: {},
    oasis: { M: '#9a6a3a', MO: '#64421f', MC: '#c08a50', T: '#c0502e', TC: '#e3a34a', TO: '#7a2e1c', P: '#c9a070', PO: '#9a7448', PC: '#e4c898' },
    montana: { M: '#6b4528', MO: '#432a18', MC: '#8e6038', T: '#4a6a8a', TC: '#7a9ab8', TO: '#2c4058', P: '#7d8590', PO: '#545a64', PC: '#a8b0b8' },
    ruinas: { M: '#5a4a3a', MO: '#3a2e24', MC: '#7a6650', T: '#3a3444', TC: '#6a4a8a', TO: '#221e2a', P: '#6e6a66', PO: '#4a4744', PC: '#8e8a84', O: '#c9a040' },
    templo: { M: '#7a4e2e', T: '#7a3a5a', TC: '#b8647a', TO: '#4a2238', P: '#a8a090', PO: '#787266', PC: '#c8c2b2', O: '#f0c860' },
    botica: { T: '#4a7a5a', TC: '#7aaa7a', TO: '#2a4a34' },
    rotos: { T: '#5a2a2a', TC: '#8a3a3a', TO: '#2a1414' },
  };

  /* -------------------------------------------------------------------
   * SUELOS Y PAREDES (el dibujo de cada «patron» está en interiores.js)
   * ------------------------------------------------------------------- */
  const SUELOS = {
    tablas: { patron: 'tablas', base: '#7a5232', vetas: ['#6c4829', '#86603a', '#73502f'], junta: '#4e321e' },
    baldosa: { patron: 'losas', base: '#b8a88a', vetas: ['#a89878', '#c4b496', '#b0a082'], junta: '#7e7058', tam: 8 },
    losas: { patron: 'losas', base: '#8a867c', vetas: ['#7e7a70', '#96928a', '#848076'], junta: '#5a5850', tam: 16 },
    tierra: { patron: 'tierra', base: '#9a7a54', vetas: ['#8a6c48', '#a8885e'], junta: '#6e5638' },
    tierraOasis: { patron: 'tierra', base: '#c4a070', vetas: ['#b8925e', '#d0ae80'], junta: '#9a7a50' },
    tierraOscura: { patron: 'tierra', base: '#5e5244', vetas: ['#524638', '#6a5e4e'], junta: '#3a3228' },
    piedraFria: { patron: 'losas', base: '#7a8290', vetas: ['#6e7684', '#868e9a', '#727a88'], junta: '#4a5260', tam: 16 },
  };
  const PAREDES = {
    yeso: { patron: 'yeso', cara: '#d9c9a3', sombra: '#bba985', zocalo: '#7a5232', borde: '#4e321e', viga: '#5e3a22' },
    adobe: { patron: 'adobe', cara: '#d4a46c', sombra: '#b8885a', zocalo: '#9a6a3a', borde: '#64421f' },
    troncos: { patron: 'troncos', cara: '#7a5030', sombra: '#5a3a22', zocalo: '#432a18', borde: '#2e1c10' },
    sillares: { patron: 'sillares', cara: '#a8a090', sombra: '#868070', zocalo: '#6a6458', borde: '#4a4640' },
    piedra: { patron: 'sillares', cara: '#8a8680', sombra: '#6a6660', zocalo: '#55524c', borde: '#3a3834' },
    hielo: { patron: 'sillares', cara: '#9aa4b2', sombra: '#7a8492', zocalo: '#5a6472', borde: '#3a4250' },
    lona: { patron: 'lona', cara: '#a8402e', sombra: '#7a2e20', zocalo: '#5a2018', borde: '#3a140e' },
    lonaNegra: { patron: 'lona', cara: '#3a3444', sombra: '#2a2632', zocalo: '#1e1a24', borde: '#120e16' },
    roca: { patron: 'roca', cara: '#5e5a56', sombra: '#46423e', zocalo: '#3a3632', borde: '#24201e' },
    tablones: { patron: 'tablones', cara: '#8a6038', sombra: '#6a4628', zocalo: '#4e321e', borde: '#2e1c10' },
  };

  /* -------------------------------------------------------------------
   * MUEBLES
   * ------------------------------------------------------------------- */
  const MUEBLES = {
    /* ---- camas ---- */
    cama: {
      nombre: 'Cama', w: 1, h: 2, uso: 'dormir',
      capas: [[0, 0, 16, 5, 'MO'], [1, 0, 14, 1, 'MC'], [0, 4, 16, 27, 'K'], [1, 4, 14, 26, 'MO'], [2, 5, 12, 6, 'B'], [1, 11, 14, 19, 'T'], [1, 11, 14, 2, 'TC'], [0, 30, 16, 2, 'MO']],
      encima: [[1, 13, 14, 17, 'T'], [1, 13, 14, 2, 'TC'], [0, 13, 1, 17, 'K'], [15, 13, 1, 17, 'K']],
      dormir: { x: 8, y: 29 },
      texto: 'Una cama de madera con colcha de lana.',
    },
    camaNino: {
      nombre: 'Camita', w: 1, h: 2, uso: 'dormir',
      capas: [[2, 6, 12, 4, 'MO'], [2, 9, 12, 20, 'K'], [3, 9, 10, 19, 'MC'], [4, 10, 8, 5, 'B'], [3, 15, 10, 13, 'V'], [3, 15, 10, 1, '#8ab86a'], [5, 19, 2, 2, 'O'], [9, 23, 2, 2, 'O']],
      encima: [[3, 17, 10, 11, 'V'], [3, 17, 10, 1, '#8ab86a'], [5, 20, 2, 2, 'O'], [9, 24, 2, 2, 'O']],
      dormir: { x: 8, y: 31 },
      texto: 'Una camita pequeña con una colcha de remiendos.',
    },
    catre: {
      nombre: 'Catre', w: 1, h: 2, uso: 'dormir',
      capas: [[1, 6, 14, 25, 'K'], [2, 7, 12, 23, 'J'], [2, 7, 12, 1, '#ecd08a'], [3, 8, 10, 5, 'PA'], [2, 15, 12, 14, '#7a7468'], [2, 15, 12, 1, '#9a948a'], [1, 30, 14, 2, 'MO']],
      encima: [[2, 15, 12, 14, '#7a7468'], [2, 15, 12, 1, '#9a948a']],
      dormir: { x: 8, y: 31 },
      texto: 'Un catre de paja con una manta raída.',
    },
    estera: {
      nombre: 'Estera', w: 1, h: 2, uso: 'dormir',
      capas: [[1, 4, 14, 27, 'TO'], [2, 5, 12, 25, 'TC'], [2, 9, 12, 1, 'T'], [2, 14, 12, 1, 'T'], [2, 19, 12, 1, 'T'], [2, 24, 12, 1, 'T'], [3, 5, 10, 5, 'T'], [2, 15, 12, 14, 'T']],
      encima: [[2, 15, 12, 14, 'T'], [2, 15, 12, 1, 'TC'], [2, 21, 12, 1, 'TO']],
      dormir: { x: 8, y: 30 },
      texto: 'Una estera tejida y una manta de colores.',
    },
    petate: {
      nombre: 'Petate', w: 1, h: 2, uso: 'dormir',
      capas: [[1, 6, 14, 24, 'K'], [2, 7, 12, 22, '#6a5a48'], [3, 7, 10, 5, '#8a7a64'], [2, 15, 12, 13, '#4a4a52'], [2, 15, 12, 1, '#6a6a74']],
      encima: [[2, 15, 12, 13, '#4a4a52'], [2, 15, 12, 1, '#6a6a74']],
      dormir: { x: 8, y: 30 },
      texto: 'Un petate enrollado a medias: aquí se duerme de paso.',
    },
    heno: {
      nombre: 'Montón de heno', w: 2, h: 1, uso: 'dormir',
      capas: [[0, 2, 32, 14, 'K'], [1, 3, 30, 12, 'J'], [1, 3, 30, 2, '#ecd08a'], [1, 8, 30, 1, '#b8954a'], [15, 3, 1, 12, '#b8954a'], [3, 5, 2, 1, '#ecd08a'], [22, 10, 3, 1, '#ecd08a']],
      texto: 'Heno seco y caliente. Pica, pero abriga.',
    },

    /* ---- mesas y asientos ---- */
    mesa: {
      nombre: 'Mesa', w: 2, h: 1, uso: 'mesa',
      capas: [[0, 0, 32, 1, 'K'], [0, 1, 32, 8, 'M'], [1, 1, 30, 1, 'MC'], [0, 9, 32, 3, 'MO'], [2, 12, 2, 4, 'MO'], [28, 12, 2, 4, 'MO']],
      adornos: {
        comida: [[5, 2, 7, 4, '#d9a640'], [6, 2, 5, 1, '#f0c870'], [20, 1, 4, 6, 'PC'], [21, 1, 2, 1, 'B'], [14, 4, 4, 2, 'PC']],
        frascos: [[4, 1, 3, 6, '#5aa86a'], [9, 2, 4, 5, '#8a5aa8'], [18, 3, 7, 3, 'PO'], [19, 2, 5, 1, 'PC'], [27, 1, 2, 6, '#d8a040']],
        papeles: [[3, 2, 9, 6, 'PA'], [5, 3, 5, 1, 'MO'], [16, 2, 8, 5, 'B'], [26, 2, 3, 4, 'K']],
        masa: [[4, 2, 12, 6, 'B'], [6, 3, 7, 3, '#f0e0c0'], [20, 2, 6, 5, '#d9a640'], [27, 3, 3, 3, 'B']],
        monedas: [[6, 3, 3, 3, 'O'], [10, 4, 3, 3, 'O'], [8, 2, 3, 2, '#f8dc90'], [20, 2, 8, 5, 'PA']],
        vacia: [],
      },
      puestos: [[8, 22, 'arriba', 'comer'], [24, 22, 'arriba', 'comer']],
      texto: 'Una mesa de madera gastada por los codos.',
    },
    mesaBaja: {
      nombre: 'Mesa baja', w: 2, h: 1, uso: 'mesa',
      capas: [[3, 4, 26, 8, 'K'], [4, 5, 24, 6, 'O'], [4, 5, 24, 1, '#f8dc90'], [8, 11, 2, 3, 'MO'], [22, 11, 2, 3, 'MO'], [10, 6, 4, 3, 'PC'], [18, 6, 3, 3, '#7a4a2a']],
      puestos: [[6, 22, 'arriba', 'comer'], [26, 22, 'arriba', 'comer']],
      texto: 'Una bandeja de latón con vasitos de té.',
    },
    escritorio: {
      nombre: 'Escritorio', w: 2, h: 1, uso: 'leer',
      capas: [[0, 0, 32, 1, 'K'], [0, 1, 32, 8, 'MO'], [0, 9, 32, 7, 'M'], [2, 1, 10, 7, 'PA'], [3, 3, 7, 1, 'MO'], [3, 5, 6, 1, 'MO'], [16, 2, 8, 6, 'PA'], [26, 2, 3, 4, 'K'], [27, 0, 1, 3, 'B'], [14, 11, 6, 1, 'MO']],
      puestos: [[16, 24, 'arriba', 'escribir']],
      texto: 'Papeles, una pluma y un tintero medio seco.',
    },
    silla: {
      nombre: 'Silla', w: 1, h: 1, bloquea: false,
      capas: [[4, 0, 8, 1, 'K'], [4, 1, 8, 6, 'MO'], [5, 1, 6, 1, 'M'], [3, 7, 10, 4, 'M'], [3, 7, 10, 1, 'MC'], [3, 11, 1, 4, 'MO'], [12, 11, 1, 4, 'MO']],
    },
    taburete: {
      nombre: 'Taburete', w: 1, h: 1, bloquea: false,
      capas: [[4, 7, 8, 4, 'M'], [4, 7, 8, 1, 'MC'], [4, 11, 1, 4, 'MO'], [11, 11, 1, 4, 'MO']],
    },
    banco: {
      nombre: 'Banco', w: 2, h: 1, bloquea: false,
      capas: [[0, 5, 32, 1, 'K'], [0, 6, 32, 4, 'M'], [0, 6, 32, 1, 'MC'], [0, 10, 32, 1, 'MO'], [2, 11, 2, 4, 'MO'], [28, 11, 2, 4, 'MO']],
      puestos: [[8, 8, 'abajo', 'sentarse'], [24, 8, 'abajo', 'sentarse']],
    },
    bancoTemplo: {
      nombre: 'Banco', w: 3, h: 1, bloquea: false,
      capas: [[0, 0, 48, 1, 'K'], [0, 1, 48, 4, 'MO'], [0, 5, 48, 5, 'M'], [0, 5, 48, 1, 'MC'], [0, 10, 48, 1, 'MO'], [2, 11, 2, 4, 'MO'], [23, 11, 2, 4, 'MO'], [44, 11, 2, 4, 'MO']],
      puestos: [[10, 9, 'arriba', 'rezar'], [24, 9, 'arriba', 'rezar'], [38, 9, 'arriba', 'rezar']],
    },
    cojines: {
      nombre: 'Cojines', w: 1, h: 1, bloquea: false, plano: true,
      capas: [[1, 7, 8, 6, 'K'], [2, 8, 6, 4, 'T'], [7, 5, 8, 6, 'K'], [8, 6, 6, 4, 'TC']],
      puestos: [[8, 10, 'arriba', 'charlar']],
    },

    /* ---- guardar ---- */
    cofre: {
      nombre: 'Cofre', w: 1, h: 1, uso: 'cofre',
      capas: [[1, 3, 14, 12, 'K'], [2, 4, 12, 10, 'MO'], [2, 4, 12, 4, 'M'], [2, 4, 12, 1, 'MC'], [2, 8, 12, 1, 'MEO'], [7, 7, 2, 3, 'O']],
      texto: 'Un cofre con herrajes. Está cerrado.',
    },
    joyero: {
      nombre: 'Cajita labrada', w: 1, h: 1, uso: 'valioso', brillo: true,
      capas: [[3, 6, 10, 9, 'K'], [4, 7, 8, 7, 'TO'], [4, 7, 8, 2, 'O'], [7, 9, 2, 2, 'O'], [5, 12, 1, 3, 'MO'], [10, 12, 1, 3, 'MO']],
      texto: 'Una cajita labrada con cierre de latón. Pesa más de lo que parece.',
    },
    alacena: {
      nombre: 'Alacena', w: 1, h: 1, uso: 'rebuscar',
      capas: [[0, -19, 16, 1, 'K'], [0, -18, 16, 33, 'MO'], [1, -17, 14, 31, 'M'], [7, -16, 1, 29, 'MO'], [1, -6, 14, 1, 'MO'], [5, -11, 1, 2, 'O'], [9, -11, 1, 2, 'O'], [2, -16, 4, 2, 'MC']],
      texto: 'Platos, tarros y algún que otro secreto de cocina.',
    },
    armario: {
      nombre: 'Armario', w: 1, h: 1, uso: 'esconderse',
      capas: [[0, -24, 16, 1, 'K'], [0, -23, 16, 38, 'MO'], [1, -22, 14, 36, 'M'], [7, -21, 1, 34, 'MO'], [5, -8, 1, 3, 'O'], [9, -8, 1, 3, 'O'], [1, -22, 14, 2, 'MC']],
      texto: 'Un armario ropero. Cabe alguien dentro, encogido.',
    },
    estante: {
      nombre: 'Estante', w: 2, h: 1, pared: true, uso: 'rebuscar',
      capas: [[0, 18, 32, 2, 'MO'], [2, 20, 2, 3, 'MO'], [28, 20, 2, 3, 'MO'], [3, 11, 4, 7, 'PO'], [4, 10, 2, 1, 'PC'], [9, 13, 6, 5, 'TC'], [17, 10, 4, 8, 'V'], [18, 9, 2, 1, 'VO'], [24, 12, 5, 6, 'ME'], [24, 12, 5, 1, 'PC']],
      texto: 'Tarros, una cesta y una lata abollada.',
    },
    estantePan: {
      nombre: 'Estante del pan', w: 2, h: 1, pared: true,
      capas: [[0, 18, 32, 2, 'MO'], [0, 28, 32, 2, 'MO'], [2, 13, 8, 5, '#d9a640'], [3, 13, 6, 1, '#f0c870'], [12, 12, 8, 6, '#c08a40'], [22, 13, 8, 5, '#d9a640'], [4, 23, 7, 5, '#c08a40'], [14, 24, 6, 4, '#d9a640'], [22, 23, 8, 5, '#c08a40']],
      texto: 'Hogazas, bollos y una trenza de pan con azúcar.',
    },
    casillero: {
      nombre: 'Casillero de llaves', w: 2, h: 1, pared: true,
      capas: [[1, 4, 30, 18, 'K'], [2, 5, 28, 16, 'MO'], [4, 8, 3, 4, 'O'], [10, 8, 3, 4, 'O'], [16, 8, 3, 4, 'O'], [22, 8, 3, 4, 'O'], [7, 14, 3, 4, 'O'], [13, 14, 3, 4, 'O'], [25, 14, 3, 4, 'O']],
      texto: 'Las llaves de las habitaciones, cada una en su gancho.',
    },
    sacos: {
      nombre: 'Sacos', w: 1, h: 1, uso: 'rebuscar',
      capas: [[2, 5, 12, 10, 'K'], [3, 5, 10, 9, 'J'], [3, 5, 10, 1, '#ecd08a'], [6, 3, 4, 3, 'MO']],
      texto: 'Sacos atados con cuerda.',
    },
    barril: {
      nombre: 'Barril', w: 1, h: 1,
      capas: [[3, 1, 10, 14, 'K'], [4, 1, 8, 13, 'M'], [4, 1, 8, 2, 'MC'], [4, 4, 8, 1, 'MEO'], [4, 10, 8, 1, 'MEO']],
      texto: 'Huele a vino agrio.',
    },
    tinaja: {
      nombre: 'Tinaja', w: 1, h: 1,
      capas: [[3, 2, 10, 13, 'K'], [4, 3, 8, 11, '#b5653a'], [5, 1, 6, 3, 'K'], [6, 1, 4, 2, '#9a5030'], [4, 3, 2, 8, '#d08050']],
      texto: 'Una tinaja de barro, fresca al tacto.',
    },
    tinajaGrande: {
      nombre: 'Tinaja grande', w: 1, h: 1,
      capas: [[2, -8, 12, 23, 'K'], [3, -7, 10, 21, '#b5653a'], [5, -10, 6, 3, 'K'], [3, -7, 3, 15, '#d08050'], [3, 8, 10, 1, '#9a5030']],
      texto: 'Agua para semanas. Aquí se guarda la vida de la aldea.',
    },
    cajas: {
      nombre: 'Cajas', w: 1, h: 1, uso: 'rebuscar',
      capas: [[1, 4, 14, 11, 'K'], [2, 5, 12, 9, 'M'], [2, 5, 12, 1, 'MC'], [2, 9, 12, 1, 'MO'], [7, 5, 1, 9, 'MO'], [3, -4, 9, 9, 'K'], [4, -3, 7, 7, 'MC'], [4, 0, 7, 1, 'MO']],
      texto: 'Cajas clavadas. Alguna suena a metal.',
    },
    lena: {
      nombre: 'Leña', w: 1, h: 1,
      capas: [[1, 6, 14, 9, 'K'], [2, 7, 4, 4, '#a07a50'], [6, 7, 4, 4, '#a07a50'], [10, 7, 4, 4, '#a07a50'], [4, 10, 4, 4, '#a07a50'], [8, 10, 4, 4, '#a07a50'], [3, 8, 2, 2, '#6a4a2a'], [7, 8, 2, 2, '#6a4a2a'], [11, 8, 2, 2, '#6a4a2a'], [5, 11, 2, 2, '#6a4a2a'], [9, 11, 2, 2, '#6a4a2a']],
      texto: 'Leña cortada para el invierno.',
    },

    /* ---- fuego y luz ---- */
    chimenea: {
      nombre: 'Chimenea', w: 2, h: 1, uso: 'calentarse',
      capas: [[0, -30, 32, 46, 'K'], [1, -29, 30, 44, 'P'], [1, -29, 30, 2, 'PC'], [3, -24, 6, 4, 'PO'], [20, -20, 8, 4, 'PO'], [-2, -12, 36, 4, 'MO'], [-2, -12, 36, 1, 'MC'], [6, -8, 20, 20, 'N'], [8, -6, 16, 16, '#2a1a14'], [9, 7, 14, 3, 'MO'], [2, 12, 28, 4, 'PO']],
      llamas: [[12, 6, 4], [16, 4, 5], [20, 6, 4]],
      luz: { dx: 16, dy: 6, radio: 90, rgb: [255, 150, 70], hogar: true },
      puestos: [[16, 26, 'arriba', 'cocinar']],
      texto: 'El hogar. Huele a leña y a guiso.',
    },
    hornilla: {
      nombre: 'Fogón', w: 2, h: 1, uso: 'calentarse',
      capas: [[1, -16, 30, 32, 'K'], [2, -15, 28, 30, 'PC'], [2, -15, 28, 2, '#f0dcb0'], [4, -2, 10, 10, 'N'], [18, -2, 10, 10, 'N'], [6, -4, 6, 2, 'MEO'], [20, -4, 6, 2, 'MEO'], [2, 12, 28, 4, 'PO']],
      llamas: [[9, 4, 3], [23, 4, 3]],
      luz: { dx: 16, dy: 2, radio: 70, rgb: [255, 150, 70], hogar: true },
      puestos: [[16, 26, 'arriba', 'cocinar']],
      texto: 'Un fogón de barro con dos bocas.',
    },
    horno: {
      nombre: 'Horno', w: 2, h: 1, uso: 'menu',
      capas: [[0, -22, 32, 38, 'K'], [1, -21, 30, 36, '#b06a44'], [3, -24, 26, 4, 'K'], [4, -23, 24, 3, '#b06a44'], [1, -21, 30, 2, '#d08a5c'], [9, -6, 14, 12, 'N'], [10, -5, 12, 10, '#3a1a10'], [0, 12, 32, 4, 'PO'], [26, -30, 4, 8, 'PO']],
      llamas: [[14, 2, 4], [18, 2, 4]],
      luz: { dx: 16, dy: 0, radio: 80, rgb: [255, 140, 60], hogar: true },
      puestos: [[16, 26, 'arriba', 'hornear']],
      texto: 'El horno de leña. Quema a cualquier hora.',
    },
    fragua: {
      nombre: 'Fragua', w: 2, h: 1,
      capas: [[0, -18, 32, 34, 'K'], [1, -17, 30, 32, 'PO'], [1, -17, 30, 2, 'P'], [4, -6, 24, 8, 'N'], [5, -5, 22, 6, '#7a2010'], [6, -4, 20, 3, '#e05020'], [0, 12, 32, 4, 'PO'], [26, -28, 4, 10, 'PO'], [28, 2, 4, 8, 'MO']],
      llamas: [[10, -4, 3], [16, -5, 4], [22, -4, 3]],
      luz: { dx: 16, dy: -2, radio: 95, rgb: [255, 110, 40], siempre: true },
      puestos: [[16, 26, 'arriba', 'trabajar']],
      texto: 'Las brasas de la fragua laten aunque nadie sople.',
    },
    yunque: {
      nombre: 'Yunque', w: 1, h: 1, uso: 'menu',
      capas: [[1, 4, 14, 5, 'K'], [2, 5, 12, 3, 'MEO'], [0, 5, 3, 2, 'MEO'], [2, 5, 12, 1, 'ME'], [5, 8, 6, 7, 'K'], [6, 8, 4, 6, 'MO']],
      puestos: [[8, 26, 'arriba', 'forjar']],
      texto: 'El yunque, marcado por mil martillazos.',
    },
    hoguera: {
      nombre: 'Hoguera', w: 1, h: 1, uso: 'calentarse',
      capas: [[1, 9, 14, 6, 'K'], [2, 10, 3, 3, 'PO'], [6, 12, 4, 3, 'PO'], [11, 10, 3, 3, 'PO'], [4, 8, 8, 3, 'MO'], [5, 7, 6, 1, 'MC']],
      llamas: [[6, 5, 3], [9, 4, 4], [11, 6, 2]],
      luz: { dx: 8, dy: 4, radio: 100, rgb: [255, 140, 60], siempre: true },
      puestos: [[8, 26, 'arriba', 'calentarse'], [-8, 10, 'derecha', 'calentarse'], [24, 10, 'izquierda', 'calentarse']],
      texto: 'Una hoguera entre piedras. El humo sale por una grieta del techo.',
    },
    brasero: {
      nombre: 'Brasero', w: 1, h: 1, uso: 'calentarse',
      capas: [[3, 6, 10, 6, 'K'], [4, 7, 8, 4, 'MEO'], [5, 6, 6, 1, '#e05020'], [5, 12, 1, 3, 'MEO'], [10, 12, 1, 3, 'MEO']],
      llamas: [[7, 3, 3], [9, 4, 2]],
      luz: { dx: 8, dy: 4, radio: 76, rgb: [255, 150, 70], siempre: true },
      texto: 'Un brasero de cobre con ascuas.',
    },
    llamaSagrada: {
      nombre: 'Llama dorada', w: 1, h: 1, uso: 'rezar',
      capas: [[3, 0, 10, 15, 'K'], [4, 1, 8, 13, 'PC'], [2, -2, 12, 3, 'P'], [5, 0, 6, 2, 'O']],
      llamas: [[6, -6, 3], [8, -9, 4], [10, -6, 3]],
      colorLlama: ['#fff0a0', '#ffd040', '#e0a020'],
      luz: { dx: 8, dy: -6, radio: 110, rgb: [255, 210, 90], siempre: true },
      puestos: [[8, 26, 'arriba', 'rezar']],
      texto: 'Una llama dorada que no consume nada. Nadie recuerda quién la encendió.',
    },
    velas: {
      nombre: 'Candelabro', w: 1, h: 1,
      capas: [[7, -4, 2, 18, 'MEO'], [4, 12, 8, 3, 'MEO'], [4, -6, 2, 5, 'C'], [7, -9, 2, 6, 'C'], [10, -6, 2, 5, 'C'], [4, -2, 8, 1, 'MEO']],
      llamas: [[5, -8, 2], [8, -11, 2], [11, -8, 2]],
      luz: { dx: 8, dy: -8, radio: 56, rgb: [255, 200, 110], siempre: true },
      texto: 'Velas de cera. Alguien las cambia cada mañana.',
    },
    lampara: {
      nombre: 'Lámpara de aceite', w: 1, h: 1, pared: true,
      capas: [[7, 8, 2, 6, 'MEO'], [4, 13, 8, 7, 'K'], [5, 14, 6, 5, '#a08050'], [4, 20, 8, 1, 'MEO']],
      capasLuz: [[5, 14, 6, 5, '#ffe9a0']],
      luz: { dx: 8, dy: 17, radio: 72, rgb: [255, 200, 110], noche: true },
    },
    farol: {
      nombre: 'Farol', w: 1, h: 1, pared: true,
      capas: [[7, 2, 2, 8, 'MEO'], [4, 10, 8, 10, 'K'], [5, 11, 6, 8, '#806040'], [4, 9, 8, 2, 'MEO']],
      capasLuz: [[5, 12, 6, 6, '#ffe090']],
      luz: { dx: 8, dy: 15, radio: 70, rgb: [255, 190, 100], noche: true },
    },

    /* ---- trabajo y comercio ---- */
    mostrador: {
      nombre: 'Mostrador', w: 3, h: 1, uso: 'menu',
      capas: [[0, -8, 48, 24, 'K'], [1, -7, 46, 6, 'MC'], [1, -7, 46, 1, '#d8a070'], [1, -1, 46, 16, 'M'], [1, -1, 46, 1, 'MO'], [16, 0, 1, 14, 'MO'], [32, 0, 1, 14, 'MO']],
      adornos: {
        libro: [[4, -10, 8, 4, 'PA'], [5, -9, 6, 1, 'MO'], [36, -12, 6, 5, 'PC'], [37, -12, 4, 1, 'B']],
        pan: [[4, -11, 9, 4, '#d9a640'], [5, -11, 7, 1, '#f0c870'], [18, -10, 9, 3, '#c08a40'], [32, -11, 9, 4, '#d9a640']],
        frascos: [[4, -13, 3, 6, '#5aa86a'], [9, -12, 4, 5, '#8a5aa8'], [20, -10, 8, 3, 'PO'], [34, -13, 3, 6, '#d8a040'], [40, -12, 3, 5, '#5a8ac8']],
        te: [[6, -11, 6, 4, 'O'], [8, -13, 2, 2, 'O'], [20, -10, 3, 3, 'PC'], [26, -10, 3, 3, 'PC'], [36, -11, 6, 4, 'TC']],
        vacia: [],
      },
      puestos: [[24, -8, 'abajo', 'atender']],
      texto: 'El mostrador, pulido por las monedas.',
    },
    puesto: {
      nombre: 'Puesto', w: 2, h: 1, uso: 'menu',
      capas: [[0, -24, 32, 5, 'T'], [0, -24, 32, 1, 'TC'], [0, -20, 4, 3, 'TC'], [8, -20, 4, 3, 'TC'], [16, -20, 4, 3, 'TC'], [24, -20, 4, 3, 'TC'], [1, -19, 2, 34, 'MO'], [29, -19, 2, 34, 'MO'], [0, 0, 32, 1, 'K'], [0, 1, 32, 6, 'MC'], [0, 7, 32, 8, 'M']],
      adornos: {
        verduras: [[3, -3, 6, 4, 'V'], [11, -2, 6, 3, '#d9a640'], [19, -3, 5, 4, 'R'], [25, -2, 4, 3, 'O']],
        telas: [[3, -4, 7, 5, 'T'], [11, -4, 7, 5, 'TC'], [19, -4, 7, 5, 'V'], [26, -3, 4, 4, 'O']],
        especias: [[3, -3, 5, 4, '#c85a30'], [10, -3, 5, 4, '#e0b030'], [17, -3, 5, 4, '#7a4a2a'], [24, -3, 5, 4, '#a8c85a']],
        armas: [[3, -3, 12, 2, 'ME'], [4, -1, 10, 1, 'MEO'], [18, -4, 2, 6, 'ME'], [22, -4, 2, 6, 'ME'], [26, -3, 3, 4, 'MC']],
      },
      puestos: [[16, -6, 'abajo', 'atender']],
      texto: 'Un puesto con toldo.',
    },
    bancoTrabajo: {
      nombre: 'Banco de trabajo', w: 2, h: 1,
      capas: [[0, 0, 32, 1, 'K'], [0, 1, 32, 7, 'MC'], [0, 8, 32, 4, 'M'], [2, 12, 2, 4, 'MO'], [28, 12, 2, 4, 'MO'], [4, 2, 10, 2, 'MEO'], [18, 1, 8, 4, '#d8b880'], [26, 3, 3, 3, 'MEO']],
      puestos: [[16, 24, 'arriba', 'trabajar']],
      texto: 'Virutas, un cepillo y un eje a medio tornear.',
    },
    telar: {
      nombre: 'Telar', w: 2, h: 1,
      capas: [[1, -16, 2, 32, 'MO'], [29, -16, 2, 32, 'MO'], [1, -16, 30, 2, 'M'], [1, 6, 30, 2, 'M'], [4, -14, 24, 20, '#d9c9a3'], [4, -14, 1, 20, 'T'], [8, -14, 1, 20, 'TC'], [12, -14, 1, 20, 'T'], [16, -14, 1, 20, 'V'], [20, -14, 1, 20, 'T'], [24, -14, 1, 20, 'TC'], [4, -2, 24, 6, 'T']],
      puestos: [[16, 24, 'arriba', 'tejer']],
      texto: 'Un telar con una manta a medias.',
    },
    pesebre: {
      nombre: 'Pesebre', w: 2, h: 1,
      capas: [[0, 4, 32, 11, 'K'], [1, 5, 30, 9, 'MO'], [2, 5, 28, 3, 'J'], [1, 9, 30, 1, 'M']],
      puestos: [[16, 24, 'arriba', 'trabajar']],
      texto: 'El pesebre de las mulas.',
    },
    mula: {
      nombre: 'Mula', w: 2, h: 1,
      capas: [[4, 2, 22, 9, 'K'], [5, 3, 20, 7, '#8a7a6a'], [24, -6, 7, 10, 'K'], [25, -5, 5, 8, '#8a7a6a'], [25, -9, 2, 4, '#8a7a6a'], [28, -9, 2, 4, '#8a7a6a'], [29, -3, 2, 2, 'K'], [6, 10, 2, 5, '#6a5a4a'], [10, 10, 2, 5, '#6a5a4a'], [18, 10, 2, 5, '#6a5a4a'], [22, 10, 2, 5, '#6a5a4a'], [2, 4, 3, 6, '#6a5a4a']],
      texto: 'Una mula que te mira con desconfianza.',
    },
    armero: {
      nombre: 'Armero', w: 2, h: 1,
      capas: [[0, -20, 2, 36, 'MO'], [30, -20, 2, 36, 'MO'], [0, -20, 32, 2, 'M'], [0, 8, 32, 3, 'M'], [5, -24, 2, 32, 'MEO'], [4, -26, 4, 4, 'ME'], [11, -24, 2, 32, 'MO'], [10, -27, 4, 5, 'ME'], [18, -22, 2, 30, 'MEO'], [17, -25, 4, 4, 'ME'], [24, -18, 6, 12, 'K'], [25, -17, 4, 10, 'T']],
      puestos: [[16, 24, 'arriba', 'afilar']],
      texto: 'Lanzas, una espada corta y un escudo de cuero.',
    },
    rejas: {
      nombre: 'Calabozo', w: 3, h: 1,
      capas: [[0, -28, 48, 44, 'K'], [1, -27, 46, 42, '#141018'], [6, -10, 14, 6, '#7a7468'], [3, -27, 2, 43, 'MEO'], [9, -27, 2, 43, 'MEO'], [15, -27, 2, 43, 'MEO'], [21, -27, 2, 43, 'MEO'], [27, -27, 2, 43, 'MEO'], [33, -27, 2, 43, 'MEO'], [39, -27, 2, 43, 'MEO'], [45, -27, 2, 43, 'MEO'], [0, -28, 48, 3, 'MEO'], [0, -6, 48, 2, 'MEO'], [0, 13, 48, 3, 'MEO']],
      texto: 'El calabozo. Un catre, un cubo y unas rayas en la pared contando días.',
    },

    /* ---- culto ---- */
    altar: {
      nombre: 'Altar', w: 2, h: 1, uso: 'rezar',
      capas: [[2, -6, 28, 22, 'K'], [3, -5, 26, 20, 'P'], [3, -5, 26, 2, 'PC'], [1, -8, 30, 6, 'T'], [1, -8, 30, 1, 'TC'], [14, -14, 4, 6, 'O'], [13, -15, 6, 2, 'O'], [5, -14, 2, 6, 'C'], [25, -14, 2, 6, 'C']],
      llamas: [[6, -16, 2], [26, -16, 2]],
      luz: { dx: 16, dy: -14, radio: 70, rgb: [255, 210, 120], siempre: true },
      puestos: [[16, 26, 'arriba', 'rezar']],
      texto: 'Un altar de piedra con un paño bordado.',
    },
    estatua: {
      nombre: 'Estatua', w: 1, h: 1,
      capas: [[3, -24, 10, 39, 'K'], [4, -23, 8, 37, 'PC'], [5, -26, 6, 4, 'K'], [6, -25, 4, 3, 'PC'], [4, 10, 8, 4, 'PO'], [6, -18, 4, 10, 'P']],
      texto: 'Un guardián de piedra, gastado por el hielo. Le falta media cara.',
    },

    /* ---- decoración (huecos) ---- */
    alfombra: {
      nombre: 'Alfombra', w: 3, h: 2, bloquea: false, plano: true,
      capas: [[1, 3, 46, 26, 'TO'], [2, 4, 44, 24, 'T'], [4, 6, 40, 20, 'TC'], [6, 8, 36, 16, 'T'], [10, 14, 4, 4, 'O'], [22, 14, 4, 4, 'O'], [34, 14, 4, 4, 'O']],
    },
    alfombraOasis: {
      nombre: 'Alfombra', w: 3, h: 2, bloquea: false, plano: true,
      capas: [[1, 3, 46, 26, 'TO'], [2, 4, 44, 24, 'T'], [3, 5, 42, 22, 'O'], [5, 7, 38, 18, 'T'], [8, 10, 32, 12, 'TC'], [22, 12, 4, 8, 'T'], [18, 15, 12, 2, 'T']],
    },
    piel: {
      nombre: 'Piel de oso', w: 2, h: 1, bloquea: false, plano: true,
      capas: [[3, 2, 26, 12, 'K'], [4, 3, 24, 10, '#b89068'], [6, 5, 20, 6, '#d0aa80'], [1, 6, 3, 3, '#b89068'], [28, 6, 3, 3, '#b89068']],
    },
    juguetes: {
      nombre: 'Juguetes', w: 1, h: 1, bloquea: false, plano: true, uso: 'mirar',
      capas: [[2, 8, 5, 5, 'K'], [3, 9, 3, 3, 'R'], [3, 9, 1, 1, '#ff8a7a'], [9, 4, 6, 8, 'K'], [10, 5, 4, 4, 'MC'], [10, 9, 1, 3, 'MO'], [13, 9, 1, 3, 'MO'], [11, 3, 2, 2, 'MO'], [4, 13, 3, 2, '#5a8ac8']],
      puestos: [[8, 8, 'abajo', 'jugar']],
      texto: 'Un caballito de madera y una pelota de trapo.',
    },
    trastos: {
      nombre: 'Trastos', w: 1, h: 1, bloquea: false, plano: true, uso: 'rebuscar',
      capas: [[1, 8, 8, 6, '#6a5a64'], [2, 9, 6, 3, '#8a7a84'], [9, 6, 5, 6, 'K'], [10, 7, 3, 4, '#b5653a'], [4, 4, 3, 3, 'PA']],
      texto: 'Ropa sin doblar, un cuenco roto y migas.',
    },
    maceta: {
      nombre: 'Maceta', w: 1, h: 1,
      capas: [[4, 8, 8, 7, 'K'], [5, 9, 6, 5, '#b06a44'], [4, 3, 3, 6, 'V'], [8, 1, 3, 8, 'VO'], [10, 4, 3, 5, 'V'], [6, 2, 2, 3, 'VO']],
      texto: 'Una planta que alguien riega con cariño.',
    },
    escombros: {
      nombre: 'Escombros', w: 1, h: 1,
      capas: [[1, 7, 14, 8, 'K'], [2, 8, 5, 5, 'PO'], [7, 9, 6, 5, 'P'], [4, 6, 4, 4, 'PC'], [11, 11, 3, 3, 'MO']],
    },
    retrato: {
      nombre: 'Retrato', w: 1, h: 1, pared: true, uso: 'leer',
      capas: [[2, 4, 12, 14, 'K'], [3, 5, 10, 12, 'O'], [4, 6, 8, 10, '#5a4a6a'], [6, 8, 4, 4, 'MC'], [5, 12, 6, 4, 'T']],
      texto: 'Un retrato de familia, pintado con más cariño que talento.',
    },
    tapiz: {
      nombre: 'Tapiz', w: 1, h: 1, pared: true,
      capas: [[2, 2, 12, 26, 'K'], [3, 3, 10, 24, 'T'], [4, 5, 8, 20, 'TC'], [5, 7, 6, 16, 'T'], [7, 10, 2, 10, 'O'], [3, 27, 2, 2, 'O'], [7, 27, 2, 2, 'O'], [11, 27, 2, 2, 'O']],
      texto: 'Un tapiz con un árbol bordado.',
    },
    trofeo: {
      nombre: 'Trofeo de guerra', w: 1, h: 1, pared: true, uso: 'leer',
      capas: [[5, 12, 6, 8, 'K'], [6, 13, 4, 6, 'MO'], [1, 4, 2, 10, 'PA'], [13, 4, 2, 10, 'PA'], [3, 10, 2, 3, 'PA'], [11, 10, 2, 3, 'PA'], [6, 9, 4, 5, 'MC'], [4, 5, 1, 4, 'PA'], [11, 5, 1, 4, 'PA']],
      texto: 'Una cornamenta y una muesca por cada pelea ganada.',
    },
    amuleto: {
      nombre: 'Amuleto', w: 1, h: 1, pared: true,
      capas: [[7, 4, 2, 8, 'MO'], [5, 12, 6, 6, 'K'], [6, 13, 4, 4, 'O'], [7, 14, 2, 2, 'V'], [4, 18, 2, 4, 'J'], [10, 18, 2, 4, 'J']],
      texto: 'Un amuleto contra los espíritus del bosque.',
    },
    repisaLibros: {
      nombre: 'Repisa con libros', w: 1, h: 1, pared: true, uso: 'leer',
      capas: [[0, 20, 16, 2, 'MO'], [1, 11, 2, 9, 'R'], [3, 12, 2, 8, 'V'], [5, 10, 3, 10, 'T'], [8, 12, 2, 8, 'O'], [10, 11, 2, 9, '#4a6a8a'], [12, 14, 3, 6, 'MC']],
      texto: 'Unos pocos libros muy leídos.',
    },
    estanteLibros: {
      nombre: 'Librería', w: 2, h: 1, uso: 'leer',
      capas: [[0, -22, 32, 38, 'K'], [1, -21, 30, 36, 'MO'], [2, -20, 28, 8, '#2a1a14'], [2, -10, 28, 8, '#2a1a14'], [2, 0, 28, 8, '#2a1a14'], [1, -12, 30, 2, 'M'], [1, -2, 30, 2, 'M'], [1, 8, 30, 8, 'M'],
        [3, -19, 3, 7, 'R'], [6, -18, 2, 6, 'V'], [8, -19, 3, 7, 'T'], [12, -17, 2, 5, 'O'], [15, -19, 3, 7, '#4a6a8a'], [19, -18, 2, 6, 'MC'], [22, -19, 3, 7, 'R'], [26, -18, 3, 6, 'V'],
        [3, -9, 2, 7, 'O'], [5, -8, 3, 6, '#4a6a8a'], [9, -9, 3, 7, 'R'], [13, -8, 2, 6, 'T'], [16, -9, 3, 7, 'V'], [20, -8, 4, 6, 'PA'], [25, -9, 3, 7, 'MC'],
        [3, 1, 3, 7, 'T'], [7, 2, 2, 6, 'R'], [10, 1, 3, 7, 'MC'], [15, 3, 6, 5, 'PA'], [22, 1, 3, 7, 'V'], [26, 2, 2, 6, 'O']],
      puestos: [[16, 24, 'arriba', 'leer']],
      texto: 'Libros, legajos y cartas atadas con cordel.',
    },
    herramientas: {
      nombre: 'Herramientas', w: 2, h: 1, pared: true,
      capas: [[1, 6, 30, 18, 'K'], [2, 7, 28, 16, 'MO'], [5, 8, 2, 12, 'MEO'], [4, 8, 4, 3, 'ME'], [11, 9, 1, 12, 'MC'], [9, 8, 5, 3, 'MEO'], [17, 8, 2, 13, 'MEO'], [16, 19, 4, 2, 'MEO'], [23, 8, 1, 10, 'MC'], [21, 17, 5, 3, 'ME'], [27, 9, 2, 10, 'MEO']],
      texto: 'Tenazas, martillos y una lima colgados en orden.',
    },
    hierbas: {
      nombre: 'Hierbas colgadas', w: 2, h: 1, pared: true,
      capas: [[0, 6, 32, 1, 'MO'], [3, 7, 4, 9, 'V'], [4, 15, 2, 2, 'VO'], [10, 7, 3, 11, 'J'], [16, 7, 5, 8, 'VO'], [17, 14, 2, 3, 'V'], [24, 7, 4, 10, '#8a6a9a'], [29, 7, 2, 7, 'V']],
      texto: 'Manojos de salvia, tomillo y algo morado que no conoces.',
    },
    frascos: {
      nombre: 'Frascos', w: 2, h: 1, pared: true, uso: 'rebuscar',
      capas: [[0, 12, 32, 2, 'MO'], [0, 24, 32, 2, 'MO'], [2, 5, 4, 7, '#5aa86a'], [3, 4, 2, 1, 'MC'], [8, 6, 3, 6, '#8a5aa8'], [13, 4, 5, 8, '#d8a040'], [20, 6, 4, 6, '#5a8ac8'], [26, 5, 3, 7, '#c85a5a'], [3, 18, 5, 6, '#a8c85a'], [10, 17, 4, 7, '#5aa8a8'], [17, 19, 6, 5, 'PC'], [25, 17, 4, 7, '#8a5aa8']],
      texto: 'Frascos etiquetados con letra apretada.',
    },
    panoplia: {
      nombre: 'Panoplia', w: 2, h: 1, pared: true,
      capas: [[4, 2, 2, 28, 'MO'], [26, 2, 2, 28, 'MO'], [3, 1, 4, 4, 'ME'], [25, 1, 4, 4, 'ME'], [10, 8, 12, 14, 'K'], [11, 9, 10, 12, 'T'], [14, 9, 4, 12, 'O'], [11, 14, 10, 2, 'O']],
      texto: 'Dos lanzas cruzadas tras un escudo.',
    },
    mapa: {
      nombre: 'Mapa', w: 2, h: 1, pared: true, uso: 'leer',
      capas: [[1, 4, 30, 22, 'K'], [2, 5, 28, 20, 'PA'], [5, 8, 10, 6, '#b8c890'], [16, 12, 10, 8, '#c8a870'], [6, 17, 6, 4, '#8ab0c8'], [12, 10, 9, 1, 'R'], [20, 9, 1, 9, 'R'], [22, 16, 3, 3, 'R']],
      puestos: [[16, 40, 'arriba', 'planear']],
      texto: 'Un mapa del valle con marcas en rojo.',
    },
    estandarte: {
      nombre: 'Estandarte', w: 1, h: 1, pared: true,
      capas: [[7, 0, 2, 30, 'MO'], [3, 2, 10, 22, 'K'], [4, 3, 8, 19, 'T'], [6, 8, 4, 5, 'O'], [4, 22, 2, 4, 'T'], [10, 22, 2, 4, 'T']],
      texto: 'Un estandarte con los colores de la casa.',
    },
    tablon: {
      nombre: 'Tablón de bandos', w: 2, h: 1, pared: true, uso: 'tablon',
      capas: [[1, 4, 30, 22, 'K'], [2, 5, 28, 20, '#8a6038'], [4, 7, 8, 9, 'PA'], [14, 6, 7, 6, 'B'], [22, 8, 7, 10, 'PA'], [6, 17, 10, 6, 'B'], [18, 15, 8, 7, 'PA'], [7, 7, 2, 1, 'R'], [17, 6, 1, 1, 'R'], [25, 8, 1, 1, 'R']],
      puestos: [[16, 40, 'arriba', 'leer']],
    },
    rollos: {
      nombre: 'Rollos de tela', w: 2, h: 1, pared: true,
      capas: [[0, 22, 32, 2, 'MO'], [2, 12, 6, 10, 'T'], [9, 14, 6, 8, 'TC'], [16, 12, 6, 10, 'V'], [23, 13, 7, 9, 'O'], [2, 12, 6, 2, 'TO']],
      texto: 'Rollos de tela para vender en la próxima feria.',
    },
    aperos: {
      nombre: 'Aperos', w: 2, h: 1, pared: true,
      capas: [[4, 2, 2, 26, 'MC'], [1, 24, 8, 4, 'MEO'], [13, 2, 2, 26, 'MC'], [10, 2, 8, 3, 'MEO'], [22, 4, 2, 24, 'MC'], [19, 4, 8, 2, 'MEO'], [20, 6, 1, 3, 'MEO'], [23, 6, 1, 3, 'MEO'], [26, 6, 1, 3, 'MEO']],
      texto: 'Una azada, un rastrillo y una pala con barro seco.',
    },
    redes: {
      nombre: 'Redes', w: 2, h: 1, pared: true,
      capas: [[2, 4, 28, 1, 'J'], [2, 10, 28, 1, 'J'], [2, 16, 28, 1, 'J'], [2, 22, 28, 1, 'J'], [4, 4, 1, 19, 'J'], [10, 4, 1, 19, 'J'], [16, 4, 1, 19, 'J'], [22, 4, 1, 19, 'J'], [28, 4, 1, 19, 'J'], [12, 18, 4, 4, '#d8d0c0']],
      texto: 'Redes remendadas que todavía huelen a río.',
    },
    pieles: {
      nombre: 'Pieles', w: 2, h: 1, pared: true,
      capas: [[2, 4, 12, 18, 'K'], [3, 5, 10, 16, '#9a7048'], [5, 8, 6, 10, '#b88a5a'], [18, 6, 12, 16, 'K'], [19, 7, 10, 14, '#6a5a4a'], [21, 10, 6, 8, '#8a7a64']],
      texto: 'Pieles curtidas, puestas a secar.',
    },
    cantaros: {
      nombre: 'Cántaros', w: 2, h: 1, pared: true,
      capas: [[0, 22, 32, 2, 'MO'], [3, 12, 7, 10, 'K'], [4, 13, 5, 8, '#b5653a'], [13, 10, 7, 12, 'K'], [14, 11, 5, 10, '#9a5030'], [23, 13, 6, 9, 'K'], [24, 14, 4, 7, '#b5653a']],
      texto: 'Cántaros para el agua, alineados con cuidado.',
    },
    rueda: {
      nombre: 'Rueda', w: 1, h: 1, pared: true,
      capas: [[2, 4, 12, 12, 'K'], [3, 5, 10, 10, 'MO'], [5, 7, 6, 6, 'K'], [7, 9, 2, 2, 'MC'], [3, 9, 10, 2, 'M'], [7, 5, 2, 10, 'M']],
      texto: 'Una rueda de carro esperando un eje.',
    },
    telaranas: {
      nombre: 'Telarañas', w: 1, h: 1, pared: true,
      capas: [[0, 0, 12, 1, '#b8b8c4'], [0, 0, 1, 12, '#b8b8c4'], [2, 2, 1, 1, '#b8b8c4'], [4, 4, 1, 1, '#b8b8c4'], [6, 6, 1, 1, '#b8b8c4'], [8, 8, 1, 1, '#b8b8c4'], [0, 5, 6, 1, '#9898a4'], [5, 0, 1, 6, '#9898a4']],
    },
    runas: {
      nombre: 'Piedra con runas', w: 2, h: 1, pared: true, uso: 'leer',
      capas: [[2, 2, 28, 26, 'K'], [3, 3, 26, 24, 'PO'], [6, 6, 2, 8, '@runa'], [6, 6, 5, 2, '@runa'], [13, 8, 2, 10, '@runa'], [13, 12, 5, 2, '@runa'], [21, 6, 5, 2, '@runa'], [23, 6, 2, 10, '@runa'], [8, 18, 8, 2, '@runa'], [20, 19, 6, 2, '@runa']],
      texto: 'Runas grabadas que brillan apenas cuando no las miras.',
    },

    /* ---- huecos de la pared y del suelo especiales ---- */
    ventana: {
      nombre: 'Ventana', w: 1, h: 1, pared: true, uso: 'ventana',
      capas: [[1, 4, 14, 16, 'K'], [2, 5, 12, 14, 'MO'], [3, 6, 10, 12, '@vidrio'], [7, 6, 2, 12, 'MO'], [3, 11, 10, 1, 'MO'], [1, 19, 14, 2, 'MC']],
      vidrio: [3, 6, 10, 12],
    },
    ventanaArco: {
      nombre: 'Ventana', w: 1, h: 1, pared: true, uso: 'ventana',
      capas: [[3, 4, 10, 16, 'K'], [4, 6, 8, 13, '@vidrio'], [5, 4, 6, 2, 'K'], [5, 5, 6, 1, '@vidrio'], [3, 19, 10, 2, 'PO']],
      vidrio: [4, 6, 8, 13],
    },
    vidriera: {
      nombre: 'Vidriera', w: 2, h: 1, pared: true, uso: 'ventana', color: true,
      capas: [[4, 2, 24, 24, 'K'], [5, 4, 22, 21, '#3a4a8a'], [6, 6, 9, 8, '#c84a4a'], [17, 6, 9, 8, '#4ac87a'], [6, 15, 9, 9, '#e8c84a'], [17, 15, 9, 9, '#8a4ac8'], [15, 4, 2, 21, 'K'], [5, 14, 22, 1, 'K'], [8, 1, 16, 3, 'K']],
      vidrio: [5, 4, 22, 21],
    },
    escalera: {
      nombre: 'Escalera', w: 2, h: 1, uso: 'paso',
      capas: [[0, -28, 32, 44, 'K'], [1, -27, 30, 42, '#2a1a14'], [2, 10, 28, 5, 'M'], [2, 10, 28, 1, 'MC'], [4, 2, 26, 5, 'M'], [4, 2, 26, 1, 'MC'], [6, -6, 24, 5, 'M'], [6, -6, 24, 1, 'MC'], [8, -14, 22, 5, 'M'], [8, -14, 22, 1, 'MC'], [10, -22, 20, 5, 'M'], [10, -22, 20, 1, 'MC'], [0, -28, 2, 44, 'MO']],
      texto: 'La escalera a las habitaciones.',
    },
    trampilla: {
      nombre: 'Trampilla', w: 1, h: 1, bloquea: false, plano: true, uso: 'esconderse', escondite: true,
      capas: [[1, 1, 14, 14, 'K'], [2, 2, 12, 12, 'MO'], [2, 6, 12, 1, 'K'], [2, 10, 12, 1, 'K'], [7, 6, 2, 2, 'MEO']],
      texto: 'Una trampilla con argolla. Debajo, un hueco oscuro.',
    },
    biombo: {
      nombre: 'Biombo', w: 1, h: 1, uso: 'esconderse',
      capas: [[0, -14, 16, 29, 'K'], [1, -13, 4, 27, 'TC'], [6, -14, 4, 27, 'T'], [11, -13, 4, 27, 'TC'], [5, -12, 1, 25, 'MO'], [10, -12, 1, 25, 'MO']],
      texto: 'Un biombo de tela. Detrás cabe alguien.',
    },
  };

  /* -------------------------------------------------------------------
   * VARIACIÓN POR DUEÑO (interiores.js la aplica con la semilla de la
   * partida + el id del edificio: cada casa es siempre igual)
   * ------------------------------------------------------------------- */
  const DECORACION = {
    // Rutina (oficio) → lo que cuelga en el hueco «oficio» de la pared
    oficios: {
      herrero: 'herramientas', artesano: 'herramientas', minero: 'aperos',
      armeroOasis: 'panoplia', guerreroOasis: 'panoplia', alguacil: 'panoplia', guarda: 'panoplia',
      mercenario: 'panoplia', vigiaOasis: 'panoplia', guardianaMontana: 'panoplia', liderRotos: 'panoplia',
      boticaria: 'hierbas', curandera: 'hierbas', curanderaOasis: 'hierbas', hortelana: 'hierbas',
      curanderoClandestino: 'frascos', hechicera: 'frascos',
      guiaEspiritual: 'estanteLibrosPared', secretario: 'estanteLibrosPared', observador: 'mapa', ancianoOasis: 'estanteLibrosPared',
      mercader: 'rollos', buhonero: 'rollos', caravanero: 'rollos', traficante: 'rollos', falsificador: 'frascos',
      campesino: 'aperos', lenador: 'aperos', pastor: 'pieles', cazador: 'pieles', guardabosques: 'pieles',
      pescador: 'redes', aguadora: 'cantaros', panadero: 'estantePan', camarero: 'estante', posadero: 'estante',
      jefaOasis: 'mapa', guia: 'mapa',
    },
    // Huecos de pared: [mueble, peso base, rasgo que lo hace más probable, umbral]
    pared: [
      ['retrato', 2, null, 0],
      ['tapiz', 2, null, 0],
      ['trofeo', 0, 'valentia', 0.7],
      ['repisaLibros', 0, 'curiosidad', 0.6],
      ['amuleto', 0, 'supersticion', 0.6],
      ['estante', 1, null, 0],
    ],
    // Monedas de la rutina: por debajo, casa pobre; por encima, acomodada
    pobreHasta: 6,
    ricaDesde: 18,
    // Lo que se pone en los huecos del suelo
    suelo: { nino: 'juguetes', pobre: 'trastos', rica: 'joyero', comun: ['sacos', 'maceta', 'barril', 'cajas'] },
  };

  // Un hueco «oficio» que pide una librería de pared (2 casillas)
  MUEBLES.estanteLibrosPared = Object.assign({}, MUEBLES.repisaLibros, {
    nombre: 'Estante de libros', w: 2,
    capas: [[0, 20, 32, 2, 'MO'], [1, 11, 2, 9, 'R'], [3, 12, 2, 8, 'V'], [5, 10, 3, 10, 'T'], [8, 12, 2, 8, 'O'], [10, 11, 2, 9, '#4a6a8a'], [12, 14, 3, 6, 'MC'],
      [17, 10, 3, 10, 'MC'], [20, 12, 2, 8, 'R'], [22, 11, 3, 9, 'PA'], [25, 13, 2, 7, 'V'], [27, 10, 3, 10, '#4a6a8a']],
  });

  /* -------------------------------------------------------------------
   * PLANTILLAS
   * ------------------------------------------------------------------- */
  const PLANTILLAS = {
    casaPequena: {
      nombre: 'Casa pequeña', paleta: 'robledo', suelo: 'tablas', pared: 'yeso', cama: 'cama', alfombra: 'alfombra',
      salas: {
        principal: {
          ancho: 12, alto: 9, puerta: 6, ventanas: [4, 9],
          muebles: [['chimenea', 0, 2], ['alacena', 2, 2], ['mesa', 5, 4, { adorno: 'comida' }], ['silla', 4, 4], ['silla', 7, 4], ['cofre', 8, 2], ['lampara', 3, 0]],
          huecos: {
            camas: [[9, 2], [10, 2], [11, 2], [11, 5]],
            pared: [[8, 0], [11, 0], [10, 0]],
            oficio: [[6, 0]],
            suelo: [[1, 6], [2, 7], [9, 7], [8, 6]],
            alfombra: [[3, 6]],
          },
        },
      },
    },
    casaFamiliar: {
      nombre: 'Casa familiar grande', paleta: 'robledo', suelo: 'tablas', pared: 'yeso', cama: 'cama', alfombra: 'alfombra',
      salas: {
        principal: {
          ancho: 14, alto: 10, puerta: 7, ventanas: [4, 9],
          muebles: [['chimenea', 0, 2], ['alacena', 2, 2], ['mesa', 5, 5, { adorno: 'comida' }], ['mesa', 7, 5, { adorno: 'vacia' }],
            ['silla', 5, 4], ['silla', 6, 4], ['silla', 7, 4], ['silla', 8, 4], ['taburete', 4, 5], ['taburete', 9, 5], ['cofre', 10, 2], ['lampara', 3, 0], ['lampara', 8, 0]],
          huecos: {
            camas: [[11, 2], [12, 2], [13, 2], [11, 6], [12, 6], [13, 6]],
            pared: [[10, 0], [12, 0], [13, 0], [11, 0]],
            oficio: [[5, 0]],
            suelo: [[1, 7], [2, 8], [3, 7], [9, 8], [10, 8]],
            alfombra: [[4, 7]],
          },
        },
      },
    },
    casaAdobe: {
      nombre: 'Casa de adobe del Oasis', paleta: 'oasis', suelo: 'tierraOasis', pared: 'adobe', cama: 'estera', alfombra: 'alfombraOasis', ventana: 'ventanaArco',
      salas: {
        principal: {
          ancho: 12, alto: 9, puerta: 6, ventanas: [3, 10],
          muebles: [['hornilla', 0, 2], ['tinaja', 2, 2], ['tinaja', 2, 3], ['mesaBaja', 5, 4], ['cojines', 4, 4], ['cojines', 7, 4], ['cojines', 5, 5], ['cofre', 11, 5], ['farol', 4, 0]],
          huecos: {
            camas: [[8, 2], [9, 2], [10, 2], [11, 2]],
            pared: [[7, 0], [8, 0], [11, 0]],
            oficio: [[5, 0]],
            suelo: [[1, 6], [2, 7], [9, 7], [8, 6]],
            alfombra: [[4, 6]],
          },
        },
      },
    },
    cabana: {
      nombre: 'Cabaña de montaña', paleta: 'montana', suelo: 'tablas', pared: 'troncos', cama: 'cama', alfombra: 'piel',
      salas: {
        principal: {
          ancho: 11, alto: 8, puerta: 5, ventanas: [3, 6],
          muebles: [['chimenea', 0, 2], ['lena', 2, 2], ['mesa', 3, 4, { adorno: 'comida' }], ['taburete', 5, 4], ['taburete', 2, 4], ['cofre', 7, 2], ['lampara', 4, 0]],
          huecos: {
            camas: [[8, 2], [9, 2], [10, 2], [10, 5]],
            pared: [[7, 0], [10, 0]],
            oficio: [[8, 0]],
            suelo: [[1, 6], [2, 6], [8, 6]],
            alfombra: [[3, 6]],
          },
        },
      },
    },
    hotel: {
      nombre: 'Hotel', paleta: 'robledo', suelo: 'tablas', pared: 'yeso', trabajo: ['atender', 'servir'],
      salas: {
        vestibulo: {
          ancho: 16, alto: 10, puerta: 8, ventanas: [6, 11],
          muebles: [['casillero', 2, 0], ['mostrador', 2, 4, { uso: 'menu', nombre: 'Mostrador del hotel', adorno: 'libro' }], ['barril', 0, 2], ['barril', 0, 3], ['sacos', 1, 2],
            ['chimenea', 9, 2], ['escalera', 13, 2, { a: 'habitacion', nombre: 'Escalera a tu habitación' }], ['retrato', 4, 0], ['lampara', 8, 0], ['lampara', 12, 0],
            ['mesa', 5, 6, { adorno: 'comida' }], ['silla', 4, 6], ['silla', 7, 6], ['mesa', 10, 6, { adorno: 'comida' }], ['silla', 9, 6], ['silla', 12, 6], ['alfombra', 7, 8], ['maceta', 15, 8]],
        },
        habitacion: {
          ancho: 10, alto: 8, puerta: 5, salida: 'vestibulo', ventanas: [4, 7],
          muebles: [['cama', 1, 2, { uso: 'dormir', propia: 'hotel' }], ['cofre', 2, 2, { uso: 'cofreHotel', nombre: 'Tu cofre' }], ['silla', 7, 3], ['armario', 8, 2], ['alfombra', 3, 5], ['lampara', 6, 0], ['retrato', 9, 0]],
        },
      },
    },
    posadaOasis: {
      nombre: 'Posada de las Caravanas', paleta: 'oasis', suelo: 'tierraOasis', pared: 'adobe', ventana: 'ventanaArco', trabajo: ['atender', 'servir'],
      salas: {
        principal: {
          ancho: 16, alto: 10, puerta: 8, ventanas: [5, 10],
          muebles: [['mostrador', 1, 4, { uso: 'menu', nombre: 'Mostrador de la posada', adorno: 'te' }], ['tinaja', 0, 2], ['tinaja', 1, 2], ['sacos', 2, 2], ['tapiz', 3, 0],
            ['alfombraOasis', 5, 5], ['mesaBaja', 5, 5], ['cojines', 4, 5], ['cojines', 7, 5], ['cojines', 6, 6],
            ['alfombraOasis', 10, 6], ['mesaBaja', 10, 6], ['cojines', 9, 6], ['cojines', 12, 6], ['cojines', 11, 7],
            ['petate', 13, 2, { uso: 'dormir' }], ['petate', 14, 2, { uso: 'dormir' }], ['petate', 15, 2, { uso: 'dormir' }],
            ['farol', 7, 0], ['farol', 12, 0], ['cajas', 15, 8], ['sacos', 14, 8]],
        },
      },
    },
    herreria: {
      nombre: 'Herrería', paleta: 'robledo', suelo: 'tierra', pared: 'piedra', trabajo: ['forjar', 'trabajar'],
      salas: {
        principal: {
          ancho: 12, alto: 9, puerta: 6, ventanas: [6],
          muebles: [['fragua', 1, 2], ['yunque', 4, 4, { uso: 'menu', nombre: 'Yunque' }], ['barril', 3, 2, { nombre: 'Cubo de agua' }], ['herramientas', 3, 0], ['panoplia', 7, 0],
            ['armero', 10, 2], ['cajas', 9, 2], ['sacos', 0, 5, { nombre: 'Sacos de carbón', colores: { J: '#3a3438' } }], ['bancoTrabajo', 8, 5], ['lena', 0, 6], ['lampara', 5, 0]],
        },
      },
    },
    panaderia: {
      nombre: 'Panadería', paleta: 'robledo', suelo: 'baldosa', pared: 'yeso', trabajo: ['hornear', 'atender'],
      salas: {
        principal: {
          ancho: 12, alto: 8, puerta: 6, ventanas: [9],
          muebles: [['horno', 1, 2, { uso: 'menu', nombre: 'Horno' }], ['mostrador', 6, 4, { uso: 'menu', adorno: 'pan', nombre: 'Mostrador del pan' }], ['estantePan', 6, 0],
            ['sacos', 10, 2, { nombre: 'Sacos de harina', colores: { J: '#efe6d2' } }], ['sacos', 11, 2, { nombre: 'Sacos de harina', colores: { J: '#efe6d2' } }], ['sacos', 11, 3, { nombre: 'Sacos de harina', colores: { J: '#efe6d2' } }],
            ['mesa', 2, 5, { adorno: 'masa', nombre: 'Mesa de amasar' }], ['barril', 0, 6], ['lampara', 4, 0], ['lena', 3, 2]],
        },
      },
    },
    botica: {
      nombre: 'Botica', paleta: 'botica', suelo: 'tablas', pared: 'yeso', trabajo: ['atender', 'mezclar'],
      salas: {
        principal: {
          ancho: 12, alto: 8, puerta: 6, ventanas: [6, 11],
          muebles: [['mostrador', 3, 4, { uso: 'menu', adorno: 'frascos', nombre: 'Mostrador de la botica' }], ['frascos', 2, 0], ['hierbas', 4, 0], ['estanteLibros', 8, 2, { nombre: 'Herbarios' }],
            ['hornilla', 0, 2, { nombre: 'Alambique' }], ['mesa', 8, 5, { adorno: 'frascos', nombre: 'Mesa de mezclas' }], ['maceta', 11, 2], ['maceta', 11, 3], ['lampara', 7, 0]],
        },
      },
    },
    templo: {
      nombre: 'Templo', paleta: 'templo', suelo: 'losas', pared: 'sillares', ventana: 'ventana', trabajo: ['rezar', 'leer'],
      salas: {
        principal: {
          ancho: 14, alto: 11, puerta: 7, ventanas: [],
          muebles: [['altar', 6, 2], ['velas', 4, 2], ['velas', 9, 2], ['vidriera', 2, 0], ['vidriera', 10, 0], ['estandarte', 5, 0], ['estandarte', 8, 0],
            ['bancoTemplo', 2, 5], ['bancoTemplo', 9, 5], ['bancoTemplo', 2, 7], ['bancoTemplo', 9, 7],
            ['estanteLibros', 12, 2, { nombre: 'Archivos del templo', secreto: 'pactoOlvidado' }], ['velas', 0, 9], ['velas', 13, 9], ['maceta', 0, 2]],
        },
      },
    },
    concejo: {
      nombre: 'Casa del concejo', paleta: 'robledo', suelo: 'tablas', pared: 'yeso', trabajo: ['escribir', 'atender'],
      salas: {
        principal: {
          ancho: 14, alto: 10, puerta: 7, ventanas: [5, 8],
          muebles: [['tablon', 2, 0], ['mesa', 5, 3, { adorno: 'papeles', nombre: 'Mesa del concejo' }], ['mesa', 7, 3, { adorno: 'papeles', nombre: 'Mesa del concejo' }],
            ['silla', 5, 2], ['silla', 6, 2], ['silla', 7, 2], ['silla', 8, 2], ['banco', 2, 6], ['banco', 4, 6], ['banco', 9, 6], ['banco', 11, 6],
            ['estandarte', 10, 0], ['mapa', 11, 0], ['escritorio', 12, 3, { nombre: 'Escritorio del secretario' }], ['cofre', 0, 2, { nombre: 'Arca del concejo' }], ['lampara', 4, 0], ['lampara', 9, 0]],
          huecos: { camas: [[0, 7], [1, 7]] },
        },
      },
    },
    mercado: {
      nombre: 'Mercado cubierto', paleta: 'robledo', suelo: 'losas', pared: 'tablones', trabajo: ['atender'],
      salas: {
        principal: {
          ancho: 16, alto: 10, puerta: 8, ventanas: [7, 9],
          muebles: [['puesto', 1, 3, { adorno: 'verduras', nombre: 'Puesto de verduras' }], ['puesto', 4, 3, { adorno: 'telas', nombre: 'Puesto de telas' }],
            ['puesto', 11, 3, { adorno: 'especias', nombre: 'Puesto de especias' }], ['puesto', 14, 3, { adorno: 'armas', nombre: 'Puesto de cuchillos' }],
            ['cajas', 0, 7], ['sacos', 1, 7], ['barril', 15, 7], ['sacos', 14, 8], ['farol', 3, 0], ['farol', 12, 0]],
        },
      },
    },
    cuartel: {
      nombre: 'Cuartel', paleta: 'oasis', suelo: 'tierraOasis', pared: 'adobe', ventana: 'ventanaArco', cama: 'catre', trabajo: ['vigilar', 'afilar', 'planear'],
      salas: {
        principal: {
          ancho: 14, alto: 10, puerta: 7, ventanas: [5],
          muebles: [['armero', 1, 2], ['armero', 3, 2], ['panoplia', 6, 0], ['estandarte', 9, 0], ['mapa', 10, 0], ['mesa', 6, 4, { adorno: 'papeles' }], ['taburete', 5, 4], ['taburete', 8, 4],
            ['rejas', 11, 2], ['barril', 0, 8], ['cajas', 1, 8], ['farol', 8, 0], ['brasero', 9, 6]],
          huecos: { camas: [[12, 6], [13, 6], [11, 6]] },
        },
      },
    },
    puestoGuardia: {
      nombre: 'Puesto de la guardia', paleta: 'robledo', suelo: 'losas', pared: 'piedra', cama: 'catre', trabajo: ['vigilar', 'escribir'],
      salas: {
        principal: {
          ancho: 12, alto: 9, puerta: 6, ventanas: [5],
          muebles: [['rejas', 8, 2], ['panoplia', 1, 0], ['tablon', 3, 0, { uso: 'buscados', nombre: 'Lista de buscados' }], ['escritorio', 3, 4, { nombre: 'Escritorio del alguacil' }], ['taburete', 5, 4],
            ['armero', 0, 2], ['cofre', 11, 6, { nombre: 'Objetos requisados' }], ['lampara', 6, 0], ['barril', 0, 7]],
          huecos: { camas: [[11, 4]] },
        },
      },
    },
    tiendaJefa: {
      nombre: 'Tienda de la jefa', paleta: 'oasis', suelo: 'tierraOasis', pared: 'lona', cama: 'estera', ventana: null, trabajo: ['planear', 'charlar'],
      salas: {
        principal: {
          ancho: 14, alto: 9, puerta: 7, ventanas: [],
          muebles: [['mapa', 6, 0, { nombre: 'Mapas del desierto' }], ['estandarte', 3, 0, { nombre: 'Estandarte de Qasira' }], ['estandarte', 10, 0, { nombre: 'Estandarte de Qasira' }],
            ['alfombraOasis', 4, 4], ['mesaBaja', 5, 4], ['cojines', 4, 4], ['cojines', 7, 4], ['cojines', 5, 5], ['cojines', 6, 5],
            ['brasero', 1, 4], ['cofre', 11, 2, { nombre: 'Cofre de la jefa' }], ['tinaja', 0, 2], ['farol', 8, 0], ['farol', 1, 0]],
          huecos: { camas: [[12, 2], [13, 2], [12, 5]], pared: [[12, 0]] },
        },
      },
    },
    almacenAgua: {
      nombre: 'Almacén de agua', paleta: 'oasis', suelo: 'losas', pared: 'adobe', ventana: 'ventanaArco', trabajo: ['atender', 'trabajar'],
      salas: {
        principal: {
          ancho: 12, alto: 9, puerta: 6, ventanas: [5],
          muebles: [['tinajaGrande', 0, 2], ['tinajaGrande', 1, 2], ['tinajaGrande', 2, 2], ['tinajaGrande', 9, 2], ['tinajaGrande', 10, 2], ['tinajaGrande', 11, 2],
            ['tinajaGrande', 0, 5], ['tinajaGrande', 11, 5], ['mesa', 5, 4, { uso: 'menu', adorno: 'vacia', nombre: 'Mesa del reparto' }], ['cantaros', 7, 0], ['farol', 3, 0], ['tinaja', 4, 7]],
        },
      },
    },
    santuario: {
      nombre: 'Santuario de la montaña', paleta: 'montana', suelo: 'piedraFria', pared: 'hielo', cama: 'petate', ventana: null, trabajo: ['rezar', 'leer'],
      salas: {
        principal: {
          ancho: 14, alto: 10, puerta: 7, ventanas: [],
          muebles: [['altar', 6, 2], ['llamaSagrada', 6, 5], ['runas', 2, 0, { secreto: 'selloAntiguo', nombre: 'Piedra del sello' }], ['runas', 10, 0], ['velas', 4, 2], ['velas', 9, 2],
            ['estatua', 1, 3], ['estatua', 12, 3], ['banco', 2, 7], ['banco', 10, 7]],
          huecos: { camas: [[12, 6], [13, 6]] },
        },
      },
    },
    tiendaNegra: {
      nombre: 'Tienda negra', paleta: 'ruinas', suelo: 'tierraOscura', pared: 'lonaNegra', cama: 'petate', ventana: null, trabajo: ['atender'],
      salas: {
        principal: {
          ancho: 12, alto: 8, puerta: 6, ventanas: [],
          muebles: [['mesa', 4, 4, { uso: 'menu', adorno: 'monedas', nombre: 'Mesa de los tratos' }], ['cajas', 0, 2], ['cajas', 1, 2], ['cajas', 0, 3],
            ['escritorio', 8, 2, { nombre: 'Legajos sospechosos', secreto: 'ambicionSombra' }], ['cofre', 11, 2, { nombre: 'Cofre de lona negra' }], ['farol', 5, 0, { luzRgb: [190, 120, 255] }],
            ['armero', 9, 5], ['biombo', 2, 6], ['taburete', 3, 4]],
          huecos: { camas: [[11, 5]] },
        },
      },
    },
    guarida: {
      nombre: 'Guarida de los Rotos', paleta: 'rotos', suelo: 'tierraOscura', pared: 'roca', cama: 'petate', ventana: null, trabajo: ['planear', 'afilar', 'calentarse'],
      salas: {
        principal: {
          ancho: 14, alto: 10, puerta: 7, ventanas: [],
          muebles: [['hoguera', 6, 5], ['mapa', 6, 0, { nombre: 'Planes de asalto' }], ['estandarte', 4, 0, { nombre: 'Trapo de los Rotos' }], ['armero', 9, 2],
            ['mesa', 2, 6, { adorno: 'monedas' }], ['taburete', 1, 6], ['barril', 13, 7], ['cajas', 0, 8], ['cajas', 1, 8], ['cofre', 13, 2, { nombre: 'Botín de los Rotos' }],
            ['trampilla', 11, 8, { nombre: 'Trampilla', escondite: true }], ['farol', 11, 0], ['trofeo', 3, 0]],
          huecos: { camas: [[1, 2], [2, 2], [11, 2], [12, 2]] },
        },
      },
    },
    refugio: {
      nombre: 'Refugio de montaña', paleta: 'montana', suelo: 'tablas', pared: 'troncos', trabajo: ['cocinar', 'atender'],
      salas: {
        principal: {
          ancho: 12, alto: 9, puerta: 6, ventanas: [4, 6],
          muebles: [['chimenea', 0, 2], ['lena', 2, 2], ['catre', 8, 2, { uso: 'dormir' }], ['catre', 9, 2, { uso: 'dormir' }], ['catre', 10, 2, { uso: 'dormir' }], ['catre', 11, 2, { uso: 'dormir' }],
            ['mesa', 3, 5, { uso: 'menu', adorno: 'comida', nombre: 'Mesa del guarda' }], ['banco', 3, 6], ['taburete', 2, 5], ['piel', 8, 6], ['cofre', 7, 2], ['lampara', 3, 0], ['pieles', 9, 0, { pared: true }]],
        },
      },
    },
    establo: {
      nombre: 'Establo', paleta: 'robledo', suelo: 'tierra', pared: 'tablones', ventana: 'ventana', trabajo: ['trabajar'],
      salas: {
        principal: {
          ancho: 14, alto: 9, puerta: 7, ventanas: [6],
          muebles: [['heno', 1, 2, { uso: 'dormir' }], ['heno', 3, 2, { uso: 'dormir' }], ['pesebre', 8, 2], ['mula', 8, 4], ['mula', 11, 4], ['pesebre', 11, 2],
            ['aperos', 2, 0], ['sacos', 0, 6], ['barril', 13, 7], ['farol', 7, 0]],
        },
      },
    },
    taller: {
      nombre: 'Taller', paleta: 'robledo', suelo: 'tierra', pared: 'tablones', trabajo: ['trabajar'],
      salas: {
        principal: {
          ancho: 12, alto: 8, puerta: 6, ventanas: [8],
          muebles: [['bancoTrabajo', 2, 2], ['rueda', 5, 0], ['rueda', 6, 0], ['herramientas', 1, 0], ['cajas', 10, 2], ['lena', 11, 2], ['barril', 0, 5], ['lampara', 9, 0]],
        },
      },
    },
  };

  /* -------------------------------------------------------------------
   * QUÉ PLANTILLA USA CADA EDIFICIO
   * ------------------------------------------------------------------- */
  const INTERIOR_DE = {
    hotel: 'hotel', concejo: 'concejo', templo: 'templo', botica: 'botica', herreria: 'herreria', panaderia: 'panaderia',
    taller: 'taller', establo: 'establo', guardia: 'puestoGuardia', mercado: 'mercado',
    posadaOasis: 'posadaOasis', tiendaJefa: 'tiendaJefa', cuartelOasis: 'cuartel', almacenAgua: 'almacenAgua',
    mercadoOasis: { plantilla: 'mercado', paleta: 'oasis', suelo: 'tierraOasis', pared: 'lona' },
    refugioMontana: 'refugio', santuario: 'santuario', tiendaNegra: 'tiendaNegra', guarida: 'guarida',
  };
  const POR_SPRITE = { casa: 'casaPequena', casaAdobe: 'casaAdobe', cabanaMontana: 'cabana', entradaTunel: 'guarida' };
  const FAMILIAR_DESDE = 4;     // casas de Robledo con tantos dueños o más: casa familiar grande

  /* -------------------------------------------------------------------
   * REZAR (templo, santuario y altares)
   * ------------------------------------------------------------------- */
  const REZO = {
    limiteDiario: 1,              // veces al día que la oración «cuenta» (en cualquier altar)
    prob: 0.6,                    // posibilidad base de que la oración surta efecto…
    porKarma: 0.25,               //   …± esto × karma/100
    porAfinidad: 0.2,             //   …± esto × afinidad con el bosque/100 (santuario)
    // Qué cambia según el lugar (stats de Estado: −100…100)
    lugares: {
      templo: { stat: 'karma', exito: 2, texto: 'Las velas tiemblan sin viento. Por dentro, algo se asienta: te sientes un poco mejor persona.' },
      santuario: { stat: 'afinidadBosque', exito: 2, texto: 'La llama dorada se inclina hacia ti. Por un momento oyes crecer la nieve y las raíces bajo ella.' },
      altar: { stat: 'karma', exito: 1, texto: 'Un rato de silencio. Algo se asienta.' },
    },
    fallo: 'Cierras los ojos, pero la cabeza no se calla. Hoy no encuentras paz.',
    yaRezado: 'Ya has rezado hoy. Te quedas un rato en silencio, sin pedir nada.',
    // El hermano Bruno se fija en quién reza (si está en el templo)
    bruno: {
      id: 'bruno', edificio: 'templo',
      umbralBueno: 15, umbralMalo: -15,           // karma del jugador
      bueno: 3, malo: -4, buscado: -3, neutro: 1, // cambio de opinión
      textoBueno: 'El hermano Bruno te observa desde el fondo y asiente, satisfecho.',
      textoMalo: 'El hermano Bruno te mira largo rato. «Rezar no lava las manos», murmura.',
      textoBuscado: 'El hermano Bruno frunce el ceño: ha visto tu nombre en la lista de buscados.',
      textoNeutro: 'El hermano Bruno te dedica una leve inclinación de cabeza.',
    },
  };

  /* -------------------------------------------------------------------
   * TEXTOS DE LAS ACTIVIDADES (al pasar el ratón sobre alguien)
   * ------------------------------------------------------------------- */
  const ACTIVIDADES = {
    dormir: 'duerme', cocinar: 'cocina', hornear: 'hornea', forjar: 'forja', trabajar: 'trabaja', comer: 'come',
    leer: 'lee', escribir: 'escribe', charlar: 'charla', rezar: 'reza', jugar: 'juega', atender: 'atiende',
    servir: 'sirve', vigilar: 'vigila', afilar: 'afila un arma', planear: 'estudia el mapa', calentarse: 'se calienta junto al fuego',
    tejer: 'teje', mezclar: 'prepara remedios', sentarse: 'descansa', pasear: 'da vueltas',
  };

  /* -------------------------------------------------------------------
   * PEQUEÑOS SUCESOS DENTRO (se ven si estás delante)
   * ------------------------------------------------------------------- */
  const SUCESOS = [
    { id: 'pelea', donde: ['hotel', 'posadaOasis', 'cuartel', 'guarida'], minimo: 2, animacion: 'discutir', resultado: 'fallo', peso: 1,
      frases: ['¡Eso no es lo que dijiste!', '¡Retira eso!', '¡Fuera de aquí!'], aviso: 'Se arma una discusión en el comedor.' },
    { id: 'charla', donde: '*', minimo: 2, animacion: 'hablar', resultado: 'neutro', peso: 3,
      frases: ['¿Has oído lo de anoche?', 'Dicen que el bosque se mueve…', 'Pásame la sal.', 'Mañana hará frío.'] },
    { id: 'inspeccion', donde: ['hotel', 'posadaOasis', 'mercado', 'concejo', 'panaderia', 'botica', 'herreria'], buscado: true, peso: 2,
      aviso: 'Un guardia entra y mira alrededor…' },
  ];

  return Object.freeze({
    BASE, PALETAS, SUELOS, PAREDES, MUEBLES, DECORACION, PLANTILLAS,
    INTERIOR_DE, POR_SPRITE, FAMILIAR_DESDE, REZO, ACTIVIDADES, SUCESOS,
  });
})();
