'use strict';
/* =====================================================================
 * datos-vida-ambiental.js — DATOS de la vida ambiental (fase 9C): lo que
 * se VE cuando no pasa ningún evento.
 *
 * Aquí SOLO hay datos. La lógica está en:
 *   vida-ambiental.js → oficios visibles, corros y burbujas, niños que
 *                       juegan, día de mercado, luto, guerra visible,
 *                       justicia visible, consecuencias, figurantes
 *   animales.js       → animales de ambiente y su comportamiento
 *   clima.js          → clima dinámico, viento, amanecer, luna
 * Los números de ajuste están en config-mundo.js (vidaAmbiental, clima).
 *
 * Todo es PRESENTACIÓN: ningún dato de aquí cambia lo que pasa en la
 * partida (salvo CLIMAS, que algunos eventos piden: ver events.js, clave
 * «clima»). Coordenadas en PÍXELES del mundo.
 *
 * ---------------------------------------------------------------------
 * CÓMO AÑADIR…
 *   …UN OFICIO: una entrada en OFICIOS (copia uno parecido) y su rutina
 *     en POR_RUTINA (rutina de DatosVida.RUTINAS → id del oficio). Las
 *     herramientas que ya se dibujan están en vida-ambiental.js
 *     (HERRAMIENTAS): martillo, pala, hacha, regadera, cubo, cayado,
 *     mortero, bandeja, lanza, saco, cana, pico, sierra, escoba, libro,
 *     huso, farol, cuenco, jarra, pancarta, arco. Los efectos: chispas,
 *     humo, astillas, agua, hierbas, serrin, magia, notas, polvo, vapor.
 *     Prueba: Depuracion.oficios() y Depuracion.verOficio('marta').
 *   …UN ANIMAL: una ficha en ANIMALES (comportamiento) y su dibujo en
 *     animales.js (DIBUJOS, mismo id). Para que salga: una MANADA (sitio
 *     fijo) o una entrada en ESPONTANEOS (aparece cerca de ti en su bioma).
 *     Prueba: Depuracion.animales().
 *   …UN CLIMA: una ficha en CLIMAS y su peso en CLIMA_BIOMA. Las claves
 *     de efecto que entiende clima.js están en la cabecera de CLIMAS.
 *     Prueba: Depuracion.clima('granizo').
 * ===================================================================== */

const DatosVidaAmbiental = (() => {

  /* -------------------------------------------------------------------
   * OFICIOS VISIBLES. Lo que hace un vecino cuando su acción es
   * «trabajar» y está en su sitio de trabajo.
   *   nombre       para la depuración
   *   herramienta  lo que lleva en la mano (ver cabecera)
   *   ciclo        s de cada golpe / gesto
   *   efecto       partículas en cada golpe (ver cabecera)
   *   gesto        golpe (sube y baja) · agacharse · arrodillarse ·
   *                remover (círculos) · pregonar · patrulla · vigia ·
   *                vaiven (va y viene) · sentado · balanceo
   *   puesto       dónde se pone:
   *                  { edificio: 'herreria', dx, dy }  junto a un edificio (DatosPueblos)
   *                  { decorado: 'pozo', dx, dy, max } el decorado de ese tipo más cercano
   *                  (sin puesto: donde ya está)
   *   dir          hacia dónde mira mientras trabaja
   *   prop         objeto que se pone a su lado: yunque, mesa, tocon,
   *                surcos, caldero, cesta, muneco, atril, sacos
   *   vaiven       px que recorre si va y viene (patrulla, servir, cargar)
   *   frases       (opcional) id de FRASES que dice de vez en cuando
   *   alterna      otro oficio con el que se turna (amasar ↔ sacar pan)
   *   noche        true: también trabaja de noche (si su rutina lo manda)
   * ------------------------------------------------------------------- */
  const OFICIOS = {
    forja: {
      nombre: 'martillear en el yunque', herramienta: 'martillo', ciclo: 0.75, gesto: 'golpe', efecto: 'chispas',
      puesto: { edificio: 'herreria', dx: 26, dy: 9 }, dir: 'izquierda', luz: [255, 150, 70],
    },
    forjaOasis: {
      nombre: 'templar lanzas', herramienta: 'martillo', ciclo: 0.9, gesto: 'golpe', efecto: 'chispas',
      puesto: { edificio: 'cuartelOasis', dx: 30, dy: 10 }, dir: 'izquierda', prop: 'yunque', luz: [255, 150, 70],
    },
    amasar: {
      nombre: 'amasar', herramienta: null, ciclo: 1.1, gesto: 'remover', efecto: 'polvo',
      puesto: { edificio: 'panaderia', dx: -16, dy: 10 }, dir: 'derecha', prop: 'mesa', alterna: 'hornear',
    },
    hornear: {
      nombre: 'sacar pan del horno', herramienta: 'pala', ciclo: 2.4, gesto: 'golpe', efecto: 'humo',
      puesto: { edificio: 'panaderia', dx: -16, dy: 10 }, dir: 'derecha', prop: 'mesa', alterna: 'amasar', humoChimenea: true,
    },
    talar: { nombre: 'cortar troncos', herramienta: 'hacha', ciclo: 1.05, gesto: 'golpe', efecto: 'astillas', dir: 'derecha', prop: 'tocon' },
    regar: { nombre: 'regar', herramienta: 'regadera', ciclo: 2.2, gesto: 'balanceo', efecto: 'agua', dir: 'derecha', prop: 'surcos', alterna: 'cosechar' },
    cosechar: { nombre: 'cosechar', herramienta: null, ciclo: 1.6, gesto: 'agacharse', efecto: 'hierbas', dir: 'abajo', prop: 'cesta', alterna: 'regar' },
    pozo: {
      nombre: 'sacar agua del pozo', herramienta: 'cubo', ciclo: 2.6, gesto: 'golpe', efecto: 'agua',
      puesto: { decorado: 'pozo', dx: 14, dy: 4, max: 260 }, dir: 'izquierda',
    },
    pastorear: { nombre: 'cuidar el rebaño', herramienta: 'cayado', ciclo: 3, gesto: 'vaiven', vaiven: 34, rebano: 'oveja' },
    pastorearCabras: { nombre: 'cuidar las cabras', herramienta: 'cayado', ciclo: 3, gesto: 'vaiven', vaiven: 34, rebano: 'cabra' },
    hierbas: { nombre: 'mezclar hierbas', herramienta: 'mortero', ciclo: 0.9, gesto: 'remover', efecto: 'hierbas', dir: 'abajo', prop: 'caldero' },
    hierbasBotica: {
      nombre: 'mezclar hierbas', herramienta: 'mortero', ciclo: 0.9, gesto: 'remover', efecto: 'hierbas',
      puesto: { edificio: 'botica', dx: 20, dy: 9 }, dir: 'abajo', prop: 'caldero',
    },
    pregonar: {
      nombre: 'atender y pregonar', herramienta: null, ciclo: 2, gesto: 'pregonar', frases: 'pregon',
      puesto: { decorado: 'puesto', dx: 0, dy: 14, max: 140, otros: ['tienda', 'tiendaNegra'] }, dir: 'abajo',
    },
    servir: {
      nombre: 'servir mesas', herramienta: 'bandeja', ciclo: 3.2, gesto: 'vaiven', vaiven: 30,
      puesto: { edificio: 'hotel', dx: 0, dy: 22 }, frases: 'servir',
    },
    servirOasis: {
      nombre: 'servir té', herramienta: 'bandeja', ciclo: 3.2, gesto: 'vaiven', vaiven: 30,
      puesto: { edificio: 'posadaOasis', dx: 0, dy: 20 }, frases: 'servir',
    },
    patrullar: { nombre: 'patrullar', herramienta: 'lanza', ciclo: 4, gesto: 'patrulla', vaiven: 60, noche: true, farolNoche: true },
    vigilar: { nombre: 'vigilar', herramienta: 'lanza', ciclo: 2.5, gesto: 'vigia', noche: true, farolNoche: true },
    caravana: {
      nombre: 'cargar y descargar camellos', herramienta: 'saco', ciclo: 3.4, gesto: 'vaiven', vaiven: 22,
      prop: 'sacos', camello: true,
    },
    pescar: { nombre: 'pescar', herramienta: 'cana', ciclo: 4, gesto: 'sentado', efecto: 'ondas', dir: 'abajo' },
    picar: { nombre: 'picar piedra', herramienta: 'pico', ciclo: 0.95, gesto: 'golpe', efecto: 'chispasPiedra', dir: 'derecha' },
    serrar: {
      nombre: 'serrar tablas', herramienta: 'sierra', ciclo: 0.5, gesto: 'balanceo', efecto: 'serrin',
      puesto: { edificio: 'taller', dx: -14, dy: 9 }, dir: 'derecha', prop: 'tablas',
    },
    rezar: { nombre: 'rezar', herramienta: 'libro', ciclo: 4, gesto: 'arrodillarse', efecto: 'luz', puesto: { edificio: 'templo', dx: 0, dy: 12 }, dir: 'arriba' },
    barrer: { nombre: 'barrer', herramienta: 'escoba', ciclo: 1, gesto: 'balanceo', efecto: 'polvo', dir: 'izquierda' },
    escribir: { nombre: 'llevar las cuentas', herramienta: 'libro', ciclo: 3, gesto: 'balanceo', dir: 'abajo', prop: 'atril' },
    hilar: { nombre: 'hilar', herramienta: 'huso', ciclo: 1.2, gesto: 'sentado', dir: 'abajo' },
    magia: { nombre: 'hacer conjuros', herramienta: null, ciclo: 1.4, gesto: 'remover', efecto: 'magia', dir: 'abajo', prop: 'caldero', noche: true },
    observar: { nombre: 'mirar el cielo', herramienta: 'libro', ciclo: 4, gesto: 'vigia', noche: true },
    contrabando: { nombre: 'mover cajas', herramienta: 'saco', ciclo: 3, gesto: 'vaiven', vaiven: 18, prop: 'sacos', frases: 'pregonNegro', noche: true },
  };

  /* Rutina (DatosVida.RUTINAS) → oficio visible */
  const POR_RUTINA = {
    herrero: 'forja', armeroOasis: 'forjaOasis', panadero: 'amasar', lenador: 'talar',
    campesino: 'regar', hortelana: 'regar', aguadora: 'pozo', pastor: 'pastorearCabras',
    boticaria: 'hierbasBotica', curandera: 'hierbas', curanderaOasis: 'hierbas', curanderoClandestino: 'hierbas',
    mercader: 'pregonar', buhonero: 'pregonar', traficante: 'pregonar', falsificador: 'escribir',
    contrabandista: 'contrabando', posadero: 'servir', camarero: 'servir',
    alguacil: 'patrullar', guarda: 'vigilar', guerreroOasis: 'patrullar', vigiaOasis: 'vigilar',
    guardianaMontana: 'vigilar', guardabosques: 'patrullar', mercenario: 'vigilar', cazador: 'patrullar',
    caravanero: 'caravana', pescador: 'pescar', minero: 'picar', artesano: 'serrar',
    guiaEspiritual: 'rezar', aprendiz: 'barrer', secretario: 'escribir', autoridad: 'escribir',
    jefaOasis: 'escribir', hechicera: 'magia', observador: 'observar', saqueador: 'picar',
    liderRotos: 'vigilar', carterista: 'barrer', chivato: 'vigilar', guia: 'vigilar',
  };
  /* Excepciones por zona (la posadera de Qasira sirve té en su posada) */
  const POR_RUTINA_ZONA = {
    desierto: { posadero: 'servirOasis', camarero: 'servirOasis', pastor: 'pastorear' },
    pueblo: { pastor: 'pastorear' },
  };

  /* -------------------------------------------------------------------
   * FRASES de las burbujas (cortas: caben unas 40 letras).
   * Marcadores: {jugador} tu nombre · {otro} con quien habla ·
   *   {muerto} alguien que ha muerto · {a} {b} gente de un rumor ·
   *   {pueblo} el nombre del pueblo
   * ------------------------------------------------------------------- */
  const FRASES = {
    saludo: ['¡Buenos días!', '¿Qué tal la familia?', '¡Cuánto tiempo!', 'Hoy hace buen día.', '¿Vienes del mercado?'],
    amigos: ['¿Nos vemos luego en la posada?', 'Te guardé un trozo de queso.', '¡Qué alegría verte!', 'Mañana te ayudo con eso.'],
    familia: ['¿Has comido algo?', 'Recoge eso antes de cenar.', 'Abrígate, que refresca.', 'Mamá te estaba buscando.'],
    roces: ['No me hables, {otro}.', 'Tú y yo ya sabemos lo que hay.', 'Ni se te ocurra.', 'Ya hablaremos tú y yo.'],
    respuesta: ['Ya ves.', 'Eso dicen.', '¡No me digas!', 'Calla, que nos oyen.', 'Puede ser.', 'Qué cosas.', 'Ojalá.', 'Mmm…'],
    guerra: {
      pazTensa: ['Dicen que en {otroPueblo} afilan lanzas.', 'Ojalá no llegue la sangre al río.', 'Mucho soldado se ve últimamente.'],
      escaramuzas: ['Otra refriega en el camino real.', 'Mi primo no ha vuelto del bosque.', 'Esto se pone feo.'],
      guerraAbierta: ['¡Estamos en guerra!', 'Esta noche dormiré con un ojo abierto.', 'Hay humo en el horizonte.'],
      desenlace: ['Por fin se acabó.', 'A ver qué queda en pie.', 'Hay que reconstruir.'],
    },
    luto: ['Aún no me creo lo de {muerto}.', 'Pobre {muerto}…', 'Le echo de menos.', 'Hay que llevarle flores.'],
    duelo: ['Descansa, {muerto}.', 'Que el bosque te guarde.', 'Siempre te recordaremos.', '…'],
    rumor: ['¿Sabes lo de {a}?', 'Dicen que {a} y {b} se pelearon.', 'Me han contado algo de {a}…', 'No te lo vas a creer.'],
    bosque: {
      dormido: ['El bosque está muy callado.', 'Ni un pájaro se oye hoy.', 'Raro silencio, ¿no?'],
      despierto: ['Anoche los árboles brillaban.', 'Las raíces se mueven, te lo juro.', 'El bosque está despertando.'],
    },
    jugador: {
      bien: ['{jugador} es buena gente.', 'Ese {jugador} nos ayudó mucho.', 'Me fío de {jugador}.'],
      mal: ['Ojo con {jugador}.', 'No me gusta ese {jugador}.', '{jugador} trae problemas.'],
      neutro: ['¿Quién es ese forastero?', 'Hay un forastero por aquí.', '¿Has visto a {jugador}?'],
    },
    clima: {
      lluvia: ['Menudo aguacero.', 'Me he calado hasta los huesos.', 'Buena lluvia para los huertos.'],
      tormenta: ['¡Qué truenos!', 'Mejor nos metemos dentro.', 'El cielo está furioso.'],
      niebla: ['No veo ni mis pies.', 'Esta niebla me da escalofríos.'],
      nevada: ['Qué frío hace hoy.', 'La nieve cubre el paso.'],
      ventisca: ['¡No se ve nada!', 'Este viento corta la cara.'],
      arena: ['¡Tápate la cara!', 'La arena se mete en todo.'],
      calor: ['Qué calor, por los dioses.', 'Necesito agua fresca.'],
      viento: ['Qué ventolera.', 'Se me vuela el sombrero.'],
    },
    mercado: ['¡Hoy hay mercado!', 'Han venido de muy lejos.', 'He visto cosas rarísimas.', 'Todo está carísimo.'],
    emocion: {
      miedo: ['Tengo un mal presentimiento.', 'No salgas de noche.', '¿Has oído eso?'],
      rabia: ['¡Estoy harto!', 'Esto no va a quedar así.', 'Me hierve la sangre.'],
      tristeza: ['Qué días más grises.', 'No tengo ganas de nada.'],
      alegria: ['¡Qué buen día!', 'Hoy todo me sale bien.', '¡Ja, ja, ja!'],
    },
    escasez: ['No queda agua en el pozo.', 'El pan está por las nubes.', 'Vamos a pasar hambre.'],
    noche: ['Ya es tarde.', 'Una más y a casa.', '¡A tu salud!', 'Qué bien entra esto.'],
    fiesta: ['¡A bailar!', '¡Viva {pueblo}!', '¡Otra canción!', '¡Qué fiesta!'],
    pregon: ['¡Fruta fresca!', '¡Barato, barato!', '¡Pasen y vean!', '¡Lo mejor de {pueblo}!', '¡Últimas piezas!'],
    pregonDesierto: ['¡Dátiles dulces!', '¡Telas del este!', '¡Especias, especias!', '¡Agua fresca del pozo!'],
    pregonNegro: ['Psst… ¿buscas algo?', 'Sin preguntas.', 'Género especial…'],
    raros: ['¡Traído de muy lejos!', '¡Pieza única!', '¡Esto no lo verás nunca más!'],
    regateoCliente: ['¿Tanto por esto?', 'Te doy la mitad.', 'En la otra tienda es más barato.', 'Vale, me lo llevo.'],
    regateoVendedor: ['¡Es un precio justo!', 'Por ser tú, una moneda menos.', '¡Me arruinas!', 'Trato hecho.'],
    servir: ['¿Otra ronda?', '¡Marchando!', 'Aquí tiene.', 'Cuidado, que quema.'],
    protestaPaz: ['¡Queremos paz!', '¡Basta de guerra!', '¡Nuestros hijos no!'],
    protestaEscasez: ['¡Agua para todos!', '¡Pan para el pueblo!', '¡Queremos comer!'],
    concejo: ['¡Vota a {a}!', '¡{a} es lo que necesitamos!', '¡Orden, orden!', 'Que hable el pueblo.'],
    soldados: ['¡Firmes!', '¡Uno, dos!', 'Atentos al bosque.', 'Sin novedad.', '¡Otra vez!'],
    buscado: ['¿Has visto a {jugador}?', 'Buscamos a {jugador}.', 'Hay recompensa por {jugador}.'],
    ninos: ['¡Te pillé!', '¡No me pillas!', '¡Pásamela!', '¡Otra vez!', '¡Ja, ja!', '¡Me toca!'],
    animal: ['¡Qué gatito!', 'Fuera de aquí, bicho.', '¡Mira, un ciervo!'],
    refugio: ['¡Rápido, adentro!', '¡Cierra la puerta!', 'Algo se acerca…'],
  };

  /* -------------------------------------------------------------------
   * JUEGOS DE NIÑOS (siempre amables: nunca hay daño)
   *   tipo: corretear · pillar (persecución entre dos) · comba · pelota · rayuela
   * ------------------------------------------------------------------- */
  const JUEGOS = ['corretear', 'pillar', 'comba', 'pelota', 'rayuela'];

  /* -------------------------------------------------------------------
   * ANIMALES (el dibujo de cada uno está en animales.js, DIBUJOS)
   *   vel       px/s andando · huir: px/s al escapar
   *   miedo     px: si te acercas así, se aparta (0 = no huye)
   *   noche     duerme | activo | solo (solo sale de noche) | dia (de noche no está)
   *   vuela     escapa volando (pájaros) · agua: vive en el agua (peces)
   *   salta     se mueve a saltos · lejano: se queda siempre lejos de ti
   *   radio     px que se aleja de su sitio · sombra: ancho de su sombra
   * ------------------------------------------------------------------- */
  const ANIMALES = {
    gallina:    { nombre: 'gallina', vel: 14, huir: 46, miedo: 34, noche: 'duerme', radio: 40, sombra: 3, picotea: true },
    perro:      { nombre: 'perro', vel: 26, huir: 50, miedo: 0, noche: 'duerme', radio: 70, sombra: 5, cola: true },
    gato:       { nombre: 'gato', vel: 18, huir: 60, miedo: 40, noche: 'activo', radio: 50, sombra: 4 },
    oveja:      { nombre: 'oveja', vel: 10, huir: 30, miedo: 26, noche: 'duerme', radio: 46, sombra: 6, pasta: true },
    cabra:      { nombre: 'cabra montesa', vel: 14, huir: 52, miedo: 44, noche: 'duerme', radio: 60, sombra: 5, pasta: true, salta: true },
    vaca:       { nombre: 'vaca', vel: 8, huir: 20, miedo: 18, noche: 'duerme', radio: 40, sombra: 9, pasta: true },
    camello:    { nombre: 'camello', vel: 10, huir: 16, miedo: 0, noche: 'duerme', radio: 40, sombra: 9, pasta: true },
    escarabajo: { nombre: 'escarabajo', vel: 6, huir: 12, miedo: 14, noche: 'dia', radio: 30, sombra: 1 },
    ciervo:     { nombre: 'ciervo', vel: 16, huir: 80, miedo: 90, noche: 'duerme', radio: 90, sombra: 7, pasta: true },
    ardilla:    { nombre: 'ardilla', vel: 30, huir: 70, miedo: 46, noche: 'dia', radio: 40, sombra: 2, salta: true },
    pajaro:     { nombre: 'pájaro', vel: 12, huir: 90, miedo: 40, noche: 'dia', radio: 40, sombra: 1, vuela: true, salta: true, picotea: true },
    mariposa:   { nombre: 'mariposa', vel: 14, huir: 20, miedo: 0, noche: 'dia', radio: 50, sombra: 0, revolotea: true },
    rana:       { nombre: 'rana', vel: 20, huir: 50, miedo: 30, noche: 'activo', radio: 30, sombra: 2, salta: true, orilla: true },
    pez:        { nombre: 'pez', vel: 12, huir: 30, miedo: 24, noche: 'activo', radio: 40, sombra: 0, agua: true },
    ave:        { nombre: 'águila', vel: 30, huir: 30, miedo: 0, noche: 'dia', radio: 120, sombra: 4, planea: true },
    cuervo:     { nombre: 'cuervo', vel: 12, huir: 80, miedo: 50, noche: 'activo', radio: 50, sombra: 2, vuela: true, salta: true, picotea: true },
    rata:       { nombre: 'rata', vel: 26, huir: 70, miedo: 50, noche: 'activo', radio: 40, sombra: 2 },
    lobo:       { nombre: 'lobo', vel: 22, huir: 60, miedo: 150, noche: 'solo', radio: 60, sombra: 6, lejano: true, ojos: true },
  };

  /* -------------------------------------------------------------------
   * MANADAS: animales que viven en un sitio fijo.
   *   especie, x, y, n (cuántos) · zona (para la depuración)
   *   sigue: 'pastor' → si hay un pastor trabajando cerca, el rebaño va con él
   * ------------------------------------------------------------------- */
  const MANADAS = [
    // Robledo
    { especie: 'gallina', x: 520, y: 1540, n: 4, zona: 'pueblo' },
    { especie: 'gallina', x: 380, y: 1450, n: 3, zona: 'pueblo' },
    { especie: 'gallina', x: 840, y: 1670, n: 3, zona: 'pueblo' },
    { especie: 'gallina', x: 440, y: 1680, n: 3, zona: 'pueblo' },
    { especie: 'perro', x: 660, y: 1400, n: 1, zona: 'pueblo' },
    { especie: 'perro', x: 470, y: 1530, n: 1, zona: 'pueblo' },
    { especie: 'gato', x: 900, y: 1280, n: 1, zona: 'pueblo' },
    { especie: 'gato', x: 730, y: 1570, n: 1, zona: 'pueblo' },
    { especie: 'gato', x: 520, y: 1200, n: 1, zona: 'pueblo' },
    { especie: 'oveja', x: 236, y: 1450, n: 4, zona: 'pueblo' },
    { especie: 'vaca', x: 300, y: 1470, n: 2, zona: 'pueblo' },
    // Bosque
    { especie: 'ciervo', x: 1700, y: 1420, n: 2, zona: 'bosque' },
    { especie: 'ciervo', x: 2300, y: 1250, n: 3, zona: 'bosque' },
    { especie: 'ciervo', x: 2480, y: 1700, n: 2, zona: 'bosque' },
    { especie: 'rana', x: 1820, y: 1700, n: 3, zona: 'bosque' },
    { especie: 'rana', x: 2540, y: 1560, n: 2, zona: 'bosque' },
    // Desierto
    { especie: 'camello', x: 3210, y: 1740, n: 2, zona: 'desierto' },
    { especie: 'camello', x: 3480, y: 1700, n: 1, zona: 'desierto' },
    { especie: 'gallina', x: 3560, y: 1640, n: 3, zona: 'desierto' },
    { especie: 'gato', x: 3400, y: 1620, n: 1, zona: 'desierto' },
    { especie: 'perro', x: 3300, y: 1680, n: 1, zona: 'desierto' },
    // Montaña
    { especie: 'cabra', x: 1200, y: 640, n: 4, zona: 'montana', sigue: 'pastor' },
    { especie: 'cabra', x: 2300, y: 430, n: 3, zona: 'montana' },
    { especie: 'cabra', x: 2700, y: 560, n: 2, zona: 'montana' },
    // Ruinas
    { especie: 'cuervo', x: 2060, y: 2610, n: 4, zona: 'ruinas' },
    { especie: 'cuervo', x: 1620, y: 2700, n: 3, zona: 'ruinas' },
    { especie: 'rata', x: 1800, y: 2760, n: 3, zona: 'ruinas' },
    { especie: 'rata', x: 2220, y: 2420, n: 2, zona: 'ruinas' },
  ];

  /* -------------------------------------------------------------------
   * ESPONTÁNEOS: animales que aparecen cerca de ti según el bioma.
   *   n      cuántos como mucho a la vez en pantalla (con calidad completa)
   *   suelo  hierba | agua | orilla | arena | roca | cualquiera
   * ------------------------------------------------------------------- */
  const ESPONTANEOS = {
    bosque:   [{ especie: 'pajaro', n: 4, suelo: 'hierba' }, { especie: 'mariposa', n: 4, suelo: 'hierba' }, { especie: 'ardilla', n: 2, suelo: 'hierba' }, { especie: 'pez', n: 4, suelo: 'agua' }, { especie: 'lobo', n: 2, suelo: 'hierba' }],
    pueblo:   [{ especie: 'pajaro', n: 4, suelo: 'cualquiera' }, { especie: 'mariposa', n: 2, suelo: 'hierba' }, { especie: 'pez', n: 2, suelo: 'agua' }],
    desierto: [{ especie: 'escarabajo', n: 4, suelo: 'arena' }, { especie: 'ave', n: 1, suelo: 'cualquiera' }],
    montana:  [{ especie: 'ave', n: 2, suelo: 'cualquiera' }, { especie: 'pez', n: 2, suelo: 'agua' }, { especie: 'lobo', n: 2, suelo: 'cualquiera' }],
    ruinas:   [{ especie: 'cuervo', n: 3, suelo: 'cualquiera' }, { especie: 'rata', n: 2, suelo: 'cualquiera' }],
  };

  /* -------------------------------------------------------------------
   * CLIMAS. Claves de efecto (todas opcionales):
   *   viento      0..1 fuerza del viento (mece árboles, hierba, banderas)
   *   oscurece    0..1 cielo cubierto · nubes: sombras de nubes por el suelo
   *   gotas       lluvia (× cantidad) · rayos: relámpagos
   *   copos       nieve (× cantidad) · blanco: velo blanco (ventisca)
   *   arena       arena volando (× cantidad) · ocre: velo de arena
   *   niebla      0..1 niebla · calor: × ondulación del aire
   *   polvo       polvo arrastrado
   *   visibilidad 0..1 (1 = normal): oscurece los bordes de la pantalla
   *   velocidad   × velocidad al andar (jugador y vecinos)
   *   refugio     los vecinos que pasean se ponen a cubierto
   *   capucha     los vecinos se tapan la cabeza
   *   noche       false = no puede darse de noche (se queda despejado)
   * ------------------------------------------------------------------- */
  const CLIMAS = {
    despejado: { nombre: 'Despejado', viento: 0.2 },
    nublado:   { nombre: 'Nublado', viento: 0.35, oscurece: 0.14, nubes: 1 },
    lluvia:    { nombre: 'Lluvia', viento: 0.45, oscurece: 0.24, nubes: 1, gotas: 1, velocidad: 0.95, refugio: true, capucha: true, visibilidad: 0.9 },
    tormenta:  { nombre: 'Tormenta', viento: 0.85, oscurece: 0.4, nubes: 1.3, gotas: 1.9, rayos: true, velocidad: 0.88, refugio: true, capucha: true, visibilidad: 0.75 },
    niebla:    { nombre: 'Niebla', viento: 0.08, niebla: 0.6, velocidad: 0.97, visibilidad: 0.6 },
    nevada:    { nombre: 'Nevada', viento: 0.3, oscurece: 0.08, copos: 1, velocidad: 0.9, capucha: true },
    ventisca:  { nombre: 'Ventisca', viento: 1, oscurece: 0.12, copos: 2.6, blanco: 0.32, velocidad: 0.78, refugio: true, capucha: true, visibilidad: 0.55 },
    arena:     { nombre: 'Tormenta de arena', viento: 1, arena: 1, ocre: 0.34, velocidad: 0.75, refugio: true, capucha: true, visibilidad: 0.5 },
    calor:     { nombre: 'Calor', viento: 0.12, calor: 2.4, noche: false },
    viento:    { nombre: 'Ventoso', viento: 0.8, polvo: 1 },
  };

  /* Peso de cada clima en cada bioma (se elige con la semilla de la partida) */
  const CLIMA_BIOMA = {
    bosque:   { despejado: 40, nublado: 18, lluvia: 18, tormenta: 6, niebla: 14, viento: 4 },
    pueblo:   { despejado: 46, nublado: 20, lluvia: 18, tormenta: 6, niebla: 6, viento: 4 },
    desierto: { despejado: 38, calor: 30, viento: 14, arena: 18 },
    montana:  { despejado: 30, nublado: 16, nevada: 30, ventisca: 12, niebla: 12 },
    ruinas:   { niebla: 32, nublado: 26, lluvia: 18, tormenta: 10, despejado: 14 },
  };

  /* -------------------------------------------------------------------
   * PUEBLOS: lo que se monta en cada uno (día de mercado, fiesta, colas…)
   *   zona        bioma · plaza: centro de la plaza (fiestas, protestas)
   *   mercado     centro del mercado · puestosExtra: puestos del día de mercado
   *   banderines  cuerdas de banderines [x1, y1, x2, y2]
   *   pozo        dónde se hace cola si falta agua (y hacia dónde crece la cola)
   *   concejo     dónde se reúne la gente si hay disputa por un cargo (y qué cargo)
   *   forasteros  especies y accesorios de quien viene el día de mercado
   * ------------------------------------------------------------------- */
  const PUEBLOS = {
    robledo: {
      zona: 'pueblo', bando: 'pueblo', plaza: { x: 640, y: 1395 }, mercado: { x: 816, y: 1495 },
      puestosExtra: [{ x: 752, y: 1528, v: 0 }, { x: 880, y: 1528, v: 1 }, { x: 944, y: 1470, v: 2 }, { x: 700, y: 1470, v: 3 }],
      banderines: [[736, 1446, 900, 1446], [604, 1330, 680, 1330]],
      pozo: { x: 618, y: 1374, dx: -12, dy: 4 },
      concejo: { x: 640, y: 1178, cargo: 'alcalde' },
      forasteros: { especies: ['fenec', 'lagarto', 'chacal', 'caracal', 'nutria', 'cuervo'], accesorios: [['mochila'], ['sombrero'], ['turbante', 'mochila'], ['capucha']] },
    },
    qasira: {
      zona: 'desierto', bando: 'aldea', plaza: { x: 3384, y: 1676 }, mercado: { x: 3350, y: 1620 },
      puestosExtra: [{ x: 3392, y: 1590, v: 1 }, { x: 3280, y: 1650, v: 3 }, { x: 3440, y: 1640, v: 0 }],
      banderines: [[3300, 1592, 3420, 1592]],
      pozo: { x: 3384, y: 1664, dx: 0, dy: 10 },
      concejo: { x: 3424, y: 1440, cargo: 'jefaOasis' },
      forasteros: { especies: ['tejon', 'zorro', 'lobo', 'oso', 'nutria', 'gato'], accesorios: [['mochila'], ['sombrero'], ['capucha', 'mochila'], []] },
    },
  };

  /* -------------------------------------------------------------------
   * MOBILIARIO DE AMBIENTE (no bloquea el paso; solo se ve)
   * ------------------------------------------------------------------- */
  const FAROLAS = [
    // Robledo
    { x: 584, y: 1334 }, { x: 716, y: 1334 }, { x: 852, y: 1334 }, { x: 996, y: 1334 }, { x: 1052, y: 1380 },
    { x: 600, y: 1420 }, { x: 690, y: 1420 }, { x: 740, y: 1500 }, { x: 905, y: 1500 }, { x: 900, y: 1258 },
    { x: 690, y: 1186 }, { x: 520, y: 1186 },
    // Qasira (braseros)
    { x: 3330, y: 1660, tipo: 'brasero' }, { x: 3430, y: 1664, tipo: 'brasero' }, { x: 3190, y: 1590, tipo: 'brasero' },
    { x: 3074, y: 1478, tipo: 'brasero' }, { x: 3470, y: 1450, tipo: 'brasero' },
    // Montaña y ruinas (antorchas)
    { x: 1934, y: 360, tipo: 'antorcha' }, { x: 1990, y: 362, tipo: 'antorcha' }, { x: 2112, y: 264, tipo: 'antorcha' },
    { x: 2030, y: 2620, tipo: 'brasero' }, { x: 2086, y: 2584, tipo: 'brasero' }, { x: 2232, y: 2384, tipo: 'antorcha' },
  ];
  const BANCOS = [
    { x: 606, y: 1378 }, { x: 676, y: 1378 }, { x: 520, y: 1196 }, { x: 3346, y: 1684 }, { x: 3424, y: 1684 }, { x: 1990, y: 376 },
  ];
  const MESAS = [{ x: 838, y: 1262, zona: 'pueblo' }, { x: 900, y: 1268, zona: 'pueblo' }, { x: 3128, y: 1590, zona: 'desierto' }, { x: 3184, y: 1594, zona: 'desierto' }];
  const ROPA_TENDIDA = [{ x: 548, y: 1530 }, { x: 392, y: 1440 }, { x: 760, y: 1662 }, { x: 3608, y: 1612 }, { x: 1890, y: 410 }];
  /* Tablón con los precios del día: objetos de DatosObjetos y su rótulo corto */
  const PRECIOS = [
    { zona: 'pueblo', x: 730, y: 1506, objetos: [['pan', 'PAN'], ['queso', 'QUESO'], ['hierbas', 'HIERBA'], ['cuchillo', 'HOJA']] },
    { zona: 'desierto', x: 3318, y: 1642, objetos: [['pan', 'PAN'], ['vino', 'VINO'], ['hierbas', 'HIERBA'], ['lanza', 'LANZA']] },
  ];
  /* Dónde se clavan los carteles de «se busca» de cada zona */
  const CARTELES = {
    pueblo: [{ x: 700, y: 1196 }, { x: 790, y: 1452 }, { x: 930, y: 1272 }],
    desierto: [{ x: 3356, y: 1636 }, { x: 3304, y: 1500 }],
    ruinas: [{ x: 2070, y: 2574 }],
    montana: [{ x: 1940, y: 380 }],
  };
  /* Celdas donde se ve a los encarcelados de cada zona */
  const CELDAS = [{ zona: 'pueblo', x: 1032, y: 1402 }, { zona: 'desierto', x: 3312, y: 1512 }, { zona: 'ruinas', x: 2100, y: 2640 }];

  /* -------------------------------------------------------------------
   * GUERRA VISIBLE
   *   CAMPAMENTOS: desde la fase «desde» (escaramuzas / guerraAbierta)
   *   ATALAYAS: decorados donde se pone un vigía en guerra
   *   BANDERAS: mastiles; «bando» fijo o «frente» (las pone quien va ganando)
   *   BARRICADAS: en guerra abierta, a los lados del camino (dejan paso)
   *   HUMO: columnas de humo en el frente (escaramuzas: pocas; guerra: todas)
   * ------------------------------------------------------------------- */
  const GUERRA = {
    colores: {
      pueblo: { tela: '#44609e', borde: '#e6c160', ropa: ['#44609e', '#3a527e', '#5a6e9e'], especies: ['oso', 'tejon', 'lobo', 'zorro', 'nutria'], accesorios: ['casco', 'lanza'] },
      aldea: { tela: '#b8463c', borde: '#f1e8d0', ropa: ['#b8463c', '#a85a3a', '#c9773e'], especies: ['fenec', 'caracal', 'chacal', 'lagarto'], accesorios: ['turbante', 'lanza'] },
    },
    campamentos: [
      { bando: 'pueblo', x: 1150, y: 1286, desde: 'escaramuzas', soldados: 6 },
      { bando: 'aldea', x: 2960, y: 1540, desde: 'escaramuzas', soldados: 6 },
      { bando: 'pueblo', x: 1500, y: 1300, desde: 'guerraAbierta', soldados: 4 },
      { bando: 'aldea', x: 2620, y: 1440, desde: 'guerraAbierta', soldados: 4 },
    ],
    atalayas: [{ bando: 'aldea', x: 2952, y: 1390 }, { bando: 'aldea', x: 3144, y: 1454 }, { bando: 'pueblo', x: 984, y: 1406, garita: true }],
    banderas: [
      { bando: 'pueblo', x: 1100, y: 1330 }, { bando: 'pueblo', x: 672, y: 1328 },
      { bando: 'aldea', x: 3072, y: 1432 }, { bando: 'aldea', x: 3410, y: 1626 },
      { frente: true, x: 1470, y: 1338 }, { frente: true, x: 1880, y: 1362 }, { frente: true, x: 2650, y: 1350 },
    ],
    barricadas: [
      { bando: 'pueblo', x: 1110, y: 1322 }, { bando: 'pueblo', x: 1110, y: 1398 },
      { bando: 'aldea', x: 3010, y: 1424 }, { bando: 'aldea', x: 3010, y: 1494 },
    ],
    humo: [{ x: 1720, y: 1240 }, { x: 2250, y: 1460 }, { x: 2700, y: 1300 }, { x: 1950, y: 1560 }],
  };

  /* Accesorios que se dibujan sobre los figurantes (vida-ambiental.js) */
  const ACCESORIOS = ['mochila', 'sombrero', 'turbante', 'capucha', 'casco', 'lanza', 'cantaro', 'pancarta', 'flores', 'farol'];

  return Object.freeze({
    OFICIOS, POR_RUTINA, POR_RUTINA_ZONA, FRASES, JUEGOS, ANIMALES, MANADAS, ESPONTANEOS,
    CLIMAS, CLIMA_BIOMA, PUEBLOS, FAROLAS, BANCOS, MESAS, ROPA_TENDIDA, PRECIOS, CARTELES, CELDAS, GUERRA, ACCESORIOS,
  });
})();
