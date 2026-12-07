import { test } from "node:test";
import assert from "node:assert/strict";
import { crearXlsx, leerCsv, leerXlsx } from "./xlsx.js";
import { analizarPlanilla, hojasPlantilla } from "./importacion.js";

const categorias = [
  { id: "edad", label: "Edad", items: [{ name: "Infantil" }, { name: "Juvenil" }] },
  { id: "estilo", label: "Estilo", items: [{ name: "Urbano" }, { name: "Folklore" }] },
  { id: "mod", label: "Modalidad", items: [{ name: "Solo" }, { name: "Grupo" }] },
];

// Planilla con la forma en que la guarda Excel: comprimida, con textos compartidos y una hoja con otro nombre.
const COMO_EXCEL =
  "UEsDBBQAAAAIACy+fV3muHRrXAAAAGIAAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbBXMTQqAIBBA4auE+xxr0SJKL9EFRKYfylGcIer22fLxwZvcE6/mxsJHoll12ihnp+XNyE0V4lntInkE4LBj9KxTRqqyphK91CwbZB9OvyH0xgwQEgmStPI/FNgPUEsDBBQAAAAIACy+fV39dx8hoAAAAPgAAAAPAAAAeGwvd29ya2Jvb2sueG1sjY9LDoMwDESvEvkADXTRSiiETRflGCmYkkJiZKef4zeCsu/Kn5HfeEzzCbN6IYunWEN5KKCx5k083YgmlcUoNYwpLZXW0o0YnBxowZiVgTi4lEe+a1kYXS8jYgqzPhbFSQfnI2yEiv9h0DD4Di/UPQPGtEEYZ5fyazL6RcCa1UF+VUUXsIYrPVwJal21fQ4BiiufG277M2hr9H6l92D2C1BLAwQUAAAACAAsvn1d8y0L44oAAADFAAAAGgAAAHhsL19yZWxzL3dvcmtib29rLnhtbC5yZWxzVY47DoNADESvsvIBMEmRSBELTRpalAtY4LCEz65sK5/bZ0so581oZqrmuy7uzaJT3DycihKauup4IctAw5TU5cSmHoJZuiFqH3glLWLiLTvPKCtZljJion6mkfFclheUfQccO107eJB2uIJ7/BJ7+ESZNTBbBiQj2w4phviiO1nUIg8C1hUeDtZ/UEsDBBQAAAAIACy+fV26zMZAjwAAAB8BAAAUAAAAeGwvc2hhcmVkU3RyaW5ncy54bWyzsa/IzVEoSy0qzszPs1Uy1DNQsrezKS4uARKZdjYldgGJRSWZyZkFiXklqTb6QGF9kDhEzjm/KDUfXdDVxdEFXSy1uCQzB0Olb35KYk5mSmIKqkQRSM4xL1EBIlwEFQlQS8wtsD68sii1Ci6BZFhmXhrQiZk56JaEBjk5+vmjixbnYzonJDEvHUlQHxQIAFBLAwQUAAAACAAsvn1dinlmursAAAAZAgAAGwAAAHhsL3dvcmtzaGVldHMvaG9qYURhdG9zLnhtbH2RXQ6DIAyAr2I4wFBkf0nFbLq3ve0ExpCMzGkCTHf8oVuwksUnWr62fKGQv59N1EttVNdmJNnEJBcwdPph7lJaAdNRVrYSoLsh0q6GCKjH4JSQyGbEuLwXMdBeAK1/7IxZsmQFZmzJSszSJbtgxj2jzsvLMS/HUPE2kGPfEcHbBW7ZBV6Y7QMvzA7/vVJCfcy9I58aVduoVt6sdvfKCLDi+lIGqPt9OuazIF8RxOwYCPIVQYo2TOfFfwBQSwECFAMUAAAACAAsvn1d5rh0a1wAAABiAAAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAxQAAAAIACy+fV39dx8hoAAAAPgAAAAPAAAAAAAAAAAAAACAAY0AAAB4bC93b3JrYm9vay54bWxQSwECFAMUAAAACAAsvn1d8y0L44oAAADFAAAAGgAAAAAAAAAAAAAAgAFaAQAAeGwvX3JlbHMvd29ya2Jvb2sueG1sLnJlbHNQSwECFAMUAAAACAAsvn1duszGQI8AAAAfAQAAFAAAAAAAAAAAAAAAgAEcAgAAeGwvc2hhcmVkU3RyaW5ncy54bWxQSwECFAMUAAAACAAsvn1dinlmursAAAAZAgAAGwAAAAAAAAAAAAAAgAHdAgAAeGwvd29ya3NoZWV0cy9ob2phRGF0b3MueG1sUEsFBgAAAAAFAAUAUQEAANEDAAAAAA==";

test("lee una planilla guardada por Excel", async () => {
  const filas = await leerXlsx(Buffer.from(COMO_EXCEL, "base64"));
  assert.deepEqual(filas[0], ["Participante", "Coreo", "EDAD", "estilo", "Modalidad"]);
  assert.deepEqual(filas[1], ["Ana P&érez", "42", "infantil", "URBANO", "solo"]);
  assert.deepEqual(filas[3], ["Luis", "", "infantil", "Tango", "solo"]);
});

test("la plantilla generada se vuelve a leer igual", async () => {
  const hojas = hojasPlantilla(categorias);
  hojas[0].filas.push(["Sol <&> Luna", "Brisa", "", "Juvenil", "Folklore", "Grupo"]);
  const filas = await leerXlsx(crearXlsx(hojas));
  assert.deepEqual(filas, hojas[0].filas);
});

test("analiza filas: corrige mayúsculas y acentos, marca errores y personas repetidas", async () => {
  const filas = await leerXlsx(Buffer.from(COMO_EXCEL, "base64"));
  const rutinas = [{ order: 3, competitor: "Luis", choreo: "Otra" }];
  const { filas: revisadas } = analizarPlanilla(filas, categorias, rutinas);
  assert.equal(revisadas.length, 2); // la fila vacía se ignora
  assert.deepEqual(revisadas[0].datos, {
    competitor: "Ana P&érez",
    choreo: "42",
    academy: "",
    edad: "Infantil",
    estilo: "Urbano",
    modalidad: "Solo",
  });
  assert.equal(revisadas[0].incluir, true);
  assert.equal(revisadas[1].numero, 4);
  assert.deepEqual(revisadas[1].errores, ['Estilo "Tango" no existe']);
  assert.match(revisadas[1].aviso, /Luis ya tiene otra coreografía ya cargada \(N\.º 3\)/);
});

test("sin encabezados reconocibles avisa cómo debe ser la planilla", () => {
  assert.match(
    analizarPlanilla(
      [
        ["a", "b"],
        ["c", "d"],
      ],
      categorias,
      [],
    ).error,
    /encabezados/,
  );
});

test("CSV con punto y coma y comillas", () => {
  assert.deepEqual(leerCsv('\uFEFFCompetidor;Coreografía\r\n"Sol; Luna";"Di ""hola"""\r\n'), [
    ["Competidor", "Coreografía"],
    ["Sol; Luna", 'Di "hola"'],
  ]);
});

test("la plantilla solo deja elegir las categorías creadas (lista desplegable)", async () => {
  const { leerZip } = await import("./xlsx.js");
  const archivos = await leerZip(crearXlsx(hojasPlantilla(categorias)));
  const hoja = new TextDecoder().decode(archivos["xl/worksheets/sheet1.xml"]);
  const lista = (columna, origen) =>
    `sqref="${columna}2:${columna}1001"><formula1>'Categorías válidas'!$${origen}$2:$${origen}$3</formula1>`;
  assert.match(hoja, /<dataValidation type="list"[^>]*errorStyle="stop"/);
  assert.ok(hoja.includes(lista("D", "A")), "edad");
  assert.ok(hoja.includes(lista("E", "B")), "estilo");
  assert.ok(hoja.includes(lista("F", "C")), "modalidad");
  const opciones = new TextDecoder().decode(archivos["xl/worksheets/sheet2.xml"]);
  assert.match(opciones, /<sheetProtection sheet="1"/);
});
