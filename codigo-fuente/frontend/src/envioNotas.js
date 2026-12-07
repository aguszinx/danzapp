// Envío de notas desde la tablet y lo que se guarda en el dispositivo cuando no hay conexión.
//
// - Borradores: las notas que el juez está poniendo y todavía no envió, por rutina. Si se recarga
//   la página o se apaga la tablet, la planilla vuelve a quedar como estaba.
// - Pendientes: notas confirmadas que no llegaron a la mesa (sin Wi-Fi o servidor cerrado).
//   Se reintentan solas. Cada una recuerda qué nota tenía la mesa al calificar (`expected_values`):
//   si la mesa cargó otra nota mientras tanto, el servidor la rechaza y se conserva la de la mesa.

const claveBorradores = (codigo) => `danzapp_borradores_${codigo}`;
const clavePendientes = (codigo) => `danzapp_pendientes_${codigo}`;

const leer = (clave, vacio) => {
  try {
    return JSON.parse(localStorage.getItem(clave)) ?? vacio;
  } catch {
    return vacio;
  }
};
const escribir = (clave, valor) => {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
    return true;
  } catch {
    return false; // sin espacio o almacenamiento bloqueado
  }
};

/** Borradores de un juez: { [rutinaId]: { [criterioId]: número } } */
export const leerBorradores = (codigo) => leer(claveBorradores(codigo), {});
export function guardarBorrador(codigo, rutinaId, notas) {
  const borradores = leerBorradores(codigo);
  if (notas && Object.keys(notas).length) borradores[rutinaId] = notas;
  else delete borradores[rutinaId];
  escribir(claveBorradores(codigo), borradores);
}

/** Notas pendientes de envío: [{ juezId, cuerpo: {routine_id, values, ...} }] */
export const leerPendientes = (codigo) => leer(clavePendientes(codigo), []);
/** Agrega o reemplaza la nota pendiente de una rutina. Devuelve false si no se pudo guardar. */
export function encolarPendiente(codigo, juezId, cuerpo) {
  const anteriores = leerPendientes(codigo);
  const previa = anteriores.find((p) => p.cuerpo.routine_id === cuerpo.routine_id);
  // Si ya había una pendiente para esa rutina, se mantiene la nota de la mesa que se vio primero.
  const nueva = {
    juezId,
    cuerpo: previa ? { ...cuerpo, expected_values: previa.cuerpo.expected_values } : cuerpo,
  };
  return escribir(clavePendientes(codigo), [
    ...anteriores.filter((p) => p.cuerpo.routine_id !== cuerpo.routine_id),
    nueva,
  ]);
}
export function quitarPendiente(codigo, rutinaId) {
  escribir(
    clavePendientes(codigo),
    leerPendientes(codigo).filter((p) => p.cuerpo.routine_id !== rutinaId),
  );
}

/**
 * Suma a los puntajes del servidor las notas pendientes de este juez (marcadas con `pending`),
 * para que la tablet las muestre como calificadas mientras se envían.
 */
export function superponerPendientes(puntajes, pendientes) {
  if (!pendientes.length) return puntajes;
  const resultado = { ...puntajes };
  for (const { juezId, cuerpo } of pendientes) {
    resultado[juezId] = {
      ...(resultado[juezId] || {}),
      [cuerpo.routine_id]: {
        values: cuerpo.values,
        comment: "",
        outOfOrder: cuerpo.out_of_order,
        pending: true,
      },
    };
  }
  return resultado;
}

/**
 * Manda una nota al servidor.
 * @returns {Promise<{estado: "ok"|"rechazada"|"sin-red", motivo?: string, status?: number}>}
 */
export async function enviarNotaJuez(codigo, cuerpo) {
  let respuesta;
  try {
    respuesta = await fetch("/api/judge/" + encodeURIComponent(codigo), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    return { estado: "sin-red" };
  }
  if (respuesta.ok) return { estado: "ok" };
  if (respuesta.status >= 500) return { estado: "sin-red", status: respuesta.status };
  const motivo = (await respuesta.text().catch(() => "")).trim();
  return { estado: "rechazada", status: respuesta.status, motivo: motivo || "datos inválidos" };
}
