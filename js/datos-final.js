'use strict';
/* =====================================================================
 * datos-final.js — DATOS de los finales (fase 7): opciones de La Noche
 * del Despertar, ~15 títulos del jugador, nombres compuestos de final
 * y fragmentos combinables para construir la crónica por capítulos.
 *
 * Solo datos; la lógica vive en final.js.
 * ===================================================================== */

const DatosFinal = (() => {

  /* -------------------------------------------------------------------
   * OPCIONES DE LA NOCHE DEL DESPERTAR (día 30, noche)
   *   id, texto, oculta?
   *   requisitos(ctx)  → '' si disponible, o motivo del bloqueo
   *   probabilidad(ctx)→ número 0..1 (evaluado con reglas del juego)
   * ------------------------------------------------------------------- */
  const OPCIONES_BOSQUE = [
    {
      id: 'calmar',
      texto: 'Calmar al Espíritu y dejar que el bosque vuelva a dormir',
      requisitos(ctx) {
        if (ctx.espiritu.emociones.rabia >= 80) return 'El Espíritu está demasiado furioso para escuchar calma';
        if (ctx.afinidad < 12 && !ctx.conocimiento.origenDespertar && ctx.espiritu.opinion < 10) {
          return 'Necesitas más afinidad con el bosque o comprender el origen del despertar';
        }
        return '';
      },
      probabilidad(ctx) {
        let p = 0.52 + ctx.afinidad * 0.005 + ctx.espiritu.opinion * 0.003;
        if (ctx.conocimiento.origenDespertar) p += 0.14;
        if (ctx.tieneAmuleto || ctx.tieneMedicina) p += 0.08;
        if (ctx.guerra.desenlace === 'pazFirmada') p += 0.1;
        return Util.limitar(p, 0.1, 0.95);
      },
      exito: {
        titulo: 'El sueño sereno',
        texto: 'Hablas despacio junto a las raíces brillantes. El zumbido del claro baja hasta volverse un susurro tibio, y la savia se repliega en paz bajo la tierra.',
      },
      fallo: {
        titulo: 'Calma a medias',
        texto: 'Logras apaciguar parte del claro, pero el peso de los últimos días desborda tu voz y el bosque queda agitado entre sueños.',
      },
    },
    {
      id: 'sellar',
      texto: 'Sellar las raíces bajo la piedra del santuario antiguo',
      requisitos(ctx) {
        if (!ctx.conocimiento.selloAntiguo && !ctx.valeriaViva) {
          return 'No conoces el secreto del sello ni tienes a Valeria de tu parte';
        }
        if (ctx.conocimiento.pergaminoSagrado && ctx.afinidad >= 30) {
          return 'El pergamino antiguo y tu vínculo con el claro te advierten de no sellarlo';
        }
        return '';
      },
      probabilidad(ctx) {
        let p = 0.48 + ctx.valentia * 0.004;
        if (ctx.conocimiento.selloAntiguo) p += 0.16;
        if (ctx.valeriaViva) p += 0.1;
        if (ctx.conocimiento.pergaminoSagrado) p -= 0.12; // contradicción peligrosa
        return Util.limitar(p, 0.1, 0.92);
      },
      exito: {
        titulo: 'La piedra cerrada',
        texto: 'Alzas el sello antiguo mientras la montaña responde con un temblor sordo. Las luces del bosque se apagan una a una tras la barrera de piedra.',
      },
      fallo: {
        titulo: 'Grieta en el sello',
        texto: 'La piedra resiste a medias y se parte en el borde: el bosque queda contenido a la fuerza, latiendo con rencor bajo tierra.',
      },
    },
    {
      id: 'pacto',
      texto: 'Forjar un pacto entre el bosque, el Pueblo y la Aldea del Oasis',
      requisitos(ctx) {
        if (!ctx.conocimiento.pactoOlvidado && !ctx.conocimiento.vinculoRaices) {
          return 'Necesitas conocer el pacto antiguo o el vínculo real de las raíces';
        }
        if (ctx.guerra.desenlace !== 'pazFirmada' && (ctx.repBando.pueblo < 10 || ctx.repBando.aldea < 10)) {
          return 'Requiere paz firmada o buena reputación en ambos bandos (≥ 10)';
        }
        return '';
      },
      probabilidad(ctx) {
        let p = 0.54 + ctx.fama * 0.004 + ctx.karma * 0.004;
        if (ctx.guerra.desenlace === 'pazFirmada') p += 0.16;
        if (ctx.conocimiento.pactoOlvidado && ctx.conocimiento.vinculoRaices) p += 0.1;
        return Util.limitar(p, 0.1, 0.95);
      },
      exito: {
        titulo: 'El pacto renovado',
        texto: 'Ante las raíces iluminadas se sella un acuerdo nuevo: el bosque dará agua y brotes al Oasis, madera caída al Pueblo, y nadie volverá a alzar el hacha contra el claro.',
      },
      fallo: {
        titulo: 'Pacto frágil',
        texto: 'Las palabras se pronuncian sobre el musgo, pero las viejas desconfianzas dejan el acuerdo pendiente de un hilo.',
      },
    },
    {
      id: 'liberar',
      texto: 'Liberar por completo al Espíritu del Bosque',
      requisitos(ctx) {
        if (!ctx.conocimiento.vozBosque && !ctx.conocimiento.pergaminoSagrado) {
          return 'No sabes cómo romper la contención del Espíritu';
        }
        if (ctx.afinidad < 15 && ctx.espiritu.opinion < 15) {
          return 'El Espíritu no confía lo bastante en ti (afinidad u opinión ≥ 15)';
        }
        if (ctx.conocimiento.selloAntiguo && !ctx.conocimiento.pergaminoSagrado) {
          return 'Crees que liberar al Espíritu destruiría el equilibrio del sello';
        }
        return '';
      },
      probabilidad(ctx) {
        let p = 0.50 + ctx.afinidad * 0.005 + ctx.espiritu.emociones.esperanza * 0.003;
        if (ctx.conocimiento.vozBosque && ctx.conocimiento.pergaminoSagrado) p += 0.14;
        return Util.limitar(p, 0.1, 0.95);
      },
      exito: {
        titulo: 'Savia libre',
        texto: 'Desatas los últimos nudos antiguos. Una oleada de polen dorado recorre todo el valle sin arrasar nada, devolviendo vida al lago y al oasis.',
      },
      fallo: {
        titulo: 'Despertar indómito',
        texto: 'La energía antigua escapa más rápido de lo que puedes guiarla y cubre de brotes salvajes medio camino real.',
      },
    },
    {
      id: 'crecer',
      texto: 'Apartarte y dejar que el bosque crezca según su propio curso',
      requisitos() { return ''; },
      probabilidad(ctx) {
        return Util.limitar(0.68 + ctx.afinidad * 0.002 - ctx.guerra.tension * 0.15, 0.25, 0.9);
      },
      exito: {
        titulo: 'El curso natural',
        texto: 'No impones nada. Observas en silencio cómo las raíces eligen su propio camino alrededor de las aldeas.',
      },
      fallo: {
        titulo: 'Crecimiento desbocado',
        texto: 'Sin nadie que lo guíe ni lo frene, el bosque avanza de forma imprevisible sobre senderos y lindes.',
      },
    },
    {
      id: 'destruir',
      texto: 'Atacar el corazón del claro y quemar las raíces',
      requisitos(ctx) {
        if (ctx.afinidad >= 45) return 'Tu vínculo con el bosque te impide herir su corazón';
        if (!ctx.tieneArma && !ctx.tieneFuego && ctx.valentia < 20) {
          return 'Necesitas un arma, fuego o suficiente valentía (≥ 20)';
        }
        return '';
      },
      probabilidad(ctx) {
        let p = 0.42 + ctx.valentia * 0.006;
        if (ctx.tieneFuego) p += 0.18;
        if (ctx.tieneArma) p += 0.1;
        p -= ctx.espiritu.emociones.rabia * 0.002;
        return Util.limitar(p, 0.08, 0.9);
      },
      exito: {
        titulo: 'Ceniza en el claro',
        texto: 'El fuego y el acero rompen la savia central. El Bosque Callado enmudece por fin bajo una columna de humo gris.',
      },
      fallo: {
        titulo: 'La furia del claro',
        texto: 'Las raíces se alzan como látigos ante tu ataque. Logras salir vivo del claro, pero el bosque despierta lleno de cólera.',
      },
    },
    {
      id: 'botin',
      texto: 'Aprovechar el desconcierto de la noche para desaparecer con tu botín',
      oculta: true,
      requisitos(ctx) {
        if (ctx.banda.miembro || ctx.monedas >= 25 || ctx.huella.robos >= 2) return '';
        return 'Solo para quienes han hecho fortuna o vida en las sombras';
      },
      probabilidad(ctx) {
        return Util.limitar(0.65 + (ctx.tieneSigilo ? 0.15 : 0) - ctx.fama * 0.002, 0.2, 0.95);
      },
      exito: {
        titulo: 'Huida entre luces',
        texto: 'Mientras todos miran hacia el resplandor del claro, cargas tus alforjas y cruzas el paso sin dejar rastro.',
      },
      fallo: {
        titulo: 'Camino cerrado',
        texto: 'Las raíces bloquean tu huida antes de que salgas del valle, obligándote a soltar parte de la carga.',
      },
    },
  ];

  /* -------------------------------------------------------------------
   * NOMBRES PROPIOS DEL FINAL (combinación Bosque + Guerra)
   * ------------------------------------------------------------------- */
  const NOMBRE_BOSQUE = {
    calmar_ok: 'El bosque dormido',
    calmar_fail: 'El bosque inquieto',
    sellar_ok: 'El sello de piedra',
    sellar_fail: 'El sello agrietado',
    pacto_ok: 'El pacto de las raíces',
    pacto_fail: 'La promesa inconclusa',
    liberar_ok: 'El Espíritu libre',
    liberar_fail: 'La savia desbordada',
    crecer_ok: 'El bosque soberano',
    crecer_fail: 'La espesura indómita',
    destruir_ok: 'El claro en cenizas',
    destruir_fail: 'La cólera del claro',
    botin_ok: 'Sombras tras el resplandor',
    botin_fail: 'Botín atrapado',
    ausente_ok: 'El bosque decidió solo',
  };

  const NOMBRE_GUERRA = {
    pazFirmada: 'la paz firmada',
    victoriaPueblo: 'la victoria del Pueblo',
    victoriaAldea: 'el triunfo del Oasis',
    aniquilacionPueblo: 'las ruinas del Pueblo',
    aniquilacionAldea: 'el silencio del Oasis',
  };

  const NOMBRE_TEMPRANO = {
    muerte: 'Un paso en falso antes del alba',
    ejecucion: 'La sentencia de la plaza',
    destierro: 'Caminos cerrados para siempre',
    marcha: 'El adiós antes de la tormenta',
  };

  /* -------------------------------------------------------------------
   * ~15 TÍTULOS DEL JUGADOR (evaluados en orden de prioridad)
   * ------------------------------------------------------------------- */
  const TITULOS = [
    {
      id: 'desterrado', nombre: 'el Desterrado',
      desc: 'Tus pasos quedaron prohibidos tras las fronteras del valle.',
      test: (ctx) => ctx.causaFin === 'destierro' || ctx.destierrosActivos >= 2,
    },
    {
      id: 'mediador', nombre: 'el Mediador',
      desc: 'Supiste tender puentes cuando todos afilaban lanzas.',
      test: (ctx) => (ctx.guerra.desenlace === 'pazFirmada' || ctx.guerra.accionesJugador.treguas >= 1) &&
        ctx.karma >= 10 && ctx.repBando.pueblo >= 5 && ctx.repBando.aldea >= 5,
    },
    {
      id: 'guardianBosque', nombre: 'el Guardián del bosque',
      desc: 'Escuchaste las raíces cuando casi todos temían mirarlas.',
      test: (ctx) => ctx.afinidad >= 22 && ['calmar', 'pacto', 'liberar'].includes(ctx.decisionBosque),
    },
    {
      id: 'incendiario', nombre: 'el Azote del claro',
      desc: 'Enfrentaste el despertar con fuego, hacha y desconfianza.',
      test: (ctx) => ctx.decisionBosque === 'destruir' || ctx.afinidad <= -18 || ctx.espiritu.hechos.talas >= 1,
    },
    {
      id: 'erudito', nombre: 'el Erudito del claro',
      desc: 'Reuniste las piezas ocultas del valle antes de tomar partido.',
      test: (ctx) => ctx.piezas >= 4,
    },
    {
      id: 'mercaderGuerra', nombre: 'el Mercader de la guerra',
      desc: 'Viste oportunidad donde otros solo veían miedo y escasez.',
      test: (ctx) => (ctx.guerra.accionesJugador.armasEntregadas.pueblo + ctx.guerra.accionesJugador.armasEntregadas.aldea) >= 2 ||
        (ctx.huella.comercios >= 5 && ctx.monedas >= 20),
    },
    {
      id: 'traidor', nombre: 'el Traidor',
      desc: 'Cambiaste de lealtad cuando el viento dejó de soplar a favor.',
      test: (ctx) => !!ctx.guerra.desertorDe || ctx.banda.traicionado || ctx.banda.traficoCortado,
    },
    {
      id: 'sombra', nombre: 'la Sombra',
      desc: 'Actuaste entre puertas cerradas y nadie pudo probar tu nombre.',
      test: (ctx) => ctx.huella.robos >= 2 && ctx.huella.delitosDescubiertos <= 1,
    },
    {
      id: 'roto', nombre: 'el Roto de las ruinas',
      desc: 'Encontraste casa entre los muros caídos y los tratos prohibidos.',
      test: (ctx) => ctx.banda.miembro || ctx.banda.reputacion >= 35,
    },
    {
      id: 'heroePueblo', nombre: 'el Héroe del pueblo',
      desc: 'Las calles empedradas del Pueblo recordarán tu nombre con orgullo.',
      test: (ctx) => ctx.repBando.pueblo >= 20 || (ctx.repZonas.pueblo >= 25 && ctx.lealtadPueblos >= 10),
    },
    {
      id: 'campeonOasis', nombre: 'el Campeón del Oasis',
      desc: 'La Aldea del Oasis te contó entre los defensores de su agua.',
      test: (ctx) => ctx.repBando.aldea >= 20 || ctx.repZonas.desierto >= 25,
    },
    {
      id: 'manoDura', nombre: 'la Mano Dura',
      desc: 'Abriste camino a golpes cuando las palabras no bastaron.',
      test: (ctx) => ctx.valentia >= 22 && (ctx.huella.combates >= 2 || ctx.huella.muertesCausadas >= 1),
    },
    {
      id: 'benefactor', nombre: 'el Benefactor',
      desc: 'No pasaste de largo ante quienes pedían una mano en el camino.',
      test: (ctx) => ctx.huella.ayudas >= 3 && ctx.karma >= 12,
    },
    {
      id: 'ermitano', nombre: 'el Ermitaño',
      desc: 'Cruzaste los treinta días casi sin hacer ruido ni reclamar aplausos.',
      test: (ctx) => Math.abs(ctx.fama) < 12 && ctx.huella.delitosDescubiertos === 0 && ctx.huella.combates === 0,
    },
    {
      id: 'caminante', nombre: 'el Caminante del valle',
      desc: 'Recorriste los cinco biomas dejando tu propia huella en la historia.',
      test: () => true,
    },
  ];

  /* -------------------------------------------------------------------
   * FRAGMENTOS COMBINABLES POR CAPÍTULO (múltiples variantes)
   * ------------------------------------------------------------------- */
  const FRAGMENTOS = {
    bosqueIntro: {
      alto: [
        'Al llegar la última noche, el Bosque Callado latía como un corazón despierto y luminoso.',
        'Las luciérnagas y raíces brillaban desde el lindero hasta el claro cuando cayó el día treinta.',
      ],
      medio: [
        'En la noche trigésima, un rumor verde recorría el suelo del bosque esperando una señal.',
        'El despertar del bosque alcanzó su punto crítico bajo la luna del último día.',
      ],
      bajo: [
        'Incluso contenido, el bosque conservaba un pulso antiguo bajo el musgo en la noche final.',
        'La noche trigésima encontró al claro callado pero atento, midiendo cada paso en la espesura.',
      ],
    },
    espirituEstado: {
      calma: 'El Espíritu del Bosque guardó serenidad y no olvidó la suavidad con la que trataste su claro.',
      inquietud: 'En el corazón del claro quedó una inquietud profunda tras tantos días de tensión en el valle.',
      rabia: 'La cólera del Espíritu resonaba en los troncos viejos, marcada por las heridas sufridas.',
      esperanza: 'Una luz tibia de esperanza envolvió las copas altas al terminar el ciclo.',
    },
    guerraInfluencia: {
      pazJugador: 'Tu mediación y tus treguas pesaron más que los tambores de guerra.',
      saboteador: 'Tus sabotajes en la sombra alteraron los suministros y cambiaron el equilibrio de fuerzas.',
      armador: 'El acero y los recursos que moviste alimentaron la balanza del combate.',
      asesinoLider: 'La muerte de líderes clave dejó un vacío que precipitó los acontecimientos.',
      espectador: 'Aunque recorriste sus caminos, el conflicto siguió principalmente el impulso de sus propios líderes.',
    },
    epilogosNinos: [
      '{nombre} siguió creciendo lejos de las armas, escuchando historias sobre lo ocurrido en el valle.',
      '{nombre} conservó la alegría de la infancia y algún día preguntará por el viajero que pasó por su puerta.',
      '{nombre} corrió seguro por los patios mientras los mayores reconstruían el mañana.',
    ],
    epilogosVivos: {
      carino: '{nombre} ({oficio}) recuerda tu nombre como el de un viejo amigo en {zona}.',
      amable: '{nombre} ({oficio}) siguió adelante con su vida en {zona} y guarda buen recuerdo de ti.',
      neutral: '{nombre} ({oficio}) continuó con sus tareas cotidianas en {zona}.',
      hostil: '{nombre} ({oficio}) sigue desconfiando cada vez que alguien menciona tu paso por {zona}.',
      odio: '{nombre} ({oficio}) no ha perdonado tus agravios y aprieta los dientes al oír tu nombre.',
    },
    epilogosEstados: {
      herido: '{nombre} ({oficio}) se repone poco a poco de sus heridas en {zona}.',
      encarcelado: '{nombre} ({oficio}) cumple condena tras las rejas por sus actos.',
      huido: '{nombre} ({oficio}) marchó lejos del valle buscando un lugar más tranquilo.',
      desaparecido: 'Nadie volvió a tener noticias ciertas de {nombre} ({oficio}).',
      muerto: '{nombre} ({oficio}) no llegó a ver el final de estos treinta días.',
    },
  };

  return Object.freeze({
    OPCIONES_BOSQUE,
    NOMBRE_BOSQUE,
    NOMBRE_GUERRA,
    NOMBRE_TEMPRANO,
    TITULOS,
    FRAGMENTOS,
  });
})();
