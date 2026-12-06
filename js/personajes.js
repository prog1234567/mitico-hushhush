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
    chacal: {
      id: 'chacal', nombre: 'Chacal',
      pelaje: '#c89a56', claro: '#ecd4a6', oscuro: '#5a3e22',
      puntaCola: '#2b2016',
      orejas: 'puntiagudas', hocico: 'largo', cola: 'tupida',
    },
    caracal: {
      id: 'caracal', nombre: 'Caracal',
      pelaje: '#d48b54', claro: '#f6dec0', oscuro: '#6b3e20',
      puntaOreja: '#1a1520',
      orejas: 'triangulares', hocico: 'corto', cola: 'corta',
    },
    halcon: {
      id: 'halcon', nombre: 'Halcón',
      pelaje: '#8c6b4a', claro: '#f2e8d8', oscuro: '#4a3622',
      pico: '#d9a640',
      orejas: 'cresta', hocico: 'pico', cola: 'corta',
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
      id: 'bartolo', nombre: 'Bartolo', genero: 'm', etapa: 'adulto', familia: 'Casa Tejón',
      especie: 'tejon', oficio: 'mercader ambulante', rutina: 'mercader',
      zona: 'pueblo', casa: 'casaTejon', x: 504, y: 1512, dir: 'abajo',
      color: '#d99a3a',
      posturaGuerra: 'provecho',
      secreto: 'Tiene tratos ocultos con contrabandistas para conseguir género raro si estalla la guerra.',
      deseo: 'Ampliar su puesto hasta controlar todo el comercio de la plaza.',
      tarea: 'Le ayudas a cargar el carro y a cuadrar las cuentas del día.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.35, codicia: 0.75, lealtad: 0.6, rencor: 0.45, curiosidad: 0.6, supersticion: 0.35, sociabilidad: 0.85 },
      relaciones: {
        tobias: { valor: 80, vinculo: 'familia' },
        agata: { valor: 75, vinculo: 'familia' },
        nina: { valor: 85, vinculo: 'familia' },
        grisela: { valor: -55, vinculo: 'rival' },
        petra: { valor: 30, vinculo: 'amigo' },
      },
      descripcion: 'Tejón bigotudo con un puesto de colores en el mercado del pueblo.',
    },
    {
      id: 'tobias', nombre: 'Tobías', genero: 'm', etapa: 'joven', familia: 'Casa Tejón',
      especie: 'tejon', oficio: 'aprendiz de mercader', rutina: 'aprendiz',
      zona: 'pueblo', casa: 'casaTejon', x: 520, y: 1512, dir: 'derecha',
      color: '#7a8c3a', pelaje: '#999da4',
      posturaGuerra: 'pacifista',
      secreto: 'Le pasa comida e información de la guardia a Grisela a espaldas de su padre.',
      deseo: 'Viajar más allá del bosque sin tener que heredar el puesto de su padre.',
      tarea: 'Le enseñas a atar bien los fardos; él te enseña a regatear.',
      personalidad: { valentia: 0.55, codicia: 0.3, lealtad: 0.7, rencor: 0.2, curiosidad: 0.85, supersticion: 0.4, sociabilidad: 0.7 },
      relaciones: {
        agata: { valor: 80, vinculo: 'familia' },
        nina: { valor: 75, vinculo: 'familia' },
        grisela: { valor: 35, vinculo: 'amigo' },
      },
      descripcion: 'Hijo de Bartolo. Curioso, charlatán y amigo en secreto de la ladrona.',
    },
    {
      id: 'agata', nombre: 'Ágata', genero: 'f', etapa: 'anciano', familia: 'Casa Tejón',
      especie: 'tejon', especieNombre: 'tejona', oficio: 'hilandera', rutina: 'anciano',
      zona: 'pueblo', casa: 'casaTejon', x: 492, y: 1512, dir: 'abajo',
      color: '#8f6b56', pelaje: '#b4b7be',
      posturaGuerra: 'pacifista',
      secreto: 'Conserva cartas antiguas que demuestran que su familia comerciaba en paz con el Oasis.',
      deseo: 'Que sus nietos no tengan que vivir otra guerra como la de su juventud.',
      tarea: 'Le ayudas a devanar madejas de lana mientras te cuenta historias viejas.',
      personalidad: { valentia: 0.45, codicia: 0.2, lealtad: 0.9, rencor: 0.25, curiosidad: 0.55, supersticion: 0.6, sociabilidad: 0.75 },
      relaciones: {
        nina: { valor: 90, vinculo: 'familia' },
        olmo: { valor: 45, vinculo: 'amigo' },
      },
      descripcion: 'Abuela tejona de voz tranquila y memoria prodigiosa. No olvida cómo era el pueblo antes.',
    },
    {
      id: 'nina', nombre: 'Nina', genero: 'f', etapa: 'nino', familia: 'Casa Tejón',
      especie: 'tejon', especieNombre: 'tejona', oficio: 'niña', rutina: 'nino',
      zona: 'pueblo', casa: 'casaTejon', x: 512, y: 1520, dir: 'abajo',
      color: '#d97a9b', pelaje: '#9ca0a8',
      posturaGuerra: 'neutral',
      secreto: 'Esconde piedrecitas brillantes que encuentra cerca del mercado en una caja bajo su cama.',
      deseo: 'Que Tobías la lleve algún día a ver el lago del bosque.',
      tarea: 'Juegas con ella a contar carros en la plaza.',
      personalidad: { valentia: 0.4, codicia: 0.25, lealtad: 0.8, rencor: 0.1, curiosidad: 0.9, supersticion: 0.5, sociabilidad: 0.85 },
      relaciones: {
        pipo: { valor: 65, vinculo: 'amigo' },
        zuri: { valor: 60, vinculo: 'amigo' },
      },
      descripcion: 'Niña tejona de la Casa Tejón. Siempre anda curioseando entre los fardos de su padre.',
    },
    {
      id: 'grisela', nombre: 'Grisela', genero: 'f', etapa: 'joven', familia: 'Casa Gata',
      especie: 'gato', especieNombre: 'gata', oficio: 'ladrona', rutina: 'ladron',
      zona: 'pueblo', casa: 'casaGata', trabajo: 'escondrijo', reunion: 'plazaRota', x: 712, y: 1640, dir: 'izquierda',
      color: '#6b6f78', pelaje: '#8d8f96',
      posturaGuerra: 'provecho',
      secreto: 'Roba sobre todo para pagar las medicinas y deudas de su abuelo Olmo.',
      deseo: 'Dar un último golpe grande y sacar a su abuelo de apuros para siempre.',
      tarea: 'Vigilas la entrada del escondrijo mientras ella «recupera» algo que dice que es suyo.',
      favor: { monedas: 3 },
      personalidad: { valentia: 0.7, codicia: 0.9, lealtad: 0.3, rencor: 0.6, curiosidad: 0.7, supersticion: 0.2, sociabilidad: 0.4 },
      relaciones: {
        romero: { valor: -45, vinculo: 'rival' },
        anselmo: { valor: 10 },
        olmo: { valor: 75, vinculo: 'familia' },
      },
      descripcion: 'Gata de capucha gris y dedos ligeros. Vive con su abuelo en el pueblo, aunque pasa medio día en las ruinas.',
    },
    {
      id: 'olmo', nombre: 'Olmo', genero: 'm', etapa: 'anciano', familia: 'Casa Gata',
      especie: 'gato', oficio: 'viejo soldado', rutina: 'anciano',
      zona: 'pueblo', casa: 'casaGata', x: 726, y: 1640, dir: 'abajo',
      color: '#5a5e68', pelaje: '#a8aab2',
      posturaGuerra: 'pacifista',
      secreto: 'Desertó en la última escaramuza fronteriza al negarse a quemar un campamento del desierto.',
      deseo: 'Que Grisela deje de arriesgarse por él y encuentre una vida honrada.',
      tarea: 'Le ayudas a afilar su viejo bastón y a sentarse al sol en la plaza.',
      personalidad: { valentia: 0.75, codicia: 0.15, lealtad: 0.8, rencor: 0.3, curiosidad: 0.35, supersticion: 0.45, sociabilidad: 0.4 },
      relaciones: {
        bruno: { valor: 45, vinculo: 'amigo' },
        romero: { valor: 20 },
      },
      descripcion: 'Gato anciano con una oreja mellada. Fue soldado y odia hablar de batallas.',
    },
    {
      id: 'anselmo', nombre: 'Anselmo', genero: 'm', etapa: 'adulto', familia: 'Casa de Anselmo',
      especie: 'lobo', oficio: 'viajero', rutina: 'viajero',
      zona: 'pueblo', casa: 'casaAnselmo', reunion: 'posada', x: 808, y: 1640, dir: 'abajo',
      color: '#44609e',
      posturaGuerra: 'neutral',
      secreto: 'Ha cruzado el desierto más veces de las que admite y conoce los pasos secretos hacia el Oasis.',
      deseo: 'Encontrar un lugar donde echar raíces sin que nadie le pregunte de dónde viene.',
      tarea: 'Le ayudas a remendar las botas y a repasar el mapa de su próxima etapa.',
      personalidad: { valentia: 0.5, codicia: 0.3, lealtad: 0.8, rencor: 0.65, curiosidad: 0.5, supersticion: 0.3, sociabilidad: 0.55 },
      relaciones: {
        romero: { valor: 50, vinculo: 'amigo' },
        petra: { valor: 20 },
      },
      descripcion: 'Lobo viajero que tiene casa en el pueblo pero pasa semanas enteras por los caminos. No olvida ni un favor ni una ofensa.',
    },
    {
      id: 'petra', nombre: 'Petra', genero: 'f', etapa: 'adulto', familia: 'Casa del Concejo',
      especie: 'oso', especieNombre: 'osa', oficio: 'alcaldesa', cargo: 'alcalde', rutina: 'autoridad',
      zona: 'pueblo', casa: 'concejo', x: 648, y: 1176, dir: 'abajo',
      color: '#b8463c',
      posturaGuerra: 'partidario',
      secreto: 'Teme que Gaspar esté preparando una maniobra para quitarle la alcaldía si muestra debilidad.',
      deseo: 'Mantener el orden y demostrar que el Pueblo es fuerte frente al Oasis.',
      tarea: 'Le ayudas a clavar los avisos del concejo en el tablón de la plaza.',
      personalidad: { valentia: 0.75, codicia: 0.25, lealtad: 0.85, rencor: 0.4, curiosidad: 0.4, supersticion: 0.3, sociabilidad: 0.6 },
      relaciones: {
        lucia: { valor: 60, vinculo: 'amigo' },
        corvino: { valor: -20, vinculo: 'rival' },
        gaspar: { valor: 55, vinculo: 'familia' },
      },
      descripcion: 'Osa alcaldesa del pueblo, justa y testaruda. Se entera de todo lo que pasa en sus calles.',
    },
    {
      id: 'gaspar', nombre: 'Gaspar', genero: 'm', etapa: 'adulto', familia: 'Casa del Concejo',
      especie: 'oso', oficio: 'secretario del concejo', rutina: 'secretario',
      zona: 'pueblo', casa: 'concejo', x: 664, y: 1176, dir: 'izquierda',
      color: '#4a4e69', pelaje: '#6e5849',
      posturaGuerra: 'partidario',
      secreto: 'Anota en un cuaderno aparte los fallos de su hermana Petra para usarlos cuando llegue el momento.',
      deseo: 'Ocupar la alcaldía y dirigir el Pueblo con mano firme.',
      tarea: 'Le ayudas a ordenar actas y sellar permisos del concejo.',
      personalidad: { valentia: 0.5, codicia: 0.7, lealtad: 0.35, rencor: 0.65, curiosidad: 0.75, supersticion: 0.2, sociabilidad: 0.65 },
      relaciones: {
        fermin: { valor: 30, vinculo: 'amigo' },
        bartolo: { valor: -20, vinculo: 'rival' },
      },
      descripcion: 'Hermano de Petra y secretario del concejo. Sonríe mucho, pero mide cada palabra y ambiciona el poder.',
    },
    {
      id: 'lucia', nombre: 'Lucía', genero: 'f', etapa: 'adulto', familia: 'Casa Nutria',
      especie: 'nutria', oficio: 'curandera', rutina: 'curandera',
      zona: 'pueblo', casa: 'casaNutria', trabajo: 'lindero', x: 360, y: 1416, dir: 'derecha',
      color: '#3f8f7a',
      posturaGuerra: 'pacifista',
      secreto: 'A veces cura en secreto a viajeros y forasteros sin avisar al concejo.',
      deseo: 'Que su hijo Pipo crezca en un pueblo tranquilo y sin rencores.',
      tarea: 'Recoges con ella hierbas del lindero y las pones a secar.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.4, codicia: 0.15, lealtad: 0.75, rencor: 0.15, curiosidad: 0.7, supersticion: 0.55, sociabilidad: 0.8 },
      relaciones: {
        corvino: { valor: -30, vinculo: 'rival' },
        tobias: { valor: 25 },
        rufo: { valor: 85, vinculo: 'familia' },
        pipo: { valor: 90, vinculo: 'familia' },
        salvia: { valor: 55, vinculo: 'amigo' },
      },
      descripcion: 'Nutria curandera. Cree en las hierbas; de los augurios, no tanto.',
    },
    {
      id: 'rufo', nombre: 'Rufo', genero: 'm', etapa: 'adulto', familia: 'Casa Nutria',
      especie: 'nutria', oficio: 'leñador', rutina: 'lenador',
      zona: 'pueblo', casa: 'casaNutria', trabajo: 'aserradero', x: 374, y: 1416, dir: 'abajo',
      color: '#6b4a2f', pelaje: '#6e523a',
      posturaGuerra: 'neutral',
      secreto: 'Ha visto luces extrañas dentro del bosque cuando corta madera al anochecer, pero calla para no asustar a Lucía.',
      deseo: 'Construir un cobertizo más grande junto a los huertos para su familia.',
      tarea: 'Le ayudas a apilar troncos y a revisar el filo de su hacha.',
      personalidad: { valentia: 0.65, codicia: 0.25, lealtad: 0.8, rencor: 0.2, curiosidad: 0.35, supersticion: 0.5, sociabilidad: 0.6 },
      relaciones: {
        pipo: { valor: 85, vinculo: 'familia' },
        olmo: { valor: 25, vinculo: 'amigo' },
      },
      descripcion: 'Marido de Lucía y padre de Pipo. Nutria fuerte de brazos anchos, trabajador y de pocas vueltas.',
    },
    {
      id: 'pipo', nombre: 'Pipo', genero: 'm', etapa: 'nino', familia: 'Casa Nutria',
      especie: 'nutria', oficio: 'niño', rutina: 'nino',
      zona: 'pueblo', casa: 'casaNutria', x: 350, y: 1420, dir: 'abajo',
      color: '#5aaabb', pelaje: '#8c6b4e',
      posturaGuerra: 'neutral',
      secreto: 'Se escapa a la charca del pueblo a cazar ranas cuando debería estar en el templo.',
      deseo: 'Tener un cuchillo de madera como los guardias.',
      tarea: 'Haces barquitos de corteza con él junto a la fuente.',
      personalidad: { valentia: 0.5, codicia: 0.15, lealtad: 0.75, rencor: 0.1, curiosidad: 0.9, supersticion: 0.45, sociabilidad: 0.85 },
      relaciones: {
        zuri: { valor: 65, vinculo: 'amigo' },
      },
      descripcion: 'Hijo de Lucía y Rufo. Niño inquieto que siempre acaba con las botas llenas de barro.',
    },
    {
      id: 'corvino', nombre: 'Corvino', genero: 'm', etapa: 'anciano', familia: 'Solitarios',
      especie: 'cuervo', oficio: 'ermitaño adivino', rutina: 'ermitano',
      zona: 'montana', casa: 'lagoHelado', reunion: 'refugio', x: 1720, y: 584, dir: 'abajo',
      color: '#7d5096',
      posturaGuerra: 'neutral',
      secreto: 'Ha visto en sus visiones que el despertar del bosque no es una maldición, sino una respuesta.',
      deseo: 'Que alguien descifre los augurios antes de que el Pueblo y el Oasis se destruyan.',
      tarea: 'Le ayudas a ordenar huesos, plumas y piedras según las fases de la luna.',
      personalidad: { valentia: 0.45, codicia: 0.4, lealtad: 0.35, rencor: 0.55, curiosidad: 0.95, supersticion: 0.95, sociabilidad: 0.3 },
      relaciones: {
        bartolo: { valor: 15 },
        morgana: { valor: 45, vinculo: 'amigo' },
        valeria: { valor: 30, vinculo: 'amigo' },
      },
      descripcion: 'Cuervo ermitaño que vive junto al lago helado y lee el futuro en las plumas. Sabe más de lo que cuenta.',
    },
    {
      id: 'romero', nombre: 'Romero', genero: 'm', etapa: 'adulto', familia: 'Casa Zorro',
      especie: 'zorro', oficio: 'guarda de las ruinas', cargo: 'guarda', rutina: 'guarda',
      zona: 'pueblo', casa: 'casaZorro', trabajo: 'puertaRuinas', x: 424, y: 1512, dir: 'izquierda',
      color: '#5c6e34',
      posturaGuerra: 'partidario',
      secreto: 'Dejó escapar a Grisela la segunda vez a propósito porque sabía que su abuelo estaba enfermo.',
      deseo: 'Ascender a jefe de la guardia del pueblo cuando termine su servicio en las ruinas.',
      tarea: 'Haces la ronda con él entre las piedras antiguas.',
      personalidad: { valentia: 0.85, codicia: 0.2, lealtad: 0.7, rencor: 0.5, curiosidad: 0.45, supersticion: 0.5, sociabilidad: 0.35 },
      relaciones: {
        marta: { valor: 80, vinculo: 'familia' },
        zuri: { valor: 85, vinculo: 'familia' },
      },
      descripcion: 'Zorro guarda de las ruinas, marido de Marta. Ha atrapado a Grisela dos veces; ella se escapó las dos.',
    },
    {
      id: 'marta', nombre: 'Marta', genero: 'f', etapa: 'adulto', familia: 'Casa Zorro',
      especie: 'zorro', especieNombre: 'zorra', oficio: 'herrera', rutina: 'herrero',
      zona: 'pueblo', casa: 'casaZorro', trabajo: 'herreria', x: 438, y: 1512, dir: 'abajo',
      color: '#8a3a2e', pelaje: '#c85a32',
      posturaGuerra: 'provecho',
      secreto: 'Está forjando puntas de lanza en secreto por encargo de Gaspar antes de que el concejo apruebe nada.',
      deseo: 'Que la herrería del pueblo sea indispensable para la defensa y llenar la bolsa.',
      tarea: 'Le ayudas a avivar el fuelle de la fragua y a templar herraduras.',
      personalidad: { valentia: 0.7, codicia: 0.75, lealtad: 0.6, rencor: 0.55, curiosidad: 0.45, supersticion: 0.2, sociabilidad: 0.5 },
      relaciones: {
        zuri: { valor: 85, vinculo: 'familia' },
        bartolo: { valor: -25, vinculo: 'rival' },
        hortensia: { valor: 25, vinculo: 'amigo' },
      },
      descripcion: 'Zorra herrera de brazos llenos de hollín. Forja herramientas de labranza… y hojas afiladas si pagan bien.',
    },
    {
      id: 'zuri', nombre: 'Zuri', genero: 'f', etapa: 'nino', familia: 'Casa Zorro',
      especie: 'zorro', especieNombre: 'zorra', oficio: 'niña', rutina: 'nino',
      zona: 'pueblo', casa: 'casaZorro', x: 414, y: 1518, dir: 'abajo',
      color: '#e09a4a', pelaje: '#d67848',
      posturaGuerra: 'neutral',
      secreto: 'Ha visto a su madre esconder cajas de hierro detrás de la herrería.',
      deseo: 'Aprender a forjar un cascabel de cobre.',
      tarea: 'Le ayudas a buscar piedras bonitas por las calles empedradas.',
      personalidad: { valentia: 0.6, codicia: 0.2, lealtad: 0.8, rencor: 0.15, curiosidad: 0.85, supersticion: 0.35, sociabilidad: 0.75 },
      relaciones: {},
      descripcion: 'Hija de Romero y Marta. Lista y observadora, siempre pegada a la fragua o jugando en la plaza.',
    },

    /* ----- Fase 5 y 6A: habitantes del Hotel y del Pueblo ----- */
    {
      id: 'hortensia', nombre: 'Doña Hortensia', genero: 'f', etapa: 'adulto', familia: 'El Hotel',
      especie: 'oso', especieNombre: 'osa', oficio: 'posadera del hotel', rutina: 'posadero', trabajo: 'posada',
      hotelServicio: true,
      zona: 'pueblo', casa: 'posada', x: 872, y: 1256, dir: 'abajo',
      color: '#9a4f6e', pelaje: '#7a5a46',
      posturaGuerra: 'provecho',
      secreto: 'Guarda copia de la llave de todas las habitaciones y lee las cartas que dejan los huéspedes.',
      deseo: 'Que el Hotel del Cruce sea el centro de negocios de todo el pueblo.',
      tarea: 'Le ayudas a revisar las habitaciones y a poner orden en el comedor del hotel.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.65, codicia: 0.75, lealtad: 0.5, rencor: 0.55, curiosidad: 0.85, supersticion: 0.3, sociabilidad: 0.85 },
      relaciones: {
        lalo: { valor: 55, vinculo: 'amigo' },
        herminia: { valor: 40, vinculo: 'amigo' },
        bartolo: { valor: 35, vinculo: 'amigo' },
        mateo: { valor: 45, vinculo: 'amigo' },
      },
      descripcion: 'Osa dueña del Hotel del Cruce. Amable con quien paga puntual; implacable con los morosos y sospechosos.',
    },
    {
      id: 'lalo', nombre: 'Lalo', genero: 'm', etapa: 'joven', familia: 'El Hotel',
      especie: 'gato', oficio: 'camarero del hotel', rutina: 'camarero', trabajo: 'posada',
      hotelServicio: true,
      zona: 'pueblo', casa: 'posada', x: 888, y: 1256, dir: 'izquierda',
      color: '#4f7a9a', pelaje: '#c9a67a',
      posturaGuerra: 'neutral',
      secreto: 'Tiene deudas de juego con Ciro y a veces deja la puerta trasera del hotel mal cerrada.',
      deseo: 'Saldar sus deudas y montar algún día su propia taberna.',
      tarea: 'Le ayudas a cargar barriles hasta la bodega del hotel.',
      personalidad: { valentia: 0.35, codicia: 0.55, lealtad: 0.5, rencor: 0.25, curiosidad: 0.75, supersticion: 0.4, sociabilidad: 0.9 },
      relaciones: {
        tobias: { valor: 40, vinculo: 'amigo' },
      },
      descripcion: 'Gato joven y espabilado que sirve mesas y atiende las habitaciones del hotel.',
    },
    {
      id: 'herminia', nombre: 'Herminia', genero: 'f', etapa: 'adulto', familia: 'El Hotel',
      especie: 'gato', especieNombre: 'gata', oficio: 'posadera', rutina: 'posadero', trabajo: 'posada',
      hotelServicio: true,
      zona: 'pueblo', casa: 'casaHerminia', x: 968, y: 1240, dir: 'abajo',
      color: '#c4708a', pelaje: '#e0a060',
      posturaGuerra: 'neutral',
      secreto: 'Conoce los chismes de medio pueblo por lo que oye detrás de la barra.',
      deseo: 'Que haya paz para que sigan llegando viajeros al hotel.',
      tarea: 'Le ayudas a fregar jarras y a echar a un borracho de la posada.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.55, codicia: 0.5, lealtad: 0.6, rencor: 0.35, curiosidad: 0.8, supersticion: 0.4, sociabilidad: 0.95 },
      relaciones: {
        bartolo: { valor: 40, vinculo: 'amigo' },
        fermin: { valor: 25 },
      },
      descripcion: 'Gata posadera que trabaja codo con codo con Doña Hortensia en el hotel.',
    },
    {
      id: 'fermin', nombre: 'Fermín', genero: 'm', etapa: 'adulto', familia: 'Guardia del Pueblo',
      especie: 'lobo', oficio: 'alguacil del pueblo', cargo: 'alguacil', rutina: 'alguacil',
      zona: 'pueblo', casa: 'casaFermin', x: 904, y: 1640, dir: 'izquierda',
      color: '#44609e', pelaje: '#6b6f78',
      posturaGuerra: 'partidario',
      secreto: 'Sospecha que alguien del propio pueblo pasa información hacia las ruinas.',
      deseo: 'Mantener las calles seguras caiga quien caiga.',
      tarea: 'Haces con él la ronda por las calles y el camino real.',
      personalidad: { valentia: 0.8, codicia: 0.35, lealtad: 0.8, rencor: 0.55, curiosidad: 0.5, supersticion: 0.25, sociabilidad: 0.45 },
      relaciones: {
        petra: { valor: 55, vinculo: 'amigo' },
        grisela: { valor: -50, vinculo: 'rival' },
      },
      descripcion: 'Lobo alguacil, serio y puntilloso. En el pueblo, quien la hace la paga.',
    },
    {
      id: 'salvia', nombre: 'Salvia', genero: 'f', etapa: 'adulto', familia: 'Casa de Salvia',
      especie: 'tejon', especieNombre: 'tejona', oficio: 'boticaria', rutina: 'boticaria', trabajo: 'botica',
      zona: 'pueblo', casa: 'casaSalvia', x: 440, y: 1416, dir: 'abajo',
      color: '#3f7f6f', pelaje: '#6b7078',
      posturaGuerra: 'pacifista',
      secreto: 'Prepara en la trastienda un remedio caro pero guarda frascos de veneno bajo llave.',
      deseo: 'Tener suficientes hierbas raras para curar cualquier fiebre del pueblo.',
      tarea: 'Le ayudas a machacar raíces en el mortero y a etiquetar frascos.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.45, codicia: 0.45, lealtad: 0.75, rencor: 0.25, curiosidad: 0.8, supersticion: 0.4, sociabilidad: 0.65 },
      relaciones: {
        bruno: { valor: 40, vinculo: 'amigo' },
        bartolo: { valor: 20 },
      },
      descripcion: 'Tejona boticaria de mirada aguda. Su tienda huele a menta, alcanfor y secretos.',
    },
    {
      id: 'bruno', nombre: 'Hermano Bruno', genero: 'm', etapa: 'anciano', familia: 'El Templo',
      especie: 'lobo', oficio: 'guía espiritual', rutina: 'guiaEspiritual', trabajo: 'templo',
      zona: 'pueblo', casa: 'casaBruno', x: 408, y: 1160, dir: 'abajo',
      color: '#8e7c68', pelaje: '#c8c6c2',
      posturaGuerra: 'pacifista',
      secreto: 'Escucha confesiones de medio pueblo, incluido Gaspar, pero jamás rompe su voto de silencio.',
      deseo: 'Evitar que el odio hacia el Oasis divida también a las familias del pueblo.',
      tarea: 'Le ayudas a barrer el atrio del templo y a encender las velas.',
      personalidad: { valentia: 0.6, codicia: 0.05, lealtad: 0.9, rencor: 0.05, curiosidad: 0.55, supersticion: 0.85, sociabilidad: 0.75 },
      relaciones: {
        petra: { valor: 25 },
        nina: { valor: 40 },
        pipo: { valor: 40 },
        zuri: { valor: 40 },
      },
      descripcion: 'Lobo anciano de hábitos pardos. Guía espiritual del templo y maestro de los niños por las mañanas.',
    },
    {
      id: 'mateo', nombre: 'Mateo', genero: 'm', etapa: 'adulto', familia: 'Casa de Mateo',
      especie: 'oso', oficio: 'panadero', rutina: 'panadero', trabajo: 'panaderia',
      zona: 'pueblo', casa: 'casaMateo', x: 584, y: 1512, dir: 'arriba',
      color: '#c08a3e', pelaje: '#9a7250',
      posturaGuerra: 'partidario',
      secreto: 'Está acaparando sacos de harina esperando que la guerra suba el precio del pan.',
      deseo: 'Firmar el contrato para abastecer de pan a toda la milicia del pueblo.',
      tarea: 'Le ayudas a amasar hogazas antes del amanecer.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.55, codicia: 0.65, lealtad: 0.55, rencor: 0.4, curiosidad: 0.4, supersticion: 0.25, sociabilidad: 0.75 },
      relaciones: {
        bartolo: { valor: 35, vinculo: 'amigo' },
        gaspar: { valor: 25 },
      },
      descripcion: 'Oso panadero bonachón en apariencia, pero muy atento a cualquier negocio que traiga la guerra.',
    },
    // Desierto y Aldea del Oasis
    {
      id: 'zahira', nombre: 'Zahira', genero: 'f', etapa: 'adulto', familia: 'Caravasar del Oeste',
      especie: 'fenec', especieNombre: 'fénec', oficio: 'caravanera', rutina: 'caravanero',
      zona: 'desierto', casa: 'caravasar', x: 3208, y: 1720, dir: 'derecha',
      color: '#c9553f',
      posturaGuerra: 'provecho',
      secreto: 'Vende información sobre las rutas del Pueblo a quien mejor pague.',
      deseo: 'Que las caravanas sigan cruzando sin importar qué bandera ondee en el camino.',
      tarea: 'Le ayudas a recolocar la carga de los camellos y a sellar las tinajas de agua.',
      favor: { monedas: 3 },
      personalidad: { valentia: 0.6, codicia: 0.7, lealtad: 0.55, rencor: 0.3, curiosidad: 0.65, supersticion: 0.45, sociabilidad: 0.75 },
      relaciones: {
        anselmo: { valor: 45, vinculo: 'amigo' },
        jalil: { valor: 60, vinculo: 'familia' },
        bartolo: { valor: -15 },
        idris: { valor: 35, vinculo: 'amigo' },
      },
      descripcion: 'Fénec caravanera de orejas enormes. Compra barato en el oasis y vende caro en el pueblo.',
    },
    {
      id: 'jalil', nombre: 'Jalil', genero: 'm', etapa: 'adulto', familia: 'Caravasar del Oeste',
      especie: 'lagarto', oficio: 'guía del desierto', rutina: 'guia',
      zona: 'desierto', casa: 'caravasar', x: 3176, y: 1672, dir: 'abajo',
      color: '#d9a640',
      posturaGuerra: 'neutral',
      secreto: 'Conoce un manantial oculto bajo las dunas que podría salvar a la aldea si se seca el pozo.',
      deseo: 'Guiar viajeros en paz sin tener que esquivar patrullas.',
      tarea: 'Le ayudas a marcar con piedras el camino entre las dunas.',
      personalidad: { valentia: 0.7, codicia: 0.4, lealtad: 0.65, rencor: 0.25, curiosidad: 0.55, supersticion: 0.75, sociabilidad: 0.5 },
      relaciones: {
        ciro: { valor: -35, vinculo: 'rival' },
        hakim: { valor: 40, vinculo: 'amigo' },
      },
      descripcion: 'Lagarto guía. Conoce cada duna y jura que los espejismos a veces dicen la verdad.',
    },
    {
      id: 'sahira', nombre: 'Sahira', genero: 'f', etapa: 'adulto', familia: 'Casa de la Jefa',
      especie: 'caracal', especieNombre: 'caracal', oficio: 'jefa de la aldea', cargo: 'jefaOasis', rutina: 'jefaOasis',
      zona: 'desierto', casa: 'tiendaJefa', trabajo: 'tiendaJefa', reunion: 'pozoOasis', x: 3424, y: 1424, dir: 'abajo',
      color: '#b8463c',
      posturaGuerra: 'partidario',
      secreto: 'Sabe que los pozos secundarios están bajando de nivel y teme que la aldea no aguante otro verano sin el agua del bosque.',
      deseo: 'Asegurar el agua y el futuro de la Aldea del Oasis, por pacto o por fuerza.',
      tarea: 'Le ayudas a revisar los mapas del oasis y a repartir turnos de guardia.',
      personalidad: { valentia: 0.85, codicia: 0.25, lealtad: 0.9, rencor: 0.45, curiosidad: 0.5, supersticion: 0.35, sociabilidad: 0.65 },
      relaciones: {
        zahir: { valor: 90, vinculo: 'familia' },
        yamila: { valor: 55, vinculo: 'amigo' },
        hakim: { valor: 45, vinculo: 'amigo' },
        petra: { valor: -40, vinculo: 'rival' },
      },
      descripcion: 'Caracal firme y serena, jefa de la Aldea del Oasis. Lleva el peso del agua y de su gente.',
    },
    {
      id: 'zahir', nombre: 'Zahir', genero: 'm', etapa: 'joven', familia: 'Casa de la Jefa',
      especie: 'caracal', oficio: 'guerrero del Oasis', rutina: 'guerreroOasis',
      zona: 'desierto', casa: 'tiendaJefa', trabajo: 'cuartelOasis', reunion: 'pozoOasis', x: 3264, y: 1552, dir: 'izquierda',
      color: '#c9553f', pelaje: '#c87d48',
      posturaGuerra: 'partidario',
      secreto: 'Ha planeado una incursión nocturna hasta el puente del bosque sin pedir permiso a su madre.',
      deseo: 'Demostrar que es digno de defender el Oasis y proteger a su madre.',
      tarea: 'Entrenas con él las posturas de lanza frente al cuartel.',
      personalidad: { valentia: 0.9, codicia: 0.2, lealtad: 0.85, rencor: 0.6, curiosidad: 0.45, supersticion: 0.3, sociabilidad: 0.55 },
      relaciones: {
        kamil: { valor: 65, vinculo: 'amigo' },
        tarek: { valor: 35, vinculo: 'amigo' },
        romero: { valor: -30, vinculo: 'rival' },
      },
      descripcion: 'Hijo de Sahira. Guerrero joven e impetuoso que patrulla el límite del desierto.',
    },
    {
      id: 'yamila', nombre: 'Yamila', genero: 'f', etapa: 'adulto', familia: 'Casa del Agua',
      especie: 'fenec', especieNombre: 'fénec', oficio: 'aguadora', rutina: 'aguadora',
      zona: 'desierto', casa: 'casaAdobe1', trabajo: 'almacenAgua', reunion: 'pozoOasis', x: 3568, y: 1536, dir: 'abajo',
      color: '#367d9c', pelaje: '#e6c692',
      posturaGuerra: 'pacifista',
      secreto: 'Cada noche reserva cántaros de agua extra para las familias más pobres si llega un asedio.',
      deseo: 'Que el agua del oasis alcance para todos sin derramar una gota de sangre.',
      tarea: 'Le ayudas a sellar las tinajas del almacén y a medir el nivel del pozo.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.5, codicia: 0.15, lealtad: 0.85, rencor: 0.2, curiosidad: 0.5, supersticion: 0.55, sociabilidad: 0.8 },
      relaciones: {
        laila: { valor: 80, vinculo: 'familia' },
        omar: { valor: 90, vinculo: 'familia' },
        nadia: { valor: 65, vinculo: 'amigo' },
      },
      descripcion: 'Fénec aguadora que cuida el pozo central y el almacén de agua con celo maternal.',
    },
    {
      id: 'laila', nombre: 'Laila', genero: 'f', etapa: 'adulto', familia: 'Casa del Agua',
      especie: 'fenec', especieNombre: 'fénec', oficio: 'curandera del Oasis', rutina: 'curanderaOasis',
      zona: 'desierto', casa: 'casaAdobe1', trabajo: 'casaAdobe1', reunion: 'pozoOasis', x: 3584, y: 1584, dir: 'izquierda',
      color: '#3f8f7a', pelaje: '#d9b584',
      posturaGuerra: 'pacifista',
      secreto: 'Ha curado en secreto a un explorador del Pueblo herido por el sol y lo dejó marchar.',
      deseo: 'No tener que vendar más heridas causadas por lanzas.',
      tarea: 'Mueles con ella hojas de áloe y hierbas del oasis para preparar ungüentos.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.55, codicia: 0.1, lealtad: 0.8, rencor: 0.15, curiosidad: 0.65, supersticion: 0.45, sociabilidad: 0.75 },
      relaciones: {
        omar: { valor: 85, vinculo: 'familia' },
        lucia: { valor: 30, vinculo: 'amigo' },
        hakim: { valor: 50, vinculo: 'amigo' },
      },
      descripcion: 'Curandera del Oasis, hermana de Yamila y tía de Omar. Cree que la paz se cura como una fiebre.',
    },
    {
      id: 'omar', nombre: 'Omar', genero: 'm', etapa: 'nino', familia: 'Casa del Agua',
      especie: 'fenec', oficio: 'niño', rutina: 'ninoOasis',
      zona: 'desierto', casa: 'casaAdobe1', trabajo: 'pozoOasis', reunion: 'pozoOasis', x: 3574, y: 1592, dir: 'abajo',
      color: '#e09a4a', pelaje: '#ecd09c',
      posturaGuerra: 'neutral',
      secreto: 'Escucha detrás de las tinajas cuando Sahira y Zahir discuten sobre el bosque.',
      deseo: 'Ver algún día la lluvia caer sobre el bosque de verdad.',
      tarea: 'Juegas con él a hacer barquitos de palma en el borde del pozo.',
      personalidad: { valentia: 0.45, codicia: 0.2, lealtad: 0.8, rencor: 0.1, curiosidad: 0.9, supersticion: 0.5, sociabilidad: 0.85 },
      relaciones: {
        hakim: { valor: 65, vinculo: 'amigo' },
      },
      descripcion: 'Hijo de Yamila. Niño fénec de orejas enormes que corretea entre los camellos y el pozo.',
    },
    {
      id: 'idris', nombre: 'Idris', genero: 'm', etapa: 'adulto', familia: 'Casa del Comercio',
      especie: 'chacal', oficio: 'comerciante de caravanas', rutina: 'caravanero',
      zona: 'desierto', casa: 'casaAdobe2', trabajo: 'mercadoOasis', reunion: 'mercadoOasis', x: 3344, y: 1616, dir: 'abajo',
      color: '#d99a3a',
      posturaGuerra: 'provecho',
      secreto: 'Compra hierro a contrabandistas de las ruinas y lo revende a Tarek el doble de caro.',
      deseo: 'Controlar todas las caravanas entre el desierto y el mercado del Pueblo.',
      tarea: 'Le ayudas a contar fardos de especias y a atar alforjas en los camellos.',
      favor: { monedas: 3 },
      personalidad: { valentia: 0.5, codicia: 0.85, lealtad: 0.4, rencor: 0.4, curiosidad: 0.7, supersticion: 0.3, sociabilidad: 0.85 },
      relaciones: {
        tarek: { valor: 55, vinculo: 'amigo' },
        mirta: { valor: 35, vinculo: 'amigo' },
        bartolo: { valor: -25, vinculo: 'rival' },
      },
      descripcion: 'Chacal astuto de sonrisa fácil. Dirige el mercado de caravanas del Oasis.',
    },
    {
      id: 'tarek', nombre: 'Tarek', genero: 'm', etapa: 'adulto', familia: 'Casa del Comercio',
      especie: 'chacal', oficio: 'armero', rutina: 'armeroOasis',
      zona: 'desierto', casa: 'casaAdobe2', trabajo: 'cuartelOasis', reunion: 'mercadoOasis', x: 3632, y: 1504, dir: 'izquierda',
      color: '#7a4a30', pelaje: '#a87d44',
      posturaGuerra: 'provecho',
      secreto: 'Ha vendido un lote de puntas de lanza a un comprador desconocido que venía del oeste.',
      deseo: 'Que la demanda de acero no baje hasta que pueda retirarse rico.',
      tarea: 'Le ayudas a afilar hojas y a templar remaches de bronce.',
      personalidad: { valentia: 0.65, codicia: 0.8, lealtad: 0.45, rencor: 0.5, curiosidad: 0.4, supersticion: 0.25, sociabilidad: 0.5 },
      relaciones: {
        marta: { valor: -20, vinculo: 'rival' },
      },
      descripcion: 'Chacal armero de manos curtidas. Forja herramientas de riego y armas para el cuartel.',
    },
    {
      id: 'hakim', nombre: 'Hakim', genero: 'm', etapa: 'anciano', familia: 'Casa del Sabio',
      especie: 'lagarto', oficio: 'anciano sabio', rutina: 'ancianoOasis',
      zona: 'desierto', casa: 'casaAdobe3', trabajo: 'pozoOasis', reunion: 'pozoOasis', x: 3504, y: 1440, dir: 'abajo',
      color: '#6b5a8e', pelaje: '#8aa86e',
      posturaGuerra: 'pacifista',
      secreto: 'De joven caminó hasta el corazón del Bosque Callado y sabe que el bosque avanza cuando siente miedo o violencia.',
      deseo: 'Que los líderes escuchen al bosque antes de destruirse por sus raíces.',
      tarea: 'Le ayudas a copiar antiguos relatos sobre el despertar del bosque.',
      personalidad: { valentia: 0.5, codicia: 0.1, lealtad: 0.85, rencor: 0.15, curiosidad: 0.9, supersticion: 0.85, sociabilidad: 0.7 },
      relaciones: {
        nadia: { valor: 75, vinculo: 'familia' },
        corvino: { valor: 30, vinculo: 'amigo' },
        bruno: { valor: 35, vinculo: 'amigo' },
      },
      descripcion: 'Lagarto anciano de escamas claras. Guarda la memoria del Oasis y conoce los secretos del bosque.',
    },
    {
      id: 'nadia', nombre: 'Nadia', genero: 'f', etapa: 'adulto', familia: 'Casa del Sabio',
      especie: 'lagarto', oficio: 'hortelana', rutina: 'hortelana',
      zona: 'desierto', casa: 'casaAdobe3', trabajo: 'huertosOasis', reunion: 'pozoOasis', x: 3552, y: 1664, dir: 'abajo',
      color: '#5a8f49', pelaje: '#79a85a',
      posturaGuerra: 'pacifista',
      secreto: 'Cultiva a escondidas brotes traídos del lindero del bosque en una acequia apartada.',
      deseo: 'Ver crecer huertos verdes sin miedo a que los pisotee una tropa.',
      tarea: 'Le ayudas a abrir los surcos de riego y a recoger dátiles.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.45, codicia: 0.2, lealtad: 0.8, rencor: 0.2, curiosidad: 0.65, supersticion: 0.5, sociabilidad: 0.75 },
      relaciones: {
        rufo: { valor: 15 },
      },
      descripcion: 'Nieta de Hakim. Lagarta trabajadora que mantiene vivos los huertos junto al oasis.',
    },
    {
      id: 'kamil', nombre: 'Kamil', genero: 'm', etapa: 'joven', familia: 'Guardia del Oasis',
      especie: 'halcon', oficio: 'vigía del camino', rutina: 'vigiaOasis',
      zona: 'desierto', casa: 'casaAdobe4', trabajo: 'cuartelOasis', reunion: 'caravasar', x: 3296, y: 1712, dir: 'izquierda',
      color: '#a84e3e',
      posturaGuerra: 'partidario',
      secreto: 'Ha visto a un vecino del Pueblo rondando el puesto de vigilancia, pero aún no sabe quién es.',
      deseo: 'Interceptar a cualquier espía antes de que llegue al pozo central.',
      tarea: 'Vigilas con él desde la atalaya el horizonte del bosque.',
      personalidad: { valentia: 0.8, codicia: 0.25, lealtad: 0.85, rencor: 0.45, curiosidad: 0.75, supersticion: 0.35, sociabilidad: 0.5 },
      relaciones: {
        sahira: { valor: 55, vinculo: 'amigo' },
      },
      descripcion: 'Halcón joven de vista aguda. Vigila los caminos que unen el desierto con el bosque.',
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
    {
      id: 'basilio', nombre: 'Basilio', genero: 'm', etapa: 'anciano', familia: 'Valle Helado',
      especie: 'tejon', oficio: 'ermitaño sabio', rutina: 'ermitano',
      zona: 'montana', casa: 'cabanaMontana1', reunion: 'refugio', x: 1872, y: 384, dir: 'abajo',
      color: '#6b5a4e', pelaje: '#a8acb4',
      posturaGuerra: 'pacifista',
      secreto: 'Fue maestro de armas en su juventud, pero juró no volver a empuñar acero tras perder a su hermano en una disputa.',
      deseo: 'Enseñar disciplina y templo interior a quienes suben a la montaña.',
      tarea: 'Practicas con él respiración y equilibrio sobre la nieve helada.',
      personalidad: { valentia: 0.75, codicia: 0.1, lealtad: 0.85, rencor: 0.15, curiosidad: 0.7, supersticion: 0.5, sociabilidad: 0.5 },
      relaciones: {
        brunilda: { valor: 40, vinculo: 'amigo' },
        hakim: { valor: 35, vinculo: 'amigo' },
      },
      descripcion: 'Tejón anciano de barba blanca. Enseña a templar el cuerpo y la mente a cambio de tiempo y paciencia.',
    },
    {
      id: 'valeria', nombre: 'Valeria', genero: 'f', etapa: 'adulto', familia: 'El Santuario',
      especie: 'lobo', especieNombre: 'loba', oficio: 'guardiana del santuario', rutina: 'guardianaMontana',
      zona: 'montana', casa: 'santuario', trabajo: 'santuario', reunion: 'santuario', x: 2112, y: 240, dir: 'abajo',
      color: '#4a5e7a', pelaje: '#cfd6df',
      posturaGuerra: 'neutral',
      secreto: 'Custodia el sello antiguo bajo el santuario y cree que sellar el bosque es la única forma de salvar el valle.',
      deseo: 'Que nadie profanen la piedra del observatorio antiguo.',
      tarea: 'Limpia con ella la escarcha de las losas grabadas del santuario.',
      personalidad: { valentia: 0.85, codicia: 0.15, lealtad: 0.9, rencor: 0.3, curiosidad: 0.65, supersticion: 0.75, sociabilidad: 0.4 },
      relaciones: {
        astrid: { valor: 70, vinculo: 'amigo' },
        bruno: { valor: 25 },
      },
      descripcion: 'Loba de pelaje plateado que custodia el antiguo observatorio de la cumbre.',
    },
    {
      id: 'toribio', nombre: 'Toribio', genero: 'm', etapa: 'adulto', familia: 'Valle Helado',
      especie: 'oso', oficio: 'mercenario retirado', rutina: 'mercenario',
      zona: 'montana', casa: 'cabanaMontana2', reunion: 'refugio', x: 2016, y: 400, dir: 'izquierda',
      color: '#6b3e2e', pelaje: '#5a463a',
      posturaGuerra: 'provecho',
      secreto: 'Aún guarda su viejo peto de guerra bajo las tablas de la cabaña por si alguien paga lo suficiente.',
      deseo: 'Un último contrato bien pagado que le asegure leña y vino para diez inviernos.',
      tarea: 'Le ayudas a partir leña gruesa y a engrasar correas de cuero.',
      personalidad: { valentia: 0.9, codicia: 0.75, lealtad: 0.45, rencor: 0.4, curiosidad: 0.3, supersticion: 0.2, sociabilidad: 0.45 },
      relaciones: {
        olmo: { valor: 20 },
        zahir: { valor: 15 },
      },
      descripcion: 'Oso enorme de mirada cansada. Combatió en guerras lejanas y vende su experiencia al mejor postor.',
    },
    {
      id: 'matea', nombre: 'Matea', genero: 'f', etapa: 'adulto', familia: 'Valle Helado',
      especie: 'nutria', oficio: 'pastora de altura', rutina: 'pastor',
      zona: 'montana', casa: 'cabanaMontana1', trabajo: 'pasoNorte', reunion: 'refugio', x: 1856, y: 416, dir: 'derecha',
      color: '#8c6b4a', pelaje: '#9a7a5c',
      posturaGuerra: 'pacifista',
      secreto: 'Ha dado cobijo en su redil a dos desertores jóvenes que huían de las escaramuzas.',
      deseo: 'Que sus cabras puedan bajar al lindero sin toparse con patrullas.',
      tarea: 'Le ayudas a recoger lana y a revisar las cercas del paso del norte.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.55, codicia: 0.2, lealtad: 0.8, rencor: 0.2, curiosidad: 0.5, supersticion: 0.45, sociabilidad: 0.75 },
      relaciones: {
        lucia: { valor: 35, vinculo: 'familia' },
        nadia: { valor: 25 },
      },
      descripcion: 'Nutria abrigada con pieles de lana. Conoce cada sendero nevado y ayuda a quien llega helado.',
    },
    {
      id: 'astrid', nombre: 'Astrid', genero: 'f', etapa: 'joven', familia: 'El Santuario',
      especie: 'cuervo', especieNombre: 'cuerva', oficio: 'observadora del cielo', rutina: 'observador',
      zona: 'montana', casa: 'santuario', trabajo: 'santuario', reunion: 'santuario', x: 2128, y: 248, dir: 'arriba',
      color: '#3a4a6e',
      posturaGuerra: 'neutral',
      secreto: 'Ha anotado que las luces del bosque coinciden con las noches sin luna desde hace diez días.',
      deseo: 'Cartografiar todas las constelaciones visibles desde la cumbre.',
      tarea: 'Le ayudas a limpiar las lentes de latón y a anotar las estrellas en su cuaderno.',
      personalidad: { valentia: 0.5, codicia: 0.25, lealtad: 0.75, rencor: 0.2, curiosidad: 0.95, supersticion: 0.65, sociabilidad: 0.6 },
      relaciones: {
        corvino: { valor: 35, vinculo: 'amigo' },
      },
      descripcion: 'Cuerva joven que pasa las noches anotando el movimiento de las estrellas en el santuario.',
    },
    {
      id: 'rodrigo', nombre: 'Rodrigo', genero: 'm', etapa: 'adulto', familia: 'Valle Helado',
      especie: 'zorro', oficio: 'guía de neveros', rutina: 'cazador',
      zona: 'montana', casa: 'cabanaMontana2', trabajo: 'lagoHelado', reunion: 'refugio', x: 2032, y: 416, dir: 'abajo',
      color: '#5a7a8a', pelaje: '#d69a6a',
      posturaGuerra: 'neutral',
      secreto: 'Sabe dónde hay una veta de hielo azul que nunca se derrite, pero no se lo dice a Eloy.',
      deseo: 'Mantener abiertos los pasos de la montaña todo el invierno.',
      tarea: 'Clavas con él estacas de madera para señalar el camino cuando cae la ventisca.',
      personalidad: { valentia: 0.75, codicia: 0.35, lealtad: 0.7, rencor: 0.25, curiosidad: 0.6, supersticion: 0.35, sociabilidad: 0.6 },
      relaciones: {
        brunilda: { valor: 35, vinculo: 'amigo' },
        eloy: { valor: 20 },
      },
      descripcion: 'Zorro de pelaje claro acostumbrado a las ventiscas. Rescata a los viajeros perdidos.',
    },
    // Bosque (personajes propios)
    {
      id: 'silvana', nombre: 'Silvana', genero: 'f', etapa: 'adulto', familia: 'Guardianes del Claro',
      especie: 'zorro', especieNombre: 'zorra', oficio: 'guardabosques', rutina: 'guardabosques',
      zona: 'bosque', casa: 'lindero', trabajo: 'claro', reunion: 'claro', x: 1456, y: 1368, dir: 'derecha',
      color: '#2f6a3a', pelaje: '#c86a32',
      posturaGuerra: 'pacifista',
      secreto: 'Ha estado desviando patrullas de ambos bandos con señales falsas para que no combatan junto al claro.',
      deseo: 'Que tanto el Pueblo como el Oasis entiendan que las raíces avanzan buscando agua y equilibrio, no guerra.',
      tarea: 'Recorres con ella el lindero limpiando trampas de caza viejas.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.8, codicia: 0.15, lealtad: 0.85, rencor: 0.25, curiosidad: 0.75, supersticion: 0.6, sociabilidad: 0.55 },
      relaciones: {
        lucia: { valor: 45, vinculo: 'amigo' },
        nadia: { valor: 40, vinculo: 'amigo' },
        baldo: { valor: 75, vinculo: 'amigo' },
        romero: { valor: 20 },
      },
      descripcion: 'Zorra guardabosques de capa verde. Conoce cada claro y defiende el bosque de leñadores y soldados.',
    },
    {
      id: 'morgana', nombre: 'Morgana', genero: 'f', etapa: 'anciano', familia: 'Guardianes del Claro',
      especie: 'cuervo', especieNombre: 'cuerva', oficio: 'hechicera del claro', rutina: 'hechicera',
      zona: 'bosque', casa: 'circulo', trabajo: 'circulo', reunion: 'claro', x: 2320, y: 1776, dir: 'abajo',
      color: '#5d3a7a',
      posturaGuerra: 'neutral',
      secreto: 'Escucha al Espíritu del Bosque desde antes de que se fundara la aldea del Oasis.',
      deseo: 'Preservar el equilibrio entre la savia del bosque y los habitantes del valle.',
      tarea: 'Le ayudas a recoger musgo luminoso y agua del estanque al caer la tarde.',
      personalidad: { valentia: 0.6, codicia: 0.15, lealtad: 0.7, rencor: 0.3, curiosidad: 0.9, supersticion: 0.95, sociabilidad: 0.35 },
      relaciones: {
        hakim: { valor: 40, vinculo: 'amigo' },
        salvia: { valor: 30 },
      },
      descripcion: 'Cuerva anciana de plumas azabache que vive junto al círculo de piedras.',
    },
    {
      id: 'baldo', nombre: 'Baldo', genero: 'm', etapa: 'anciano', familia: 'Guardianes del Claro',
      especie: 'oso', oficio: 'viejo habitante del bosque', rutina: 'osoViejo',
      zona: 'bosque', casa: 'lago', trabajo: 'lago', reunion: 'lago', x: 1840, y: 1736, dir: 'abajo',
      color: '#6b4a2f', pelaje: '#6a5240',
      posturaGuerra: 'pacifista',
      secreto: 'Recuerda cuando los primeros colonos del Pueblo juraron no talar los árboles antiguos del lago.',
      deseo: 'Dormir tranquilo junto al lago sin olor a humo ni ruido de hachas.',
      tarea: 'Te sientas con él a pescar en la orilla mientras observa las luciérnagas.',
      personalidad: { valentia: 0.8, codicia: 0.05, lealtad: 0.85, rencor: 0.2, curiosidad: 0.4, supersticion: 0.6, sociabilidad: 0.4 },
      relaciones: {
        rufo: { valor: -20 },
        bruno: { valor: 35, vinculo: 'amigo' },
      },
      descripcion: 'Oso viejo de lomo grisáceo que habita el bosque desde hace décadas.',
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
    {
      id: 'reinaldo', nombre: 'Reinaldo', genero: 'm', etapa: 'adulto', familia: 'Los Rotos',
      especie: 'lobo', oficio: 'líder de los Rotos', cargo: 'liderRotos', rutina: 'liderRotos',
      zona: 'ruinas', casa: 'guaridaRotos', trabajo: 'guaridaRotos', reunion: 'plazaRota', x: 1384, y: 2864, dir: 'abajo',
      color: '#3e3548', pelaje: '#5a5e68',
      posturaGuerra: 'provecho',
      secreto: 'Protege a los desheredados de las ruinas porque fue expulsado injustamente del Pueblo años atrás.',
      deseo: 'Que ningún guardia vuelva a poner un pie en las ruinas sin pagar peaje.',
      tarea: 'Le ayudas a revisar las barricadas de la plaza rota.',
      personalidad: { valentia: 0.85, codicia: 0.65, lealtad: 0.75, rencor: 0.8, curiosidad: 0.5, supersticion: 0.25, sociabilidad: 0.55 },
      relaciones: {
        mirta: { valor: 55, vinculo: 'amigo' },
        ciro: { valor: 60, vinculo: 'amigo' },
        fermin: { valor: -70, vinculo: 'rival' },
        petra: { valor: -45, vinculo: 'rival' },
      },
      descripcion: 'Lobo cicatrizado que dirige a los Rotos desde la guarida de las ruinas. Duro, pero fiel a los suyos.',
    },
    {
      id: 'malcor', nombre: 'Malcor', genero: 'm', etapa: 'adulto', familia: 'Los Rotos',
      especie: 'cuervo', oficio: 'traficante de armas', rutina: 'traficante',
      zona: 'ruinas', casa: 'mercadoNegro', trabajo: 'mercadoNegro', reunion: 'mercadoNegro', x: 2048, y: 2592, dir: 'izquierda',
      color: '#4a3038',
      posturaGuerra: 'provecho',
      secreto: 'Vende cajas de lanzas y cuchillos tanto a emisarios de Gaspar como a hombres de Idris.',
      deseo: 'Que la guerra dure lo bastante para doblar sus ganancias antes de marcharse.',
      tarea: 'Le ayudas a envolver fardos de hierro en tela aceitada.',
      favor: { monedas: 4 },
      personalidad: { valentia: 0.6, codicia: 0.95, lealtad: 0.25, rencor: 0.5, curiosidad: 0.7, supersticion: 0.2, sociabilidad: 0.65 },
      relaciones: {
        idris: { valor: 40, vinculo: 'amigo' },
        bartolo: { valor: 30, vinculo: 'amigo' },
        tarek: { valor: 25 },
        marta: { valor: 25 },
      },
      descripcion: 'Cuervo de abrigo oscuro que abastece de armas a ambos bandos desde el mercado negro.',
    },
    {
      id: 'fabiola', nombre: 'Fabiola', genero: 'f', etapa: 'adulto', familia: 'Los Rotos',
      especie: 'zorro', especieNombre: 'zorra', oficio: 'falsificadora', rutina: 'falsificador',
      zona: 'ruinas', casa: 'biblioteca', trabajo: 'mercadoNegro', reunion: 'plazaRota', x: 1624, y: 2740, dir: 'derecha',
      color: '#5a4a6e', pelaje: '#b86842',
      posturaGuerra: 'provecho',
      secreto: 'Ha copiado sellos del concejo y cartas antiguas que revelan quién aviva el conflicto desde la sombra.',
      deseo: 'Encontrar en la biblioteca hundida el texto original del pacto del valle.',
      tarea: 'Le ayudas a mezclar tintas y a prensar papel húmedo.',
      personalidad: { valentia: 0.45, codicia: 0.7, lealtad: 0.45, rencor: 0.4, curiosidad: 0.9, supersticion: 0.35, sociabilidad: 0.5 },
      relaciones: {
        gaspar: { valor: 20 },
        reinaldo: { valor: 45, vinculo: 'amigo' },
      },
      descripcion: 'Zorra de dedos manchados de tinta. Falsifica salvoconductos, sellos y documentos viejos.',
    },
    {
      id: 'severo', nombre: 'Severo', genero: 'm', etapa: 'adulto', familia: 'Los Rotos',
      especie: 'tejon', oficio: 'curandero clandestino', rutina: 'curanderoClandestino',
      zona: 'ruinas', casa: 'tuneles', trabajo: 'tuneles', reunion: 'mercadoNegro', x: 1792, y: 2752, dir: 'abajo',
      color: '#3a5a52', pelaje: '#6e727a',
      posturaGuerra: 'neutral',
      secreto: 'Cura a los heridos que no pueden pisar la botica del Pueblo ni la tienda de Laila sin hacer preguntas.',
      deseo: 'Conseguir suficientes vendajes y hierbas para que nadie muera en los túneles.',
      tarea: 'Hierves con él agua y vendas en su refugio subterráneo.',
      favor: { provisiones: 1 },
      personalidad: { valentia: 0.6, codicia: 0.3, lealtad: 0.7, rencor: 0.3, curiosidad: 0.65, supersticion: 0.3, sociabilidad: 0.4 },
      relaciones: {
        salvia: { valor: -25 },
        grisela: { valor: 45, vinculo: 'amigo' },
      },
      descripcion: 'Tejón serio que atiende heridas y envenenamientos en los túneles caídos.',
    },
    {
      id: 'pica', nombre: 'Pica', genero: 'f', etapa: 'joven', familia: 'Los Rotos',
      especie: 'gato', especieNombre: 'gata', oficio: 'carterista', rutina: 'carterista',
      zona: 'ruinas', casa: 'plazaRota', trabajo: 'plazaRota', reunion: 'plazaRota', x: 2040, y: 2624, dir: 'izquierda',
      color: '#6e527a', pelaje: '#4e525c',
      posturaGuerra: 'neutral',
      secreto: 'Roba solo para mantener a su hermano pequeño lejos de los reclutadores.',
      deseo: 'Juntar suficientes monedas para comprar una casa pequeña fuera de las ruinas.',
      tarea: 'Vigilas los arcos rotos mientras ella mueve sus cosas de escondite.',
      personalidad: { valentia: 0.6, codicia: 0.75, lealtad: 0.6, rencor: 0.35, curiosidad: 0.8, supersticion: 0.25, sociabilidad: 0.65 },
      relaciones: {
        nico: { valor: 75, vinculo: 'amigo' },
        grisela: { valor: 50, vinculo: 'amigo' },
      },
      descripcion: 'Gata ágil y desconfiada que sobrevive a base de pequeños hurtos en la plaza rota.',
    },
    {
      id: 'nico', nombre: 'Nico', genero: 'm', etapa: 'joven', familia: 'Los Rotos',
      especie: 'fenec', oficio: 'carterista', rutina: 'carterista',
      zona: 'ruinas', casa: 'guaridaRotos', trabajo: 'plazaRota', reunion: 'guaridaRotos', x: 1408, y: 2880, dir: 'derecha',
      color: '#8a6442', pelaje: '#cfa874',
      posturaGuerra: 'neutral',
      secreto: 'Conoce un pasadizo entre los escombros por el que escapa cuando llega la guardia.',
      deseo: 'No tener que pasar hambre otro invierno.',
      tarea: 'Le ayudas a desatascar una reja oxidada entre los escombros.',
      personalidad: { valentia: 0.55, codicia: 0.7, lealtad: 0.65, rencor: 0.3, curiosidad: 0.85, supersticion: 0.4, sociabilidad: 0.7 },
      relaciones: {
        reinaldo: { valor: 50 },
      },
      descripcion: 'Fénec joven que llegó perdido del desierto y acabó bajo el amparo de los Rotos.',
    },
    {
      id: 'silvio', nombre: 'Silvio', genero: 'm', etapa: 'adulto', familia: 'Los Rotos',
      especie: 'cuervo', oficio: 'chivato', rutina: 'chivato',
      zona: 'ruinas', casa: 'plazaRota', trabajo: 'puertaRuinas', reunion: 'plazaRota', x: 2184, y: 2440, dir: 'arriba',
      color: '#5a5a4e',
      posturaGuerra: 'provecho',
      secreto: 'Vende chivatazos a Romero a cambio de inmunidad cuando la cosa se pone fea.',
      deseo: 'Estar siempre del lado que gana sin arriesgar el pellejo.',
      tarea: 'Te pones a observar con él quién entra y sale por el arco de las ruinas.',
      personalidad: { valentia: 0.25, codicia: 0.85, lealtad: 0.15, rencor: 0.45, curiosidad: 0.9, supersticion: 0.3, sociabilidad: 0.75 },
      relaciones: {
        romero: { valor: 15 },
        ciro: { valor: -20 },
      },
      descripcion: 'Cuervo nervioso que lo oye todo y vende secretos al mejor postor.',
    },
    {
      id: 'dalia', nombre: 'Dalia', genero: 'f', etapa: 'adulto', familia: 'Los Rotos',
      especie: 'gato', especieNombre: 'gata', oficio: 'vigía de los túneles', rutina: 'saqueador',
      zona: 'ruinas', casa: 'tuneles', trabajo: 'tuneles', reunion: 'guaridaRotos', x: 1768, y: 2776, dir: 'derecha',
      color: '#4f5e7a', pelaje: '#7a7e88',
      posturaGuerra: 'neutral',
      secreto: 'Vigila los túneles para evitar que los guardias entren por sorpresa en la guarida.',
      deseo: 'Vivir tranquila bajo piedra firme sin que la persigan.',
      tarea: 'Revisas con ella las antorchas de la entrada de los túneles.',
      personalidad: { valentia: 0.75, codicia: 0.5, lealtad: 0.75, rencor: 0.4, curiosidad: 0.55, supersticion: 0.35, sociabilidad: 0.45 },
      relaciones: {
        reinaldo: { valor: 65, vinculo: 'amigo' },
        severo: { valor: 50, vinculo: 'amigo' },
      },
      descripcion: 'Gata vigía que controla quién entra y sale de los túneles caídos.',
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
