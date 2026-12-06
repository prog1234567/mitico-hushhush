'use strict';
/* =====================================================================
 * datos-conocimiento.js — DATOS de los Secretos del Bosque (fase 6C).
 * 8 piezas de conocimiento repartidas por los 5 biomas; algunas se
 * contradicen entre sí para que el jugador decida en qué fiarse.
 * ===================================================================== */

const DatosConocimiento = (() => {

  const PIEZAS = [
    {
      id: 'origenDespertar',
      titulo: 'El miedo que despierta las raíces',
      postura: 'calmar',
      fuente: 'Hakim (Aldea del Oasis)',
      zona: 'desierto',
      contradice: 'ambicionSombra',
      texto: 'Hakim asegura que el Bosque Callado no es hostil por naturaleza: despierta porque percibe el miedo y la violencia creciente entre el Pueblo y el Oasis.',
    },
    {
      id: 'selloAntiguo',
      titulo: 'La piedra del sello antiguo',
      postura: 'sellar',
      fuente: 'Valeria (Santuario de la Montaña)',
      zona: 'montana',
      contradice: 'pergaminoSagrado',
      texto: 'Valeria sostiene que bajo la piedra del observatorio yace un sello antiguo: si se refuerza a tiempo, el bosque volverá a dormirse y dejará de avanzar.',
    },
    {
      id: 'vinculoRaices',
      titulo: 'Las raíces buscan agua',
      postura: 'aliarse',
      fuente: 'Silvana (El Bosque)',
      zona: 'bosque',
      contradice: null,
      texto: 'Silvana ha seguido los brotes nuevos durante meses: las raíces avanzan hacia el este buscando humedad y equilibrio, no para destruir el valle.',
    },
    {
      id: 'pactoOlvidado',
      titulo: 'El pacto de los primeros colonos',
      postura: 'aliarse',
      fuente: 'Hermano Bruno (Templo del Pueblo)',
      zona: 'pueblo',
      contradice: null,
      texto: 'En los archivos del templo consta un pacto antiguo: el Pueblo juró respetar el corazón del bosque a cambio de madera caída y agua limpia.',
    },
    {
      id: 'ambicionSombra',
      titulo: 'Cartas sobre el incendio',
      postura: 'sellar',
      fuente: 'Mercado negro (Las Ruinas)',
      zona: 'ruinas',
      contradice: 'origenDespertar',
      texto: 'Los papeles falsificados de las ruinas apuntan a que el despertar fue provocado por excavaciones y ambición humana, no por miedo ni magia benigna.',
    },
    {
      id: 'vozBosque',
      titulo: 'El latido del Espíritu',
      postura: 'liberar',
      fuente: 'El Espíritu del Bosque (Claro de los susurros)',
      zona: 'bosque',
      contradice: null,
      texto: 'El propio Espíritu confiesa que lleva siglos contenido por viejos juramentos: si se le escucha sin armas, puede guiar la savia en paz.',
    },
    {
      id: 'pergaminoSagrado',
      titulo: 'El rito de la liberación',
      postura: 'liberar',
      fuente: 'Pergamino antiguo',
      zona: 'montana',
      contradice: 'selloAntiguo',
      texto: 'El texto vegetal advierte de que sellar el bosque por la fuerza quebraría la tierra entera; solo liberarlo o pactar con él evitaría el colapso.',
    },
    {
      id: 'profeciaCeniza',
      titulo: 'La profecía de las plumas',
      postura: 'crecer',
      fuente: 'Corvino / Visiones del bosque',
      zona: 'bosque',
      contradice: null,
      texto: 'Si el Pueblo y el Oasis siguen en guerra cuando el bosque despierte del todo, ningún bando podrá reclamar el valle: la savia cubrirá las ruinas de ambos.',
    },
  ];

  const porIndice = new Map(PIEZAS.map((p) => [p.id, p]));
  const porId = (id) => porIndice.get(id) || null;

  return Object.freeze({ PIEZAS, porId });
})();
