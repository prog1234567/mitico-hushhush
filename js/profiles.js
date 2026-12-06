'use strict';
/* =====================================================================
 * profiles.js — Perfiles de jugador y sistema de guardado.
 *
 * - La lista de perfiles (nombre, especie, color, fechas) se guarda en
 *   una sola clave de localStorage.
 * - La PARTIDA de cada perfil se guarda en su propia clave, de modo que
 *   los guardados son totalmente independientes entre perfiles.
 * - También define los datos de las especies y la paleta de colores,
 *   que comparten la creación de personaje y el dibujado.
 * ===================================================================== */

const Perfiles = (() => {
  const CLAVE_LISTA = 'mitico.perfiles.v1';
  const PREFIJO_PARTIDA = 'mitico.partida.v1.';
  const MAX_PERFILES = 8;
  const DIAS_TOTALES = 30;
  const LARGO_NOMBRE = 16;

  /* -------------------------------------------------------------------
   * Especies jugables. Los "rasgos" (orejas, hocico, cola...) los usa
   * player.js para dibujar el personaje provisional desde código.
   * ------------------------------------------------------------------- */
  const ESPECIES = [
    {
      id: 'zorro', nombre: 'Zorro',
      descripcion: 'Astuto y curioso; siempre encuentra otra salida.',
      pelaje: '#d4732e', claro: '#f4e0c4', oscuro: '#8f4419',
      puntaCola: '#f7f1e6', puntaOreja: '#2e1d17', interiorOreja: '#3a2218',
      orejas: 'puntiagudas', hocico: 'puntiagudo', cola: 'tupida',
    },
    {
      id: 'lobo', nombre: 'Lobo',
      descripcion: 'Leal a los suyos y firme ante el peligro.',
      pelaje: '#858b94', claro: '#dadcde', oscuro: '#4f545c',
      puntaCola: '#4f545c', puntaOreja: '#5b6068', interiorOreja: '#c9b6b0',
      orejas: 'puntiagudas', hocico: 'largo', cola: 'tupida',
    },
    {
      id: 'nutria', nombre: 'Nutria',
      descripcion: 'Juguetona e ingeniosa; el río es su casa.',
      pelaje: '#7b5336', claro: '#d1ad88', oscuro: '#4b2f1d',
      orejas: 'pequenas', hocico: 'redondo', cola: 'larga',
    },
    {
      id: 'cuervo', nombre: 'Cuervo',
      descripcion: 'Observador paciente; jamás olvida un rostro.',
      pelaje: '#2f3346', claro: '#4d5470', oscuro: '#171923',
      ojos: '#ecd471', pico: '#a3a7ae',
      orejas: 'cresta', hocico: 'pico', cola: 'plumas',
    },
    {
      id: 'gato', nombre: 'Gato',
      descripcion: 'Independiente, sigiloso y de mirada elegante.',
      pelaje: '#cfb08a', claro: '#f2e6d2', oscuro: '#8c6a48',
      nariz: '#d77f8f', rayas: true,
      orejas: 'triangulares', hocico: 'corto', cola: 'fina',
    },
    {
      id: 'oso', nombre: 'Oso',
      descripcion: 'Fuerte y sereno, con un corazón enorme.',
      pelaje: '#6e4b30', claro: '#ab845e', oscuro: '#3f2a1a',
      orejas: 'redondas', hocico: 'ancho', cola: 'corta', robusto: true,
    },
  ];

  /* Paleta pequeña para el color principal (ropa del personaje). */
  const PALETA = [
    { nombre: 'Carmesí', valor: '#b8463c' },
    { nombre: 'Ámbar', valor: '#d99a3a' },
    { nombre: 'Oliva', valor: '#7a8c3a' },
    { nombre: 'Jade', valor: '#3f8f7a' },
    { nombre: 'Índigo', valor: '#44609e' },
    { nombre: 'Ciruela', valor: '#7d5096' },
    { nombre: 'Rosa', valor: '#c4708a' },
    { nombre: 'Lino', valor: '#d6cbb0' },
  ];

  /* -------------------------------------------------------------------
   * Envoltorio de almacenamiento: si localStorage no está disponible
   * (modo privado estricto, permisos...), se usa memoria temporal.
   * ------------------------------------------------------------------- */
  const almacen = (() => {
    const memoria = {};
    let disponible = true;
    try {
      const k = '__mitico_prueba__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
    } catch (e) {
      disponible = false;
      console.warn('localStorage no disponible; se usará memoria temporal.', e);
    }
    return {
      disponible,
      leer(clave) {
        if (!disponible) return clave in memoria ? memoria[clave] : null;
        try { return localStorage.getItem(clave); } catch (e) { return null; }
      },
      escribir(clave, valor) {
        if (!disponible) { memoria[clave] = valor; return; }
        try { localStorage.setItem(clave, valor); } catch (e) { console.warn('No se pudo guardar.', e); }
      },
      borrar(clave) {
        if (!disponible) { delete memoria[clave]; return; }
        try { localStorage.removeItem(clave); } catch (e) { /* sin acción */ }
      },
    };
  })();

  /* ---------- Utilidades internas ---------- */
  function leerJSON(clave, porDefecto) {
    const texto = almacen.leer(clave);
    if (!texto) return porDefecto;
    try { return JSON.parse(texto); } catch (e) { return porDefecto; }
  }

  function leerLista() {
    const lista = leerJSON(CLAVE_LISTA, []);
    return Array.isArray(lista) ? lista : [];
  }

  function escribirLista(lista) {
    almacen.escribir(CLAVE_LISTA, JSON.stringify(lista));
  }

  function generarId() {
    return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function colorValido(c) {
    return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  }

  /* Estructura mínima de una partida nueva. Los campos de la fase 2
     (momento, stats, flags, relaciones, semilla, rol oculto, diario…)
     los completa Estado.normalizar() al cargarla, así que los guardados
     antiguos siguen funcionando. */
  function partidaNueva() {
    return {
      version: 1,
      dia: 1,
      diasTotales: DIAS_TOTALES,
      jugador: { x: null, y: null, dir: 'abajo' }, // null = punto de inicio del mapa
      creada: Date.now(),
      guardada: Date.now(),
    };
  }

  /* ---------- API pública ---------- */

  /** Perfiles ordenados del más reciente al más antiguo. */
  function listar() {
    return leerLista().sort((a, b) => (b.actualizado || 0) - (a.actualizado || 0));
  }

  function obtener(id) {
    return leerLista().find((p) => p.id === id) || null;
  }

  function puedeCrear() {
    return leerLista().length < MAX_PERFILES;
  }

  /** Crea un perfil y su partida inicial. Lanza un Error si no es válido. */
  function crear({ nombre, especie, color }) {
    const limpio = String(nombre || '').trim().replace(/\s+/g, ' ').slice(0, LARGO_NOMBRE);
    if (!limpio) throw new Error('Escribe un nombre para tu personaje.');
    if (!puedeCrear()) throw new Error(`Solo puede haber ${MAX_PERFILES} perfiles a la vez.`);

    const ahora = Date.now();
    const perfil = {
      id: generarId(),
      nombre: limpio,
      especie: obtenerEspecie(especie).id,
      color: colorValido(color) ? color : PALETA[0].valor,
      creado: ahora,
      actualizado: ahora,
      dia: 1,
      finales: [],
      ultimoFinal: null,
    };

    const lista = leerLista();
    lista.push(perfil);
    escribirLista(lista);
    almacen.escribir(PREFIJO_PARTIDA + perfil.id, JSON.stringify(partidaNueva()));
    return perfil;
  }

  /** Borra el perfil y su partida. */
  function borrar(id) {
    escribirLista(leerLista().filter((p) => p.id !== id));
    almacen.borrar(PREFIJO_PARTIDA + id);
  }

  /** Devuelve la partida del perfil (completando campos que falten). */
  function cargarPartida(id) {
    const base = partidaNueva();
    const datos = leerJSON(PREFIJO_PARTIDA + id, null);
    if (!datos || typeof datos !== 'object') return base;
    return Object.assign(base, datos, {
      jugador: Object.assign(base.jugador, datos.jugador || {}),
    });
  }

  /** Guarda la partida y actualiza los metadatos del perfil. */
  function guardarPartida(id, partida) {
    partida.guardada = Date.now();
    almacen.escribir(PREFIJO_PARTIDA + id, JSON.stringify(partida));

    const lista = leerLista();
    const perfil = lista.find((p) => p.id === id);
    if (perfil) {
      perfil.actualizado = partida.guardada;
      perfil.dia = partida.dia;
      perfil.terminada = partida.terminada === true;
      escribirLista(lista);
    }
  }

  /** Registra un final desbloqueado en el perfil (para rejuego y futuro salón). */
  function registrarFinal(id, cronica) {
    if (!cronica) return null;
    const lista = leerLista();
    const perfil = lista.find((p) => p.id === id);
    if (!perfil) return null;
    if (!Array.isArray(perfil.finales)) perfil.finales = [];
    const entrada = {
      clave: cronica.clave,
      nombreFinal: cronica.nombreFinal,
      tituloId: cronica.tituloId,
      tituloNombre: cronica.tituloNombre,
      causaFin: cronica.causaFin,
      dia: cronica.dia,
      fecha: cronica.fecha || Date.now(),
      estadisticas: (cronica.estadisticas || []).slice(0, 6),
    };
    const idx = perfil.finales.findIndex((f) => f.clave === entrada.clave);
    if (idx >= 0) perfil.finales[idx] = entrada;
    else perfil.finales.push(entrada);
    perfil.ultimoFinal = entrada;
    perfil.terminada = true;
    escribirLista(lista);
    return entrada;
  }

  /** Reinicia la partida del perfil conservando su lista de finales desbloqueados. */
  function reiniciarPartida(id) {
    const lista = leerLista();
    const perfil = lista.find((p) => p.id === id);
    if (!perfil) return null;
    perfil.dia = 1;
    perfil.terminada = false;
    perfil.actualizado = Date.now();
    escribirLista(lista);
    almacen.escribir(PREFIJO_PARTIDA + id, JSON.stringify(partidaNueva()));
    return perfil;
  }

  function obtenerEspecie(id) {
    return ESPECIES.find((e) => e.id === id) || ESPECIES[0];
  }

  return {
    ESPECIES,
    PALETA,
    MAX_PERFILES,
    DIAS_TOTALES,
    LARGO_NOMBRE,
    almacenamientoDisponible: almacen.disponible,
    listar,
    obtener,
    puedeCrear,
    crear,
    borrar,
    cargarPartida,
    guardarPartida,
    registrarFinal,
    reiniciarPartida,
    obtenerEspecie,
  };
})();
