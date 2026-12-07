// Verifica que cada nombre que una pantalla pide con useApp() exista en el contexto que arma App.jsx.
// (ESLint no lo detecta: un nombre que falta solo aparece como undefined al usar la app.)
// Uso: node herramientas/verificar-contexto.mjs
import fs from "node:fs";
import path from "node:path";

const src = path.join(import.meta.dirname, "..", "src");
const app = fs.readFileSync(path.join(src, "App.jsx"), "utf8");
const bloque = app.match(/const contexto = \{([\s\S]*?)\n  \};/);
if (!bloque) throw new Error("No se encontró `const contexto = {...}` en App.jsx");
const disponibles = new Set(
  bloque[1].replace(/\/\/.*$/gm, "").split(/[,\s]+/).map((n) => n.trim()).filter(Boolean),
);
let errores = 0;
const pedidos = new Set();
for (const carpeta of ["pantallas", "componentes"]) {
  for (const archivo of fs.readdirSync(path.join(src, carpeta))) {
    const texto = fs.readFileSync(path.join(src, carpeta, archivo), "utf8");
    const m = texto.match(/const \{([^}]*)\} = useApp\(\);/s);
    if (!m) continue;
    for (const nombre of m[1].split(",").map((n) => n.trim()).filter(Boolean)) {
      pedidos.add(nombre);
      if (!disponibles.has(nombre)) {
        console.error(`${carpeta}/${archivo}: "${nombre}" no está en el contexto de App`);
        errores++;
      }
    }
  }
}
const sobrantes = [...disponibles].filter((n) => !pedidos.has(n));
if (sobrantes.length) console.log("En el contexto pero sin uso:", sobrantes.join(", "));
if (errores) process.exit(1);
console.log("Contexto OK");
