'use strict';
/* =====================================================================
 * conversacion.js — Hablar con un personaje (fase 3A).
 *
 * Igual que Motor con los eventos, este módulo NO toca la interfaz:
 * prepara lo que la ventana de decisiones (dialog.js) debe mostrar y
 * aplica la opción elegida. flow.js (Flujo.hablarCon) une las piezas.
 *
 * Las respuestas se componen con PLANTILLAS de texto con variantes. Qué
 * variante sale depende de:
 *   - su opinión del jugador (tono: cariño, amable, neutral, hostil, odio),
 *   - su emoción dominante (línea del narrador: «Bartolo aprieta los dientes»),
 *   - su personalidad (los poco sociables son parcos; los supersticiosos
 *     hablan de augurios; los codiciosos, de dinero…),
 *   - lo que recuerda de ti («No he olvidado que me robaste…»).
 *
 * Marcadores de las plantillas:
 *   {nombre} el jugador · {yo} el personaje · {oficio}
 *   {o} 'o' / 'a' según el género del personaje (inquiet{o})
 *   {recuerdo} lo que recuerda · {fuente} quién se lo contó
 * ===================================================================== */

const Conversacion = (() => {
  const TIPO = { nombre: 'Conversación', color: '#4f8f8a' };

  const ACCIONES = [
    { id: 'saludar', texto: 'Saludar' },
    { id: 'rumores', texto: 'Preguntar por rumores' },
    { id: 'ayudar', texto: 'Ofrecer tu ayuda' },
    { id: 'favor', texto: 'Pedir un favor' },
    { id: 'comerciar', texto: 'Comerciar' },
    { id: 'hotel', texto: 'Habitación del hotel' },
    { id: 'regalar', texto: 'Regalarle algo' },
    { id: 'guerra', texto: 'Asuntos de guerra…' },
    { id: 'banda', texto: 'Tratos y saberes…' },
    { id: 'acciones', texto: 'Otras acciones…' },
    { id: 'amenazar', texto: 'Amenazar' },
    { id: 'despedirse', texto: 'Despedirte' },
  ];

  /* =================================================================
   * PLANTILLAS (datos): añade variantes libremente
   * ================================================================= */
  const PLANTILLAS = {
    // Primera frase al acercarte, según su opinión de ti
    acogida: {
      carino: ['¡{nombre}! Qué alegría verte por aquí.', '¡Mira quién viene! Siéntate, {nombre}, siéntate.', 'Siempre es un buen día si te veo, {nombre}.'],
      amable: ['Hola, {nombre}. ¿Qué te trae por aquí?', 'Buenas, {nombre}. Me alegra verte.', '¿Qué tal el camino, {nombre}?'],
      neutral: ['¿Sí? ¿Querías algo?', 'Buenas. Creo que no nos conocemos mucho.', 'Hola, forastero. ¿Qué se te ofrece?'],
      hostil: ['Ah. Eres tú.', '¿Qué quieres ahora?', 'No tengo mucho tiempo para ti.'],
      odio: ['Aléjate de mí.', 'Tienes valor para acercarte, después de todo.', 'Ni se te ocurra dar un paso más.'],
    },
    // Los poco sociables sustituyen así la acogida neutral o amable
    parco: ['Mm.', '¿Qué?', 'Di lo que tengas que decir.'],
    // Línea del narrador según la emoción dominante
    animo: {
      miedo: ['{yo} mira a todos lados, inquiet{o}.', 'A {yo} le tiemblan los bigotes.', '{yo} da un respingo al oírte llegar.'],
      rabia: ['{yo} aprieta los dientes.', 'A {yo} se le eriza el pelo del lomo.', '{yo} habla entre dientes, a punto de estallar.'],
      tristeza: ['{yo} tiene los ojos hinchados de llorar.', '{yo} suspira sin darse cuenta.', 'A {yo} se le ve abatid{o}.'],
      alegria: ['{yo} sonríe de oreja a oreja.', '{yo} tararea algo mientras trabaja.', 'A {yo} le brillan los ojos.'],
    },
    // Lo que recuerda de ti
    recuerdoBueno: ['Todavía me acuerdo de que {recuerdo}.', 'No olvido que {recuerdo}.', 'Sé que {recuerdo}. Eso dice mucho de ti.'],
    recuerdoMalo: ['No he olvidado que {recuerdo}.', 'Sé que {recuerdo}.', 'Ya sé que {recuerdo}. No te creas que no.'],
    // Fase 4: cómo te conoce la zona
    reputacion: {
      heroe: ['Aquí se habla bien de ti.'],
      sospechoso: ['Por aquí se dicen cosas de ti que no me gustan.'],
      buscado: ['Hay quien pagaría por saber dónde estás.'],
    },
    // Toques de personalidad
    supersticioso: ['Las plumas dicen que hoy no es día de fiarse de nadie.', 'Anoche aulló algo en el claro. Mal augurio.', 'Ten cuidado con la luna de estos días.'],
    codicioso: ['Si vienes a comprar, hoy hago buen precio.', 'El tiempo es dinero, {nombre}.'],
    curioso: ['¿De dónde dices que vienes? Cuéntame, cuéntame.', 'Siempre me pregunto qué buscan los que viajan solos.'],

    respuestaSaludo: {
      carino: ['¡Un abrazo, {nombre}! Me alegras el día.', 'Ojalá vinieras más a menudo.'],
      amable: ['Igualmente. Que tengas buen camino.', 'Gracias por pararte a saludar.'],
      neutral: ['Hola, hola.', 'Buenas.'],
      hostil: ['Ya. Hola.', 'Si tú lo dices.'],
      odio: ['No me hables.', 'Ahórrate los saludos.'],
    },
    yaSaludado: ['Ya nos hemos saludado hoy, {nombre}.', 'Sí, sí, hola otra vez.'],

    rumorIntro: ['Pues mira, dicen que', 'Te lo cuento, pero que no salga de aquí:', 'Se comenta por ahí que', '¿Sabes lo último? Pues que'],
    rumorVisto: ['Lo vi con mis propios ojos.', 'Estaba allí, lo vi todo.'],
    rumorFiable: ['Me lo contó {fuente}, y no suele mentir.', 'Lo sé por {fuente}.'],
    rumorDudoso: ['Me lo contó {fuente}… aunque vete a saber.', 'Eso dice {fuente}, pero yo no pondría la mano en el fuego.'],
    sinRumores: ['No sé nada nuevo, la verdad.', 'Todo está muy tranquilo últimamente.', 'Si me entero de algo, te lo cuento.'],
    reservado: ['No me gusta ir contando cosas de los demás.', 'Lo que pasa en el camino, en el camino se queda.'],
    niegaRumores: ['¿A ti? A ti no te cuento nada.', 'Pregúntale a otro.'],

    gracias: {
      carino: ['¡Eres un sol, {nombre}! No sé qué haría sin ti.', 'Como siempre, llegas cuando más falta haces.'],
      amable: ['Muchas gracias, de verdad. Me has quitado un peso de encima.', 'Te debo una, {nombre}.'],
      neutral: ['Vaya… gracias. No me lo esperaba.', 'Gracias. Eres más amable de lo que pareces.'],
      hostil: ['Hmm. Gracias, supongo.', 'No creas que con esto lo arreglas todo.'],
      odio: ['…No pienses que esto cambia nada.'],
    },
    rechazaAyuda: ['No quiero nada de ti.', 'Prefiero arreglármelas sol{o}.'],
    favorSi: ['Está bien, toma. Pero me debes una.', 'Por ser tú, vale.', 'Anda, cógelo antes de que me arrepienta.'],
    favorNo: ['Lo siento, {nombre}, no puedo.', 'Ni hablar.', '¿Y qué gano yo con eso?'],
    amenazaCede: ['¡Está bien, está bien! Toma, pero déjame en paz.', 'N-no hace falta ponerse así… Toma.'],
    amenazaPlanta: ['¿Me amenazas? ¿A mí? Vete antes de que te arrepientas.', 'No me das miedo, {nombre}. Lárgate.', 'Atrévete y verás.'],
    despedida: {
      carino: ['¡Vuelve pronto, {nombre}!'],
      amable: ['Que tengas buen viaje.'],
      neutral: ['Adiós.'],
      hostil: ['Por fin.'],
      odio: ['Y no vuelvas.'],
    },
    noHabla: ['{yo} se aparta de ti sin decir palabra.', '{yo} te da la espalda en cuanto te ve.'],
  };

  /* =================================================================
   * UTILIDADES
   * ================================================================= */
  const elegir = (lista) => lista[Math.floor(Estado.aleatorio() * lista.length)];
  const comillas = (t) => `«${t}»`;

  function rellenar(texto, id, extra = {}) {
    const d = Mente.definicion(id);
    return texto
      .replace(/\{nombre\}/g, Mente.nombre('jugador'))
      .replace(/\{yo\}/g, d.nombre)
      .replace(/\{oficio\}/g, Vida.oficio(id))
      .replace(/\{o\}/g, d.genero === 'f' ? 'a' : 'o')
      .replace(/\{recuerdo\}/g, extra.recuerdo || '')
      .replace(/\{fuente\}/g, extra.fuente || 'alguien');
  }

  /** Tono según su opinión del jugador. */
  function tono(id) {
    const o = Mente.estado(id).opinion;
    if (o <= -50) return 'odio';
    if (o <= -15) return 'hostil';
    if (o >= 50) return 'carino';
    if (o >= 15) return 'amable';
    return 'neutral';
  }

  /** La emoción que más destaca (o null): alta, o muy por encima de su base. */
  function emocionDominante(st) {
    let mejor = null, mv = 0;
    for (const e of ['miedo', 'rabia', 'tristeza', 'alegria']) {
      const v = st.emociones[e];
      if ((v >= 60 || v - st.emocionesBase[e] >= 20) && v > mv) { mv = v; mejor = e; }
    }
    return mejor;
  }

  /** Con mucho odio o mucho miedo no quiere ni hablar. */
  function quiereHablar(id) {
    if (Acciones.dormido(id)) return false;
    const st = Mente.estado(id);
    return st.opinion > -70 && st.emociones.miedo < 85;
  }

  /** Probabilidad de que te haga un favor. */
  function probabilidadFavor(id) {
    const st = Mente.estado(id), pe = st.personalidad;
    const fama = { heroe: 0.15, sospechoso: -0.15, buscado: -0.3 }[Justicia.estadoReputacion(st.ubicacion.zona)] || 0;
    const trato = (ConfigMundo.zonas[st.ubicacion.zona] || {}).trato || 0;
    const fameBando = typeof Guerra !== 'undefined' && Guerra.bandoDePersonaje(id)
      ? Guerra.reputacionBando(Guerra.bandoDePersonaje(id)) * 0.002 : 0;
    return Util.limitar(fama + fameBando + trato + 0.2 + st.opinion / 160 + (st.emociones.confianza - 50) / 200 +
      pe.sociabilidad * 0.1 - pe.codicia * 0.2, 0.05, 0.9);
  }

  function titulo(id) {
    const d = Mente.definicion(id);
    return `${d.nombre}, ${Mente.nombreEspecie(id)} ${Vida.oficio(id)}`;
  }

  /* =================================================================
   * VENTANA
   * ================================================================= */

  /** Texto al acercarte: ánimo (narrador) + saludo + lo que recuerda de ti. */
  function acogida(id) {
    const st = Mente.estado(id), pe = st.personalidad, t = tono(id);
    if (Acciones.dormido(id)) return rellenar('{yo} duerme profundamente.', id);
    if (!quiereHablar(id)) return rellenar(elegir(PLANTILLAS.noHabla), id);

    const partes = [];
    const emo = emocionDominante(st);
    if (emo) partes.push(rellenar(elegir(PLANTILLAS.animo[emo]), id));

    let frase = pe.sociabilidad < 0.35 && (t === 'neutral' || t === 'amable')
      ? elegir(PLANTILLAS.parco)
      : elegir(PLANTILLAS.acogida[t]);
    const rec = Mente.recuerdoDestacado(id, 0, 6);
    if (rec) {
      const lista = rec.valor > 0 ? PLANTILLAS.recuerdoBueno : PLANTILLAS.recuerdoMalo;
      frase += ' ' + elegir(lista).replace('{recuerdo}', Mente.describir(rec, { hablante: id }));
    } else if (pe.supersticion >= 0.8 && Estado.aleatorio() < 0.5) {
      frase += ' ' + elegir(PLANTILLAS.supersticioso);
    } else if (pe.codicia >= 0.7 && Estado.aleatorio() < 0.35) {
      frase += ' ' + elegir(PLANTILLAS.codicioso);
    } else if (pe.curiosidad >= 0.8 && Estado.aleatorio() < 0.35) {
      frase += ' ' + elegir(PLANTILLAS.curioso);
    }
    const reputacion = Justicia.estadoReputacion(st.ubicacion.zona);
    if (PLANTILLAS.reputacion[reputacion]) frase += ' ' + elegir(PLANTILLAS.reputacion[reputacion]);
    if (typeof Guerra !== 'undefined' && !Mente.esNino(id)) {
      const bando = Guerra.bandoDePersonaje(id);
      const fase = Guerra.fase();
      if (bando) {
        const repB = Guerra.estadoReputacionBando(bando);
        if (repB === 'aliado') frase += ' Te consideramos uno de los nuestros.';
        else if (repB === 'enemigo') frase += ' En este bando no olvidamos lo que has hecho contra nosotros.';
      }
      if (Guerra.tension() >= 0.3 && Estado.aleatorio() < 0.45) {
        const d = Mente.definicion(id);
        const post = d.posturaGuerra || 'neutral';
        const frases = (DatosGuerra.FRASES_GUERRA[post] || {})[fase];
        if (frases && frases.length) frase += ' ' + elegir(frases);
      }
    }
    partes.push(comillas(rellenar(frase, id)));
    return partes.join('\n');
  }

  /** Lo que la ventana de decisiones debe mostrar (mismo formato que Motor.vistaEvento). */
  function vista(id, texto) {
    const c = Mente.charlaDeHoy(id);
    const habla = quiereHablar(id);
    const no = 'No quiere hablar contigo';
    const d = Mente.definicion(id);
    const esHotel = !!(d && d.hotelServicio);
    const opsGuerra = typeof Guerra !== 'undefined' && habla ? Guerra.opcionesConversacion(id) : [];
    const opsBanda = typeof Banda !== 'undefined' && habla ? Banda.opcionesConversacion(id) : [];
    const motivos = {
      saludar: habla ? '' : no,
      rumores: !habla ? no : c.rumorNegado ? 'Hoy ya no te contará nada' : '',
      ayudar: !habla ? no : c.ayuda ? 'Ya le has ayudado hoy' : '',
      favor: !habla ? no : c.favor ? 'Ya le has pedido un favor hoy' : '',
      amenazar: Acciones.dormido(id) ? 'Está dormido' : Mente.esNino(id) ? 'Es un niño' : '',
      comerciar: !habla ? no : Inventario.comercia(id) ? '' : 'No te tiene confianza para tratos',
      hotel: Acciones.dormido(id) ? 'Está dormido' : '',
      regalar: !habla ? no : Inventario.lista().length ? '' : 'No llevas nada',
      guerra: !habla ? no : '',
      banda: !habla ? no : '',
      acciones: '',
      despedirse: '',
    };
    const opciones = ACCIONES
      .map((a, indice) => ({
        id: a.id,
        indice,
        texto: a.texto + (a.id === 'ayudar' ? ' (pasa el tiempo)' : ''),
        disponible: !motivos[a.id],
        motivo: motivos[a.id],
        probabilidad: a.id === 'favor' && !motivos.favor ? probabilidadFavor(id) : null,
      }))
      .filter((o) => (o.id !== 'hotel' || esHotel) && (o.id !== 'guerra' || opsGuerra.length > 0) && (o.id !== 'banda' || opsBanda.length > 0));
    return { id: 'charla-' + id, titulo: titulo(id), texto, tipoNombre: TIPO.nombre, tipoColor: TIPO.color, opciones };
  }

  /* =================================================================
   * RESPUESTAS
   * ================================================================= */

  /**
   * Aplica la opción elegida.
   * @param {object} lugar { zona, x, y } dónde ocurre (para los testigos)
   * @returns {{ texto, fin?, cerrar?, aviso?, cambios?, tiempo?, probabilidad?, exito?, titulo, tipoNombre, tipoColor }}
   *   fin = la conversación termina (se muestra el resultado); si no, sigue
   *   con "texto" como nueva respuesta.
   */
  function responder(id, indice, lugar) {
    const accion = ACCIONES[indice] ? ACCIONES[indice].id : 'despedirse';
    const r = ({
      saludar, rumores, ayudar, favor, amenazar, despedirse,
      // Fase 4: flow.js abre el submenú correspondiente
      comerciar: () => ({ submenu: 'comercio' }),
      hotel: () => ({ submenu: 'hotel' }),
      regalar: () => ({ submenu: 'regalo' }),
      guerra: () => ({ submenu: 'guerra' }),
      banda: () => ({ submenu: 'banda' }),
      acciones: () => ({ submenu: 'acciones' }),
    })[accion](id, lugar);
    return Object.assign({ titulo: titulo(id), tipoNombre: TIPO.nombre, tipoColor: TIPO.color, cambios: [], accion }, r);
  }

  function saludar(id) {
    const c = Mente.charlaDeHoy(id);
    if (c.saludo) return { texto: comillas(rellenar(elegir(PLANTILLAS.yaSaludado), id)) };
    c.saludo = true;
    // Un recuerdo pequeño y privado: saludar a diario suma, pero poco
    Mente.registrar({ tipo: 'saludo', autor: 'jugador', objetivo: id, privado: true });
    return { texto: comillas(rellenar(elegir(PLANTILLAS.respuestaSaludo[tono(id)]), id)) };
  }

  function rumores(id) {
    const st = Mente.estado(id), pe = st.personalidad, c = Mente.charlaDeHoy(id);
    if (tono(id) === 'odio') {
      c.rumorNegado = true;
      return { texto: comillas(rellenar(elegir(PLANTILLAS.niegaRumores), id)) };
    }
    const rec = Mente.rumorParaJugador(id);
    if (!rec) return { texto: comillas(rellenar(elegir(PLANTILLAS.sinRumores), id)) };

    // Los sociables (y quien te aprecia) cuentan más cosas
    const ganas = 0.45 + pe.sociabilidad * 0.45 + st.opinion / 200;
    if (Estado.aleatorio() >= ganas) {
      c.rumorNegado = true;
      return { texto: comillas(rellenar(elegir(PLANTILLAS.reservado), id)) };
    }

    Mente.marcarContado(id, rec);
    const que = Mente.describir(rec, { hablante: id });
    const fuente = Mente.nombre(rec.fuente);
    let coletilla;
    if (rec.directo) coletilla = elegir(PLANTILLAS.rumorVisto);
    else if (rec.fiabilidad >= 0.6) coletilla = elegir(PLANTILLAS.rumorFiable);
    else coletilla = elegir(PLANTILLAS.rumorDudoso);

    // Al diario (solo si es una versión que no conocías)
    const d = Mente.definicion(id);
    Mente.apuntarRumor(rec, `Te lo cuenta ${d.nombre}`,
      `«${Mente.capitalizar(que)}». ${rec.directo ? 'Dice que lo vio con sus propios ojos.' : `Se lo contó ${fuente}.`}`);

    return { texto: comillas(rellenar(`${elegir(PLANTILLAS.rumorIntro)} ${que}. ${coletilla}`, id, { fuente })) };
  }

  function ayudar(id, lugar) {
    const d = Mente.definicion(id), c = Mente.charlaDeHoy(id);
    if (tono(id) === 'odio') {
      return { fin: true, texto: comillas(rellenar(elegir(PLANTILLAS.rechazaAyuda), id)) };
    }
    c.ayuda = true;
    Estado.sumarHuella('ayudas', 1);
    const tarea = d.tarea || 'Le echas una mano con sus cosas durante un buen rato.';
    const cambios = Estado.aplicarEfectos({
      stats: { karma: 2 },
      suceso: { tipo: 'ayuda', autor: 'jugador', objetivo: id },
    }, lugar);
    Estado.registrar({ tipo: 'charla', titulo: `Ayudas a ${d.nombre}`, texto: tarea });
    return {
      fin: true, tiempo: 1, cambios,
      texto: `${tarea}\n${comillas(rellenar(elegir(PLANTILLAS.gracias[tono(id)]), id))}`,
    };
  }

  function favor(id) {
    const d = Mente.definicion(id), c = Mente.charlaDeHoy(id);
    c.favor = true;
    const probabilidad = probabilidadFavor(id);
    const exito = Estado.aleatorio() < probabilidad;
    if (!exito) {
      Mente.aplicarEfecto(id, { opinion: -3 });   // pedir y que te digan que no, también deja huella
      Estado.registrar({ tipo: 'charla', titulo: `${d.nombre} no te hace el favor` });
      return { fin: true, probabilidad, exito, texto: comillas(rellenar(elegir(PLANTILLAS.favorNo), id)) };
    }
    const da = d.favor || { monedas: 2 };
    const cambios = Estado.aplicarEfectos({ sumarFlags: da });
    // Él lo recuerda: "le di algo a…" (útil para cobrárselo en fases futuras)
    Mente.registrar({ tipo: 'regalo', autor: id, objetivo: 'jugador', privado: true });
    Mente.ajustarEmocion(id, 'confianza', -2);
    Estado.registrar({ tipo: 'charla', titulo: `${d.nombre} te hace un favor` });
    return { fin: true, probabilidad, exito, cambios, texto: comillas(rellenar(elegir(PLANTILLAS.favorSi), id)) };
  }

  function amenazar(id, lugar) {
    const d = Mente.definicion(id);
    const cambios = Estado.aplicarEfectos({
      stats: { karma: -4 },
      suceso: { tipo: 'amenaza', autor: 'jugador', objetivo: id },
    }, lugar);
    const st = Mente.estado(id), pe = st.personalidad;
    // Cede quien tiene mucho miedo y poco valor (o, a veces, quien es medroso)
    const cede = (st.emociones.miedo >= 55 && pe.valentia < 0.6) ||
      Estado.aleatorio() < (1 - pe.valentia) * 0.5 + st.emociones.miedo / 400 - 0.15;
    let texto;
    if (cede) {
      cambios.push(...Estado.aplicarEfectos({ sumarFlags: { monedas: 2 } }));
      Mente.registrar({ tipo: 'robo', autor: 'jugador', objetivo: id, lugar });
      texto = `${comillas(rellenar(elegir(PLANTILLAS.amenazaCede), id))}\n${d.nombre} te pone dos monedas en la mano sin mirarte a los ojos.`;
      Estado.registrar({ tipo: 'charla', titulo: `Amenazas a ${d.nombre}`, texto: 'Cede y te da dos monedas.' });
    } else {
      Mente.ajustarEmocion(id, 'rabia', 10);
      texto = comillas(rellenar(elegir(PLANTILLAS.amenazaPlanta), id));
      Estado.registrar({ tipo: 'charla', titulo: `Amenazas a ${d.nombre}`, texto: 'No se deja intimidar.' });
    }
    return { fin: true, cambios, texto };
  }

  function despedirse(id) {
    return { fin: true, cerrar: true, aviso: comillas(rellenar(elegir(PLANTILLAS.despedida[tono(id)]), id)) };
  }

  return {
    ACCIONES,
    PLANTILLAS,
    acogida,
    vista,
    responder,
    tono,
  };
})();
