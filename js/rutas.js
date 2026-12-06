'use strict';
/* =====================================================================
 * rutas.js — Búsqueda de caminos para el mapa grande (fase 5).
 *
 * El A* de la fase 1 recorría todo el mapa en cada búsqueda. Con un
 * mapa de 256 × 192 casillas eso es caro, así que aquí se busca en dos
 * niveles (búsqueda jerárquica):
 *   1. El mapa se parte en SECTORES de 16 × 16 casillas. Dentro de cada
 *      sector, las casillas libres que se tocan forman una REGIÓN.
 *      Las regiones de sectores vecinos que se tocan quedan unidas:
 *      eso es un grafo pequeño (unos cientos de nodos).
 *   2. Para ir lejos se busca primero en ese grafo (rapidísimo) y luego
 *      un A* normal, pero solo por el "pasillo" de sectores que sale.
 * Además, cada región sabe a qué ISLA (componente) pertenece: si el
 * destino está en otra isla se sabe al instante que no hay camino.
 *
 * Cada búsqueda tiene un límite de casillas exploradas (ConfigMundo.rutas)
 * y todo se mide: Rutas.estadisticas() y Rutas.medir() (depuración).
 * ===================================================================== */

const Rutas = (() => {
  const SQ2 = Math.SQRT2;
  const VEC = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]];

  let W = 0, H = 0, N = 0, S = 16, SW = 0, SH = 0;
  let bloqueo = null;
  let region = null;            // región de cada casilla (-1 = bloqueada)
  let regiones = [];            // { sector, x, y (casilla representante), isla, vecinos: [[r, coste], …] }
  let preparado = false;

  // Memoria reutilizada por el A* (nada de reservar arrays en cada búsqueda)
  let g = null, padre = null, visto = null, cerrado = null, sello = 0;
  let enPasillo = null, selloPasillo = 0;
  let hVal = new Int32Array(4096), hPri = new Float64Array(4096), hTam = 0;

  const stats = {
    busquedas: 0, directas: 0, jerarquicas: 0, fallidas: 0, recortadas: 0,
    nodos: 0, ms: 0, peorMs: 0, ultima: null,
  };

  /* ---------- Montículo con arrays tipados ---------- */
  function hMeter(v, p) {
    if (hTam === hVal.length) {
      const nv = new Int32Array(hVal.length * 2); nv.set(hVal); hVal = nv;
      const np = new Float64Array(hPri.length * 2); np.set(hPri); hPri = np;
    }
    let k = hTam++;
    while (k > 0) {
      const pa = (k - 1) >> 1;
      if (hPri[pa] <= p) break;
      hVal[k] = hVal[pa]; hPri[k] = hPri[pa]; k = pa;
    }
    hVal[k] = v; hPri[k] = p;
  }
  function hSacar() {
    const cima = hVal[0];
    const v = hVal[--hTam], p = hPri[hTam];
    let k = 0;
    for (;;) {
      let i = 2 * k + 1;
      if (i >= hTam) break;
      if (i + 1 < hTam && hPri[i + 1] < hPri[i]) i++;
      if (hPri[i] >= p) break;
      hVal[k] = hVal[i]; hPri[k] = hPri[i]; k = i;
    }
    if (hTam > 0) { hVal[k] = v; hPri[k] = p; }
    return cima;
  }

  const sectorDe = (x, y) => ((y / S) | 0) * SW + ((x / S) | 0);
  const libre = (x, y) => x >= 0 && y >= 0 && x < W && y < H && bloqueo[y * W + x] === 0;

  /* =================================================================
   * PREPARACIÓN: regiones, conexiones e islas
   * ================================================================= */
  function preparar(mapa, bloq) {
    const t0 = performance.now();
    W = mapa.ancho; H = mapa.alto; N = W * H;
    S = ConfigMundo.rutas.sector;
    SW = Math.ceil(W / S); SH = Math.ceil(H / S);
    bloqueo = bloq;
    region = new Int32Array(N).fill(-1);
    regiones = [];
    g = new Float32Array(N); padre = new Int32Array(N);
    visto = new Uint32Array(N); cerrado = new Uint32Array(N); sello = 0;
    enPasillo = new Uint32Array(SW * SH); selloPasillo = 0;

    // 1) Regiones: relleno por inundación dentro de cada sector
    const cola = new Int32Array(S * S);
    for (let sy = 0; sy < SH; sy++) for (let sx = 0; sx < SW; sx++) {
      const x0 = sx * S, y0 = sy * S, x1 = Math.min(W, x0 + S), y1 = Math.min(H, y0 + S);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i0 = y * W + x;
        if (bloqueo[i0] || region[i0] >= 0) continue;
        const r = regiones.length;
        let fin = 0, sumX = 0, sumY = 0;
        cola[fin++] = i0; region[i0] = r;
        for (let c = 0; c < fin; c++) {
          const i = cola[c], cx = i % W, cy = (i / W) | 0;
          sumX += cx; sumY += cy;
          for (const [dx, dy] of VEC) {
            if (dx && dy) continue;
            const nx = cx + dx, ny = cy + dy;
            if (nx < x0 || ny < y0 || nx >= x1 || ny >= y1) continue;
            const j = ny * W + nx;
            if (!bloqueo[j] && region[j] < 0) { region[j] = r; cola[fin++] = j; }
          }
        }
        // Representante: la casilla de la región más cercana a su centro
        const mx = sumX / fin, my = sumY / fin;
        let mejor = cola[0], mejorD = Infinity;
        for (let c = 0; c < fin; c++) {
          const i = cola[c], d = (i % W - mx) ** 2 + (((i / W) | 0) - my) ** 2;
          if (d < mejorD) { mejorD = d; mejor = cola[c]; }
        }
        regiones.push({ sector: sy * SW + sx, x: mejor % W, y: (mejor / W) | 0, n: fin, isla: -1, vecinos: [] });
      }
    }

    // 2) Conexiones entre regiones de sectores vecinos
    const unidas = new Set();
    const unir = (a, b) => {
      if (a === b) return;
      const k = a < b ? a * 1e6 + b : b * 1e6 + a;
      if (unidas.has(k)) return;
      unidas.add(k);
      const ra = regiones[a], rb = regiones[b];
      const c = Math.hypot(ra.x - rb.x, ra.y - rb.y);
      ra.vecinos.push([b, c]); rb.vecinos.push([a, c]);
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (region[i] < 0) continue;
      if (x + 1 < W && region[i + 1] >= 0) unir(region[i], region[i + 1]);
      if (y + 1 < H && region[i + W] >= 0) unir(region[i], region[i + W]);
    }

    // 3) Islas (componentes conexas del grafo de regiones)
    let isla = 0;
    for (let r0 = 0; r0 < regiones.length; r0++) {
      if (regiones[r0].isla >= 0) continue;
      const pila = [r0];
      regiones[r0].isla = isla;
      while (pila.length) {
        const r = pila.pop();
        for (const [v] of regiones[r].vecinos) {
          if (regiones[v].isla < 0) { regiones[v].isla = isla; pila.push(v); }
        }
      }
      isla++;
    }
    preparado = true;
    stats.preparacionMs = performance.now() - t0;
    stats.regiones = regiones.length;
    stats.islas = isla;
  }

  /** Isla de una casilla (-1 si está bloqueada). */
  function islaDe(tx, ty) {
    if (!preparado || tx < 0 || ty < 0 || tx >= W || ty >= H) return -1;
    const r = region[ty * W + tx];
    return r < 0 ? -1 : regiones[r].isla;
  }

  /** Casilla libre más cercana a (tx, ty) que esté en la isla dada (o en cualquiera si isla < 0). */
  function casillaEnIsla(tx, ty, isla, radio = 24) {
    for (let r = 0; r <= radio; r++) {
      let mejor = null, mejorD = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx, y = ty + dy;
        if (!libre(x, y)) continue;
        if (isla >= 0 && regiones[region[y * W + x]].isla !== isla) continue;
        const d = dx * dx + dy * dy;
        if (d < mejorD) { mejorD = d; mejor = { x, y }; }
      }
      if (mejor) return mejor;
    }
    return null;
  }

  /* =================================================================
   * A* SOBRE CASILLAS (con pasillo opcional y límite de nodos)
   * ================================================================= */
  function aEstrella(sx, sy, ex, ey, conPasillo, maxNodos) {
    sello++;
    if (sello > 4e9) { visto.fill(0); cerrado.fill(0); sello = 1; }
    const si = sy * W + sx, ei = ey * W + ex;
    const heur = (x, y) => {
      const dx = Math.abs(x - ex), dy = Math.abs(y - ey);
      return (dx + dy + (SQ2 - 2) * Math.min(dx, dy)) * 1.08;
    };
    hTam = 0;
    g[si] = 0; padre[si] = -1; visto[si] = sello;
    hMeter(si, heur(sx, sy));
    let nodos = 0, hallado = false, recortada = false;
    while (hTam) {
      const i = hSacar();
      if (i === ei) { hallado = true; break; }
      if (cerrado[i] === sello) continue;
      cerrado[i] = sello;
      if (++nodos > maxNodos) { recortada = true; break; }
      const x = i % W, y = (i / W) | 0;
      for (let k = 0; k < 8; k++) {
        const v = VEC[k], dx = v[0], dy = v[1];
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (bloqueo[j]) continue;
        if (dx && dy && (bloqueo[y * W + nx] || bloqueo[ny * W + x])) continue; // sin cortar esquinas
        if (conPasillo && enPasillo[((ny / S) | 0) * SW + ((nx / S) | 0)] !== selloPasillo) continue;
        if (cerrado[j] === sello) continue;
        const ng = g[i] + v[2];
        if (visto[j] !== sello || ng < g[j]) {
          visto[j] = sello; g[j] = ng; padre[j] = i;
          hMeter(j, ng + heur(nx, ny));
        }
      }
    }
    if (!hallado) return { casillas: null, nodos, recortada };
    const casillas = [];
    for (let i = ei; i !== -1; i = padre[i]) casillas.push(i);
    casillas.reverse();
    return { casillas, nodos, recortada: false };
  }

  /* ---------- A* sobre el grafo de regiones ---------- */
  function caminoRegiones(r0, r1) {
    if (r0 === r1) return [r0];
    const n = regiones.length;
    const coste = new Float64Array(n).fill(Infinity);
    const pad = new Int32Array(n).fill(-1);
    const fin = regiones[r1];
    const heur = (r) => Math.hypot(regiones[r].x - fin.x, regiones[r].y - fin.y);
    const mont = new MonticuloMin();
    coste[r0] = 0; mont.insertar(r0, heur(r0));
    while (mont.tamano) {
      const r = mont.extraer();
      if (r === r1) break;
      for (const [v, c] of regiones[r].vecinos) {
        const nc = coste[r] + c;
        if (nc < coste[v]) { coste[v] = nc; pad[v] = r; mont.insertar(v, nc + heur(v)); }
      }
    }
    if (pad[r1] < 0) return null;
    const res = [];
    for (let r = r1; r !== -1; r = pad[r]) res.push(r);
    return res.reverse();
  }

  /* =================================================================
   * API
   * ================================================================= */
  /**
   * Busca un camino entre dos casillas libres. Devuelve un array de
   * índices de casilla (y * ancho + x) o null.
   */
  function buscar(sx, sy, ex, ey) {
    const t0 = performance.now();
    const C = ConfigMundo.rutas;
    let res = null, tipo = 'directa', nodos = 0;
    const ra = region[sy * W + sx], rb = region[ey * W + ex];
    stats.busquedas++;

    if (ra < 0 || rb < 0 || regiones[ra].isla !== regiones[rb].isla) {
      tipo = 'imposible';
    } else {
      const dx = Math.abs(ex - sx), dy = Math.abs(ey - sy);
      if (Math.max(dx, dy) <= C.distanciaDirecta) {
        const r = aEstrella(sx, sy, ex, ey, false, C.maxNodosDirecta);
        nodos += r.nodos; res = r.casillas;
      }
      if (!res) {
        // Jerárquica: regiones → pasillo de sectores → A* solo por el pasillo
        tipo = 'jerarquica';
        const camino = caminoRegiones(ra, rb);
        if (camino) {
          selloPasillo++;
          const A = C.anchoPasillo;
          for (const r of camino) {
            const s = regiones[r].sector, cx = s % SW, cy = (s / SW) | 0;
            for (let oy = -A; oy <= A; oy++) for (let ox = -A; ox <= A; ox++) {
              const x = cx + ox, y = cy + oy;
              if (x >= 0 && y >= 0 && x < SW && y < SH) enPasillo[y * SW + x] = selloPasillo;
            }
          }
          const r = aEstrella(sx, sy, ex, ey, true, C.maxNodosPasillo);
          nodos += r.nodos; res = r.casillas;
          if (!res) {
            // Último recurso: sin pasillo (muy raro)
            tipo = 'completa';
            const r2 = aEstrella(sx, sy, ex, ey, false, C.maxNodosPasillo * 2);
            nodos += r2.nodos; res = r2.casillas;
            if (r2.recortada) stats.recortadas++;
          }
        }
      }
    }

    const ms = performance.now() - t0;
    if (tipo === 'directa') stats.directas++; else if (tipo !== 'imposible') stats.jerarquicas++;
    if (!res) stats.fallidas++;
    stats.nodos += nodos; stats.ms += ms;
    if (ms > stats.peorMs) stats.peorMs = ms;
    stats.ultima = { tipo, nodos, ms: +ms.toFixed(2), casillas: res ? res.length : 0, desde: [sx, sy], hasta: [ex, ey] };
    return res;
  }

  /**
   * Camino "a grandes rasgos" (de región en región) entre dos puntos en px.
   * Muy barato: lo usan los personajes que viajan entre zonas.
   * @returns {{ puntos: Array<{x,y}>, longitud: number } | null}
   */
  function caminoAbstracto(x0, y0, x1, y1) {
    if (!preparado) return null;
    const TS = 16;
    const a = casillaEnIsla(Math.floor(x0 / TS), Math.floor(y0 / TS), -1, 4);
    const b = a && casillaEnIsla(Math.floor(x1 / TS), Math.floor(y1 / TS), islaDe(a.x, a.y), 8);
    if (!a || !b) return null;
    const camino = caminoRegiones(region[a.y * W + a.x], region[b.y * W + b.x]);
    if (!camino) return null;
    const puntos = [{ x: x0, y: y0 }];
    for (let k = 1; k < camino.length - 1; k++) {
      const r = regiones[camino[k]];
      puntos.push({ x: r.x * TS + TS / 2, y: r.y * TS + TS / 2 });
    }
    puntos.push({ x: x1, y: y1 });
    let longitud = 0;
    for (let k = 1; k < puntos.length; k++) longitud += Math.hypot(puntos[k].x - puntos[k - 1].x, puntos[k].y - puntos[k - 1].y);
    return { puntos, longitud };
  }

  function estadisticas() {
    return {
      ...stats,
      msMedia: stats.busquedas ? +(stats.ms / stats.busquedas).toFixed(3) : 0,
      nodosMedia: stats.busquedas ? Math.round(stats.nodos / stats.busquedas) : 0,
      sectores: SW * SH,
    };
  }

  function reiniciarEstadisticas() {
    Object.assign(stats, { busquedas: 0, directas: 0, jerarquicas: 0, fallidas: 0, recortadas: 0, nodos: 0, ms: 0, peorMs: 0, ultima: null });
  }

  /**
   * Prueba de rendimiento: n búsquedas entre casillas libres al azar de la
   * isla principal. Devuelve medias y peores casos (depuración).
   */
  function medir(n = 50, semilla = 1) {
    const rng = Util.crearRNG(semilla);
    let principal = -1, mayor = 0;
    const tam = new Map();
    for (const r of regiones) tam.set(r.isla, (tam.get(r.isla) || 0) + r.n);
    for (const [i, t] of tam) if (t > mayor) { mayor = t; principal = i; }
    const azarLibre = () => {
      for (let k = 0; k < 2000; k++) {
        const x = Math.floor(rng() * W), y = Math.floor(rng() * H);
        if (libre(x, y) && regiones[region[y * W + x]].isla === principal) return { x, y };
      }
      return null;
    };
    const tiempos = [], nodos = [];
    let fallos = 0;
    for (let k = 0; k < n; k++) {
      const a = azarLibre(), b = azarLibre();
      if (!a || !b) continue;
      const antes = stats.nodos;
      const t0 = performance.now();
      const r = buscar(a.x, a.y, b.x, b.y);
      tiempos.push(performance.now() - t0);
      nodos.push(stats.nodos - antes);
      if (!r) fallos++;
    }
    tiempos.sort((a, b) => a - b);
    const media = tiempos.reduce((s, t) => s + t, 0) / Math.max(1, tiempos.length);
    return {
      busquedas: tiempos.length, fallos,
      msMedia: +media.toFixed(2),
      msMediana: +(tiempos[tiempos.length >> 1] || 0).toFixed(2),
      msPeor: +(tiempos[tiempos.length - 1] || 0).toFixed(2),
      nodosMedia: Math.round(nodos.reduce((s, v) => s + v, 0) / Math.max(1, nodos.length)),
      nodosPeor: Math.max(0, ...nodos),
    };
  }

  return {
    preparar, buscar, caminoAbstracto, islaDe, casillaEnIsla, estadisticas, reiniciarEstadisticas, medir,
    get preparado() { return preparado; },
  };
})();
