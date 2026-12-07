import { test } from "node:test";
import assert from "node:assert/strict";
import { nombreRepetido, opcionesDeGrupo, renombrarCategoria, rutinasQueUsan } from "./categorias.js";

const categorias = [
  {
    id: "edad",
    items: [
      { id: "a", name: "Adulto" },
      { id: "j", name: "Juvenil" },
    ],
  },
  { id: "estilo", items: [{ id: "t", name: "Tango" }] },
  { id: "mod", items: [{ id: "s", name: "Solo" }] },
];
const rutinas = [
  { id: "r1", edad: "Adulto", estilo: "Tango", modalidad: "Solo" },
  { id: "r2", edad: "Juvenil", estilo: "Tango", modalidad: "Solo" },
];

test("renombrar una categoría actualiza las rutinas que la usan", () => {
  const cambio = renombrarCategoria(categorias, rutinas, "edad", "a", "Adultos");
  assert.equal(cambio.categorias[0].items[0].name, "Adultos");
  assert.deepEqual(
    cambio.rutinas.map((r) => r.edad),
    ["Adultos", "Juvenil"],
  );
  assert.equal(categorias[0].items[0].name, "Adulto"); // no modifica el original
});

test("detecta nombres repetidos sin importar mayúsculas", () => {
  assert.equal(nombreRepetido(categorias[0], " juvenil "), true);
  assert.equal(nombreRepetido(categorias[0], "Juvenil", "j"), false);
  assert.equal(nombreRepetido(categorias[0], "Mayores"), false);
});

test("las opciones de filtro salen de las categorías configuradas y de las rutinas", () => {
  assert.deepEqual(opcionesDeGrupo(categorias, rutinas, "edad"), ["Adulto", "Juvenil"]);
  assert.deepEqual(opcionesDeGrupo(categorias, [...rutinas, { edad: "Vieja" }], "edad"), [
    "Adulto",
    "Juvenil",
    "Vieja",
  ]);
  assert.deepEqual(opcionesDeGrupo(categorias, rutinas, "modalidad"), ["Solo"]);
  assert.equal(rutinasQueUsan(rutinas, "estilo", "Tango").length, 2);
});
