'use strict';
/* =====================================================================
 * banda.js — La banda de "los Rotos" (Ruinas), el tráfico de armas de
 * Malcor, el entrenamiento de Basilio, el contrato de Toribio y las
 * piezas de conocimiento en conversaciones (fase 6C).
 * ===================================================================== */

const Banda = (() => {
  const C = () => ConfigMundo.banda;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const lim = (v, a = -100, b = 100) => Util.limitar(Math.round(v), a, b);

  const MIEMBROS = new Set(['reinaldo', 'malcor', 'fabiola', 'severo', 'pica', 'nico', 'silvio', 'dalia', 'ciro', 'mirta']);

  function normalizar(p) {
    const b = esObjeto(p.banda) ? p.banda : {};
    p.banda = b;
    b.reputacion = Number.isFinite(b.reputacion) ? lim(b.reputacion) : 0;
    b.miembro = b.miembro === true;
    b.traicionado = b.traicionado === true;
    b.traficoCortado = b.traficoCortado === true;
    if (!['pueblo', 'aldea', null].includes(b.mercenarioContratado)) b.mercenarioContratado = null;
  }

  function datos() {
    const p = partida();
    if (!p) return null;
    if (!p.banda) normalizar(p);
    return p.banda;
  }

  const esDeBanda = (id) => MIEMBROS.has(id);
  const reputacion = () => (datos() ? datos().reputacion : 0);

  function sumarReputacion(n) {
    const d = datos();
    if (!d || !n) return 0;
    d.reputacion = lim(d.reputacion + n);
    return d.reputacion;
  }

  function estado() {
    const d = datos();
    if (!d) return 'neutral';
    if (d.miembro) return 'miembro';
    if (d.reputacion >= C().umbralAliado) return 'aliado';
    if (d.reputacion <= C().umbralHostil || d.traicionado) return 'hostil';
    return 'neutral';
  }

  function factorPrecio(id) {
    if (!esDeBanda(id)) return 1;
    const e = estado();
    if (e === 'miembro' || e === 'aliado') return 1 - C().descuentoMiembro;
    if (e === 'hostil') return C().recargoHostil;
    return 1;
  }

  /* ---------- Opciones especiales en conversación ---------- */
  function opcionesConversacion(id) {
    const d = datos(), p = partida();
    if (!d || !p || Mente.esNino(id)) return [];
    const ops = [];

    // Reinaldo: unirse, dejar o traicionar a los Rotos
    if (id === 'reinaldo') {
      if (!d.miembro && !d.traicionado) {
        ops.push({ id: 'unirseRotos', texto: 'Unirte a la banda de los Rotos', disponible: d.reputacion >= 0, motivo: 'Tienes mala fama con los Rotos' });
      } else if (d.miembro) {
        ops.push({ id: 'dejarRotos', texto: 'Apartarte de los Rotos', disponible: true, motivo: '' });
      }
      ops.push({ id: 'ayudarRotos', texto: 'Entregar 5 monedas para la banda', disponible: Inventario.monedas() >= 5, motivo: 'Necesitas 5 monedas' });
    }

    // Malcor: tráfico de armas a ambos bandos
    if (id === 'malcor' && !d.traficoCortado) {
      ops.push({ id: 'aprovecharTrafico', texto: 'Sacar tajada de su tráfico de armas', disponible: true, motivo: '' });
      ops.push({ id: 'cortarTrafico', texto: 'Cortar su comercio de armas con los dos bandos', disponible: true, motivo: '' });
    }

    // Basilio: entrenamiento en la montaña
    if (id === 'basilio') {
      const pagado = Inventario.monedas() >= ConfigMundo.entrenamiento.costeMonedas;
      ops.push({
        id: 'entrenarValentia',
        texto: `Entrenar temple y combate (${ConfigMundo.entrenamiento.costeMonedas} monedas, pasa el tiempo)`,
        disponible: pagado, motivo: pagado ? '' : `Necesitas ${ConfigMundo.entrenamiento.costeMonedas} monedas`,
      });
    }

    // Toribio: contratar o convencer al mercenario retirado
    if (id === 'toribio' && !d.mercenarioContratado) {
      ops.push({ id: 'contratarPueblo', texto: 'Contratarle para el Pueblo (10 monedas)', disponible: Inventario.monedas() >= 10, motivo: 'Necesitas 10 monedas' });
      ops.push({ id: 'contratarAldea', texto: 'Contratarle para el Oasis (10 monedas)', disponible: Inventario.monedas() >= 10, motivo: 'Necesitas 10 monedas' });
    }

    // Piezas de conocimiento en conversaciones
    if (typeof Conocimiento !== 'undefined') {
      if (id === 'hakim' && !Conocimiento.tiene('origenDespertar')) {
        ops.push({ id: 'saberHakim', texto: 'Preguntar por qué despierta el bosque', disponible: true, motivo: '' });
      }
      if (id === 'valeria' && !Conocimiento.tiene('selloAntiguo')) {
        ops.push({ id: 'saberValeria', texto: 'Preguntar qué custodia bajo el santuario', disponible: true, motivo: '' });
      }
      if (id === 'silvana' && !Conocimiento.tiene('vinculoRaices')) {
        ops.push({ id: 'saberSilvana', texto: 'Preguntar hacia dónde avanzan las raíces', disponible: true, motivo: '' });
      }
      if (id === 'bruno' && !Conocimiento.tiene('pactoOlvidado')) {
        ops.push({ id: 'saberBruno', texto: 'Preguntar por los archivos antiguos del templo', disponible: true, motivo: '' });
      }
      if (id === 'fabiola' && !Conocimiento.tiene('ambicionSombra')) {
        ops.push({ id: 'saberFabiola', texto: 'Comprar papeles sobre el origen del conflicto (6 monedas)', disponible: Inventario.monedas() >= 6, motivo: 'Necesitas 6 monedas' });
      }
      if (id === 'corvino' && !Conocimiento.tiene('profeciaCeniza')) {
        ops.push({ id: 'saberCorvino', texto: 'Pedirle que lea las plumas sobre el final de la guerra', disponible: true, motivo: '' });
      }
    }
    return ops;
  }

  function ejecutar(accionId, id) {
    const d = datos(), p = partida();
    if (accionId === 'unirseRotos') {
      d.miembro = true;
      sumarReputacion(25);
      Mente.aplicarEfecto(id, { opinion: 15, emociones: { confianza: 15 } });
      return { texto: 'Reinaldo te estrecha el antebrazo: «Desde hoy eres uno de los Rotos. El mercado negro es tu casa».' };
    }
    if (accionId === 'dejarRotos') {
      d.miembro = false;
      sumarReputacion(-25);
      return { texto: 'Reinaldo escupe al suelo: «Sal de las ruinas antes de que cambie de idea».' };
    }
    if (accionId === 'ayudarRotos') {
      Inventario.sumarMonedas(-5);
      sumarReputacion(15);
      return { texto: 'Reinaldo reparte las monedas entre los suyos. Tu nombre suena mejor entre los Rotos.' };
    }
    if (accionId === 'aprovecharTrafico') {
      const pago = C().pagoTrafico;
      Inventario.sumarMonedas(pago);
      sumarReputacion(10);
      if (typeof Guerra !== 'undefined') Guerra.sumarTension(0.08);
      return { texto: `Malcor te da ${pago} monedas por cubrir sus envíos hacia el Pueblo y el Oasis. La tensión sube.` };
    }
    if (accionId === 'cortarTrafico') {
      d.traficoCortado = true;
      d.traicionado = true;
      sumarReputacion(-35);
      if (typeof Guerra !== 'undefined') {
        Guerra.sumarTension(-0.12);
        Guerra.sumarReputacionBando('pueblo', 10);
        Guerra.sumarReputacionBando('aldea', 10);
      }
      Mente.ajustarEmocion('malcor', 'rabia', 35);
      return { texto: 'Desbaratas las cajas de hierro de Malcor y bloqueas su ruta. Ambos bandos reciben menos armas.' };
    }
    if (accionId === 'entrenarValentia') {
      Inventario.sumarMonedas(-ConfigMundo.entrenamiento.costeMonedas);
      Estado.aplicarEfectos({ stats: { valentia: ConfigMundo.entrenamiento.subidaStat } });
      return { texto: 'Basilio te guía en una sesión exigente bajo el frío de la cumbre. Sales más templado.', tiempo: ConfigMundo.entrenamiento.tiempo };
    }
    if (accionId === 'contratarPueblo' || accionId === 'contratarAldea') {
      const bando = accionId === 'contratarPueblo' ? 'pueblo' : 'aldea';
      Inventario.sumarMonedas(-10);
      d.mercenarioContratado = bando;
      if (typeof Guerra !== 'undefined') {
        p.guerra.facciones[bando].fuerza = Util.limitar(p.guerra.facciones[bando].fuerza + 8, 0, 100);
        Guerra.sumarReputacionBando(bando, 14);
      }
      return { texto: `Toribio descuelga su viejo peto de guerra: «Decidles que voy para allá».` };
    }
    // Conocimiento
    const mapa = {
      saberHakim: ['origenDespertar', 'Hakim baja la voz y te confía lo que sabe sobre el despertar del bosque.'],
      saberValeria: ['selloAntiguo', 'Valeria señala la piedra grabada y te revela el secreto del sello antiguo.'],
      saberSilvana: ['vinculoRaices', 'Silvana te muestra un mapa de brotes nuevos y explica hacia dónde buscan agua las raíces.'],
      saberBruno: ['pactoOlvidado', 'El Hermano Bruno abre un arcón antiguo y te habla del primer pacto del valle.'],
      saberFabiola: ['ambicionSombra', 'Fabiola desliza un legajo oscuro sobre la mesa tras cobrar 6 monedas.'],
      saberCorvino: ['profeciaCeniza', 'Corvino arroja tres plumas sobre la nieve y recita su visión sobre el final del conflicto.'],
    };
    if (mapa[accionId]) {
      if (accionId === 'saberFabiola') Inventario.sumarMonedas(-6);
      const [cid, txt] = mapa[accionId];
      Conocimiento.descubrir(cid);
      return { texto: txt };
    }
    return { texto: 'No ocurre nada.' };
  }

  /* Evolución diaria del tráfico de Malcor si sigue activo */
  Estado.alPasarMomento((dia, momento) => {
    if (momento !== 'manana' || typeof Guerra === 'undefined') return;
    const d = datos(), p = partida();
    if (!d || !p || d.traficoCortado) return;
    const st = Mente.estado('malcor');
    if (!st || st.estado !== 'vivo') return;
    if (Guerra.fase() !== 'desenlace') {
      p.guerra.facciones.pueblo.recursos.armas = Util.limitar(p.guerra.facciones.pueblo.recursos.armas + 1, 0, 100);
      p.guerra.facciones.aldea.recursos.armas = Util.limitar(p.guerra.facciones.aldea.recursos.armas + 1, 0, 100);
      Guerra.sumarTension(0.015);
    }
  });

  function vista() {
    const d = datos();
    return d ? Object.assign({ estado: estado() }, d) : null;
  }

  return {
    normalizar,
    esDeBanda,
    reputacion,
    sumarReputacion,
    estado,
    factorPrecio,
    opcionesConversacion,
    ejecutar,
    vista,
  };
})();
