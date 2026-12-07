import { test } from "node:test";
import assert from "node:assert/strict";
import { aCsv, filasNotasPorJuez, filasResultados, numero } from "./exportar.js";
import { calcularRanking, categoriasConRutinas } from "./puntajes.js";

const criterios = [{ id: "tec", name: "Técnica", min: 1, max: 10, weight: 1, decimals: true }];
const jueces = [
  { id: "a", name: "Ana" },
  { id: "b", name: "Beto", retired: true },
];
const rutinas = [
  {
    id: "r1",
    order: 1,
    competitor: "Sol; Luna",
    choreo: 'El "baile"',
    academy: "X",
    edad: "A",
    estilo: "B",
    modalidad: "C",
  },
  { id: "r2", order: 2, competitor: "Río", choreo: "", academy: "", edad: "A", estilo: "B", modalidad: "C" },
  { id: "r3", order: 3, competitor: "Mar", choreo: "", academy: "", edad: "A", estilo: "B", modalidad: "C" },
];
const puntajes = {
  a: { r1: { values: { tec: 8.5 } }, r2: { values: { tec: 9 }, outOfOrder: true } },
  b: { r1: { values: { tec: 7 } } },
};
const datos = { criterios, jueces, puntajes, descartarExtremos: false };

test("resultados: puesto oficial, estado y números con coma", () => {
  const ranking = calcularRanking(rutinas, datos);
  const filas = filasResultados({
    ranking,
    categoriasRanking: categoriasConRutinas(ranking, rutinas),
    criterios,
  });
  assert.deepEqual(filas[0].slice(0, 3), ["Categoría", "Puesto", "Estado"]);
  const porCompetidor = Object.fromEntries(filas.slice(1).map((f) => [f[4], f]));
  assert.equal(porCompetidor["Río"][1], 1); // r2 (90 %) primero
  assert.equal(porCompetidor["Sol; Luna"][1], 2);
  assert.equal(porCompetidor["Sol; Luna"][7], "75,00"); // (7,75 − 1) / 9 = 0,75
  assert.equal(porCompetidor["Mar"][2], "Sin notas");
  assert.equal(porCompetidor["Mar"][1], "");
});

test("notas por juez incluye retirados y marca fuera de orden", () => {
  const filas = filasNotasPorJuez({ rutinasOrdenadas: rutinas, criterios, jueces, puntajes });
  assert.equal(filas.length, 4);
  assert.deepEqual(filas[2].slice(4), ["Beto (retirado)", "7,0", "No"]);
  assert.equal(filas[3][6], "Sí");
});

test("CSV para Excel: BOM, punto y coma y comillas", () => {
  const texto = aCsv([["a;b", 'di "hola"', 3]]);
  assert.ok(texto.startsWith("\uFEFF"));
  assert.equal(texto.slice(1), '"a;b";"di ""hola""";3\r\n');
  assert.equal(numero(85.356), "85,36");
  assert.equal(numero(undefined), "");
});
