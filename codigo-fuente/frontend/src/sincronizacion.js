// Formato del estado que se guarda en el servidor y fusión de cambios concurrentes.
//
// El servidor guarda todo el evento como un único JSON (PUT /api/state) con un número de versión.
// Mientras el organizador edita, los jueces mandan notas desde las tablets (POST /api/judge/...),
// que también cambian ese JSON. Para no pisar esas notas, antes de guardar se fusionan los cambios.

/** Claves del estado (en inglés porque así están guardadas en la base). */
export const CLAVES_ESTADO = ["event", "categories", "criteria", "discard", "judges", "routines"];

/**
 * Serializa el estado siempre con las claves en el mismo orden, para poder comparar
 * dos estados como texto. Devuelve "" si no hay estado.
 */
export function serializarEstado(estado) {
  if (!estado) return "";
  return JSON.stringify({
    event: estado.event,
    categories: estado.categories,
    criteria: estado.criteria,
    discard: estado.discard,
    judges: estado.judges,
    routines: estado.routines,
    scores: estado.scores,
  });
}

const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Fusión de tres vías.
 * - base: el estado sobre el que el organizador hizo su cambio.
 * - mio: el estado del organizador con su cambio.
 * - servidor: el estado actual del servidor (puede incluir notas nuevas de los jueces).
 * Aplica sobre el estado del servidor solo lo que cambió el organizador (base → mío).
 * Los puntajes se fusionan nota por nota (juez y rutina), el resto clave por clave.
 * Todos los argumentos y el resultado son texto serializado.
 */
export function fusionarEstado(baseTexto, mioTexto, servidorTexto) {
  if (!servidorTexto || servidorTexto === baseTexto) return mioTexto;
  const base = (baseTexto && JSON.parse(baseTexto)) || {};
  const mio = JSON.parse(mioTexto);
  const servidor = JSON.parse(servidorTexto) || {};

  const resultado = {};
  for (const clave of CLAVES_ESTADO) {
    resultado[clave] = iguales(mio[clave], base[clave]) ? servidor[clave] : mio[clave];
  }

  const puntajes = structuredClone(servidor.scores || {});
  const puntajesBase = base.scores || {};
  const puntajesMios = mio.scores || {};
  const juecesIds = new Set([...Object.keys(puntajesBase), ...Object.keys(puntajesMios)]);
  for (const juezId of juecesIds) {
    const rutinasIds = new Set([
      ...Object.keys(puntajesBase[juezId] || {}),
      ...Object.keys(puntajesMios[juezId] || {}),
    ]);
    for (const rutinaId of rutinasIds) {
      const notaMia = puntajesMios[juezId]?.[rutinaId];
      if (iguales(notaMia, puntajesBase[juezId]?.[rutinaId])) continue; // el organizador no la tocó
      if (notaMia === undefined) {
        if (puntajes[juezId]) delete puntajes[juezId][rutinaId];
      } else {
        puntajes[juezId] = puntajes[juezId] || {};
        puntajes[juezId][rutinaId] = notaMia;
      }
    }
  }
  resultado.scores = puntajes;
  return serializarEstado(resultado);
}
