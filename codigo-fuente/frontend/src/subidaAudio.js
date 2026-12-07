// Subida de las devoluciones de voz en segundo plano.
//
// Mientras se graba, cada fragmento (~5 s) se guarda primero en el navegador (IndexedDB) y después
// se manda a la mesa. Se borra de la tablet recién cuando la mesa confirma que lo guardó, así que
// un corte de Wi-Fi o una recarga de la página no pierden audio: los pendientes se reintentan cada
// 5 s y al volver la conexión, aunque el juez ya esté calificando otra rutina.

const BASE = "danzapp-audio";
const ALMACEN = "fragmentos";
const INTERVALO_MS = 5000;

let baseAbierta = null;
function abrirBase() {
  if (!baseAbierta)
    baseAbierta = new Promise((resolver, rechazar) => {
      const pedido = indexedDB.open(BASE, 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN, { keyPath: ["take", "seq"] });
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => rechazar(pedido.error);
    });
  return baseAbierta;
}
async function operar(modo, accion) {
  const base = await abrirBase();
  return new Promise((resolver, rechazar) => {
    const transaccion = base.transaction(ALMACEN, modo);
    const resultado = accion(transaccion.objectStore(ALMACEN));
    transaccion.oncomplete = () => resolver(resultado?.result);
    transaccion.onerror = () => rechazar(transaccion.error);
  });
}

const leerTodos = () => operar("readonly", (almacen) => almacen.getAll());
const borrar = (take, seq) => operar("readwrite", (almacen) => almacen.delete([take, seq]));
async function borrarTomaLocal(take) {
  const todos = (await leerTodos()) || [];
  await Promise.all(todos.filter((f) => f.take === take).map((f) => borrar(f.take, f.seq)));
}

// ---------- estado observable ----------

const oyentes = new Set();
let resumen = { pendientes: {}, errores: [] }; // pendientes: { "rutina|juez": cantidad }
function avisar() {
  for (const oyente of oyentes) oyente(resumen);
}
/** Recibe { pendientes, errores } cada vez que cambia. Devuelve la función para dejar de escuchar. */
export function escucharSubidas(oyente) {
  oyentes.add(oyente);
  oyente(resumen);
  return () => oyentes.delete(oyente);
}
async function actualizarResumen() {
  const todos = (await leerTodos().catch(() => [])) || [];
  const pendientes = {};
  for (const f of todos)
    pendientes[`${f.routineId}|${f.judgeId}`] = (pendientes[`${f.routineId}|${f.judgeId}`] || 0) + 1;
  resumen = { ...resumen, pendientes };
  avisar();
}
function registrarError(fragmento, texto) {
  resumen = {
    ...resumen,
    errores: [...resumen.errores, { routineId: fragmento.routineId, judgeId: fragmento.judgeId, texto }],
  };
  avisar();
}
export function descartarErrores() {
  resumen = { ...resumen, errores: [] };
  avisar();
}

// ---------- envío ----------

const urlFragmento = (f) => {
  const parametros = new URLSearchParams({
    routine: f.routineId,
    take: f.take,
    seq: String(f.seq),
    final: f.final ? "1" : "0",
    seconds: String(Math.round(f.seconds || 0)),
    mime: f.mime || "audio/webm",
  });
  return f.codigo
    ? `/api/judge-audio/${encodeURIComponent(f.codigo)}?${parametros}`
    : `/api/audio/upload?judge=${encodeURIComponent(f.judgeId)}&${parametros}`;
};

/**
 * Qué hacer con un fragmento según la respuesta de la mesa.
 * @returns {"listo"|"descartar-toma"|"reintentar"|"error"}
 */
export function decidirRespuesta(status, cuerpo, seq) {
  if (status >= 200 && status < 300) return "listo";
  if (status === 409 && typeof cuerpo?.expected === "number") {
    if (cuerpo.expected > seq) return "listo"; // la mesa ya lo tenía
    return "descartar-toma"; // la mesa perdió el hilo o hay una grabación más nueva
  }
  if (status >= 500 || status === 0) return "reintentar";
  return "error";
}

let enviando = false;
/** Manda los fragmentos pendientes, en orden. Se detiene si no hay conexión. */
export async function procesarPendientes() {
  if (enviando || typeof indexedDB === "undefined") return;
  enviando = true;
  try {
    const todos = ((await leerTodos()) || []).sort((a, b) => a.creado - b.creado || a.seq - b.seq);
    const descartadas = new Set();
    for (const f of todos) {
      if (descartadas.has(f.take)) continue;
      let status = 0;
      let cuerpo = null;
      try {
        const respuesta = await fetch(urlFragmento(f), { method: "POST", body: f.blob });
        status = respuesta.status;
        cuerpo = await respuesta.json().catch(() => null);
      } catch {
        status = 0;
      }
      const decision = decidirRespuesta(status, cuerpo, f.seq);
      if (decision === "reintentar") break; // sin conexión: se prueba en el próximo ciclo
      if (decision === "listo") await borrar(f.take, f.seq);
      else {
        descartadas.add(f.take);
        await borrarTomaLocal(f.take);
        registrarError(
          f,
          decision === "descartar-toma"
            ? "La grabación quedó incompleta en la mesa. Si hace falta, volvé a grabarla."
            : "La mesa no aceptó la grabación.",
        );
      }
    }
  } finally {
    enviando = false;
    await actualizarResumen();
  }
}

/** Guarda un fragmento y dispara el envío. */
export async function encolarFragmento(fragmento) {
  await operar("readwrite", (almacen) =>
    almacen.put({ ...fragmento, creado: fragmento.creado ?? Date.now() }),
  );
  await actualizarResumen();
  procesarPendientes();
}

/** Descarta una grabación: borra lo pendiente en el navegador y lo que ya llegó a la mesa. */
export async function descartarToma({ take, routineId, judgeId, codigo }) {
  await borrarTomaLocal(take).catch(() => {});
  await actualizarResumen();
  const url = codigo
    ? `/api/judge-audio/${encodeURIComponent(codigo)}?routine=${encodeURIComponent(routineId)}`
    : `/api/audio/upload?judge=${encodeURIComponent(judgeId)}&routine=${encodeURIComponent(routineId)}`;
  fetch(url, { method: "DELETE" }).catch(() => {});
}

if (typeof window !== "undefined" && typeof indexedDB !== "undefined") {
  setInterval(procesarPendientes, INTERVALO_MS);
  window.addEventListener("online", procesarPendientes);
  actualizarResumen();
  procesarPendientes();
}
