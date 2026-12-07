import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirRespuesta } from "./subidaAudio.js";

test("qué hacer con cada respuesta de la mesa al subir un fragmento", () => {
  assert.equal(decidirRespuesta(200, { received: 3 }, 2), "listo");
  assert.equal(decidirRespuesta(409, { expected: 5 }, 2), "listo"); // la mesa ya lo tenía
  assert.equal(decidirRespuesta(409, { expected: 0 }, 2), "descartar-toma"); // hay una grabación más nueva
  assert.equal(decidirRespuesta(0, null, 2), "reintentar"); // sin conexión
  assert.equal(decidirRespuesta(503, null, 2), "reintentar");
  assert.equal(decidirRespuesta(404, null, 2), "error");
});
