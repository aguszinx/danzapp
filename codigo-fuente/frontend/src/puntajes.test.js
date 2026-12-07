import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularPuntaje, calcularRanking, notasQueCuentan, totalSobre100 } from "./puntajes.js";

// Pesos en porcentaje (suman 100). Rango 0–10 para que normalizar sea dividir por 10.
const criterios = [
  { id: "tec", min: 0, max: 10, weight: 60 },
  { id: "pres", min: 0, max: 10, weight: 40 },
];
const jueces = [{ id: "a" }, { id: "b" }, { id: "c" }];

test("total sobre 100: promedio normalizado entre mínimo y máximo por peso porcentual", () => {
  assert.equal(totalSobre100({ tec: 10, pres: 10 }, criterios), 100);
  assert.equal(totalSobre100({ tec: 5, pres: 10 }, criterios), 70); // 0,5×60 + 1×40
  // El mínimo vale 0 aunque no sea 0: rango 1–10, nota 1 → 0 %; nota 5,5 → 50 %.
  const desdeUno = [{ id: "x", min: 1, max: 10, weight: 100 }];
  assert.equal(totalSobre100({ x: 1 }, desdeUno), 0);
  assert.equal(totalSobre100({ x: 5.5 }, desdeUno), 50);
  // Pesos que no suman 100 se usan en proporción.
  assert.equal(
    totalSobre100({ tec: 5, pres: 10 }, [
      { ...criterios[0], weight: 3 },
      { ...criterios[1], weight: 2 },
    ]),
    70,
  );
});

test("el total se redondea a dos decimales solo al final", () => {
  const tercios = [{ id: "x", min: 0, max: 3, weight: 100 }];
  assert.equal(totalSobre100({ x: 1 }, tercios), 33.33);
  assert.equal(totalSobre100({ x: 2 }, tercios), 66.67);
});

test("descarte: desde 4 notas quita una sola mínima y una sola máxima, aunque se repitan", () => {
  assert.deepEqual(notasQueCuentan([7], true), [7]);
  assert.deepEqual(notasQueCuentan([7, 9], true), [7, 9]);
  assert.deepEqual(notasQueCuentan([7, 8, 9], true), [7, 8, 9]); // con 3 se promedian todas
  assert.deepEqual(notasQueCuentan([9, 2, 6, 8], true), [6, 8]);
  assert.deepEqual(notasQueCuentan([5, 5, 5, 9, 9], true), [5, 5, 9]);
  assert.deepEqual(notasQueCuentan([9, 2, 6, 8], false), [9, 2, 6, 8]);
});

test("puntaje de una rutina con notas faltantes promedia las recibidas", () => {
  const puntajes = {
    a: { r1: { values: { tec: 8, pres: 6 } } },
    b: { r1: { values: { tec: 6, pres: 6 } } },
  };
  const resultado = calcularPuntaje("r1", { criterios, jueces, puntajes, descartarExtremos: true });
  assert.equal(resultado.breakdown.tec.avg, 7);
  assert.equal(resultado.breakdown.tec.normalized, 0.7);
  assert.equal(resultado.total, 66); // 0,7×60 + 0,6×40
  assert.equal(resultado.judgeCount, 2);
  assert.equal(resultado.complete, false);
});

test("empates: totales iguales comparten puesto (1, 1, 3) y respetan el orden de salida", () => {
  const rutinas = [{ id: "r1" }, { id: "r2" }, { id: "r3" }, { id: "r4" }];
  const puntajes = {
    a: {
      r1: { values: { tec: 5, pres: 5 } },
      r2: { values: { tec: 9, pres: 9 } },
      r3: { values: { tec: 9, pres: 9 } },
      r4: { values: { tec: 4, pres: 4 } },
    },
  };
  const ranking = calcularRanking(rutinas, { criterios, jueces, puntajes, descartarExtremos: false });
  assert.deepEqual(
    ranking.map((fila) => [fila.routine.id, fila.rank]),
    [
      ["r2", 1],
      ["r3", 1],
      ["r1", 3],
      ["r4", 4],
    ],
  );
  assert.equal(ranking[0].tied, true);
});

test("desempate técnico: compara los criterios de mayor a menor peso", () => {
  const rutinas = [{ id: "r1" }, { id: "r2" }];
  // Mismo total (70): r1 tiene más en técnica (peso 60 %), así que va primero.
  const pesosIguales = [
    { id: "tec", min: 0, max: 10, weight: 50 },
    { id: "pres", min: 0, max: 10, weight: 50 },
  ];
  const puntajes = { a: { r1: { values: { tec: 8, pres: 6 } }, r2: { values: { tec: 6, pres: 8 } } } };
  const datos = { criterios: pesosIguales, jueces, puntajes, descartarExtremos: false };
  const compartido = calcularRanking(rutinas, datos);
  assert.deepEqual(
    compartido.map((f) => f.rank),
    [1, 1],
  );
  // Con pesos iguales decide el orden de la tabla (técnica primero).
  const tecnico = calcularRanking(rutinas, { ...datos, desempate: "tecnico" });
  assert.deepEqual(
    tecnico.map((f) => [f.routine.id, f.rank]),
    [
      ["r1", 1],
      ["r2", 2],
    ],
  );
});

import { juecesDeRutina, rankingPublico, problemaCriterio } from "./puntajes.js";

test("un juez retirado conserva sus notas y no se le exige calificar lo que falta", () => {
  const conRetirado = [{ id: "a" }, { id: "b", retired: true }];
  const puntajes = {
    a: { r1: { values: { tec: 8, pres: 8 } }, r2: { values: { tec: 6, pres: 6 } } },
    b: { r1: { values: { tec: 4, pres: 4 } } },
  };
  const datos = { criterios, jueces: conRetirado, puntajes, descartarExtremos: false };
  const r1 = calcularPuntaje("r1", datos);
  assert.equal(r1.breakdown.tec.avg, 6); // la nota del retirado sigue contando
  assert.equal(r1.complete, true);
  const r2 = calcularPuntaje("r2", datos);
  assert.equal(r2.requiredCount, 1); // el retirado no calificó r2: no se lo espera
  assert.equal(r2.complete, true);
  assert.deepEqual(
    juecesDeRutina("r3", conRetirado, puntajes).map((j) => j.id),
    ["a"],
  );
});

test("el puesto se calcula dentro de cada categoría y las rutinas sin notas no tienen puesto", () => {
  const rutinas = [
    { id: "i1", edad: "Infantil", estilo: "Urbano", modalidad: "Solo" },
    { id: "m1", edad: "Mayores", estilo: "Folklore", modalidad: "Grupo" },
    { id: "i2", edad: "Infantil", estilo: "Urbano", modalidad: "Solo" },
    { id: "i3", edad: "Infantil", estilo: "Urbano", modalidad: "Solo" },
  ];
  const puntajes = {
    a: {
      i1: { values: { tec: 6, pres: 6 } },
      m1: { values: { tec: 9, pres: 9 } },
      i2: { values: { tec: 8, pres: 8 } },
    },
  };
  const ranking = calcularRanking(rutinas, {
    criterios,
    jueces: [{ id: "a" }],
    puntajes,
    descartarExtremos: false,
  });
  const puesto = Object.fromEntries(ranking.map((fila) => [fila.routine.id, fila.rank]));
  assert.deepEqual(puesto, { m1: 1, i2: 1, i1: 2, i3: null });
});

test("el público solo ve rutinas completas de la categoría elegida", () => {
  const rutinas = [
    { id: "x", edad: "A", estilo: "B", modalidad: "C" },
    { id: "y", edad: "A", estilo: "B", modalidad: "C" },
    { id: "z", edad: "Otra", estilo: "B", modalidad: "C" },
  ];
  const dos = [{ id: "a" }, { id: "b" }];
  const puntajes = {
    a: {
      x: { values: { tec: 9, pres: 9 } },
      y: { values: { tec: 5, pres: 5 } },
      z: { values: { tec: 10, pres: 10 } },
    },
    b: { y: { values: { tec: 5, pres: 5 } }, z: { values: { tec: 10, pres: 10 } } },
  };
  const ranking = calcularRanking(rutinas, { criterios, jueces: dos, puntajes, descartarExtremos: false });
  const publico = rankingPublico(ranking, "A|B|C");
  // x tiene el mejor total pero le falta un juez: no sale; y queda 1.º
  assert.deepEqual(
    publico.map((fila) => [fila.routine.id, fila.rank]),
    [["y", 1]],
  );
});

test("valida rango, peso y notas ya cargadas de un criterio", () => {
  const base = { id: "mus", min: 1, max: 10, weight: 1, decimals: true };
  assert.equal(problemaCriterio(base), "");
  assert.match(problemaCriterio({ ...base, min: 8, max: 3 }), /mayor que el mínimo/);
  assert.match(problemaCriterio({ ...base, weight: -2 }), /peso/);
  assert.match(problemaCriterio({ ...base, max: NaN }), /números/);
  const puntajes = { a: { r1: { values: { mus: 7.5 } } } };
  assert.match(problemaCriterio({ ...base, max: 7 }, puntajes), /fuera de ese rango/);
  assert.match(problemaCriterio({ ...base, decimals: false }, puntajes), /decimales/);
});

import { ajustarPesosA100, sumaPesos } from "./puntajes.js";

test("ajustar pesos a 100 % proporcionalmente", () => {
  const viejos = [
    { id: "a", weight: 2 },
    { id: "b", weight: 1.5 },
    { id: "c", weight: 1.5 },
    { id: "d", weight: 1 },
  ];
  const nuevos = ajustarPesosA100(viejos);
  assert.deepEqual(
    nuevos.map((c) => c.weight),
    [33.33, 25, 25, 16.67],
  );
  assert.equal(sumaPesos(nuevos), 100);
  // Un criterio nuevo con 10 %: los demás se reparten el 90 % en la misma proporción.
  const conNuevo = ajustarPesosA100([...nuevos, { id: "e", weight: 10 }], { id: "e", weight: 10 });
  assert.equal(conNuevo.at(-1).weight, 10);
  assert.equal(Math.round(sumaPesos(conNuevo) * 100) / 100, 100);
});
