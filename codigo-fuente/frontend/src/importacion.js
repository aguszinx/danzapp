// Importación de participantes desde una planilla: plantilla, lectura y validación de filas.
import { claveDuplicado } from "./constantes.js";

/** Filas de la plantilla que tienen lista desplegable en edad, estilo y modalidad. */
const FILAS_CON_LISTA = 1000;

/** Columnas de la planilla oficial, en orden. */
export const COLUMNAS = ["Competidor", "Coreografía", "Academia", "Edad", "Estilo", "Modalidad"];
const CAMPOS = ["competitor", "choreo", "academy", "edad", "estilo", "modalidad"];
const GRUPO_DE_CAMPO = { edad: "edad", estilo: "estilo", modalidad: "mod" };

/** Texto comparable: sin mayúsculas, acentos ni espacios de más. */
export const comparable = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

/** Nombres aceptados para cada columna (además del oficial). */
const SINONIMOS = {
  competitor: [
    "competidor",
    "participante",
    "nombre",
    "nombre del competidor",
    "bailarin",
    "bailarines",
    "integrantes",
  ],
  choreo: ["coreografia", "coreo", "nombre de la coreo", "nombre de la coreografia", "obra"],
  academy: ["academia", "escuela", "estudio", "instituto"],
  edad: ["edad", "categoria de edad"],
  estilo: ["estilo", "genero", "ritmo"],
  modalidad: ["modalidad", "formato"],
};

/** Hojas de la plantilla: participantes (vacía, con encabezados) y las categorías válidas. */
export function hojasPlantilla(categorias) {
  const opciones = (grupoId) => categorias.find((g) => g.id === grupoId)?.items.map((i) => i.name) || [];
  const edades = opciones("edad");
  const estilos = opciones("estilo");
  const modalidades = opciones("mod");
  const largo = Math.max(edades.length, estilos.length, modalidades.length);
  const HOJA_OPCIONES = "Categorías válidas";
  /** Edad, estilo y modalidad solo aceptan las categorías creadas en DanzApp (lista desplegable). */
  const lista = (columnaDestino, columnaOrigen, cantidad, nombre) => ({
    rango: `${columnaDestino}2:${columnaDestino}${FILAS_CON_LISTA + 1}`,
    origen: `'${HOJA_OPCIONES}'!$${columnaOrigen}$2:$${columnaOrigen}$${Math.max(2, cantidad + 1)}`,
    titulo: nombre,
    mensaje: `Elegí ${nombre.toLowerCase()} de la lista: solo se aceptan las categorías creadas en DanzApp.`,
  });
  return [
    {
      nombre: "Participantes",
      filas: [COLUMNAS],
      anchos: [32, 28, 24, 16, 18, 16],
      listas: [
        lista("D", "A", edades.length, "Edad"),
        lista("E", "B", estilos.length, "Estilo"),
        lista("F", "C", modalidades.length, "Modalidad"),
      ],
    },
    {
      nombre: HOJA_OPCIONES,
      protegida: true,
      filas: [
        ["Edad", "Estilo", "Modalidad"],
        ...Array.from({ length: largo }, (_, i) => [edades[i] || "", estilos[i] || "", modalidades[i] || ""]),
      ],
      anchos: [20, 20, 20],
    },
  ];
}

/** Encuentra qué columna de la planilla corresponde a cada campo. */
function ubicarColumnas(encabezados) {
  const normalizados = encabezados.map(comparable);
  const posiciones = {};
  for (const campo of CAMPOS) {
    const indice = normalizados.findIndex((titulo) => SINONIMOS[campo].includes(titulo));
    if (indice >= 0) posiciones[campo] = indice;
  }
  return posiciones;
}

/**
 * Revisa una fila: completa nombres de categoría con la forma configurada (sin importar mayúsculas
 * ni acentos) y devuelve sus errores.
 */
export function validarFila(datos, categorias) {
  const errores = [];
  const corregida = { ...datos };
  if (!String(datos.competitor || "").trim()) errores.push("Falta el competidor");
  for (const campo of ["edad", "estilo", "modalidad"]) {
    const grupo = categorias.find((g) => g.id === GRUPO_DE_CAMPO[campo]);
    const valor = String(datos[campo] || "").trim();
    const encontrada = grupo?.items.find((item) => comparable(item.name) === comparable(valor));
    if (!valor) errores.push(`Falta ${campo}`);
    else if (!encontrada) errores.push(`${grupo?.label || campo} "${valor}" no existe`);
    else corregida[campo] = encontrada.name;
  }
  for (const campo of ["competitor", "choreo", "academy"])
    corregida[campo] = String(datos[campo] || "").trim();
  return { datos: corregida, errores };
}

/**
 * Avisos de personas ya cargadas: misma persona (puede tener otra coreografía) o rutina repetida.
 * `otras` son las filas anteriores del mismo archivo.
 */
export function avisosDuplicado(datos, rutinas, otras = []) {
  const persona = comparable(datos.competitor);
  if (!persona) return { repetida: false, aviso: "" };
  const todas = [
    ...rutinas.map((r) => ({
      competitor: r.competitor,
      choreo: r.choreo,
      origen: `ya cargada (N.º ${r.order})`,
    })),
    ...otras.map((f) => ({ ...f.datos, origen: "más arriba en la planilla" })),
  ];
  const clave = claveDuplicado(datos.competitor, datos.choreo || "");
  const igual = todas.find((r) => claveDuplicado(r.competitor, r.choreo || "") === clave);
  if (igual)
    return { repetida: true, aviso: `Rutina repetida: misma persona y coreografía, ${igual.origen}` };
  const mismaPersona = todas.find((r) => comparable(r.competitor) === persona);
  if (mismaPersona)
    return { repetida: false, aviso: `${datos.competitor} ya tiene otra coreografía ${mismaPersona.origen}` };
  return { repetida: false, aviso: "" };
}

/**
 * Convierte las filas leídas en filas para revisar.
 * @returns {{ filas: Array<{ id, numero, datos, errores, aviso, repetida, incluir }>, error?: string }}
 */
export function analizarPlanilla(filasLeidas, categorias, rutinas) {
  const indiceEncabezado = filasLeidas.findIndex((fila) => Object.keys(ubicarColumnas(fila)).length >= 2);
  if (indiceEncabezado < 0)
    return {
      filas: [],
      error: `No se encontraron los encabezados. Usá la plantilla: ${COLUMNAS.join(", ")}.`,
    };
  const posiciones = ubicarColumnas(filasLeidas[indiceEncabezado]);
  if (posiciones.competitor === undefined)
    return { filas: [], error: 'Falta la columna "Competidor" en la planilla.' };
  const filas = [];
  filasLeidas.slice(indiceEncabezado + 1).forEach((fila, desplazamiento) => {
    if (!fila.some((celda) => String(celda ?? "").trim())) return; // fila vacía
    const crudos = Object.fromEntries(CAMPOS.map((campo) => [campo, fila[posiciones[campo]] ?? ""]));
    const { datos, errores } = validarFila(crudos, categorias);
    const { repetida, aviso } = avisosDuplicado(datos, rutinas, filas);
    filas.push({
      id: `fila-${indiceEncabezado + desplazamiento + 2}`,
      numero: indiceEncabezado + desplazamiento + 2, // número de fila en Excel
      datos,
      errores,
      aviso,
      repetida,
      incluir: !errores.length && !repetida,
    });
  });
  if (!filas.length)
    return { filas: [], error: "La planilla no tiene participantes debajo de los encabezados." };
  return { filas };
}
