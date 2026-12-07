// Cálculo de puntajes, ranking por categoría y validación de criterios.
// Reglas acordadas (concepts_brief.md, sección 3): total sobre 100, pesos en porcentaje,
// normalización entre mínimo y máximo, descarte desde 4 notas, redondeo final a 2 decimales.
//
// Estructura de los puntajes guardados: puntajes[juezId][rutinaId] = { values: { [criterioId]: número }, ... }
// Cada criterio tiene { id, name, min, max, weight, decimals }.
// Cada juez tiene { id, name, code, retired? }. Un juez retirado conserva las notas que ya puso.

/** Peso de un criterio como porcentaje del total de pesos (los pesos deberían sumar 100). */
export function pesoPorcentual(criterio, criterios) {
  const suma = criterios.reduce((total, c) => total + Number(c.weight || 0), 0);
  return suma > 0 ? (Number(criterio.weight) / suma) * 100 : 0;
}

/** Lleva una nota (o un promedio) a la escala común 0–1: el mínimo vale 0 y el máximo 1. */
export const normalizar = (valor, criterio) =>
  criterio.max > criterio.min ? (valor - criterio.min) / (criterio.max - criterio.min) : 0;

/** Redondeo final a dos decimales (no se redondean los cálculos intermedios). */
export const redondear2 = (valor) => Math.round(valor * 100) / 100;

/**
 * Total sobre 100 de un conjunto de promedios por criterio: Σ normalizado × peso %.
 * Si los pesos no suman 100, se usan en proporción (Σ peso).
 */
export function totalSobre100(promedios, criterios) {
  const sumaPesos = criterios.reduce((total, c) => total + Number(c.weight || 0), 0);
  if (!(sumaPesos > 0)) return 0;
  const suma = criterios.reduce(
    (total, criterio) =>
      total + normalizar(Number(promedios[criterio.id]) || criterio.min, criterio) * criterio.weight,
    0,
  );
  return redondear2((suma / sumaPesos) * 100);
}

const promedio = (valores) => (valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : 0);

/** "8, 6, 9" o, si son muchas, "8, 6, 9, 7, 5…". */
const listaCorta = (valores) => valores.slice(0, 5).join(", ") + (valores.length > 5 ? "…" : "");

const tieneNota = (puntajes, juez, rutinaId) => Boolean(puntajes[juez.id]?.[rutinaId]);

/**
 * Jueces que corresponden a una rutina: los activos, más los retirados que ya la calificaron
 * (sus notas se conservan, pero no se les exige calificar lo que falta).
 */
export function juecesDeRutina(rutinaId, jueces, puntajes) {
  return jueces.filter((juez) => !juez.retired || tieneNota(puntajes, juez, rutinaId));
}

/** Una rutina está completa cuando la calificaron todos los jueces que le corresponden. */
export function rutinaCompleta(rutinaId, jueces, puntajes) {
  const asignados = juecesDeRutina(rutinaId, jueces, puntajes);
  return asignados.length > 0 && asignados.every((juez) => tieneNota(puntajes, juez, rutinaId));
}

/** Clave que identifica la categoría de una rutina: edad + estilo + modalidad. */
export const claveCategoria = (rutina) => `${rutina.edad}|${rutina.estilo}|${rutina.modalidad}`;

/** Nombre legible de la categoría de una rutina. */
export const nombreCategoria = (rutina) => `${rutina.edad} · ${rutina.estilo} · ${rutina.modalidad}`;

/** Notas que cuentan: con descarte y al menos 4 notas, se quita una sola mínima y una sola máxima. */
export const notasQueCuentan = (notas, descartarExtremos) =>
  descartarExtremos && notas.length >= 4 ? [...notas].sort((a, b) => a - b).slice(1, -1) : notas;

/**
 * Puntaje de una rutina (reglas acordadas en concepts_brief.md):
 * por criterio se promedian las notas (con descarte opcional desde 4 notas), el promedio se lleva a
 * la escala 0–1 entre mínimo y máximo y se multiplica por el peso porcentual. El total, sobre 100,
 * se redondea a dos decimales al final.
 * @returns {{ total: number, breakdown: Record<string, {avg: number, values: number[], counted: number[], normalized: number}>,
 *   judgeCount: number, requiredCount: number, complete: boolean, scoredJudges: object[] }}
 */
export function calcularPuntaje(rutinaId, { criterios, jueces, puntajes, descartarExtremos }) {
  const notaDe = (juez, criterio) => puntajes[juez.id]?.[rutinaId]?.values?.[criterio.id];
  const desglose = {};
  const promedios = {};
  for (const criterio of criterios) {
    const notas = jueces.map((juez) => notaDe(juez, criterio)).filter((nota) => typeof nota === "number");
    const contadas = notasQueCuentan(notas, descartarExtremos);
    const promedioCriterio = notas.length ? promedio(contadas) : criterio.min;
    promedios[criterio.id] = promedioCriterio;
    desglose[criterio.id] = {
      avg: promedioCriterio,
      values: notas,
      counted: contadas,
      normalized: notas.length ? normalizar(promedioCriterio, criterio) : 0,
    };
  }
  const calificaron = jueces.filter((juez) => tieneNota(puntajes, juez, rutinaId));
  return {
    total: calificaron.length ? totalSobre100(promedios, criterios) : 0,
    breakdown: desglose,
    judgeCount: calificaron.length,
    requiredCount: juecesDeRutina(rutinaId, jueces, puntajes).length,
    complete: rutinaCompleta(rutinaId, jueces, puntajes),
    scoredJudges: calificaron,
  };
}

/**
 * Valores para el desempate técnico: los criterios de mayor a menor peso (a igual peso, en el orden
 * de la tabla, que define la prioridad) con su promedio normalizado.
 */
function claveDesempate(fila, criterios) {
  return [...criterios]
    .map((criterio, indice) => ({ criterio, indice }))
    .sort((a, b) => b.criterio.weight - a.criterio.weight || a.indice - b.indice)
    .map(({ criterio }) => fila.breakdown[criterio.id]?.normalized ?? 0);
}

/** Compara dos filas: total y, con desempate técnico, criterio por criterio. Negativo si `a` va antes. */
function comparar(a, b) {
  if (b.total !== a.total) return b.total - a.total;
  for (let i = 0; i < Math.max(a.tiebreak.length, b.tiebreak.length); i++) {
    const diferencia = (b.tiebreak[i] ?? 0) - (a.tiebreak[i] ?? 0);
    if (Math.abs(diferencia) > 1e-9) return diferencia;
  }
  return 0;
}

/** Puestos con empates compartidos: 1, 1, 3… (las filas ya vienen ordenadas). */
function asignarPuestos(filas) {
  return filas.map((fila, indice) => {
    let puesto = indice + 1;
    for (let anterior = indice - 1; anterior >= 0 && comparar(filas[anterior], fila) === 0; anterior--)
      puesto = anterior + 1;
    return { ...fila, rank: puesto, tied: filas.some((otra) => otra !== fila && comparar(otra, fila) === 0) };
  });
}

/**
 * Resultados de todas las rutinas, de mayor a menor total.
 * `rank` es el puesto dentro de su categoría (edad + estilo + modalidad) entre las rutinas que
 * ya tienen alguna nota; es provisional mientras la rutina esté incompleta. Sin notas: rank = null.
 * Los totales iguales (redondeados) empatan y comparten puesto, salvo que `desempate` sea "tecnico":
 * entonces se comparan los criterios por peso. Con empate total, se muestran en orden de salida.
 * @returns {Array<{ routine: object, rank: number|null, tied: boolean, category: string } & ReturnType<typeof calcularPuntaje>>}
 */
export function calcularRanking(rutinasOrdenadas, datos) {
  const filas = rutinasOrdenadas.map((rutina) => {
    const fila = { routine: rutina, category: claveCategoria(rutina), ...calcularPuntaje(rutina.id, datos) };
    fila.tiebreak = datos.desempate === "tecnico" ? claveDesempate(fila, datos.criterios) : [];
    return fila;
  });
  const ordenadas = [...filas].sort(comparar); // sort estable: a igualdad, orden de salida
  const resultado = [];
  for (const categoria of new Set(ordenadas.map((fila) => fila.category))) {
    const conNotas = ordenadas.filter((fila) => fila.category === categoria && fila.judgeCount);
    const puestos = new Map(asignarPuestos(conNotas).map((fila) => [fila.routine.id, fila]));
    for (const fila of ordenadas.filter((f) => f.category === categoria))
      resultado.push(puestos.get(fila.routine.id) || { ...fila, rank: null, tied: false });
  }
  return resultado.sort(comparar);
}

/**
 * Lo que puede ver el público de una categoría: solo rutinas completas, con su puesto oficial
 * (contando únicamente las completas).
 */
export function rankingPublico(ranking, categoria) {
  return asignarPuestos(ranking.filter((fila) => fila.category === categoria && fila.complete));
}

/**
 * Categorías que tienen rutinas, en el orden en que aparecen, con cuántas están completas.
 * @returns {Array<{ key: string, label: string, total: number, complete: number }>}
 */
export function categoriasConRutinas(ranking, rutinasOrdenadas) {
  const lista = [];
  for (const rutina of rutinasOrdenadas) {
    const clave = claveCategoria(rutina);
    let item = lista.find((c) => c.key === clave);
    if (!item) {
      item = { key: clave, label: nombreCategoria(rutina), total: 0, complete: 0 };
      lista.push(item);
    }
    item.total++;
    if (ranking.find((fila) => fila.routine.id === rutina.id)?.complete) item.complete++;
  }
  return lista;
}

/**
 * Revisa un criterio antes de guardarlo. Devuelve el texto del problema o "" si está bien.
 * Considera las notas ya cargadas: no se puede achicar el rango ni quitar decimales si alguna
 * nota quedaría fuera.
 */
export function problemaCriterio(criterio, puntajes = {}) {
  const { min, max, weight } = criterio;
  if (![min, max, weight].every((n) => typeof n === "number" && Number.isFinite(n)))
    return "Completá mínimo, máximo y peso con números.";
  if (max <= min) return "El máximo tiene que ser mayor que el mínimo.";
  if (weight <= 0) return "El peso tiene que ser mayor que 0 %.";
  if (weight > 100) return "El peso no puede pasar de 100 %.";
  const notas = Object.values(puntajes).flatMap((porRutina) =>
    Object.values(porRutina || {})
      .map((nota) => nota?.values?.[criterio.id])
      .filter((nota) => typeof nota === "number"),
  );
  const fuera = notas.filter((nota) => nota < min || nota > max);
  if (fuera.length)
    return `Hay ${fuera.length} ${fuera.length === 1 ? "nota cargada" : "notas cargadas"} fuera de ese rango (${listaCorta(fuera)}).`;
  if (!criterio.decimals) {
    const conDecimales = notas.filter((nota) => nota !== Math.trunc(nota));
    if (conDecimales.length)
      return `Hay notas con decimales cargadas (${listaCorta(conDecimales)}); no se puede pasar a enteros.`;
  }
  return "";
}

/** Suma de los pesos de los criterios. */
export const sumaPesos = (criterios) => criterios.reduce((total, c) => total + Number(c.weight || 0), 0);

/**
 * Reparte los pesos proporcionalmente para que sumen 100 (con dos decimales).
 * Con `fijo` = { id, weight }, ese criterio queda con su peso y los demás se ajustan al resto.
 */
export function ajustarPesosA100(criterios, fijo) {
  const otros = criterios.filter((c) => c.id !== fijo?.id);
  const objetivo = 100 - (fijo ? fijo.weight : 0);
  const sumaOtros = sumaPesos(otros);
  const nuevos = criterios.map((c) => {
    if (fijo && c.id === fijo.id) return { ...c, weight: fijo.weight };
    const proporcion = sumaOtros > 0 ? c.weight / sumaOtros : 1 / otros.length;
    return { ...c, weight: Math.round(proporcion * objetivo * 100) / 100 };
  });
  // Lo que falte o sobre por el redondeo va al criterio de mayor peso (que no sea el fijo).
  const diferencia = Math.round((100 - sumaPesos(nuevos)) * 100) / 100;
  if (diferencia && otros.length) {
    const mayor = nuevos.filter((c) => c.id !== fijo?.id).reduce((a, b) => (b.weight > a.weight ? b : a));
    mayor.weight = Math.round((mayor.weight + diferencia) * 100) / 100;
  }
  return nuevos;
}
