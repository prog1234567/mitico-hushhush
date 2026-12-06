'use strict';
/* =====================================================================
 * personajes.js — DATOS de los habitantes del mundo (fase 3A; fase 5: biomas).
 *
 * Aquí SOLO hay datos. La lógica que los interpreta está en:
 *   mente.js        → estado, memoria, emociones, opiniones y rumores
 *   habitantes.js   → dibujo en el mapa, ratón y click
 *   conversacion.js → diálogo con el jugador
 *
 * Son personajes DE PRUEBA: sirven para comprobar los sistemas. Ninguno
 * es imprescindible: cualquiera puede morir, huir o acabar en prisión y
 * el juego debe seguir funcionando sin él.
 *
 * ---------------------------------------------------------------------
 * FORMATO DE UN PERSONAJE
 * ---------------------------------------------------------------------
 * {
 *   id: 'bartolo',                 // único, sin espacios (se usa en eventos y guardados)
 *   nombre: 'Bartolo',
 *   genero: 'm',                   // 'm' | 'f' (concordancia de los textos: contento/contenta)
 *   especie: 'tejon',              // especie jugable (zorro, lobo…) o de ESPECIES (abajo)
 *   especieNombre: 'tejón',        // opcional: cómo se nombra ('gata', 'osa'…)
 *   oficio: 'mercader ambulante',
 *   cargo: 'alcalde',              // opcional: cargo que ocupa al empezar (DatosVida.CARGOS)
 *   rutina: 'mercader',            // (3B) rutina diaria (DatosVida.RUTINAS); si falta, 'campesino'
 *   trabajo: 'mercado',            // (3B) opcional: su lugar de trabajo, si no es el de la rutina
 *   zona: 'pueblo',                // zona = bioma donde vive (DatosBiomas.ORDEN)
 *   reunion: 'posada',             // (5) opcional: dónde se reúne, si no es el de la rutina
 *   x: 624, y: 404,                // posición habitual (píxeles del mundo; si cae en un
 *                                  //   sitio no transitable se acerca al suelo libre)
 *   dir: 'abajo',                  // hacia dónde mira cuando está quieto
 *   color: '#d99a3a',              // color de la ropa
 *   pelaje: '#8d8f96',             // opcional: tiñe el pelaje de su especie
 *   tarea: 'Le ayudas a…',         // opcional: texto al ofrecerle ayuda
 *   favor: { provisiones: 1 },     // opcional: qué te da si te hace un favor
 *                                  //   (marcas numéricas; por defecto 2 monedas)
 *   personalidad: {                // rasgos de 0 a 1. Al empezar la partida cada
 *     valentia, codicia, lealtad,  //   uno varía ±0,08 con la semilla de la partida
 *     rencor, curiosidad,          //   (así no hay dos partidas iguales)
 *     supersticion, sociabilidad,
 *   },
 *   emocionesBase: { miedo: 40 },  // opcional: si falta, se calcula con la personalidad
 *                                  //   (miedo, rabia, tristeza, alegria, confianza: 0-100)
 *   relaciones: {                  // -100…100 con otros personajes. Basta con
 *     tobias: { valor: 80, vinculo: 'familia' },   // escribirla en UNO de los dos:
 *     grisela: { valor: -55, vinculo: 'rival' },   // la otra mitad se copia sola.
 *   },                             //   vinculo: familia | amigo | rival | (vacío)
 *   descripcion: '…',              // para depuración y futuras fichas
 * }
 *
 * CÓMO AÑADIR UN PERSONAJE: copia una entrada de LISTA, cambia el id y los
 * datos y colócalo en el mapa con x/y. No hay que tocar nada más: los
 * guardados antiguos lo reciben con valores por defecto al cargarse.
 * ===================================================================== */

const DatosPersonajes = (() => {

  /* Zonas del mapa y cómo se nombran en los textos ("en el desierto").
     Fase 5: las zonas son los biomas (datos-biomas.js). */
  const ZONAS = Object.fromEntries(DatosBiomas.ORDEN.map((id) => [id, DatosBiomas.enFrase(id)]));

  /* -------------------------------------------------------------------
   * Especies que solo usan los personajes (no son jugables). Mismo
   * formato que Perfiles.ESPECIES: player.js las dibuja igual.
   * ------------------------------------------------------------------- */
  const ESPECIES = {
    tejon: {
      id: 'tejon', nombre: 'Tejón',
      pelaje: '#7f838a', claro: '#ebe8e1', oscuro: '#25252b',
      rayas: true, robusto: true,
      orejas: 'pequenas', hocico: 'largo', cola: 'corta',
    },
    // Fase 5 (desierto)
    fenec: {
      id: 'fenec', nombre: 'Fénec',
      pelaje: '#e2c08a', claro: '#f8ecd6', oscuro: '#a8804e',
      puntaCola: '#3a2a1e', puntaOreja: '#e2c08a', interiorOreja: '#f0c8b0',
      orejas: 'puntiagudas', hocico: 'puntiagudo', cola: 'tupida',
    },
    lagarto: {
      id: 'lagarto', nombre: 'Lagarto',
      pelaje: '#6a9a4a', claro: '#d8d89a', oscuro: '#3e5e2c',
      rayas: true,
      orejas: 'ninguna', hocico: 'largo', cola: 'larga',
    },
  };

  /* -------------------------------------------------------------------
   * Personajes de prueba, repartidos por los biomas (fase 5).
   * x / y = su casa (píxeles del mundo). Coordenadas de referencia:
   *   pueblo: plaza (648,1384) · posada (872,1256) · mercado (776,1448)
   *   bosque: lindero (1456,1368) · lago (1840,1736) · claro (2064,1100)
   *   desierto: oasis (3432,1608) · caravasar (3224,1688)
   *   montaña: refugio (1960,376) · cueva (2440,360) · lago helado (1672,520)
   *   ruinas: puerta (2232,2360) · plaza rota (2056,2600) · escondrijo (1352,2888)
   * ------------------------------------------------------------------- */
  const LISTA = [
    {
      id: 'bartolo', nombre: 'Bartolo', genero: 'm',
      especie: 'tejon', oficio: 'mercader ambulante', rutina: 'mercader',
      zona: 'pueblo', x: 760, y: 1592, dir: 'abajo',
      color: '#d99a3a',
      tarea: 'Le ayudas a cargar el carro y a cuadrar las cuentas del día.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.35, codicia: 0.75, lealtad: 0.6, rencor: 0.45, curiosidad: 0.6, supersticion: 0.35, sociabilidad: 0.85 },
      relaciones: {
        tobias: { valor: 80, vinculo: 'familia' },
        grisela: { valor: -55, vinculo: 'rival' },
        petra: { valor: 30, vinculo: 'amigo' },
      },
      descripcion: 'Tejón bigotudo con un puesto de colores en el mercado del pueblo.',
    },
    {
      id: 'tobias', nombre: 'Tobías', genero: 'm',
      especie: 'tejon', oficio: 'aprendiz de mercader', rutina: 'aprendiz',
      zona: 'pueblo', x: 792, y: 1600, dir: 'derecha',
      color: '#7a8c3a', pelaje: '#999da4',
      tarea: 'Le enseñas a atar bien los fardos; él te enseña a regatear.',
      personalidad: { valentia: 0.55, codicia: 0.3, lealtad: 0.7, rencor: 0.2, curiosidad: 0.85, supersticion: 0.4, sociabilidad: 0.7 },
      relaciones: {
        grisela: { valor: 35, vinculo: 'amigo' },
      },
      descripcion: 'Hijo de Bartolo. Curioso, charlatán y amigo en secreto de la ladrona.',
    },
    {
      id: 'grisela', nombre: 'Grisela', genero: 'f',
      especie: 'gato', especieNombre: 'gata', oficio: 'ladrona', rutina: 'ladron',
      zona: 'ruinas', trabajo: 'escondrijo', reunion: 'plazaRota', x: 1368, y: 2872, dir: 'izquierda',
      color: '#6b6f78', pelaje: '#8d8f96',
      tarea: 'Vigilas la entrada del escondrijo mientras ella «recupera» algo que dice que es suyo.',
      favor: { monedas: 3 },
      personalidad: { valentia: 0.7, codicia: 0.9, lealtad: 0.3, rencor: 0.6, curiosidad: 0.7, supersticion: 0.2, sociabilidad: 0.4 },
      relaciones: {
        romero: { valor: -45, vinculo: 'rival' },
        anselmo: { valor: 10 },
      },
      descripcion: 'Gata de capucha gris y dedos ligeros. Se esconde en las ruinas; roba, pero rara vez a quien no puede permitírselo.',
    },
    {
      id: 'anselmo', nombre: 'Anselmo', genero: 'm',
      especie: 'lobo', oficio: 'viajero', rutina: 'viajero',
      zona: 'desierto', reunion: 'caravasar', x: 3400, y: 1640, dir: 'abajo',
      color: '#44609e',
      tarea: 'Le ayudas a remendar las botas y a repasar el mapa de su próxima etapa.',
      personalidad: { valentia: 0.5, codicia: 0.3, lealtad: 0.8, rencor: 0.65, curiosidad: 0.5, supersticion: 0.3, sociabilidad: 0.55 },
      relaciones: {
        romero: { valor: 50, vinculo: 'amigo' },
        petra: { valor: 20 },
      },
      descripcion: 'Lobo viajero que ha plantado su tienda junto al oasis. No olvida ni un favor ni una ofensa.',
    },
    {
      id: 'petra', nombre: 'Petra', genero: 'f',
      especie: 'oso', especieNombre: 'osa', oficio: 'alcaldesa', cargo: 'alcalde', rutina: 'autoridad',
      zona: 'pueblo', x: 504, y: 1272, dir: 'abajo',
      color: '#b8463c',
      tarea: 'Le ayudas a clavar los avisos del concejo en el tablón de la plaza.',
      personalidad: { valentia: 0.75, codicia: 0.25, lealtad: 0.85, rencor: 0.4, curiosidad: 0.4, supersticion: 0.3, sociabilidad: 0.6 },
      relaciones: {
        lucia: { valor: 60, vinculo: 'amigo' },
        corvino: { valor: -20, vinculo: 'rival' },
      },
      descripcion: 'Osa alcaldesa del pueblo, justa y testaruda. Se entera de todo lo que pasa en sus calles.',
    },
    {
      id: 'lucia', nombre: 'Lucía', genero: 'f',
      especie: 'nutria', oficio: 'curandera', rutina: 'curandera',
      zona: 'bosque', x: 1456, y: 1368, dir: 'derecha',
      color: '#3f8f7a',
      tarea: 'Recoges con ella hierbas del lindero y las pones a secar.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.4, codicia: 0.15, lealtad: 0.75, rencor: 0.15, curiosidad: 0.7, supersticion: 0.55, sociabilidad: 0.8 },
      relaciones: {
        corvino: { valor: -30, vinculo: 'rival' },
        tobias: { valor: 25 },
      },
      descripcion: 'Nutria curandera del lindero. Cree en las hierbas; de los augurios, no tanto.',
    },
    {
      id: 'corvino', nombre: 'Corvino', genero: 'm',
      especie: 'cuervo', oficio: 'ermitaño adivino', rutina: 'ermitano',
      zona: 'montana', reunion: 'refugio', x: 1720, y: 584, dir: 'abajo',
      color: '#7d5096',
      tarea: 'Le ayudas a ordenar huesos, plumas y piedras según las fases de la luna.',
      personalidad: { valentia: 0.45, codicia: 0.4, lealtad: 0.35, rencor: 0.55, curiosidad: 0.95, supersticion: 0.95, sociabilidad: 0.3 },
      relaciones: {
        bartolo: { valor: 15 },
      },
      descripcion: 'Cuervo ermitaño que vive junto al lago helado y lee el futuro en las plumas. Sabe más de lo que cuenta.',
    },
    {
      id: 'romero', nombre: 'Romero', genero: 'm',
      especie: 'zorro', oficio: 'guarda de las ruinas', cargo: 'guarda', rutina: 'guarda',
      zona: 'ruinas', x: 2248, y: 2392, dir: 'izquierda',
      color: '#5c6e34',
      tarea: 'Haces la ronda con él entre las piedras antiguas.',
      personalidad: { valentia: 0.85, codicia: 0.2, lealtad: 0.7, rencor: 0.5, curiosidad: 0.45, supersticion: 0.5, sociabilidad: 0.35 },
      relaciones: {},
      descripcion: 'Zorro guarda de las ruinas. Ha atrapado a Grisela dos veces; ella se escapó las dos.',
    },

    /* ----- Fase 5: dos personajes de prueba por bioma nuevo ----- */
    // Pueblo
    {
      id: 'herminia', nombre: 'Herminia', genero: 'f',
      especie: 'gato', especieNombre: 'gata', oficio: 'posadera', rutina: 'posadero', trabajo: 'posada',
      zona: 'pueblo', x: 888, y: 1272, dir: 'abajo',
      color: '#c4708a', pelaje: '#e0a060',
      tarea: 'Le ayudas a fregar jarras y a echar a un borracho de la posada.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.55, codicia: 0.5, lealtad: 0.6, rencor: 0.35, curiosidad: 0.8, supersticion: 0.4, sociabilidad: 0.95 },
      relaciones: {
        bartolo: { valor: 40, vinculo: 'amigo' },
        fermin: { valor: 25 },
      },
      descripcion: 'Gata posadera. En su posada se oyen todos los rumores del pueblo antes que en ningún sitio.',
    },
    {
      id: 'fermin', nombre: 'Fermín', genero: 'm',
      especie: 'lobo', oficio: 'alguacil del pueblo', cargo: 'alguacil', rutina: 'alguacil',
      zona: 'pueblo', x: 968, y: 1288, dir: 'izquierda',
      color: '#44609e', pelaje: '#6b6f78',
      tarea: 'Haces con él la ronda por las calles y el camino real.',
      personalidad: { valentia: 0.8, codicia: 0.35, lealtad: 0.8, rencor: 0.55, curiosidad: 0.5, supersticion: 0.25, sociabilidad: 0.45 },
      relaciones: {
        petra: { valor: 55, vinculo: 'amigo' },
        grisela: { valor: -50, vinculo: 'rival' },
      },
      descripcion: 'Lobo alguacil, serio y puntilloso. En el pueblo, quien la hace la paga.',
    },
    // Desierto
    {
      id: 'zahira', nombre: 'Zahira', genero: 'f',
      especie: 'fenec', especieNombre: 'fénec', oficio: 'caravanera', rutina: 'caravanero',
      zona: 'desierto', x: 3208, y: 1720, dir: 'derecha',
      color: '#c9553f',
      tarea: 'Le ayudas a recolocar la carga de los camellos y a sellar las tinajas de agua.',
      favor: { monedas: 3 },
      personalidad: { valentia: 0.6, codicia: 0.7, lealtad: 0.55, rencor: 0.3, curiosidad: 0.65, supersticion: 0.45, sociabilidad: 0.75 },
      relaciones: {
        anselmo: { valor: 45, vinculo: 'amigo' },
        jalil: { valor: 60, vinculo: 'familia' },
        bartolo: { valor: -15 },
      },
      descripcion: 'Fénec caravanera de orejas enormes. Compra barato en el oasis y vende caro en el pueblo.',
    },
    {
      id: 'jalil', nombre: 'Jalil', genero: 'm',
      especie: 'lagarto', oficio: 'guía del desierto', rutina: 'guia',
      zona: 'desierto', x: 3176, y: 1672, dir: 'abajo',
      color: '#d9a640',
      tarea: 'Le ayudas a marcar con piedras el camino entre las dunas.',
      personalidad: { valentia: 0.7, codicia: 0.4, lealtad: 0.65, rencor: 0.25, curiosidad: 0.55, supersticion: 0.75, sociabilidad: 0.5 },
      relaciones: {
        ciro: { valor: -35, vinculo: 'rival' },
      },
      descripcion: 'Lagarto guía. Conoce cada duna y jura que los espejismos a veces dicen la verdad.',
    },
    // Montaña
    {
      id: 'brunilda', nombre: 'Brunilda', genero: 'f',
      especie: 'oso', especieNombre: 'osa', oficio: 'cazadora', rutina: 'cazador',
      zona: 'montana', x: 1976, y: 392, dir: 'abajo',
      color: '#8a3a2e', pelaje: '#e8ecef',
      tarea: 'Le ayudas a revisar las trampas y a cargar leña hasta el refugio.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.9, codicia: 0.3, lealtad: 0.6, rencor: 0.5, curiosidad: 0.35, supersticion: 0.4, sociabilidad: 0.3 },
      relaciones: {
        eloy: { valor: 50, vinculo: 'amigo' },
        corvino: { valor: -10 },
      },
      descripcion: 'Osa blanca de la montaña. Habla poco y caza mucho; el refugio es más suyo que de nadie.',
    },
    {
      id: 'eloy', nombre: 'Eloy', genero: 'm',
      especie: 'tejon', oficio: 'minero', rutina: 'minero',
      zona: 'montana', x: 2424, y: 392, dir: 'izquierda',
      color: '#8a6d3b', pelaje: '#5f636b',
      tarea: 'Le ayudas a sacar piedras de la cueva helada y a apuntalar la entrada.',
      personalidad: { valentia: 0.5, codicia: 0.65, lealtad: 0.7, rencor: 0.3, curiosidad: 0.75, supersticion: 0.6, sociabilidad: 0.55 },
      relaciones: {
        tobias: { valor: 20 },
      },
      descripcion: 'Tejón minero, primo lejano de Bartolo. Busca en la cueva algo que no quiere contar.',
    },
    // Ruinas
    {
      id: 'ciro', nombre: 'Ciro', genero: 'm',
      especie: 'gato', oficio: 'saqueador', rutina: 'saqueador',
      zona: 'ruinas', x: 2808, y: 2760, dir: 'izquierda',
      color: '#3a3a44', pelaje: '#4a4650',
      tarea: 'Le sujetas la cuerda mientras baja a un sótano de la torre caída.',
      favor: { monedas: 3 },
      personalidad: { valentia: 0.65, codicia: 0.95, lealtad: 0.2, rencor: 0.7, curiosidad: 0.8, supersticion: 0.3, sociabilidad: 0.25 },
      relaciones: {
        grisela: { valor: 30, vinculo: 'amigo' },
        romero: { valor: -60, vinculo: 'rival' },
      },
      descripcion: 'Gato negro que desvalija las ruinas. Lo que encuentra acaba en el mercado negro de Mirta.',
    },
    {
      id: 'mirta', nombre: 'Mirta', genero: 'f',
      especie: 'cuervo', especieNombre: 'cuerva', oficio: 'contrabandista', rutina: 'contrabandista',
      zona: 'ruinas', x: 2072, y: 2616, dir: 'abajo',
      color: '#5d5d8f',
      tarea: 'Le ayudas a esconder un fardo sin preguntar qué lleva dentro.',
      favor: { monedas: 4 },
      personalidad: { valentia: 0.45, codicia: 0.85, lealtad: 0.45, rencor: 0.4, curiosidad: 0.6, supersticion: 0.5, sociabilidad: 0.6 },
      relaciones: {
        ciro: { valor: 45, vinculo: 'amigo' },
        zahira: { valor: 20 },
        fermin: { valor: -40, vinculo: 'rival' },
      },
      descripcion: 'Cuerva contrabandista. En la plaza rota compra lo robado sin preguntar y vende lo que no se encuentra en el pueblo.',
    },
  ];

  /* -------------------------------------------------------------------
   * FIGURANTES (fase 3B, solo para pruebas de rendimiento y de drama).
   * Desde la consola: Depuracion.figurantes(52) y recargar la página.
   * Se generan siempre iguales (semilla fija) y se guardan como
   * cualquier personaje; Depuracion.figurantes(0) los quita.
   * ------------------------------------------------------------------- */
  const FIGURANTES = {
    clave: 'mitico.depuracion.figurantes',
    max: 52,
    nombres: {
      m: ['Abundio', 'Benito', 'Casimiro', 'Damián', 'Eusebio', 'Fermín', 'Gaspar', 'Hilario', 'Ignacio', 'Jacinto',
        'Leandro', 'Matías', 'Nicasio', 'Olegario', 'Pascual', 'Quirino', 'Rufino', 'Saturnino', 'Teodoro', 'Valentín',
        'Zacarías', 'Anacleto', 'Bonifacio', 'Cosme', 'Domingo', 'Evaristo'],
      f: ['Amparo', 'Blasa', 'Catalina', 'Dorotea', 'Engracia', 'Filomena', 'Gertrudis', 'Herminia', 'Inés', 'Jacoba',
        'Leocadia', 'Matilde', 'Nieves', 'Obdulia', 'Paca', 'Remedios', 'Sabina', 'Tomasa', 'Úrsula', 'Valeriana',
        'Zoila', 'Aurelia', 'Brígida', 'Casilda', 'Dionisia', 'Eulalia'],
    },
    // especie → nombre femenino (null = no se usa para personajes femeninos)
    especies: { tejon: 'tejona', zorro: null, lobo: 'loba', nutria: 'nutria', cuervo: 'cuerva', gato: 'gata', oso: 'osa' },
    oficios: [
      { rutina: 'campesino', m: 'campesino', f: 'campesina', zona: 'pueblo', x: 424, y: 1704 },
      { rutina: 'lenador', m: 'leñador', f: 'leñadora', zona: 'bosque', x: 1480, y: 1520 },
      { rutina: 'pescador', m: 'pescador', f: 'pescadora', zona: 'bosque', x: 1840, y: 1736 },
      { rutina: 'artesano', m: 'artesano', f: 'artesana', zona: 'pueblo', x: 440, y: 1336 },
      { rutina: 'posadero', m: 'mozo de la posada', f: 'moza de la posada', zona: 'pueblo', x: 872, y: 1256 },
      { rutina: 'buhonero', m: 'buhonero', f: 'buhonera', zona: 'pueblo', x: 776, y: 1448 },
    ],
    colores: ['#a0522d', '#4f7a9a', '#8a6d3b', '#6a8f4e', '#9a4f6e', '#c08a3e', '#5d5d8f', '#7b4f3a', '#3f7f6f', '#8f3f3f'],
  };

  function crearFigurantes() {
    let n = 0;
    try { n = Number(localStorage.getItem(FIGURANTES.clave)) || 0; } catch (e) { n = 0; }
    n = Math.max(0, Math.min(FIGURANTES.max, Math.floor(n)));
    const rng = Util.crearRNG(20260);
    const elegir = (lista) => lista[Math.floor(rng() * lista.length)];
    const rasgo = () => Math.round((0.1 + rng() * 0.8) * 100) / 100;
    const especies = Object.keys(FIGURANTES.especies);
    const res = [];
    const usados = new Set();
    for (let i = 0; i < n; i++) {
      const genero = rng() < 0.5 ? 'f' : 'm';
      let nombre = elegir(FIGURANTES.nombres[genero]);
      const apodos = genero === 'f' ? ['la Joven', 'la Vieja', 'de Abajo', 'del Río'] : ['el Joven', 'el Viejo', 'de Abajo', 'del Río'];
      for (let k = 0; usados.has(nombre) && k < 8; k++) nombre = elegir(FIGURANTES.nombres[genero]) + ' ' + elegir(apodos);
      usados.add(nombre);
      let especie = elegir(especies);
      if (genero === 'f') while (!FIGURANTES.especies[especie]) especie = elegir(especies);
      const of = elegir(FIGURANTES.oficios);
      const id = 'fig' + String(i + 1).padStart(2, '0');
      const relaciones = {};
      const nRel = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < nRel; k++) {
        const pool = LISTA.concat(res);
        const otro = elegir(pool);
        if (otro && otro.id !== id) relaciones[otro.id] = Math.round(-45 + rng() * 105);
      }
      res.push({
        id, nombre, genero, especie,
        especieNombre: genero === 'f' ? FIGURANTES.especies[especie] : undefined,
        oficio: of[genero], rutina: of.rutina,
        zona: of.zona, x: Math.round(of.x + (rng() - 0.5) * 120), y: Math.round(of.y + (rng() - 0.5) * 60),
        dir: elegir(['abajo', 'izquierda', 'derecha']),
        color: elegir(FIGURANTES.colores),
        personalidad: {
          valentia: rasgo(), codicia: rasgo(), lealtad: rasgo(), rencor: rasgo(),
          curiosidad: rasgo(), supersticion: rasgo(), sociabilidad: rasgo(),
        },
        relaciones,
        figurante: true,
        descripcion: 'Figurante generado para pruebas.',
      });
    }
    return res;
  }

  for (const f of crearFigurantes()) LISTA.push(f);

  const porIndice = new Map(LISTA.map((d) => [d.id, d]));

  function porId(id) {
    return porIndice.get(id) || null;
  }

  return Object.freeze({ ZONAS, ESPECIES, LISTA, porId, CLAVE_FIGURANTES: FIGURANTES.clave, MAX_FIGURANTES: FIGURANTES.max });
})();
