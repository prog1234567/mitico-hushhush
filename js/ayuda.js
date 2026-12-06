'use strict';
/* =====================================================================
 * ayuda.js — Panel «Cómo se juega» (botón de ayuda, tecla H o ?).
 * Solo texto y pequeños iconos dibujados igual que en el mapa.
 * No cuenta nada del rol oculto.
 * ===================================================================== */

const Ayuda = (() => {
  const $ = (id) => document.getElementById(id);

  /* Cada sección: filas [término, explicación, icono opcional] o párrafos */
  const SECCIONES = [
    { titulo: 'Objetivo', parrafos: [
      'El bosque está despertando y tienes 30 días. Recorre el mapa, conoce a sus habitantes y toma decisiones: lo que hagas (y lo que no) dará forma a lo que pase.',
    ] },
    { titulo: 'Controles', filas: [
      ['Click en el mapa', 'Caminar hasta allí. Mantén pulsado para guiar al personaje.'],
      ['Click en un animal', 'Acercarte y hablar.'],
      ['Click en un cristal', 'Ir a ese punto de interés.'],
      ['J', 'Diario y noticias del día.'],
      ['M', 'Mapa grande. Click en una zona descubierta para ir.'],
      ['I', 'Inventario: usar, soltar y combinar objetos.'],
      ['H o ?', 'Esta ayuda.'],
      ['Esc', 'Cerrar la ventana abierta o abrir el menú.'],
      ['Espacio / 1–9', 'En las ventanas: avanzar el texto / elegir opción.'],
    ] },
    { titulo: 'Brillos y señales', filas: [
      ['Cristal de color', 'Punto de interés: allí puede ocurrir algo.', 'cristal'],
      ['Cristal gris', 'Ya lo visitaste hoy. Vuelve mañana.', 'cristalGris'],
      ['«!» amarillo', 'Pasa algo entre dos vecinos y puedes intervenir.', 'alerta'],
      ['Rombo de color', 'Acaba de pasarle algo a ese vecino.', 'rombo'],
    ] },
    { titulo: 'Iconos de ánimo (sobre la cabeza)', filas: [
      ['Rabia', 'Está furioso: ándate con ojo.', 'rabia'],
      ['Miedo', 'Está asustado.', 'miedo'],
      ['Tristeza', 'Lo está pasando mal.', 'tristeza'],
      ['Alegría', 'Está de muy buen humor.', 'alegria'],
    ] },
    { titulo: 'Tus valores (panel «Estado»)', parrafos: [
      'Van de −100 a 100 y cambian con tus decisiones. Algunas opciones los exigen y otros mejoran las probabilidades de que algo salga bien.',
    ], filas: [
      ['Bosque', 'Tu afinidad con el bosque.'],
      ['Pueblos', 'La lealtad que te tienen los pueblos.'],
      ['Valentía', 'Cómo afrontas el peligro.'],
      ['Karma', 'El bien y el mal que has hecho.'],
      ['Fama', 'Cuánto se habla de ti.'],
      ['Monedas y provisiones', 'Lo que llevas encima.'],
    ] },
    { titulo: 'El tiempo', parrafos: [
      'Cada día tiene mañana, tarde y noche. Caminar dentro de una zona no gasta tiempo: lo gastan viajar a otra zona, visitar un punto de interés, las decisiones, ayudar a alguien y «Descansar» (en el menú). Tras la noche amanece un día nuevo, hasta el 30. El juego se guarda solo.',
    ] },
    { titulo: 'Objetos y consecuencias', parrafos: [
      'Recoge lo que veas en el suelo, compra, regala… o toma lo que no es tuyo. En una charla, «Otras acciones» muestra la probabilidad de que salga bien y la de que te descubran. De noche muchos duermen y hay menos testigos.',
      'Si nadie te ve, nadie lo sabe, pero quedan pruebas. La guardia investiga y cada zona se forma su propia opinión de ti.',
    ] },
    { titulo: 'El mapa', filas: [
      ['Punto blanco', 'Tú. El recuadro es lo que ves en pantalla.'],
      ['Rombos', 'Puntos de interés descubiertos.'],
      ['Puntos rosas', 'Vecinos que ves ahora o que ya conoces.'],
      ['Zona oscura', 'Aún sin explorar.'],
      ['Líneas claras', 'Caminos y calzadas entre zonas.'],
    ] },
    { titulo: 'Zonas y viajes', parrafos: [
      'El mundo tiene cinco zonas: el bosque, el pueblo, el desierto, la montaña nevada y las ruinas. Arriba ves en cuál estás y qué fama tienes allí.',
      'Moverte dentro de tu zona es gratis. Para ir a otra, haz click en ella (en el mundo o en el mapa grande): verás cuántos momentos cuesta, cuándo llegarás y los riesgos antes de confirmar. Por el camino pueden salirte bandidos, tormentas o encuentros. Haz click durante el viaje para saltar el tramo.',
      'Cada zona juzga a su manera: en el pueblo hay guardia y la justicia es dura; en las ruinas nadie pregunta y lo robado se vende mejor. Los precios y el trato también cambian.',
    ] },
  ];

  /* ---------- Iconos de 11×11 ---------- */
  function icono(tipo) {
    const lz = document.createElement('canvas');
    lz.width = 11;
    lz.height = 11;
    lz.className = 'ayuda-icono';
    const g = lz.getContext('2d');
    const P = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const animo = (puntos) => {
      P(3, 3, 5, 5, '#1a1520');
      for (const [x, y, c] of puntos) P(5 + x, 4 + y, 1, 1, c);
    };
    if (tipo === 'cristal' || tipo === 'cristalGris') {
      const color = tipo === 'cristal' ? '#8fd9ff' : '#7a7f88';
      [1, 3, 5, 5, 5, 3, 1].forEach((w, i) => {
        P(5 - (w >> 1) - 1, 2 + i, w + 2, 1, '#1a1520');
        P(5 - (w >> 1), 2 + i, w, 1, color);
      });
      P(4, 4, 1, 2, '#ffffff');
    } else if (tipo === 'alerta') {
      P(3, 1, 5, 9, '#1a1520'); P(4, 2, 3, 4, '#ffd84a'); P(4, 7, 3, 2, '#ffd84a');
    } else if (tipo === 'rombo') {
      P(2, 4, 7, 3, '#1a1520'); P(3, 3, 5, 5, '#1a1520'); P(4, 2, 3, 7, '#1a1520');
      P(3, 5, 5, 1, '#d9783f'); P(4, 4, 3, 3, '#d9783f'); P(5, 3, 1, 5, '#d9783f');
    } else if (tipo === 'rabia') {
      const c = '#ff5a43'; animo([[-1, 0, c], [1, 0, c], [0, 1, c], [-1, 2, c], [1, 2, c]]);
    } else if (tipo === 'miedo') {
      const c = '#8fd0ff'; animo([[0, 0, c], [-1, 1, c], [0, 1, c], [1, 1, c], [0, 2, '#d8f0ff']]);
    } else if (tipo === 'tristeza') {
      const c = '#7f93c9'; animo([[-1, 0, c], [0, 0, c], [1, 0, c], [-1, 2, '#5aa0e0'], [1, 2, '#5aa0e0']]);
    } else if (tipo === 'alegria') {
      const c = '#ffe07a'; animo([[0, 0, c], [-1, 1, c], [0, 1, '#fff8d0'], [1, 1, c], [0, 2, c]]);
    }
    return lz;
  }

  function construir() {
    const cont = $('ayuda-contenido');
    const el = (etiqueta, clase, texto) => {
      const n = document.createElement(etiqueta);
      if (clase) n.className = clase;
      if (texto !== undefined) n.textContent = texto;
      return n;
    };
    for (const s of SECCIONES) {
      cont.appendChild(el('h3', 'ayuda-titulo', s.titulo));
      for (const p of s.parrafos || []) cont.appendChild(el('p', 'ayuda-parrafo', p));
      if (!s.filas) continue;
      const dl = el('dl', 'ayuda-lista');
      for (const [termino, texto, ic] of s.filas) {
        const dt = el('dt');
        if (ic) dt.appendChild(icono(ic));
        dt.appendChild(el('span', '', termino));
        dl.append(dt, el('dd', '', texto));
      }
      cont.appendChild(dl);
    }
  }

  const abierta = () => !$('panel-ayuda').classList.contains('oculta');

  function abrir() {
    $('panel-ayuda').classList.remove('oculta');
    $('ayuda-contenido').scrollTop = 0;
    $('btn-cerrar-ayuda').focus();
  }

  function cerrar() { $('panel-ayuda').classList.add('oculta'); }

  function alternar() { if (abierta()) cerrar(); else abrir(); }

  function iniciar() {
    construir();
    $('btn-cerrar-ayuda').addEventListener('click', cerrar);
  }

  return { iniciar, abrir, cerrar, alternar, get abierta() { return abierta(); } };
})();
