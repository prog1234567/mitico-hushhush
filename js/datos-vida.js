'use strict';
/* =====================================================================
 * datos-vida.js — DATOS de la vida autónoma de los personajes (fase 3B).
 *
 * Aquí SOLO hay datos. La lógica que los interpreta está en:
 *   agendas.js    → necesidades, rutina y decisión de cada personaje
 *   encuentros.js → mini eventos entre personajes e intervención del jugador
 *   director.js   → ritmo del drama (tensión, topes, conflictos nuevos)
 *   vida.js       → el "tick" del mundo, movimiento, cargos y noticias
 * Los números de ajuste globales están en config-mundo.js.
 *
 * Contenido:
 *   LUGARES       sitios del mapa a los que van los personajes
 *   RUTINAS       qué hace cada oficio por la mañana, la tarde y la noche
 *   ACCIONES      lo que puede decidir hacer un personaje (con sus pesos)
 *   CATEGORIAS    familias de acciones y mini eventos (para el director)
 *   MINIEVENTOS   lo que puede pasar cuando dos o más personajes coinciden
 *   INTERVENCION  opciones del jugador cuando lo ve de cerca
 *   CARGOS        cargos públicos y su sucesión
 *   SEMILLAS      conflictos que el director siembra si todo está muy tranquilo
 *
 * Marcadores de texto (mini eventos, semillas, intervención):
 *   {a} {b} {c}        nombres de los participantes
 *   {oa} {ob} {oc}     'o' / 'a' según el género (malherid{ob})
 *   {lugar}            dónde ocurre ("el mercado del pueblo")
 *   {monedas}          monedas que cambian de manos
 *   {cargo}            el cargo en disputa ("la alcaldía")
 * ===================================================================== */

const DatosVida = (() => {

  /* -------------------------------------------------------------------
   * LUGARES (coordenadas en px del mundo; si caen en un sitio no
   * transitable, el personaje se coloca en el suelo libre más cercano).
   *   tipos: trabajo | reunion | paseo | escondite | comercio (puede tener varios)
   *   nombre: con artículo y en minúscula, para usarlo en mitad de frase
   *   zona:   el bioma en el que está (DatosBiomas.ORDEN)
   * El mapa garantiza que se puede llegar andando a todos (generador.js).
   * Fase 5: el bosque antiguo está desplazado (+1280, +960) px.
   * ------------------------------------------------------------------- */
  const LUGARES = {
    // --- Pueblo ---
    plaza:         { nombre: 'la plaza del pueblo', zona: 'pueblo', x: 648, y: 1384, tipos: ['reunion', 'paseo'] },
    posada:        { nombre: 'el Hotel del Cruce', zona: 'pueblo', x: 872, y: 1256, tipos: ['reunion', 'trabajo'] },
    mercado:       { nombre: 'el mercado del pueblo', zona: 'pueblo', x: 824, y: 1480, tipos: ['trabajo', 'reunion', 'comercio'] },
    concejo:       { nombre: 'la casa del concejo', zona: 'pueblo', x: 648, y: 1176, tipos: ['trabajo'] },
    templo:        { nombre: 'el templo del pueblo', zona: 'pueblo', x: 488, y: 1160, tipos: ['trabajo', 'reunion', 'paseo'] },
    botica:        { nombre: 'la botica de Salvia', zona: 'pueblo', x: 504, y: 1256, tipos: ['trabajo', 'comercio'] },
    herreria:      { nombre: 'la herrería', zona: 'pueblo', x: 328, y: 1304, tipos: ['trabajo', 'comercio'] },
    panaderia:     { nombre: 'la panadería', zona: 'pueblo', x: 712, y: 1544, tipos: ['trabajo', 'comercio'] },
    establo:       { nombre: 'el establo', zona: 'pueblo', x: 264, y: 1416, tipos: ['trabajo'] },
    taller:        { nombre: 'el taller del carretero', zona: 'pueblo', x: 424, y: 1304, tipos: ['trabajo'] },
    huertos:       { nombre: 'los huertos del pueblo', zona: 'pueblo', x: 424, y: 1704, tipos: ['trabajo', 'paseo'] },
    puestoGuardia: { nombre: 'el puesto de guardia', zona: 'pueblo', x: 968, y: 1384, tipos: ['trabajo'] },
    // Casas del pueblo
    casaTejon:     { nombre: 'la casa Tejón', zona: 'pueblo', x: 504, y: 1512, tipos: [] },
    casaNutria:    { nombre: 'la casa Nutria', zona: 'pueblo', x: 360, y: 1416, tipos: [] },
    casaZorro:     { nombre: 'la casa Zorro', zona: 'pueblo', x: 424, y: 1512, tipos: [] },
    casaGata:      { nombre: 'la casa Gata', zona: 'pueblo', x: 712, y: 1640, tipos: [] },
    casaBruno:     { nombre: 'la casa del hermano Bruno', zona: 'pueblo', x: 408, y: 1160, tipos: [] },
    casaHerminia:  { nombre: 'la casa de Herminia', zona: 'pueblo', x: 968, y: 1240, tipos: [] },
    casaSalvia:    { nombre: 'la casa de Salvia', zona: 'pueblo', x: 440, y: 1416, tipos: [] },
    casaMateo:     { nombre: 'la casa de Mateo', zona: 'pueblo', x: 584, y: 1512, tipos: [] },
    casaAnselmo:   { nombre: 'la casa de Anselmo', zona: 'pueblo', x: 808, y: 1640, tipos: [] },
    casaFermin:    { nombre: 'la casa de Fermín', zona: 'pueblo', x: 904, y: 1640, tipos: [] },
    // --- Bosque (el mapa de las fases 1-4, desplazado al centro) ---
    lindero:       { nombre: 'el lindero del oeste', zona: 'bosque', x: 1456, y: 1368, tipos: ['trabajo', 'paseo'] },
    aserradero:    { nombre: 'el claro del aserradero', zona: 'bosque', x: 1480, y: 1520, tipos: ['trabajo'] },
    lago:          { nombre: 'la orilla del lago', zona: 'bosque', x: 1840, y: 1736, tipos: ['trabajo', 'paseo', 'reunion'] },
    zarzal:        { nombre: 'el zarzal espeso', zona: 'bosque', x: 1430, y: 1660, tipos: ['escondite'] },
    claro:         { nombre: 'el claro de los susurros', zona: 'bosque', x: 2064, y: 1100, tipos: ['trabajo', 'paseo', 'reunion'] },
    sendaNorte:    { nombre: 'la senda del norte', zona: 'bosque', x: 2048, y: 1222, tipos: ['paseo'] },
    circulo:       { nombre: 'el círculo de piedras', zona: 'bosque', x: 2320, y: 1776, tipos: ['trabajo', 'paseo'] },
    sendaSur:      { nombre: 'la senda de las ruinas', zona: 'bosque', x: 2320, y: 1580, tipos: ['paseo'] },
    estanque:      { nombre: 'la orilla del estanque', zona: 'bosque', x: 2560, y: 1576, tipos: ['paseo'] },
    encrucijada:   { nombre: 'la encrucijada del este', zona: 'bosque', x: 2664, y: 1380, tipos: ['paseo', 'trabajo'] },
    // --- Desierto y Aldea del Oasis ---
    oasis:         { nombre: 'el oasis', zona: 'desierto', x: 3432, y: 1608, tipos: ['reunion', 'paseo'] },
    caravasar:     { nombre: 'el caravasar', zona: 'desierto', x: 3224, y: 1688, tipos: ['trabajo', 'reunion', 'comercio'] },
    tiendaJefa:    { nombre: 'la tienda de la jefa', zona: 'desierto', x: 3424, y: 1424, tipos: ['trabajo', 'reunion'] },
    cuartelOasis:  { nombre: 'el cuartel del Oasis', zona: 'desierto', x: 3264, y: 1552, tipos: ['trabajo'] },
    almacenAgua:   { nombre: 'el almacén de agua', zona: 'desierto', x: 3568, y: 1536, tipos: ['trabajo'] },
    pozoOasis:     { nombre: 'el pozo central del Oasis', zona: 'desierto', x: 3376, y: 1648, tipos: ['reunion', 'paseo'] },
    mercadoOasis:  { nombre: 'el mercado de caravanas', zona: 'desierto', x: 3344, y: 1616, tipos: ['trabajo', 'reunion', 'comercio'] },
    huertosOasis:  { nombre: 'los huertos del Oasis', zona: 'desierto', x: 3552, y: 1664, tipos: ['trabajo', 'paseo'] },
    casaAdobe1:    { nombre: 'la casa del Agua', zona: 'desierto', x: 3584, y: 1584, tipos: [] },
    casaAdobe2:    { nombre: 'la casa del Comercio', zona: 'desierto', x: 3632, y: 1504, tipos: [] },
    casaAdobe3:    { nombre: 'la casa del Sabio', zona: 'desierto', x: 3504, y: 1440, tipos: [] },
    casaAdobe4:    { nombre: 'el puesto del vigía', zona: 'desierto', x: 3296, y: 1712, tipos: [] },
    dunasAltas:    { nombre: 'las dunas altas', zona: 'desierto', x: 3784, y: 1288, tipos: ['trabajo', 'paseo'] },
    ruinasArena:   { nombre: 'las ruinas de arena', zona: 'desierto', x: 3752, y: 2104, tipos: ['paseo', 'trabajo'] },
    pozoSeco:      { nombre: 'el pozo seco', zona: 'desierto', x: 3144, y: 1976, tipos: ['escondite'] },
    // --- Montaña ---
    refugio:       { nombre: 'el refugio de la montaña', zona: 'montana', x: 1960, y: 376, tipos: ['reunion', 'trabajo'] },
    cabanaMontana1:{ nombre: 'la cabaña del valle helado', zona: 'montana', x: 1872, y: 384, tipos: [] },
    cabanaMontana2:{ nombre: 'la cabaña del paso', zona: 'montana', x: 2016, y: 400, tipos: [] },
    santuario:     { nombre: 'el santuario antiguo', zona: 'montana', x: 2112, y: 240, tipos: ['trabajo', 'reunion'] },
    cueva:         { nombre: 'la cueva helada', zona: 'montana', x: 2440, y: 360, tipos: ['trabajo', 'escondite'] },
    lagoHelado:    { nombre: 'el lago helado', zona: 'montana', x: 1672, y: 520, tipos: ['paseo', 'trabajo'] },
    pasoNorte:     { nombre: 'el paso del norte', zona: 'montana', x: 1192, y: 664, tipos: ['paseo', 'trabajo'] },
    // --- Ruinas ---
    puertaRuinas:  { nombre: 'la puerta de las ruinas', zona: 'ruinas', x: 2232, y: 2360, tipos: ['trabajo'] },
    plazaRota:     { nombre: 'la plaza rota', zona: 'ruinas', x: 2056, y: 2600, tipos: ['reunion', 'paseo', 'comercio'] },
    mercadoNegro:  { nombre: 'el mercado negro', zona: 'ruinas', x: 2048, y: 2592, tipos: ['trabajo', 'reunion', 'comercio'] },
    tuneles:       { nombre: 'los túneles caídos', zona: 'ruinas', x: 1792, y: 2752, tipos: ['escondite', 'trabajo'] },
    guaridaRotos:  { nombre: 'la guarida de los Rotos', zona: 'ruinas', x: 1384, y: 2864, tipos: ['escondite', 'reunion'] },
    escondrijo:    { nombre: 'el escondrijo', zona: 'ruinas', x: 1352, y: 2888, tipos: ['escondite', 'trabajo'] },
    torreCaida:    { nombre: 'la torre caída', zona: 'ruinas', x: 2824, y: 2744, tipos: ['trabajo', 'paseo'] },
    biblioteca:    { nombre: 'la biblioteca hundida', zona: 'ruinas', x: 1608, y: 2728, tipos: ['paseo', 'escondite'] },
  };

  /* -------------------------------------------------------------------
   * RUTINAS por oficio. En cada momento, el TIPO de sitio al que suele ir:
   *   'trabajo' | 'casa' | 'reunion' | 'paseo' | 'vigilar'
   * La acción que encaja con ese tipo recibe ConfigMundo.decision.pesoRutina.
   *   trabajo   id de LUGARES o 'casa' (los cargos usan el lugar del cargo)
   *   reunion   id de LUGARES (dónde se junta con otros)
   *   monedas   monedas iniciales · sueldo: [mín, máx] al trabajar
   *   comercia  true = vende cosas (mini evento "comercio")
   * Cada personaje la elige con "rutina" en personajes.js.
   * Si el sitio de reunión cae en otro bioma que su casa, se reúne en el
   * sitio de reunión más cercano de su bioma (los viajes son largos).
   * ------------------------------------------------------------------- */
  const RUTINAS = {
    mercader:   { manana: 'trabajo', tarde: 'trabajo', noche: 'reunion', trabajo: 'mercado', reunion: 'posada', monedas: 14, sueldo: [2, 4], comercia: true },
    aprendiz:   { manana: 'trabajo', tarde: 'paseo', noche: 'casa', trabajo: 'mercado', reunion: 'plaza', monedas: 4, sueldo: [1, 2] },
    ladron:     { manana: 'casa', tarde: 'paseo', noche: 'reunion', trabajo: 'escondrijo', reunion: 'plazaRota', monedas: 6, sueldo: [0, 2] },
    viajero:    { manana: 'paseo', tarde: 'paseo', noche: 'reunion', trabajo: 'casa', reunion: 'posada', monedas: 9, sueldo: [0, 1] },
    autoridad:  { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'concejo', reunion: 'plaza', monedas: 15, sueldo: [2, 3] },
    curandera:  { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'casa', reunion: 'plaza', monedas: 8, sueldo: [1, 2] },
    ermitano:   { manana: 'casa', tarde: 'paseo', noche: 'casa', trabajo: 'casa', reunion: 'refugio', monedas: 3, sueldo: [0, 1] },
    guarda:     { manana: 'trabajo', tarde: 'vigilar', noche: 'trabajo', trabajo: 'puertaRuinas', reunion: 'plazaRota', monedas: 9, sueldo: [1, 2] },
    // Oficios de los figurantes (vecinos de relleno para pruebas de rendimiento)
    campesino:  { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'huertos', reunion: 'plaza', monedas: 5, sueldo: [1, 2] },
    lenador:    { manana: 'trabajo', tarde: 'trabajo', noche: 'reunion', trabajo: 'aserradero', reunion: 'posada', monedas: 6, sueldo: [1, 3] },
    pescador:   { manana: 'trabajo', tarde: 'paseo', noche: 'reunion', trabajo: 'lago', reunion: 'plaza', monedas: 5, sueldo: [1, 2] },
    artesano:   { manana: 'trabajo', tarde: 'trabajo', noche: 'reunion', trabajo: 'taller', reunion: 'plaza', monedas: 8, sueldo: [1, 3] },
    posadero:   { manana: 'casa', tarde: 'trabajo', noche: 'trabajo', trabajo: 'posada', reunion: 'posada', monedas: 12, sueldo: [2, 3], comercia: true },
    buhonero:   { manana: 'trabajo', tarde: 'paseo', noche: 'reunion', trabajo: 'plaza', reunion: 'posada', monedas: 10, sueldo: [1, 3], comercia: true },
    // Fase 5: oficios de los biomas nuevos
    alguacil:       { manana: 'trabajo', tarde: 'vigilar', noche: 'reunion', trabajo: 'puestoGuardia', reunion: 'posada', monedas: 10, sueldo: [2, 3] },
    caravanero:     { manana: 'trabajo', tarde: 'trabajo', noche: 'reunion', trabajo: 'caravasar', reunion: 'oasis', monedas: 16, sueldo: [2, 4], comercia: true },
    guia:           { manana: 'trabajo', tarde: 'paseo', noche: 'reunion', trabajo: 'dunasAltas', reunion: 'caravasar', monedas: 7, sueldo: [1, 3] },
    cazador:        { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'pasoNorte', reunion: 'refugio', monedas: 8, sueldo: [1, 3] },
    minero:         { manana: 'trabajo', tarde: 'trabajo', noche: 'reunion', trabajo: 'cueva', reunion: 'refugio', monedas: 7, sueldo: [1, 3] },
    saqueador:      { manana: 'casa', tarde: 'trabajo', noche: 'trabajo', trabajo: 'torreCaida', reunion: 'plazaRota', monedas: 9, sueldo: [0, 4] },
    contrabandista: { manana: 'casa', tarde: 'trabajo', noche: 'trabajo', trabajo: 'plazaRota', reunion: 'plazaRota', monedas: 18, sueldo: [2, 4], comercia: true },
    // Fase 6A: oficios y etapas del Pueblo
    nino:           { manana: 'trabajo', tarde: 'paseo', noche: 'casa', trabajo: 'templo', reunion: 'plaza', monedas: 1, sueldo: [0, 0] },
    anciano:        { manana: 'paseo', tarde: 'reunion', noche: 'casa', trabajo: 'casa', reunion: 'plaza', monedas: 7, sueldo: [0, 1] },
    secretario:     { manana: 'trabajo', tarde: 'trabajo', noche: 'reunion', trabajo: 'concejo', reunion: 'posada', monedas: 13, sueldo: [2, 3] },
    herrero:        { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'herreria', reunion: 'posada', monedas: 14, sueldo: [2, 4], comercia: true },
    boticaria:      { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'botica', reunion: 'plaza', monedas: 12, sueldo: [2, 3], comercia: true },
    panadero:       { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'panaderia', reunion: 'posada', monedas: 12, sueldo: [2, 3], comercia: true },
    camarero:       { manana: 'casa', tarde: 'trabajo', noche: 'trabajo', trabajo: 'posada', reunion: 'posada', monedas: 7, sueldo: [1, 2] },
    guiaEspiritual: { manana: 'trabajo', tarde: 'paseo', noche: 'casa', trabajo: 'templo', reunion: 'templo', monedas: 5, sueldo: [0, 1] },
    // Fase 6B: oficios de la Aldea del Oasis
    jefaOasis:      { manana: 'trabajo', tarde: 'trabajo', noche: 'reunion', trabajo: 'tiendaJefa', reunion: 'pozoOasis', monedas: 16, sueldo: [2, 4] },
    guerreroOasis:  { manana: 'trabajo', tarde: 'vigilar', noche: 'reunion', trabajo: 'cuartelOasis', reunion: 'pozoOasis', monedas: 10, sueldo: [2, 3] },
    aguadora:       { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'almacenAgua', reunion: 'pozoOasis', monedas: 8, sueldo: [1, 3] },
    curanderaOasis: { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'casaAdobe1', reunion: 'pozoOasis', monedas: 9, sueldo: [1, 3], comercia: true },
    armeroOasis:    { manana: 'trabajo', tarde: 'trabajo', noche: 'reunion', trabajo: 'cuartelOasis', reunion: 'mercadoOasis', monedas: 15, sueldo: [2, 4], comercia: true },
    ancianoOasis:   { manana: 'paseo', tarde: 'reunion', noche: 'casa', trabajo: 'pozoOasis', reunion: 'pozoOasis', monedas: 7, sueldo: [0, 1] },
    ninoOasis:      { manana: 'paseo', tarde: 'reunion', noche: 'casa', trabajo: 'pozoOasis', reunion: 'pozoOasis', monedas: 1, sueldo: [0, 0] },
    hortelana:      { manana: 'trabajo', tarde: 'trabajo', noche: 'casa', trabajo: 'huertosOasis', reunion: 'pozoOasis', monedas: 7, sueldo: [1, 2], comercia: true },
    vigiaOasis:     { manana: 'vigilar', tarde: 'trabajo', noche: 'reunion', trabajo: 'cuartelOasis', reunion: 'caravasar', monedas: 9, sueldo: [1, 2] },
    // Fase 6C: Montaña Nevada, Ruinas y Bosque
    guardianaMontana: { manana: 'trabajo', tarde: 'vigilar', noche: 'casa', trabajo: 'santuario', reunion: 'santuario', monedas: 8, sueldo: [1, 2] },
    mercenario:       { manana: 'paseo', tarde: 'trabajo', noche: 'reunion', trabajo: 'refugio', reunion: 'refugio', monedas: 14, sueldo: [1, 3] },
    pastor:           { manana: 'trabajo', tarde: 'paseo', noche: 'casa', trabajo: 'pasoNorte', reunion: 'refugio', monedas: 6, sueldo: [1, 2], comercia: true },
    observador:       { manana: 'casa', tarde: 'trabajo', noche: 'trabajo', trabajo: 'santuario', reunion: 'santuario', monedas: 7, sueldo: [1, 2] },
    guardabosques:    { manana: 'vigilar', tarde: 'trabajo', noche: 'casa', trabajo: 'claro', reunion: 'claro', monedas: 8, sueldo: [1, 2] },
    hechicera:        { manana: 'casa', tarde: 'paseo', noche: 'trabajo', trabajo: 'circulo', reunion: 'claro', monedas: 5, sueldo: [0, 1] },
    osoViejo:         { manana: 'paseo', tarde: 'casa', noche: 'casa', trabajo: 'lago', reunion: 'lago', monedas: 2, sueldo: [0, 0] },
    liderRotos:       { manana: 'casa', tarde: 'trabajo', noche: 'reunion', trabajo: 'guaridaRotos', reunion: 'plazaRota', monedas: 16, sueldo: [2, 4] },
    traficante:       { manana: 'casa', tarde: 'trabajo', noche: 'trabajo', trabajo: 'mercadoNegro', reunion: 'mercadoNegro', monedas: 22, sueldo: [3, 5], comercia: true },
    falsificador:     { manana: 'casa', tarde: 'trabajo', noche: 'reunion', trabajo: 'mercadoNegro', reunion: 'plazaRota', monedas: 13, sueldo: [2, 3], comercia: true },
    curanderoClandestino: { manana: 'casa', tarde: 'trabajo', noche: 'trabajo', trabajo: 'tuneles', reunion: 'mercadoNegro', monedas: 11, sueldo: [2, 3], comercia: true },
    carterista:       { manana: 'paseo', tarde: 'trabajo', noche: 'reunion', trabajo: 'plazaRota', reunion: 'guaridaRotos', monedas: 6, sueldo: [1, 3] },
    chivato:          { manana: 'paseo', tarde: 'paseo', noche: 'reunion', trabajo: 'puertaRuinas', reunion: 'plazaRota', monedas: 8, sueldo: [1, 2] },
  };
  const RUTINA_POR_DEFECTO = 'campesino';

  /* -------------------------------------------------------------------
   * CATEGORÍAS de acciones y mini eventos.
   *   signo  cómo las trata el director: +1 suben cuando falta drama,
   *          -1 suben cuando sobra, 0 no las toca
   *   pulso  cuánta tensión añade al mundo cada mini evento de este tipo
   * ------------------------------------------------------------------- */
  const CATEGORIAS = {
    rutina:    { nombre: 'Rutina', signo: 0, pulso: 0 },
    calma:     { nombre: 'Encuentro', signo: -1, pulso: 0, color: '#4f9a6a' },
    romance:   { nombre: 'Romance', signo: -0.4, pulso: 0.1, color: '#d97a9b' },
    conflicto: { nombre: 'Disputa', signo: 1, pulso: 0.5, color: '#d9a640' },
    crimen:    { nombre: 'Delito', signo: 1, pulso: 0.8, color: '#8b6fd6' },
    justicia:  { nombre: 'Justicia', signo: 0.6, pulso: 0.5, color: '#4f86c6' },
    violencia: { nombre: 'Violencia', signo: 1, pulso: 1.2, color: '#c9553f' },
    huida:     { nombre: 'Huida', signo: 0.5, pulso: 0.4, color: '#7a8c9e' },
    cargo:     { nombre: 'Poder', signo: 0.3, pulso: 0.4, color: '#e9b85c' },
  };

  /* -------------------------------------------------------------------
   * ACCIONES. Cada momento, cada personaje puntúa todas y hace la mejor:
   *
   *   puntos = base
   *          + pesoRutina (si "rutina" incluye el tipo de sitio de su rutina)
   *          + Σ necesidad/100 × factor     (necesidades)
   *          + Σ emoción/100 × factor       (emociones)
   *          + Σ rasgo × factor             (rasgos, 0-1)
   *          + valor del objetivo × peso    (objetivo: a quién se dirige)
   *          + fuerza de sus recuerdos × peso (memoria)
   *   … × momentos[momento] × director(categoría) × (1 ± azar)
   *
   * Claves:
   *   destino   'trabajo' | 'casa' | 'reunion' | 'paseo' | 'otraZona' | 'mercado'
   *             | 'escondite' | 'lejos' | 'vigilancia' | 'objetivo' | 'autoridad'
   *   objetivo  { tipo, peso, opcional, min, max… } (tipos en agendas.js:
   *             enemigo, amigo, amado, rico, necesitado, agravio, agresor,
   *             culpable, distanciado, amenaza)
   *   memoria   { tipos: [...], rol: 'autor' | 'victima', peso }
   *   requiere  { monedas: n, cargo: true }
   *   efecto    al llegar: { necesidades: {...}, emociones: {...}, monedas: n, sueldo: true }
   * Los mini eventos miran la acción ("intencion") para saber a qué venía.
   * ------------------------------------------------------------------- */
  const ACCIONES = {
    trabajar: {
      nombre: 'trabajar', categoria: 'rutina', destino: 'trabajo', base: 0.4, rutina: ['trabajo'],
      momentos: { manana: 1, tarde: 1, noche: 0.25 },
      necesidades: { recursos: 1.2, descanso: -0.8 },
      emociones: { tristeza: -0.4, miedo: -0.3 },
      rasgos: { codicia: 0.4, lealtad: 0.2 },
      efecto: { necesidades: { recursos: -30, descanso: 10 }, sueldo: true },
    },
    descansar: {
      nombre: 'descansar', categoria: 'rutina', destino: 'casa', base: 0.2, rutina: ['casa'],
      momentos: { manana: 0.4, tarde: 0.6, noche: 1.6 },
      necesidades: { descanso: 2.0 },
      emociones: { tristeza: 0.3, miedo: 0.2 },
      efecto: { necesidades: { descanso: -55 } },
    },
    comer: {
      nombre: 'comer', categoria: 'rutina', destino: 'reunion', base: 0.1,
      momentos: { manana: 0.6, tarde: 1.1, noche: 0.9 },
      necesidades: { recursos: 1.1, compania: 0.2 },
      requiere: { monedas: 1 },
      efecto: { necesidades: { recursos: -35, compania: -10 }, monedas: -1 },
    },
    pasear: {
      nombre: 'pasear', categoria: 'rutina', destino: 'paseo', base: 0.3, rutina: ['paseo'],
      momentos: { manana: 1, tarde: 1.1, noche: 0.4 },
      necesidades: { compania: 0.3 },
      emociones: { alegria: 0.5, tristeza: 0.3 },
      rasgos: { curiosidad: 0.5 },
      efecto: { necesidades: { descanso: 5, compania: -5 } },
    },
    socializar: {
      nombre: 'socializar', categoria: 'calma', destino: 'reunion', base: 0.25, rutina: ['reunion'],
      objetivo: { tipo: 'amigo', min: 15, peso: 0.6, opcional: true },
      momentos: { manana: 0.5, tarde: 1, noche: 1.3 },
      necesidades: { compania: 1.6 },
      emociones: { alegria: 0.4, tristeza: 0.3 },
      rasgos: { sociabilidad: 0.9 },
      efecto: { necesidades: { compania: -30 } },
    },
    viajar: {
      nombre: 'viajar a otra zona', categoria: 'rutina', destino: 'otraZona', base: 0.05, rutina: ['paseo'], pesoRutina: 0.4,
      momentos: { manana: 1.2, tarde: 0.9, noche: 0.2 },
      emociones: { alegria: 0.2 },
      rasgos: { curiosidad: 0.7 },
    },
    ayudar: {
      nombre: 'ayudar a alguien', categoria: 'calma', destino: 'objetivo', base: 0,
      objetivo: { tipo: 'necesitado', peso: 1.6 },
      momentos: { manana: 1, tarde: 1, noche: 0.5 },
      emociones: { alegria: 0.2 },
      rasgos: { lealtad: 0.6, sociabilidad: 0.3, codicia: -0.4 },
    },
    comerciar: {
      nombre: 'comerciar', categoria: 'calma', destino: 'mercado', base: 0.1,
      momentos: { manana: 1.2, tarde: 1, noche: 0.2 },
      necesidades: { recursos: 0.6 },
      rasgos: { codicia: 0.6, sociabilidad: 0.3 },
      requiere: { monedas: 2 },
    },
    robar: {
      nombre: 'robar', categoria: 'crimen', destino: 'objetivo', base: -0.35,
      objetivo: { tipo: 'rico', minMonedas: 4, maxRelacion: 30, peso: 1.0 },
      momentos: { manana: 0.5, tarde: 0.8, noche: 1.6 },
      necesidades: { recursos: 0.9 },
      emociones: { rabia: 0.3, miedo: -0.5 },
      rasgos: { codicia: 1.1, valentia: 0.3, lealtad: -0.6 },
    },
    discutir: {
      nombre: 'discutir', categoria: 'conflicto', destino: 'objetivo', base: -0.15,
      objetivo: { tipo: 'agravio', peso: 1.2 },
      emociones: { rabia: 1.0 },
      rasgos: { rencor: 0.4, sociabilidad: 0.1 },
    },
    pelear: {
      nombre: 'pelear', categoria: 'violencia', destino: 'objetivo', base: -0.65,
      objetivo: { tipo: 'enemigo', max: -35, peso: 1.2 },
      emociones: { rabia: 1.4, miedo: -0.8 },
      rasgos: { valentia: 0.6, rencor: 0.3 },
    },
    cortejar: {
      nombre: 'cortejar', categoria: 'romance', destino: 'objetivo', base: -0.1,
      objetivo: { tipo: 'amado', min: 35, peso: 1.3 },
      momentos: { manana: 0.6, tarde: 1, noche: 1.3 },
      necesidades: { compania: 0.5 },
      emociones: { alegria: 0.5, tristeza: -0.3 },
      rasgos: { sociabilidad: 0.5, valentia: 0.2 },
    },
    reconciliarse: {
      nombre: 'reconciliarse', categoria: 'calma', destino: 'objetivo', base: -0.25,
      objetivo: { tipo: 'distanciado', peso: 1.1 },
      emociones: { tristeza: 0.5, rabia: -0.8 },
      rasgos: { lealtad: 0.6, sociabilidad: 0.3, rencor: -0.6 },
    },
    huir: {
      nombre: 'huir', categoria: 'huida', destino: 'lejos', base: -0.9,
      objetivo: { tipo: 'amenaza', peso: 1.0, opcional: true },
      emociones: { miedo: 2.2 },
      rasgos: { valentia: -0.6 },
    },
    esconderse: {
      nombre: 'esconderse', categoria: 'huida', destino: 'escondite', base: -0.7,
      memoria: { tipos: ['robo', 'agresion', 'asesinato', 'traicion', 'chantaje'], rol: 'autor', peso: 1.2 },
      emociones: { miedo: 1.2 },
      rasgos: { valentia: -0.3, sociabilidad: -0.2 },
    },
    venganza: {
      nombre: 'buscar venganza', categoria: 'violencia', destino: 'objetivo', base: -0.55,
      objetivo: { tipo: 'agresor', min: 0.15, peso: 1.8 },
      emociones: { rabia: 1.1, miedo: -0.5 },
      rasgos: { rencor: 0.9, valentia: 0.3 },
    },
    delatar: {
      nombre: 'delatar a alguien', categoria: 'justicia', destino: 'autoridad', base: -0.45,
      objetivo: { tipo: 'culpable', peso: 1.6 },
      emociones: { rabia: 0.3, miedo: -0.3 },
      rasgos: { lealtad: 0.6, rencor: 0.3, codicia: -0.2 },
    },
    vigilar: {
      nombre: 'vigilar', categoria: 'justicia', destino: 'vigilancia', base: 0.3, rutina: ['vigilar', 'trabajo'], pesoRutina: 0.8,
      requiere: { cargo: true },
      momentos: { manana: 0.8, tarde: 1, noche: 1.2 },
      rasgos: { valentia: 0.5, lealtad: 0.4 },
    },
  };

  /* -------------------------------------------------------------------
   * MINI EVENTOS entre personajes que coinciden.
   *
   * {
   *   id, nombre, categoria,
   *   intervenible: true,          // si el jugador está cerca, puede meterse
   *   victima: 'b',                // a quién perjudica (para el karma al intervenir)
   *   inicio: '…',                 // lo que ves antes de decidir si intervienes
   *   condiciones: {
   *     a: { emociones: { rabia: { min: 40 } }, rasgos: {…}, necesidades: {…},
   *          monedas: { min: 2 }, autoridad: true, comerciante: true,
   *          pareja: 'libre', apuro: true, candidato: true },
   *     b: { … },
   *     relacion: { min, max },    // lo que a piensa de b (-100…100)
   *     relacionBA: { min, max },  // lo que b piensa de a
   *     vinculoNo: ['familia'],    // vínculo de personajes.js que lo impide
   *     deuda: true,               // b le debe monedas a a
   *     recuerdo: { tipos, autor: 'b', objetivo: 'a', minIntensidad },  // lo que a recuerda
   *     tercero: { tipos: [...] }, // c = autor de un delito que a recuerda (vivo y libre)
   *     disputa: 'ambos' | 'a',    // cargo vacante: ambos aspiran / solo a aspira
   *     momentos: ['noche'],
   *   },
   *   probabilidad: {
   *     base, max,
   *     intencion: { pelear: 0.4 },        // a vino con esa acción (hacia b)
   *     relacion: -0.003,                  // × relación a→b
   *     relacionBA,
   *     emocionesA / emocionesB: { rabia: 0.003 },   // × emoción (0-100)
   *     rasgosA / rasgosB: { codicia: 0.03 },        // × rasgo (0-1)
   *     necesidadesA: { recursos: 0.002 },
   *     recuerdo: 0.2,                     // × fuerza del recuerdo de la condición
   *     deuda: 0.1,                        // × monedas adeudadas / 5
   *     autoridadPresente: 0.3,            // multiplica si hay una autoridad delante
   *     momentos: { noche: 1.5 },
   *   },
   *   resultados: [{                       // se sortea uno según su peso
   *     id, peso, texto,
   *     pesoPor: { rasgosA: {…}, rasgosB: {…}, emocionesA: {…}, relacionBA: f, fiabilidad: f },
   *     si: { bMonedas: 2 } | { puedePagar: true },
   *     muerte: true,                      // desenlace mortal (lo limita el director)
   *     favorece: 'a' | 'b' | 'c' | null,  // a quién favorece (si el jugador ayuda a alguien)
   *     consecuencias: {
   *       a/b/c: { emociones, relaciones: { b: -20 }, necesidades, monedas, marcas,
   *                estado: 'herido'|'encarcelado'|'huido', dias: [2, 4],
   *                muerte: { autor: 'a' }, pareja: 'b', apoyo: 'a', votos: 2,
   *                marcarRecuerdo: 'delatado' },
   *       transferir: { de: 'b', a: 'a', cantidad: [2, 5] | 'deuda' },
   *       deuda: { deudor: 'b', acreedor: 'a', cantidad: [2, 4] | 'transferido' } | { saldar: true },
   *       objeto: { de: 'b', a: 'a', prob: 0.4 },   // (fase 4) cambia de manos un objeto
   *       sucesos: [{ tipo: 'agresion', autor: 'a', objetivo: 'b', autorOculto, privado, gravedad }],
   *     },
   *   }],
   *   intervencion: { ayudarA: 'texto' | null, ayudarB, ayudarC, mediar, aprovecharse, textoMediar },
   * }
   * Los sucesos pasan por Mente.registrar: crean recuerdos en implicados
   * y testigos, y de ahí nacen los rumores.
   * ------------------------------------------------------------------- */
  const OFENSAS = ['robo', 'agresion', 'acusacion', 'traicion', 'chantaje', 'amenaza', 'encarcelamiento', 'desaire', 'deuda'];
  const DELITOS = ['robo', 'agresion', 'asesinato', 'traicion', 'chantaje', 'allanamiento', 'envenenamiento'];

  const MINIEVENTOS = [
    /* ---------- Charla entre amigos (tranquilo, sin ventana) ---------- */
    {
      id: 'charlaAmigos', nombre: 'Charla', categoria: 'calma', intervenible: false,
      condiciones: { relacion: { min: 15 } },
      probabilidad: {
        base: 0.04, max: 0.4,
        intencion: { socializar: 0.25, comer: 0.05 },
        relacion: 0.002,
        rasgosA: { sociabilidad: 0.06 },
        necesidadesA: { compania: 0.001 },
      },
      resultados: [
        { id: 'charla', peso: 1, texto: '{a} y {b} se pasan un buen rato charlando en {lugar}.',
          consecuencias: {
            a: { emociones: { alegria: 6 }, relaciones: { b: 4 }, necesidades: { compania: -25 } },
            b: { emociones: { alegria: 6 }, relaciones: { a: 4 }, necesidades: { compania: -25 } },
          } },
      ],
    },

    /* ---------- Comercio (tranquilo, sin ventana) ---------- */
    {
      id: 'comercio', nombre: 'Trato', categoria: 'calma', intervenible: false,
      condiciones: { a: { comerciante: true }, b: { monedas: { min: 2 } } },
      probabilidad: {
        base: 0.03, max: 0.5,
        intencion: { comerciar: 0.35, trabajar: 0.08, comer: 0.1 },
        necesidadesB: { recursos: 0.003 },
      },
      resultados: [
        { id: 'justo', peso: 3, favorece: 'b', texto: '{b} le compra provisiones a {a} por {monedas} monedas.',
          consecuencias: {
            transferir: { de: 'b', a: 'a', cantidad: [1, 3] },
            objeto: { de: 'b', a: 'a', prob: 0.4 },
            a: { relaciones: { b: 3 }, emociones: { alegria: 4 } },
            b: { relaciones: { a: 3 }, necesidades: { recursos: -30 } },
          } },
        { id: 'estafa', peso: 0.6, pesoPor: { rasgosA: { codicia: 2, lealtad: -1.5 } }, favorece: 'a',
          texto: '{a} le cobra a {b} el triple de lo que vale ({monedas} monedas). {b} tarda en darse cuenta…',
          consecuencias: {
            transferir: { de: 'b', a: 'a', cantidad: [3, 5] },
            objeto: { de: 'b', a: 'a', prob: 0.4 },
            b: { relaciones: { a: -12 }, emociones: { rabia: 10 }, necesidades: { recursos: -20 } },
            sucesos: [{ tipo: 'robo', autor: 'a', objetivo: 'b', gravedad: 0.3 }],
          } },
      ],
    },

    /* ---------- Ayuda en un apuro ---------- */
    {
      id: 'ayudaApuro', nombre: 'Ayuda en un apuro', categoria: 'calma', intervenible: true,
      inicio: '{b} está pasando un mal momento y {a} se le acerca, preocupad{oa}.',
      condiciones: { a: { monedas: { min: 2 } }, b: { apuro: true }, relacion: { min: -10 } },
      probabilidad: {
        base: 0.05, max: 0.6,
        intencion: { ayudar: 0.5 },
        relacion: 0.002,
        rasgosA: { lealtad: 0.08, sociabilidad: 0.04, codicia: -0.06 },
      },
      resultados: [
        { id: 'regalo', peso: 2, pesoPor: { rasgosA: { lealtad: 2 } }, favorece: 'b',
          texto: '{a} le da {monedas} monedas a {b}, que estaba pasando un mal momento.',
          consecuencias: {
            transferir: { de: 'a', a: 'b', cantidad: [1, 3] },
            objeto: { de: 'a', a: 'b', prob: 0.4 },
            a: { emociones: { alegria: 6 } },
            b: { necesidades: { recursos: -30 }, emociones: { alegria: 10, tristeza: -10 }, relaciones: { a: 15 } },
            sucesos: [{ tipo: 'ayuda', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'prestamo', peso: 2, pesoPor: { rasgosA: { codicia: 2 } }, favorece: 'a',
          texto: '{a} le presta {monedas} monedas a {b}. «Ya me las devolverás», le dice, y no sonríe.',
          consecuencias: {
            transferir: { de: 'a', a: 'b', cantidad: [2, 4] },
            objeto: { de: 'a', a: 'b', prob: 0.4 },
            deuda: { deudor: 'b', acreedor: 'a', cantidad: 'transferido' },
            b: { necesidades: { recursos: -25 }, relaciones: { a: 6 } },
            sucesos: [{ tipo: 'ayuda', autor: 'a', objetivo: 'b' }],
          } },
      ],
      intervencion: { ayudarA: 'Ayudar tú también a {b}', ayudarB: null, mediar: null, aprovecharse: 'Pedir tu parte por mediar en el préstamo' },
    },

    /* ---------- Cortejo ---------- */
    {
      id: 'cortejo', nombre: 'Cortejo', categoria: 'romance', intervenible: true,
      inicio: '{a} se acerca a {b} con flores silvestres y las orejas coloradas.',
      condiciones: { relacion: { min: 35 }, vinculoNo: ['familia'], a: { pareja: 'libre' }, b: { pareja: 'libre' } },
      probabilidad: {
        base: 0.02, max: 0.55,
        intencion: { cortejar: 0.45 },
        relacion: 0.003,
        emocionesA: { alegria: 0.002 },
        rasgosA: { sociabilidad: 0.05 },
      },
      resultados: [
        { id: 'correspondido', peso: 2, pesoPor: { relacionBA: 0.04 }, favorece: 'a',
          texto: '{a} corteja a {b} en {lugar}, y {b} le corresponde con una sonrisa. Ya se habla de boda.',
          consecuencias: {
            a: { pareja: 'b', emociones: { alegria: 20, tristeza: -10 }, relaciones: { b: 20 } },
            b: { pareja: 'a', emociones: { alegria: 20 }, relaciones: { a: 20 } },
            sucesos: [{ tipo: 'cortejo', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'calabazas', peso: 2, pesoPor: { rasgosB: { sociabilidad: -1.5 } }, favorece: 'b',
          texto: '{a} se declara a {b}, que le da calabazas delante de todos.',
          consecuencias: {
            a: { emociones: { tristeza: 20, alegria: -10 }, relaciones: { b: -5 } },
            b: { relaciones: { a: -3 } },
            sucesos: [{ tipo: 'cortejo', autor: 'a', objetivo: 'b' }, { tipo: 'desaire', autor: 'b', objetivo: 'a', gravedad: 0.15 }],
          } },
      ],
      intervencion: { ayudarA: 'Echarle un cable a {a}', ayudarB: 'Interrumpir: a {b} no parece hacerle gracia', mediar: null, aprovecharse: null },
    },

    /* ---------- Reconciliación ---------- */
    {
      id: 'reconciliacion', nombre: 'Reconciliación', categoria: 'calma', intervenible: true,
      inicio: '{a} se acerca a {b} con la cabeza gacha. Parece que quiere decirle algo.',
      condiciones: { relacion: { min: -70, max: -3 }, a: { emociones: { rabia: { max: 55 } } } },
      probabilidad: {
        base: 0.01, max: 0.5,
        intencion: { reconciliarse: 0.45 },
        rasgosA: { lealtad: 0.05, sociabilidad: 0.03, rencor: -0.04 },
        emocionesA: { tristeza: 0.002 },
      },
      resultados: [
        { id: 'paces', peso: 3, pesoPor: { rasgosB: { rencor: -2 } }, favorece: 'a',
          texto: '{a} y {b} hacen las paces en {lugar}. Se dan la mano, todavía algo rígidos.',
          consecuencias: {
            a: { relaciones: { b: 30 }, emociones: { rabia: -15, tristeza: -10 } },
            b: { relaciones: { a: 30 }, emociones: { rabia: -15 } },
            sucesos: [{ tipo: 'reconciliacion', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'portazo', peso: 2, pesoPor: { rasgosB: { rencor: 3 } }, favorece: 'b',
          texto: '{a} intenta disculparse, pero {b} no quiere ni oírle.',
          consecuencias: {
            a: { emociones: { tristeza: 12 }, relaciones: { b: -5 } },
            b: { emociones: { rabia: 5 } },
          } },
      ],
      intervencion: { ayudarA: 'Animar a {b} a escuchar a {a}', ayudarB: null, aprovecharse: null },
    },

    /* ---------- Discusión ---------- */
    {
      id: 'discusion', nombre: 'Discusión', categoria: 'conflicto', intervenible: true, victima: 'b',
      inicio: '{a} se planta delante de {b} y empieza a levantar la voz.',
      condiciones: { relacion: { max: 10 }, a: { emociones: { rabia: { min: 30 } } } },
      probabilidad: {
        base: 0.01, max: 0.5,
        intencion: { discutir: 0.4, venganza: 0.1 },
        relacion: -0.002,
        emocionesA: { rabia: 0.003 },
        emocionesB: { rabia: 0.0015 },
        rasgosA: { rencor: 0.04 },
        deuda: 0.1,
      },
      resultados: [
        { id: 'gritos', peso: 3, favorece: null,
          texto: '{a} y {b} discuten a gritos en {lugar}. Nadie sabe ya cómo empezó.',
          consecuencias: {
            a: { relaciones: { b: -10 }, emociones: { rabia: 10 } },
            b: { relaciones: { a: -10 }, emociones: { rabia: 8 } },
            sucesos: [{ tipo: 'desaire', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'acusacion', peso: 1.5, favorece: 'a',
          texto: '{a} acusa a {b} delante de todos de cosas muy feas.',
          consecuencias: {
            b: { emociones: { rabia: 15, tristeza: 5 } },
            sucesos: [{ tipo: 'acusacion', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'ridiculo', peso: 1, pesoPor: { rasgosB: { sociabilidad: 1.5 } }, favorece: 'b',
          texto: '{b} deja a {a} en ridículo con una sola frase. Las risas se oyen desde lejos.',
          consecuencias: {
            a: { emociones: { rabia: 15, tristeza: 10 } },
            sucesos: [{ tipo: 'desaire', autor: 'b', objetivo: 'a' }],
          } },
      ],
    },

    /* ---------- Deuda impagada ---------- */
    {
      id: 'deudaImpagada', nombre: 'Deuda impagada', categoria: 'conflicto', intervenible: true, victima: 'b',
      inicio: '{a} agarra a {b} de la manga. «Me debes dinero, y lo sabes».',
      condiciones: { deuda: true },
      probabilidad: {
        base: 0.12, max: 0.7,
        intencion: { discutir: 0.3, comerciar: 0.05 },
        deuda: 0.1,
        rasgosA: { codicia: 0.1, rencor: 0.05 },
      },
      resultados: [
        { id: 'paga', peso: 2, si: { puedePagar: true }, favorece: 'a',
          texto: '{a} le reclama la deuda a {b}, que paga hasta la última moneda ({monedas}).',
          consecuencias: {
            transferir: { de: 'b', a: 'a', cantidad: 'deuda' },
            deuda: { saldar: true },
            a: { relaciones: { b: 8 }, emociones: { rabia: -10 } },
          } },
        { id: 'sinBlanca', peso: 2, favorece: 'b',
          texto: '{a} le reclama a {b} lo que le debe. {b} vacía los bolsillos: no tiene ni para pan. Se separan de malas maneras.',
          consecuencias: {
            a: { emociones: { rabia: 15 }, relaciones: { b: -15 } },
            b: { emociones: { tristeza: 10 }, relaciones: { a: -8 } },
            sucesos: [{ tipo: 'deuda', autor: 'b', objetivo: 'a' }],
          } },
        { id: 'empujones', peso: 0.8, pesoPor: { emocionesA: { rabia: 0.03 }, rasgosA: { valentia: 1 } }, favorece: 'a',
          texto: 'La discusión por la deuda acaba a empujones: {b} sale de allí con un ojo morado.',
          consecuencias: {
            b: { estado: 'herido', dias: [1, 2], emociones: { miedo: 15 } },
            a: { emociones: { rabia: -10 } },
            sucesos: [{ tipo: 'agresion', autor: 'a', objetivo: 'b', gravedad: 0.5 }],
          } },
      ],
    },

    /* ---------- Robo entre vecinos ---------- */
    {
      id: 'roboVecinos', nombre: 'Robo', categoria: 'crimen', intervenible: true, victima: 'b',
      inicio: '{a} se acerca demasiado a {b}. Su mano se desliza hacia la bolsa de {b}…',
      condiciones: { relacion: { max: 30 }, vinculoNo: ['familia'], a: { rasgos: { codicia: { min: 0.45 } } }, b: { monedas: { min: 3 } } },
      probabilidad: {
        base: 0.004, max: 0.5,
        intencion: { robar: 0.4 },
        relacion: -0.001,
        rasgosA: { codicia: 0.03, lealtad: -0.02 },
        necesidadesA: { recursos: 0.002 },
        autoridadPresente: 0.3,
        momentos: { noche: 1.6 },
      },
      resultados: [
        { id: 'limpio', peso: 3, pesoPor: { rasgosA: { valentia: 1 } }, favorece: 'a',
          texto: 'Mientras {b} se descuida en {lugar}, alguien le vacía la bolsa ({monedas} monedas). {b} no sabe quién ha sido…',
          consecuencias: {
            transferir: { de: 'b', a: 'a', cantidad: [2, 5] },
            objeto: { de: 'b', a: 'a', prob: 0.4 },
            b: { emociones: { rabia: 15, tristeza: 8 } },
            sucesos: [{ tipo: 'robo', autor: 'a', objetivo: 'b', autorOculto: true }],
          } },
        { id: 'pillado', peso: 2, pesoPor: { rasgosB: { curiosidad: 2 } }, favorece: 'b',
          texto: '{b} pilla a {a} con la mano en su bolsa. Se arma un buen escándalo en {lugar}.',
          consecuencias: {
            a: { emociones: { miedo: 15 } },
            b: { emociones: { rabia: 25 }, relaciones: { a: -30 } },
            sucesos: [{ tipo: 'robo', autor: 'a', objetivo: 'b' }, { tipo: 'acusacion', autor: 'b', objetivo: 'a' }],
          } },
        { id: 'forcejeo', peso: 0.7, pesoPor: { rasgosB: { valentia: 2 } }, favorece: 'b',
          texto: '{b} sorprende a {a} robándole y le planta cara. En el forcejeo, {a} sale malparad{oa}.',
          consecuencias: {
            a: { estado: 'herido', dias: [1, 3], emociones: { miedo: 20 } },
            b: { relaciones: { a: -35 } },
            sucesos: [{ tipo: 'robo', autor: 'a', objetivo: 'b' }, { tipo: 'agresion', autor: 'b', objetivo: 'a', gravedad: 0.5 }],
          } },
      ],
      intervencion: { ayudarA: 'Distraer a {b} para que {a} se salga con la suya', ayudarB: 'Avisar a {b}', aprovecharse: 'Recoger las monedas que caen al suelo' },
    },

    /* ---------- Pelea con heridas ---------- */
    {
      id: 'pelea', nombre: 'Pelea', categoria: 'violencia', intervenible: true, victima: 'b',
      inicio: '{a} se lanza contra {b} con los puños apretados. Los que están cerca se apartan.',
      condiciones: { relacion: { max: -30 }, a: { emociones: { rabia: { min: 45 } } } },
      probabilidad: {
        base: 0.005, max: 0.6,
        intencion: { pelear: 0.45, venganza: 0.25, discutir: 0.05 },
        relacion: -0.003,
        emocionesA: { rabia: 0.004 },
        emocionesB: { rabia: 0.002 },
        rasgosA: { valentia: 0.05 },
        autoridadPresente: 0.5,
      },
      resultados: [
        { id: 'ganaA', peso: 3, pesoPor: { rasgosA: { valentia: 2 }, rasgosB: { valentia: -1 } }, favorece: 'a',
          texto: '{a} y {b} llegan a las manos en {lugar}. {b} acaba en el suelo, malherid{ob}.',
          consecuencias: {
            b: { estado: 'herido', dias: [2, 4], emociones: { miedo: 25 } },
            a: { emociones: { rabia: -20, alegria: 5 } },
            sucesos: [{ tipo: 'agresion', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'ganaB', peso: 2, pesoPor: { rasgosB: { valentia: 2 } }, favorece: 'b',
          texto: '{a} se lanza contra {b}, pero sale escaldad{oa}: es {a} quien acaba malherid{oa}.',
          consecuencias: {
            a: { estado: 'herido', dias: [2, 4], emociones: { miedo: 20 } },
            sucesos: [{ tipo: 'agresion', autor: 'a', objetivo: 'b', gravedad: 0.5 }, { tipo: 'agresion', autor: 'b', objetivo: 'a' }],
          } },
        { id: 'ambos', peso: 1, favorece: null,
          texto: 'La pelea entre {a} y {b} es tan brutal que los dos acaban malheridos.',
          consecuencias: {
            a: { estado: 'herido', dias: [1, 3] },
            b: { estado: 'herido', dias: [1, 3] },
            sucesos: [{ tipo: 'agresion', autor: 'a', objetivo: 'b' }, { tipo: 'agresion', autor: 'b', objetivo: 'a' }],
          } },
        { id: 'muerte', peso: 0.35, muerte: true, pesoPor: { emocionesA: { rabia: 0.01 } }, favorece: 'a',
          texto: 'Un golpe de mala suerte. {b} cae y ya no se levanta. {a} huye de allí con las manos manchadas.',
          consecuencias: {
            b: { muerte: { autor: 'a' } },
            a: { emociones: { miedo: 40, tristeza: 20, rabia: -30 } },
          } },
      ],
      intervencion: { ayudarA: 'Ayudar a {a} a reducir a {b}', ayudarB: 'Defender a {b}', aprovecharse: 'Aprovechar el alboroto para sacar tajada' },
    },

    /* ---------- Venganza ---------- */
    {
      id: 'venganza', nombre: 'Venganza', categoria: 'violencia', intervenible: true, victima: 'b',
      inicio: '{a} lleva días esperando este momento. Se cruza en el camino de {b} con una mirada que da miedo.',
      condiciones: {
        recuerdo: { tipos: ['robo', 'agresion', 'acusacion', 'traicion', 'chantaje', 'amenaza', 'encarcelamiento'], autor: 'b', objetivo: 'a', minIntensidad: 0.2 },
        a: { emociones: { rabia: { min: 35 } } },
      },
      probabilidad: {
        base: 0.01, max: 0.65,
        intencion: { venganza: 0.5 },
        recuerdo: 0.25,
        rasgosA: { rencor: 0.06 },
        emocionesA: { rabia: 0.003 },
        autoridadPresente: 0.5,
      },
      resultados: [
        { id: 'escarmiento', peso: 3, favorece: 'a',
          texto: '{a} se cobra lo que {b} le hizo: le tira al barro delante de todos y le amenaza con algo peor.',
          consecuencias: {
            a: { emociones: { rabia: -25, alegria: 10 } },
            b: { emociones: { miedo: 20, rabia: 10 } },
            sucesos: [{ tipo: 'amenaza', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'desquite', peso: 2, si: { bMonedas: 2 }, favorece: 'a',
          texto: '{a} le quita a {b} {monedas} monedas «por lo que me hiciste».',
          consecuencias: {
            transferir: { de: 'b', a: 'a', cantidad: [2, 4] },
            objeto: { de: 'b', a: 'a', prob: 0.4 },
            a: { emociones: { rabia: -20 } },
            sucesos: [{ tipo: 'robo', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'paliza', peso: 1.5, pesoPor: { rasgosA: { valentia: 2 } }, favorece: 'a',
          texto: '{a} espera a {b} en {lugar} y le da una paliza que no olvidará.',
          consecuencias: {
            b: { estado: 'herido', dias: [2, 5], emociones: { miedo: 30 } },
            a: { emociones: { rabia: -30 } },
            sucesos: [{ tipo: 'agresion', autor: 'a', objetivo: 'b' }],
          } },
        { id: 'muerte', peso: 0.25, muerte: true, pesoPor: { rasgosA: { rencor: 1 } }, favorece: 'a',
          texto: '{a} no se conforma con un escarmiento. Cuando todo acaba, {b} yace sin vida en {lugar}.',
          consecuencias: {
            b: { muerte: { autor: 'a' } },
            a: { emociones: { miedo: 35, rabia: -40 } },
          } },
        { id: 'saleMal', peso: 1.5, pesoPor: { rasgosB: { valentia: 2 } }, favorece: 'b',
          texto: '{a} va a por {b}, pero {b} le estaba esperando. {a} se marcha humillad{oa} y con la nariz rota.',
          consecuencias: {
            a: { estado: 'herido', dias: [1, 2], emociones: { rabia: 10 } },
            sucesos: [{ tipo: 'agresion', autor: 'b', objetivo: 'a' }],
          } },
      ],
      intervencion: { ayudarA: 'Ayudar a {a} a cobrarse su deuda', ayudarB: 'Interponerte para proteger a {b}' },
    },

    /* ---------- Traición ---------- */
    {
      id: 'traicion', nombre: 'Traición', categoria: 'crimen', intervenible: true, victima: 'b',
      inicio: '{a} le propone a {b} «un negocio entre amigos». Algo en su sonrisa no encaja.',
      condiciones: {
        relacion: { min: 25 },
        a: { rasgos: { lealtad: { max: 0.5 }, codicia: { min: 0.5 } } },
        b: { monedas: { min: 3 } },
      },
      probabilidad: {
        base: 0.002, max: 0.25,
        intencion: { robar: 0.12, comerciar: 0.03 },
        rasgosA: { codicia: 0.02, lealtad: -0.03 },
        necesidadesA: { recursos: 0.001 },
      },
      resultados: [
        { id: 'oculta', peso: 2, favorece: 'a',
          texto: '{a} se aprovecha de la confianza de {b} y le estafa {monedas} monedas. {b} todavía no sospecha de su amig{oa}.',
          consecuencias: {
            transferir: { de: 'b', a: 'a', cantidad: [3, 6] },
            objeto: { de: 'b', a: 'a', prob: 0.4 },
            sucesos: [{ tipo: 'robo', autor: 'a', objetivo: 'b', autorOculto: true, gravedad: 0.35 }],
          } },
        { id: 'descubierta', peso: 2, pesoPor: { rasgosB: { curiosidad: 2 } }, favorece: 'b',
          texto: '{b} descubre que {a}, a quien tenía por amig{oa}, le ha estado engañando. No se lo perdonará.',
          consecuencias: {
            a: { relaciones: { b: -10 }, emociones: { miedo: 10 } },
            b: { relaciones: { a: -50 }, emociones: { rabia: 25, tristeza: 20 } },
            sucesos: [{ tipo: 'traicion', autor: 'a', objetivo: 'b' }],
          } },
      ],
      intervencion: { ayudarA: 'Seguirle el juego a {a}', ayudarB: 'Advertir a {b} del engaño', aprovecharse: 'Pedirle a {a} una parte por callar' },
    },

    /* ---------- Delación a la guardia (tres implicados) ---------- */
    {
      id: 'delacion', nombre: 'Delación', categoria: 'justicia', intervenible: true, victima: 'c',
      inicio: '{a} se acerca a {b} y le habla en voz baja, señalando hacia donde suele estar {c}.',
      condiciones: { b: { autoridad: true }, tercero: { tipos: DELITOS, minFiabilidad: 0.4 } },
      probabilidad: {
        base: 0.03, max: 0.7,
        intencion: { delatar: 0.6 },
        recuerdo: 0.3,
        rasgosA: { lealtad: 0.05 },
      },
      resultados: [
        { id: 'encierro', peso: 3, pesoPor: { fiabilidad: 2, rasgosB: { lealtad: 1 }, relacionBC: -0.02 }, favorece: 'a',
          texto: '{a} le cuenta a {b} lo que hizo {c}. {b} no lo duda: {c} pasará unos días en el calabozo.',
          consecuencias: {
            a: { marcarRecuerdo: 'delatado' },
            c: { estado: 'encarcelado', dias: [3, 6], emociones: { rabia: 25 }, relaciones: { a: -40, b: -25 } },
            sucesos: [{ tipo: 'acusacion', autor: 'a', objetivo: 'c' }, { tipo: 'encarcelamiento', autor: 'b', objetivo: 'c' }],
          } },
        { id: 'noLeCree', peso: 2, pesoPor: { relacionBC: 0.02, fiabilidad: -1 }, favorece: 'c',
          texto: '{a} acusa a {c} ante {b}, pero {b} no se lo cree: «Sin pruebas no encierro a nadie».',
          consecuencias: {
            a: { marcarRecuerdo: 'delatado', emociones: { rabia: 10 }, relaciones: { b: -8 } },
          } },
      ],
      intervencion: { ayudarA: 'Respaldar la denuncia de {a}', ayudarB: null, ayudarC: 'Salir en defensa de {c}', mediar: null, aprovecharse: null },
    },

    /* ---------- Chantaje ---------- */
    {
      id: 'chantaje', nombre: 'Chantaje', categoria: 'crimen', intervenible: true, victima: 'b',
      inicio: '{a} se inclina hacia {b} y le susurra algo al oído. {b} se queda blanc{ob}.',
      condiciones: {
        recuerdo: { tipos: ['robo', 'agresion', 'traicion', 'asesinato'], autor: 'b', minIntensidad: 0.15 },
        a: { rasgos: { codicia: { min: 0.5 } } },
        b: { monedas: { min: 2 } },
      },
      probabilidad: {
        base: 0.005, max: 0.4,
        intencion: { robar: 0.15, discutir: 0.1 },
        recuerdo: 0.2,
        rasgosA: { codicia: 0.05, lealtad: -0.03 },
      },
      resultados: [
        { id: 'paga', peso: 3, pesoPor: { rasgosB: { valentia: -2 } }, favorece: 'a',
          texto: '«Sé lo que hiciste», le susurra {a} a {b}. {b}, pálid{ob}, le paga {monedas} monedas por su silencio.',
          consecuencias: {
            transferir: { de: 'b', a: 'a', cantidad: [2, 5] },
            objeto: { de: 'b', a: 'a', prob: 0.4 },
            b: { emociones: { miedo: 20, rabia: 15 }, relaciones: { a: -30 } },
            sucesos: [{ tipo: 'chantaje', autor: 'a', objetivo: 'b', privado: true }],
          } },
        { id: 'seNiega', peso: 2, pesoPor: { rasgosB: { valentia: 2 } }, favorece: 'b',
          texto: '{a} intenta chantajear a {b}, pero {b} le planta cara: «Cuéntaselo a quien quieras».',
          consecuencias: {
            a: { emociones: { rabia: 10 } },
            b: { emociones: { rabia: 20 }, relaciones: { a: -35 } },
            sucesos: [{ tipo: 'amenaza', autor: 'a', objetivo: 'b' }],
          } },
      ],
      intervencion: { ayudarA: 'Apretarle las tuercas a {b} junto a {a}', ayudarB: 'Plantarte al lado de {b}', aprovecharse: 'Exigirle a {a} tu parte' },
    },

    /* ---------- Disputa por un cargo vacante ---------- */
    {
      id: 'campanaCargo', nombre: 'Disputa por el cargo', categoria: 'cargo', intervenible: true,
      inicio: '{a} y {b}, que aspiran a {cargo}, se encuentran en {lugar}. Cada cual llega con sus partidarios.',
      condiciones: { disputa: 'ambos' },
      probabilidad: { base: 0.3, max: 0.6, rasgosA: { valentia: 0.1, sociabilidad: 0.05 } },
      resultados: [
        { id: 'debate', peso: 2, favorece: null,
          texto: '{a} y {b} se enzarzan en un debate a voces sobre {cargo}. Nadie da su brazo a torcer.',
          consecuencias: {
            a: { relaciones: { b: -12 }, emociones: { rabia: 8 } },
            b: { relaciones: { a: -12 }, emociones: { rabia: 8 } },
            sucesos: [{ tipo: 'acusacion', autor: 'a', objetivo: 'b', gravedad: 0.3 }],
          } },
        { id: 'ganaA', peso: 1.5, pesoPor: { rasgosA: { sociabilidad: 2 } }, favorece: 'a',
          texto: '{a} deja en evidencia a {b} delante de todos. Hoy ha ganado unos cuantos apoyos.',
          consecuencias: {
            a: { votos: 2, emociones: { alegria: 10 } },
            b: { emociones: { rabia: 15 }, relaciones: { a: -10 } },
            sucesos: [{ tipo: 'acusacion', autor: 'a', objetivo: 'b', gravedad: 0.3 }],
          } },
        { id: 'ganaB', peso: 1.5, pesoPor: { rasgosB: { sociabilidad: 2 } }, favorece: 'b',
          texto: '{b} se lleva al público con un par de frases bien dichas. {a} se marcha refunfuñando.',
          consecuencias: {
            b: { votos: 2, emociones: { alegria: 10 } },
            a: { emociones: { rabia: 15 }, relaciones: { b: -10 } },
            sucesos: [{ tipo: 'desaire', autor: 'b', objetivo: 'a' }],
          } },
      ],
      intervencion: { ayudarA: 'Hablar a favor de {a}', ayudarB: 'Hablar a favor de {b}', aprovecharse: null },
    },

    /* ---------- Soborno durante la disputa ---------- */
    {
      id: 'sobornoCargo', nombre: 'Soborno', categoria: 'cargo', intervenible: true,
      inicio: '{a}, que aspira a {cargo}, se lleva a {b} aparte. Se oye tintinear una bolsa.',
      condiciones: { disputa: 'a', a: { monedas: { min: 3 } } },
      probabilidad: { base: 0.06, max: 0.35, rasgosA: { codicia: 0.1, lealtad: -0.04 } },
      resultados: [
        { id: 'acepta', peso: 3, pesoPor: { rasgosB: { codicia: 2 } }, favorece: 'a',
          texto: '{a} le desliza {monedas} monedas a {b} «para que vote con cabeza». {b} se las guarda sin decir nada.',
          consecuencias: {
            transferir: { de: 'a', a: 'b', cantidad: [2, 4] },
            objeto: { de: 'a', a: 'b', prob: 0.4 },
            b: { apoyo: 'a' },
            sucesos: [{ tipo: 'soborno', autor: 'a', objetivo: 'b', privado: true }],
          } },
        { id: 'rechaza', peso: 2, pesoPor: { rasgosB: { lealtad: 2 } }, favorece: 'b',
          texto: '{a} intenta comprar el apoyo de {b}, que le devuelve las monedas con desprecio y lo va contando por ahí.',
          consecuencias: {
            b: { relaciones: { a: -20 } },
            sucesos: [{ tipo: 'soborno', autor: 'a', objetivo: 'b' }],
          } },
      ],
      intervencion: { ayudarA: null, ayudarB: null, mediar: 'Denunciar el soborno en voz alta', aprovecharse: 'Pedirle a {a} que te soborne a ti también' },
    },

    /* ---------- Fase 6B: mini eventos de guerra ---------- */
    {
      id: 'discusionGuerra', nombre: 'Discusión por la guerra', categoria: 'conflicto', intervenible: true, soloAdultos: true,
      inicio: '{a} y {b} discuten acaloradamente sobre la guerra en {lugar}.',
      condiciones: { relacion: { max: 30 } },
      probabilidad: { base: 0.04, max: 0.25, emocionesA: { rabia: 0.002 } },
      resultados: [
        { id: 'acalorada', peso: 2,
          texto: '{a} y {b} se reprochan quién tiene la culpa del conflicto en {lugar} y se separan enfadad{oa}s.',
          consecuencias: {
            a: { emociones: { rabia: 10 }, relaciones: { b: -10 } },
            b: { emociones: { rabia: 10 }, relaciones: { a: -10 } },
            sucesos: [{ tipo: 'desaire', autor: 'a', objetivo: 'b', gravedad: 0.2 }],
          } },
        { id: 'reflexion', peso: 1,
          texto: 'Después de levantar la voz, {a} y {b} admiten que nadie quiere ver arder el bosque.',
          consecuencias: {
            a: { emociones: { rabia: -8, tristeza: 5 } },
            b: { emociones: { rabia: -8, tristeza: 5 } },
          } },
      ],
      intervencion: { ayudarA: 'Dar la razón a {a}', ayudarB: 'Dar la razón a {b}', mediar: 'Recordarles lo que cuesta una guerra', aprovecharse: null },
    },
    {
      id: 'reclutamientoVecino', nombre: 'Llamamiento a filas', categoria: 'cargo', intervenible: false, soloAdultos: true,
      condiciones: { a: { autoridad: true } },
      probabilidad: { base: 0.03, max: 0.2, rasgosA: { lealtad: 0.05 } },
      resultados: [
        { id: 'acepta', peso: 1,
          texto: '{a} pide a {b} que arrime el hombro por la defensa de su gente en {lugar}.',
          consecuencias: {
            a: { relaciones: { b: 6 } },
            b: { emociones: { miedo: 8, rabia: 5 }, relaciones: { a: 4 } },
          } },
      ],
    },
    {
      id: 'espionajeSospechoso', nombre: 'Sospechas de espionaje', categoria: 'conflicto', intervenible: true, soloAdultos: true,
      inicio: '{a} acusa a {b} de andar merodeando y haciendo demasiadas preguntas en {lugar}.',
      condiciones: { a: { emociones: { miedo: { min: 35 } } } },
      probabilidad: { base: 0.025, max: 0.18, emocionesA: { miedo: 0.002 } },
      resultados: [
        { id: 'sospecha', peso: 2,
          texto: '{a} acusa en voz alta a {b} de pasar información al otro bando.',
          consecuencias: {
            a: { emociones: { miedo: 8 }, relaciones: { b: -15 } },
            b: { emociones: { rabia: 12 }, relaciones: { a: -15 } },
            sucesos: [{ tipo: 'acusacion', autor: 'a', objetivo: 'b', gravedad: 0.35 }],
          } },
      ],
      intervencion: { ayudarA: 'Apoyar la sospecha de {a}', ayudarB: 'Defender a {b}', aprovecharse: null },
    },
  ];

  /* -------------------------------------------------------------------
   * INTERVENCIÓN DEL JUGADOR (si un mini evento intervenible ocurre cerca)
   *   opciones  textos por defecto (cada mini evento puede cambiarlos o
   *             quitarlos con null en su "intervencion")
   *   tiradas   como las de events.js (Motor.probabilidadTirada)
   *   efectos   para el jugador, como en events.js
   * ------------------------------------------------------------------- */
  const INTERVENCION = {
    opciones: {
      ayudarA: { texto: 'Ponerte de parte de {a}', favorece: 'a' },
      ayudarB: { texto: 'Ponerte de parte de {b}', favorece: 'b' },
      ayudarC: { texto: 'Ponerte de parte de {c}', favorece: 'c' },
      mediar: { texto: 'Intentar calmar los ánimos' },
      aprovecharse: { texto: 'Aprovechar la ocasión para sacar tajada' },
      ignorar: { texto: 'Quedarte mirando' },
      marcharse: { texto: 'Marcharte de allí' },
    },
    tiradas: {
      ayudarViolencia: { etiqueta: 'luchar', base: 0.45, stats: { valentia: 0.012 }, flags: { herido: -0.15 } },
      ayudar: { etiqueta: 'convencer', base: 0.5, stats: { fama: 0.006, lealtadPueblos: 0.006 } },
      mediar: { etiqueta: 'convencer', base: 0.5, stats: { karma: 0.008, fama: 0.005 }, actor: { rabia: -0.004 } },
      aprovecharse: { etiqueta: 'destreza', base: 0.55, stats: { afinidadBosque: 0.004 } },
    },
    efectos: {
      ayudarVictima: { stats: { karma: 3, fama: 2 } },
      ayudarAgresor: { stats: { karma: -3, fama: 1 } },
      ayudarOtro: { stats: { fama: 1 } },
      mediarExito: { stats: { karma: 2, fama: 2, lealtadPueblos: 1 } },
      aprovecharseExito: { stats: { karma: -3 } },
      aprovecharseFallo: { stats: { karma: -2, fama: -2 } },
    },
    textos: {
      ayudarExito: 'Te pones de parte de {x} y das la vuelta a la situación.',
      ayudarFallo: 'Intentas ayudar a {x}, pero no sirve de mucho.',
      heridaFallo: 'En el barullo te llevas un buen golpe.',
      mediarExito: 'Te metes en medio con calma. Poco a poco, {a} y {b} bajan la voz y cada cual sigue su camino.',
      mediarFallo: 'Intentas poner paz, pero nadie te escucha.',
      aprovecharseExito: 'Nadie se fija en ti. Te alejas con {n} monedas más en la bolsa.',
      aprovecharseFallo: '{a} te pilla con las manos donde no debían estar. Ahora todos te miran mal.',
      ignorar: 'Te quedas a un lado, mirando.',
      marcharse: 'Das media vuelta y te alejas. Ya te enterarás de cómo acabó… o no.',
    },
  };

  /* -------------------------------------------------------------------
   * CARGOS públicos. Si su titular muere, huye, es encarcelado o
   * desaparece, empieza una disputa y otro personaje lo ocupa.
   *   nombre     { m, f } · titulo: cómo se nombra el puesto ("la alcaldía")
   *   lugar      su lugar de trabajo (LUGARES)
   *   autoridad  true = puede encarcelar (delaciones y delitos que vea)
   *   aptitud    rasgos que hacen buen candidato (× rasgo)
   *   ambicion   rasgos que hacen QUERER el cargo
   * ------------------------------------------------------------------- */
  const CARGOS = {
    alcalde: {
      nombre: { m: 'alcalde', f: 'alcaldesa' }, titulo: 'la alcaldía', lugar: 'concejo', autoridad: true,
      aptitud: { lealtad: 1, sociabilidad: 0.8, valentia: 0.6 },
      ambicion: { codicia: 0.5, valentia: 0.4 },
    },
    guarda: {
      nombre: { m: 'guarda', f: 'guarda' }, titulo: 'la guardia de las ruinas', lugar: 'puertaRuinas', autoridad: true,
      aptitud: { valentia: 1.2, lealtad: 0.6 },
      ambicion: { valentia: 0.5, rencor: 0.3 },
    },
    // Fase 5: la justicia del pueblo
    alguacil: {
      nombre: { m: 'alguacil', f: 'alguacila' }, titulo: 'el puesto de alguacil', lugar: 'puestoGuardia', autoridad: true,
      aptitud: { valentia: 1, lealtad: 0.9, sociabilidad: 0.3 },
      ambicion: { valentia: 0.4, rencor: 0.3, codicia: 0.2 },
    },
    // Fase 6B: liderazgo de la Aldea del Oasis
    jefaOasis: {
      nombre: { m: 'jefe del Oasis', f: 'jefa del Oasis' }, titulo: 'el liderazgo del Oasis', lugar: 'tiendaJefa', autoridad: true,
      aptitud: { lealtad: 1, valentia: 0.9, sociabilidad: 0.6 },
      ambicion: { valentia: 0.5, codicia: 0.3 },
    },
    // Fase 6C: liderazgo de los Rotos en las Ruinas
    liderRotos: {
      nombre: { m: 'líder de los Rotos', f: 'líder de los Rotos' }, titulo: 'el mando de los Rotos', lugar: 'guaridaRotos', autoridad: false,
      aptitud: { valentia: 1, codicia: 0.6, rencor: 0.5 },
      ambicion: { codicia: 0.7, valentia: 0.6 },
    },
  };

  /* -------------------------------------------------------------------
   * SEMILLAS de conflicto: el director planta una cuando el mundo lleva
   * demasiado tiempo tranquilo. Mismo formato de consecuencias que los
   * mini eventos (a y b los elige el director).
   * ------------------------------------------------------------------- */
  const SEMILLAS = [
    { id: 'prestamo', peso: 2, requiere: { aMonedas: 2 }, texto: '{a} le presta dinero a {b}',
      consecuencias: { transferir: { de: 'a', a: 'b', cantidad: [2, 4] }, deuda: { deudor: 'b', acreedor: 'a', cantidad: 'transferido' } } },
    { id: 'agravio', peso: 2, texto: '{a} se siente ofendid{oa} por {b}',
      consecuencias: { a: { relaciones: { b: -25 }, emociones: { rabia: 20 } },
                       sucesos: [{ tipo: 'desaire', autor: 'b', objetivo: 'a', gravedad: 0.2 }] } },
    { id: 'malaRacha', peso: 1, texto: '{a} pasa una mala racha',
      consecuencias: { a: { necesidades: { recursos: 45 }, monedas: -99, emociones: { tristeza: 15 } } } },
    { id: 'flechazo', peso: 1, texto: '{a} se enamora de {b}',
      consecuencias: { a: { relaciones: { b: 40 }, emociones: { alegria: 10 } } } },
    { id: 'sospecha', peso: 1, texto: '{a} oye que {b} va a por {a}',
      consecuencias: { a: { relaciones: { b: -15 }, emociones: { miedo: 25 } } } },
  ];

  return Object.freeze({
    LUGARES, RUTINAS, RUTINA_POR_DEFECTO, CATEGORIAS, ACCIONES, MINIEVENTOS,
    INTERVENCION, CARGOS, SEMILLAS, OFENSAS, DELITOS,
  });
})();
