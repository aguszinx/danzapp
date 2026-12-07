// Diagnóstico desde la tablet: guarda los errores que ocurren (hasta 100) y cada 30 s manda a la
// mesa su estado (notas y audios pendientes, conexión, si puede grabar) junto con esos errores.
// Si no hay conexión, los errores quedan guardados y se mandan cuando vuelve.

const CLAVE = "danzapp_diagnostico";
const MAX_EVENTOS = 100;
const INTERVALO_MS = 30000;

const leer = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) || [];
  } catch {
    return [];
  }
};
const escribir = (eventos) => {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(eventos.slice(-MAX_EVENTOS)));
  } catch {}
};

/** Anota un problema para el informe de la mesa. */
export function registrarProblema(tipo, mensaje) {
  if (!mensaje) return;
  const eventos = leer();
  const ultimo = eventos.at(-1);
  if (ultimo && ultimo.tipo === tipo && ultimo.mensaje === String(mensaje)) return; // no repetir seguidos
  escribir([...eventos, { fecha: new Date().toLocaleString("es-AR"), tipo, mensaje: String(mensaje) }]);
}

let desconectadoDesde = null;
/** Para el informe: cuánto lleva la tablet sin conexión. */
export function marcarConexion(conectada) {
  if (conectada) desconectadoDesde = null;
  else if (!desconectadoDesde) desconectadoDesde = Date.now();
}

/**
 * Empieza a mandar el diagnóstico de la tablet.
 * @param {string} codigo  Código del juez.
 * @param {() => object} obtenerEstado  Devuelve { notasPendientes, audiosPendientes, puedeGrabar, motivoSinGrabar }.
 */
export function iniciarDiagnostico(codigo, obtenerEstado) {
  if (!codigo) return () => {};
  const alError = (e) =>
    registrarProblema(
      "error de la página",
      `${e.message || e.reason?.message || String(e.reason || e)} ${e.error?.stack || e.reason?.stack || ""}`.slice(
        0,
        600,
      ),
    );
  window.addEventListener("error", alError);
  window.addEventListener("unhandledrejection", alError);
  const enviar = async () => {
    const eventos = leer();
    const cuerpo = {
      dispositivo: navigator.userAgent,
      estado: {
        ...obtenerEstado(),
        https: window.isSecureContext,
        sinConexionSeg: desconectadoDesde ? Math.round((Date.now() - desconectadoDesde) / 1000) : 0,
      },
      eventos,
    };
    try {
      const respuesta = await fetch(`/api/judge-diag/${encodeURIComponent(codigo)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cuerpo),
      });
      // Se borran solo los que se mandaron (pudieron llegar otros mientras tanto).
      if (respuesta.ok) escribir(leer().slice(eventos.length));
    } catch {
      marcarConexion(false);
    }
  };
  const primero = setTimeout(enviar, 3000);
  const temporizador = setInterval(enviar, INTERVALO_MS);
  return () => {
    clearTimeout(primero);
    clearInterval(temporizador);
    window.removeEventListener("error", alError);
    window.removeEventListener("unhandledrejection", alError);
  };
}
