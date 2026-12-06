'use strict';
/* =====================================================================
 * conocimiento.js — Sistema de Secretos del Bosque (fase 6C).
 * Guarda cada pieza descubierta en partida.conocimiento y como flag
 * `conocimiento_<id>` para eventos y futuros finales.
 * ===================================================================== */

const Conocimiento = (() => {
  const D = DatosConocimiento;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  function normalizar(p) {
    if (!esObjeto(p.conocimiento)) p.conocimiento = {};
    if (!esObjeto(p.conocimiento.descubiertas)) p.conocimiento.descubiertas = {};
    if (!Array.isArray(p.conocimiento.orden)) p.conocimiento.orden = [];
    for (const pieza of D.PIEZAS) {
      const flag = 'conocimiento_' + pieza.id;
      if (p.flags && p.flags[flag] && !p.conocimiento.descubiertas[pieza.id]) {
        p.conocimiento.descubiertas[pieza.id] = { dia: p.dia || 1, fuente: pieza.fuente };
        if (!p.conocimiento.orden.includes(pieza.id)) p.conocimiento.orden.push(pieza.id);
      }
      if (p.conocimiento.descubiertas[pieza.id] && p.flags) p.flags[flag] = true;
    }
  }

  function datos() {
    const p = partida();
    if (!p) return null;
    if (!p.conocimiento) normalizar(p);
    return p.conocimiento;
  }

  function tiene(id) {
    const c = datos();
    return !!c && !!c.descubiertas[id];
  }

  function descubrir(id, fuente = null) {
    const pieza = D.porId(id);
    const p = partida();
    if (!pieza || !p) return false;
    const c = datos();
    if (c.descubiertas[id]) return false;
    c.descubiertas[id] = { dia: p.dia, fuente: fuente || pieza.fuente };
    c.orden.push(id);
    p.flags['conocimiento_' + id] = true;
    Estado.registrar({
      tipo: 'historia',
      titulo: `Secreto descubierto: ${pieza.titulo}`,
      texto: pieza.texto,
    });
    if (typeof UI !== 'undefined' && UI.mostrarAviso) {
      UI.mostrarAviso(`Nuevo secreto del bosque: ${pieza.titulo}`);
    }
    return true;
  }

  function listaDescubiertas() {
    const c = datos();
    if (!c) return [];
    return c.orden
      .map((id) => {
        const d = D.porId(id);
        const reg = c.descubiertas[id];
        if (!d || !reg) return null;
        return Object.assign({}, d, {
          dia: reg.dia,
          fuenteReal: reg.fuente,
          contradiccionDescubierta: !!(d.contradice && c.descubiertas[d.contradice]),
        });
      })
      .filter(Boolean);
  }

  function cuenta() {
    return listaDescubiertas().length;
  }

  function resumenFinal() {
    return [
      { nombre: 'Secretos del bosque descubiertos', valor: `${cuenta()} de ${D.PIEZAS.length}` },
    ];
  }

  return {
    normalizar,
    tiene,
    descubrir,
    listaDescubiertas,
    cuenta,
    resumenFinal,
  };
})();
