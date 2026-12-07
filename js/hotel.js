'use strict';
/* =====================================================================
 * hotel.js — El Hotel del Cruce (fase 6A): alquiler de habitación,
 * cofre personal, descanso con recuperación de heridas, trato con
 * posadera/camarero, deudas y riesgo de robo/registro por descuido.
 *
 * Estado guardado: partida.hotel = {
 *   alquiladaHastaDia: 0,
 *   deuda: 0,
 *   cofre: [ instancias de objeto ]
 * }
 * ===================================================================== */

const Hotel = (() => {
  const C = () => ConfigMundo.hotel;
  const partida = () => Estado.partida;
  const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  function normalizar(p) {
    const h = esObjeto(p.hotel) ? p.hotel : {};
    if (!Number.isFinite(h.alquiladaHastaDia)) h.alquiladaHastaDia = 0;
    if (!Number.isFinite(h.deuda) || h.deuda < 0) h.deuda = 0;
    if (!Array.isArray(h.cofre)) h.cofre = [];
    h.cofre = h.cofre.filter((i) => esObjeto(i) && Inventario.def(i.id));
    p.hotel = h;
  }

  function datos() {
    const p = partida();
    if (!p) return null;
    if (!p.hotel) normalizar(p);
    return p.hotel;
  }

  function encargadoActivo(preferido = null) {
    const ids = ['hortensia', 'lalo', 'herminia'];
    if (preferido && Mente.estado(preferido) && Mente.estado(preferido).estado === 'vivo') return preferido;
    return ids.find((id) => Mente.estado(id) && Mente.estado(id).estado === 'vivo') || null;
  }

  function tieneHabitacion() {
    const h = datos(), p = partida();
    return !!h && !!p && h.alquiladaHastaDia >= p.dia;
  }

  function cercaDelHotel() {
    const posada = DatosVida.LUGARES.posada;
    if (!posada) return false;
    const j = Jugador.posicion();
    return Math.hypot(j.x - posada.x, j.y - posada.y) <= 130;
  }

  function precio(atendidoPorId = null) {
    const c = C();
    const enc = encargadoActivo(atendidoPorId);
    let m = 1;
    const rep = Justicia.estadoReputacion('pueblo');
    const st = enc ? Mente.estado(enc) : null;
    if (rep === 'sospechoso' || (st && st.opinion < -15)) m *= c.recargoSospechoso;
    let p = Math.max(1, Math.round(c.precioNoche * m));
    if (st && st.opinion >= 40) p = Math.max(1, p - 1);
    return p;
  }

  function comprobarTrato(atendidoPorId = null) {
    const enc = encargadoActivo(atendidoPorId);
    if (!enc) return { ok: false, motivo: 'No hay nadie atendiendo el hotel ahora mismo.' };
    const rep = Justicia.estadoReputacion('pueblo');
    const st = Mente.estado(enc);
    if (rep === 'buscado') {
      return { ok: false, enc, delata: true, motivo: `${Mente.nombre(enc)} te reconoce: «¡Tú! Aquí no entras, voy a avisar al alguacil».` };
    }
    if (st && st.opinion <= -50) {
      return { ok: false, enc, motivo: `${Mente.nombre(enc)} niega con la cabeza: «Con lo que me has hecho, búscate otro techo».` };
    }
    return { ok: true, enc, precio: precio(enc), deuda: datos().deuda };
  }

  function intentarDelacion(enc) {
    if (!enc) return false;
    const st = Mente.estado(enc);
    const prob = C().probDelacionPosadera * (0.5 + (st ? st.personalidad.lealtad : 0.5));
    if (Estado.aleatorio() < prob) {
      const d = Estado.partida.justicia.delitos.find((x) => x.zona === 'pueblo' && !x.cerrado);
      const alguacil = Agendas.autoridades().find((a) => Mente.definicion(a).zona === 'pueblo') || Agendas.autoridades()[0];
      if (alguacil) {
        Justicia.pedir({ tipo: 'arresto', quien: alguacil, delito: d ? d.n : null, zona: 'pueblo' });
        return true;
      }
    }
    return false;
  }

  function alquilar(noches = 1, atendidoPorId = null) {
    const c = comprobarTrato(atendidoPorId);
    if (!c.ok) {
      if (c.delata) intentarDelacion(c.enc);
      return { ok: false, texto: c.motivo };
    }
    const h = datos(), p = partida();
    const total = c.deuda + c.precio * noches;
    if (Inventario.monedas() < total) {
      return { ok: false, texto: `Necesitas ${total} monedas (${c.deuda ? `${c.deuda} de deuda + ` : ''}${c.precio * noches} por ${noches} noche/s).` };
    }
    Inventario.sumarMonedas(-total);
    if (c.enc && Mente.estado(c.enc)) Mente.estado(c.enc).vida.monedas += total;
    h.deuda = 0;
    h.alquiladaHastaDia = Math.max(p.dia - 1, h.alquiladaHastaDia) + noches;
    Mente.registrar({ tipo: 'trato', autor: 'jugador', objetivo: c.enc, privado: true, valor: 4 });
    Estado.registrar({ tipo: 'sistema', titulo: 'Alquilas habitación en el Hotel', texto: `Pagas ${total} monedas hasta el día ${h.alquiladaHastaDia}.` });
    return { ok: true, texto: `${Mente.nombre(c.enc)} te entrega la llave de la habitación (${total} monedas). Tienes cuarto hasta la mañana del día ${h.alquiladaHastaDia + 1}.` };
  }

  function meterEnCofre(inst) {
    const h = datos();
    if (!h) return 'No hay cofre disponible.';
    if (h.cofre.length >= C().capacidadCofre) return 'El cofre de la habitación está lleno.';
    if (!Inventario.quitar(inst)) return 'No llevas ese objeto.';
    h.cofre.push(inst);
    return `Guardas ${Inventario.conArticulo(inst.id)} en el cofre.`;
  }

  function sacarDeCofre(inst) {
    const h = datos();
    if (!h) return 'No hay cofre disponible.';
    const i = h.cofre.indexOf(inst);
    if (i < 0) return 'Ese objeto ya no está en el cofre.';
    if (!Inventario.libre()) return 'No te cabe nada más en el inventario.';
    h.cofre.splice(i, 1);
    Inventario.dar(inst);
    return `Sacas ${Inventario.conArticulo(inst.id)} del cofre.`;
  }

  function alPasarMomento() {
    const h = datos(), p = partida();
    if (!h || !p) return;
    // Si tiene objetos en el cofre y no está en el pueblo (o deja de pagar), alguien puede registrar o robar
    if (h.cofre.length > 0 && (Viaje.zonaActual() !== 'pueblo' || (!tieneHabitacion() && h.cofre.length))) {
      const rep = Justicia.estadoReputacion('pueblo');
      const factor = rep === 'sospechoso' || rep === 'buscado' ? 1.6 : 1;
      if (Estado.aleatorio() < C().probRoboSiDescuido * factor) {
        if ((rep === 'sospechoso' || rep === 'buscado') && h.cofre.some((i) => i.robadoA || i.delito != null)) {
          const enc = encargadoActivo();
          const robado = h.cofre.find((i) => i.robadoA || i.delito != null);
          h.cofre.splice(h.cofre.indexOf(robado), 1);
          const d = p.justicia.delitos.find((x) => !x.cerrado && (x.n === robado.delito || x.victima === robado.robadoA));
          if (d) { Justicia.conocer(d); Justicia.sospechar(d, 'jugador', 35); }
          Vida.anadirNoticia({
            texto: `${enc ? Mente.nombre(enc) : 'Alguien'} ha registrado tu habitación del hotel y ha entregado un objeto sospechoso al alguacil.`,
            fiabilidad: 0.9, fuente: 'pregon', importante: true,
          });
        } else {
          const idx = Math.floor(Estado.aleatorio() * h.cofre.length);
          const quitado = h.cofre.splice(idx, 1)[0];
          Vida.anadirNoticia({
            texto: `Alguien ha entrado en tu habitación del hotel mientras estabas fuera: falta ${Inventario.conArticulo(quitado.id)} del cofre.`,
            fiabilidad: 0.95, fuente: 'rumor', importante: true,
          });
        }
      }
    }
  }
  Estado.alPasarMomento(alPasarMomento);

  /** Menú interactivo de gestión del Hotel (alquilar, cofre, dormir). */
  /**
   * @param {Function} [dormirHastaAmanecer] (gen) → Promise: dormir de verdad
   *   (refugio.js: fundido, hasta el amanecer, cura). Si no se da, se pasa un momento.
   */
  async function abrirMenu(esperar, pasarTiempo, actualizarVista, guardar, gen, atendidoPorId = null, dormirHastaAmanecer = null) {
    let aviso = tieneHabitacion()
      ? `Tienes habitación alquilada hasta el día ${datos().alquiladaHastaDia} (cofre: ${datos().cofre.length}/${C().capacidadCofre}).`
      : `No tienes habitación alquilada ahora. Precio por noche: ${precio(atendidoPorId)} monedas.`;
    for (;;) {
      const h = datos();
      const tiene = tieneHabitacion();
      const trato = comprobarTrato(atendidoPorId);
      const filas = [];
      const tarde = Estado.partida.momento !== 'manana';
      // Correcciones: lo importante, arriba y claro
      if (dormirHastaAmanecer && tiene) {
        filas.push({ texto: 'Dormir hasta el amanecer (cura heridas)', motivo: '', dormirYa: true });
      } else if (dormirHastaAmanecer) {
        filas.push({
          texto: `Pagar solo esta noche y dormir hasta el amanecer (${trato.ok ? trato.precio + (trato.deuda || 0) : '?'} monedas)`,
          motivo: !trato.ok ? trato.motivo : Inventario.monedas() < (trato.deuda + trato.precio) ? 'No te llegan las monedas' : '',
          dormirYa: true, destacar: tarde,
        });
      }
      filas.push({
        texto: tiene ? `Ampliar estancia 1 noche (${trato.ok ? trato.precio : '?'} monedas)` : `Alquilar habitación 1 noche (${trato.ok ? trato.precio : '?'} monedas)`,
        motivo: !trato.ok ? trato.motivo : Inventario.monedas() < (trato.deuda + trato.precio) ? 'No te llegan las monedas' : '',
        hacer: () => alquilar(1, atendidoPorId).texto,
      });
      if (tiene && !dormirHastaAmanecer) {
        filas.push({
          texto: 'Dormir en tu habitación (pasa el tiempo y cura heridas)',
          motivo: '',
          dormir: true,
        });
      }
      if (tiene) {
        filas.push({
          texto: `Abrir cofre de la habitación (${h.cofre.length}/${C().capacidadCofre})`,
          motivo: '',
          cofre: true,
        });
      }
      const opciones = filas.map((f, indice) => ({ indice, texto: f.texto, disponible: !f.motivo, motivo: f.motivo, probabilidad: null }));
      opciones.push({ indice: filas.length, texto: 'Volver', disponible: true, motivo: '', probabilidad: null });
      const i = await esperar(Dialogo.mostrarEvento({
        id: 'hotel-menu', titulo: 'El Hotel del Cruce', tipoNombre: 'Hotel', tipoColor: '#c4708a',
        texto: `${aviso}\nTus monedas: ${Inventario.monedas()}`, opciones,
      }), gen);
      const elegido = filas[i];
      if (!elegido) return aviso;
      if (elegido.dormirYa) {
        Dialogo.cerrarVentana();
        await dormirHastaAmanecer(gen);
        return null;
      }
      if (elegido.dormir) {
        const curado = !!Estado.partida.flags.herido;
        Estado.aplicarEfectos({ flags: { herido: false } });
        Estado.registrar({
          tipo: 'sistema',
          titulo: 'Duermes en el Hotel del Cruce',
          texto: curado ? 'Descansas bajo techo y tus heridas mejoran.' : 'Pasas una noche tranquila en tu habitación.',
        });
        Dialogo.cerrarVentana();
        await pasarTiempo(1, gen, { hotel: true });
        return null;
      }
      if (elegido.cofre) {
        aviso = await abrirCofre(esperar, actualizarVista, guardar, gen);
        continue;
      }
      aviso = elegido.hacer();
      actualizarVista();
      guardar();
    }
  }

  async function abrirCofre(esperar, actualizarVista, guardar, gen) {
    let aviso = 'El cofre pequeño al pie de tu cama.';
    for (;;) {
      const h = datos();
      const filas = [];
      for (const inst of Inventario.lista()) {
        filas.push({
          texto: `Guardar: ${Inventario.nombre(inst.id)}`,
          motivo: h.cofre.length >= C().capacidadCofre ? 'Cofre lleno' : '',
          hacer: () => meterEnCofre(inst),
        });
      }
      for (const inst of h.cofre) {
        filas.push({
          texto: `Sacar: ${Inventario.nombre(inst.id)}`,
          motivo: !Inventario.libre() ? 'Inventario lleno' : '',
          hacer: () => sacarDeCofre(inst),
        });
      }
      const opciones = filas.map((f, indice) => ({ indice, texto: f.texto, disponible: !f.motivo, motivo: f.motivo, probabilidad: null }));
      opciones.push({ indice: filas.length, texto: 'Volver', disponible: true, motivo: '', probabilidad: null });
      const i = await esperar(Dialogo.mostrarEvento({
        id: 'hotel-cofre', titulo: 'Cofre de la habitación', tipoNombre: 'Hotel', tipoColor: '#c4708a',
        texto: `${aviso}\nEn el cofre: ${h.cofre.length}/${C().capacidadCofre} · Inventario: ${Inventario.lista().length}/${ConfigMundo.objetos.capacidad}`,
        opciones,
      }), gen);
      if (!filas[i]) return 'Cierras el cofre con llave.';
      aviso = filas[i].hacer();
      actualizarVista();
      guardar();
    }
  }

  return {
    normalizar,
    tieneHabitacion,
    cercaDelHotel,
    precio,
    comprobarTrato,
    alquilar,
    meterEnCofre,
    sacarDeCofre,
    abrirMenu,
    abrirCofre,   // fase 9B: el cofre de tu habitación, desde dentro
    datos,
  };
})();
