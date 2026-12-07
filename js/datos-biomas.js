'use strict';
/* =====================================================================
 * datos-biomas.js — DATOS del mapa grande (fase 5): biomas, paletas,
 * reparto de biomas, agua, caminos, zonas diseñadas a mano, decorados
 * colocados a mano y nombres que salen en el mapa.
 *
 * Aquí SOLO hay datos. La lógica que los usa está en:
 *   generador.js       → construye el mapa de casillas con estos datos
 *   pintor-terreno.js  → pinta el terreno por trozos con las paletas
 *   decorados.js       → dibuja árboles, casas, rocas… (sprites)
 *   ambiente.js        → efectos de ambiente de cada bioma
 *   minimapa.js        → minimapa, mapa grande y nombres
 * Los números de ajuste (tamaño del mapa, viajes, precios por zona…)
 * están en config-mundo.js.
 *
 * COORDENADAS: todo lo de este archivo va en CASILLAS (1 casilla = 16 px),
 * salvo ROTULOS, que va en píxeles del mundo como el resto del juego.
 * El mapa mide 256 × 192 casillas. El bosque antiguo (96 × 72) ocupa el
 * centro, desplazado (80, 60) casillas.
 *
 * ---------------------------------------------------------------------
 * CÓMO AÑADIR UN BIOMA
 *   1. Añade su id al final de ORDEN y su ficha en BIOMAS (copia una).
 *   2. Añade una o varias SEMILLAS con ese bioma donde quieras que esté.
 *   3. (Opcional) su vegetación en VEGETACION, su ambiente en ambiente.js
 *      y sus números en ConfigMundo.zonas y ConfigMundo.viaje.probEvento.
 *   Las zonas de la reputación, los precios y los eventos usan el id del
 *   bioma, así que no hay que tocar nada más.
 * CÓMO AÑADIR UN CAMINO: añade una entrada a CAMINOS con sus puntos.
 *   Si cruza agua se convierte en puente; si cruza rocas o muros, abre paso.
 * CÓMO AÑADIR UN LUGAR: añádelo a DatosVida.LUGARES (datos-vida.js) con
 *   la zona = id del bioma en el que cae, y (si quieres) su nombre en ROTULOS.
 * ===================================================================== */

const DatosBiomas = (() => {

  /* Orden de los biomas: el índice es el número que se guarda en la
     rejilla del mapa. Añade los nuevos AL FINAL. */
  const ORDEN = ['bosque', 'pueblo', 'desierto', 'montana', 'ruinas'];

  /* -------------------------------------------------------------------
   * BIOMAS
   *   nombre    cómo se rotula en el mapa y en el HUD
   *   enFrase   para usar en mitad de una frase ("en el desierto")
   *   paleta    colores del terreno (de oscuro a claro):
   *     suelo, camino, bordeCamino, arena, agua (de poco a muy profundo),
   *     espuma, orilla, roca, muro, empedrado, junta (entre piedras),
   *     hielo, campo, mata (hierbas), detalle (piedrecitas, motas)
   *   mini      colores del minimapa
   *   tinte     luz propia del bioma sobre la escena: [r, g, b, alfa]
   * ------------------------------------------------------------------- */
  const BIOMAS = {
    bosque: {
      nombre: 'El Bosque', enFrase: 'el bosque',
      descripcion: 'El corazón mágico del mundo. Aquí despertaste.',
      paleta: {
        suelo: ['#3d7436', '#4a843c', '#589445', '#67a24d', '#7cb257'],
        camino: ['#86653f', '#977449', '#a78456', '#b89565'], bordeCamino: '#6f5236',
        arena: ['#c4a878', '#d2b887', '#dfc897'],
        agua: ['#5aaabb', '#4593ab', '#367d9c', '#2b6a8c', '#22577a', '#1c4769'], espuma: '#d8eeea', orilla: '#8fcad3',
        roca: ['#4f5a52', '#636e63', '#7a857a', '#949e92'],
        muro: ['#55574f', '#6c6e64', '#85877c', '#9fa194'],
        empedrado: ['#6f6a5c', '#827c6c', '#958f7d'], junta: '#4a463c',
        hielo: ['#a9d3e6', '#bfe0ee', '#d3ebf5'],
        campo: ['#5a3f26', '#6b4c2e', '#7fa04a', '#9cbc5a'],
        mata: ['#33652f', '#3c7235', '#8cc265'], detalle: ['#6e5236', '#c9a777'],
      },
      mini: { suelo: '#4a843c', arbol: '#26502e', camino: '#b09062', agua: '#367d9c', arena: '#d2b887', puente: '#8e5a32', roca: '#5f6a60', muro: '#6c6e64', empedrado: '#958f7d', hielo: '#bfe0ee', campo: '#7a8a3a' },
      tinte: null,
    },
    pueblo: {
      nombre: 'El Pueblo', enFrase: 'el pueblo',
      descripcion: 'Robledo: casas, plaza, el Hotel del Cruce y mercado. Aquí hay ley.',
      paleta: {
        suelo: ['#5d8a3c', '#6c9844', '#7ba64c', '#8bb257', '#9ebf66'],
        camino: ['#9a7a52', '#a98a5e', '#b89a6c', '#c6a97b'], bordeCamino: '#7a5c3a',
        arena: ['#c9ad7c', '#d6bc8b', '#e2ca9a'],
        agua: ['#5aaabb', '#4593ab', '#367d9c', '#2b6a8c', '#22577a', '#1c4769'], espuma: '#d8eeea', orilla: '#8fcad3',
        roca: ['#5c5e58', '#71736b', '#888a80', '#a0a296'],
        muro: ['#6a5c4c', '#7f6f5c', '#95836e', '#ab9881'],
        empedrado: ['#7d7870', '#8f8a80', '#a19b90', '#b3ada0'], junta: '#57534c',
        hielo: ['#a9d3e6', '#bfe0ee', '#d3ebf5'],
        campo: ['#5e4127', '#70502f', '#c9a545', '#e0c060'],
        mata: ['#456f2f', '#4f7d36', '#a8cf6e'], detalle: ['#7a5c3a', '#d4b483'],
      },
      mini: { suelo: '#76a04a', arbol: '#3d6a2c', camino: '#c2a679', agua: '#367d9c', arena: '#d6bc8b', puente: '#8e5a32', roca: '#71736b', muro: '#8a5040', empedrado: '#a19b90', hielo: '#bfe0ee', campo: '#c9a545' },
      tinte: [255, 214, 160, 0.06],
    },
    desierto: {
      nombre: 'El Desierto', enFrase: 'el desierto',
      descripcion: 'Dunas, rocas y el oasis de Qasira. El sol no perdona.',
      paleta: {
        suelo: ['#c38f4e', '#d29f5b', '#ddb069', '#e7c07c', '#f0d095'],
        camino: ['#b48a58', '#c39a66', '#d0aa76'], bordeCamino: '#9c7648',
        arena: ['#d9b77a', '#e4c58a', '#eed39b'],
        agua: ['#6fd0c8', '#52b8b8', '#3d9ea6', '#2f8494', '#256d80', '#1d586b'], espuma: '#e6fbf2', orilla: '#a5e3d6',
        roca: ['#7a4a30', '#95603e', '#b0784e', '#c99364'],
        muro: ['#9a7a5a', '#b08e6a', '#c5a27c', '#d8b78f'],
        empedrado: ['#a88c6a', '#ba9d79', '#cbae89'], junta: '#7d6448',
        hielo: ['#a9d3e6', '#bfe0ee', '#d3ebf5'],
        campo: ['#8a6a40', '#9c7a4c', '#b8a050', '#d0b860'],
        mata: ['#7a7a38', '#8f8a42', '#b9b061'], detalle: ['#a87c4c', '#f6e2b0'],
      },
      mini: { suelo: '#dfb46c', arbol: '#6f7a34', camino: '#ecd29a', agua: '#3f9fa8', arena: '#e8c88a', puente: '#8e5a32', roca: '#a06a44', muro: '#c5a27c', empedrado: '#cbae89', hielo: '#bfe0ee', campo: '#b8a050' },
      tinte: [255, 196, 120, 0.1],
    },
    montana: {
      nombre: 'La Montaña Nevada', enFrase: 'la montaña',
      descripcion: 'Nieve, pinos helados, riscos y cuevas.',
      paleta: {
        suelo: ['#bcc8d4', '#ccd7e1', '#dbe4ec', '#e8eef4', '#f5f8fb'],
        camino: ['#7a838c', '#8b949c', '#9ca4ac', '#aeb5bc'], bordeCamino: '#a9b7c4',
        arena: ['#b3bec8', '#c2ccd5', '#d1dae1'],
        agua: ['#6a9cc0', '#5788b0', '#46749e', '#39628a', '#2e5276', '#244462'], espuma: '#e8f4fb', orilla: '#a8cbe0',
        roca: ['#3f4856', '#525d6c', '#677384', '#7f8b9c'],
        muro: ['#5a6270', '#6e7684', '#848c99', '#9aa2ae'],
        empedrado: ['#7c838e', '#8e959f', '#a0a7b0'], junta: '#5a616b',
        hielo: ['#9fcbe0', '#b5dbeb', '#cbe8f3', '#e2f4fa'],
        campo: ['#6a6a6a', '#7a7a7a', '#9aa0a8', '#b0b6be'],
        mata: ['#5b7a6a', '#6a8a78', '#a8c0b0'], detalle: ['#8a96a4', '#ffffff'],
      },
      mini: { suelo: '#dde6ec', arbol: '#4f7268', camino: '#9ca4ac', agua: '#4a86ac', arena: '#c3ced6', puente: '#8e5a32', roca: '#5a6575', muro: '#6e7684', empedrado: '#a0a7b0', hielo: '#b5dbeb', campo: '#9aa0a8' },
      tinte: [190, 215, 255, 0.08],
    },
    ruinas: {
      nombre: 'Las Ruinas', enFrase: 'las ruinas',
      descripcion: 'Una ciudad antigua caída. Nadie manda aquí.',
      paleta: {
        suelo: ['#4b5543', '#58624d', '#646e57', '#717a62', '#7f876f'],
        camino: ['#6e6a60', '#7e796d', '#8e897c', '#9e998b'], bordeCamino: '#555148',
        arena: ['#8f8a74', '#9d9882', '#aba690'],
        agua: ['#4f8a90', '#427a84', '#376a78', '#2d5b6a', '#244c5c', '#1c3e4d'], espuma: '#c9e0dc', orilla: '#7fb0b0',
        roca: ['#46483f', '#5a5c51', '#6f7165', '#86887b'],
        muro: ['#55524c', '#6b6860', '#827e75', '#99958b'],
        empedrado: ['#69655c', '#79756b', '#89857a', '#99958a'], junta: '#45423c',
        hielo: ['#a9d3e6', '#bfe0ee', '#d3ebf5'],
        campo: ['#4a3c2a', '#5a4a34', '#6a7a40', '#7a8a4a'],
        mata: ['#3e4a34', '#4a573d', '#7d9060'], detalle: ['#5a564e', '#a8a294'],
      },
      mini: { suelo: '#6d7560', arbol: '#38483a', camino: '#9c9384', agua: '#3a6d80', arena: '#aca38a', puente: '#7a5636', roca: '#5a5c51', muro: '#857f73', empedrado: '#8e897c', hielo: '#bfe0ee', campo: '#6a7a40' },
      tinte: [170, 180, 190, 0.08],
    },
  };

  /* -------------------------------------------------------------------
   * SEMILLAS: cada casilla pertenece al bioma de la semilla más cercana
   * (distancia × peso: un peso menor agranda el bioma). Los bordes se
   * deforman con ruido para que no sean líneas rectas, y en una franja
   * (ConfigMundo.mapa.bandaMezcla) los colores de los dos biomas se mezclan.
   * ------------------------------------------------------------------- */
  const SEMILLAS = [
    { bioma: 'bosque', x: 128, y: 96, peso: 1 },
    { bioma: 'bosque', x: 150, y: 92, peso: 1.08 },
    { bioma: 'pueblo', x: 34, y: 90, peso: 1 },
    { bioma: 'pueblo', x: 40, y: 118, peso: 1 },
    { bioma: 'pueblo', x: 30, y: 66, peso: 1.05 },
    { bioma: 'desierto', x: 222, y: 100, peso: 1 },
    { bioma: 'desierto', x: 226, y: 128, peso: 1.05 },
    { bioma: 'desierto', x: 220, y: 74, peso: 1.05 },
    { bioma: 'montana', x: 128, y: 8, peso: 1 },
    { bioma: 'montana', x: 60, y: 12, peso: 1 },
    { bioma: 'montana', x: 196, y: 10, peso: 1 },
    { bioma: 'montana', x: 16, y: 18, peso: 1 },
    { bioma: 'montana', x: 244, y: 20, peso: 1 },
    { bioma: 'ruinas', x: 128, y: 180, peso: 1 },
    { bioma: 'ruinas', x: 70, y: 182, peso: 1 },
    { bioma: 'ruinas', x: 190, y: 182, peso: 1 },
  ];

  /* -------------------------------------------------------------------
   * AGUA
   *   LAGOS  elipses (x, y, rx, ry). helado: true = hielo que se pisa
   *   RIOS   líneas de puntos con un ancho (en casillas)
   * ------------------------------------------------------------------- */
  const LAGOS = [
    { id: 'lago', x: 114, y: 117, rx: 10, ry: 7 },            // el lago del bosque (fase 1)
    { id: 'estanque', x: 160, y: 103, rx: 4.5, ry: 3.2 },     // el estanque del este (fase 1)
    { id: 'oasis', x: 214, y: 95, rx: 5, ry: 3.5 },
    { id: 'charca', x: 21, y: 74, rx: 3, ry: 2 },              // charca del pueblo
    { id: 'lagoHelado', x: 108, y: 30, rx: 7, ry: 4, helado: true },
  ];
  const RIOS = [
    // Nace del lago helado y baja hasta el lago del bosque
    { id: 'rioBosque', ancho: 3.2, puntos: [[108, 33], [110, 42], [109, 50], [111, 58], [110, 66], [107, 74], [110, 84], [111, 94], [109, 104], [113, 112]] },
  ];

  /* -------------------------------------------------------------------
   * CAMINOS (en casillas). Se pintan en orden; el último manda.
   *   ancho     casillas (2 por defecto)
   *   empedrado true = calle de piedra (pueblo); si no, tierra
   *   nombre    para el diario y la depuración
   * ------------------------------------------------------------------- */
  const CAMINOS = [
    { id: 'caminoReal', nombre: 'el camino real', puntos: [[46, 84], [58, 84], [70, 83], [82, 84], [94, 85], [106, 86], [118, 84], [130, 83], [142, 82], [154, 84], [166, 86], [178, 87], [190, 90], [202, 94], [208, 97]] },
    { id: 'sendaNorte', nombre: 'la senda del norte', puntos: [[129, 83], [129, 74], [129, 68], [128, 60], [124, 52], [128, 45], [124, 37], [125, 30], [122, 24]] },
    { id: 'sendaSur', nombre: 'la senda de las ruinas', puntos: [[145, 85], [145, 96], [144, 106], [145, 111], [143, 120], [141, 130], [140, 140], [138, 150], [134, 157], [130, 161]] },
    { id: 'caminoMontana', nombre: 'el camino de la montaña', puntos: [[42, 74], [45, 68], [47, 60], [52, 50], [64, 43], [76, 40], [90, 34], [98, 25], [110, 21], [122, 22]] },
    { id: 'caminoCueva', nombre: 'el sendero de la cueva', puntos: [[122, 22], [134, 20], [146, 21], [152, 22]] },
    { id: 'pasoNoreste', nombre: 'el paso del noreste', puntos: [[213, 90], [214, 80], [208, 68], [200, 56], [188, 44], [176, 35], [164, 27], [154, 22]] },
    { id: 'caminoRuinasOeste', nombre: 'el camino viejo del sur', puntos: [[40, 96], [42, 108], [48, 122], [58, 134], [70, 146], [84, 156], [100, 163], [116, 164], [130, 162]] },
    { id: 'caminoArena', nombre: 'el camino de arena', puntos: [[214, 100], [220, 112], [228, 122], [233, 128]] },
    { id: 'caminoRuinasEste', nombre: 'la calzada rota', puntos: [[232, 134], [224, 146], [212, 156], [196, 162], [178, 166], [158, 164], [130, 162]] },
    { id: 'ramalDunas', nombre: 'la senda de las dunas', ancho: 1, puntos: [[214, 88], [224, 84], [236, 80]] },
    { id: 'ramalPozo', nombre: 'la senda del pozo', ancho: 1, puntos: [[202, 94], [199, 108], [196, 122]] },
    { id: 'ramalEscondrijo', nombre: 'un paso entre escombros', ancho: 1, puntos: [[84, 157], [80, 166], [82, 174], [84, 179]] },
    { id: 'ramalBiblioteca', nombre: 'la escalinata hundida', ancho: 1, puntos: [[100, 163], [100, 168]] },
    { id: 'ramalTorre', nombre: 'el paso de la torre', ancho: 1, puntos: [[178, 166], [178, 170]] },
    // Calles del pueblo (empedradas)
    { id: 'calleConcejo', empedrado: true, puntos: [[40, 73], [40, 80]] },
    { id: 'calleTemplo', empedrado: true, puntos: [[24, 73], [40, 73]] },
    { id: 'calleBotica', empedrado: true, puntos: [[29, 79], [35, 79]] },
    { id: 'calleOeste', empedrado: true, puntos: [[15, 83], [34, 83]] },
    { id: 'calleOesteSur', empedrado: true, puntos: [[15, 89], [34, 89]] },
    { id: 'callePosada', empedrado: true, puntos: [[45, 81], [50, 78], [62, 78]] },
    { id: 'calleSur', empedrado: true, puntos: [[40, 88], [40, 97]] },
    { id: 'calleSurOeste', empedrado: true, puntos: [[24, 95], [40, 95]] },
    { id: 'calleSurEste', empedrado: true, puntos: [[40, 97], [62, 97]] },
    { id: 'calleMercado', empedrado: true, puntos: [[45, 87], [52, 90]] },
    { id: 'callePuesto', empedrado: true, puntos: [[46, 84], [60, 85]] },
    // Calles de la Aldea del Oasis
    { id: 'calleOasisCentro', puntos: [[202, 94], [208, 99], [214, 101], [222, 100]] },
    { id: 'calleOasisNorte', puntos: [[208, 97], [208, 90], [214, 88], [221, 90]] },
    { id: 'calleOasisEste', puntos: [[222, 100], [225, 95], [225, 104]] },
    { id: 'calleCaravasar', puntos: [[201, 104], [206, 102]] },
    // Sendas de Montaña Nevada y Ruinas (fase 6C)
    { id: 'sendaSantuario', ancho: 1, puntos: [[122, 22], [128, 17], [132, 15]] },
    { id: 'sendaLagoHelado', ancho: 1, puntos: [[120, 24], [114, 28]] },
    { id: 'ramalTuneles', ancho: 1, puntos: [[122, 163], [116, 168], [112, 172]] },
  ];

  /* -------------------------------------------------------------------
   * ZONAS DISEÑADAS A MANO (en casillas)
   *   plaza    rectángulo empedrado (en las ruinas sale agrietado)
   *   claro    círculo de tierra despejada (quita árboles y rocas)
   *   campos   parcelas de cultivo
   *   muros    tramos de muro: [x, y, ancho, alto]
   *   rocas    círculo de roca (montaña, cueva…)
   *   reserva  sitio donde no crece nada (radio en casillas)
   * ------------------------------------------------------------------- */
  const ZONAS = [
    { tipo: 'plaza', id: 'plazaPueblo', x: 34, y: 80, ancho: 12, alto: 9 },
    { tipo: 'plaza', id: 'plazaMercado', x: 46, y: 89, ancho: 13, alto: 7 },
    { tipo: 'plaza', id: 'plazaOasis', x: 205, y: 99, ancho: 12, alto: 6 },
    { tipo: 'plaza', id: 'plazaRota', x: 122, y: 158, ancho: 13, alto: 9 },
    { tipo: 'claro', id: 'claroSusurros', x: 129, y: 68, r: 3.2 },
    { tipo: 'claro', id: 'circuloPiedras', x: 145, y: 111, r: 4.2 },
    { tipo: 'claro', id: 'caravasar', x: 201, y: 104, r: 3.8 },
    { tipo: 'claro', id: 'aldeaNorte', x: 214, y: 88, r: 4.5 },
    { tipo: 'claro', id: 'aldeaEste', x: 224, y: 97, r: 5 },
    { tipo: 'claro', id: 'refugio', x: 122, y: 23, r: 3.2 },
    { tipo: 'claro', id: 'asentamientoMontana', x: 118, y: 26, r: 4.5 },
    { tipo: 'claro', id: 'observatorioMontana', x: 132, y: 15, r: 3.2 },
    { tipo: 'claro', id: 'tunelesRuinas', x: 112, y: 172, r: 3.2 },
    { tipo: 'claro', id: 'mercadoNegro', x: 128, y: 162, r: 3.5 },
    { tipo: 'claro', id: 'pasoNorte', x: 74, y: 41, r: 2.5 },
    { tipo: 'claro', id: 'torreCaida', x: 176, y: 171, r: 3 },
    { tipo: 'claro', id: 'escondrijo', x: 84, y: 180, r: 2.2 },
    { tipo: 'claro', id: 'biblioteca', x: 100, y: 170, r: 2.6 },
    { tipo: 'claro', id: 'mojon', x: 176, y: 36, r: 2 },
    { tipo: 'claro', id: 'costillar', x: 230, y: 84, r: 2.5 },
    { tipo: 'claro', id: 'ruinasArena', x: 234, y: 131, r: 3.5 },
    { tipo: 'claro', id: 'pozoSeco', x: 196, y: 124, r: 2 },
    { tipo: 'campos', id: 'huertos', parcelas: [[13, 100, 8, 6], [23, 100, 9, 6], [13, 108, 8, 6], [23, 108, 9, 6], [34, 104, 6, 7]] },
    { tipo: 'campos', id: 'huertosOasis', parcelas: [[219, 102, 7, 5], [220, 108, 6, 4]] },
    { tipo: 'muros', id: 'ruinasArena', tramos: [[229, 126, 4, 1], [236, 126, 3, 1], [229, 126, 1, 4], [239, 127, 1, 5], [230, 136, 3, 1], [236, 136, 4, 1]] },
    { tipo: 'muros', id: 'biblioteca', tramos: [[96, 167, 3, 1], [102, 167, 3, 1], [96, 167, 1, 5], [104, 167, 1, 5]] },
    { tipo: 'rocas', id: 'cueva', x: 152, y: 16, r: 4.5 },
    { tipo: 'reserva', id: 'inicio', x: 98, y: 86, r: 4 },
  ];

  /* -------------------------------------------------------------------
   * DECORADOS COLOCADOS A MANO (en casillas: la casilla de la base).
   * El resto (árboles, rocas, cactus…) los reparte VEGETACION.
   * Sprites: ver decorados.js (casa, posada, concejo, taller, puesto,
   * fuente, refugio, cueva, tienda, columna, columnaRota, estatua, torre…)
   * ------------------------------------------------------------------- */
  const DECORADOS = [
    // Pueblo: edificios públicos y comercios
    { sprite: 'concejo', x: 40, y: 71 },
    { sprite: 'templo', x: 30, y: 71 },
    { sprite: 'posada', x: 54, y: 76 },
    { sprite: 'botica', x: 31, y: 77 },
    { sprite: 'taller', x: 26, y: 80 },
    { sprite: 'herreria', x: 20, y: 80 },
    { sprite: 'establo', x: 16, y: 87 },
    { sprite: 'panaderia', x: 44, y: 95 },
    { sprite: 'fuente', x: 40, y: 84 },
    { sprite: 'puesto', variante: 0, x: 47, y: 91 },
    { sprite: 'puesto', variante: 2, x: 51, y: 91 },
    { sprite: 'puesto', variante: 1, x: 55, y: 91 },
    { sprite: 'puesto', variante: 3, x: 51, y: 94 },
    { sprite: 'garita', x: 61, y: 87 },
    // Pueblo: casas de las familias y vecinos
    { sprite: 'casa', variante: 0, x: 25, y: 71 },
    { sprite: 'casa', variante: 3, x: 35, y: 71 },
    { sprite: 'casa', variante: 1, x: 60, y: 76 },
    { sprite: 'casa', variante: 2, x: 15, y: 80 },
    { sprite: 'casa', variante: 1, x: 22, y: 87 },
    { sprite: 'casa', variante: 0, x: 27, y: 87 },
    { sprite: 'casa', variante: 0, x: 31, y: 93 },
    { sprite: 'casa', variante: 2, x: 36, y: 93 },
    { sprite: 'casa', variante: 1, x: 26, y: 93 },
    { sprite: 'casa', variante: 3, x: 44, y: 101 },
    { sprite: 'casa', variante: 0, x: 50, y: 101 },
    { sprite: 'casa', variante: 2, x: 56, y: 101 },
    { sprite: 'casa', variante: 1, x: 62, y: 92 },
    { sprite: 'casa', variante: 3, x: 35, y: 101 },
    // Desierto y Aldea del Oasis
    { sprite: 'tiendaJefa', x: 214, y: 85 },
    { sprite: 'cuartelOasis', x: 204, y: 92 },
    { sprite: 'almacenAgua', x: 224, y: 92 },
    { sprite: 'pozo', x: 211, y: 102 },
    { sprite: 'puesto', variante: 2, x: 207, y: 100 },
    { sprite: 'puesto', variante: 1, x: 215, y: 98 },
    { sprite: 'casaAdobe', variante: 0, x: 228, y: 99 },
    { sprite: 'casaAdobe', variante: 1, x: 227, y: 94 },
    { sprite: 'casaAdobe', variante: 2, x: 219, y: 87 },
    { sprite: 'casaAdobe', variante: 0, x: 206, y: 107 },
    { sprite: 'tienda', variante: 0, x: 198, y: 102 },
    { sprite: 'tienda', variante: 1, x: 203, y: 100 },
    { sprite: 'tienda', variante: 0, x: 210, y: 87 },
    { sprite: 'camello', variante: 0, x: 199, y: 107 },
    { sprite: 'camello', variante: 1, x: 203, y: 106 },
    { sprite: 'camello', variante: 0, x: 217, y: 103 },
    { sprite: 'atalaya', x: 184, y: 86 },
    { sprite: 'atalaya', x: 196, y: 90 },
    // Fase de correcciones: Qasira crece (más casas, posada de caravanas y arco de entrada)
    { sprite: 'posadaOasis', x: 197, y: 97 },
    { sprite: 'arcoOasis', x: 190, y: 90 },
    { sprite: 'casaAdobe', variante: 1, x: 232, y: 96 },
    { sprite: 'casaAdobe', variante: 2, x: 231, y: 102 },
    { sprite: 'casaAdobe', variante: 0, x: 214, y: 110 },
    { sprite: 'casaAdobe', variante: 2, x: 208, y: 112 },
    { sprite: 'palmeraMaceta', x: 205, y: 104 },
    { sprite: 'palmeraMaceta', x: 217, y: 99 },
    // Carteles del camino real (Robledo ← → Qasira) y portal de Robledo
    { sprite: 'portalRobledo', x: 67, y: 84 },
    { sprite: 'cartel', variante: 0, x: 72, y: 82 },
    { sprite: 'cartel', variante: 1, x: 101, y: 83 },
    { sprite: 'cartel', variante: 2, x: 184, y: 90 },
    { sprite: 'garita', x: 140, y: 84 },
    { sprite: 'columna', x: 231, y: 128 },
    { sprite: 'columnaRota', x: 237, y: 129 },
    { sprite: 'columna', x: 237, y: 134 },
    { sprite: 'pozo', x: 196, y: 126 },
    { sprite: 'costillar', x: 231, y: 82 },
    // Montaña
    { sprite: 'refugio', x: 122, y: 20 },
    { sprite: 'cabanaMontana', variante: 0, x: 116, y: 23 },
    { sprite: 'cabanaMontana', variante: 1, x: 126, y: 25 },
    { sprite: 'santuario', x: 132, y: 13 },
    { sprite: 'cueva', x: 152, y: 19 },
    { sprite: 'mojon', x: 180, y: 34 },
    // Ruinas
    { sprite: 'estatua', x: 128, y: 165 },
    { sprite: 'tiendaNegra', x: 129, y: 158 },
    { sprite: 'entradaTunel', x: 112, y: 170 },
    { sprite: 'entradaTunel', x: 90, y: 180 },   // fase 9B: la boca de la guarida de los Rotos
    { sprite: 'barricada', x: 135, y: 164 },
    { sprite: 'barricada', x: 87, y: 177 },
    { sprite: 'columna', x: 123, y: 159 },
    { sprite: 'columnaRota', x: 133, y: 159 },
    { sprite: 'columna', x: 123, y: 166 },
    { sprite: 'columnaRota', x: 133, y: 166 },
    { sprite: 'torre', x: 176, y: 168 },
    { sprite: 'columnaRota', x: 98, y: 168 },
    { sprite: 'estatua', x: 103, y: 171 },
  ];

  /* -------------------------------------------------------------------
   * VEGETACIÓN Y DECORADO REPARTIDO por bioma.
   *   densidad  probabilidad base por casilla libre
   *   manchas   { escala, umbral, densidad }: más denso donde el ruido supera el umbral
   *   tipos     [ { sprite, peso } ]
   *   borde     probabilidad en las 2 casillas del borde del mapa (marco natural)
   * ------------------------------------------------------------------- */
  const VEGETACION = {
    bosque: { densidad: 0.03, manchas: { escala: 0.11, umbral: 0.58, densidad: 0.38 }, borde: 0.85,
      tipos: [{ sprite: 'frondoso', peso: 4 }, { sprite: 'frondosoClaro', peso: 3 }, { sprite: 'pino', peso: 3 }] },
    pueblo: { densidad: 0.012, manchas: { escala: 0.09, umbral: 0.7, densidad: 0.2 }, borde: 0.6,
      tipos: [{ sprite: 'frondosoClaro', peso: 5 }, { sprite: 'frondoso', peso: 2 }, { sprite: 'arbusto', peso: 3 }] },
    desierto: { densidad: 0.012, manchas: { escala: 0.08, umbral: 0.72, densidad: 0.06 }, borde: 0.4,
      tipos: [{ sprite: 'cactus', peso: 4 }, { sprite: 'cactusBajo', peso: 3 }, { sprite: 'arbustoSeco', peso: 3 }, { sprite: 'rocaArena', peso: 2 }] },
    montana: { densidad: 0.03, manchas: { escala: 0.1, umbral: 0.6, densidad: 0.3 }, borde: 0.5,
      tipos: [{ sprite: 'pinoNevado', peso: 6 }, { sprite: 'rocaNieve', peso: 1 }] },
    ruinas: { densidad: 0.02, manchas: { escala: 0.1, umbral: 0.68, densidad: 0.12 }, borde: 0.5,
      tipos: [{ sprite: 'arbolMuerto', peso: 3 }, { sprite: 'columnaRota', peso: 2 }, { sprite: 'escombros', peso: 3 }, { sprite: 'frondoso', peso: 1 }] },
  };

  /* Palmeras alrededor del agua del desierto (casillas de distancia al agua) */
  const PALMERAS = { distancia: 3, probabilidad: 0.5 };

  /* -------------------------------------------------------------------
   * ROTULOS del mapa grande (en PÍXELES del mundo). Solo salen cuando
   * esa parte del mapa está descubierta.
   *   tipo: 'bioma' (grande) | 'lugar' (pequeño)
   * ------------------------------------------------------------------- */
  const ROTULOS = [
    { nombre: 'El Bosque', x: 1980, y: 1240, tipo: 'bioma' },
    { nombre: 'El Pueblo', x: 640, y: 1000, tipo: 'bioma' },
    { nombre: 'El Desierto', x: 3640, y: 960, tipo: 'bioma' },
    { nombre: 'La Montaña Nevada', x: 2050, y: 150, tipo: 'bioma' },
    { nombre: 'Las Ruinas', x: 2050, y: 2860, tipo: 'bioma' },
    { nombre: 'Lindero del oeste', x: 1416, y: 1320, tipo: 'lugar' },
    { nombre: 'Puente viejo', x: 1784, y: 1430, tipo: 'lugar' },
    { nombre: 'Claro de los susurros', x: 2072, y: 1070, tipo: 'lugar' },
    { nombre: 'Círculo de piedras', x: 2328, y: 1840, tipo: 'lugar' },
    { nombre: 'Encrucijada del este', x: 2664, y: 1340, tipo: 'lugar' },
    { nombre: 'Lago', x: 1832, y: 1880, tipo: 'lugar' },
    { nombre: 'Estanque', x: 2568, y: 1660, tipo: 'lugar' },
    { nombre: 'Plaza', x: 648, y: 1300, tipo: 'lugar' },
    { nombre: 'El Hotel', x: 872, y: 1190, tipo: 'lugar' },
    { nombre: 'Mercado', x: 820, y: 1480, tipo: 'lugar' },
    { nombre: 'Templo', x: 480, y: 1120, tipo: 'lugar' },
    { nombre: 'Concejo', x: 640, y: 1120, tipo: 'lugar' },
    { nombre: 'Huertos', x: 380, y: 1740, tipo: 'lugar' },
    { nombre: 'Oasis', x: 3432, y: 1480, tipo: 'lugar' },
    { nombre: 'Posada de las Caravanas', x: 3150, y: 1500, tipo: 'lugar' },
    { nombre: 'Camino real', x: 2240, y: 1290, tipo: 'lugar' },
    { nombre: 'Tienda de la Jefa', x: 3424, y: 1392, tipo: 'lugar' },
    { nombre: 'Cuartel del Oasis', x: 3264, y: 1520, tipo: 'lugar' },
    { nombre: 'Almacén de agua', x: 3568, y: 1504, tipo: 'lugar' },
    { nombre: 'Caravasar', x: 3220, y: 1740, tipo: 'lugar' },
    { nombre: 'Ruinas de arena', x: 3752, y: 2150, tipo: 'lugar' },
    { nombre: 'Dunas altas', x: 3720, y: 1260, tipo: 'lugar' },
    { nombre: 'Lago helado', x: 1728, y: 420, tipo: 'lugar' },
    { nombre: 'Refugio', x: 1960, y: 280, tipo: 'lugar' },
    { nombre: 'Santuario antiguo', x: 2112, y: 210, tipo: 'lugar' },
    { nombre: 'Cabañas nevadas', x: 1900, y: 420, tipo: 'lugar' },
    { nombre: 'Cueva helada', x: 2440, y: 230, tipo: 'lugar' },
    { nombre: 'Paso del norte', x: 1192, y: 610, tipo: 'lugar' },
    { nombre: 'Arco de la entrada', x: 2220, y: 2300, tipo: 'lugar' },
    { nombre: 'Plaza rota', x: 2056, y: 2560, tipo: 'lugar' },
    { nombre: 'Mercado negro', x: 2064, y: 2520, tipo: 'lugar' },
    { nombre: 'Túneles caídos', x: 1792, y: 2720, tipo: 'lugar' },
    { nombre: 'Torre caída', x: 2824, y: 2680, tipo: 'lugar' },
    { nombre: 'Biblioteca hundida', x: 1608, y: 2800, tipo: 'lugar' },
  ];

  /* -------------------------------------------------------------------
   * GUARDADOS ANTIGUOS (mapa de la fase 1-4, solo bosque)
   *   desplazamiento  dónde cae ahora el bosque antiguo (casillas)
   *   zonas           a qué zona nueva corresponde cada zona antigua
   * ------------------------------------------------------------------- */
  const ANTIGUO = {
    desplazamiento: { x: 80, y: 60 },
    zonas: { camino: 'pueblo', claro: 'bosque', bosque: 'bosque', ruinas: 'ruinas' },
  };

  const indice = (id) => ORDEN.indexOf(id);
  const porIndice = (i) => ORDEN[i] || ORDEN[0];

  return Object.freeze({
    ORDEN, BIOMAS, SEMILLAS, LAGOS, RIOS, CAMINOS, ZONAS, DECORADOS, VEGETACION, PALMERAS, ROTULOS, ANTIGUO,
    indice, porIndice,
    nombre: (id) => (BIOMAS[id] ? BIOMAS[id].nombre : id),
    enFrase: (id) => (BIOMAS[id] ? BIOMAS[id].enFrase : id),
    /** «a el pueblo» → «al pueblo», «de el bosque» → «del bosque». */
    conPreposicion: (prep, id) => {
      const f = BIOMAS[id] ? BIOMAS[id].enFrase : id;
      return f.startsWith('el ') && (prep === 'a' || prep === 'de') ? (prep === 'a' ? 'al ' : 'del ') + f.slice(3) : `${prep} ${f}`;
    },
  });
})();
