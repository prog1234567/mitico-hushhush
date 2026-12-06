'use strict';
/* =====================================================================
 * datos-escenas-evento.js — DATOS de las escenas de evento (fase 9A):
 * qué se VE en el mapa antes, durante y después de cada evento.
 *
 * Aquí SOLO hay datos. La lógica (actores, pasos, cámara, efectos,
 * dibujo) está en escenas-evento.js. Ajustes: ConfigMundo.escenasEvento.
 * Tono de cuento oscuro y sin gore: golpes, caídas, sustos, niebla,
 * luces, humo. Nunca sangre. Los niños jamás aparecen heridos ni en
 * peligro violento (el motor convierte cualquier gesto violento contra
 * un niño en un susto y una huida).
 *
 * ---------------------------------------------------------------------
 * CÓMO SE MONTA UNA ESCENA
 *   1. ENTRADA: lo que pasa antes de la decisión (el oso sale de entre
 *      los árboles y se acerca). Sale del guion a mano del evento
 *      (GUIONES[id].entrada) o, si no lo tiene, de la PLANTILLA de su
 *      categoría (amenaza, sobrenatural, suerte, personal, historia,
 *      guerra, justicia, viaje, noche, revelacion, despertar).
 *   2. DECISIÓN: la barra de opciones abajo, con la escena viva detrás.
 *   3. RESULTADO: según la opción y su tirada. Se busca, por orden:
 *        GUIONES[id].resultados['2.exito'] → ['2'] (índice de opción)
 *        → ['luchar.exito'] → ['luchar'] (INTENCIÓN de la opción)
 *        → RESULTADOS[categoría][…] → RESULTADOS.comun[…]
 *        → RESULTADOS.comun['exito' | 'fallo' | 'neutro']
 *   4. SECUELAS: huellas que se quedan en el suelo (SECUELAS, con las
 *      mismas claves) y los actores se marchan solos.
 *
 * REPARTO de una escena: los nombres a, b, c (actores) y o (objeto).
 *   - Si el evento tiene personaje (actor: 'grisela'), «a» es él: una
 *     copia suya sale de donde está (o llega por el camino) y la real
 *     se oculta mientras dura la escena.
 *   - Si no, el reparto se deduce del texto del evento con PISTAS
 *     (un oso, tres bandidos, luces…), además del clima y un objeto.
 *   - Un guion a mano declara su propio reparto en "elenco":
 *       { a: 'oso' }                 un actor temporal de ELENCO
 *       { a: '@actor' }              el personaje del evento
 *       { b: 'pj:marta' }            un personaje concreto (si vive)
 *
 * PASO (todas las claves salvo "paso" son opcionales):
 *   { paso: 'aparecer', quien: 'a', en: 'frente', dist: 80, lado: -12, efecto: 'arboles' }
 *        efecto: camino | arboles | niebla | cielo | luz | oscuridad | suelo | nada
 *        (si falta, el de su ficha de ELENCO)
 *   { paso: 'mover', quien: 'a', a: 'jugador', parar: 26, vel: 'correr' }   (vel: andar | correr | px/s)
 *   { paso: 'mover', quien: 'jugador', alejarse: 50, de: 'a', vel: 'correr' }
 *   { paso: 'persigue', quien: 'a', a: 'jugador', dist: 30 }
 *   { paso: 'volver', quien: 'jugador' }               vuelve a su sitio
 *   { paso: 'mirar', quien: 'a', a: 'jugador' }        (a: 'lejos' = darle la espalda a «a»)
 *   { paso: 'gesto', quien: 'a', gesto: 'rugir', a: 'jugador', dur: 0.8 }
 *   { paso: 'emocion', quien: 'jugador', icono: 'exclamacion' }
 *   { paso: 'decir', quien: 'a', texto: '@frase' }     burbuja de frase corta
 *        (@frase / @frase2 = primera / segunda frase «…» del texto del evento)
 *   { paso: 'efecto', tipo: 'chispas', en: 'a', a: 'jugador', n: 1 }
 *   { paso: 'sacudida', fuerza: 2 }   { paso: 'relampago' }
 *   { paso: 'luz', rgb: [255, 220, 140], fuerza: 0.3 }  (fuerza 0 = quitarla)
 *   { paso: 'oscuridad', fuerza: 0.4 }   { paso: 'niebla', fuerza: 0.5 }
 *   { paso: 'clima', tipo: 'nieve' | 'arena' | 'lluvia' | 'hojas', fuerza: 0.8 }
 *   { paso: 'camara', a: 'centro', zoom: 1.2 }   { paso: 'camara', seguir: 'a' }
 *   { paso: 'esperar', seg: 0.4 }
 *   { paso: 'desaparecer', quien: 'a', efecto: 'huir' }
 *        efecto: irse | huir | niebla | luz | arboles | apagar | nada
 *   { paso: 'objeto', quien: 'o', tipo: 'pan', en: 'centro', cae: true, sigue: 'a' }
 *   { paso: 'recoger', quien: 'jugador', objeto: 'o' }
 *   { paso: 'huella', tipo: 'rastro', en: 'jugador', dx: 4 }
 *   Además: junto: true (no espera a que acabe: empieza a la vez que el
 *   siguiente) y seg: N (espera exactamente N s antes del siguiente).
 *
 * LUGARES («en», «a»): jugador · a, b, c, o (un actor) · frente · detras ·
 *   izquierda · derecha · centro (entre el jugador y «a») · delante (justo
 *   delante del jugador) · arboles (el árbol más cercano por delante) ·
 *   camino (el camino más cercano por delante) · cielo.
 *   Con dist, lado, dx, dy se afina la posición.
 *
 * GESTOS: hablar · amenaza · rugir · golpe · forcejeo · retroceso · caida ·
 *   levantar · dormir · agacharse · arrodillarse · sentado · temblar ·
 *   alegria · reverencia · mano · entrega · susto · flotar · bailar ·
 *   cojear · ninguno
 * ICONOS (emocion): los de escenas.js (bocadillo, exclamacion,
 *   interrogacion, corazon, corazonRoto, ira, moneda, gota, estrella, zzz,
 *   nota, lagrima, destello)
 * EFECTOS: polvo · hojas · chispas · fuego · destello · luz · monedas ·
 *   corazones · niebla · plumas · raices · nieve · humo · lagrimas · agua
 * HUELLAS: rastro · zarpazo · tumba · ceniza · hoguera · humo · mancha ·
 *   tronco · lanzaRota · objeto · fuego · plumas
 *
 * ---------------------------------------------------------------------
 * CÓMO AÑADIR…
 *   …UN ACTOR: una entrada en ELENCO (copia uno parecido). forma: persona
 *     (usa el dibujo de los personajes con una especie y ropa, más
 *     accesorios) u oso, lobo, camello, ciervo, fantasma, espiritu, luces.
 *     Si su nombre puede salir en el texto de un evento, añade una PISTA.
 *   …UNA ESCENA A MANO: una entrada en GUIONES con el id del evento
 *     (copia una). Lo que no escribas (una opción, las secuelas) lo pone
 *     la plantilla de su categoría.
 *   …UN EVENTO ESCENIFICADO NUEVO: créalo en events.js como siempre. Se
 *     escenifica solo con su categoría y las PISTAS de su texto; si
 *     quieres afinarlo, añádele un guion aquí.
 *   Prueba: Depuracion.escenaEvento('osoHostil', 0, true)
 * ===================================================================== */

const DatosEscenasEvento = (() => {
  const P = (paso, quien, o) => Object.assign({ paso }, quien != null ? { quien } : {}, o || {});

  /* -------------------------------------------------------------------
   * ELENCO TEMPORAL: criaturas y figuras que no son personajes del mapa.
   *   forma       cómo se dibuja (ver arriba)
   *   especies    (persona) especies posibles: se elige una por escena
   *   ropas       colores de ropa posibles (variantes de paleta)
   *   pelajes     tonos de pelaje posibles (tiñen la especie)
   *   paletas     (formas propias) variantes de color
   *   accesorios  panuelo · capucha · casco · lanza · escudo · turbante ·
   *               sombrero · mochila · baston · venda · antorcha · saco ·
   *               cuerda · cartas · estandarte
   *   entrada / salida  efecto por defecto al aparecer / al marcharse
   *   vel         px/s andando · brillo: true se ve también de noche
   *   nino: true  es un niño (protegido)
   * ------------------------------------------------------------------- */
  const ELENCO = {
    oso: {
      nombre: 'Oso', forma: 'oso', entrada: 'arboles', salida: 'arboles', vel: 36,
      paletas: [
        { pelo: '#5e3f28', oscuro: '#3a2618', claro: '#8c6648' },
        { pelo: '#4a3426', oscuro: '#2c1e16', claro: '#7a5a40' },
        { pelo: '#6f5034', oscuro: '#43301e', claro: '#a07c56' },
      ],
    },
    lobo: {
      nombre: 'Lobo', forma: 'lobo', entrada: 'oscuridad', salida: 'huir', vel: 52, ojosNoche: true,
      paletas: [
        { pelo: '#6d727a', oscuro: '#3f434a', claro: '#b8bcc2' },
        { pelo: '#5a5650', oscuro: '#33302c', claro: '#a39d92' },
        { pelo: '#83888f', oscuro: '#4c5056', claro: '#d4d6d8' },
      ],
    },
    bandido: {
      nombre: 'Bandido', forma: 'persona', especies: ['zorro', 'chacal', 'lobo', 'tejon'],
      ropas: ['#4a3a32', '#3a4048', '#5a3a2a', '#40382e'], accesorios: ['panuelo'], entrada: 'camino', salida: 'huir', vel: 46,
    },
    bandida: {
      nombre: 'Bandida', forma: 'persona', especies: ['gato', 'caracal', 'zorro'],
      ropas: ['#3e3447', '#4a3a32', '#2f3a3a'], accesorios: ['panuelo', 'capucha'], entrada: 'camino', salida: 'huir', vel: 50,
    },
    cazarrecompensas: {
      nombre: 'Cazarrecompensas', forma: 'persona', especies: ['lobo', 'chacal', 'tejon', 'oso'],
      ropas: ['#5a4a3a', '#4a4036', '#3a3a3a'], accesorios: ['sombrero', 'cuerda', 'antorcha'], entrada: 'camino', salida: 'irse', vel: 44,
    },
    guardia: {
      nombre: 'Guardia', forma: 'persona', especies: ['tejon', 'lobo', 'oso', 'nutria'],
      ropas: ['#44609e', '#3a5088', '#4a5a8a'], accesorios: ['casco', 'lanza'], entrada: 'camino', salida: 'irse', vel: 40,
    },
    soldadoPueblo: {
      nombre: 'Soldado de Robledo', forma: 'persona', especies: ['tejon', 'zorro', 'lobo', 'nutria'],
      ropas: ['#8a3a32', '#9a4636', '#7a3028'], accesorios: ['casco', 'escudo'], entrada: 'camino', salida: 'irse', vel: 44, bando: 'pueblo',
    },
    soldadoOasis: {
      nombre: 'Guerrero de Qasira', forma: 'persona', especies: ['fenec', 'chacal', 'caracal', 'lagarto'],
      ropas: ['#c9a545', '#d9b85a', '#b8923a'], accesorios: ['turbante', 'lanza'], entrada: 'camino', salida: 'irse', vel: 46, bando: 'aldea',
    },
    viajero: {
      nombre: 'Viajero', forma: 'persona', especies: ['nutria', 'zorro', 'gato', 'lobo', 'fenec'],
      ropas: ['#6a7a4a', '#7d5096', '#3f8f7a', '#8a6442'], accesorios: ['mochila', 'baston'], entrada: 'camino', salida: 'irse', vel: 38,
    },
    mensajero: {
      nombre: 'Mensajero', forma: 'persona', especies: ['halcon', 'zorro', 'fenec'],
      ropas: ['#c4708a', '#d99a3a'], accesorios: ['cartas'], entrada: 'camino', salida: 'irse', vel: 60,
    },
    ladron: {
      nombre: 'Ladrón', forma: 'persona', especies: ['gato', 'zorro', 'caracal'],
      ropas: ['#3a3440', '#2e2a36'], accesorios: ['capucha'], entrada: 'camino', salida: 'huir', vel: 66,
    },
    espia: {
      nombre: 'Espía', forma: 'persona', especies: ['gato', 'cuervo', 'zorro'],
      ropas: ['#2e2a36', '#3a3440'], accesorios: ['capucha', 'cartas'], entrada: 'camino', salida: 'huir', vel: 60,
    },
    fantasma: {
      nombre: 'Fantasma', forma: 'fantasma', entrada: 'niebla', salida: 'niebla', vel: 22, brillo: true,
      paletas: [{ cuerpo: '#d8e4ec', ojos: '#ffb84a' }, { cuerpo: '#cfd8f0', ojos: '#ff8a5a' }, { cuerpo: '#e0ecdf', ojos: '#ffd27a' }],
    },
    espirituBosque: {
      nombre: 'Espíritu del bosque', forma: 'espiritu', entrada: 'luz', salida: 'luz', vel: 20, brillo: true,
      paletas: [{ cuerpo: '#4f7a4a', luz: '#9cf5c6', hojas: '#7cb257' }, { cuerpo: '#3e6a5a', luz: '#b4f0ff', hojas: '#5a9646' }],
    },
    luces: {
      nombre: 'Luces errantes', forma: 'luces', entrada: 'luz', salida: 'apagar', vel: 30, brillo: true,
      paletas: [{ luz: '#8fd0ff' }, { luz: '#b9a4ff' }, { luz: '#9cf5c6' }],
    },
    criaturaMontana: {
      nombre: 'Ciervo de cornamenta helada', forma: 'ciervo', entrada: 'niebla', salida: 'niebla', vel: 34, brillo: true,
      paletas: [{ pelo: '#e8eef4', oscuro: '#a8b8c8', claro: '#ffffff', cuerno: '#b4e8ff' }, { pelo: '#d4dce6', oscuro: '#8a9aac', claro: '#f4f8fb', cuerno: '#d8f4ff' }],
    },
    camello: {
      nombre: 'Camello', forma: 'camello', entrada: 'camino', salida: 'irse', vel: 30,
      paletas: [{ pelo: '#c8a06a', oscuro: '#8a6a42', claro: '#e4c894', manta: '#c9553f' }, { pelo: '#b8905a', oscuro: '#7a5a36', claro: '#dcbc88', manta: '#44609e' }],
    },
    caravanero: {
      nombre: 'Caravanero', forma: 'persona', especies: ['fenec', 'lagarto', 'chacal', 'halcon'],
      ropas: ['#d6cbb0', '#c9553f', '#3f8f7a'], accesorios: ['turbante'], entrada: 'camino', salida: 'irse', vel: 30,
    },
    vendedor: {
      nombre: 'Vendedor ambulante', forma: 'persona', especies: ['tejon', 'nutria', 'zorro'],
      ropas: ['#d99a3a', '#b8463c', '#7a8c3a'], accesorios: ['sombrero', 'mochila'], entrada: 'camino', salida: 'irse', vel: 34,
    },
    refugiado: {
      nombre: 'Refugiado', forma: 'persona', especies: ['nutria', 'tejon', 'fenec', 'zorro'],
      ropas: ['#7a7060', '#6a6458', '#857a66'], accesorios: ['saco'], entrada: 'camino', salida: 'irse', vel: 28,
    },
    refugiada: {
      nombre: 'Refugiada', forma: 'persona', especies: ['gato', 'nutria', 'fenec'],
      ropas: ['#857a66', '#6e665a'], accesorios: ['saco'], entrada: 'camino', salida: 'irse', vel: 28,
    },
    refugiadoNino: {
      nombre: 'Niño refugiado', forma: 'persona', especies: ['nutria', 'zorro', 'fenec'], nino: true,
      ropas: ['#9a8a6a', '#7d6a5a'], accesorios: [], entrada: 'camino', salida: 'irse', vel: 30,
    },
    herido: {
      nombre: 'Herido', forma: 'persona', especies: ['zorro', 'nutria', 'lobo', 'fenec', 'halcon'],
      ropas: ['#6a7a4a', '#8a6442', '#c4708a'], accesorios: ['venda'], entrada: 'nada', salida: 'irse', vel: 22, cojea: true,
    },
  };

  /* Objetos que se ven en el suelo o en manos de alguien (dibujados desde código). */
  const OBJETOS = {
    hatillo: { brilla: true }, pan: {}, monedas: { brilla: true }, colmena: {}, antorcha: { luz: true },
    carta: { brilla: true }, estandarte: {}, tronco: {}, carro: {}, alfombra: {}, sello: { brilla: true },
    piedra: {}, lanzaRota: {}, hierbas: {}, amuleto: { brilla: true }, cofre: { brilla: true }, legajo: { brilla: true },
    huesos: {}, farol: { luz: true },
  };

  /* -------------------------------------------------------------------
   * PISTAS: qué actores, clima u objeto sugiere el texto de un evento
   * (título + texto). Se prueban en orden; vale el primer reparto que
   * encaje, el primer clima y el primer objeto.
   * ------------------------------------------------------------------- */
  const PISTAS = [
    { re: /cazador|recompensa/i, elenco: ['cazarrecompensas', 'cazarrecompensas'] },
    { re: /\boso\b/i, elenco: ['oso'] },
    { re: /\blobos?\b|alimañ|pares de ojos|ojos en la oscuridad/i, elenco: ['lobo', 'lobo', 'lobo'] },
    { re: /patrulla|lanzas|guerrer|soldad|\bleva\b|tropas?\b/i, elenco: ['soldadoPueblo', 'soldadoOasis'] },
    { re: /guardia|redada/i, elenco: ['guardia', 'guardia'] },
    { re: /espía/i, elenco: ['espia', 'guardia'] },
    { re: /bandid|pañuelos?|atraco|tres sombras|figuras armadas|emboscad/i, elenco: ['bandido', 'bandida', 'bandido'] },
    { re: /fantasma|silueta|figura pálida/i, elenco: ['fantasma'] },
    { re: /lucecitas|luces|luciérnaga/i, elenco: ['luces'] },
    { re: /ciervo|sombra blanca|criatura/i, elenco: ['criaturaMontana'] },
    { re: /raíces|espíritu|voz antigua|voces/i, elenco: ['espirituBosque'] },
    { re: /caravana|camell/i, elenco: ['camello', 'caravanero'] },
    { re: /refugiad|familias/i, elenco: ['refugiado', 'refugiada', 'refugiadoNino'] },
    { re: /mensajero|correo/i, elenco: ['mensajero'] },
    { re: /raterillo|ladr|manos? en tu bolsa/i, elenco: ['ladron'] },
    { re: /herid|cuneta|perdido/i, elenco: ['herido'] },
    { re: /mercader|vendedor|buhoner|tenderete/i, elenco: ['vendedor'] },
    { re: /viajero/i, elenco: ['viajero'] },
    // Clima
    { re: /tormenta de arena|muros de arena/i, clima: 'arena' },
    { re: /tormenta|relámpag|trueno|aguacero/i, clima: 'lluvia', relampago: true },
    { re: /ventisca|nieve|alud|helad|escarcha|frío/i, clima: 'nieve' },
    { re: /niebla|bruma/i, niebla: 0.45 },
    // Objetos
    { re: /hatillo|brilla|monedas antiguas/i, objeto: 'hatillo' },
    { re: /legajo|biblioteca|pergamino|pliego/i, objeto: 'legajo' },
    { re: /tesoro|cofre/i, objeto: 'cofre' },
    { re: /huesos|costill/i, objeto: 'huesos' },
    { re: /pozo|fuente|deseos/i, objeto: 'monedas' },
  ];

  /* Cómo reconocer la INTENCIÓN de una opción. Primero por la etiqueta de
     su tirada; si no tiene, por sus efectos y, al final, por su texto. */
  const INTENCIONES = {
    etiquetas: {
      luchar: 'luchar', huir: 'huir', perseguir: 'perseguir', convencer: 'hablar', enganar: 'hablar',
      percibir: 'percibir', destreza: 'ayudar', sigilo: 'esconderse', reflejos: 'agarrar', resistir: 'resistir',
    },
    textos: [
      [/fuego|antorcha|llama/i, 'fuego'],
      [/robar|llevártelo|para venderlo/i, 'robar'],
      [/huir|correr|escabull|trepar|esconder|refugiarte/i, 'huir'],
      [/pelear|luchar|plantar|abrirte paso|enfrent|atacar|agarrar|apoyar a/i, 'luchar'],
      [/ayudar|ayudarle|curar|cepo|sostener|acompañ|socorr/i, 'ayudar'],
      [/ignorar|seguir tu camino|dejarl[oa]|marcharte|apartarte|despedirte|seguir adelante|no hacer/i, 'ignorar'],
      [/quedártelo|coger|recoger|tomar|buscar/i, 'recoger'],
      [/seguirlas|seguirle|seguirlo|seguir el rastro/i, 'seguir'],
      [/rezar|amuleto|lengua|plumas|sello|respond|inclinar|escuchar/i, 'magia'],
      [/comprar|pagar|entregar|dar la bolsa|cambiar/i, 'pagar'],
      [/hablar|pregunt|convenc|pedir|perdón|negoci|interponerte|gritar|mediar|regatear|proponer|admitir|negar|razón/i, 'hablar'],
    ],
  };

  /* -------------------------------------------------------------------
   * PLANTILLAS DE ENTRADA por categoría (para los eventos sin guion).
   * a, b, c = actores del reparto (los que falten se saltan) · o = objeto.
   * ------------------------------------------------------------------- */
  const PLANTILLAS = {
    amenaza: [
      P('camara', null, { a: 'jugador' }),
      P('clima', null, { tipo: '@clima', fuerza: 0.85, junto: true }),
      P('aparecer', 'a', { en: 'frente', dist: 82 }),
      P('aparecer', 'b', { en: 'frente', dist: 96, lado: -20, junto: true }),
      P('aparecer', 'c', { en: 'frente', dist: 96, lado: 20, junto: true }),
      P('mover', 'b', { a: 'jugador', parar: 38, lado: -14, junto: true }),
      P('mover', 'c', { a: 'jugador', parar: 38, lado: 14, junto: true }),
      P('mover', 'a', { a: 'jugador', parar: 28 }),
      P('emocion', 'jugador', { icono: 'exclamacion', junto: true }),
      P('gesto', 'a', { gesto: 'amenaza', a: 'jugador' }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    sobrenatural: [
      P('niebla', null, { fuerza: 0.45, junto: true }),
      P('luz', null, { rgb: [170, 140, 255], fuerza: 0.22, junto: true }),
      P('camara', null, { a: 'jugador', zoom: 1.12 }),
      P('aparecer', 'a', { en: 'frente', dist: 58 }),
      P('objeto', 'o', { en: 'frente', dist: 30, brilla: true, junto: true }),
      P('gesto', 'a', { gesto: 'flotar', junto: true }),
      P('esperar', null, { seg: 0.35 }),
      P('emocion', 'jugador', { icono: 'interrogacion' }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    suerte: [
      P('camara', null, { a: 'jugador' }),
      P('aparecer', 'a', { en: 'frente', dist: 82 }),
      P('aparecer', 'b', { en: 'frente', dist: 104, lado: 8, junto: true }),
      P('mover', 'b', { a: 'jugador', parar: 46, lado: 10, junto: true }),
      P('mover', 'a', { a: 'jugador', parar: 30 }),
      P('objeto', 'o', { en: 'frente', dist: 22, brilla: true }),
      P('efecto', null, { tipo: 'destello', en: 'o' }),
      P('emocion', 'jugador', { icono: 'estrella', junto: true }),
      P('gesto', 'a', { gesto: 'alegria' }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    personal: [
      P('camara', null, { a: 'jugador' }),
      P('aparecer', 'a', { en: 'frente', dist: 78 }),
      P('aparecer', 'b', { en: 'frente', dist: 96, lado: -16, junto: true }),
      P('aparecer', 'c', { en: 'frente', dist: 96, lado: 16, junto: true }),
      P('mover', 'b', { a: 'jugador', parar: 40, lado: -12, junto: true }),
      P('mover', 'c', { a: 'jugador', parar: 40, lado: 12, junto: true }),
      P('mover', 'a', { a: 'jugador', parar: 24 }),
      P('emocion', 'a', { icono: 'bocadillo', junto: true }),
      P('gesto', 'a', { gesto: 'hablar' }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    historia: [
      P('luz', null, { rgb: [255, 214, 140], fuerza: 0.28, junto: true }),
      P('camara', null, { a: 'jugador', zoom: 1.18 }),
      P('efecto', null, { tipo: 'luz', en: 'jugador' }),
      P('aparecer', 'a', { en: 'frente', dist: 70 }),
      P('mover', 'a', { a: 'jugador', parar: 26 }),
      P('emocion', 'jugador', { icono: 'destello' }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    revelacion: [
      P('oscuridad', null, { fuerza: 0.35, junto: true }),
      P('luz', null, { rgb: [255, 220, 150], fuerza: 0.35, junto: true }),
      P('camara', null, { a: 'jugador', zoom: 1.28 }),
      P('efecto', null, { tipo: 'luz', en: 'jugador', n: 2 }),
      P('gesto', 'jugador', { gesto: 'reverencia' }),
      P('aparecer', 'a', { en: 'frente', dist: 60 }),
      P('emocion', 'jugador', { icono: 'destello' }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    guerra: [
      P('camara', null, { a: 'delante', zoom: 1.08 }),
      P('aparecer', 'a', { en: 'izquierda', dist: 86, dy: -22, efecto: 'camino' }),
      P('aparecer', 'b', { en: 'derecha', dist: 86, dy: -22, efecto: 'camino', junto: true }),
      P('mover', 'a', { a: 'delante', parar: 10, dx: -2, dy: -22, vel: 'correr', junto: true }),
      P('mover', 'b', { a: 'delante', parar: 10, dx: 2, dy: -22, vel: 'correr' }),
      P('decir', 'a', { texto: '¡Por Robledo!', junto: true }),
      P('decir', 'b', { texto: '¡Por Qasira!' }),
      P('gesto', 'a', { gesto: 'forcejeo', a: 'b', dur: 1, junto: true }),
      P('gesto', 'b', { gesto: 'forcejeo', a: 'a', dur: 1, junto: true }),
      P('efecto', null, { tipo: 'chispas', en: 'centro' }),
      P('sacudida', null, { fuerza: 1.2 }),
      P('emocion', 'jugador', { icono: 'exclamacion' }),
    ],
    justicia: [
      P('camara', null, { a: 'jugador' }),
      P('aparecer', 'a', { en: 'frente', dist: 80 }),
      P('aparecer', 'b', { en: 'frente', dist: 96, lado: 14, junto: true }),
      P('mover', 'b', { a: 'jugador', parar: 30, lado: 12, junto: true }),
      P('mover', 'a', { a: 'jugador', parar: 20 }),
      P('gesto', 'a', { gesto: 'mano', a: 'jugador' }),
      P('emocion', 'jugador', { icono: 'gota', junto: true }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    viaje: [
      P('camara', null, { a: 'jugador' }),
      P('clima', null, { tipo: '@clima', fuerza: 0.9, junto: true }),
      P('aparecer', 'a', { en: 'camino', dist: 86 }),
      P('aparecer', 'b', { en: 'camino', dist: 100, lado: -16, junto: true }),
      P('aparecer', 'c', { en: 'camino', dist: 100, lado: 16, junto: true }),
      P('mover', 'b', { a: 'jugador', parar: 38, lado: -14, junto: true }),
      P('mover', 'c', { a: 'jugador', parar: 38, lado: 14, junto: true }),
      P('mover', 'a', { a: 'jugador', parar: 28 }),
      P('objeto', 'o', { en: 'frente', dist: 26, brilla: true }),
      P('emocion', 'jugador', { icono: 'exclamacion' }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    noche: [
      P('oscuridad', null, { fuerza: 0.45, junto: true }),
      P('gesto', 'jugador', { gesto: 'dormir', junto: true }),
      P('clima', null, { tipo: '@clima', fuerza: 0.8, junto: true }),
      P('esperar', null, { seg: 0.45 }),
      P('aparecer', 'a', { en: 'frente', dist: 70, efecto: 'oscuridad' }),
      P('aparecer', 'b', { en: 'detras', dist: 62, efecto: 'oscuridad', junto: true }),
      P('aparecer', 'c', { en: 'frente', dist: 74, lado: 26, efecto: 'oscuridad', junto: true }),
      P('mover', 'b', { a: 'jugador', parar: 34, junto: true }),
      P('mover', 'c', { a: 'jugador', parar: 34, lado: 10, junto: true }),
      P('mover', 'a', { a: 'jugador', parar: 30 }),
      P('gesto', 'jugador', { gesto: 'levantar' }),
      P('emocion', 'jugador', { icono: 'exclamacion' }),
      P('decir', 'a', { texto: '@frase' }),
    ],
    despertar: [
      P('oscuridad', null, { fuerza: 0.5, junto: true }),
      P('luz', null, { rgb: [120, 240, 190], fuerza: 0.3, junto: true }),
      P('camara', null, { a: 'jugador', zoom: 1.25 }),
      P('efecto', null, { tipo: 'raices', en: 'jugador', n: 2 }),
      P('sacudida', null, { fuerza: 1 }),
      P('aparecer', 'a', { en: 'frente', dist: 46 }),
      P('decir', 'a', { texto: '@frase' }),
    ],
  };

  /* -------------------------------------------------------------------
   * RESULTADOS por intención (y "exito" / "fallo" / "neutro").
   * comun: para todas las categorías; las demás claves solo cambian lo
   * que necesitan.
   * ------------------------------------------------------------------- */
  const huyenTodos = [
    P('desaparecer', 'a', { efecto: 'huir', junto: true }),
    P('desaparecer', 'b', { efecto: 'huir', junto: true }),
    P('desaparecer', 'c', { efecto: 'huir' }),
  ];
  const seVanTodos = [
    P('desaparecer', 'a', { efecto: 'irse', junto: true }),
    P('desaparecer', 'b', { efecto: 'irse', junto: true }),
    P('desaparecer', 'c', { efecto: 'irse' }),
  ];
  const RESULTADOS = {
    comun: {
      'luchar.exito': [
        P('mover', 'jugador', { a: 'a', parar: 11, vel: 'correr' }),
        P('gesto', 'jugador', { gesto: 'forcejeo', a: 'a', dur: 0.8, junto: true }),
        P('gesto', 'a', { gesto: 'forcejeo', a: 'jugador', dur: 0.8 }),
        P('efecto', null, { tipo: 'chispas', en: 'centro' }),
        P('sacudida', null, { fuerza: 2 }),
        P('gesto', 'a', { gesto: 'retroceso', a: 'jugador', junto: true }),
        P('emocion', 'a', { icono: 'estrella' }),
        ...huyenTodos,
        P('volver', 'jugador'),
        P('emocion', 'jugador', { icono: 'estrella' }),
      ],
      'luchar.fallo': [
        P('mover', 'jugador', { a: 'a', parar: 11, vel: 'correr' }),
        P('gesto', 'jugador', { gesto: 'forcejeo', a: 'a', dur: 0.8, junto: true }),
        P('gesto', 'a', { gesto: 'forcejeo', a: 'jugador', dur: 0.8 }),
        P('sacudida', null, { fuerza: 2.5 }),
        P('efecto', null, { tipo: 'polvo', en: 'jugador' }),
        P('gesto', 'jugador', { gesto: 'caida', a: 'a' }),
        P('emocion', 'jugador', { icono: 'estrella', junto: true }),
        P('gesto', 'a', { gesto: 'amenaza', a: 'jugador' }),
        ...seVanTodos,
        P('gesto', 'jugador', { gesto: 'levantar' }),
      ],
      'huir.exito': [
        P('mirar', 'jugador', { a: 'lejos' }),
        P('mover', 'jugador', { alejarse: 56, de: 'a', vel: 'correr', junto: true }),
        P('persigue', 'a', { a: 'jugador', dist: 24, junto: true }),
        P('persigue', 'b', { a: 'jugador', dist: 16, junto: true }),
        P('esperar', null, { seg: 0.7 }),
        P('emocion', 'a', { icono: 'interrogacion' }),
        ...seVanTodos,
      ],
      'huir.fallo': [
        P('mirar', 'jugador', { a: 'lejos' }),
        P('mover', 'jugador', { alejarse: 30, de: 'a', vel: 'correr', junto: true }),
        P('persigue', 'a', { a: 'jugador', dist: 30, vel: 'correr' }),
        P('gesto', 'jugador', { gesto: 'caida', a: 'a' }),
        P('efecto', null, { tipo: 'polvo', en: 'jugador' }),
        P('sacudida', null, { fuerza: 1.8 }),
        P('emocion', 'jugador', { icono: 'estrella' }),
        ...seVanTodos,
        P('gesto', 'jugador', { gesto: 'levantar' }),
      ],
      'perseguir.exito': [
        P('mover', 'a', { alejarse: 28, de: 'jugador', vel: 'correr', junto: true }),
        P('mover', 'jugador', { a: 'a', parar: 10, vel: 'correr' }),
        P('gesto', 'jugador', { gesto: 'forcejeo', a: 'a', dur: 0.7, junto: true }),
        P('gesto', 'a', { gesto: 'forcejeo', a: 'jugador', dur: 0.7 }),
        P('efecto', null, { tipo: 'monedas', en: 'a', a: 'jugador' }),
        P('emocion', 'jugador', { icono: 'moneda' }),
        P('desaparecer', 'a', { efecto: 'huir' }),
        P('volver', 'jugador'),
      ],
      'perseguir.fallo': [
        P('desaparecer', 'a', { efecto: 'huir', junto: true }),
        P('mover', 'jugador', { a: 'a', parar: 20, vel: 'correr' }),
        P('emocion', 'jugador', { icono: 'gota' }),
        P('volver', 'jugador'),
      ],
      fuego: [
        P('objeto', 'antorcha', { tipo: 'antorcha', en: 'jugador', sigue: 'jugador', junto: true }),
        P('luz', null, { rgb: [255, 170, 90], fuerza: 0.3, junto: true }),
        P('gesto', 'jugador', { gesto: 'amenaza', a: 'a' }),
        P('efecto', null, { tipo: 'fuego', en: 'delante' }),
        P('gesto', 'a', { gesto: 'retroceso', a: 'jugador', junto: true }),
        P('emocion', 'a', { icono: 'gota' }),
        ...huyenTodos,
        P('desaparecer', 'antorcha', { efecto: 'apagar' }),
      ],
      comida: [
        P('gesto', 'jugador', { gesto: 'agacharse' }),
        P('objeto', 'pan', { tipo: 'pan', en: 'centro' }),
        P('mover', 'jugador', { alejarse: 16, de: 'a' }),
        P('mover', 'a', { a: 'pan', parar: 4 }),
        P('gesto', 'a', { gesto: 'agacharse', junto: true }),
        P('recoger', 'a', { objeto: 'pan' }),
        P('emocion', 'a', { icono: 'nota' }),
        ...seVanTodos,
      ],
      pagar: [
        P('mover', 'jugador', { a: 'a', parar: 14 }),
        P('gesto', 'jugador', { gesto: 'entrega', a: 'a' }),
        P('efecto', null, { tipo: 'monedas', en: 'jugador', a: 'a' }),
        P('emocion', 'a', { icono: 'moneda' }),
        P('volver', 'jugador', { junto: true }),
        ...seVanTodos,
      ],
      'hablar.exito': [
        P('decir', 'jugador', { texto: '@opcion' }),
        P('gesto', 'a', { gesto: 'alegria' }),
        P('emocion', 'a', { icono: 'nota' }),
        P('desaparecer', 'b', { efecto: 'irse', junto: true }),
      ],
      'hablar.fallo': [
        P('decir', 'jugador', { texto: '@opcion' }),
        P('gesto', 'a', { gesto: 'amenaza', a: 'jugador' }),
        P('emocion', 'a', { icono: 'ira' }),
      ],
      hablar: [
        P('decir', 'jugador', { texto: '@opcion' }),
        P('gesto', 'a', { gesto: 'hablar' }),
        P('emocion', 'a', { icono: 'bocadillo' }),
      ],
      'percibir.exito': [
        P('mover', 'jugador', { a: 'frente', dist: 26 }),
        P('objeto', 'o', { tipo: 'hatillo', en: 'delante', brilla: true }),
        P('efecto', null, { tipo: 'destello', en: 'o' }),
        P('emocion', 'jugador', { icono: 'estrella' }),
      ],
      'percibir.fallo': [
        P('niebla', null, { fuerza: 0.5, junto: true }),
        P('mover', 'jugador', { a: 'frente', dist: 20 }),
        P('mirar', 'jugador', { a: 'izquierda' }),
        P('emocion', 'jugador', { icono: 'interrogacion' }),
        P('mirar', 'jugador', { a: 'derecha' }),
      ],
      'esconderse.exito': [
        P('gesto', 'jugador', { gesto: 'agacharse' }),
        P('esperar', null, { seg: 0.4 }),
        P('emocion', 'a', { icono: 'interrogacion' }),
        ...seVanTodos,
      ],
      'esconderse.fallo': [
        P('gesto', 'jugador', { gesto: 'agacharse' }),
        P('mover', 'a', { a: 'jugador', parar: 12, vel: 'correr' }),
        P('gesto', 'a', { gesto: 'amenaza', a: 'jugador' }),
        P('sacudida', null, { fuerza: 1.5 }),
        P('emocion', 'jugador', { icono: 'gota' }),
        ...seVanTodos,
      ],
      'agarrar.exito': [
        P('gesto', 'jugador', { gesto: 'mano', a: 'a' }),
        P('gesto', 'a', { gesto: 'susto', a: 'jugador' }),
        P('emocion', 'a', { icono: 'exclamacion' }),
        P('desaparecer', 'a', { efecto: 'huir' }),
      ],
      'agarrar.fallo': [
        P('gesto', 'jugador', { gesto: 'mano', a: 'a' }),
        P('efecto', null, { tipo: 'monedas', en: 'jugador', a: 'a' }),
        P('desaparecer', 'a', { efecto: 'huir' }),
        P('emocion', 'jugador', { icono: 'gota' }),
      ],
      'resistir.exito': [
        P('gesto', 'jugador', { gesto: 'temblar', dur: 0.9 }),
        P('clima', null, { tipo: '@clima', fuerza: 0.3 }),
        P('emocion', 'jugador', { icono: 'estrella' }),
      ],
      'resistir.fallo': [
        P('gesto', 'jugador', { gesto: 'temblar', dur: 0.9 }),
        P('gesto', 'jugador', { gesto: 'sentado' }),
        P('emocion', 'jugador', { icono: 'gota' }),
        P('gesto', 'jugador', { gesto: 'levantar' }),
      ],
      ayudar: [
        P('mover', 'jugador', { a: 'a', parar: 12 }),
        P('gesto', 'jugador', { gesto: 'agacharse' }),
        P('efecto', null, { tipo: 'luz', en: 'a' }),
        P('gesto', 'a', { gesto: 'levantar', junto: true }),
        P('emocion', 'a', { icono: 'corazon' }),
        P('volver', 'jugador'),
      ],
      'ayudar.fallo': [
        P('mover', 'jugador', { a: 'a', parar: 12 }),
        P('gesto', 'jugador', { gesto: 'agacharse' }),
        P('efecto', null, { tipo: 'polvo', en: 'a' }),
        P('emocion', 'jugador', { icono: 'gota' }),
        P('emocion', 'a', { icono: 'corazon' }),
        P('volver', 'jugador'),
      ],
      robar: [
        P('mover', 'jugador', { a: 'a', parar: 8 }),
        P('gesto', 'jugador', { gesto: 'mano', a: 'a' }),
        P('efecto', null, { tipo: 'monedas', en: 'a', a: 'jugador' }),
        P('emocion', 'jugador', { icono: 'moneda' }),
        P('mover', 'jugador', { alejarse: 30, de: 'a' }),
      ],
      recoger: [
        P('objeto', 'o', { tipo: 'hatillo', en: 'frente', dist: 18, brilla: true }),
        P('mover', 'jugador', { a: 'o', parar: 3 }),
        P('gesto', 'jugador', { gesto: 'agacharse' }),
        P('recoger', 'jugador', { objeto: 'o' }),
        P('emocion', 'jugador', { icono: 'estrella' }),
      ],
      seguir: [
        P('mover', 'a', { alejarse: 30, de: 'jugador', junto: true }),
        P('mover', 'jugador', { a: 'a', parar: 18 }),
        P('emocion', 'jugador', { icono: 'interrogacion' }),
      ],
      magia: [
        P('gesto', 'jugador', { gesto: 'reverencia' }),
        P('efecto', null, { tipo: 'luz', en: 'jugador', n: 2 }),
        P('luz', null, { rgb: [160, 255, 210], fuerza: 0.3 }),
        P('emocion', 'jugador', { icono: 'destello', junto: true }),
        P('emocion', 'a', { icono: 'nota' }),
      ],
      ignorar: [
        P('mirar', 'jugador', { a: 'lejos' }),
        P('mover', 'jugador', { alejarse: 22, de: 'a' }),
        P('emocion', 'a', { icono: 'interrogacion', junto: true }),
        ...seVanTodos,
      ],
      aceptar: [
        P('gesto', 'jugador', { gesto: 'hablar' }),
        P('emocion', 'a', { icono: 'nota', junto: true }),
        P('gesto', 'a', { gesto: 'alegria' }),
      ],
      exito: [
        P('efecto', null, { tipo: 'destello', en: 'jugador' }),
        P('emocion', 'jugador', { icono: 'estrella' }),
      ],
      fallo: [
        P('efecto', null, { tipo: 'polvo', en: 'jugador' }),
        P('sacudida', null, { fuerza: 1 }),
        P('emocion', 'jugador', { icono: 'gota' }),
      ],
      neutro: [
        P('emocion', 'jugador', { icono: 'bocadillo' }),
      ],
    },
    // Lo sobrenatural no persigue ni pelea: se desvanece
    sobrenatural: {
      'huir.exito': [
        P('mirar', 'jugador', { a: 'lejos' }),
        P('mover', 'jugador', { alejarse: 56, de: 'a', vel: 'correr', junto: true }),
        P('desaparecer', 'a', { efecto: 'niebla' }),
        P('niebla', null, { fuerza: 0 }),
      ],
      'huir.fallo': [
        P('mover', 'jugador', { alejarse: 26, de: 'a', vel: 'correr', junto: true }),
        P('niebla', null, { fuerza: 0.85 }),
        P('gesto', 'jugador', { gesto: 'dormir' }),
        P('desaparecer', 'a', { efecto: 'niebla' }),
        P('esperar', null, { seg: 0.5 }),
        P('gesto', 'jugador', { gesto: 'levantar' }),
      ],
      hablar: [
        P('decir', 'jugador', { texto: '@opcion' }),
        P('gesto', 'a', { gesto: 'flotar' }),
        P('decir', 'a', { texto: '@resultado' }),
        P('desaparecer', 'a', { efecto: 'niebla' }),
      ],
      ignorar: [
        P('mirar', 'jugador', { a: 'lejos' }),
        P('mover', 'jugador', { alejarse: 22, de: 'a' }),
        P('desaparecer', 'a', { efecto: 'niebla' }),
      ],
      magia: [
        P('gesto', 'jugador', { gesto: 'reverencia' }),
        P('efecto', null, { tipo: 'luz', en: 'a', n: 2 }),
        P('gesto', 'a', { gesto: 'reverencia' }),
        P('efecto', null, { tipo: 'corazones', en: 'a' }),
        P('desaparecer', 'a', { efecto: 'luz' }),
      ],
      aceptar: [
        P('gesto', 'jugador', { gesto: 'reverencia' }),
        P('efecto', null, { tipo: 'luz', en: 'a' }),
        P('desaparecer', 'a', { efecto: 'luz' }),
      ],
    },
    // De noche, tras el susto, uno se vuelve a tumbar (lo hace la salida)
    noche: {},
    guerra: {
      'luchar.exito': [
        P('mover', 'jugador', { a: 'b', parar: 12, vel: 'correr' }),
        P('gesto', 'jugador', { gesto: 'forcejeo', a: 'b', dur: 0.7, junto: true }),
        P('gesto', 'b', { gesto: 'forcejeo', a: 'jugador', dur: 0.7 }),
        P('efecto', null, { tipo: 'chispas', en: 'b' }),
        P('sacudida', null, { fuerza: 2 }),
        P('desaparecer', 'b', { efecto: 'huir' }),
        P('emocion', 'a', { icono: 'nota' }),
        P('desaparecer', 'a', { efecto: 'irse' }),
        P('volver', 'jugador'),
      ],
      'luchar.fallo': [
        P('mover', 'jugador', { a: 'centro', parar: 4, vel: 'correr' }),
        P('gesto', 'b', { gesto: 'golpe', a: 'jugador' }),
        P('sacudida', null, { fuerza: 2.5 }),
        P('gesto', 'jugador', { gesto: 'caida', a: 'b' }),
        P('emocion', 'jugador', { icono: 'estrella' }),
        P('desaparecer', 'a', { efecto: 'irse', junto: true }),
        P('desaparecer', 'b', { efecto: 'irse' }),
        P('gesto', 'jugador', { gesto: 'levantar' }),
        P('volver', 'jugador'),
      ],
      'hablar.exito': [
        P('mover', 'jugador', { a: 'centro', parar: 2 }),
        P('decir', 'jugador', { texto: '¡Basta! ¡Bajad las armas!' }),
        P('gesto', 'a', { gesto: 'retroceso', a: 'b', junto: true }),
        P('gesto', 'b', { gesto: 'retroceso', a: 'a' }),
        P('emocion', 'a', { icono: 'nota', junto: true }),
        P('emocion', 'b', { icono: 'nota' }),
        P('desaparecer', 'a', { efecto: 'irse', junto: true }),
        P('desaparecer', 'b', { efecto: 'irse' }),
        P('volver', 'jugador'),
      ],
      'hablar.fallo': [
        P('mover', 'jugador', { a: 'centro', parar: 2 }),
        P('decir', 'jugador', { texto: '¡Basta!' }),
        P('gesto', 'a', { gesto: 'golpe', a: 'b', junto: true }),
        P('gesto', 'jugador', { gesto: 'retroceso', a: 'a' }),
        P('efecto', null, { tipo: 'chispas', en: 'centro' }),
        P('emocion', 'jugador', { icono: 'gota' }),
        P('desaparecer', 'a', { efecto: 'irse', junto: true }),
        P('desaparecer', 'b', { efecto: 'irse' }),
        P('volver', 'jugador'),
      ],
    },
  };

  /* SECUELAS: huellas que se quedan en el suelo (mismas claves que RESULTADOS). */
  const SECUELAS = {
    comun: {
      'luchar.exito': [P('huella', null, { tipo: 'rastro', en: 'a' })],
      'luchar.fallo': [P('huella', null, { tipo: 'mancha', en: 'jugador', dx: 6 })],
      'huir.exito': [P('huella', null, { tipo: 'rastro', en: 'jugador' })],
      'huir.fallo': [P('huella', null, { tipo: 'rastro', en: 'jugador' }), P('huella', null, { tipo: 'mancha', en: 'jugador', dx: -5 })],
      fuego: [P('huella', null, { tipo: 'ceniza', en: 'delante' })],
      comida: [P('huella', null, { tipo: 'rastro', en: 'a' })],
      robar: [P('huella', null, { tipo: 'rastro', en: 'jugador' })],
    },
    noche: {
      '*': [P('huella', null, { tipo: 'ceniza', en: 'jugador', dx: -14, dy: 4 })],
    },
    guerra: {
      '*': [P('huella', null, { tipo: 'lanzaRota', en: 'centro' }), P('huella', null, { tipo: 'rastro', en: 'centro', dx: 10 })],
    },
  };

  /* -------------------------------------------------------------------
   * GUIONES A MANO de los eventos más importantes.
   * ------------------------------------------------------------------- */
  const GUIONES = {
    /* 1. El oso hostil */
    osoHostil: {
      elenco: { a: 'oso' },
      entrada: [
        P('camara', null, { a: 'jugador' }),
        P('efecto', null, { tipo: 'hojas', en: 'arboles', n: 2 }),
        P('aparecer', 'a', { en: 'arboles', dist: 76, efecto: 'arboles' }),
        P('sacudida', null, { fuerza: 0.8, junto: true }),
        P('mover', 'a', { a: 'jugador', parar: 30, vel: 44 }),
        P('gesto', 'a', { gesto: 'rugir', dur: 1 }),
        P('decir', 'a', { texto: '¡GRRROOAAR!', junto: true }),
        P('sacudida', null, { fuerza: 1.8 }),
        P('emocion', 'jugador', { icono: 'exclamacion' }),
      ],
      resultados: {
        '0.exito': [
          P('gesto', 'jugador', { gesto: 'amenaza', a: 'a' }),
          P('decir', 'jugador', { texto: '¡Fuera de aquí!' }),
          P('gesto', 'a', { gesto: 'rugir', dur: 0.6 }),
          P('gesto', 'a', { gesto: 'retroceso', a: 'jugador' }),
          P('emocion', 'a', { icono: 'gota' }),
          P('desaparecer', 'a', { efecto: 'arboles' }),
        ],
        '0.fallo': [
          P('gesto', 'a', { gesto: 'golpe', a: 'jugador' }),
          P('sacudida', null, { fuerza: 3 }),
          P('gesto', 'jugador', { gesto: 'caida', a: 'a' }),
          P('efecto', null, { tipo: 'polvo', en: 'jugador' }),
          P('emocion', 'jugador', { icono: 'estrella' }),
          P('desaparecer', 'a', { efecto: 'arboles' }),
          P('gesto', 'jugador', { gesto: 'levantar' }),
        ],
        '1.exito': [
          P('mirar', 'jugador', { a: 'lejos' }),
          P('mover', 'jugador', { alejarse: 60, de: 'a', vel: 'correr', junto: true }),
          P('persigue', 'a', { a: 'jugador', dist: 30, vel: 'correr' }),
          P('gesto', 'a', { gesto: 'rugir', dur: 0.5 }),
          P('emocion', 'a', { icono: 'interrogacion' }),
          P('desaparecer', 'a', { efecto: 'arboles' }),
        ],
        '4': [
          P('decir', 'jugador', { texto: 'Grrr… ¿amigos?' }),
          P('gesto', 'a', { gesto: 'sentado' }),
          P('objeto', 'o', { tipo: 'colmena', en: 'centro', cae: true }),
          P('efecto', null, { tipo: 'corazones', en: 'a' }),
          P('emocion', 'a', { icono: 'nota' }),
        ],
      },
      secuelas: {
        '0.fallo': [P('huella', null, { tipo: 'zarpazo', en: 'jugador', dx: 8 })],
        '1.fallo': [P('huella', null, { tipo: 'zarpazo', en: 'jugador', dx: -8 }), P('huella', null, { tipo: 'rastro', en: 'jugador' })],
        '1.exito': [P('huella', null, { tipo: 'rastro', en: 'jugador' })],
      },
    },

    /* 2. La ladrona (Grisela) */
    ladrona: {
      elenco: { a: '@actor', g: 'pj:petra' },
      entrada: [
        P('camara', null, { a: 'jugador' }),
        P('aparecer', 'a', { en: 'detras', dist: 26, efecto: 'camino' }),
        P('mover', 'a', { a: 'frente', dist: 12, vel: 'correr' }),
        P('efecto', null, { tipo: 'monedas', en: 'jugador', a: 'a' }),
        P('emocion', 'jugador', { icono: 'exclamacion', junto: true }),
        P('mover', 'a', { a: 'frente', dist: 52, vel: 'correr' }),
        P('mirar', 'a', { a: 'jugador' }),
        P('decir', 'a', { texto: '¿Buscabas algo?' }),
      ],
      resultados: {
        '0.exito': [
          P('mover', 'jugador', { a: 'a', parar: 9, vel: 'correr' }),
          P('gesto', 'jugador', { gesto: 'forcejeo', a: 'a', dur: 0.7, junto: true }),
          P('gesto', 'a', { gesto: 'forcejeo', a: 'jugador', dur: 0.7 }),
          P('efecto', null, { tipo: 'monedas', en: 'a', a: 'jugador' }),
          P('decir', 'a', { texto: 'Tienes buenas piernas…' }),
          P('desaparecer', 'a', { efecto: 'huir' }),
          P('volver', 'jugador'),
        ],
        '0.fallo': [
          P('desaparecer', 'a', { efecto: 'huir', junto: true }),
          P('mover', 'jugador', { a: 'a', parar: 24, vel: 'correr' }),
          P('emocion', 'jugador', { icono: 'gota' }),
          P('volver', 'jugador'),
        ],
        '1': [
          P('emocion', 'jugador', { icono: 'gota' }),
          P('gesto', 'a', { gesto: 'reverencia' }),
          P('desaparecer', 'a', { efecto: 'irse' }),
        ],
        '3.exito': [
          P('decir', 'jugador', { texto: '¡Al ladrón!' }),
          P('aparecer', 'g', { en: 'detras', dist: 70, efecto: 'camino' }),
          P('mover', 'g', { a: 'a', parar: 9, vel: 'correr' }),
          P('gesto', 'g', { gesto: 'mano', a: 'a' }),
          P('gesto', 'a', { gesto: 'temblar', dur: 0.6 }),
          P('efecto', null, { tipo: 'monedas', en: 'a', a: 'jugador' }),
          P('desaparecer', 'a', { efecto: 'irse', junto: true }),
          P('desaparecer', 'g', { efecto: 'irse' }),
        ],
        '3.fallo': [
          P('decir', 'jugador', { texto: '¡Al ladrón!' }),
          P('desaparecer', 'a', { efecto: 'huir' }),
          P('aparecer', 'g', { en: 'detras', dist: 60, efecto: 'camino' }),
          P('mover', 'g', { a: 'jugador', parar: 18, vel: 'correr' }),
          P('emocion', 'g', { icono: 'interrogacion' }),
          P('desaparecer', 'g', { efecto: 'irse' }),
        ],
      },
    },

    /* 3. El mercader (Bartolo) con su carro */
    mercader: {
      elenco: { a: '@actor' },
      entrada: [
        P('camara', null, { a: 'jugador' }),
        P('aparecer', 'a', { en: 'camino', dist: 84 }),
        P('objeto', 'o', { tipo: 'carro', en: 'a', dx: 14, sigue: 'a', junto: true }),
        P('mover', 'a', { a: 'jugador', parar: 30, vel: 40 }),
        P('gesto', 'a', { gesto: 'reverencia' }),
        P('decir', 'a', { texto: '@frase' }),
        P('emocion', 'jugador', { icono: 'nota' }),
      ],
      resultados: {
        '0': [
          P('mover', 'jugador', { a: 'a', parar: 14 }),
          P('efecto', null, { tipo: 'monedas', en: 'jugador', a: 'a' }),
          P('gesto', 'a', { gesto: 'entrega', a: 'jugador' }),
          P('objeto', 'pan', { tipo: 'pan', en: 'a', cae: true }),
          P('recoger', 'jugador', { objeto: 'pan' }),
          P('emocion', 'a', { icono: 'moneda' }),
          P('volver', 'jugador'),
        ],
        '2': [
          P('decir', 'jugador', { texto: '¿Me fías?' }),
          P('gesto', 'a', { gesto: 'temblar', dur: 0.5 }),
          P('decir', 'a', { texto: 'Hmm… por esta vez.' }),
          P('gesto', 'a', { gesto: 'entrega', a: 'jugador' }),
        ],
        '3': [
          P('gesto', 'jugador', { gesto: 'reverencia' }),
          P('decir', 'a', { texto: '¡Buen camino!' }),
        ],
      },
    },

    /* 4. El fantasma */
    fantasma: {
      elenco: { a: 'fantasma' },
      entrada: [
        P('niebla', null, { fuerza: 0.6, junto: true }),
        P('oscuridad', null, { fuerza: 0.2, junto: true }),
        P('luz', null, { rgb: [150, 170, 255], fuerza: 0.2, junto: true }),
        P('camara', null, { a: 'jugador', zoom: 1.15 }),
        P('aparecer', 'a', { en: 'frente', dist: 52, efecto: 'niebla' }),
        P('gesto', 'a', { gesto: 'flotar', junto: true }),
        P('mover', 'a', { a: 'jugador', parar: 30, vel: 14 }),
        P('emocion', 'jugador', { icono: 'gota' }),
      ],
      resultados: {
        '0': [
          P('decir', 'jugador', { texto: '¿Quién eres?' }),
          P('decir', 'a', { texto: 'Fui como tú, hace mucho…' }),
          P('desaparecer', 'a', { efecto: 'niebla' }),
          P('niebla', null, { fuerza: 0 }),
        ],
        '2': [
          P('efecto', null, { tipo: 'plumas', en: 'a', n: 2 }),
          P('desaparecer', 'a', { efecto: 'niebla' }),
          P('objeto', 'o', { tipo: 'piedra', en: 'frente', dist: 34 }),
          P('mover', 'jugador', { a: 'o', parar: 8 }),
          P('emocion', 'jugador', { icono: 'destello' }),
        ],
        '3': [
          P('gesto', 'jugador', { gesto: 'reverencia' }),
          P('efecto', null, { tipo: 'raices', en: 'jugador' }),
          P('gesto', 'a', { gesto: 'reverencia' }),
          P('efecto', null, { tipo: 'corazones', en: 'a' }),
          P('desaparecer', 'a', { efecto: 'luz' }),
        ],
      },
      secuelas: { '2': [P('huella', null, { tipo: 'plumas', en: 'frente', dist: 34 })] },
    },

    /* 5. Bandidos en la noche */
    nocheBandidos: {
      elenco: { a: 'bandido', b: 'bandida', c: 'bandido' },
      entrada: [
        P('oscuridad', null, { fuerza: 0.5, junto: true }),
        P('gesto', 'jugador', { gesto: 'dormir', junto: true }),
        P('objeto', 'hoguera', { tipo: 'farol', en: 'jugador', dx: -14, dy: 4, junto: true }),
        P('esperar', null, { seg: 0.4 }),
        P('aparecer', 'a', { en: 'frente', dist: 64, efecto: 'oscuridad' }),
        P('aparecer', 'b', { en: 'detras', dist: 56, efecto: 'oscuridad', junto: true }),
        P('aparecer', 'c', { en: 'frente', dist: 60, lado: 30, efecto: 'oscuridad', junto: true }),
        P('mover', 'b', { a: 'jugador', parar: 26, junto: true }),
        P('mover', 'c', { a: 'jugador', parar: 28, lado: 12, junto: true }),
        P('mover', 'a', { a: 'jugador', parar: 24, vel: 36 }),
        P('gesto', 'jugador', { gesto: 'levantar' }),
        P('emocion', 'jugador', { icono: 'exclamacion' }),
        P('decir', 'a', { texto: '«Quieto. Solo queremos lo que llevas»' }),
      ],
      resultados: {
        '0.exito': [
          P('gesto', 'jugador', { gesto: 'golpe', a: 'a' }),
          P('efecto', null, { tipo: 'chispas', en: 'a' }),
          P('sacudida', null, { fuerza: 2 }),
          P('gesto', 'a', { gesto: 'caida', a: 'jugador' }),
          P('emocion', 'b', { icono: 'exclamacion', junto: true }),
          P('desaparecer', 'b', { efecto: 'huir', junto: true }),
          P('desaparecer', 'c', { efecto: 'huir' }),
          P('gesto', 'a', { gesto: 'levantar' }),
          P('desaparecer', 'a', { efecto: 'huir' }),
        ],
        '0.fallo': [
          P('gesto', 'jugador', { gesto: 'forcejeo', a: 'a', dur: 0.7, junto: true }),
          P('gesto', 'a', { gesto: 'forcejeo', a: 'jugador', dur: 0.7, junto: true }),
          P('mover', 'b', { a: 'jugador', parar: 10, vel: 'correr' }),
          P('sacudida', null, { fuerza: 2.5 }),
          P('gesto', 'jugador', { gesto: 'caida', a: 'b' }),
          P('efecto', null, { tipo: 'monedas', en: 'jugador', a: 'a' }),
          P('emocion', 'jugador', { icono: 'estrella' }),
          ...seVanTodos,
        ],
        '1.exito': [
          P('gesto', 'jugador', { gesto: 'agacharse' }),
          P('mover', 'jugador', { alejarse: 42, de: 'a', vel: 38 }),
          P('emocion', 'a', { icono: 'interrogacion', junto: true }),
          P('emocion', 'b', { icono: 'interrogacion' }),
          ...seVanTodos,
          P('volver', 'jugador'),
        ],
        '2': [
          P('gesto', 'jugador', { gesto: 'entrega', a: 'a' }),
          P('efecto', null, { tipo: 'monedas', en: 'jugador', a: 'a' }),
          P('decir', 'b', { texto: '¡Ja, ja! Buenas noches.' }),
          P('emocion', 'jugador', { icono: 'gota' }),
          ...seVanTodos,
        ],
      },
    },

    /* 6. Escaramuza en el bosque (guerra) */
    escaramuzaBosque: {
      elenco: { a: 'soldadoPueblo', b: 'soldadoOasis', c: 'soldadoPueblo', d: 'soldadoOasis' },
      entrada: [
        P('camara', null, { a: 'delante', zoom: 1.08 }),
        P('aparecer', 'a', { en: 'izquierda', dist: 90, dy: -24, efecto: 'arboles' }),
        P('aparecer', 'c', { en: 'izquierda', dist: 104, dy: -6, efecto: 'arboles', junto: true }),
        P('aparecer', 'b', { en: 'derecha', dist: 90, dy: -24, efecto: 'arboles', junto: true }),
        P('aparecer', 'd', { en: 'derecha', dist: 104, dy: -6, efecto: 'arboles', junto: true }),
        P('mover', 'c', { a: 'delante', parar: 22, dx: -20, dy: -6, vel: 'correr', junto: true }),
        P('mover', 'd', { a: 'delante', parar: 22, dx: 20, dy: -6, vel: 'correr', junto: true }),
        P('mover', 'a', { a: 'delante', parar: 8, dx: -2, dy: -24, vel: 'correr', junto: true }),
        P('mover', 'b', { a: 'delante', parar: 8, dx: 2, dy: -24, vel: 'correr' }),
        P('decir', 'a', { texto: '¡Por Robledo!', junto: true }),
        P('decir', 'b', { texto: '¡Por Qasira!' }),
        P('gesto', 'a', { gesto: 'forcejeo', a: 'b', dur: 1.1, junto: true }),
        P('gesto', 'b', { gesto: 'forcejeo', a: 'a', dur: 1.1, junto: true }),
        P('efecto', null, { tipo: 'chispas', en: 'centro', n: 2 }),
        P('sacudida', null, { fuerza: 1.4 }),
        P('emocion', 'jugador', { icono: 'exclamacion' }),
      ],
      resultados: {
        '0.exito': [
          P('mover', 'jugador', { a: 'b', parar: 12, vel: 'correr' }),
          P('gesto', 'jugador', { gesto: 'golpe', a: 'b' }),
          P('efecto', null, { tipo: 'chispas', en: 'b' }),
          P('desaparecer', 'b', { efecto: 'huir', junto: true }),
          P('desaparecer', 'd', { efecto: 'huir' }),
          P('decir', 'a', { texto: '¡Gracias, forastero!' }),
          P('desaparecer', 'a', { efecto: 'irse', junto: true }),
          P('desaparecer', 'c', { efecto: 'irse' }),
          P('volver', 'jugador'),
        ],
        '1.exito': [
          P('mover', 'jugador', { a: 'a', parar: 12, vel: 'correr' }),
          P('gesto', 'jugador', { gesto: 'golpe', a: 'a' }),
          P('efecto', null, { tipo: 'chispas', en: 'a' }),
          P('desaparecer', 'a', { efecto: 'huir', junto: true }),
          P('desaparecer', 'c', { efecto: 'huir' }),
          P('decir', 'b', { texto: '¡Que el agua te guíe!' }),
          P('desaparecer', 'b', { efecto: 'irse', junto: true }),
          P('desaparecer', 'd', { efecto: 'irse' }),
          P('volver', 'jugador'),
        ],
        '0.fallo': [
          P('mover', 'jugador', { a: 'centro', parar: 4, vel: 'correr' }),
          P('gesto', 'b', { gesto: 'golpe', a: 'jugador' }),
          P('sacudida', null, { fuerza: 2.4 }),
          P('gesto', 'jugador', { gesto: 'caida', a: 'b' }),
          P('emocion', 'jugador', { icono: 'estrella' }),
          P('desaparecer', 'a', { efecto: 'irse', junto: true }), P('desaparecer', 'c', { efecto: 'irse', junto: true }),
          P('desaparecer', 'b', { efecto: 'irse', junto: true }), P('desaparecer', 'd', { efecto: 'irse' }),
          P('gesto', 'jugador', { gesto: 'levantar' }),
          P('volver', 'jugador'),
        ],
        '2.exito': [
          P('mover', 'jugador', { a: 'centro', parar: 1 }),
          P('decir', 'jugador', { texto: '¡Basta! ¡Bajad las armas!' }),
          P('gesto', 'a', { gesto: 'retroceso', a: 'b', junto: true }),
          P('gesto', 'b', { gesto: 'retroceso', a: 'a' }),
          P('emocion', 'a', { icono: 'nota', junto: true }), P('emocion', 'b', { icono: 'nota' }),
          P('desaparecer', 'a', { efecto: 'irse', junto: true }), P('desaparecer', 'c', { efecto: 'irse', junto: true }),
          P('desaparecer', 'b', { efecto: 'irse', junto: true }), P('desaparecer', 'd', { efecto: 'irse' }),
          P('volver', 'jugador'),
        ],
      },
      secuelas: {
        '*': [P('huella', null, { tipo: 'lanzaRota', en: 'centro', dx: -6 }), P('huella', null, { tipo: 'rastro', en: 'centro', dx: 12 })],
      },
    },

    /* 7. Emboscada en el camino */
    emboscadaCamino: {
      elenco: { a: 'bandido', b: 'bandida', c: 'bandido' },
      entrada: [
        P('camara', null, { a: 'jugador' }),
        P('objeto', 'o', { tipo: 'tronco', en: 'frente', dist: 30, cae: true }),
        P('efecto', null, { tipo: 'polvo', en: 'o' }),
        P('sacudida', null, { fuerza: 1.2 }),
        P('aparecer', 'a', { en: 'frente', dist: 62, efecto: 'arboles' }),
        P('aparecer', 'b', { en: 'frente', dist: 56, lado: -26, efecto: 'arboles', junto: true }),
        P('aparecer', 'c', { en: 'frente', dist: 56, lado: 26, efecto: 'arboles', junto: true }),
        P('mover', 'a', { a: 'o', parar: 10 }),
        P('gesto', 'a', { gesto: 'amenaza', a: 'jugador' }),
        P('decir', 'a', { texto: '¡Alto! ¿Quién va?' }),
      ],
      resultados: {
        '1': [
          P('mover', 'jugador', { a: 'o', parar: 8 }),
          P('gesto', 'jugador', { gesto: 'entrega', a: 'a' }),
          P('efecto', null, { tipo: 'monedas', en: 'jugador', a: 'a' }),
          P('mover', 'o', { a: 'o', dx: 0, dy: -18 }),
          P('gesto', 'a', { gesto: 'reverencia' }),
          ...seVanTodos,
          P('volver', 'jugador'),
        ],
      },
      secuelas: { '*': [P('huella', null, { tipo: 'tronco', en: 'o' })] },
    },

    /* 8. Ventisca en la cumbre */
    ventiscaMontana: {
      elenco: {},
      entrada: [
        P('camara', null, { a: 'jugador', zoom: 1.1 }),
        P('clima', null, { tipo: 'nieve', fuerza: 1 }),
        P('niebla', null, { fuerza: 0.55, rgb: [235, 242, 250], junto: true }),
        P('sacudida', null, { fuerza: 0.8 }),
        P('gesto', 'jugador', { gesto: 'temblar', dur: 1.1 }),
        P('emocion', 'jugador', { icono: 'gota' }),
      ],
      resultados: {
        '0': [
          P('mover', 'jugador', { a: 'frente', dist: 24 }),
          P('gesto', 'jugador', { gesto: 'sentado' }),
          P('clima', null, { tipo: 'nieve', fuerza: 0.6 }),
          P('esperar', null, { seg: 0.6 }),
          P('clima', null, { tipo: 'nieve', fuerza: 0.15 }),
          P('niebla', null, { fuerza: 0 }),
          P('gesto', 'jugador', { gesto: 'levantar' }),
          P('emocion', 'jugador', { icono: 'nota' }),
        ],
        '1.exito': [
          P('mover', 'jugador', { a: 'frente', dist: 40, vel: 32 }),
          P('clima', null, { tipo: 'nieve', fuerza: 0.3 }),
          P('niebla', null, { fuerza: 0 }),
          P('efecto', null, { tipo: 'luz', en: 'jugador' }),
          P('emocion', 'jugador', { icono: 'estrella' }),
        ],
        '1.fallo': [
          P('mover', 'jugador', { a: 'frente', dist: 26, vel: 30 }),
          P('gesto', 'jugador', { gesto: 'caida', a: 'frente' }),
          P('efecto', null, { tipo: 'nieve', en: 'jugador', n: 2 }),
          P('sacudida', null, { fuerza: 1.6 }),
          P('emocion', 'jugador', { icono: 'gota' }),
          P('gesto', 'jugador', { gesto: 'levantar' }),
        ],
      },
      secuelas: { '*': [P('huella', null, { tipo: 'rastro', en: 'jugador' })] },
    },

    /* 9. Justicia: arresto (también interrogatorio, venganza y chantaje) */
    'justicia.arresto': {
      elenco: { a: '@actor', b: 'guardia' },
      entrada: [
        P('camara', null, { a: 'jugador' }),
        P('aparecer', 'a', { en: 'frente', dist: 78 }),
        P('aparecer', 'b', { en: 'frente', dist: 92, lado: 16, efecto: 'camino', junto: true }),
        P('mover', 'b', { a: 'jugador', parar: 22, lado: 14, vel: 'correr', junto: true }),
        P('mover', 'a', { a: 'jugador', parar: 18, vel: 'correr' }),
        P('gesto', 'a', { gesto: 'mano', a: 'jugador' }),
        P('emocion', 'jugador', { icono: 'gota', junto: true }),
        P('decir', 'a', { texto: '@frase' }),
      ],
      resultados: {
        carcel: [
          P('mover', 'b', { a: 'jugador', parar: 7, vel: 'correr' }),
          P('gesto', 'b', { gesto: 'mano', a: 'jugador', junto: true }),
          P('gesto', 'jugador', { gesto: 'temblar', dur: 0.6 }),
          P('emocion', 'jugador', { icono: 'lagrima' }),
          P('mover', 'jugador', { alejarse: 60, de: 'a', vel: 36, junto: true }),
          P('persigue', 'b', { a: 'jugador', dist: 60, vel: 36, junto: true }),
          P('oscuridad', null, { fuerza: 0.6 }),
          P('esperar', null, { seg: 0.6 }),
        ],
        ejecucion: [
          P('oscuridad', null, { fuerza: 0.55, junto: true }),
          P('luz', null, { rgb: [150, 160, 200], fuerza: 0.25, junto: true }),
          P('camara', null, { a: 'jugador', zoom: 1.3 }),
          P('decir', 'a', { texto: '¡DONG…!' }),
          P('gesto', 'jugador', { gesto: 'arrodillarse' }),
          P('emocion', 'jugador', { icono: 'lagrima' }),
          P('esperar', null, { seg: 0.6 }),
          P('oscuridad', null, { fuerza: 1 }),
          P('esperar', null, { seg: 0.8 }),
        ],
        huir: [
          P('mirar', 'jugador', { a: 'lejos' }),
          P('mover', 'jugador', { alejarse: 64, de: 'a', vel: 'correr', junto: true }),
          P('persigue', 'a', { a: 'jugador', dist: 30, vel: 'correr', junto: true }),
          P('persigue', 'b', { a: 'jugador', dist: 24, vel: 'correr' }),
          P('decir', 'a', { texto: '¡Detente!' }),
          P('emocion', 'a', { icono: 'ira' }),
        ],
        exito: [
          P('gesto', 'a', { gesto: 'hablar' }),
          P('emocion', 'a', { icono: 'interrogacion' }),
          P('desaparecer', 'b', { efecto: 'irse', junto: true }),
          P('desaparecer', 'a', { efecto: 'irse' }),
        ],
        fallo: [
          P('gesto', 'a', { gesto: 'amenaza', a: 'jugador' }),
          P('emocion', 'a', { icono: 'ira' }),
        ],
        neutro: [
          P('gesto', 'a', { gesto: 'hablar' }),
          P('desaparecer', 'b', { efecto: 'irse', junto: true }),
          P('desaparecer', 'a', { efecto: 'irse' }),
        ],
      },
      secuelas: { huir: [P('huella', null, { tipo: 'rastro', en: 'jugador' })] },
    },

    /* 10. Revelación: el exiliado */
    revelacionExiliado: {
      elenco: { a: 'mensajero' },
      entrada: [
        P('camara', null, { a: 'jugador' }),
        P('aparecer', 'a', { en: 'camino', dist: 82 }),
        P('objeto', 'est', { tipo: 'estandarte', en: 'a', sigue: 'a', junto: true }),
        P('mover', 'a', { a: 'jugador', parar: 30, vel: 'correr' }),
        P('gesto', 'a', { gesto: 'susto', a: 'jugador' }),
        P('emocion', 'a', { icono: 'exclamacion' }),
        P('decir', 'a', { texto: '«Tú… Te desterraron hace tres inviernos»' }),
        P('oscuridad', null, { fuerza: 0.35, junto: true }),
        P('luz', null, { rgb: [255, 200, 140], fuerza: 0.3, junto: true }),
        P('camara', null, { a: 'jugador', zoom: 1.25 }),
        P('efecto', null, { tipo: 'luz', en: 'jugador' }),
        P('emocion', 'jugador', { icono: 'destello' }),
      ],
      resultados: {
        '0': [
          P('gesto', 'jugador', { gesto: 'reverencia' }),
          P('decir', 'jugador', { texto: 'Sí. Fui yo.' }),
          P('gesto', 'a', { gesto: 'retroceso', a: 'jugador' }),
          P('desaparecer', 'a', { efecto: 'irse' }),
        ],
        '1': [
          P('decir', 'jugador', { texto: '¡Te equivocas de persona!' }),
          P('emocion', 'a', { icono: 'ira' }),
          P('desaparecer', 'a', { efecto: 'irse' }),
        ],
      },
    },

    /* 11. Revelación: el vínculo con el bosque */
    revelacionVinculo: {
      elenco: { a: 'espirituBosque' },
      entrada: [
        P('oscuridad', null, { fuerza: 0.3, junto: true }),
        P('luz', null, { rgb: [120, 240, 190], fuerza: 0.35, junto: true }),
        P('camara', null, { a: 'jugador', zoom: 1.28 }),
        P('efecto', null, { tipo: 'raices', en: 'jugador', n: 2 }),
        P('sacudida', null, { fuerza: 0.7 }),
        P('aparecer', 'a', { en: 'frente', dist: 48, efecto: 'luz' }),
        P('decir', 'a', { texto: '«Criatura del bosque. Por fin despiertas»' }),
        P('emocion', 'jugador', { icono: 'destello' }),
      ],
      resultados: {
        '0': [
          P('gesto', 'jugador', { gesto: 'reverencia' }),
          P('efecto', null, { tipo: 'luz', en: 'jugador', n: 2 }),
          P('efecto', null, { tipo: 'hojas', en: 'jugador' }),
          P('gesto', 'a', { gesto: 'reverencia' }),
          P('desaparecer', 'a', { efecto: 'luz' }),
        ],
        '1': [
          P('gesto', 'jugador', { gesto: 'retroceso', a: 'a' }),
          P('decir', 'jugador', { texto: '¡No! ¡Déjame!' }),
          P('sacudida', null, { fuerza: 1.2 }),
          P('desaparecer', 'a', { efecto: 'luz' }),
        ],
      },
    },

    /* 12. Luces errantes */
    lucesErrantes: {
      elenco: { a: 'luces' },
      entrada: [
        P('luz', null, { rgb: [140, 190, 255], fuerza: 0.2, junto: true }),
        P('aparecer', 'a', { en: 'frente', dist: 40, efecto: 'luz' }),
        P('gesto', 'a', { gesto: 'bailar', junto: true }),
        P('mover', 'a', { alejarse: 22, de: 'jugador', vel: 26 }),
        P('esperar', null, { seg: 0.3 }),
        P('emocion', 'jugador', { icono: 'interrogacion' }),
      ],
      resultados: {
        '0.exito': [
          P('mover', 'a', { alejarse: 26, de: 'jugador', vel: 36, junto: true }),
          P('mover', 'jugador', { a: 'a', parar: 16 }),
          P('objeto', 'o', { tipo: 'monedas', en: 'a', cae: true, brilla: true }),
          P('desaparecer', 'a', { efecto: 'luz' }),
          P('recoger', 'jugador', { objeto: 'o' }),
          P('emocion', 'jugador', { icono: 'moneda' }),
        ],
        '0.fallo': [
          P('mover', 'jugador', { a: 'a', parar: 16, junto: true }),
          P('desaparecer', 'a', { efecto: 'apagar' }),
          P('oscuridad', null, { fuerza: 0.4 }),
          P('emocion', 'jugador', { icono: 'interrogacion' }),
        ],
        '1': [
          P('mirar', 'jugador', { a: 'lejos' }),
          P('emocion', 'a', { icono: 'lagrima' }),
          P('desaparecer', 'a', { efecto: 'luz' }),
        ],
        '2': [
          P('objeto', 'amu', { tipo: 'amuleto', en: 'jugador', sigue: 'jugador', brilla: true }),
          P('efecto', null, { tipo: 'luz', en: 'jugador' }),
          P('mover', 'a', { a: 'jugador', parar: 10, vel: 28 }),
          P('objeto', 'o', { tipo: 'hierbas', en: 'delante', cae: true }),
          P('desaparecer', 'a', { efecto: 'luz' }),
        ],
        '3': [
          P('decir', 'jugador', { texto: 'Fffuuu…' }),
          P('desaparecer', 'a', { efecto: 'apagar' }),
          P('oscuridad', null, { fuerza: 0.3 }),
          P('sacudida', null, { fuerza: 0.6 }),
        ],
      },
    },

    /* 13. Vendedor ambulante: la caravana del este */
    caravanaDesierto: {
      elenco: { a: 'caravanero', b: 'camello', c: 'camello' },
      entrada: [
        P('camara', null, { a: 'jugador' }),
        P('aparecer', 'b', { en: 'camino', dist: 88 }),
        P('aparecer', 'a', { en: 'camino', dist: 74, junto: true }),
        P('aparecer', 'c', { en: 'camino', dist: 112, junto: true }),
        P('mover', 'b', { a: 'jugador', parar: 40, lado: -8, vel: 36, junto: true }),
        P('mover', 'c', { a: 'jugador', parar: 64, lado: -8, vel: 36, junto: true }),
        P('mover', 'a', { a: 'jugador', parar: 24, vel: 36 }),
        P('objeto', 'o', { tipo: 'alfombra', en: 'centro', cae: true }),
        P('decir', 'a', { texto: '¡Especias! ¡Telas! ¡Mapas viejos!' }),
      ],
      resultados: {
        '0': [
          P('decir', 'jugador', { texto: 'Te cuento lo del bosque…' }),
          P('gesto', 'a', { gesto: 'alegria' }),
          P('gesto', 'a', { gesto: 'entrega', a: 'jugador' }),
          P('emocion', 'a', { icono: 'nota' }),
        ],
        '1': [
          P('efecto', null, { tipo: 'monedas', en: 'jugador', a: 'a' }),
          P('objeto', 'mapa', { tipo: 'legajo', en: 'a', cae: true, brilla: true }),
          P('recoger', 'jugador', { objeto: 'mapa' }),
          P('emocion', 'jugador', { icono: 'estrella' }),
        ],
      },
    },

    /* 14. El viajero herido (Anselmo) */
    viajeroHerido: {
      elenco: { a: '@actor' },
      entrada: [
        P('camara', null, { a: 'jugador' }),
        P('aparecer', 'a', { en: 'frente', dist: 46, efecto: 'nada' }),
        P('gesto', 'a', { gesto: 'sentado', junto: true }),
        P('objeto', 'o', { tipo: 'hatillo', en: 'a', dx: 9, junto: true }),
        P('esperar', null, { seg: 0.35 }),
        P('emocion', 'a', { icono: 'lagrima' }),
        P('decir', 'a', { texto: '«¿Me ayudas a llegar al próximo pueblo?»' }),
      ],
      resultados: {
        '0': [
          P('mover', 'jugador', { a: 'a', parar: 10 }),
          P('gesto', 'jugador', { gesto: 'agacharse' }),
          P('gesto', 'a', { gesto: 'levantar' }),
          P('recoger', 'a', { objeto: 'o' }),
          P('emocion', 'a', { icono: 'corazon' }),
          P('gesto', 'a', { gesto: 'cojear', junto: true }),
          P('mover', 'a', { alejarse: 30, de: 'jugador', vel: 26, junto: true }),
          P('mover', 'jugador', { a: 'a', parar: 10, vel: 26 }),
        ],
        '1': [
          P('mirar', 'jugador', { a: 'lejos' }),
          P('mover', 'jugador', { alejarse: 34, de: 'a' }),
          P('emocion', 'a', { icono: 'lagrima' }),
        ],
        '2': [
          P('gesto', 'a', { gesto: 'dormir' }),
          P('emocion', 'a', { icono: 'zzz' }),
          P('mover', 'jugador', { a: 'o', parar: 4, vel: 28 }),
          P('gesto', 'jugador', { gesto: 'mano', a: 'o' }),
          P('recoger', 'jugador', { objeto: 'o' }),
          P('emocion', 'jugador', { icono: 'moneda' }),
          P('mover', 'jugador', { alejarse: 40, de: 'a', vel: 'correr' }),
        ],
        '3': [
          P('objeto', 'sello', { tipo: 'sello', en: 'jugador', sigue: 'jugador', brilla: true }),
          P('efecto', null, { tipo: 'destello', en: 'jugador' }),
          P('gesto', 'a', { gesto: 'reverencia' }),
          P('emocion', 'a', { icono: 'exclamacion' }),
        ],
      },
      salidas: { '0': 'irse' },
    },

    /* 15. Disputa entre familias (Bartolo, Marta y la abuela Ágata) */
    disputaFamilias: {
      elenco: { a: '@actor', b: 'pj:marta', c: 'pj:agata' },
      entrada: [
        P('camara', null, { a: 'delante', zoom: 1.08 }),
        P('aparecer', 'a', { en: 'frente', dist: 40, lado: -20 }),
        P('aparecer', 'b', { en: 'frente', dist: 64, lado: -20, junto: true }),
        P('aparecer', 'c', { en: 'frente', dist: 52, lado: 6, junto: true }),
        P('mover', 'a', { a: 'b', parar: 14, junto: true }),
        P('mover', 'b', { a: 'a', parar: 14 }),
        P('gesto', 'a', { gesto: 'amenaza', a: 'b', junto: true }),
        P('decir', 'a', { texto: '¡Ese sitio es de mi carro!' }),
        P('gesto', 'b', { gesto: 'amenaza', a: 'a', junto: true }),
        P('decir', 'b', { texto: '¡Lo era hasta ayer!' }),
        P('gesto', 'c', { gesto: 'hablar', junto: true }),
        P('decir', 'c', { texto: 'Haya paz, criaturas…' }),
      ],
      resultados: {
        '0': [
          P('decir', 'jugador', { texto: 'Bartolo tiene razón.' }),
          P('emocion', 'a', { icono: 'nota', junto: true }),
          P('emocion', 'b', { icono: 'ira' }),
          P('desaparecer', 'b', { efecto: 'irse' }),
        ],
        '1': [
          P('decir', 'jugador', { texto: 'Marta tiene razón.' }),
          P('emocion', 'b', { icono: 'nota', junto: true }),
          P('emocion', 'a', { icono: 'ira' }),
          P('desaparecer', 'a', { efecto: 'irse' }),
        ],
        '2.exito': [
          P('decir', 'jugador', { texto: '¿Y si os turnáis el sitio?' }),
          P('gesto', 'a', { gesto: 'reverencia', a: 'b', junto: true }),
          P('gesto', 'b', { gesto: 'reverencia', a: 'a' }),
          P('efecto', null, { tipo: 'corazones', en: 'c' }),
          P('emocion', 'c', { icono: 'nota' }),
        ],
        '2.fallo': [
          P('decir', 'jugador', { texto: '¿Y si os turnáis el sitio?' }),
          P('decir', 'a', { texto: '¡Ni hablar!', junto: true }),
          P('decir', 'b', { texto: '¡Jamás!' }),
          P('emocion', 'c', { icono: 'gota' }),
        ],
      },
    },

    /* 16. La Noche del Despertar (decisión final) */
    'noche-despertar': {
      elenco: { a: 'espirituBosque', b: 'luces', c: 'luces' },
      entrada: [
        P('oscuridad', null, { fuerza: 0.55, junto: true }),
        P('luz', null, { rgb: [120, 240, 190], fuerza: 0.32, junto: true }),
        P('camara', null, { a: 'jugador', zoom: 1.22 }),
        P('efecto', null, { tipo: 'raices', en: 'jugador', n: 3 }),
        P('sacudida', null, { fuerza: 1.2 }),
        P('aparecer', 'b', { en: 'frente', dist: 34, lado: -22, efecto: 'luz' }),
        P('aparecer', 'c', { en: 'frente', dist: 34, lado: 22, efecto: 'luz', junto: true }),
        P('aparecer', 'a', { en: 'frente', dist: 44, efecto: 'luz' }),
        P('gesto', 'b', { gesto: 'bailar', junto: true }),
        P('gesto', 'c', { gesto: 'bailar', junto: true }),
        P('decir', 'a', { texto: 'Ha llegado la noche. Elige.' }),
      ],
      resultados: {
        'calmar.exito': [
          P('gesto', 'jugador', { gesto: 'reverencia' }),
          P('luz', null, { rgb: [180, 255, 220], fuerza: 0.4 }),
          P('efecto', null, { tipo: 'corazones', en: 'a' }),
          P('gesto', 'a', { gesto: 'reverencia' }),
          P('desaparecer', 'a', { efecto: 'luz' }),
        ],
        'sellar.exito': [
          P('objeto', 'o', { tipo: 'sello', en: 'delante', cae: true, brilla: true }),
          P('efecto', null, { tipo: 'destello', en: 'o', n: 2 }),
          P('luz', null, { fuerza: 0 }),
          P('desaparecer', 'b', { efecto: 'apagar', junto: true }),
          P('desaparecer', 'c', { efecto: 'apagar', junto: true }),
          P('desaparecer', 'a', { efecto: 'niebla' }),
        ],
        'pacto.exito': [
          P('mover', 'jugador', { a: 'a', parar: 10 }),
          P('gesto', 'jugador', { gesto: 'mano', a: 'a', junto: true }),
          P('gesto', 'a', { gesto: 'mano', a: 'jugador' }),
          P('efecto', null, { tipo: 'luz', en: 'centro', n: 2 }),
          P('efecto', null, { tipo: 'corazones', en: 'centro' }),
          P('emocion', 'jugador', { icono: 'corazon' }),
        ],
        'liberar.exito': [
          P('relampago'),
          P('clima', null, { tipo: 'hojas', fuerza: 1 }),
          P('efecto', null, { tipo: 'raices', en: 'a', n: 3 }),
          P('sacudida', null, { fuerza: 2 }),
          P('desaparecer', 'a', { efecto: 'luz' }),
        ],
        crecer: [
          P('efecto', null, { tipo: 'raices', en: 'jugador', n: 3 }),
          P('clima', null, { tipo: 'hojas', fuerza: 0.8 }),
          P('sacudida', null, { fuerza: 1.5 }),
          P('emocion', 'jugador', { icono: 'exclamacion' }),
          P('desaparecer', 'a', { efecto: 'luz' }),
        ],
        destruir: [
          P('objeto', 'antorcha', { tipo: 'antorcha', en: 'jugador', sigue: 'jugador' }),
          P('efecto', null, { tipo: 'fuego', en: 'a', n: 3 }),
          P('luz', null, { rgb: [255, 140, 70], fuerza: 0.4 }),
          P('emocion', 'a', { icono: 'ira' }),
          P('sacudida', null, { fuerza: 2.4 }),
          P('efecto', null, { tipo: 'humo', en: 'a', n: 2 }),
          P('desaparecer', 'a', { efecto: 'niebla' }),
        ],
        botin: [
          P('mover', 'jugador', { a: 'a', parar: 12 }),
          P('gesto', 'jugador', { gesto: 'mano', a: 'a' }),
          P('efecto', null, { tipo: 'monedas', en: 'a', a: 'jugador', n: 2 }),
          P('emocion', 'a', { icono: 'ira' }),
          P('desaparecer', 'a', { efecto: 'niebla' }),
        ],
        fallo: [
          P('relampago'),
          P('sacudida', null, { fuerza: 2 }),
          P('emocion', 'a', { icono: 'ira' }),
          P('efecto', null, { tipo: 'raices', en: 'jugador', n: 2 }),
          P('gesto', 'jugador', { gesto: 'retroceso', a: 'a' }),
          P('desaparecer', 'a', { efecto: 'niebla' }),
        ],
      },
      secuelas: { 'destruir': [P('huella', null, { tipo: 'humo', en: 'frente', dist: 44 }), P('huella', null, { tipo: 'ceniza', en: 'frente', dist: 44 })] },
    },

    /* Lobos en la noche (bonus: amenaza nocturna frecuente) */
    nocheLobos: {
      elenco: { a: 'lobo', b: 'lobo', c: 'lobo' },
      entrada: [
        P('oscuridad', null, { fuerza: 0.55, junto: true }),
        P('gesto', 'jugador', { gesto: 'dormir', junto: true }),
        P('esperar', null, { seg: 0.4 }),
        P('aparecer', 'a', { en: 'frente', dist: 70, efecto: 'oscuridad' }),
        P('aparecer', 'b', { en: 'frente', dist: 64, lado: -28, efecto: 'oscuridad', junto: true }),
        P('aparecer', 'c', { en: 'detras', dist: 66, lado: 18, efecto: 'oscuridad', junto: true }),
        P('esperar', null, { seg: 0.4 }),
        P('mover', 'b', { a: 'jugador', parar: 36, junto: true }),
        P('mover', 'c', { a: 'jugador', parar: 36, junto: true }),
        P('mover', 'a', { a: 'jugador', parar: 32, vel: 36 }),
        P('gesto', 'jugador', { gesto: 'levantar' }),
        P('gesto', 'a', { gesto: 'rugir', dur: 0.7 }),
        P('decir', 'a', { texto: 'Grrr…' }),
        P('emocion', 'jugador', { icono: 'exclamacion' }),
      ],
      resultados: {
        '1.exito': [
          P('mover', 'jugador', { a: 'arboles', parar: 2, vel: 'correr' }),
          P('gesto', 'jugador', { gesto: 'agacharse' }),
          P('mover', 'a', { a: 'jugador', parar: 14, vel: 'correr' }),
          P('gesto', 'a', { gesto: 'rugir', dur: 0.6 }),
          ...huyenTodos,
          P('volver', 'jugador'),
        ],
      },
    },
  };

  /* -------------------------------------------------------------------
   * BURBUJAS de los mini eventos entre vecinos (escenas.js las pide):
   * pares [lo que dice A, lo que contesta B]. «nino» se usa si alguno es
   * un niño (nada violento).
   * ------------------------------------------------------------------- */
  const FRASES = {
    hablar: [['¿Qué tal la cosecha?', 'Tirando…'], ['¿Has oído lo del bosque?', '¡Calla, calla!'], ['Buen día.', 'Igualmente.'], ['Dicen que llueve mañana.', 'Ojalá.']],
    discutir: [['¡Eso es mío!', '¡Mentira!'], ['¡Me debes dinero!', '¡Ya te pagaré!'], ['¡Siempre igual!', '¡Mira quién habla!']],
    pelea: [['¡Te vas a enterar!', '¡Ven aquí!'], ['¡Retira eso!', '¡Ni loco!']],
    forcejeo: [['¡Suelta!', '¡Suelta tú!']],
    robar: [['…', '¡Eh! ¡Mi bolsa!']],
    amenazar: [['Ándate con ojo…', 'N-no quiero líos.']],
    cortejar: [['Hoy estás radiante.', '¡Anda ya!'], ['¿Paseamos luego?', 'Quizá…']],
    reconciliar: [['Lo siento…', 'Yo también.'], ['¿Hacemos las paces?', 'Hecho.']],
    comerciar: [['¿Cuánto por esto?', 'Dos monedas.'], ['¿Me lo dejas en una?', '¡Ni hablar!']],
    ayudar: [['Deja, que te ayudo.', '¡Gracias!']],
    entrega: [['Toma, para ti.', '¡Oh, gracias!']],
    arresto: [['¡Quedas detenido!', '¡Soy inocente!']],
    sobornar: [['Toma… y no has visto nada.', 'Hmm…']],
    huida: [['¡Socorro!', null]],
    asesinar: [['…', '¡No!']],
    nino: [['¡Mira, un escarabajo!', '¡Qué bonito!'], ['¿Jugamos?', '¡Sí!'], ['¡Te pillé!', '¡Jo!']],
  };

  /* Quién huye tras un mini evento: «perdedor» (el que sale peor parado). */
  const HUYEN_TRAS = ['pelea', 'forcejeo', 'robar', 'amenazar', 'golpe', 'asesinar', 'discutir'];

  return Object.freeze({ ELENCO, OBJETOS, PISTAS, INTENCIONES, PLANTILLAS, RESULTADOS, SECUELAS, GUIONES, FRASES, HUYEN_TRAS });
})();
