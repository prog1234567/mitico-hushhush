'use strict';
/* =====================================================================
 * datos-refugios.js — DATOS de los sitios donde dormir y de las amenazas
 * de la noche a la intemperie (fase de correcciones).
 *
 * Aquí SOLO hay datos. La lógica está en refugio.js (dormir, riesgo,
 * avisos de la noche) y en engine.js (los eventos "nocturno" solo salen
 * de noche fuera de un refugio). Ajustes: ConfigMundo.refugio.
 *
 * ---------------------------------------------------------------------
 * REFUGIO
 * {
 *   id: 'hotel',
 *   nombre: 'Tu habitación del Hotel del Cruce',   // en el menú y el diario
 *   edificio: 'hotel',          // edificio (DatosPueblos.EDIFICIOS) donde está;
 *                               //   'amigo' = la casa de alguien que te da cobijo
 *   zona: 'pueblo',
 *   coste: 4 | 'hotel',         // monedas por noche ('hotel' = el precio del Hotel, hotel.js)
 *   seguridad: 0.95,            // 0-1: cuánto te protege de la noche (1 = nada te pasa)
 *   cura: true,                 // dormir aquí cura las heridas
 *   requiere: {                 // todo opcional
 *     encargado: true,          //   alguien del edificio debe estar para cobrarte o abrirte
 *     bando: 'aldea',           //   no te aceptan si ese bando te tiene por enemigo
 *     noBuscado: 'pueblo',      //   no te aceptan si te buscan en esa zona
 *   },
 *   riesgos: [                  // lo excepcional que puede pasar aunque duermas a cubierto
 *     { tipo: 'buscado', prob: 0.35 },         // si te buscan, vienen a por ti
 *     { tipo: 'robo', prob: 0.08, monedas: [1, 3] },   // te aligeran la bolsa
 *     { tipo: 'cofre' },                       // tu cofre del hotel (hotel.js) si lo descuidas
 *   ],
 *   texto: 'Lo que se cuenta al dormir',
 * }
 *
 * CÓMO AÑADIR UN REFUGIO NUEVO
 *   1. Añade aquí su ficha (copia una).
 *   2. Si está en un edificio, pon refugio: '<id>' en su ficha de
 *      DatosPueblos.EDIFICIOS y añade 'dormir' a su "menu".
 *   No hay que tocar código: el botón «Dormir hasta el amanecer», el mapa
 *   y la depuración lo encuentran solos.
 *
 * ---------------------------------------------------------------------
 * EVENTOS_NOCHE: mismo formato que events.js, con nocturno: true. Solo
 * salen de noche cuando estás a la intemperie (o en un camino), y nunca
 * en otro momento. Se añaden a Contenido.EVENTOS al cargar.
 * ===================================================================== */

const DatosRefugios = (() => {

  const REFUGIOS = {
    hotel: {
      nombre: 'Tu habitación del Hotel del Cruce', edificio: 'hotel', zona: 'pueblo',
      coste: 'hotel', seguridad: 0.95, cura: true,
      requiere: { encargado: true, noBuscado: 'pueblo' },
      riesgos: [{ tipo: 'buscado', prob: 0.35 }, { tipo: 'cofre' }],
      texto: 'Cierras la puerta con llave, apagas la vela y el colchón de lana te traga entero.',
    },
    establo: {
      nombre: 'Un montón de heno en el establo de Robledo', edificio: 'establo', zona: 'pueblo',
      coste: 0, seguridad: 0.6, cura: false,
      riesgos: [{ tipo: 'buscado', prob: 0.5 }, { tipo: 'robo', prob: 0.12, monedas: [1, 3] }],
      texto: 'Las mulas resoplan, el heno pica, pero al menos hay un techo.',
    },
    posadaOasis: {
      nombre: 'Una estera en la Posada de las Caravanas', edificio: 'posadaOasis', zona: 'desierto',
      coste: 3, seguridad: 0.85, cura: true,
      requiere: { encargado: true, bando: 'aldea', noBuscado: 'desierto' },
      riesgos: [{ tipo: 'buscado', prob: 0.3 }, { tipo: 'robo', prob: 0.06, monedas: [1, 2] }],
      texto: 'Te dan té con menta y una estera junto a otros viajeros. El desierto se queda al otro lado de los muros.',
    },
    refugioMontana: {
      nombre: 'Un catre en el refugio de la montaña', edificio: 'refugioMontana', zona: 'montana',
      coste: 1, seguridad: 0.8, cura: true,
      riesgos: [{ tipo: 'robo', prob: 0.1, monedas: [1, 3] }],
      texto: 'El fuego crepita toda la noche. Alguien ronca. Fuera, la ventisca golpea las contraventanas.',
    },
    amigo: {
      nombre: 'La casa de alguien que te da cobijo', edificio: 'amigo', zona: null,
      coste: 0, seguridad: 0.9, cura: true,
      riesgos: [{ tipo: 'buscado', prob: 0.2 }],
      texto: 'Te dejan una manta junto al hogar. Por una noche, no estás solo.',
    },
    escondido: {
      nombre: 'Escondido en una casa ajena', edificio: 'escondido', zona: null,
      coste: 0, seguridad: 0.55, cura: false,
      riesgos: [{ tipo: 'descubierto', prob: 0.25 }],
      texto: 'Duermes a ratos, encogido detrás de unos sacos, atento a cada crujido.',
    },
  };

  const EVENTOS_NOCHE = [
    {
      id: 'nocheBandidos', titulo: 'Bandidos en la oscuridad', tipo: 'amenaza', nocturno: true,
      texto: 'Te despierta un crujido. Tres sombras con pañuelos en la cara rodean tu sitio. «Quieto. Solo queremos lo que llevas».',
      probabilidadBase: 0.55,
      pesoPorContexto: [
        { si: { zonas: ['ruinas'] }, multiplicar: 1.8 },
        { si: { zonas: ['desierto', 'bosque'] }, multiplicar: 1.2 },
        { si: { zonas: ['pueblo'] }, multiplicar: 0.5 },
        { porDia: 0.01 },
      ],
      opciones: [
        {
          texto: 'Plantarles cara',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'luchar', base: 0.35, stats: { valentia: 0.012 }, flags: { herido: -0.2 },
            exito: { resultado: 'Te levantas de un salto y el primero recibe un golpe que no esperaba. Los otros dos se esfuman.', efectos: { stats: { valentia: 4, fama: 2 }, tiempo: 0 } },
            fallo: { resultado: 'Son demasiados. Te tiran al suelo y te vacían los bolsillos.', efectos: { flags: { herido: true }, sumarFlags: { monedas: -5 }, tiempo: 0 } },
          },
        },
        {
          texto: 'Escabullirte en la oscuridad',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'huir', base: 0.5, flags: { herido: -0.2 },
            exito: { resultado: 'Ruedas hacia unos matorrales y contienes la respiración. Al rato se cansan de buscarte.', efectos: { tiempo: 0 } },
            fallo: { resultado: 'Tropiezas con una raíz. Te alcanzan y se llevan lo que quieren.', efectos: { sumarFlags: { monedas: -3 }, tiempo: 0 } },
          },
        },
        {
          texto: 'Entregarles la bolsa (3 monedas)',
          requisitos: { flags: { monedas: { min: 3 } } },
          efectos: { sumarFlags: { monedas: -3 }, stats: { valentia: -2 }, tiempo: 0 },
          resultado: 'Cuentan las monedas a la luz de la luna y se marchan riendo.',
        },
      ],
    },
    {
      id: 'nocheLobos', titulo: 'Ojos en la oscuridad', tipo: 'amenaza', nocturno: true,
      texto: 'Entre los árboles brillan pares de ojos. Un gruñido grave, luego otro. Algo hambriento te ha olido.',
      probabilidadBase: 0.45,
      condiciones: { zonas: ['bosque', 'montana', 'ruinas'] },
      pesoPorContexto: [{ si: { zonas: ['montana'] }, multiplicar: 1.4 }],
      opciones: [
        {
          texto: 'Espantarlos con fuego',
          requisitos: { objetos: ['fuego'] },
          motivo: 'Necesitas algo que dé fuego',
          efectos: { gastarObjeto: 'fuego', stats: { valentia: 2 }, tiempo: 0 },
          resultado: 'Agitas la llama y los ojos retroceden uno a uno. Pasas el resto de la noche con el fuego encendido.',
        },
        {
          texto: 'Trepar a un árbol y esperar',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'huir', base: 0.6, flags: { herido: -0.25 },
            exito: { resultado: 'Pasas la noche abrazado a una rama, helado pero entero.', efectos: { tiempo: 0 } },
            fallo: { resultado: 'Una dentellada te alcanza la pierna antes de que subas.', efectos: { flags: { herido: true }, tiempo: 0 } },
          },
        },
        {
          texto: 'Quedarte muy quieto',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'sigilo', base: 0.45, stats: { afinidadBosque: 0.01 },
            exito: { resultado: 'Te olfatean, dudan… y se van detrás de otra presa.', efectos: { stats: { afinidadBosque: 2 }, tiempo: 0 } },
            fallo: { resultado: 'No se lo creen. Te defiendes como puedes y sales herido.', efectos: { flags: { herido: true }, tiempo: 0 } },
          },
        },
      ],
    },
    {
      id: 'nocheRaterillo', titulo: 'Unas manos en tu bolsa', tipo: 'amenaza', nocturno: true,
      texto: 'Medio dormido, notas un tirón suave en tu bolsa. Alguien muy ligero está hurgando en tus cosas.',
      probabilidadBase: 0.45,
      pesoPorContexto: [{ si: { zonas: ['pueblo', 'ruinas'] }, multiplicar: 1.5 }],
      opciones: [
        {
          texto: 'Agarrarle la muñeca',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'reflejos', base: 0.5, stats: { valentia: 0.008 },
            exito: { resultado: 'Lo atrapas. Es un muchacho flaco que suelta todo y sale corriendo.', efectos: { stats: { fama: 1 }, tiempo: 0 } },
            fallo: { resultado: 'Se te escurre como una anguila. Falta dinero.', efectos: { sumarFlags: { monedas: -3 }, tiempo: 0 } },
          },
        },
        {
          texto: 'Seguir haciéndote el dormido',
          efectos: { sumarFlags: { monedas: -2 }, tiempo: 0 },
          resultado: 'Te quedas quieto. Se lleva un par de monedas y desaparece. Al menos no ha habido golpes.',
        },
      ],
    },
    {
      id: 'nocheCazarrecompensas', titulo: 'Te han encontrado', tipo: 'amenaza', nocturno: true,
      texto: 'Una antorcha se acerca. «Ahí está. El de la recompensa». Dos cazadores con cuerdas y porras.',
      probabilidadBase: 0.9,
      condiciones: { reputacion: ['buscado'] },
      opciones: [
        {
          texto: 'Luchar',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'luchar', base: 0.35, stats: { valentia: 0.012 }, flags: { herido: -0.25 },
            exito: { resultado: 'Les das tanto trabajo que deciden que la recompensa no vale tanto.', efectos: { stats: { valentia: 3 }, tiempo: 0 } },
            fallo: { resultado: 'Te reducen y te dejan atado a un árbol. Cuando por fin te sueltas, te duele todo.', efectos: { flags: { herido: true }, sumarFlags: { monedas: -4 }, tiempo: 0 } },
          },
        },
        {
          texto: 'Correr',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'huir', base: 0.5, flags: { herido: -0.2 },
            exito: { resultado: 'Te pierdes entre las sombras. Esta noche no dormirás, pero sigues libre.', efectos: { tiempo: 0 } },
            fallo: { resultado: 'Te alcanzan y te pegan hasta que dejas de moverte. Luego se pelean entre ellos y escapas.', efectos: { flags: { herido: true }, tiempo: 0 } },
          },
        },
      ],
    },
    {
      id: 'nocheHelada', titulo: 'Un frío que muerde', tipo: 'amenaza', nocturno: true,
      texto: 'La escarcha cubre tu manta. Los dedos no te responden y el sueño empieza a ser peligroso.',
      probabilidadBase: 0.7,
      condiciones: { zonas: ['montana'] },
      opciones: [
        {
          texto: 'Encender un fuego',
          requisitos: { objetos: ['fuego'] },
          motivo: 'Necesitas algo que dé fuego',
          efectos: { gastarObjeto: 'fuego', tiempo: 0 },
          resultado: 'El fuego te devuelve los dedos. Duermes a ratos, pero duermes.',
        },
        {
          texto: 'Caminar toda la noche para no helarte',
          efectos: { tiempo: 0 },
          tirada: {
            etiqueta: 'resistir', base: 0.55, stats: { valentia: 0.008 },
            exito: { resultado: 'Ves amanecer agotado, pero vivo.', efectos: { tiempo: 0 } },
            fallo: { resultado: 'Te despiertas tiritando, con los pies amoratados.', efectos: { flags: { herido: true }, tiempo: 0 } },
          },
        },
      ],
    },
  ];

  return Object.freeze({ REFUGIOS, EVENTOS_NOCHE });
})();

// Los eventos nocturnos se suman al resto (engine.js los filtra con "nocturno")
if (typeof Contenido !== 'undefined' && Array.isArray(Contenido.EVENTOS) && !Object.isFrozen(Contenido.EVENTOS)) {
  for (const ev of DatosRefugios.EVENTOS_NOCHE) if (!Contenido.EVENTOS.some((e) => e.id === ev.id)) Contenido.EVENTOS.push(ev);
}
