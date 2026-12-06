'use strict';
/* =====================================================================
 * panel-inventario.js — Panel del inventario (tecla I): ver, usar,
 * soltar y combinar. La lógica está en inventario.js.
 * ===================================================================== */

const PanelInventario = (() => {
  const $ = (id) => document.getElementById(id);
  let guardar = () => {};

  const el = (etiqueta, clase, texto) => {
    const n = document.createElement(etiqueta);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  };

  const abierto = () => !$('panel-inventario').classList.contains('oculta');

  function boton(texto, accion) {
    const b = el('button', 'boton boton-objeto', texto);
    b.type = 'button';
    b.addEventListener('click', () => {
      const mensaje = accion();
      guardar();
      pintar(mensaje);
      UI.actualizarJuego(Estado.vistaHUD());
    });
    return b;
  }

  function pintar(mensaje = '') {
    const cont = $('inventario-lista');
    cont.innerHTML = '';
    const lista = Inventario.lista();
    $('inventario-resumen').textContent =
      `Monedas: ${Inventario.monedas()} · Objetos: ${lista.length} / ${ConfigMundo.objetos.capacidad}`;
    $('inventario-mensaje').textContent = mensaje || '';
    if (!lista.length) cont.appendChild(el('p', 'diario-vacio', 'No llevas nada encima.'));
    for (const inst of lista) {
      const d = Inventario.def(inst.id);
      const fila = el('div', 'objeto-fila');
      const info = el('div', 'objeto-info');
      info.appendChild(el('strong', '', Mente.capitalizar(d.nombre)));
      const marcas = d.etiquetas.map((e) => DatosObjetos.ETIQUETAS[e] || e).join(', ');
      const usos = inst.usos != null ? ` · usos: ${inst.usos}` : '';
      info.appendChild(el('span', 'objeto-detalle', `${d.descripcion} (${marcas}${usos}${inst.robadoA ? ' · robado' : ''})`));
      const botones = el('div', 'objeto-botones');
      if (Inventario.puedeUsar(inst)) botones.appendChild(boton('Usar', () => Inventario.usar(inst)));
      for (const c of Inventario.combinaciones(inst)) {
        botones.appendChild(boton(`Combinar con ${Inventario.nombre(c.otro.id)}`, () => Inventario.combinar(inst, c.otro)));
      }
      botones.appendChild(boton('Soltar', () => {
        const j = Jugador.posicion();
        Inventario.soltar(inst, j.x + 12, j.y + 4);
        return `Dejas en el suelo: ${d.nombre}.`;
      }));
      fila.append(info, botones);
      cont.appendChild(fila);
    }
  }

  function abrir() {
    pintar();
    $('panel-inventario').classList.remove('oculta');
    $('btn-cerrar-inventario').focus();
  }

  function cerrar() { $('panel-inventario').classList.add('oculta'); }

  function iniciar(callbacks) {
    guardar = callbacks.guardar;
    $('btn-cerrar-inventario').addEventListener('click', cerrar);
  }

  return { iniciar, abrir, cerrar, get abierto() { return abierto(); } };
})();
