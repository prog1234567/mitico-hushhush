'use strict';
/* =====================================================================
 * pintor-terreno.js — Pinta el terreno del mapa grande POR TROZOS.
 *
 * El mapa mide 4096 × 3072 px: pintarlo entero en un lienzo (como en la
 * fase 1) gastaría ~50 MB y varios segundos. Aquí se pinta en trozos de
 * ConfigMundo.render.trozo px (256) solo cuando hacen falta, se guardan
 * en una caché (los más viejos se tiran) y en los fotogramas con tiempo
 * libre se precargan los trozos vecinos a la pantalla.
 *
 * El estilo es el mismo de la fase 1 (bordes deformados con ruido, tramado
 * ordenado, espuma en la orilla, matas y flores), pero cada bioma tiene
 * su paleta (DatosBiomas.BIOMAS[id].paleta) y entre dos biomas los colores
 * se mezclan con tramado en una franja (ConfigMundo.mapa.bandaMezcla).
 *
 * Punto de sustitución: aquí se podría pintar un tileset real por bioma.
 * ===================================================================== */

const PintorTerreno = (() => {
  const TS = 16;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const M = 6;                  // margen (px) que se calcula alrededor de cada trozo
  let T = null;
  let mapa = null;
  let S = 256;
  let paletas = [];             // por índice de bioma, colores en [r, g, b]
  let r1, r2, r3, r4;
  const cache = new Map();      // 'cx,cy' → lienzo (orden de inserción = antigüedad)
  let nivelRaices = 0;          // 0..alcanceRaices: hasta dónde llegan las raíces del bosque
  let brilloBosque = 0;         // 0..1: musgo luminoso dentro del bosque
  const stats = { pintados: 0, msTotal: 0, ultimoMs: 0, peorMs: 0, tirados: 0 };

  function preparar(m) {
    mapa = m;
    T = Generador.T;
    S = ConfigMundo.render.trozo;
    const sem = ConfigMundo.mapa.semilla;
    r1 = Util.crearRuido(sem + 2); r2 = Util.crearRuido(sem + 3);
    r3 = Util.crearRuido(sem + 4); r4 = Util.crearRuido(sem + 5);
    const rgb = (l) => l.map(Util.hexARgb);
    paletas = DatosBiomas.ORDEN.map((id) => {
      const p = DatosBiomas.BIOMAS[id].paleta;
      return {
        suelo: rgb(p.suelo), camino: rgb(p.camino), bordeCamino: Util.hexARgb(p.bordeCamino),
        arena: rgb(p.arena), agua: rgb(p.agua), espuma: Util.hexARgb(p.espuma), orilla: Util.hexARgb(p.orilla),
        roca: rgb(p.roca), muro: rgb(p.muro), empedrado: rgb(p.empedrado), junta: Util.hexARgb(p.junta),
        hielo: rgb(p.hielo), campo: rgb(p.campo), mata: p.mata, detalle: p.detalle,
      };
    });
    cache.clear();
  }

  /* =================================================================
   * PINTAR UN TROZO
   * ================================================================= */
  function pintarTrozo(cx, cy) {
    const t0 = performance.now();
    const W = mapa.ancho, H = mapa.alto;
    const ox = cx * S, oy = cy * S;
    const LW = S + 2 * M;                       // lado con margen
    const tiles = mapa.tiles, prof = mapa.profundidad;
    const tipoT = (tx, ty) => tiles[Util.limitar(ty, 0, H - 1) * W + Util.limitar(tx, 0, W - 1)];

    // 1) Tipo por píxel (con margen), bordes deformados por ruido
    const tipoPx = new Uint8Array(LW * LW);
    for (let ly = 0; ly < LW; ly++) {
      const py = oy + ly - M;
      for (let lx = 0; lx < LW; lx++) {
        const px = ox + lx - M;
        const real = tipoT(px >> 4, py >> 4);
        let t;
        if (real === T.PUENTE) t = T.AGUA;   // bajo el puente hay agua; las tablas van después
        else if (real === T.MURO || real === T.EMPEDRADO || real === T.CAMPO) t = real;
        else {
          const wx = px + (r1(px * 0.09, py * 0.09) - 0.5) * 10;
          const wy = py + (r1(px * 0.09 + 57.3, py * 0.09 + 21.9) - 0.5) * 10;
          t = tipoT(Math.floor(wx / TS), Math.floor(wy / TS));
          if (t === T.PUENTE || t === T.MURO || t === T.EMPEDRADO || t === T.CAMPO) t = real;
        }
        tipoPx[ly * LW + lx] = t;
      }
    }
    const tp = (lx, ly) => tipoPx[(ly + M) * LW + lx + M];   // lx, ly relativos al trozo

    // 2) Bioma por píxel: rejilla de 4 px con el reparto continuo + tramado
    const RL = S / 4 + 1;
    const latA = new Uint8Array(RL * RL), latB = new Uint8Array(RL * RL), latD = new Float32Array(RL * RL);
    const o = { a: 0, b: 0, d: 0 };
    for (let j = 0; j < RL; j++) for (let i = 0; i < RL; i++) {
      mapa.campo((ox + i * 4 + 2) / TS, (oy + j * 4 + 2) / TS, o);
      const k = j * RL + i;
      latA[k] = o.a; latB[k] = o.b; latD[k] = o.d;
    }
    const banda = ConfigMundo.mapa.bandaMezcla;

    const profundidadSuave = (px, py) => {
      const fx = px / TS - 0.5, fy = py / TS - 0.5;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const ax = fx - x0, ay = fy - y0;
      const p = (x, y) => Math.min(5, prof[Util.limitar(y, 0, H - 1) * W + Util.limitar(x, 0, W - 1)]);
      return Util.lerp(Util.lerp(p(x0, y0), p(x0 + 1, y0), ax), Util.lerp(p(x0, y0 + 1), p(x0 + 1, y0 + 1), ax), ay);
    };
    const elegir = (lista, v) => lista[Util.limitar(Math.floor(v * lista.length), 0, lista.length - 1)];
    const esTierra = (lx, ly) => { const t = tp(lx, ly); return t !== T.AGUA; };
    const esSuelo = (t) => t === T.HIERBA || t === T.ARENA || t === T.CAMPO;
    const alto = (t) => t === T.ROCA || t === T.MURO;

    const lz = Util.crearLienzo(S, S);
    const g = lz.getContext('2d');
    const img = g.createImageData(S, S);
    const d = img.data;

    for (let ly = 0; ly < S; ly++) {
      const py = oy + ly;
      for (let lx = 0; lx < S; lx++) {
        const px = ox + lx;
        const t = tp(lx, ly);
        const by = BAYER[((py & 3) << 2) | (px & 3)] / 16;
        const b = by - 0.5;
        // Bioma de este píxel (mezcla con tramado cerca de la frontera)
        const k = (ly >> 2) * RL + (lx >> 2);
        const dd = latD[k];
        const bi = (dd < banda && by < 0.5 * (1 - dd / banda)) ? latB[k] : latA[k];
        const P = paletas[bi];
        const bioId = DatosBiomas.ORDEN[bi];
        let c, oscurecer = 1;

        if (t === T.HIERBA) {
          if (bioId === 'desierto') {
            // Dunas: ondas largas deformadas
            const onda = Math.sin((px * 0.55 + py) * 0.05 + r2(px * 0.01, py * 0.01) * 9);
            c = elegir(P.suelo, 0.5 + onda * 0.32 + (r3(px * 0.07, py * 0.07) - 0.5) * 0.3 + b * 0.2);
          } else {
            const n = r2(px * 0.015, py * 0.015) * 0.6 + r3(px * 0.07, py * 0.07) * 0.4;
            c = elegir(P.suelo, (n - 0.2) / 0.6 + b * 0.22);
          }
        } else if (t === T.CAMINO) {
          c = elegir(P.camino, (r3(px * 0.12, py * 0.12) - 0.15) / 0.7 + b * 0.3);
          if (esSuelo(tp(lx + 1, ly)) || esSuelo(tp(lx - 1, ly)) || esSuelo(tp(lx, ly + 1)) || esSuelo(tp(lx, ly - 1))) c = P.bordeCamino;
        } else if (t === T.ARENA) {
          c = elegir(P.arena, r3(px * 0.1 + 9, py * 0.1) + b * 0.3);
        } else if (t === T.AGUA) {
          const pr = profundidadSuave(px, py);
          c = elegir(P.agua, (pr - 0.6) / 3.2 + r2(px * 0.05 + 77, py * 0.05) * 0.25 - 0.1 + b * 0.18);
          if (esTierra(lx + 1, ly) || esTierra(lx - 1, ly) || esTierra(lx, ly + 1) || esTierra(lx, ly - 1)) c = P.espuma;
          else if (b > -0.2 && (esTierra(lx + 2, ly) || esTierra(lx - 2, ly) || esTierra(lx, ly + 2) || esTierra(lx, ly - 2))) c = P.orilla;
        } else if (t === T.EMPEDRADO) {
          const fila = py >> 2, desp = (fila & 1) * 3;
          if ((py & 3) === 0 || (px + desp) % 6 === 0) c = P.junta;
          else {
            c = P.empedrado[Math.floor(Util.hash2((px + desp) / 6 | 0, fila) * P.empedrado.length)];
            if ((py & 3) === 1 && (px + desp) % 6 === 1) c = P.empedrado[P.empedrado.length - 1];
          }
        } else if (t === T.ROCA) {
          const n = r3(px * 0.09 + 13, py * 0.09) * 0.7 + r2(px * 0.03, py * 0.03) * 0.3;
          c = elegir(P.roca, n * 1.1 - 0.05 + b * 0.25);
          // Cara del risco (abajo) y canto iluminado (arriba)
          let cara = 0;
          for (let s = 1; s <= 5; s++) if (!alto(tp(lx, ly + s))) { cara = s; break; }
          if (cara) {
            c = P.roca[(px % 4 === 0 || cara === 1) ? 0 : 1];
          } else if (!alto(tp(lx, ly - 1)) || !alto(tp(lx, ly - 2))) {
            c = bioId === 'montana' ? [244, 248, 251] : P.roca[P.roca.length - 1];
          } else if (bioId === 'montana' && r4(px * 0.15, py * 0.15) > 0.62) {
            c = [226, 236, 244];   // nieve sobre la roca
          }
        } else if (t === T.HIELO) {
          const n = r3(px * 0.05 + 5, py * 0.05 + 5);
          c = elegir(P.hielo, n + b * 0.25);
          const grieta = Math.abs(r4(px * 0.09, py * 0.09) - 0.5);
          if (grieta < 0.012) c = P.agua[2];
          else if ((px + py * 2) % 29 < 2 && r2(px * 0.04, py * 0.04) > 0.55) c = [246, 252, 255];
          if (esSuelo(tp(lx + 1, ly)) || esSuelo(tp(lx - 1, ly)) || esSuelo(tp(lx, ly + 1)) || esSuelo(tp(lx, ly - 1))) c = P.hielo[0];
        } else if (t === T.CAMPO) {
          const surco = (py & 3) < 2;
          c = surco ? P.campo[(px >> 2) & 1] : P.campo[2 + (r3(px * 0.2, py * 0.2) > 0.5 ? 1 : 0)];
          if ((py & 3) === 2 && Util.hash2(px >> 1, py) > 0.7) c = P.campo[3];
        } else if (t === T.MURO) {
          const arriba = !alto(tp(lx, ly - 1)) || !alto(tp(lx, ly - 2)) || !alto(tp(lx, ly - 3));
          if (arriba) c = P.muro[3];
          else {
            const fila = py >> 2, desp = (fila & 1) * 4;
            if ((py & 3) === 3 || (px + desp) % 8 === 0) c = P.muro[0];
            else c = P.muro[Util.hash2((px + desp) >> 3, fila) > 0.5 ? 1 : 2];
          }
          if (!alto(tp(lx, ly + 1))) c = P.muro[0];
        } else {
          c = P.suelo[2];
        }

        // Sombra que proyectan rocas y muros sobre el suelo de debajo
        if (!alto(t) && (alto(tp(lx, ly - 1)) || alto(tp(lx, ly - 2)) || (b > 0 && alto(tp(lx, ly - 3))))) oscurecer = 0.7;

        const q = (ly * S + lx) * 4;
        d[q] = c[0] * oscurecer; d[q + 1] = c[1] * oscurecer; d[q + 2] = c[2] * oscurecer; d[q + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);

    // 3) Detalles por casilla (con 1 casilla de margen: lo que sobresale se ve igual en los dos trozos)
    const p = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x - ox, y - oy, w, h); };
    const tipoP = (x, y) => {
      const lx = x - ox, ly = y - oy;
      if (lx < -M || ly < -M || lx >= S + M || ly >= S + M) return -1;
      return tp(lx, ly);
    };
    const tx0 = Math.max(0, (ox >> 4) - 1), ty0 = Math.max(0, (oy >> 4) - 1);
    const tx1 = Math.min(W - 1, ((ox + S) >> 4)), ty1 = Math.min(H - 1, ((oy + S) >> 4));
    const alcance = nivelRaices;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * W + tx;
        const rng = Util.crearRNG((Math.imul(tx, 73856093) ^ Math.imul(ty, 19349663)) >>> 0);
        detallesCasilla(p, tipoP, rng, tiles[i], DatosBiomas.ORDEN[mapa.bioma[i]], tx * TS, ty * TS, prof[i], tx, ty);
        // Raíces del bosque que despierta
        const db = mapa.distBosque[i];
        if (alcance > 0 && db > 0 && db <= alcance) raices(p, tipoP, rng, tiles[i], tx * TS, ty * TS, 1 - (db - 1) / alcance);
        else if (brilloBosque > 0 && db === 0) musgoLuminoso(p, tipoP, rng, tiles[i], tx * TS, ty * TS);
      }
    }
    // 4) Puentes
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (tiles[ty * W + tx] === T.PUENTE) puente(p, tx, ty, tipoT);
    }

    const ms = performance.now() - t0;
    stats.pintados++; stats.msTotal += ms; stats.ultimoMs = ms;
    if (ms > stats.peorMs) stats.peorMs = ms;
    return lz;
  }

  const FLORES = ['#f4e27a', '#f29bb8', '#f7f4ec', '#b7a4ee', '#ef8a5e'];

  function detallesCasilla(p, tipoP, rng, t, bio, ox, oy, prof, tx, ty) {
    const azar = (n) => Math.floor(rng() * n);
    const P = DatosBiomas.BIOMAS[bio].paleta;
    if (t === T.HIERBA) {
      if (bio === 'desierto') {
        if (rng() < 0.18) { const x = ox + azar(14), y = oy + azar(14); if (tipoP(x, y) === T.HIERBA) { p(x, y, 2, 1, P.detalle[0]); p(x, y - 1, 1, 1, P.detalle[1]); } }
        if (rng() < 0.05) {
          const x = ox + 3 + azar(9), y = oy + 4 + azar(8);
          if (tipoP(x, y) === T.HIERBA) { p(x, y, 1, 2, P.mata[0]); p(x + 2, y - 1, 1, 3, P.mata[1]); p(x + 1, y - 2, 1, 1, P.mata[2]); }
        }
        if (rng() < 0.006) { const x = ox + 4 + azar(6), y = oy + 6 + azar(6); p(x, y, 4, 3, '#efe4c8'); p(x + 1, y + 1, 1, 1, '#3a2e24'); p(x + 3, y + 1, 1, 1, '#3a2e24'); }
        return;
      }
      if (bio === 'montana') {
        for (let k = 0; k < 2; k++) if (rng() < 0.35) { const x = ox + azar(16), y = oy + azar(16); if (tipoP(x, y) === T.HIERBA) p(x, y, 1, 1, '#ffffff'); }
        if (rng() < 0.05) { const x = ox + 3 + azar(9), y = oy + 3 + azar(9); if (tipoP(x, y) === T.HIERBA) { p(x, y, 3, 2, '#6f7b8c'); p(x, y, 3, 1, '#f4f8fb'); p(x, y + 2, 4, 1, 'rgba(60,80,110,0.25)'); } }
        if (rng() < 0.04) { const x = ox + 2 + azar(12), y = oy + 3 + azar(11); if (tipoP(x, y) === T.HIERBA) { p(x, y, 1, 2, P.mata[0]); p(x + 2, y, 1, 2, P.mata[1]); p(x + 1, y - 1, 1, 1, P.mata[2]); } }
        return;
      }
      const matas = bio === 'ruinas' ? azar(2) : azar(3);
      for (let k = 0; k < matas; k++) {
        const x = ox + 1 + azar(13), y = oy + 2 + azar(12);
        if (tipoP(x, y) !== T.HIERBA || tipoP(x + 2, y) !== T.HIERBA) continue;
        p(x, y, 1, 2, P.mata[0]); p(x + 2, y, 1, 2, P.mata[0]);
        p(x + 1, y - 1, 1, 3, P.mata[1]); p(x + 1, y - 1, 1, 1, P.mata[2]);
      }
      const probFlor = bio === 'pueblo' ? 0.1 : bio === 'bosque' ? 0.07 : 0.015;
      if (rng() < probFlor) {
        const col = FLORES[azar(FLORES.length)];
        const n = 1 + azar(3);
        for (let k = 0; k < n; k++) {
          const x = ox + 2 + azar(12), y = oy + 2 + azar(12);
          if (tipoP(x, y) !== T.HIERBA) continue;
          p(x, y + 1, 1, 1, '#2f5e2b');
          p(x - 1, y, 1, 1, col); p(x + 1, y, 1, 1, col); p(x, y - 1, 1, 1, col);
          p(x, y, 1, 1, '#fff6c2');
        }
      }
      if (bio === 'bosque' && rng() < 0.012) {   // setas
        const x = ox + 4 + azar(8), y = oy + 5 + azar(8);
        if (tipoP(x, y) === T.HIERBA) { p(x, y, 1, 2, '#efe6d0'); p(x - 1, y - 1, 3, 1, '#c9453a'); p(x, y - 1, 1, 1, '#f7f0e6'); }
      }
      if (bio === 'ruinas') {
        if (rng() < 0.08) {   // losas rotas entre la hierba
          const x = ox + 2 + azar(8), y = oy + 3 + azar(8);
          if (tipoP(x, y) === T.HIERBA) { p(x, y, 5, 3, '#6b6860'); p(x, y, 5, 1, '#8f8a80'); p(x + 2, y + 1, 1, 2, '#45423c'); }
        }
        if (rng() < 0.05) { const x = ox + azar(14), y = oy + azar(14); if (tipoP(x, y) === T.HIERBA) { p(x, y, 2, 1, '#55524c'); p(x + 1, y + 1, 1, 1, '#55524c'); } }
        return;
      }
      if (rng() < 0.025) {
        const x = ox + 3 + azar(9), y = oy + 3 + azar(9);
        if (tipoP(x, y) === T.HIERBA) { p(x, y + 2, 4, 1, 'rgba(0,0,0,0.2)'); p(x, y, 3, 2, '#7d827c'); p(x, y, 2, 1, '#a9aea6'); }
      }
    } else if (t === T.CAMINO) {
      for (let k = 0; k < 3; k++) {
        if (rng() < 0.4) continue;
        const x = ox + azar(16), y = oy + azar(16);
        if (tipoP(x, y) === T.CAMINO) p(x, y, 1, 1, rng() < 0.5 ? P.detalle[0] : P.detalle[1]);
      }
      if (bio === 'montana' && rng() < 0.3) {   // huellas en la nieve del camino
        const x = ox + 3 + azar(8), y = oy + 3 + azar(8);
        if (tipoP(x, y) === T.CAMINO) { p(x, y, 1, 2, '#6f7882'); p(x + 3, y + 3, 1, 2, '#6f7882'); }
      }
    } else if (t === T.ARENA) {
      for (let k = 0; k < 2; k++) {
        const x = ox + azar(16), y = oy + azar(16);
        if (tipoP(x, y) === T.ARENA) p(x, y, 1, 1, rng() < 0.5 ? P.detalle[0] : P.detalle[1]);
      }
    } else if (t === T.EMPEDRADO && bio === 'ruinas') {
      if (rng() < 0.3) {   // grietas y musgo entre las losas
        const x = ox + azar(12), y = oy + azar(12);
        p(x, y, 1, 1, '#2f2d29'); p(x + 1, y + 1, 1, 1, '#2f2d29'); p(x + 1, y + 2, 1, 1, '#2f2d29'); p(x + 2, y + 3, 1, 1, '#2f2d29');
        if (rng() < 0.5) p(x + 3, y, 2, 1, '#5f7a46');
      }
    } else if (t === T.AGUA && prof >= 2 && (bio === 'bosque' || bio === 'pueblo') && rng() < 0.06) {
      const x = ox + 4 + azar(8), y = oy + 4 + azar(8);
      p(x - 2, y - 1, 5, 3, '#3f7f3a'); p(x - 1, y - 2, 3, 1, '#3f7f3a'); p(x - 1, y + 2, 3, 1, '#2f6a2e');
      p(x - 1, y - 1, 2, 1, '#5d9e4c'); p(x + 1, y - 2, 1, 2, '#2b6a8c');
      if (rng() < 0.4) { p(x, y, 2, 1, '#f3b6c8'); p(x, y - 1, 1, 1, '#fde1ea'); }
    } else if (t === T.AGUA && bio === 'desierto' && prof >= 2 && rng() < 0.08) {
      const x = ox + 3 + azar(10), y = oy + 3 + azar(10);
      p(x, y, 1, 4, '#4f8a3c'); p(x + 2, y + 1, 1, 3, '#5f9a48'); p(x, y, 1, 1, '#8a6a40');   // juncos
    }
  }

  /** Raíces y enredaderas del bosque que avanzan sobre los biomas vecinos. */
  function raices(p, tipoP, rng, t, ox, oy, fuerza) {
    if (t !== T.HIERBA && t !== T.ARENA && t !== T.CAMINO && t !== T.EMPEDRADO) return;
    if (rng() > 0.25 + fuerza * 0.6) return;
    let x = ox + Math.floor(rng() * 12) + 2, y = oy + Math.floor(rng() * 12) + 2;
    const largo = 5 + Math.floor(rng() * 8 * (0.5 + fuerza));
    let dx = rng() < 0.5 ? 1 : -1;
    for (let k = 0; k < largo; k++) {
      if (tipoP(x, y) < 0 || tipoP(x, y) === T.AGUA) break;
      p(x, y, 1, 1, '#4a3120');
      p(x, y - 1, 1, 1, '#6b4a2f');
      if (rng() < 0.25) y += rng() < 0.5 ? 1 : -1; else x += dx;
      if (rng() < 0.12) dx = -dx;
      if (rng() < 0.15) p(x, y - 2, 1, 1, '#5d9e4c');
    }
    if (fuerza > 0.5 && rng() < 0.25) {   // seta que brilla débilmente
      const sx = ox + 3 + Math.floor(rng() * 10), sy = oy + 4 + Math.floor(rng() * 9);
      p(sx, sy, 1, 2, '#d8f0e8'); p(sx - 1, sy - 1, 3, 1, '#6fe0d0'); p(sx, sy - 1, 1, 1, '#c8fff4');
    }
  }

  /** Motas de musgo luminoso dentro del bosque (más cuanto más despierto). */
  function musgoLuminoso(p, tipoP, rng, t, ox, oy) {
    if (t !== T.HIERBA || rng() > brilloBosque * 0.35) return;
    const x = ox + 2 + Math.floor(rng() * 12), y = oy + 2 + Math.floor(rng() * 12);
    if (tipoP(x, y) !== T.HIERBA) return;
    p(x, y, 2, 1, '#7fe8c8'); p(x + 1, y - 1, 1, 1, '#c8fff0');
  }

  function puente(p, tx, ty, tipoT) {
    const ox = tx * TS, oy = ty * TS;
    const horizontal = tipoT(tx - 1, ty) !== T.AGUA || tipoT(tx + 1, ty) !== T.AGUA;   // se cruza de lado a lado
    if (horizontal) {
      for (let k = 0; k < TS; k += 4) {
        p(ox + k, oy, 3, TS, k % 8 === 0 ? '#9c6c40' : '#8e6139');
        p(ox + k, oy, 3, 1, '#b8885a');
        p(ox + k + 3, oy, 1, TS, '#5b3a22');
        p(ox + k + 1, oy + 2 + ((tx + k) % 3) * 4, 1, 1, '#4a2f1b');
      }
      if (tipoT(tx, ty - 1) !== T.PUENTE) {
        p(ox, oy - 2, TS, 3, '#5a3a22'); p(ox, oy - 2, TS, 1, '#8a5c36');
        p(ox + 3, oy - 6, 2, 5, '#4a2f1b'); p(ox + 3, oy - 6, 2, 1, '#8a5c36');
        p(ox + 11, oy - 6, 2, 5, '#4a2f1b'); p(ox + 11, oy - 6, 2, 1, '#8a5c36');
      }
      if (tipoT(tx, ty + 1) !== T.PUENTE) {
        p(ox, oy + TS, TS, 3, 'rgba(10,30,45,0.35)');
        p(ox, oy + TS - 3, TS, 3, '#5a3a22'); p(ox, oy + TS - 3, TS, 1, '#8a5c36');
      }
    } else {
      for (let k = 0; k < TS; k += 4) {
        p(ox, oy + k, TS, 3, k % 8 === 0 ? '#9c6c40' : '#8e6139');
        p(ox, oy + k, TS, 1, '#b8885a');
        p(ox, oy + k + 3, TS, 1, '#5b3a22');
      }
      if (tipoT(tx - 1, ty) !== T.PUENTE) { p(ox - 1, oy, 3, TS, '#5a3a22'); p(ox - 1, oy, 1, TS, '#8a5c36'); }
      if (tipoT(tx + 1, ty) !== T.PUENTE) { p(ox + TS - 2, oy, 3, TS, '#5a3a22'); p(ox + TS + 1, oy, 2, TS, 'rgba(10,30,45,0.35)'); }
    }
  }

  /* =================================================================
   * CACHÉ Y DIBUJO
   * ================================================================= */
  function obtener(cx, cy) {
    const clave = cx + ',' + cy;
    let lz = cache.get(clave);
    if (lz) { cache.delete(clave); cache.set(clave, lz); return lz; }
    lz = pintarTrozo(cx, cy);
    cache.set(clave, lz);
    const max = ConfigMundo.render.maxTrozos;
    while (cache.size > max) {
      cache.delete(cache.keys().next().value);
      stats.tirados++;
    }
    return lz;
  }

  /**
   * Dibuja el terreno visible y, si sobra tiempo en el fotograma,
   * precarga algún trozo vecino.
   * @param {number} inicioFotograma performance.now() al empezar el fotograma
   */
  function dibujar(g, camX, camY, ancho, alto, inicioFotograma) {
    const R = ConfigMundo.render;
    const maxX = Math.ceil(mapa.ancho * TS / S) - 1, maxY = Math.ceil(mapa.alto * TS / S) - 1;
    const cx0 = Math.max(0, Math.floor(camX / S)), cy0 = Math.max(0, Math.floor(camY / S));
    const cx1 = Math.min(maxX, Math.floor((camX + ancho - 1) / S)), cy1 = Math.min(maxY, Math.floor((camY + alto - 1) / S));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      g.drawImage(obtener(cx, cy), cx * S - camX, cy * S - camY);
    }
    // Precarga alrededor (los más cercanos primero)
    let quedan = R.precargaPorFotograma;
    const m = R.margenPrecarga;
    for (let anillo = 1; anillo <= m && quedan > 0; anillo++) {
      for (let cy = cy0 - anillo; cy <= cy1 + anillo && quedan > 0; cy++) {
        for (let cx = cx0 - anillo; cx <= cx1 + anillo && quedan > 0; cx++) {
          if (cx < 0 || cy < 0 || cx > maxX || cy > maxY) continue;
          if (cache.has(cx + ',' + cy)) continue;
          if (performance.now() - inicioFotograma > R.msPrecarga) return;
          obtener(cx, cy);
          quedan--;
        }
      }
    }
  }

  /**
   * Cambia cuánto ha despertado el bosque. Si cambia, se repinta el terreno
   * (las raíces y el musgo están pintados en los trozos).
   */
  function fijarDespertar(alcance, brillo) {
    const b = Math.round(brillo * 4) / 4;
    if (alcance === nivelRaices && b === brilloBosque) return false;
    nivelRaices = alcance;
    brilloBosque = b;
    cache.clear();
    return true;
  }

  function vaciar() { cache.clear(); }

  function estadisticas() {
    return {
      enCache: cache.size, pintados: stats.pintados, tirados: stats.tirados,
      msMedia: stats.pintados ? +(stats.msTotal / stats.pintados).toFixed(2) : 0,
      msUltimo: +stats.ultimoMs.toFixed(2), msPeor: +stats.peorMs.toFixed(2),
      raices: nivelRaices, brillo: brilloBosque,
    };
  }

  return { preparar, dibujar, obtener, fijarDespertar, vaciar, estadisticas };
})();
