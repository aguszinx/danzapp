import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// localStorage mínimo para Node.
const memoria = new Map();
globalThis.localStorage = {
  getItem: (k) => (memoria.has(k) ? memoria.get(k) : null),
  setItem: (k, v) => memoria.set(k, String(v)),
  removeItem: (k) => memoria.delete(k),
};
const {
  encolarPendiente,
  guardarBorrador,
  leerBorradores,
  leerPendientes,
  quitarPendiente,
  superponerPendientes,
} = await import("./envioNotas.js");

beforeEach(() => memoria.clear());

test("una nota pendiente reemplaza a la anterior de la misma rutina y conserva la nota de la mesa vista primero", () => {
  encolarPendiente("abc", "j1", { routine_id: "r1", values: { tec: 5 }, expected_values: { tec: 3 } });
  encolarPendiente("abc", "j1", { routine_id: "r1", values: { tec: 6 }, expected_values: null });
  encolarPendiente("abc", "j1", { routine_id: "r2", values: { tec: 7 }, expected_values: null });
  const pendientes = leerPendientes("abc");
  assert.equal(pendientes.length, 2);
  const r1 = pendientes.find((p) => p.cuerpo.routine_id === "r1").cuerpo;
  assert.deepEqual(r1.values, { tec: 6 });
  assert.deepEqual(r1.expected_values, { tec: 3 });
  quitarPendiente("abc", "r1");
  assert.deepEqual(
    leerPendientes("abc").map((p) => p.cuerpo.routine_id),
    ["r2"],
  );
});

test("las pendientes se muestran como calificadas sobre los puntajes del servidor", () => {
  encolarPendiente("abc", "j1", { routine_id: "r2", values: { tec: 7 }, out_of_order: true });
  const puntajes = superponerPendientes({ j1: { r1: { values: { tec: 5 } } } }, leerPendientes("abc"));
  assert.deepEqual(Object.keys(puntajes.j1), ["r1", "r2"]);
  assert.equal(puntajes.j1.r2.pending, true);
});

test("borradores por rutina", () => {
  guardarBorrador("abc", "r1", { tec: 4 });
  guardarBorrador("abc", "r2", { tec: 9 });
  guardarBorrador("abc", "r1", null);
  assert.deepEqual(leerBorradores("abc"), { r2: { tec: 9 } });
});
