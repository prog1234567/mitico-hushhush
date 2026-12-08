'use strict';
/* =====================================================================
 * main.js — Arranque y bucle principal del juego.
 *
 * Une los módulos: Perfiles (datos), Mundo (mapa y dibujo),
 * Jugador (personaje), Estado (gameState), PuntosInteres (marcadores),
 * Mente y Habitantes (personajes), Vida (su vida autónoma), Flujo (días, eventos y charlas),
 * Dialogo y UI (pantallas). Gestiona la entrada del ratón, el guardado
 * automático y el paso entre pantallas.
 * Fase 5: un click en otra zona (bioma) no camina sin más: propone un
 * viaje (Flujo.viajar). Durante el viaje, un click lo adelanta.
 * ===================================================================== */

const Juego = (() => {
  const AUTOGUARDADO_SEG = 4;      // cada cuánto se comprueba si hay que guardar
  const INTERVALO_ARRASTRE = 160;  // ms entre nuevos destinos al mantener pulsado

  let lienzo = null;
  let perfil = null;
  let partida = null;
  let enPartida = false;
  let ultimoTiempo = performance.now();
  let relojGuardado = 0;
  let ultimaPosGuardada = { x: NaN, y: NaN };
  let punteroPulsado = false;
  let ultimoDestino = 0;
  let objetivoPunto = null;        // punto de interés hacia el que se camina
  let objetivoPersonaje = null;    // { id, tipo: 'personaje'|'restos' } hacia el que se camina
  let objetivoEdificio = null;     // id del edificio (edificios.js) hacia cuya puerta se camina
  let objetivoObjeto = null;       // objeto del suelo hacia el que se camina (fase 4)

  function iniciar() {
    lienzo = document.getElementById('lienzo-juego');
    Mundo.configurarLienzo(lienzo);
    // La mente de los personajes necesita saber dónde estás (para oír charlas)
    // y cómo llevar una posición a suelo transitable
    Mente.configurar({
      posicionJugador: () => Jugador.posicion(),
      ajustarPosicion: (x, y) => Mundo.sueloCercano(x, y),
    });
    // La vida autónoma (fase 3B) también: para saber qué ves y dónde puedes intervenir
    Vida.configurar({ posicionJugador: () => Jugador.posicion() });

    UI.iniciar({
      alElegirPerfil: iniciarPartida,
      alCrearPerfil: crearPerfil,
      alGuardar: () => { guardar(); UI.mostrarAviso('Partida guardada'); },
      alGuardarYSalir: guardarYSalir,
      alMarcharse: async () => {
        if (!enPartida || Flujo.ocupado) return;
        const ok = await UI.confirmar('¿Seguro que quieres marcharte del valle para siempre? Tu partida terminará aquí.', 'Marcharse');
        if (ok) Flujo.marcharse();
      },
      alPulsarDiario: abrirDiario,
      alDescansar: () => { if (!entradaBloqueada()) Flujo.descansar(); },
    });
    // Correcciones: botón «Dormir hasta el amanecer» (tarde y noche)
    const btnDormir = document.getElementById('btn-dormir');
    if (btnDormir) btnDormir.addEventListener('click', () => { if (!entradaBloqueada()) Flujo.dormir(); });
    // Iconos de las escenas y estado de las puertas, por encima de la noche
    // Fase 9C: ventanas encendidas, ojos de lobo y burbujas de los corros
    Mundo.alDibujarEncima((g, cx, cy) => VidaAmbiental.dibujarEncima(g, cx, cy));
    Mundo.alDibujarEncima((g, cx, cy) => Edificios.dibujarEncima(g, cx, cy));
    // Fase 9A: niebla, oscuridad, clima y brillos de los eventos; luego burbujas e iconos
    Mundo.alDibujarEncima((g, cx, cy) => EscenasEvento.dibujarAmbiente(g, cx, cy));
    Mundo.alDibujarEncima((g, cx, cy) => Escenas.dibujarEncima(g, cx, cy));
    Mundo.alDibujarEncima((g, cx, cy) => EscenasEvento.dibujarEncima(g, cx, cy));
    EscenasEvento.iniciar();   // antes que el diálogo: Espacio salta la escena
    Dialogo.iniciar();
    Ayuda.iniciar();
    Inicio.iniciar();
    Minimapa.iniciar({ alViajar: viajarA, puedeAbrir: () => !entradaBloqueada() && !Interiores.activo });
    PanelInventario.iniciar({ guardar });
    Tutorial.iniciar({ guardar, bloqueado: () => entradaBloqueada() });
    Flujo.configurar({
      guardar,
      // Ir andando hasta la puerta de un edificio (botón de dormir → refugio)
      alIrAEdificio: (id) => { objetivoEdificio = id; objetivoPunto = null; objetivoPersonaje = null; objetivoObjeto = null; },
      alTerminarPartida: guardarYSalir,
      alReiniciarPerfil: () => {
        if (!perfil) return;
        const id = perfil.id;
        Flujo.cancelar();
        Interiores.reiniciar();
        enPartida = false;
        Estado.activar(null);
        Perfiles.reiniciarPartida(id);
        iniciarPartida(id, true);
      },
    });

    enlazarEntrada();
    window.addEventListener('resize', () => Mundo.redimensionar());
    // Guardar también si se cierra o se oculta la pestaña
    window.addEventListener('beforeunload', guardar);
    document.addEventListener('visibilitychange', () => { if (document.hidden) guardar(); });

    UI.mostrarPantalla('titulo');
    requestAnimationFrame(bucle);
  }

  /* ---------- Perfiles y partidas ---------- */

  /** Lo llama la UI al pulsar "Comenzar viaje". Puede lanzar errores de validación. */
  function crearPerfil(datos) {
    const nuevo = Perfiles.crear(datos);
    // Perfil nuevo: primero la introducción; solo entonces hay tutorial
    Inicio.narrar(() => iniciarPartida(nuevo.id, true));
  }

  function iniciarPartida(id, esNueva = false) {
    const p = Perfiles.obtener(id);
    if (!p) { UI.mostrarPantalla('perfiles'); return; }

    UI.mostrarCarga(true, Mundo.generado ? 'Despertando el bosque…' : 'Creando el mundo…');
    // Pequeña espera para que se pinte el mensaje antes de generar el mundo
    setTimeout(() => {
      Mundo.preparar();
      PuntosInteres.preparar();
      perfil = p;
      // Completa los campos que falten (guardados antiguos) y sortea el rol oculto
      partida = Estado.activar(Perfiles.cargarPartida(id), perfil);
      Habitantes.preparar();   // tras activar: necesita el estado de los personajes
      // Datos de interfaz. Al continuar un perfil no hay tutorial (se puede
      // volver a activar en el menú)
      Exploracion.normalizar(partida).tutorial.activo = esNueva;
      // Correcciones: pueblos visitados y noches (guardados antiguos)
      Pueblos.normalizar(partida);
      Refugio.normalizar(partida);
      EscenasEvento.normalizar(partida);   // fase 9A: modo de escenas y huellas
      Interiores.normalizar(partida);      // fase 9B: rezos del día y dónde estabas
      VidaAmbiental.preparar(partida);     // fase 9C: restos de peleas (guardados antiguos)
      Jugador.crear(perfil, partida.jugador);
      Viaje.ajustarZona();
      Edificios.preparar();
      Pueblos.preparar();
      // Fase 9B: si guardaste dentro de un edificio, vuelves a la misma sala
      Interiores.restaurar(partida.interior);
      objetivoEdificio = null;
      objetivoPunto = null;
      objetivoPersonaje = null;
      objetivoObjeto = null;

      UI.prepararHUD(perfil, partida);
      UI.mostrarPantalla('juego');
      Mundo.redimensionar();
      Mundo.centrarCamara(Jugador.x, Jugador.y);
      Minimapa.preparar();
      Avisos.preparar();
      Tutorial.preparar();
      UI.marcarDiario(Vida.noticiasNuevas());

      ultimaPosGuardada = Jugador.posicion();
      relojGuardado = 0;
      enPartida = true;
      UI.mostrarCarga(false);
      guardar(); // guarda ya los campos nuevos (semilla, rol…)
      Flujo.entrar();
    }, 40);
  }

  /** Guarda la posición del personaje y todo el gameState en la partida del perfil activo. */
  function guardar() {
    if (!enPartida || !perfil) return;
    partida.jugador = { x: Math.round(Jugador.x), y: Math.round(Jugador.y), dir: Jugador.dir };
    partida.interior = Interiores.paraGuardar();   // fase 9B: null si estás en la calle
    Perfiles.guardarPartida(perfil.id, partida);
    ultimaPosGuardada = Jugador.posicion();
  }

  function guardarYSalir() {
    guardar();
    Flujo.cancelar();
    Interiores.reiniciar();
    VidaAmbiental.limpiar();
    enPartida = false;
    perfil = null;
    partida = null;
    punteroPulsado = false;
    objetivoPunto = null;
    objetivoPersonaje = null;
    Estado.activar(null);
    UI.mostrarPantalla('perfiles');
    UI.mostrarAviso('Partida guardada');
  }

  /** Mientras hay un evento, una transición o un menú, el mapa no responde. */
  function entradaBloqueada() {
    return !enPartida || Flujo.ocupado || Interiores.bloquea || Escenas.bloquea || EscenasEvento.activa || Dialogo.abierto || UI.menuAbierto() || UI.diarioAbierto() ||
      UI.panelAbierto();
  }

  function abrirDiario() {
    if (!enPartida || Dialogo.abierto || UI.menuAbierto()) return;
    UI.alternarDiario(Estado.partida.historial, Vida.vistaNoticias());
    Vida.marcarNoticiasLeidas();
    UI.marcarDiario(0);
  }

  /* ---------- Entrada: click (o mantener pulsado) para caminar ---------- */
  function enlazarEntrada() {
    lienzo.addEventListener('contextmenu', (e) => e.preventDefault());

    lienzo.addEventListener('pointerdown', (e) => {
      // Fase 5: durante un viaje, un click llega ya al final del tramo
      if (enPartida && e.button === 0 && Viaje.enMarcha && !Dialogo.abierto) { Viaje.saltar(); return; }
      // Fase 9A: un click salta la escena del evento en curso
      if (enPartida && e.button === 0 && EscenasEvento.activa) { EscenasEvento.saltar(); return; }
      // Correcciones: un click salta la escena en curso (la tuya bloquea; la de los vecinos no)
      if (enPartida && e.button === 0 && Escenas.activa && !Dialogo.abierto) {
        const tuya = Escenas.bloquea || Flujo.ocupado;
        Escenas.saltar();
        if (tuya) return;
      }
      if (entradaBloqueada() || e.button !== 0) return;
      // Fase 9B: dentro de un edificio el click es de la sala (andar, usar un mueble, hablar)
      if (Interiores.activo) { Interiores.click(e.clientX, e.clientY); return; }
      punteroPulsado = true;
      try { lienzo.setPointerCapture(e.pointerId); } catch (err) { /* sin acción */ }
      ordenarMovimiento(e.clientX, e.clientY, true);
    });

    lienzo.addEventListener('pointermove', (e) => {
      if (!enPartida) return;
      if (!punteroPulsado) { actualizarHover(e.clientX, e.clientY); return; }
      if (entradaBloqueada()) return;
      if (performance.now() - ultimoDestino < INTERVALO_ARRASTRE) return;
      ordenarMovimiento(e.clientX, e.clientY, false);
    });

    const soltar = () => { punteroPulsado = false; };
    lienzo.addEventListener('pointerup', soltar);
    lienzo.addEventListener('pointercancel', soltar);
    lienzo.addEventListener('pointerleave', () => {
      Interiores.quitarResaltado();
      Edificios.resaltar(null);
      PuntosInteres.resaltar(null);
      Habitantes.resaltar(null);
      UI.etiquetaPunto(null);
    });
  }

  /** Resalta el personaje o punto de interés bajo el ratón y muestra su nombre. */
  function actualizarHover(clientX, clientY) {
    const bloqueada = entradaBloqueada();
    // Fase 9B: dentro, el nombre del mueble, la persona o la puerta bajo el ratón
    if (Interiores.activo) {
      const texto = Interiores.hover(clientX, clientY, bloqueada);
      lienzo.style.cursor = texto ? 'pointer' : '';
      UI.etiquetaPunto(texto ? { texto, x: clientX, y: clientY } : null);
      return;
    }
    const m = Mundo.pantallaAMundo(clientX, clientY);
    // Los personajes tienen prioridad sobre los puntos de interés
    const hab = bloqueada ? null : Habitantes.personajeEn(m.x, m.y);
    const punto = bloqueada || hab ? null : PuntosInteres.puntoEn(m.x, m.y);
    Habitantes.resaltar(hab ? hab.id : null);
    PuntosInteres.resaltar(punto ? punto.id : null);
    const suelo = bloqueada || hab || punto ? null : Inventario.sueloEn(m.x, m.y);
    // Correcciones: casas y edificios (de quién es, qué es, si está abierto)
    const edificio = bloqueada || hab || punto || suelo ? null : Edificios.en(m.x, m.y);
    Edificios.resaltar(edificio ? edificio.id : null);
    lienzo.style.cursor = hab || punto || suelo || edificio ? 'pointer' : '';
    let texto = null;
    if (suelo) texto = Mente.capitalizar(Inventario.nombre(suelo.id));
    else if (hab) texto = hab.etiqueta;
    else if (punto) texto = punto.nombre + (PuntosInteres.visitadoHoy(punto) ? ' · visitado hoy' : '');
    else if (edificio) texto = edificio.etiqueta;
    UI.etiquetaPunto(texto ? { texto, x: clientX, y: clientY } : null);
  }

  function ordenarMovimiento(clientX, clientY, conEfecto) {
    irHacia(Mundo.pantallaAMundo(clientX, clientY), conEfecto);
  }

  /** Click en el mapa grande: ir hasta allí como si se pulsara en el mundo. */
  function viajarA(x, y) {
    if (!entradaBloqueada() && !Interiores.activo) irHacia({ x, y }, true);
  }

  function irHacia(p, conEfecto) {
    ultimoDestino = performance.now();
    // Click en un personaje: se camina hasta su lado para hablar con él
    const hab = Habitantes.personajeEn(p.x, p.y);
    // Click en un punto de interés: se camina hasta su base
    const punto = hab ? null : PuntosInteres.puntoEn(p.x, p.y);
    const suelo = hab || punto ? null : Inventario.sueloEn(p.x, p.y);
    // Click en una casa o edificio: se camina hasta su puerta
    const edificio = hab || punto || suelo ? null : Edificios.en(p.x, p.y);
    const destino = (hab && Habitantes.destinoPara(hab.id, Jugador.x, Jugador.y)) || punto || suelo || (edificio && edificio.puerta) || p;

    // Fase 5: el destino está en otra zona → es un viaje (cuesta tiempo y hay que confirmarlo)
    if (Mundo.biomaEn(destino.x, destino.y) !== Viaje.zonaActual()) {
      if (!conEfecto) { Viaje.pistaOtraZona(); return; }   // arrastrando no se viaja
      Mundo.efectoClick(destino.x, destino.y, true);
      punteroPulsado = false;
      Flujo.viajar(destino.x, destino.y, () => alLlegarDeViaje(hab, punto, suelo, edificio));
      return;
    }

    const ok = Jugador.irA(destino.x, destino.y);
    objetivoObjeto = ok ? suelo : null;
    objetivoPunto = ok ? punto : null;
    objetivoPersonaje = ok ? hab : null;
    objetivoEdificio = ok && edificio && conEfecto ? edificio.id : null;
    // Ya en la puerta: se abre sin andar
    if (ok === false && edificio && conEfecto && Edificios.cercaDe(edificio.id, Jugador.x, Jugador.y)) Flujo.visitarEdificio(edificio.id);
    // Fase 3B: el personaje te espera en vez de seguir con lo suyo
    if (ok && hab && hab.tipo === 'personaje') Habitantes.retener(hab.id);
    if (conEfecto) Mundo.efectoClick(destino.x, destino.y, ok);
  }

  /** Tras un viaje a otro sitio: lo que se iba a hacer allí (visitar, hablar, recoger). */
  function alLlegarDeViaje(hab, punto, suelo, edificio = null) {
    if (edificio && Edificios.cercaDe(edificio.id, Jugador.x, Jugador.y)) Flujo.visitarEdificio(edificio.id);
    else if (punto && PuntosInteres.cercaDe(punto, Jugador.x, Jugador.y)) Flujo.visitarPunto(punto);
    else if (suelo && Math.hypot(suelo.x - Jugador.x, suelo.y - Jugador.y) <= 24) Flujo.recogerObjeto(suelo.n);
    else if (hab && Habitantes.cercaDe(hab.id, Jugador.x, Jugador.y)) {
      if (hab.tipo === 'restos') Flujo.examinarRestos(hab.id);
      else Flujo.hablarCon(hab.id);
    }
  }

  /* ---------- Bucle principal ---------- */
  function bucle(ahora) {
    // dt limitado para evitar saltos tras cambiar de pestaña
    const dt = Math.min(0.05, Math.max(0, (ahora - ultimoTiempo) / 1000));
    ultimoTiempo = ahora;

    if (enPartida) {
      const llego = Jugador.actualizar(dt);
      Viaje.actualizar();
      const foco = { x: Jugador.x, y: Jugador.y, dir: Jugador.dir };
      PuntosInteres.actualizar(dt);
      Habitantes.actualizar(dt, foco);
      Vida.actualizar(dt);   // tumbas que encuentras al pasar (fase 3B)
      Escenas.actualizar(dt);    // correcciones: gestos, iconos y partículas
      EscenasEvento.actualizar(dt);   // fase 9A: eventos escenificados
      Edificios.actualizar(dt);
      Pueblos.actualizar(dt, !entradaBloqueada());
      Mundo.actualizar(dt, foco);
      // Fase 9C: oficios, corros, figurantes, animales (no con la sala abierta)
      if (!Interiores.activo) VidaAmbiental.actualizar(dt, foco);
      Exploracion.actualizar(dt);
      Minimapa.actualizar(dt);
      Avisos.actualizar(dt);
      Tutorial.actualizar(dt);
      Interiores.actualizar(dt);   // fase 9B: la sala, sus ocupantes y la transición
      UI.marcarDiario(Vida.noticiasNuevas());
      // Fase 4: si te buscan y te ven, te paran
      if (!entradaBloqueada()) {
        Justicia.actualizar(dt);
        Flujo.justiciaPendiente();
      }
      if (Viaje.enMarcha) { objetivoPunto = null; objetivoObjeto = null; objetivoPersonaje = null; objetivoEdificio = null; }
      // Fase 9B: dentro de un edificio se dibuja la sala en vez del mapa
      if (Interiores.activo) Interiores.dibujar();
      else {
        Mundo.dibujar(
          [Jugador.entidad, ...PuntosInteres.entidades(), ...Habitantes.entidades(), ...Inventario.entidades(), Escenas.entidad, ...EscenasEvento.entidades(),
            ...Interiores.entidadesMundo(), ...VidaAmbiental.entidades()],
          foco, PuntosInteres.luces().concat(VidaAmbiental.luces()));
      }
      Interiores.dibujarTransicion();

      // Al llegar a un punto de interés se dispara su evento
      if (llego && objetivoPunto) {
        const punto = objetivoPunto;
        objetivoPunto = null;
        if (PuntosInteres.cercaDe(punto, Jugador.x, Jugador.y)) Flujo.visitarPunto(punto);
      }
      if (llego && objetivoObjeto) {
        const o = objetivoObjeto;
        objetivoObjeto = null;
        if (Math.hypot(o.x - Jugador.x, o.y - Jugador.y) <= 24) Flujo.recogerObjeto(o.n);
      }
      // Al llegar a la puerta de una casa o edificio, su menú
      if (llego && objetivoEdificio) {
        const id = objetivoEdificio;
        objetivoEdificio = null;
        if (Edificios.cercaDe(id, Jugador.x, Jugador.y)) Flujo.visitarEdificio(id);
      }
      // Al llegar junto a un personaje se habla con él (o se examinan sus restos)
      if (llego && objetivoPersonaje) {
        const obj = objetivoPersonaje;
        objetivoPersonaje = null;
        if (Habitantes.cercaDe(obj.id, Jugador.x, Jugador.y)) {
          if (obj.tipo === 'restos') Flujo.examinarRestos(obj.id);
          else Flujo.hablarCon(obj.id);
        }
      }

      // Guardado automático: al llegar al destino o cada pocos segundos si se ha movido
      relojGuardado += dt;
      if (llego || relojGuardado >= AUTOGUARDADO_SEG) {
        relojGuardado = 0;
        const movido = Math.hypot(Jugador.x - ultimaPosGuardada.x, Jugador.y - ultimaPosGuardada.y);
        if (!(movido <= 1)) { // también cubre el caso NaN
          guardar();
          UI.mostrarAviso('Guardado automático', true);
        } else if (Interiores.activo) guardar();   // dentro: la posición en la sala, en silencio
      }
    }

    UI.actualizar(dt);
    requestAnimationFrame(bucle);
  }

  return { iniciar, guardar };
})();

window.addEventListener('DOMContentLoaded', Juego.iniciar);
