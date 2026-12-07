import { test } from "node:test";
import assert from "node:assert/strict";
import { fusionarEstado, serializarEstado } from "./sincronizacion.js";

const estado = (cambios = {}) =>
  serializarEstado({
    event: { name: "Fest" },
    categories: [],
    criteria: [{ id: "tec" }],
    discard: true,
    judges: [{ id: "j1" }, { id: "j2" }],
    routines: [{ id: "r1" }, { id: "r2" }],
    scores: {},
    ...cambios,
  });

test("sin cambios en el servidor, gana lo del organizador", () => {
  const base = estado();
  const mio = estado({ event: { name: "Otro" } });
  assert.equal(fusionarEstado(base, mio, base), mio);
});

test("conserva la nota que mandó un juez mientras el organizador editaba", () => {
  const base = estado();
  const mio = estado({ event: { name: "Otro" } });
  const servidor = estado({ scores: { j1: { r1: { values: { tec: 8 } } } } });
  const resultado = JSON.parse(fusionarEstado(base, mio, servidor));
  assert.equal(resultado.event.name, "Otro");
  assert.deepEqual(resultado.scores.j1.r1.values, { tec: 8 });
});

test("la nota del organizador y la de otro juez conviven", () => {
  const base = estado();
  const mio = estado({ scores: { j2: { r2: { values: { tec: 5 } } } } });
  const servidor = estado({ scores: { j1: { r1: { values: { tec: 8 } } } } });
  const resultado = JSON.parse(fusionarEstado(base, mio, servidor));
  assert.deepEqual(resultado.scores, {
    j1: { r1: { values: { tec: 8 } } },
    j2: { r2: { values: { tec: 5 } } },
  });
});

test("borrar una nota en la base la borra en el servidor, sin tocar las nuevas", () => {
  const base = estado({ scores: { j1: { r1: { values: { tec: 8 } } } } });
  const mio = estado({ scores: { j1: {} } });
  const servidor = estado({ scores: { j1: { r1: { values: { tec: 8 } }, r2: { values: { tec: 6 } } } } });
  const resultado = JSON.parse(fusionarEstado(base, mio, servidor));
  assert.deepEqual(resultado.scores, { j1: { r2: { values: { tec: 6 } } } });
});

test("las claves que el organizador no tocó toman el valor del servidor", () => {
  const base = estado();
  const mio = estado({ event: { name: "Otro" } });
  const servidor = estado({ routines: [{ id: "r1", closed: true }] });
  const resultado = JSON.parse(fusionarEstado(base, mio, servidor));
  assert.deepEqual(resultado.routines, [{ id: "r1", closed: true }]);
  assert.equal(resultado.event.name, "Otro");
});
