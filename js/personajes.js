'use strict';
/* =====================================================================
 * personajes.js — DATOS de los habitantes del bosque (fase 3A).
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
 *   zona: 'camino',                // zona del mapa (como las de los puntos de interés)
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

  /* Zonas del mapa y cómo se nombran en los textos ("en el camino"). */
  const ZONAS = {
    camino: 'el camino',
    bosque: 'el bosque',
    claro: 'el claro de los susurros',
    ruinas: 'las ruinas',
  };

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
  };

  /* -------------------------------------------------------------------
   * Personajes de prueba (8), repartidos por el mapa actual.
   * Coordenadas de referencia: lindero (136,384) · puente (584,432) ·
   * claro (792,136) · círculo de piedras (1048,824) · encrucijada (1384,416)
   * ------------------------------------------------------------------- */
  const LISTA = [
    {
      id: 'bartolo', nombre: 'Bartolo', genero: 'm',
      especie: 'tejon', oficio: 'mercader ambulante', rutina: 'mercader',
      zona: 'camino', x: 624, y: 404, dir: 'abajo',
      color: '#d99a3a',
      tarea: 'Le ayudas a cargar el carro y a cuadrar las cuentas del día.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.35, codicia: 0.75, lealtad: 0.6, rencor: 0.45, curiosidad: 0.6, supersticion: 0.35, sociabilidad: 0.85 },
      relaciones: {
        tobias: { valor: 80, vinculo: 'familia' },
        grisela: { valor: -55, vinculo: 'rival' },
        petra: { valor: 30, vinculo: 'amigo' },
      },
      descripcion: 'Tejón bigotudo que recorre los caminos con un carro de colores.',
    },
    {
      id: 'tobias', nombre: 'Tobías', genero: 'm',
      especie: 'tejon', oficio: 'aprendiz de mercader', rutina: 'aprendiz',
      zona: 'camino', x: 560, y: 452, dir: 'derecha',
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
      zona: 'camino', x: 1352, y: 440, dir: 'izquierda',
      color: '#6b6f78', pelaje: '#8d8f96',
      tarea: 'Vigilas el camino mientras ella «recupera» algo que dice que es suyo.',
      favor: { monedas: 3 },
      personalidad: { valentia: 0.7, codicia: 0.9, lealtad: 0.3, rencor: 0.6, curiosidad: 0.7, supersticion: 0.2, sociabilidad: 0.4 },
      relaciones: {
        romero: { valor: -45, vinculo: 'rival' },
        anselmo: { valor: 10 },
      },
      descripcion: 'Gata de capucha gris y dedos ligeros. Roba, pero rara vez a quien no puede permitírselo.',
    },
    {
      id: 'anselmo', nombre: 'Anselmo', genero: 'm',
      especie: 'lobo', oficio: 'viajero', rutina: 'viajero',
      zona: 'camino', x: 1160, y: 404, dir: 'abajo',
      color: '#44609e',
      tarea: 'Le ayudas a remendar las botas y a repasar el mapa de su próxima etapa.',
      personalidad: { valentia: 0.5, codicia: 0.3, lealtad: 0.8, rencor: 0.65, curiosidad: 0.5, supersticion: 0.3, sociabilidad: 0.55 },
      relaciones: {
        romero: { valor: 50, vinculo: 'amigo' },
        petra: { valor: 20 },
      },
      descripcion: 'Lobo viajero, de los que no olvidan ni un favor ni una ofensa.',
    },
    {
      id: 'petra', nombre: 'Petra', genero: 'f',
      especie: 'oso', especieNombre: 'osa', oficio: 'alcaldesa', cargo: 'alcalde', rutina: 'autoridad',
      zona: 'camino', x: 420, y: 372, dir: 'abajo',
      color: '#b8463c',
      tarea: 'Le ayudas a clavar los avisos del concejo en los postes del camino.',
      personalidad: { valentia: 0.75, codicia: 0.25, lealtad: 0.85, rencor: 0.4, curiosidad: 0.4, supersticion: 0.3, sociabilidad: 0.6 },
      relaciones: {
        lucia: { valor: 60, vinculo: 'amigo' },
        corvino: { valor: -20, vinculo: 'rival' },
      },
      descripcion: 'Osa alcaldesa, justa y testaruda. Se entera de todo lo que pasa en el camino.',
    },
    {
      id: 'lucia', nombre: 'Lucía', genero: 'f',
      especie: 'nutria', oficio: 'curandera', rutina: 'curandera',
      zona: 'bosque', x: 176, y: 408, dir: 'derecha',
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
      zona: 'claro', x: 776, y: 250, dir: 'abajo',
      color: '#7d5096',
      tarea: 'Le ayudas a ordenar huesos, plumas y piedras según las fases de la luna.',
      personalidad: { valentia: 0.45, codicia: 0.4, lealtad: 0.35, rencor: 0.55, curiosidad: 0.95, supersticion: 0.95, sociabilidad: 0.3 },
      relaciones: {
        bartolo: { valor: 15 },
      },
      descripcion: 'Cuervo ermitaño que lee el futuro en las plumas. Sabe más de lo que cuenta.',
    },
    {
      id: 'romero', nombre: 'Romero', genero: 'm',
      especie: 'zorro', oficio: 'guarda de las ruinas', cargo: 'guarda', rutina: 'guarda',
      zona: 'ruinas', x: 1016, y: 800, dir: 'izquierda',
      color: '#5c6e34',
      tarea: 'Haces la ronda con él entre las piedras antiguas.',
      personalidad: { valentia: 0.85, codicia: 0.2, lealtad: 0.7, rencor: 0.5, curiosidad: 0.45, supersticion: 0.5, sociabilidad: 0.35 },
      relaciones: {},
      descripcion: 'Zorro guarda de las ruinas. Ha atrapado a Grisela dos veces; ella se escapó las dos.',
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
      { rutina: 'campesino', m: 'campesino', f: 'campesina', zona: 'camino', x: 720, y: 444 },
      { rutina: 'lenador', m: 'leñador', f: 'leñadora', zona: 'bosque', x: 200, y: 560 },
      { rutina: 'pescador', m: 'pescador', f: 'pescadora', zona: 'bosque', x: 560, y: 776 },
      { rutina: 'artesano', m: 'artesano', f: 'artesana', zona: 'camino', x: 248, y: 420 },
      { rutina: 'posadero', m: 'mozo de la posada', f: 'moza de la posada', zona: 'camino', x: 1296, y: 402 },
      { rutina: 'buhonero', m: 'buhonero', f: 'buhonera', zona: 'camino', x: 640, y: 414 },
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
