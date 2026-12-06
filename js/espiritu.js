'use strict';
/* =====================================================================
 * espiritu.js — El Espíritu del Bosque (fase 6C).
 * Un ser no animal en el Claro de los susurros. No habla como los demás:
 * su tono, sus emociones (calma, inquietud, rabia, esperanza) y sus
 * respuestas cambian con la afinidad con el bosque, el despertar, la
 * guerra y lo que el jugador le haya hecho al bosque.
 * ===================================================================== */

const Espiritu = (() => {
  const C = () => ConfigMundo.espiritu;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const lim = (v, a = 0, b = 100) => Util.limitar(Math.round(v), a, b);

  function normalizar(p) {
    const e = esObjeto(p.espiritu) ? p.espiritu : {};
    p.espiritu = e;
    if (!esObjeto(e.emociones)) e.emociones = {};
    const base = { calma: 55, inquietud: 30, rabia: 15, esperanza: 45 };
    for (const k of Object.keys(base)) {
      e.emociones[k] = Number.isFinite(e.emociones[k]) ? lim(e.emociones[k]) : base[k];
    }
    e.opinion = Number.isFinite(e.opinion) ? lim(e.opinion, -100, 100) : 0;
    if (!esObjeto(e.hechos)) e.hechos = {};
    for (const k of ['talas', 'ayudas', 'ofrendas', 'ignorado']) {
      if (!Number.isFinite(e.hechos[k])) e.hechos[k] = 0;
    }
    if (!['aliado', 'hostil', 'neutral'].includes(e.posturaJugador)) e.posturaJugador = 'neutral';
  }

  function datos() {
    const p = partida();
    if (!p) return null;
    if (!p.espiritu) normalizar(p);
    return p.espiritu;
  }

  function emocionDominante() {
    const e = datos().emociones;
    let mejor = 'calma', mv = -1;
    for (const [k, v] of Object.entries(e)) {
      if (v > mv) { mv = v; mejor = k; }
    }
    return mejor;
  }

  function ajustar(clave, delta) {
    const d = datos();
    if (!d || !(clave in d.emociones)) return;
    d.emociones[clave] = lim(d.emociones[clave] + delta);
  }

  function registrarAccionBosque(tipo) {
    const d = datos();
    if (!d) return;
    if (tipo === 'tala' || tipo === 'dano') {
      d.hechos.talas++;
      d.opinion = lim(d.opinion + C().cambioPorTala, -100, 100);
      ajustar('rabia', 14);
      ajustar('calma', -12);
      ajustar('inquietud', 10);
    } else if (tipo === 'ayuda' || tipo === 'ofrenda') {
      if (tipo === 'ofrenda') d.hechos.ofrendas++;
      else d.hechos.ayudas++;
      d.opinion = lim(d.opinion + C().cambioPorAyuda, -100, 100);
      ajustar('calma', 10);
      ajustar('esperanza', 12);
      ajustar('rabia', -8);
    }
    actualizarPostura();
  }

  function actualizarPostura() {
    const d = datos(), p = partida();
    if (!d || !p) return;
    const af = p.stats.afinidadBosque || 0;
    if (d.opinion >= 25 || af >= 30) d.posturaJugador = 'aliado';
    else if (d.opinion <= -20 || af <= -20) d.posturaJugador = 'hostil';
    else d.posturaJugador = 'neutral';
  }

  Estado.alPasarMomento((dia, momento) => {
    const p = partida(), d = datos();
    if (!p || !d || momento !== 'manana') return;
    const tGuerra = typeof Guerra !== 'undefined' ? Guerra.tension() : 0.15;
    if (tGuerra >= 0.5) {
      ajustar('inquietud', 5);
      ajustar('calma', -4);
    } else {
      ajustar('calma', 2);
    }
    if ((p.stats.afinidadBosque || 0) >= 20) ajustar('esperanza', 3);
    actualizarPostura();
  });

  function textoSaludo() {
    const d = datos(), p = partida();
    const af = p.stats.afinidadBosque || 0;
    const dom = emocionDominante();
    const dia = p.dia;
    const intro = {
      calma: 'Las hojas del claro se mecen sin viento. Una voz antigua resuena dentro de tu pecho, sin palabras exactas:',
      inquietud: 'Las raíces crujen bajo el musgo, nerviosas. La presencia del claro te envuelve como un escalofrío:',
      rabia: 'Un zumbido grave hace vibrar los troncos. La luz del claro arde con un verde intenso:',
      esperanza: 'Decenas de luciérnagas rodean tu silueta. La voz del bosque suena tibia y clara:',
    }[dom];

    let cuerpo;
    if (d.hechos.talas > 0 && d.opinion < 0) {
      cuerpo = '«Traes olor a hierro y savia rota. ¿Por qué vienes ahora a pisar el corazón del bosque?».';
    } else if (af >= 25 || d.opinion >= 20) {
      cuerpo = `«Llevamos ${dia} días escuchando tus pasos, viajero. Las raíces recuerdan a quien camina sin herir».`;
    } else if (dia >= 18) {
      cuerpo = '«El tiempo del sueño se agota. El ruido de los bandos nos empuja a despertar del todo».';
    } else {
      cuerpo = '«Aún eres un eco breve entre árboles viejos. Observamos si traes fuego, hacha… o escucha».';
    }
    return `${intro}\n${cuerpo}`;
  }

  async function abrirMenu(esperar, pasarTiempo, actualizarVista, guardar, gen) {
    let texto = textoSaludo();
    for (;;) {
      const p = partida(), d = datos();
      const tieneOfrenda = Inventario.buscarEtiqueta('medicina') || Inventario.buscarEtiqueta('amuleto');
      const puedeSaberVoz = typeof Conocimiento !== 'undefined' && !Conocimiento.tiene('vozBosque');
      const ops = [
        {
          id: 'escuchar',
          texto: 'Escuchar en silencio al corazón del claro',
          disponible: true,
          motivo: '',
        },
        {
          id: 'ofrenda',
          texto: 'Ofrecer hierbas o un amuleto para calmar las raíces',
          disponible: !!tieneOfrenda,
          motivo: tieneOfrenda ? '' : 'Necesitas hierbas curativas o un amuleto',
        },
        {
          id: 'guerra',
          texto: 'Preguntar por la guerra entre el Pueblo y el Oasis',
          disponible: true,
          motivo: '',
        },
        {
          id: 'ignorar',
          texto: 'Dar la espalda y marcharte sin prometer nada',
          disponible: true,
          motivo: '',
        },
      ];
      const opciones = ops.map((o, indice) => ({ indice, texto: o.texto, disponible: o.disponible, motivo: o.motivo, probabilidad: null }));
      const i = await esperar(Dialogo.mostrarEvento({
        id: 'espiritu-bosque', titulo: 'El Espíritu del Bosque', tipoNombre: 'Sobrenatural', tipoColor: '#8b6fd6',
        texto: `${texto}\n[Ánimo del claro: ${emocionDominante()} · Opinión: ${d.opinion}]`,
        opciones,
      }), gen);

      const elegido = ops[i];
      if (!elegido || elegido.id === 'ignorar') {
        if (elegido && elegido.id === 'ignorar') {
          d.hechos.ignorado++;
          ajustar('inquietud', 4);
          guardar();
        }
        Dialogo.cerrarVentana();
        return;
      }

      if (elegido.id === 'escuchar') {
        Estado.aplicarEfectos({ stats: { afinidadBosque: 4 } });
        registrarAccionBosque('ayuda');
        if (puedeSaberVoz && ((p.stats.afinidadBosque || 0) >= 10 || d.opinion >= 10)) {
          Conocimiento.descubrir('vozBosque', 'El Espíritu del Bosque');
          texto = 'Cierras los ojos. Sientes siglos de savia contenida: el Espíritu te muestra que no desea destruir el valle, sino ser liberado en paz.';
        } else {
          texto = 'Escuchas el pulso lento de la tierra bajo tus pies. Tu afinidad con el bosque crece.';
        }
      } else if (elegido.id === 'ofrenda') {
        const inst = Inventario.buscarEtiqueta('medicina') || Inventario.buscarEtiqueta('amuleto');
        if (inst && !Inventario.tiene(inst, 'amuleto')) Inventario.gastar(inst);
        Estado.aplicarEfectos({ stats: { afinidadBosque: 6, karma: 3 } });
        registrarAccionBosque('ofrenda');
        if (typeof Guerra !== 'undefined') Guerra.sumarTension(-0.04);
        texto = 'Depositas la ofrenda sobre el musgo tibio. Las luciérnagas se posan sobre tus manos y la inquietud del bosque cede.';
      } else if (elegido.id === 'guerra') {
        texto = '«Dos pueblos pelean por agua y madera como si el bosque fuera un botín muerto. Si siguen sangrando sobre la tierra, despertaremos sin pedir permiso».';
      }
      actualizarVista();
      guardar();
    }
  }

  function vista() {
    const d = datos();
    if (!d) return null;
    return {
      emocionDominante: emocionDominante(),
      emociones: Object.assign({}, d.emociones),
      opinion: d.opinion,
      posturaJugador: d.posturaJugador,
      hechos: Object.assign({}, d.hechos),
    };
  }

  function resumenFinal() {
    const d = datos();
    if (!d) return [];
    return [
      { nombre: 'Espíritu del Bosque', valor: `${emocionDominante()} (opinión ${d.opinion})` },
    ];
  }

  return {
    normalizar,
    registrarAccionBosque,
    abrirMenu,
    vista,
    resumenFinal,
  };
})();
