// Planillas de resultados para abrir en Excel (CSV con ";" y coma decimal, como usa Excel en español).
import { rankingPublico } from "./puntajes.js";

const campo = (valor) => {
  const texto = String(valor ?? "");
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
};
/** Número con coma decimal ("85,36"). */
export const numero = (valor, decimales = 2) =>
  typeof valor === "number" && Number.isFinite(valor) ? valor.toFixed(decimales).replace(".", ",") : "";
/** Filas → texto CSV. Empieza con BOM para que Excel reconozca los acentos. */
export const aCsv = (filas) =>
  "\uFEFF" + filas.map((fila) => fila.map(campo).join(";")).join("\r\n") + "\r\n";

/**
 * Resultados por categoría: puesto oficial (solo rutinas completas), estado, total y promedio por criterio.
 * @param {object} datos { ranking, categoriasRanking, criterios }
 */
export function filasResultados({ ranking, categoriasRanking, criterios }) {
  const filas = [
    [
      "Categoría",
      "Puesto",
      "Estado",
      "N.º",
      "Competidor",
      "Coreografía",
      "Academia",
      "Total (%)",
      ...criterios.map((criterio) => `${criterio.name} (promedio)`),
      "Jueces que calificaron",
    ],
  ];
  for (const categoria of categoriasRanking) {
    const oficiales = rankingPublico(ranking, categoria.key);
    const filasCategoria = ranking
      .filter((fila) => fila.category === categoria.key)
      // Primero las oficiales por puesto; después las incompletas por total y las sin notas por orden.
      .sort((a, b) => {
        const grupo = (f) => (f.complete ? 0 : f.judgeCount ? 1 : 2);
        if (grupo(a) !== grupo(b)) return grupo(a) - grupo(b);
        if (grupo(a) === 2) return a.routine.order - b.routine.order;
        return b.total - a.total;
      });
    for (const fila of filasCategoria) {
      const puesto = oficiales.find((oficial) => oficial.routine.id === fila.routine.id)?.rank ?? "";
      const estado = fila.complete
        ? "Oficial"
        : fila.judgeCount
          ? `Provisional (faltan ${fila.requiredCount - fila.judgeCount})`
          : "Sin notas";
      filas.push([
        categoria.label,
        puesto,
        estado,
        fila.routine.order,
        fila.routine.competitor,
        fila.routine.choreo || "",
        fila.routine.academy || "",
        fila.judgeCount ? numero(fila.total) : "",
        ...criterios.map((criterio) => (fila.judgeCount ? numero(fila.breakdown[criterio.id]?.avg) : "")),
        fila.scoredJudges.map((juez) => juez.name).join(", "),
      ]);
    }
  }
  return filas;
}

/**
 * Todas las notas, una fila por rutina y juez.
 * @param {object} datos { rutinasOrdenadas, criterios, jueces, puntajes }
 */
export function filasNotasPorJuez({ rutinasOrdenadas, criterios, jueces, puntajes }) {
  const filas = [
    [
      "N.º",
      "Competidor",
      "Coreografía",
      "Categoría",
      "Juez",
      ...criterios.map((criterio) => criterio.name),
      "Fuera de orden",
    ],
  ];
  for (const rutina of rutinasOrdenadas) {
    for (const juez of jueces) {
      const nota = puntajes[juez.id]?.[rutina.id];
      if (!nota) continue;
      filas.push([
        rutina.order,
        rutina.competitor,
        rutina.choreo || "",
        `${rutina.edad} · ${rutina.estilo} · ${rutina.modalidad}`,
        juez.name + (juez.retired ? " (retirado)" : ""),
        ...criterios.map((criterio) => numero(nota.values?.[criterio.id], criterio.decimals ? 1 : 0)),
        nota.outOfOrder ? "Sí" : "No",
      ]);
    }
  }
  return filas;
}

/** Descarga un texto como archivo. */
export function descargarArchivo(nombre, contenido, tipo = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
