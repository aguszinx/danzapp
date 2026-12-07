import test from "node:test";
import assert from "node:assert/strict";
import { contenidoProyeccion, FILAS_POR_PAGINA, SEGUNDOS_POR_PAGINA } from "./proyeccion.js";

const ranking = (cantidad) =>
  Array.from({ length: cantidad }, (_, i) => ({
    rank: i + 1,
    total: 90 - i,
    routine: { name: `Rutina <${i + 1}>`, academy: "Academia", estilo: "Urbano" },
  }));

const proyectar = (cantidad) =>
  contenidoProyeccion({
    evento: {},
    aire: { enviado: true, queMostrar: "Ranking categoría", mostrar: { total: true } },
    rankingCategoria: ranking(cantidad),
    nombreCategoria: "Juvenil",
    criterios: [],
  });

test("un ranking que entra en la pantalla no se pagina", () => {
  const html = proyectar(FILAS_POR_PAGINA);
  assert.doesNotMatch(html, /class="pagina"|@keyframes/);
  assert.equal(html.match(/class="rank-row"/g).length, FILAS_POR_PAGINA);
});

test("un ranking largo muestra cada fila una vez, repartida en páginas que se turnan", () => {
  const cantidad = FILAS_POR_PAGINA * 2 + 1;
  const html = proyectar(cantidad);
  assert.equal(html.match(/class="rank-row"/g).length, cantidad);
  assert.equal(html.match(/class="pagina"/g).length, 3);
  assert.match(html, /Página 3 de 3/);
  assert.match(
    html,
    new RegExp(`pagina ${3 * SEGUNDOS_POR_PAGINA}s step-end ${2 * SEGUNDOS_POR_PAGINA}s infinite`),
  );
  assert.match(html, /Rutina &lt;15&gt;/);
});
