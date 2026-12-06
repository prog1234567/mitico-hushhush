'use strict';
/* =====================================================================
 * generador.js — Construye el mapa grande (fase 5) a partir de los datos
 * de DatosBiomas y de ConfigMundo.mapa. Mezcla generación procedural
 * (reparto de biomas, riscos, dunas, vegetación) con zonas hechas a mano
 * (pueblo, caminos, lagos, ruinas…). Con la misma semilla el mapa sale
 * SIEMPRE igual, para todos los perfiles.
 *
 * Generador.generar({ puntos }) devuelve un objeto "mapa":
 *   ancho, alto       casillas
 *   tiles             tipo de terreno por casilla (Generador.T)
 *   bioma             índice del bioma de cada casilla (DatosBiomas.ORDEN)
 *   bloqueo           1 = no se puede pisar (agua, roca, muro o decorado)
 *   profundidad       distancia de cada casilla de agua a la orilla
 *   distBosque        casillas hasta el bosque (0 dentro; 255 = lejos)
 *   decorados         [{ sprite, v, tx, ty, x, y, info, bioma, azar }]
 *   inicio            { x, y } en px: donde despierta el jugador
 *   campo(fx, fy, o)  reparto continuo de biomas (para mezclar colores)
 *   avisos            problemas encontrados (se muestran en la consola)
 *
 * "puntos" son sitios importantes en px (lugares, puntos de interés,
 * hallazgos): se les deja sitio libre y se garantiza que se puede
 * llegar andando a todos desde el inicio (si hace falta se abre paso).
 * ===================================================================== */

const Generador = (() => {
  const T = Mundo.T;   // tipos de casilla (world.js)
  const TS = 16;
  const BLOQUEA_TERRENO = new Uint8Array(16);
  BLOQUEA_TERRENO[T.AGUA] = 1; BLOQUEA_TERRENO[T.ROCA] = 1; BLOQUEA_TERRENO[T.MURO] = 1;
  const V4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const V8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  function generar(opciones = {}) {
    const C = ConfigMundo.mapa;
    const D = DatosBiomas;
    const W = C.ancho, H = C.alto, N = W * H;
    const SEM = C.semilla;
    const avisos = [];
    const idx = (x, y) => y * W + x;
    const dentro = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const azar = (x, y, sal) => Util.hash2(x * 7 + sal * 131, y * 13 - sal * 17);

    const ruidoA = Util.crearRuido(SEM + 11);
    const ruidoB = Util.crearRuido(SEM + 12);
    const ruidoC = Util.crearRuido(SEM + 13);
    const ruidoD = Util.crearRuido(SEM + 14);

    /* ---------- 1) Reparto de biomas ---------- */
    const NB = D.ORDEN.length;
    const semillas = D.SEMILLAS.map((s) => ({ x: s.x, y: s.y, peso: s.peso || 1, b: D.indice(s.bioma) }))
      .filter((s) => s.b >= 0);
    const mejores = new Float64Array(NB);
    const esc = C.escalaDeformacion, def = C.deformacion;

    /**
     * Reparto continuo: para un punto (en casillas, con decimales) da el
     * bioma más cercano (a), el segundo (b) y la diferencia de distancias (d):
     * d = 0 justo en la frontera, crece hacia dentro del bioma a.
     */
    function campo(fx, fy, o) {
      const nx = (ruidoA(fx * esc, fy * esc) - 0.5) + (ruidoC(fx * esc * 3.1, fy * esc * 3.1) - 0.5) * 0.35;
      const ny = (ruidoB(fx * esc + 31.7, fy * esc + 11.3) - 0.5) + (ruidoC(fx * esc * 3.1 + 70, fy * esc * 3.1 + 9) - 0.5) * 0.35;
      const wx = fx + nx * 2 * def, wy = fy + ny * 2 * def;
      mejores.fill(Infinity);
      for (const s of semillas) {
        const dx = wx - s.x, dy = wy - s.y;
        const d = Math.sqrt(dx * dx + dy * dy) * s.peso;
        if (d < mejores[s.b]) mejores[s.b] = d;
      }
      let a = 0, b = -1;
      for (let k = 1; k < NB; k++) if (mejores[k] < mejores[a]) a = k;
      for (let k = 0; k < NB; k++) if (k !== a && (b < 0 || mejores[k] < mejores[b])) b = k;
      o.a = a; o.b = b < 0 ? a : b; o.d = b < 0 ? 999 : mejores[b] - mejores[a];
      return o;
    }

    const bioma = new Uint8Array(N);
    const tmp = { a: 0, b: 0, d: 0 };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) bioma[idx(x, y)] = campo(x + 0.5, y + 0.5, tmp).a;
    const B = {};
    D.ORDEN.forEach((id, i) => { B[id] = i; });

    /** Distancia (casillas, 4 vecinos) desde las casillas que cumplen "origen". */
    function distancias(origen, tope) {
      const dist = new Uint8Array(N).fill(255);
      const cola = new Int32Array(N);
      let fin = 0;
      for (let i = 0; i < N; i++) if (origen(i)) { dist[i] = 0; cola[fin++] = i; }
      for (let c = 0; c < fin; c++) {
        const i = cola[c];
        if (dist[i] >= tope) continue;
        const x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of V4) {
          if (!dentro(x + dx, y + dy)) continue;
          const j = idx(x + dx, y + dy);
          if (dist[j] === 255) { dist[j] = dist[i] + 1; cola[fin++] = j; }
        }
      }
      return dist;
    }

    /* ---------- 2) Terreno de cada bioma ---------- */
    const tiles = new Uint8Array(N);       // todo HIERBA (suelo del bioma)
    const reservado = new Uint8Array(N);   // 1 = aquí no crece nada
    const poner = (x, y, t) => { if (dentro(x, y)) tiles[idx(x, y)] = t; };

    if (B.montana !== undefined) {
      // Riscos a lo largo del borde de la montaña (con huecos = pasos naturales)
      const borde = distancias((i) => bioma[i] !== B.montana, 6);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = idx(x, y);
        if (bioma[i] !== B.montana) continue;
        const d = borde[i];
        const cresta = ruidoD(x * 0.12, y * 0.12);
        const interior = ruidoC(x * 0.09 + 50, y * 0.09 + 50);
        if ((d >= 2 && d <= 4 && cresta > 0.42) || (d > 5 && interior > 0.7) || y <= 1) tiles[i] = T.ROCA;
      }
    }
    if (B.desierto !== undefined) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = idx(x, y);
        if (bioma[i] === B.desierto && ruidoD(x * 0.1 + 20, y * 0.1 + 80) > 0.76) tiles[i] = T.ROCA;
      }
    }
    if (B.ruinas !== undefined) {
      // Muralla alrededor de las ruinas (solo se entra por los caminos)
      const borde = distancias((i) => bioma[i] !== B.ruinas, 255);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = idx(x, y);
        if (bioma[i] !== B.ruinas) continue;
        const d = borde[i];
        if (d >= 1 && d <= C.murallaRuinas) tiles[i] = T.MURO;
        // Muros caídos dentro: trozos de una cuadrícula de calles antigua
        else if (d > C.murallaRuinas + 2) {
          const linea = (x % 9 === 0) || (y % 7 === 0);
          if (linea && ruidoC(x * 0.21 + 3, y * 0.21 + 7) > 0.55 && azar(x, y, 3) > 0.25) tiles[i] = T.MURO;
        }
      }
    }

    /* ---------- 3) Agua: lagos y ríos ---------- */
    for (const l of D.LAGOS) {
      for (let y = Math.floor(l.y - l.ry - 3); y <= l.y + l.ry + 3; y++) {
        for (let x = Math.floor(l.x - l.rx - 3); x <= l.x + l.rx + 3; x++) {
          const dx = (x - l.x) / l.rx, dy = (y - l.y) / l.ry;
          const borde = 1 + (ruidoB(x * 0.3, y * 0.3) - 0.5) * 0.6;
          if (dx * dx + dy * dy < borde) poner(x, y, l.helado ? T.HIELO : T.AGUA);
        }
      }
    }
    const recorrer = (puntos, paso, fn) => {
      for (let k = 0; k < puntos.length - 1; k++) {
        const [x0, y0] = puntos[k], [x1, y1] = puntos[k + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / paso));
        for (let s = 0; s <= n; s++) fn(Util.lerp(x0, x1, s / n), Util.lerp(y0, y1, s / n));
      }
    };
    for (const r of D.RIOS) {
      const semi = r.ancho / 2;
      recorrer(r.puntos, 0.3, (cx, cy) => {
        const ox = Math.sin(cy * 0.35) * 0.6;
        for (let y = Math.floor(cy - semi); y <= cy + semi; y++) {
          for (let x = Math.floor(cx + ox - semi); x <= cx + ox + semi; x++) {
            if (!dentro(x, y) || Math.hypot(x + 0.5 - cx - ox, y + 0.5 - cy) > semi) continue;
            const i = idx(x, y);
            tiles[i] = bioma[i] === B.montana ? T.HIELO : T.AGUA;   // en la montaña el río está helado
          }
        }
      });
    }

    /* ---------- 4) Zonas hechas a mano ---------- */
    const circuloRuido = (cx, cy, r, fn) => {
      for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) {
        for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) {
          if (!dentro(x, y)) continue;
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + (ruidoA(x * 0.5, y * 0.5) - 0.5) * 1.5;
          if (d < r) fn(x, y, idx(x, y));
        }
      }
    };
    for (const z of D.ZONAS) {
      if (z.tipo === 'plaza') {
        for (let y = z.y; y < z.y + z.alto; y++) for (let x = z.x; x < z.x + z.ancho; x++) {
          if (!dentro(x, y)) continue;
          const i = idx(x, y);
          // En las ruinas la plaza está rota: algunas losas se han perdido
          const rota = bioma[i] === B.ruinas && ruidoD(x * 0.4, y * 0.4) > 0.62;
          tiles[i] = rota ? T.HIERBA : T.EMPEDRADO;
          reservado[i] = 1;
        }
      } else if (z.tipo === 'claro') {
        circuloRuido(z.x, z.y, z.r, (x, y, i) => {
          tiles[i] = bioma[i] === B.desierto ? T.HIERBA : T.CAMINO;
          reservado[i] = 1;
        });
      } else if (z.tipo === 'campos') {
        for (const [px, py, pw, ph] of z.parcelas) {
          for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) {
            if (dentro(x, y)) { tiles[idx(x, y)] = T.CAMPO; reservado[idx(x, y)] = 1; }
          }
        }
      } else if (z.tipo === 'muros') {
        for (const [mx, my, mw, mh] of z.tramos) {
          for (let y = my; y < my + mh; y++) for (let x = mx; x < mx + mw; x++) poner(x, y, T.MURO);
        }
      } else if (z.tipo === 'rocas') {
        circuloRuido(z.x, z.y, z.r, (x, y, i) => { tiles[i] = T.ROCA; });
      } else if (z.tipo === 'reserva') {
        circuloRuido(z.x, z.y, z.r, (x, y, i) => {
          if (BLOQUEA_TERRENO[tiles[i]] && tiles[i] !== T.AGUA) tiles[i] = T.HIERBA;
          reservado[i] = 1;
        });
      }
    }

    /* ---------- 5) Caminos (el agua se vuelve puente; la roca y el muro se abren) ---------- */
    const esCamino = new Uint8Array(N);
    for (const c of D.CAMINOS) {
      const w = c.ancho || 2;
      const tipo = c.empedrado ? T.EMPEDRADO : T.CAMINO;
      recorrer(c.puntos, 0.25, (cx, cy) => {
        const x0 = Math.floor(cx - w / 2 + 0.5), y0 = Math.floor(cy - w / 2 + 0.5);
        for (let y = y0; y < y0 + w; y++) for (let x = x0; x < x0 + w; x++) {
          if (!dentro(x, y)) continue;
          const i = idx(x, y);
          const t = tiles[i];
          if (t === T.AGUA || t === T.PUENTE) tiles[i] = T.PUENTE;
          else if (t === T.HIELO) { /* el hielo se cruza tal cual */ }
          else tiles[i] = tipo;
          esCamino[i] = 1;
        }
      });
    }
    // Los caminos dejan un margen libre de árboles a cada lado
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!esCamino[idx(x, y)]) continue;
      for (const [dx, dy] of V8) if (dentro(x + dx, y + dy)) reservado[idx(x + dx, y + dy)] = 1;
      reservado[idx(x, y)] = 1;
    }

    /* ---------- 6) Orillas de arena junto al agua ---------- */
    const copia = tiles.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      if (copia[i] !== T.HIERBA) continue;
      for (const [dx, dy] of V8) {
        if (dentro(x + dx, y + dy) && copia[idx(x + dx, y + dy)] === T.AGUA) { tiles[i] = T.ARENA; break; }
      }
    }

    /* ---------- 7) Puntos importantes: se les deja sitio ---------- */
    const puntos = (opciones.puntos || []).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    const inicioT = { x: 98, y: 86 };
    const zonaInicio = D.ZONAS.find((z) => z.tipo === 'reserva' && z.id === 'inicio');
    if (zonaInicio) { inicioT.x = zonaInicio.x; inicioT.y = zonaInicio.y; }
    const todosLosPuntos = [{ x: inicioT.x * TS + 8, y: inicioT.y * TS + 8, id: 'inicio' }, ...puntos];
    for (const p of todosLosPuntos) {
      const tx = Math.floor(p.x / TS), ty = Math.floor(p.y / TS);
      for (let y = ty - 2; y <= ty + 2; y++) for (let x = tx - 2; x <= tx + 2; x++) {
        if (dentro(x, y)) reservado[idx(x, y)] = 1;
      }
    }

    /* ---------- 8) Decorados ---------- */
    const bloqueo = new Uint8Array(N);
    for (let i = 0; i < N; i++) bloqueo[i] = BLOQUEA_TERRENO[tiles[i]];
    const ocupa = new Int32Array(N);          // decorado (índice + 1) que ocupa la casilla
    const decorados = [];

    function colocar(sprite, v, tx, ty, forzar) {
      const info = Decorados.info(sprite);
      if (!info) { avisos.push(`Decorado desconocido: ${sprite}`); return false; }
      const { w, h } = info.pie;
      const x0 = tx - Math.floor(w / 2), y0 = ty - h + 1;
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        if (!dentro(x, y)) return false;
        const i = idx(x, y);
        if (ocupa[i]) { if (!forzar) return false; avisos.push(`${sprite} en (${tx}, ${ty}) se solapa con otro decorado`); }
        if (forzar && info.bloquea && esCamino[i]) avisos.push(`${sprite} en (${tx}, ${ty}) tapa un camino`);
      }
      const d = {
        sprite, v: v || 0, tx, ty, info,
        x: (x0 + w / 2) * TS,
        y: (ty + 1) * TS - 2,
        bioma: bioma[idx(Util.limitar(tx, 0, W - 1), Util.limitar(ty, 0, H - 1))],
        azar: azar(tx, ty, 9),
      };
      decorados.push(d);
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        const i = idx(x, y);
        ocupa[i] = decorados.length;
        if (info.bloquea) bloqueo[i] = 1;
      }
      return true;
    }

    // a) Los colocados a mano
    for (const d of D.DECORADOS) colocar(d.sprite, d.variante, d.x, d.y, true);

    // b) Palmeras junto al agua del desierto
    if (B.desierto !== undefined) {
      const agua = distancias((i) => tiles[i] === T.AGUA, D.PALMERAS.distancia + 1);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = idx(x, y);
        if (bioma[i] !== B.desierto || tiles[i] !== T.HIERBA && tiles[i] !== T.ARENA || reservado[i]) continue;
        if (agua[i] < 2 || agua[i] > D.PALMERAS.distancia) continue;
        if (azar(x, y, 21) > D.PALMERAS.probabilidad) continue;
        if (V8.some(([dx, dy]) => dentro(x + dx, y + dy) && ocupa[idx(x + dx, y + dy)])) continue;
        colocar('palmera', 0, x, y);
      }
    }

    // c) Vegetación y decorado repartido por bioma
    const veg = D.ORDEN.map((id) => {
      const v = D.VEGETACION[id];
      if (!v) return null;
      const total = v.tipos.reduce((s, t) => s + t.peso, 0);
      return { ...v, total };
    });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      const v = veg[bioma[i]];
      if (!v || tiles[i] !== T.HIERBA || reservado[i] || ocupa[i]) continue;
      const borde = Math.min(x, y, W - 1 - x, H - 1 - y);
      let prob;
      if (borde < 2) prob = v.borde;
      else if (borde < 5) prob = v.borde * 0.45;
      else {
        const m = v.manchas;
        prob = m && ruidoC(x * m.escala + bioma[i] * 40, y * m.escala + 40) > m.umbral ? m.densidad : v.densidad;
      }
      if (azar(x, y, 1) > prob) continue;
      // Tipo según los pesos
      let r = azar(x, y, 2) * v.total, tipo = v.tipos[0].sprite;
      for (const t of v.tipos) { r -= t.peso; if (r <= 0) { tipo = t.sprite; break; } }
      const info = Decorados.info(tipo);
      if (!info) continue;
      // Nada pegado a otro decorado; lo que bloquea, tampoco pegado a caminos o agua
      let mal = false;
      for (const [dx, dy] of V8) {
        const nx = x + dx, ny = y + dy;
        if (!dentro(nx, ny)) continue;
        const j = idx(nx, ny);
        if (ocupa[j] || (info.bloquea && tiles[j] !== T.HIERBA && tiles[j] !== T.ROCA)) { mal = true; break; }
      }
      if (mal) continue;
      colocar(tipo, 0, x, y);
    }

    /* ---------- 9) Que se pueda llegar a todo ---------- */
    const componente = new Int32Array(N);
    function marcarComponente(desde) {
      componente.fill(0);
      if (bloqueo[desde]) return;
      const cola = new Int32Array(N);
      let fin = 0;
      cola[fin++] = desde; componente[desde] = 1;
      for (let c = 0; c < fin; c++) {
        const i = cola[c], x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of V4) {
          const nx = x + dx, ny = y + dy;
          if (!dentro(nx, ny)) continue;
          const j = idx(nx, ny);
          if (!componente[j] && !bloqueo[j]) { componente[j] = 1; cola[fin++] = j; }
        }
      }
    }
    const iInicio = idx(inicioT.x, inicioT.y);
    if (bloqueo[iInicio]) { tiles[iInicio] = T.CAMINO; bloqueo[iInicio] = 0; }
    marcarComponente(iInicio);

    /** Abre paso desde la casilla i hasta la zona alcanzable más cercana (Dijkstra). */
    function abrirPaso(i0, nombre) {
      const coste = new Float32Array(N).fill(Infinity);
      const padre = new Int32Array(N).fill(-1);
      const mont = new MonticuloMin();
      coste[i0] = 0; mont.insertar(i0, 0);
      let meta = -1;
      while (mont.tamano) {
        const i = mont.extraer();
        if (componente[i]) { meta = i; break; }
        const x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of V4) {
          const nx = x + dx, ny = y + dy;
          if (!dentro(nx, ny)) continue;
          const j = idx(nx, ny);
          const paso = bloqueo[j] ? (tiles[j] === T.AGUA ? 40 : 25) : 1;
          if (coste[i] + paso < coste[j]) { coste[j] = coste[i] + paso; padre[j] = i; mont.insertar(j, coste[j]); }
        }
      }
      if (meta < 0) { avisos.push(`No se pudo abrir paso hasta ${nombre}`); return; }
      let abiertas = 0;
      for (let i = meta; i !== -1; i = padre[i]) {
        if (bloqueo[i]) {
          abiertas++;
          if (ocupa[i]) {
            // Quita el decorado que estorba (si es de los colocados a mano, avisa)
            const d = decorados[ocupa[i] - 1];
            if (D.DECORADOS.some((m) => m.x === d.tx && m.y === d.ty)) avisos.push(`Se quitó ${d.sprite} (${d.tx}, ${d.ty}) para llegar a ${nombre}`);
            d.quitado = true;
            const { w, h } = d.info.pie;
            const x0 = d.tx - Math.floor(w / 2), y0 = d.ty - h + 1;
            for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
              const j = idx(x, y);
              ocupa[j] = 0; bloqueo[j] = BLOQUEA_TERRENO[tiles[j]];
            }
          }
          if (tiles[i] === T.AGUA) tiles[i] = T.PUENTE;
          else if (tiles[i] === T.ROCA || tiles[i] === T.MURO) tiles[i] = T.CAMINO;
          bloqueo[i] = 0;
        }
      }
      if (abiertas) marcarComponente(iInicio);
    }
    for (const p of todosLosPuntos) {
      const tx = Util.limitar(Math.floor(p.x / TS), 0, W - 1), ty = Util.limitar(Math.floor(p.y / TS), 0, H - 1);
      // Si el punto cae en algo que bloquea, vale cualquier casilla libre a 1 de distancia
      let i = idx(tx, ty);
      if (bloqueo[i]) {
        for (const [dx, dy] of V8) {
          if (dentro(tx + dx, ty + dy) && !bloqueo[idx(tx + dx, ty + dy)]) { i = idx(tx + dx, ty + dy); break; }
        }
      }
      if (!componente[i]) abrirPaso(i, p.id || `(${p.x}, ${p.y})`);
    }

    /* ---------- 10) Profundidad del agua y distancia al bosque ---------- */
    const profundidad = new Uint8Array(N);
    {
      const cola = new Int32Array(N);
      let fin = 0;
      for (let i = 0; i < N; i++) {
        if (tiles[i] === T.AGUA || tiles[i] === T.PUENTE) profundidad[i] = 255;
        else cola[fin++] = i;
      }
      for (let c = 0; c < fin; c++) {
        const i = cola[c], x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of V8) {
          if (!dentro(x + dx, y + dy)) continue;
          const j = idx(x + dx, y + dy);
          if (profundidad[j] === 255) { profundidad[j] = profundidad[i] + 1; cola[fin++] = j; }
        }
      }
    }
    const distBosque = B.bosque !== undefined
      ? distancias((i) => bioma[i] === B.bosque, ConfigMundo.despertar.alcanceRaices + 1)
      : new Uint8Array(N).fill(255);

    const finales = decorados.filter((d) => !d.quitado);
    for (const a of avisos) console.warn('[Generador]', a);

    return {
      ancho: W, alto: H, tiles, bioma, bloqueo, profundidad, distBosque, componente,
      decorados: finales,
      inicio: { x: inicioT.x * TS + TS / 2, y: inicioT.y * TS + TS / 2 },
      campo,
      avisos,
    };
  }

  return { T, generar };
})();
