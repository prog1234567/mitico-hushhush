'use strict';
/* =====================================================================
 * datos-acciones.js — DATOS de las acciones libres del jugador (fase 4).
 *
 * La lógica está en acciones.js (probabilidades y resultado) y en
 * justicia.js (pruebas, sospechas y castigos).
 *
 * ---------------------------------------------------------------------
 * FORMATO DE UNA ACCIÓN
 * ---------------------------------------------------------------------
 * {
 *   nombre: 'Robar monedas',
 *   sobre: 'vivo' | 'cuerpo',     // se ofrece en la charla o junto a un cuerpo
 *   exito: 0.55,                  // probabilidad base de que salga
 *   descubrir: 0.35,              // probabilidad base de que alguien te vea
 *   sigilo: true,                 // le afectan las ventajas de sigilo y las pasivas
 *   fuerza: true,                 // le afectan las ventajas de combate
 *   stats: { valentia: 0.002 },   // se suma stat × factor al éxito
 *   objeto: 'no' | 'opcional' | 'obligatorio',
 *   exige: ['veneno'],            // con 'obligatorio': el objeto debe tener una de estas
 *   etiquetas: {                  // objeto adecuado: + éxito (e) y + descubrimiento (d)
 *     afilado: { e: 0.25, d: 0.05 },
 *   },                            //   un objeto sin ninguna de ellas usa "inadecuado"
 *   sinObjeto: { e: -0.1 },       // a pelo
 *   estados: { dormido: { e, d }, despierto, armado, asustado, herido, acompanado, enCasa, fuera },
 *   rasgos: { curiosidad: { e: -0.2, d: 0.15 } },   // × (rasgo - 0,5)
 *   efecto: 'robarMonedas',       // qué hace al salir bien (EFECTOS en acciones.js)
 *   delito: 'robo',               // tipo de suceso (Mente.TIPOS); null = no es delito
 *   seEntera: 'siempre' | 'siFalla' | 'siDespierto' | 'siFallaDespierto',
 *                                 // además de testigos, cuándo la víctima sabe que fuiste tú
 *   gravedad: 0.5,                // cuánto pesa si se descubre (0-1)
 *   tiempo: 0,                    // momentos del día que gasta
 *   textos: { exito, fallo },     // {o} = nombre del objetivo
 * }
 *
 * CÓMO AÑADIR UNA ACCIÓN: copia una entrada. Si su "efecto" ya existe no
 * hay que programar nada. CÓMO AÑADIR UNA CONSECUENCIA: ver CASTIGOS y
 * justicia.js (RESPUESTAS).
 * ===================================================================== */

const DatosAcciones = (() => {
  const ACCIONES = {
    robarMonedas: {
      nombre: 'Robarle monedas', sobre: 'vivo', exito: 0.55, descubrir: 0.25, sigilo: true, objeto: 'opcional',
      etiquetas: { afilado: { e: 0.1, d: 0.05 }, sigilo: { e: 0.1, d: -0.1 } },
      sinObjeto: {},
      estados: { dormido: { e: 0.25, d: -0.15 }, despierto: { d: 0.05 }, armado: { e: -0.05 }, asustado: { e: -0.1, d: 0.05 }, herido: { e: 0.1 }, acompanado: { e: -0.05, d: 0.1 } },
      rasgos: { curiosidad: { e: -0.25, d: 0.2 }, codicia: { e: -0.1 } },
      efecto: 'robarMonedas', delito: 'robo', seEntera: 'siFalla', gravedad: 0.5, tiempo: 0,
      textos: { exito: 'Tus dedos entran y salen de la bolsa de {o} sin hacer ruido.', fallo: 'No encuentras el momento: la bolsa de {o} se queda donde estaba.' },
    },
    robarObjeto: {
      nombre: 'Robarle un objeto', sobre: 'vivo', exito: 0.45, descubrir: 0.3, sigilo: true, objeto: 'opcional',
      etiquetas: { afilado: { e: 0.08, d: 0.05 }, ganzua: { e: 0.05 }, sigilo: { e: 0.1, d: -0.1 } },
      estados: { dormido: { e: 0.3, d: -0.15 }, armado: { e: -0.05 }, asustado: { e: -0.1 }, herido: { e: 0.1 }, acompanado: { d: 0.1 } },
      rasgos: { curiosidad: { e: -0.25, d: 0.2 } },
      efecto: 'robarObjeto', delito: 'robo', seEntera: 'siFalla', gravedad: 0.5, tiempo: 0,
      textos: { exito: 'Te apartas de {o} con algo que antes no era tuyo.', fallo: 'No consigues llevarte nada de {o}.' },
    },
    sobornar: {
      nombre: 'Sobornar (5 monedas o algo valioso)', sobre: 'vivo', exito: 0.4, descubrir: 0.12, objeto: 'opcional',
      etiquetas: { valioso: { e: 0.3 }, bebida: { e: 0.15 } },
      sinObjeto: {}, stats: { fama: 0.002 },
      estados: { dormido: { e: -0.5 }, asustado: { e: 0.05 }, acompanado: { e: -0.1, d: 0.2 } },
      rasgos: { codicia: { e: 0.7 }, lealtad: { e: -0.5, d: 0.1 } },
      efecto: 'sobornar', delito: 'soborno', seEntera: 'siempre', gravedad: 0.3, tiempo: 0,
      textos: { exito: '{o} guarda lo que le das sin mirarlo dos veces. Hoy está de tu parte.', fallo: '{o} aparta tu mano. «¿Por quién me tomas?».' },
    },
    chantajear: {
      nombre: 'Chantajear', sobre: 'vivo', exito: 0.18, descubrir: 0.15, objeto: 'opcional',
      etiquetas: { carta: { e: 0.3 }, arma: { e: 0.1, d: 0.1 } }, stats: { fama: 0.002 },
      estados: { dormido: { e: -0.5 }, asustado: { e: 0.2 }, armado: { e: -0.1 }, acompanado: { e: -0.1, d: 0.15 }, conSecreto: { e: 0.4 } },
      rasgos: { valentia: { e: -0.5 } },
      efecto: 'chantajear', delito: 'chantaje', seEntera: 'siempre', gravedad: 0.55, tiempo: 0,
      textos: { exito: '{o} palidece y paga por tu silencio.', fallo: '{o} te sostiene la mirada: «Cuéntaselo a quien quieras».' },
    },
    espiar: {
      nombre: 'Espiar o escuchar', sobre: 'vivo', exito: 0.65, descubrir: 0.2, sigilo: true, objeto: 'opcional',
      etiquetas: { sigilo: { e: 0.1, d: -0.1 }, disfraz: { e: 0.1 } },
      estados: { dormido: { e: -0.35, d: -0.15 }, asustado: { d: 0.1 }, acompanado: { e: 0.2 } },
      rasgos: { curiosidad: { d: 0.2 }, sociabilidad: { e: 0.2 } },
      efecto: 'espiar', delito: null, seEntera: 'siFalla', gravedad: 0.2, tiempo: 1,
      textos: { exito: 'Te quedas quieto donde no te ven y escuchas.', fallo: 'Por mucho que aguzas el oído, no sacas nada en claro.' },
    },
    envenenar: {
      nombre: 'Envenenar su comida o bebida', sobre: 'vivo', exito: 0.55, descubrir: 0.2, sigilo: true,
      objeto: 'obligatorio', exige: ['veneno'],
      etiquetas: { veneno: { e: 0.15 }, comida: { e: 0.1, d: -0.05 } },
      estados: { dormido: { e: 0.2, d: -0.1 }, asustado: { e: -0.15 }, acompanado: { d: 0.15 } },
      rasgos: { curiosidad: { e: -0.2, d: 0.15 } },
      efecto: 'envenenar', delito: 'envenenamiento', seEntera: 'siFallaDespierto', gravedad: 0.85, tiempo: 0,
      textos: { exito: 'Nadie ha visto nada raro en el plato de {o}. Ahora toca esperar.', fallo: '{o} no llega a probarlo.' },
    },
    herir: {
      nombre: 'Atacar para herir', sobre: 'vivo', exito: 0.45, descubrir: 0.4, fuerza: true, objeto: 'opcional',
      etiquetas: { afilado: { e: 0.2, d: 0.05 }, contundente: { e: 0.2 }, cuerda: { e: 0.1, d: -0.05 }, pesado: { e: 0.05, d: 0.1 }, fuego: { e: 0.1, d: 0.25 } },
      sinObjeto: {}, stats: { valentia: 0.003 },
      estados: { dormido: { e: 0.35, d: -0.2 }, armado: { e: -0.2, d: 0.05 }, asustado: { e: -0.05 }, herido: { e: 0.25 }, acompanado: { e: -0.15, d: 0.15 } },
      rasgos: { valentia: { e: -0.3 } },
      efecto: 'herir', delito: 'agresion', seEntera: 'siDespierto', gravedad: 0.7, tiempo: 1,
      textos: { exito: '{o} cae al suelo y tarda en levantarse.', fallo: '{o} se zafa antes de que le alcances.' },
    },
    asesinar: {
      nombre: 'Asesinar', sobre: 'vivo', exito: 0.22, descubrir: 0.35, fuerza: true, objeto: 'opcional',
      etiquetas: { afilado: { e: 0.35, d: 0.05 }, contundente: { e: 0.2 }, cuerda: { e: 0.25, d: -0.1 }, pesado: { e: 0.05, d: 0.05 }, fuego: { e: 0.15, d: 0.35 } },
      sinObjeto: { e: -0.05 }, stats: { valentia: 0.002 },
      estados: { dormido: { e: 0.4, d: -0.2 }, armado: { e: -0.2, d: 0.05 }, asustado: { e: -0.05 }, herido: { e: 0.25 }, acompanado: { e: -0.15, d: 0.2 } },
      rasgos: { valentia: { e: -0.3 } },
      efecto: 'matar', delito: 'asesinato', seEntera: 'siFallaDespierto', gravedad: 1, tiempo: 1,
      textos: { exito: 'Todo termina deprisa y en silencio. {o} no volverá a levantarse.', fallo: '{o} se revuelve a tiempo y sobrevive.' },
    },
    entrarCasa: {
      nombre: 'Entrar a escondidas en su casa', sobre: 'vivo', exito: 0.45, descubrir: 0.25, sigilo: true, objeto: 'opcional',
      etiquetas: { ganzua: { e: 0.35, d: -0.05 }, cuerda: { e: 0.15 }, contundente: { e: 0.15, d: 0.25 }, sigilo: { d: -0.1 } },
      sinObjeto: { e: -0.1 },
      estados: { enCasa: { e: -0.15, d: 0.2 }, fuera: { e: 0.15, d: -0.05 }, dormido: { e: 0.1, d: -0.1 }, herido: { e: -0.05 } },
      rasgos: { curiosidad: { d: 0.1 } },
      efecto: 'saquearCasa', delito: 'allanamiento', seEntera: 'siFallaDespierto', gravedad: 0.45, tiempo: 1,
      textos: { exito: 'La puerta de la casa de {o} cede. Dentro todo está a oscuras.', fallo: 'No consigues entrar en la casa de {o}.' },
    },
    registrar: {
      nombre: 'Registrar sus pertenencias', sobre: 'vivo', exito: 0.45, descubrir: 0.3, sigilo: true, objeto: 'opcional',
      etiquetas: { ganzua: { e: 0.15 }, sigilo: { d: -0.1 }, afilado: { e: 0.05 } },
      estados: { dormido: { e: 0.4, d: -0.15 }, armado: { e: -0.05 }, acompanado: { d: 0.1 } },
      rasgos: { curiosidad: { e: -0.2, d: 0.2 } },
      efecto: 'registrar', delito: 'allanamiento', seEntera: 'siFalla', gravedad: 0.3, tiempo: 0,
      textos: { exito: 'Revisas lo que lleva {o}.', fallo: 'No llegas a mirar nada.' },
    },
    plantar: {
      nombre: 'Plantarle un objeto (culparle)', sobre: 'vivo', exito: 0.6, descubrir: 0.2, sigilo: true,
      objeto: 'obligatorio', plantado: true,
      etiquetas: {}, inadecuado: {},
      estados: { dormido: { e: 0.25, d: -0.1 }, asustado: { e: -0.1 }, acompanado: { d: 0.15 } },
      rasgos: { curiosidad: { e: -0.25, d: 0.2 } },
      efecto: 'plantar', delito: null, seEntera: 'siFalla', gravedad: 0.5, tiempo: 0,
      textos: { exito: 'Lo dejas entre las cosas de {o}. Ahora es asunto suyo.', fallo: 'No consigues colocárselo.' },
    },

    /* ---------- Sobre un cuerpo ---------- */
    registrarCuerpo: {
      nombre: 'Registrar el cuerpo', sobre: 'cuerpo', exito: 0.97, descubrir: 0.12, sigilo: true, objeto: 'no',
      efecto: 'saquearCuerpo', delito: 'robo', gravedad: 0.4, tiempo: 0,
      textos: { exito: 'Recoges lo que {o} ya no va a necesitar.', fallo: 'No encuentras nada.' },
    },
    esconderCuerpo: {
      nombre: 'Esconder el cuerpo', sobre: 'cuerpo', exito: 0.45, descubrir: 0.3, sigilo: true, objeto: 'opcional',
      etiquetas: { cavar: { e: 0.4 }, cuerda: { e: 0.25 }, sigilo: { d: -0.1 }, fuego: { e: 0.1, d: 0.3 } },
      sinObjeto: {},
      efecto: 'esconderCuerpo', delito: 'allanamiento', gravedad: 0.7, tiempo: 1,
      textos: { exito: 'Cuando terminas, nada delata dónde está {o}.', fallo: 'Pesa demasiado y no encuentras dónde dejarlo.' },
    },
  };

  /* Objeto que no tiene ninguna etiqueta útil para la acción */
  const INADECUADO = { e: -0.15, d: 0.1 };

  /* Etiquetas que ayudan solo con llevarlas encima (acciones con "sigilo") */
  const PASIVAS = {
    sigilo: { d: -0.1 },
    disfraz: { anonimo: 0.6 },   // si te ven, probabilidad de que no te reconozcan
    amuleto: { e: 0.03 },
  };

  const ESPECIES = {
    zorro: { sigiloE: 0.08, sigiloD: -0.1 },
    gato: { sigiloE: 0.1, sigiloD: -0.12 },
    cuervo: { sigiloE: 0.04, sigiloD: -0.08 },
    lobo: { fuerzaE: 0.08 },
    oso: { fuerzaE: 0.18, sigiloD: 0.08 },
    nutria: { sigiloD: -0.02 },
  };

  const MOMENTOS = { manana: { d: 0.1 }, tarde: { d: 0.08 }, noche: { e: 0.05, d: -0.15 } };
  const ZONAS = {
    pueblo: { d: 0.08 }, bosque: { d: -0.05 }, desierto: { d: -0.05 }, montana: { d: 0 }, ruinas: { e: 0.05, d: -0.12 },
  };

  /* Presencia de otros y de guardias (por cada testigo posible, hasta un tope) */
  const TESTIGOS = { porCadaUno: 0.12, tope: 0.4, guardia: { e: -0.1, d: 0.2 }, nadie: -0.1 };
  const REPUTACION = { heroe: { d: -0.05 }, sospechoso: { d: 0.08 }, buscado: { d: 0.15 } };

  /* Cárcel (días), recompensa y destierro por tipo de delito */
  const CASTIGOS = {
    robo: { dias: 2, recompensa: 6 },
    allanamiento: { dias: 1, recompensa: 4 },
    soborno: { dias: 1, recompensa: 3 },
    chantaje: { dias: 2, recompensa: 6 },
    amenaza: { dias: 1, recompensa: 3 },
    agresion: { dias: 3, recompensa: 12 },
    envenenamiento: { dias: 5, recompensa: 20 },
    asesinato: { dias: 8, recompensa: 35 },
  };

  return Object.freeze({ ACCIONES, INADECUADO, PASIVAS, ESPECIES, MOMENTOS, ZONAS, TESTIGOS, REPUTACION, CASTIGOS });
})();
